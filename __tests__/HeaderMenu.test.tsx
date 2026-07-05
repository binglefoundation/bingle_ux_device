import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, Keyboard, Text } from 'react-native';
import { BingleJsi } from 'react-native-bingle-jsi';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import ChatScreen from '../src/screens/ChatScreen';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const createDeferred = <T,>() => {
  let resolvePromise: (value: T | PromiseLike<T>) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    resolvePromise = resolve;
  });

  return {
    promise,
    resolve: resolvePromise,
  };
};

describe('Header menu actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    jest.spyOn(DeviceEventEmitter, 'addListener').mockReturnValue({
      remove: jest.fn(),
    } as any);

    jest.spyOn(Keyboard, 'addListener').mockReturnValue({
      remove: jest.fn(),
    } as any);

    jest.spyOn(client, 'getConversations').mockResolvedValue([]);
    jest.spyOn(client, 'getNatType').mockResolvedValue('Unknown');
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ADDR',
      handle: 'alice',
    });
    jest.spyOn(client, 'getMessages').mockResolvedValue([]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('runs Restart sequence from conversation list menu for active keypair', async () => {
    const stopDeferred = createDeferred<void>();
    const startDeferred = createDeferred<void>();
    const stopMock = jest.spyOn(BingleJsi as any, 'stop').mockImplementationOnce(() => stopDeferred.promise);
    const startMock = jest.spyOn(BingleJsi, 'start').mockImplementationOnce(() => startDeferred.promise);
    const navigation = { navigate: jest.fn() };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ConversationListScreen navigation={navigation} />);
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const menuButton = renderer!.root.findByProps({ testID: 'conversation-header-menu-button' });

    ReactTestRenderer.act(() => {
      menuButton.props.onPress();
    });

    const restartOption = renderer!.root.findByProps({ testID: 'conversation-menu-option-restart' });
    const exportOption = renderer!.root.findByProps({ testID: 'conversation-menu-option-export-key' });

    expect(restartOption.props.disabled).toBe(false);
    expect(exportOption.props.disabled).toBe(true);

    ReactTestRenderer.act(() => {
      restartOption.props.onPress();
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(startMock).not.toHaveBeenCalled();
    expect(
      renderer!
        .root
        .findByProps({ testID: 'conversation-menu-option-restart' })
        .findByType(Text)
        .props.children
    ).toBe('Stopping');

    await ReactTestRenderer.act(async () => {
      stopDeferred.resolve();
      await Promise.resolve();
    });

    expect(startMock).toHaveBeenCalledTimes(1);
    expect(stopMock.mock.invocationCallOrder[0]).toBeLessThan(startMock.mock.invocationCallOrder[0]);
    expect(
      renderer!
        .root
        .findByProps({ testID: 'conversation-menu-option-restart' })
        .findByType(Text)
        .props.children
    ).toBe('Starting');

    await ReactTestRenderer.act(async () => {
      startDeferred.resolve();
      await Promise.resolve();
    });

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it('enables Restart and keeps Export Key disabled from chat menu for active keypair', async () => {
    const navigation = { goBack: jest.fn() };
    const route = { params: { handle: 'alice', name: 'Alice' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen route={route} navigation={navigation} />);
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const menuButton = renderer!.root.findByProps({ testID: 'chat-header-menu-button' });

    ReactTestRenderer.act(() => {
      menuButton.props.onPress();
    });

    const restartOption = renderer!.root.findByProps({ testID: 'chat-menu-option-restart' });
    const exportOption = renderer!.root.findByProps({ testID: 'chat-menu-option-export-key' });

    expect(restartOption.props.disabled).toBe(false);
    expect(exportOption.props.disabled).toBe(true);

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it('keeps Restart disabled from chat menu when keypair is not active', async () => {
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'FUNDED',
      requiredAlgo: 0,
      address: 'ADDR',
      handle: 'alice',
    });

    const stopMock = jest.spyOn(BingleJsi as any, 'stop');
    const startMock = jest.spyOn(BingleJsi, 'start');
    const navigation = { goBack: jest.fn() };
    const route = { params: { handle: 'alice', name: 'Alice' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(<ChatScreen route={route} navigation={navigation} />);
    });

    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    const menuButton = renderer!.root.findByProps({ testID: 'chat-header-menu-button' });

    ReactTestRenderer.act(() => {
      menuButton.props.onPress();
    });

    const restartOption = renderer!.root.findByProps({ testID: 'chat-menu-option-restart' });

    expect(restartOption.props.disabled).toBe(true);

    ReactTestRenderer.act(() => {
      restartOption.props.onPress();
    });

    expect(stopMock).not.toHaveBeenCalled();
    expect(startMock).not.toHaveBeenCalled();

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });
});
