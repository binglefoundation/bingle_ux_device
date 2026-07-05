import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, Keyboard } from 'react-native';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import ChatScreen from '../src/screens/ChatScreen';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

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

  it('shows disabled Restart and Export Key options from conversation list menu', async () => {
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

    expect(restartOption.props.disabled).toBe(true);
    expect(exportOption.props.disabled).toBe(true);

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });

  it('shows disabled Restart and Export Key options from chat menu', async () => {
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

    expect(restartOption.props.disabled).toBe(true);
    expect(exportOption.props.disabled).toBe(true);

    ReactTestRenderer.act(() => {
      renderer!.unmount();
    });
  });
});
