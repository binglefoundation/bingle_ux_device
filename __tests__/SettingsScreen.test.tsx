import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, AlertButton, Text } from 'react-native';
import SettingsScreen from '../src/screens/SettingsScreen';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as deviceStorage from '../src/api/deviceStorage';
import * as messaging from '../src/api/messagingSettings';
import { EffectiveMessaging } from '../src/api/messagingSettings';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const editableEffective: EffectiveMessaging = {
  notify: { value: false, editable: true },
  storeAndForward: { mode: 'none', editable: true, visible: true },
  contentFilter: { value: true, editable: true },
  globalBlock: { value: true, editable: true },
  notifyGatewayUrl: 'https://gw.example',
  storeAndForwardPollIntervalSecs: null,
};

const lockedEffective: EffectiveMessaging = {
  notify: { value: true, editable: false },
  storeAndForward: { mode: 'both', editable: false, visible: true },
  contentFilter: { value: true, editable: false },
  globalBlock: { value: true, editable: false },
  notifyGatewayUrl: 'https://gw.example',
  storeAndForwardPollIntervalSecs: null,
};

const hiddenEffective: EffectiveMessaging = {
  ...editableEffective,
  storeAndForward: { mode: 'both', editable: false, visible: false },
};

describe('SettingsScreen', () => {
  beforeEach(() => {
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest.clearAllMocks();
    jest.spyOn(client, 'getNetwork').mockResolvedValue('mainnet');
    jest.spyOn(client, 'setNotify').mockResolvedValue(undefined);
    jest.spyOn(client, 'setStoreAndForward').mockResolvedValue(undefined);
    jest.spyOn(client, 'setGlobalBlock').mockResolvedValue(undefined);
    jest.spyOn(client, 'getMessagingSettings').mockResolvedValue({
      store_and_forward_send: false,
      store_and_forward_receive: false,
      notify_on_giveup: false,
      notify_gateway_url: null,
      global_block: null,
    });
    jest.spyOn(messaging, 'saveUserPrefs').mockResolvedValue(undefined);
    jest.spyOn(messaging, 'loadUserPrefs').mockResolvedValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async (effective: EffectiveMessaging) => {
    jest.spyOn(messaging, 'getEffectiveMessaging').mockResolvedValue(effective);
    const navigation = { goBack: jest.fn() };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <SettingsScreen navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return { renderer: renderer!, navigation };
  };

  const flush = async () => {
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it('applies a notify toggle to the running session and persists it', async () => {
    const { renderer } = await render(editableEffective);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'settings-notify-switch' })
        .props.onValueChange(true);
    });
    await flush();

    expect(client.setNotify).toHaveBeenCalledWith(true, 'https://gw.example');
    expect(messaging.saveUserPrefs).toHaveBeenCalledWith('mainnet', {
      notify: true,
      storeAndForward: 'none',
    });
  });

  it('shows the notify section only with a gateway', async () => {
    const sections = async (notifyGatewayUrl: string | null) => {
      const { renderer } = await render({
        ...editableEffective,
        notifyGatewayUrl,
      });
      return JSON.stringify(renderer.toJSON()).includes('Push nudge');
    };
    expect(await sections('https://gw.example')).toBe(true);
    expect(await sections(null)).toBe(false);
  });

  it('applies a store-and-forward selection as the right gate pair', async () => {
    const { renderer } = await render(editableEffective);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'settings-sf-option-send' })
        .props.onPress();
    });
    await flush();

    // 'send' => send gate on, receive gate off.
    expect(client.setStoreAndForward).toHaveBeenCalledWith(true, false);
    expect(messaging.saveUserPrefs).toHaveBeenCalledWith('mainnet', {
      notify: false,
      storeAndForward: 'send',
    });
  });

  it('locks controls and does not apply changes when policy forces a value', async () => {
    const { renderer } = await render(lockedEffective);

    expect(
      renderer.root.findByProps({ testID: 'settings-notify-switch' }).props
        .disabled,
    ).toBe(true);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'settings-sf-option-none' })
        .props.onPress();
    });
    await flush();

    expect(client.setStoreAndForward).not.toHaveBeenCalled();
    expect(client.setNotify).not.toHaveBeenCalled();

    const text = renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
    expect(text).toContain('Set by this build.');
  });

  it('omits the store-and-forward section when the build hides it', async () => {
    jest
      .spyOn(messaging, 'loadUserPrefs')
      .mockResolvedValue({ notify: false, storeAndForward: 'send' });
    const { renderer } = await render(hiddenEffective);

    expect(
      renderer.root.findAllByProps({ testID: 'settings-sf-option-both' }),
    ).toHaveLength(0);
    const text = renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
    expect(text).not.toContain('Store-and-forward');

    // A notify change keeps the engine on the policy value but leaves the
    // user's saved store-and-forward choice untouched.
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'settings-notify-switch' })
        .props.onValueChange(true);
    });
    await flush();

    expect(client.setStoreAndForward).toHaveBeenCalledWith(true, true);
    expect(messaging.saveUserPrefs).toHaveBeenCalledWith('mainnet', {
      notify: true,
      storeAndForward: 'send',
    });
  });

  it('restores the previously saved choice when the live apply fails', async () => {
    (messaging.loadUserPrefs as jest.Mock).mockResolvedValue({
      notify: false,
      storeAndForward: 'receive',
    });
    (client.setStoreAndForward as jest.Mock).mockRejectedValue(
      new Error('native failure'),
    );
    const { renderer } = await render(editableEffective);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'settings-sf-option-send' })
        .props.onPress();
    });
    await flush();

    expect(messaging.saveUserPrefs).toHaveBeenNthCalledWith(1, 'mainnet', {
      notify: false,
      storeAndForward: 'send',
    });
    expect(messaging.saveUserPrefs).toHaveBeenNthCalledWith(2, 'mainnet', {
      notify: false,
      storeAndForward: 'receive',
    });
    expect(
      renderer.root.findByProps({ testID: 'settings-error' }).props.children,
    ).toBe('Could not apply that change. Please try again.');
  });

  it('persists a content filter toggle without touching the engine', async () => {
    (messaging.loadUserPrefs as jest.Mock).mockResolvedValue({
      notify: true,
      storeAndForward: 'send',
    });
    const { renderer } = await render(editableEffective);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'settings-content-filter-switch' })
        .props.onValueChange(false);
    });
    await flush();

    expect(messaging.saveUserPrefs).toHaveBeenCalledWith('mainnet', {
      notify: true,
      storeAndForward: 'send',
      contentFilter: false,
    });
    expect(client.setNotify).not.toHaveBeenCalled();
    expect(client.setStoreAndForward).not.toHaveBeenCalled();
  });

  it('keeps the saved content filter choice when another setting changes', async () => {
    (messaging.loadUserPrefs as jest.Mock).mockResolvedValue({
      contentFilter: false,
    });
    const { renderer } = await render(editableEffective);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'settings-notify-switch' })
        .props.onValueChange(true);
    });
    await flush();

    expect(messaging.saveUserPrefs).toHaveBeenCalledWith('mainnet', {
      notify: true,
      storeAndForward: 'none',
      contentFilter: false,
    });
  });

  it('omits the content filter toggle when the build locks it', async () => {
    const { renderer } = await render(lockedEffective);

    expect(
      renderer.root.findAllByProps({
        testID: 'settings-content-filter-switch',
      }),
    ).toHaveLength(0);
  });

  describe('moderator blocklist (issue bingle_ux_rn#213)', () => {
    const globalBlockSwitch = (renderer: ReactTestRenderer.ReactTestRenderer) =>
      renderer.root.findByProps({ testID: 'settings-global-block-switch' });

    it('shows the switch, on by default, when the build lets the user change it', async () => {
      const { renderer } = await render(editableEffective);

      expect(globalBlockSwitch(renderer).props.value).toBe(true);
      const text = renderer.root
        .findAllByType(Text)
        .map(node => node.props.children)
        .flat()
        .join(' ');
      expect(text).toContain(
        'Hide messages from users a moderator has blocked',
      );
    });

    it('omits the switch when the build locks it', async () => {
      const { renderer } = await render(lockedEffective);

      expect(
        renderer.root.findAllByProps({
          testID: 'settings-global-block-switch',
        }),
      ).toHaveLength(0);
      expect(client.getMessagingSettings).not.toHaveBeenCalled();
    });

    it("renders the engine's live state when it reports one", async () => {
      (client.getMessagingSettings as jest.Mock).mockResolvedValue({
        store_and_forward_send: false,
        store_and_forward_receive: false,
        notify_on_giveup: false,
        notify_gateway_url: null,
        global_block: false,
      });
      const { renderer } = await render(editableEffective);

      expect(globalBlockSwitch(renderer).props.value).toBe(false);
    });

    it('switches the engine and saves the choice in the messaging record', async () => {
      (messaging.loadUserPrefs as jest.Mock).mockResolvedValue({
        contentFilter: false,
      });
      const { renderer } = await render(editableEffective);

      await ReactTestRenderer.act(async () => {
        globalBlockSwitch(renderer).props.onValueChange(false);
      });
      await flush();

      expect(client.setGlobalBlock).toHaveBeenCalledWith(false);
      expect(messaging.saveUserPrefs).toHaveBeenCalledWith('mainnet', {
        contentFilter: false,
        globalBlock: false,
      });
      expect(globalBlockSwitch(renderer).props.value).toBe(false);
    });

    it('restores the saved choice and the switch when the engine refuses', async () => {
      (client.setGlobalBlock as jest.Mock).mockRejectedValue(
        new Error('no blocklist'),
      );
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { renderer } = await render(editableEffective);

      await ReactTestRenderer.act(async () => {
        globalBlockSwitch(renderer).props.onValueChange(false);
      });
      await flush();

      expect(messaging.saveUserPrefs).toHaveBeenLastCalledWith('mainnet', {});
      expect(globalBlockSwitch(renderer).props.value).toBe(true);
      expect(
        renderer.root.findByProps({ testID: 'settings-error' }).props.children,
      ).toBe('Could not apply that change. Please try again.');
      warn.mockRestore();
    });
  });

  it('lists blocked users and unblocks after confirmation', async () => {
    (blocking.isLocalBlockEnabled as jest.Mock).mockResolvedValue(true);
    jest
      .spyOn(client, 'getBlockedContacts')
      .mockResolvedValue([{ id: 'BOB_ADDR', name: 'bob', handle: 'bob' }]);
    jest.spyOn(client, 'unblockUser').mockResolvedValue(undefined);
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { renderer } = await render(editableEffective);

    expect(
      renderer.root.findAllByProps({ testID: 'settings-blocked-BOB_ADDR' }),
    ).not.toHaveLength(0);

    ReactTestRenderer.act(() => {
      renderer.root
        .findByProps({ testID: 'settings-unblock-BOB_ADDR' })
        .props.onPress();
    });
    expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe('Unblock bob?');
    expect(client.unblockUser).not.toHaveBeenCalled();

    const buttons = (Alert.alert as jest.Mock).mock
      .calls[0][2] as AlertButton[];
    await ReactTestRenderer.act(async () => {
      await buttons.find(b => b.text === 'Unblock')?.onPress?.();
    });

    expect(client.unblockUser).toHaveBeenCalledWith('BOB_ADDR');
    expect(
      renderer.root.findAllByProps({ testID: 'settings-blocked-BOB_ADDR' }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: 'settings-blocked-empty' }),
    ).not.toHaveLength(0);
  });

  it('omits the blocked users section when the build disables blocking', async () => {
    const { renderer } = await render(editableEffective);
    expect(
      renderer.root.findAllByProps({ testID: 'settings-blocked-empty' }),
    ).toHaveLength(0);
  });

  it('closes via the back button', async () => {
    const { renderer, navigation } = await render(editableEffective);

    ReactTestRenderer.act(() => {
      renderer.root
        .findByProps({ testID: 'settings-back-button' })
        .props.onPress();
    });

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });
  describe('account key (issue bingle_ux_rn#141)', () => {
    const keyStorage = (deviceOnly: boolean, backedUp: boolean) => ({
      backend: 'keychain' as const,
      device_only: deviceOnly,
      sync_choice_pending: false,
      phrase_backed_up: backedUp,
      reinstall_detected: false,
      stored_address: 'ADDR',
      install_count: 1,
      last_install_at: null,
    });

    it('hides the section where the phrase stays in the state file', async () => {
      jest.spyOn(client, 'keyStorageStatus').mockResolvedValue(null);
      const { renderer } = await render(editableEffective);
      expect(
        renderer.root.findAllByProps({ testID: 'settings-key-storage' }),
      ).toHaveLength(0);
    });

    it('turns iCloud Keychain sync on without asking', async () => {
      jest
        .spyOn(client, 'keyStorageStatus')
        .mockResolvedValue(keyStorage(true, false));
      const setKeySync = jest
        .spyOn(client, 'setKeySync')
        .mockResolvedValue(undefined);
      const { renderer } = await render(editableEffective);
      const toggle = () =>
        renderer.root.findByProps({ testID: 'settings-key-sync-switch' });
      expect(toggle().props.value).toBe(false);

      await ReactTestRenderer.act(async () => {
        toggle().props.onValueChange(true);
      });
      await flush();

      expect(setKeySync).toHaveBeenCalledWith(true);
      expect(toggle().props.value).toBe(true);
    });

    it('confirms the phrase is saved before turning sync off', async () => {
      jest
        .spyOn(client, 'keyStorageStatus')
        .mockResolvedValue(keyStorage(false, false));
      const setKeySync = jest
        .spyOn(client, 'setKeySync')
        .mockResolvedValue(undefined);
      const marked = jest
        .spyOn(client, 'markPhraseBackedUp')
        .mockResolvedValue(undefined);
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { renderer } = await render(editableEffective);

      await ReactTestRenderer.act(async () => {
        renderer.root
          .findByProps({ testID: 'settings-key-sync-switch' })
          .props.onValueChange(false);
      });
      expect(setKeySync).not.toHaveBeenCalled();

      const buttons = alert.mock.calls[0][2] as AlertButton[];
      await ReactTestRenderer.act(async () => {
        buttons.find(b => b.text === "I've saved my phrase")!.onPress!();
      });
      await flush();

      expect(marked).toHaveBeenCalled();
      expect(setKeySync).toHaveBeenCalledWith(false);
      expect(
        renderer.root.findByProps({ testID: 'settings-key-sync-switch' }).props
          .value,
      ).toBe(false);
    });

    it('keeps sync on and says so when the change fails', async () => {
      jest
        .spyOn(client, 'keyStorageStatus')
        .mockResolvedValue(keyStorage(false, true));
      jest.spyOn(client, 'setKeySync').mockRejectedValue(new Error('keychain'));
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
      const { renderer } = await render(editableEffective);

      await ReactTestRenderer.act(async () => {
        renderer.root
          .findByProps({ testID: 'settings-key-sync-switch' })
          .props.onValueChange(false);
      });
      const buttons = alert.mock.calls[0][2] as AlertButton[];
      await ReactTestRenderer.act(async () => {
        buttons.find(b => b.text === "I've saved my phrase")!.onPress!();
      });
      await flush();

      expect(
        renderer.root.findByProps({ testID: 'settings-key-sync-switch' }).props
          .value,
      ).toBe(true);
      expect(
        renderer.root.findByProps({ testID: 'settings-error' }),
      ).toBeTruthy();
    });
  });

  describe('device backups (issue bingle_ux_rn#143)', () => {
    const backupsSwitch = (renderer: ReactTestRenderer.ReactTestRenderer) =>
      renderer.root.findByProps({ testID: 'settings-backups-switch' });

    it('hides the section where there is no choice', async () => {
      jest.spyOn(deviceStorage, 'includeInBackups').mockResolvedValue(null);
      const { renderer } = await render(editableEffective);
      expect(
        renderer.root.findAllByProps({ testID: 'settings-backups' }),
      ).toHaveLength(0);
    });

    it('turns device backups on', async () => {
      jest.spyOn(deviceStorage, 'includeInBackups').mockResolvedValue(false);
      const setIncludeInBackups = jest
        .spyOn(deviceStorage, 'setIncludeInBackups')
        .mockResolvedValue(undefined);
      const { renderer } = await render(editableEffective);
      expect(backupsSwitch(renderer).props.value).toBe(false);

      await ReactTestRenderer.act(async () => {
        backupsSwitch(renderer).props.onValueChange(true);
      });
      await flush();

      expect(setIncludeInBackups).toHaveBeenCalledWith(true);
      expect(backupsSwitch(renderer).props.value).toBe(true);
    });

    it('keeps the setting and says so when the change fails', async () => {
      jest.spyOn(deviceStorage, 'includeInBackups').mockResolvedValue(true);
      jest
        .spyOn(deviceStorage, 'setIncludeInBackups')
        .mockRejectedValue(new Error('denied'));
      jest.spyOn(console, 'warn').mockImplementation(() => {});
      const { renderer } = await render(editableEffective);

      await ReactTestRenderer.act(async () => {
        backupsSwitch(renderer).props.onValueChange(false);
      });
      await flush();

      expect(backupsSwitch(renderer).props.value).toBe(true);
      expect(
        renderer.root.findByProps({ testID: 'settings-error' }),
      ).toBeTruthy();
    });
  });
});
