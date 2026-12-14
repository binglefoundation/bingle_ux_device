// Long-press menu on a received message (issue bingle_ux_rn#33): Info and, when the build
// enables reporting, Report.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert } from 'react-native';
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
  {
    id: 'sent',
    text: 'hi from me',
    sender: 'me',
    sentAt: new Date(Date.UTC(2026, 9, 15, 12, 1)).toISOString(),
  },
];

describe('ChatScreen message long-press', () => {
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
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async (enabled: boolean) => {
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled, reportHandle: enabled ? 'rep' : null });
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

  const longPress = async (
    renderer: ReactTestRenderer.ReactTestRenderer,
    id: string,
  ) => {
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: `message-bubble-${id}` })
        .props.onLongPress({ nativeEvent: { pageX: 10, pageY: 20 } });
    });
  };

  it('offers Info and Report, and Report opens the report flow', async () => {
    const { renderer, navigation } = await render(true);
    await longPress(renderer, 'received');

    expect(Alert.alert).toHaveBeenCalledTimes(1);
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    expect(buttons.map((b: { text: string }) => b.text)).toEqual([
      'Info',
      'Report',
      'Cancel',
    ]);

    buttons[1].onPress();
    expect(navigation.navigate).toHaveBeenCalledWith('Report', {
      handle: 'bob',
      messageId: 'received',
    });

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('goes straight to Info when reporting is disabled', async () => {
    const { renderer, navigation } = await render(false);
    await longPress(renderer, 'received');

    expect(Alert.alert).not.toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('has no long-press menu on messages the user sent', async () => {
    const { renderer } = await render(true);
    expect(
      renderer.root.findByProps({ testID: 'message-bubble-sent' }).props
        .onLongPress,
    ).toBeUndefined();

    ReactTestRenderer.act(() => renderer.unmount());
  });
});
