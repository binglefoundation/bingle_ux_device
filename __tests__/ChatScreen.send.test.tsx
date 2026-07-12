import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { TextInput, TouchableOpacity } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { SendIcon } from '../src/components/Icons';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const mockShowBoundary = jest.fn();
jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: mockShowBoundary }),
}));

const NOTICE = "Couldn't send — you appear to be offline. Try again when you're reconnected.";

describe('ChatScreen send failures', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(client, 'getMessages').mockResolvedValue([]);
    jest.spyOn(client, 'getNatType').mockResolvedValue('Unknown');
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ADDR',
      handle: 'me',
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const renderChat = async () => {
    const route = { params: { handle: 'bob', name: 'Bob' } };
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ChatScreen route={route} navigation={navigation} />
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  const send = async (testRenderer: ReactTestRenderer.ReactTestRenderer, text: string) => {
    const input = testRenderer.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText(text);
    });
    const sendButton = testRenderer.root
      .findAllByType(TouchableOpacity)
      .find(node => node.findAllByType(SendIcon).length > 0);
    if (!sendButton) {
      throw new Error('Send button not found');
    }
    await ReactTestRenderer.act(async () => {
      await sendButton.props.onPress();
    });
  };

  it('shows an inline notice and does not crash on a transient send error', async () => {
    jest.spyOn(client, 'queueMessage').mockRejectedValue(new Error('NoBlockchain'));

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello there');

    // Recoverable: the ErrorBoundary is NOT invoked...
    expect(mockShowBoundary).not.toHaveBeenCalled();
    // ...an inline notice is shown, and the typed text is preserved for retry.
    expect(testRenderer.root.findByProps({ children: NOTICE })).toBeTruthy();
    expect(testRenderer.root.findByType(TextInput).props.value).toBe('hello there');

    // Typing again clears the notice.
    await ReactTestRenderer.act(async () => {
      testRenderer.root.findByType(TextInput).props.onChangeText('hello there!');
    });
    expect(testRenderer.root.findAllByProps({ children: NOTICE })).toHaveLength(0);

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });

  it('still escalates a genuinely fatal send error to the ErrorBoundary', async () => {
    jest.spyOn(client, 'queueMessage').mockRejectedValue(new Error('corrupt state'));

    const testRenderer = await renderChat();
    await send(testRenderer, 'hello');

    expect(mockShowBoundary).toHaveBeenCalledTimes(1);
    expect(testRenderer.root.findAllByProps({ children: NOTICE })).toHaveLength(0);

    ReactTestRenderer.act(() => {
      testRenderer.unmount();
    });
  });
});
