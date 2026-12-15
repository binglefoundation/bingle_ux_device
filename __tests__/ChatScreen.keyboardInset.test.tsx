import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

const BOTTOM_INSET = 34;

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

type KeyboardHandler = (event?: {
  endCoordinates?: { height: number };
}) => void;

// Issue #42: on Android a floating keyboard, a hardware keyboard's toolbar or a stylus
// toolbar fires the keyboard-shown event without covering the gesture bar, so the
// composer keeps the bottom inset unless the keyboard is at least that tall.
describe('ChatScreen composer bottom inset', () => {
  const handlers = new Map<string, KeyboardHandler>();

  beforeEach(() => {
    handlers.clear();
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      eventName: string,
      handler: KeyboardHandler,
    ) => {
      handlers.set(eventName, handler);
      return { remove: jest.fn() };
    }) as never);
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest.spyOn(client, 'getMessages').mockResolvedValue([]);
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ADDR',
      handle: 'me',
    });
    jest.spyOn(client, 'getNatType').mockResolvedValue({ nat_type: 'Unknown' });
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
    jest.spyOn(client, 'algorandReachable').mockResolvedValue(true);
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderChat = async () => {
    const route = { params: { handle: 'bob', name: 'Bob' } };
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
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

  // The composer's toolbar: the nearest View above the message input with a bottom padding.
  const toolbarPaddingBottom = (
    testRenderer: ReactTestRenderer.ReactTestRenderer,
  ): number | undefined => {
    let node = testRenderer.root.findByType(TextInput).parent;
    while (node) {
      if (node.type === View) {
        const padding = StyleSheet.flatten(node.props.style)?.paddingBottom;
        if (typeof padding === 'number') {
          return padding;
        }
      }
      node = node.parent;
    }
    return undefined;
  };

  // Fires the keyboard-shown event (keyboardWillShow on iOS, keyboardDidShow on Android).
  const showKeyboard = async (height?: number) => {
    const handler = [...handlers.entries()].find(([name]) =>
      name.endsWith('Show'),
    )?.[1];
    expect(handler).toBeDefined();
    await ReactTestRenderer.act(async () => {
      handler?.(
        height === undefined ? undefined : { endCoordinates: { height } },
      );
    });
  };

  it('keeps the inset while the keyboard is hidden', async () => {
    const testRenderer = await renderChat();
    expect(toolbarPaddingBottom(testRenderer)).toBe(BOTTOM_INSET + 8);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('drops the inset when a full keyboard covers it, and restores it on hide', async () => {
    const testRenderer = await renderChat();
    await showKeyboard(300);
    expect(toolbarPaddingBottom(testRenderer)).toBe(8);
    const hideEvent = [...handlers.keys()].find(name => name.endsWith('Hide'));
    expect(hideEvent).toBeDefined();
    await ReactTestRenderer.act(async () => {
      handlers.get(hideEvent!)?.();
    });
    expect(toolbarPaddingBottom(testRenderer)).toBe(BOTTOM_INSET + 8);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('keeps the inset for a floating keyboard or toolbar shorter than the inset', async () => {
    const testRenderer = await renderChat();
    await showKeyboard(0);
    expect(toolbarPaddingBottom(testRenderer)).toBe(BOTTOM_INSET + 8);
    await showKeyboard(20);
    expect(toolbarPaddingBottom(testRenderer)).toBe(BOTTOM_INSET + 8);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('keeps the inset when the event carries no keyboard size', async () => {
    const testRenderer = await renderChat();
    await showKeyboard();
    expect(toolbarPaddingBottom(testRenderer)).toBe(BOTTOM_INSET + 8);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
