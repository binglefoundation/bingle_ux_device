import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Text } from 'react-native';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const conversation = (handle: string) => ({
  contact: { id: handle, name: handle, handle },
  lastMessage: {
    id: `${handle}-1`,
    text: `from ${handle}`,
    sender: handle,
    sentAt: '2026-11-18T05:00:00.000Z',
  },
  unreadCount: 0,
});

// The list reloads when it regains focus (issue bingle_ux_rn#200), so a conversation
// blocked or unblocked on another screen leaves or rejoins it on return.
describe('ConversationListScreen focus reload', () => {
  let focusListener: (() => void) | undefined;
  const unsubscribeFocus = jest.fn();
  const navigation = {
    navigate: jest.fn(),
    addListener: jest.fn((event: string, listener: () => void) => {
      if (event === 'focus') {
        focusListener = listener;
      }
      return unsubscribeFocus;
    }),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    focusListener = undefined;
    jest
      .spyOn(client, 'getConversations')
      .mockResolvedValue([conversation('bob'), conversation('carol')]);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Restricted' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderScreen = async () => {
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ConversationListScreen navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  // Each row shows its last message, "from <handle>".
  const rows = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    testRenderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .filter(
        (children): children is string =>
          typeof children === 'string' && children.startsWith('from '),
      );

  it('drops a conversation blocked elsewhere when the list regains focus', async () => {
    const testRenderer = await renderScreen();
    expect(rows(testRenderer)).toEqual(['from bob', 'from carol']);

    // bob is blocked on another screen; the client no longer returns him.
    (client.getConversations as jest.Mock).mockResolvedValue([
      conversation('carol'),
    ]);
    expect(focusListener).toBeDefined();
    await ReactTestRenderer.act(async () => {
      focusListener!();
    });

    expect(rows(testRenderer)).toEqual(['from carol']);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('stops listening for focus when unmounted', async () => {
    const testRenderer = await renderScreen();
    ReactTestRenderer.act(() => testRenderer.unmount());
    // Every focus subscription made (one per effect run) is removed.
    const subscribed = navigation.addListener.mock.calls.filter(
      ([event]) => event === 'focus',
    ).length;
    expect(subscribed).toBeGreaterThan(0);
    expect(unsubscribeFocus).toHaveBeenCalledTimes(subscribed);
  });
});
