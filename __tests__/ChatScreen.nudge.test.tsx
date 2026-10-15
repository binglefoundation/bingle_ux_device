import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, TouchableOpacity } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import CheckingForMessages from '../src/components/CheckingForMessages';
import { NudgeContext, type Nudge } from '../src/context/NudgeContext';
import { client, Message } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

// The nudge-tap "checking for messages…" banner is rendered by the Chat screen
// below its header and cleared when a new inbound message lands (issue #12).
describe('ChatScreen nudge affordance', () => {
  beforeEach(() => {
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest.clearAllMocks();
    jest.spyOn(client, 'getMessages').mockResolvedValue([]);
    jest.spyOn(client, 'getNatType').mockResolvedValue('Restricted');
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderChat = async (nudge: Nudge) => {
    const route = { params: { handle: 'bob', name: 'Bob' } };
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <NudgeContext.Provider value={nudge}>
          <ChatScreen route={route} navigation={navigation} />
        </NudgeContext.Provider>,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  const banner = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    testRenderer.root.findByType(CheckingForMessages).props.visible;

  it('shows the banner while checking, hides it otherwise', async () => {
    const idle = await renderChat({
      checkingForMessages: false,
      dismissCheckingForMessages: jest.fn(),
    });
    expect(banner(idle)).toBe(false);
    ReactTestRenderer.act(() => idle.unmount());

    const checking = await renderChat({
      checkingForMessages: true,
      dismissCheckingForMessages: jest.fn(),
    });
    expect(banner(checking)).toBe(true);
    ReactTestRenderer.act(() => checking.unmount());
  });

  it('dismisses when a new inbound message arrives after the tap', async () => {
    const dismiss = jest.fn();
    const testRenderer = await renderChat({
      checkingForMessages: true,
      dismissCheckingForMessages: dismiss,
    });

    // Baseline snapshotted at 0 inbound; nothing to dismiss yet.
    expect(dismiss).not.toHaveBeenCalled();

    // A new inbound message lands: onMessage triggers a refetch that now returns
    // one received message, so the affordance clears.
    const inbound: Message = {
      id: 'm1',
      text: 'hi',
      sender: 'bob',
      sentAt: new Date().toISOString(),
    };
    (client.getMessages as jest.Mock).mockResolvedValue([inbound]);
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage');
      await Promise.resolve();
    });

    expect(dismiss).toHaveBeenCalled();
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('does not dismiss when only an outbound (own) message is added', async () => {
    const dismiss = jest.fn();
    const testRenderer = await renderChat({
      checkingForMessages: true,
      dismissCheckingForMessages: dismiss,
    });

    const outbound: Message = {
      id: 'm1',
      text: 'mine',
      sender: 'me',
      sentAt: new Date().toISOString(),
    };
    (client.getMessages as jest.Mock).mockResolvedValue([outbound]);
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage');
      await Promise.resolve();
    });

    expect(dismiss).not.toHaveBeenCalled();
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('dismisses when the banner is tapped', async () => {
    const dismiss = jest.fn();
    const testRenderer = await renderChat({
      checkingForMessages: true,
      dismissCheckingForMessages: dismiss,
    });

    const pressable = testRenderer.root
      .findByType(CheckingForMessages)
      .findByType(TouchableOpacity);
    await ReactTestRenderer.act(async () => {
      pressable.props.onPress();
    });

    expect(dismiss).toHaveBeenCalledTimes(1);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
