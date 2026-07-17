import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { TextInput, TouchableOpacity, Text } from 'react-native';
import NewMessageScreen from '../src/screens/NewMessageScreen';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const flush = async () => {
  // Fire the 300ms search debounce, then let the async lookup chain settle.
  await ReactTestRenderer.act(async () => {
    jest.advanceTimersByTime(300);
  });
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
};

describe('NewMessageScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    // The remote handle lookup is gated on the transport being up; default online.
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const render = () => {
    const navigation = { goBack: jest.fn(), replace: jest.fn() };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    ReactTestRenderer.act(() => {
      testRenderer = ReactTestRenderer.create(
        <NewMessageScreen navigation={navigation} />,
      );
    });
    return { navigation, testRenderer: testRenderer! };
  };

  const type = async (
    renderer: ReactTestRenderer.ReactTestRenderer,
    text: string,
  ) => {
    const input = renderer.root.findByType(TextInput);
    await ReactTestRenderer.act(async () => {
      input.props.onChangeText(text);
    });
    await flush();
  };

  it('shows a partial match under its canonical handle after 3 characters', async () => {
    jest.spyOn(client, 'getContacts').mockResolvedValue([]);
    const partial = jest
      .spyOn(client, 'handleLookupPartial')
      .mockResolvedValue({ id: 'ALGO_ID', canonicalHandle: 'Alice_Smith' });

    const { testRenderer } = render();
    await type(testRenderer, 'ali');

    expect(partial).toHaveBeenCalledWith('ali');
    // The suggestion is displayed under the canonical handle, not the typed prefix.
    expect(
      testRenderer.root.findByProps({ children: 'Alice_Smith' }),
    ).toBeTruthy();
  });

  it('does not run a partial lookup with fewer than 3 characters', async () => {
    jest.spyOn(client, 'getContacts').mockResolvedValue([]);
    const partial = jest
      .spyOn(client, 'handleLookupPartial')
      .mockResolvedValue({ id: 'ALGO_ID', canonicalHandle: 'Alice_Smith' });

    const { testRenderer } = render();
    await type(testRenderer, 'al');

    expect(partial).not.toHaveBeenCalled();
  });

  it('skips the remote lookup and hints offline when the transport is down', async () => {
    jest.spyOn(client, 'getContacts').mockResolvedValue([]);
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(false);
    const partial = jest
      .spyOn(client, 'handleLookupPartial')
      .mockResolvedValue({ id: 'ALGO_ID', canonicalHandle: 'Alice_Smith' });

    const { testRenderer } = render();
    await type(testRenderer, 'ali');

    expect(partial).not.toHaveBeenCalled();
    expect(
      testRenderer.root.findByProps({ testID: 'new-message-offline-hint' }),
    ).toBeTruthy();
  });

  it('starts the conversation using the canonical handle', async () => {
    jest.spyOn(client, 'getContacts').mockResolvedValue([]);
    jest
      .spyOn(client, 'handleLookupPartial')
      .mockResolvedValue({ id: 'ALGO_ID', canonicalHandle: 'Alice_Smith' });
    jest.spyOn(client, 'addContact').mockResolvedValue({
      id: 'ALGO_ID',
      name: 'Alice_Smith',
      handle: 'Alice_Smith',
    });

    const { testRenderer, navigation } = render();
    await type(testRenderer, 'ali');

    const suggestion = testRenderer.root
      .findAllByType(TouchableOpacity)
      .find(node =>
        node.findAllByType(Text).some(t => t.props.children === 'Alice_Smith'),
      );
    expect(suggestion).toBeTruthy();

    await ReactTestRenderer.act(async () => {
      await suggestion!.props.onPress();
    });

    expect(navigation.replace).toHaveBeenCalledWith('Chat', {
      handle: 'Alice_Smith',
      name: 'Alice_Smith',
    });
  });
});
