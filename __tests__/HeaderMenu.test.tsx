import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, Keyboard, Text } from 'react-native';
import { BingleJsi } from 'react-native-bingle-jsi';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import ChatScreen from '../src/screens/ChatScreen';
import { AccountContext } from '../src/context/AccountContext';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

// The screens read handle + ACTIVE state from AccountContext; provide an active
// account so the menu (Restart / Export Key) is enabled.
const activeAccount = {
  myHandle: 'alice',
  isActive: true,
  onAccountDeleted: () => {},
};

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const createDeferred = <T,>() => {
  let resolvePromise: (value: T | PromiseLike<T>) => void = () => undefined;
  const promise = new Promise<T>(resolve => {
    resolvePromise = resolve;
  });

  return {
    promise,
    resolve: resolvePromise,
  };
};

describe('Header menu actions', () => {
  beforeEach(() => {
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest.clearAllMocks();

    jest.spyOn(DeviceEventEmitter, 'addListener').mockReturnValue({
      remove: jest.fn(),
    } as any);

    jest.spyOn(Keyboard, 'addListener').mockReturnValue({
      remove: jest.fn(),
    } as any);

    jest.spyOn(client, 'getConversations').mockResolvedValue([]);
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ADDR',
      handle: 'alice',
    });
    jest.spyOn(client, 'getMessages').mockResolvedValue([]);
    jest.spyOn(client, 'getNetwork').mockResolvedValue('mainnet');
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
    jest.spyOn(client, 'getExportedKey').mockResolvedValue({
      id: 'EXPORT_ADDR',
      passphrase: 'alpha bravo charlie delta',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('runs Restart sequence from conversation list menu for active keypair', async () => {
    const stopDeferred = createDeferred<void>();
    const startDeferred = createDeferred<void>();
    const stopMock = jest
      .spyOn(BingleJsi as any, 'stop')
      .mockImplementationOnce(() => stopDeferred.promise);
    const startMock = jest
      .spyOn(BingleJsi, 'start')
      .mockImplementationOnce(() => startDeferred.promise);
    const navigation = {
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider value={activeAccount}>
          <ConversationListScreen navigation={navigation} />
        </AccountContext.Provider>,
      );
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const menuButton = renderer!.root.findByProps({
      testID: 'conversation-header-menu-button',
    });

    ReactTestRenderer.act(() => {
      menuButton.props.onPress();
    });

    const restartOption = renderer!.root.findByProps({
      testID: 'conversation-menu-option-restart',
    });
    const exportOption = renderer!.root.findByProps({
      testID: 'conversation-menu-option-export-key',
    });

    expect(restartOption.props.disabled).toBe(false);
    expect(exportOption.props.disabled).toBe(false);

    ReactTestRenderer.act(() => {
      restartOption.props.onPress();
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(startMock).not.toHaveBeenCalled();
    expect(
      renderer!.root
        .findByProps({ testID: 'conversation-menu-option-restart' })
        .findByType(Text).props.children,
    ).toBe('Stopping');

    await ReactTestRenderer.act(async () => {
      stopDeferred.resolve();
      await Promise.resolve();
    });

    expect(startMock).toHaveBeenCalledTimes(1);
    expect(stopMock.mock.invocationCallOrder[0]).toBeLessThan(
      startMock.mock.invocationCallOrder[0],
    );
    expect(
      renderer!.root
        .findByProps({ testID: 'conversation-menu-option-restart' })
        .findByType(Text).props.children,
    ).toBe('Starting');

    await ReactTestRenderer.act(async () => {
      startDeferred.resolve();
      await Promise.resolve();
    });

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it('opens and dismisses Export Key page from conversation list menu', async () => {
    const navigation = {
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider value={activeAccount}>
          <ConversationListScreen navigation={navigation} />
        </AccountContext.Provider>,
      );
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const menuButton = renderer!.root.findByProps({
      testID: 'conversation-header-menu-button',
    });

    ReactTestRenderer.act(() => {
      menuButton.props.onPress();
    });

    const exportOption = renderer!.root.findByProps({
      testID: 'conversation-menu-option-export-key',
    });

    await ReactTestRenderer.act(async () => {
      await exportOption.props.onPress();
    });

    expect(client.getExportedKey).toHaveBeenCalledTimes(1);
    const overlay = renderer!.root.findByProps({
      testID: 'conversation-export-key-overlay',
    });
    const renderedText = renderer!.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
    expect(renderedText).toContain('EXPORT_ADDR');
    expect(renderedText).toContain('alpha bravo charlie delta');

    ReactTestRenderer.act(() => {
      overlay.props.onPress();
    });

    expect(
      renderer!.root.findAllByProps({
        testID: 'conversation-export-key-overlay',
      }),
    ).toHaveLength(0);

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it('enables Restart and Export Key from chat menu for active keypair', async () => {
    const navigation = { goBack: jest.fn() };
    const route = { params: { handle: 'alice', name: 'Alice' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider value={activeAccount}>
          <ChatScreen route={route} navigation={navigation} />
        </AccountContext.Provider>,
      );
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const menuButton = renderer!.root.findByProps({
      testID: 'chat-header-menu-button',
    });

    ReactTestRenderer.act(() => {
      menuButton.props.onPress();
    });

    const restartOption = renderer!.root.findByProps({
      testID: 'chat-menu-option-restart',
    });
    const exportOption = renderer!.root.findByProps({
      testID: 'chat-menu-option-export-key',
    });

    expect(restartOption.props.disabled).toBe(false);

    expect(exportOption.props.disabled).toBe(false);

    await ReactTestRenderer.act(async () => {
      await exportOption.props.onPress();
    });

    expect(client.getExportedKey).toHaveBeenCalledTimes(1);
    const overlay = renderer!.root.findByProps({
      testID: 'chat-export-key-overlay',
    });
    const renderedText = renderer!.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
    expect(renderedText).toContain('EXPORT_ADDR');
    expect(renderedText).toContain('alpha bravo charlie delta');

    ReactTestRenderer.act(() => {
      overlay.props.onPress();
    });

    expect(
      renderer!.root.findAllByProps({ testID: 'chat-export-key-overlay' }),
    ).toHaveLength(0);

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it('opens the About screen from the conversation list menu', async () => {
    const navigation = {
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider value={activeAccount}>
          <ConversationListScreen navigation={navigation} />
        </AccountContext.Provider>,
      );
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    // The header shows the network next to the app version, e.g. "mainnet 0.2.5".
    const headerText = renderer!.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');
    expect(headerText).toContain('mainnet');

    ReactTestRenderer.act(() => {
      renderer!.root
        .findByProps({ testID: 'conversation-header-menu-button' })
        .props.onPress();
    });

    ReactTestRenderer.act(() => {
      renderer!.root
        .findByProps({ testID: 'conversation-menu-option-about' })
        .props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('About');

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it.each([true, false])(
    'offers Delete my account when the engine can delete (%p), opening its screen',
    async canDelete => {
      jest.spyOn(client, 'canDeleteAccount').mockReturnValue(canDelete);
      const navigation = {
        navigate: jest.fn(),
        addListener: jest.fn(() => jest.fn()),
      };
      let renderer: ReactTestRenderer.ReactTestRenderer;

      await ReactTestRenderer.act(async () => {
        renderer = ReactTestRenderer.create(
          <AccountContext.Provider value={activeAccount}>
            <ConversationListScreen navigation={navigation} />
          </AccountContext.Provider>,
        );
      });

      ReactTestRenderer.act(() => {
        renderer!.root
          .findByProps({ testID: 'conversation-header-menu-button' })
          .props.onPress();
      });

      const items = renderer!.root.findAll(
        node =>
          node.props.testID === 'conversation-menu-option-delete-account' &&
          typeof node.props.onPress === 'function',
      );
      expect(items.length > 0).toBe(canDelete);
      if (canDelete) {
        ReactTestRenderer.act(() => {
          items[0].props.onPress();
        });
        expect(navigation.navigate).toHaveBeenCalledWith('DeleteAccount');
      }

      ReactTestRenderer.act(() => {
        renderer!.unmount();
      });
    },
  );

  it('opens the About screen from the chat menu', async () => {
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    const route = { params: { handle: 'alice', name: 'Alice' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider value={activeAccount}>
          <ChatScreen route={route} navigation={navigation} />
        </AccountContext.Provider>,
      );
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    ReactTestRenderer.act(() => {
      renderer!.root
        .findByProps({ testID: 'chat-header-menu-button' })
        .props.onPress();
    });

    ReactTestRenderer.act(() => {
      renderer!.root
        .findByProps({ testID: 'chat-menu-option-about' })
        .props.onPress();
    });

    expect(navigation.navigate).toHaveBeenCalledWith('About');

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it('keeps Restart disabled from chat menu when keypair is not active', async () => {
    // ACTIVE state is sourced from AccountContext now; provide an inactive account
    // so the menu options (Restart / Export Key) stay disabled.
    const inactiveAccount = {
      myHandle: null,
      isActive: false,
      onAccountDeleted: () => {},
    };
    const stopMock = jest.spyOn(BingleJsi as any, 'stop');
    const startMock = jest.spyOn(BingleJsi, 'start');
    const navigation = { goBack: jest.fn() };
    const route = { params: { handle: 'alice', name: 'Alice' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider value={inactiveAccount}>
          <ChatScreen route={route} navigation={navigation} />
        </AccountContext.Provider>,
      );
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const menuButton = renderer!.root.findByProps({
      testID: 'chat-header-menu-button',
    });

    ReactTestRenderer.act(() => {
      menuButton.props.onPress();
    });

    const restartOption = renderer!.root.findByProps({
      testID: 'chat-menu-option-restart',
    });
    const exportOption = renderer!.root.findByProps({
      testID: 'chat-menu-option-export-key',
    });

    expect(restartOption.props.disabled).toBe(true);
    expect(exportOption.props.disabled).toBe(true);

    ReactTestRenderer.act(() => {
      restartOption.props.onPress();
    });

    ReactTestRenderer.act(() => {
      exportOption.props.onPress();
    });

    expect(stopMock).not.toHaveBeenCalled();
    expect(startMock).not.toHaveBeenCalled();
    expect(client.getExportedKey).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });
});
