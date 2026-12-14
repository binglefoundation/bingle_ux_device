import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, Text } from 'react-native';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import { client, READ_STATE_CHANGED_EVENT } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const conversation = (handle: string, unreadCount: number) => ({
  contact: { id: handle, name: handle, handle },
  lastMessage: {
    id: `${handle}-1`,
    text: `from ${handle}`,
    sender: handle,
    sentAt: '2026-11-18T05:00:00.000Z',
  },
  unreadCount,
});

// Unread markers on the conversation list (issue bingle_ux_rn#180).
describe('ConversationListScreen unread markers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(client, 'getConversations')
      .mockResolvedValue([conversation('bob', 2), conversation('carol', 0)]);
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
        <ConversationListScreen
          navigation={{
            navigate: jest.fn(),
            addListener: jest.fn(() => jest.fn()),
          }}
        />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  const marker = (
    testRenderer: ReactTestRenderer.ReactTestRenderer,
    handle: string,
  ) =>
    testRenderer.root.findAll(
      node =>
        node.props.testID === `conversation-unread-${handle}` &&
        typeof node.type !== 'string',
    );

  it('shows the unread count only on conversations with unread messages', async () => {
    const testRenderer = await renderScreen();

    const [bob] = marker(testRenderer, 'bob');
    expect(bob.findByType(Text).props.children).toBe(2);
    expect(marker(testRenderer, 'carol')).toHaveLength(0);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('refreshes when a conversation is read', async () => {
    const testRenderer = await renderScreen();
    (client.getConversations as jest.Mock).mockResolvedValue([
      conversation('bob', 0),
      conversation('carol', 0),
    ]);

    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit(READ_STATE_CHANGED_EVENT);
    });

    expect(marker(testRenderer, 'bob')).toHaveLength(0);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
