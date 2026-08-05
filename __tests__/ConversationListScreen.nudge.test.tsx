import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, TouchableOpacity } from 'react-native';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import CheckingForMessages from '../src/components/CheckingForMessages';
import { NudgeContext, type Nudge } from '../src/context/NudgeContext';
import { client, Conversation } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

// The nudge-tap "checking for messages…" banner also appears on the conversation
// list, below its header, and clears when a new inbound message lands (#12).
describe('ConversationListScreen nudge affordance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(client, 'getConversations').mockResolvedValue([]);
    jest.spyOn(client, 'getNatType').mockResolvedValue('Restricted');
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderScreen = async (nudge: Nudge) => {
    const navigation = { navigate: jest.fn() };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <NudgeContext.Provider value={nudge}>
          <ConversationListScreen navigation={navigation} />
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

  const inboundConversation = (): Conversation => ({
    contact: { id: 'c1', name: 'Bob', handle: 'bob' },
    lastMessage: {
      id: 'm1',
      text: 'hi',
      sender: 'bob',
      timestamp: new Date().toISOString(),
    },
  });

  it('shows the banner while checking, hides it otherwise', async () => {
    const idle = await renderScreen({
      checkingForMessages: false,
      dismissCheckingForMessages: jest.fn(),
    });
    expect(banner(idle)).toBe(false);
    ReactTestRenderer.act(() => idle.unmount());

    const checking = await renderScreen({
      checkingForMessages: true,
      dismissCheckingForMessages: jest.fn(),
    });
    expect(banner(checking)).toBe(true);
    ReactTestRenderer.act(() => checking.unmount());
  });

  it('dismisses when a new inbound message arrives after the tap', async () => {
    const dismiss = jest.fn();
    const testRenderer = await renderScreen({
      checkingForMessages: true,
      dismissCheckingForMessages: dismiss,
    });

    expect(dismiss).not.toHaveBeenCalled();

    // A new inbound message advances a conversation's inbound lastMessage.
    (client.getConversations as jest.Mock).mockResolvedValue([
      inboundConversation(),
    ]);
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage');
      await Promise.resolve();
    });

    expect(dismiss).toHaveBeenCalled();
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('dismisses when the banner is tapped', async () => {
    const dismiss = jest.fn();
    const testRenderer = await renderScreen({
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
