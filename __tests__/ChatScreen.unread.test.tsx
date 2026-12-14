import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { AppState, DeviceEventEmitter } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

// A stable showBoundary, as the real hook gives: a new one each render would
// reload the messages on every render.
jest.mock('react-error-boundary', () => {
  const errorBoundary = { showBoundary: jest.fn() };
  return { useErrorBoundary: () => errorBoundary };
});

// Reading a conversation marks it read (issue bingle_ux_rn#180).
describe('ChatScreen marks the conversation read', () => {
  let appStateHandler: (state: string) => void = () => {};
  let focusHandler: () => void = () => {};

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    // A fresh array each load, as the client returns.
    jest.spyOn(client, 'getMessages').mockImplementation(async () => []);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Restricted' });
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'markConversationRead').mockResolvedValue(undefined);
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_type: string, handler: any) => {
        appStateHandler = handler;
        return { remove: jest.fn() } as any;
      });
    AppState.currentState = 'active';
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderChat = async (focused = () => true) => {
    const route = { params: { handle: 'bob', name: 'Bob' } };
    const navigation = {
      goBack: jest.fn(),
      navigate: jest.fn(),
      isFocused: jest.fn(focused),
      addListener: jest.fn((_event: string, handler: () => void) => {
        focusHandler = handler;
        return jest.fn();
      }),
    };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ChatScreen route={route} navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  it('on opening and when a message arrives while open', async () => {
    const testRenderer = await renderChat();
    expect(client.markConversationRead).toHaveBeenCalledWith('bob');

    // A reload that finds nothing new doesn't mark it read again (issue #30).
    (client.markConversationRead as jest.Mock).mockClear();
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage');
    });
    expect(client.markConversationRead).not.toHaveBeenCalled();

    (client.getMessages as jest.Mock).mockImplementation(async () => [
      {
        id: 'b1',
        text: 'hi',
        sender: 'bob',
        sentAt: '2026-12-14T10:00:00.000Z',
        deliveredAt: '2026-12-14T10:00:01.000Z',
      },
    ]);
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage');
    });
    expect(client.markConversationRead).toHaveBeenCalledWith('bob');
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('on returning from the background or another screen', async () => {
    const testRenderer = await renderChat();
    (client.markConversationRead as jest.Mock).mockClear();

    await ReactTestRenderer.act(async () => appStateHandler('active'));
    expect(client.markConversationRead).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => focusHandler());
    expect(client.markConversationRead).toHaveBeenCalledTimes(2);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('not while the app is in the background', async () => {
    AppState.currentState = 'background';
    const testRenderer = await renderChat();
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage');
    });
    expect(client.markConversationRead).not.toHaveBeenCalled();
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('not while another screen covers it', async () => {
    const testRenderer = await renderChat(() => false);
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage');
    });
    expect(client.markConversationRead).not.toHaveBeenCalled();
    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});

// While a message is pending the screen reloads every 2 seconds. Each app
// record save rewrites the engine's whole state file, so a reload that finds
// nothing new must not save (issue #30). This runs the real client over the
// mocked engine.
describe('ChatScreen polling a pending message', () => {
  const { BingleJsi } = jest.requireMock('react-native-bingle-jsi');
  const POLL_MS = 2000;

  const received = (id: string, at: number) => ({
    id,
    sender_handle: 'bob',
    recipient_handles: ['mock-handle'],
    timestamp: at,
    text: 'hi',
  });
  const pending = (progress: number, at: number) => ({
    id: 'm1',
    sender_handle: 'mock-handle',
    recipient_handles: ['bob'],
    timestamp: at,
    text: 'are you there?',
    progress,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Restricted' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
    jest
      .spyOn(AppState, 'addEventListener')
      .mockReturnValue({ remove: jest.fn() } as any);
    AppState.currentState = 'active';
    // The conversation was last read before bob's message arrived.
    BingleJsi.appRecord.mockImplementation(async (name: string) =>
      name === 'read_state'
        ? JSON.stringify({ since: 1000, lastRead: {} })
        : null,
    );
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const readStateSaves = () =>
    BingleJsi.setAppRecord.mock.calls.filter(
      ([name]: [string]) => name === 'read_state',
    ).length;

  const tick = async (times: number) => {
    for (let i = 0; i < times; i++) {
      await ReactTestRenderer.act(async () => {
        await jest.advanceTimersByTimeAsync(POLL_MS);
      });
    }
  };

  it('saves the state only when a message arrives, not on every poll', async () => {
    const bobMessage = received('b1', Date.now() - 60_000);
    const sentAt = Date.now() - 30_000;
    let progress = 0.25;
    BingleJsi.getMessages.mockImplementation(async () => [
      bobMessage,
      pending(progress, sentAt),
    ]);
    const navigation = {
      goBack: jest.fn(),
      navigate: jest.fn(),
      isFocused: jest.fn(() => true),
      addListener: jest.fn(() => jest.fn()),
    };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ChatScreen
          route={{ params: { handle: 'bob', name: 'Bob' } }}
          navigation={navigation}
        />,
      );
    });
    await tick(1);
    // Opening marks bob's message read.
    expect(readStateSaves()).toBe(1);
    const getMessagesCalls = BingleJsi.getMessages.mock.calls.length;

    // The pending message keeps the poll running, but nothing changes.
    await tick(5);
    expect(BingleJsi.getMessages.mock.calls.length).toBeGreaterThanOrEqual(
      getMessagesCalls + 5,
    );
    expect(readStateSaves()).toBe(1);

    // Its progress still reaches the screen, without a save.
    progress = 0.5;
    await tick(2);
    expect(readStateSaves()).toBe(1);

    // A new message from bob is marked read, once.
    const newer = received('b2', Date.now());
    BingleJsi.getMessages.mockImplementation(async () => [
      bobMessage,
      newer,
      pending(progress, sentAt),
    ]);
    await tick(3);
    expect(readStateSaves()).toBe(2);

    ReactTestRenderer.act(() => testRenderer!.unmount());
  });
});
