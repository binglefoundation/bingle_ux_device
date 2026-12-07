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
    // A fresh array each load, as the client returns, so the screen re-renders.
    jest.spyOn(client, 'getMessages').mockImplementation(async () => []);
    jest.spyOn(client, 'getNatType').mockResolvedValue('Restricted');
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

    (client.markConversationRead as jest.Mock).mockClear();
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
