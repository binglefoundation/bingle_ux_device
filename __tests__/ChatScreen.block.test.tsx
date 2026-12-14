// Blocking from a conversation (issue bingle_ux_rn#34): the header menu and the message
// long-press menu offer Block when the build enables it, and blocking leaves
// the conversation.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, AlertButton } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { client, Message } from '../src/api/client';
import * as report from '../src/api/report';
import * as blocking from '../src/api/blocking';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const MESSAGES: Message[] = [
  {
    id: 'received',
    text: 'hi from bob',
    sender: 'bob',
    sentAt: new Date(Date.UTC(2026, 9, 15, 12)).toISOString(),
    signature: 'sig',
    algoAddress: 'BOB_ADDR',
  },
];

describe('ChatScreen blocking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(client, 'getMessages').mockResolvedValue(MESSAGES);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ALICE_ADDR',
      handle: 'alice',
    });
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: true, reportHandle: 'rep' });
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async (enabled: boolean) => {
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(enabled);
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    const route = { params: { handle: 'bob', name: 'Bob' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreen route={route} navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return { renderer: renderer!, navigation };
  };

  const openMenu = async (renderer: ReactTestRenderer.ReactTestRenderer) => {
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'chat-header-menu-button' })
        .props.onPress();
    });
  };

  it('blocks from the header menu with the peer address, then leaves', async () => {
    jest.spyOn(blocking, 'confirmAndBlock').mockResolvedValue(true);
    const { renderer, navigation } = await render(true);
    await openMenu(renderer);

    const item = renderer.root.findByProps({
      testID: 'chat-menu-option-block',
    });
    await ReactTestRenderer.act(async () => {
      await item.props.onPress();
    });

    expect(blocking.confirmAndBlock).toHaveBeenCalledWith('bob', 'BOB_ADDR');
    expect(navigation.goBack).toHaveBeenCalled();

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('stays in the conversation when the block is cancelled', async () => {
    jest.spyOn(blocking, 'confirmAndBlock').mockResolvedValue(false);
    const { renderer, navigation } = await render(true);
    await openMenu(renderer);

    await ReactTestRenderer.act(async () => {
      await renderer.root
        .findByProps({ testID: 'chat-menu-option-block' })
        .props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('offers Block in the message long-press menu', async () => {
    jest.spyOn(blocking, 'confirmAndBlock').mockResolvedValue(true);
    const { renderer } = await render(true);

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'message-bubble-received' })
        .props.onLongPress({ nativeEvent: { pageX: 10, pageY: 20 } });
    });

    const buttons = (Alert.alert as jest.Mock).mock
      .calls[0][2] as AlertButton[];
    expect(buttons.map(b => b.text)).toEqual([
      'Info',
      'Report',
      'Block',
      'Cancel',
    ]);
    await ReactTestRenderer.act(async () => {
      buttons[2].onPress?.();
    });
    expect(blocking.confirmAndBlock).toHaveBeenCalledWith('bob', 'BOB_ADDR');

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('hides Block when the build disables it', async () => {
    const { renderer } = await render(false);
    await openMenu(renderer);

    expect(
      renderer.root.findAllByProps({ testID: 'chat-menu-option-block' }),
    ).toHaveLength(0);
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'message-bubble-received' })
        .props.onLongPress({ nativeEvent: { pageX: 10, pageY: 20 } });
    });
    const buttons = (Alert.alert as jest.Mock).mock
      .calls[0][2] as AlertButton[];
    expect(buttons.map(b => b.text)).not.toContain('Block');

    ReactTestRenderer.act(() => renderer.unmount());
  });
});
