import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import DeleteAccountScreen, {
  deleteErrorText,
} from '../src/screens/DeleteAccountScreen';
import { AccountContext } from '../src/context/AccountContext';
import { client } from '../src/api/client';

// Delete my account (issue bingle_ux_rn#45): typing the handle enables the button, and a
// successful delete returns the app to first run.

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe('DeleteAccountScreen', () => {
  const HANDLE = 'quiet_otter';

  beforeEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    const onAccountDeleted = jest.fn();
    const navigation = { goBack: jest.fn() };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider
          value={{ myHandle: HANDLE, isActive: true, onAccountDeleted }}
        >
          <DeleteAccountScreen navigation={navigation} />
        </AccountContext.Provider>,
      );
    });
    const byId = (id: string) => renderer!.root.findByProps({ testID: id });
    const queryById = (id: string) =>
      renderer!.root.findAll(node => node.props.testID === id);
    const type = async (text: string) => {
      await ReactTestRenderer.act(async () => {
        byId('delete-account-handle-input').props.onChangeText(text);
      });
    };
    const confirm = async () => {
      await ReactTestRenderer.act(async () => {
        await byId('delete-account-confirm').props.onPress();
      });
    };
    const buttonText = () =>
      byId('delete-account-confirm')
        .findAllByType(Text)
        .map(node => node.props.children)
        .join('');
    return {
      renderer: renderer!,
      byId,
      queryById,
      type,
      confirm,
      buttonText,
      onAccountDeleted,
      navigation,
    };
  };

  it('keeps the button disabled until the exact handle is typed', async () => {
    const { byId, queryById, type } = await render();
    expect(byId('delete-account-confirm').props.disabled).toBe(true);
    expect(queryById('delete-account-mismatch')).toHaveLength(0);

    await type('quiet_otte');
    expect(byId('delete-account-confirm').props.disabled).toBe(true);
    expect(queryById('delete-account-mismatch').length).toBeGreaterThan(0);

    await type('Quiet_Otter');
    expect(byId('delete-account-confirm').props.disabled).toBe(true);

    await type(` ${HANDLE} `);
    expect(byId('delete-account-confirm').props.disabled).toBe(false);
    expect(queryById('delete-account-mismatch')).toHaveLength(0);
  });

  // Issue #79: the delete button sits below the handle field, so on iOS the
  // scroll view insets its content by the keyboard to let it scroll clear.
  it('lets the content scroll clear of the keyboard', async () => {
    const { byId } = await render();
    expect(
      byId('delete-account-scroll').props.automaticallyAdjustKeyboardInsets,
    ).toBe(true);
  });

  it('says the blockchain address stays funded, as the privacy policy does', async () => {
    const { renderer } = await render();
    const text = renderer.root
      .findAllByType(Text)
      .map(node => [].concat(node.props.children).join(''))
      .join(' ');
    expect(text).toContain('Your blockchain address stays funded');
    expect(text).not.toMatch(/Algorand account|ALGO|Bingle\$/);
  });

  it('does nothing when the button is pressed before the handle matches', async () => {
    const remove = jest.spyOn(client, 'deleteAccount');
    const { confirm } = await render();

    await confirm();

    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes and returns to first run when confirmed', async () => {
    const remove = jest
      .spyOn(client, 'deleteAccount')
      .mockResolvedValue(undefined);
    const { type, confirm, onAccountDeleted } = await render();

    await type(HANDLE);
    await confirm();

    expect(remove).toHaveBeenCalledTimes(1);
    expect(onAccountDeleted).toHaveBeenCalledTimes(1);
  });

  it('shows progress while deleting', async () => {
    let finish: () => void = () => {};
    jest.spyOn(client, 'deleteAccount').mockReturnValue(
      new Promise<void>(resolve => {
        finish = resolve;
      }),
    );
    const { byId, type, buttonText, onAccountDeleted } = await render();
    await type(HANDLE);

    await ReactTestRenderer.act(async () => {
      byId('delete-account-confirm').props.onPress();
    });
    expect(buttonText()).toContain('Deleting your account');
    expect(byId('delete-account-confirm').props.disabled).toBe(true);
    expect(byId('delete-account-cancel').props.disabled).toBe(true);

    await ReactTestRenderer.act(async () => {
      finish();
    });
    expect(onAccountDeleted).toHaveBeenCalledTimes(1);
  });

  it('shows the failure and offers a retry, staying signed in', async () => {
    const remove = jest
      .spyOn(client, 'deleteAccount')
      .mockRejectedValueOnce(new Error('NoBlockchain'))
      .mockResolvedValueOnce(undefined);
    const { byId, type, confirm, buttonText, onAccountDeleted } =
      await render();
    await type(HANDLE);

    await confirm();
    expect(onAccountDeleted).not.toHaveBeenCalled();
    expect(byId('delete-account-error').props.children).toContain(
      "Can't reach the Algorand network",
    );
    expect(buttonText()).toBe('Try again');
    expect(byId('delete-account-confirm').props.disabled).toBe(false);

    await confirm();
    expect(remove).toHaveBeenCalledTimes(2);
    expect(onAccountDeleted).toHaveBeenCalledTimes(1);
  });

  it('cancels back without deleting', async () => {
    const remove = jest.spyOn(client, 'deleteAccount');
    const { byId, navigation } = await render();

    await ReactTestRenderer.act(async () => {
      byId('delete-account-cancel').props.onPress();
    });

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(remove).not.toHaveBeenCalled();
  });

  it('says what each engine failure means', () => {
    expect(deleteErrorText(new Error('NoBlockchain'))).toContain(
      'nothing was deleted',
    );
    expect(deleteErrorText(new Error('Retryable: opt-out failed'))).toContain(
      "Couldn't remove your handle",
    );
    expect(deleteErrorText(new Error('InternalError: unlink'))).toContain(
      'Try again to finish',
    );
    expect(deleteErrorText(new Error('boom'))).toContain('boom');
  });

  it('drops the reason= prefix the Android bridge sends', () => {
    expect(deleteErrorText(new Error('reason=node timed out'))).toBe(
      "Couldn't delete your account: node timed out. Try again.",
    );
  });
});
