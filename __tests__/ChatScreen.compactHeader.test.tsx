import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Keyboard, Platform } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

const mockWindow = { width: 1280, height: 800, scale: 1, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockWindow,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

type KeyboardHandler = (event?: {
  endCoordinates?: { height: number };
}) => void;

// Issue #42: on Android in landscape a docked keyboard leaves little height, so the
// chat header drops the avatar and the network and version row.
describe('ChatScreen compact header', () => {
  const handlers = new Map<string, KeyboardHandler>();

  beforeEach(() => {
    handlers.clear();
    jest.replaceProperty(Platform, 'OS', 'android');
    mockWindow.width = 1280;
    mockWindow.height = 800;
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

  const keyboard = async (event: 'Show' | 'Hide', height?: number) => {
    const handler = [...handlers.entries()].find(([name]) =>
      name.endsWith(event),
    )?.[1];
    expect(handler).toBeDefined();
    await ReactTestRenderer.act(async () => {
      handler?.(
        height === undefined ? undefined : { endCoordinates: { height } },
      );
    });
  };

  const hasLabel = (
    testRenderer: ReactTestRenderer.ReactTestRenderer,
    testID: string,
  ) =>
    testRenderer.root.findAll(node => node.props.testID === testID).length > 0;

  it('drops the network and version row while a docked keyboard is up, and restores it', async () => {
    const testRenderer = await renderChat();
    expect(hasLabel(testRenderer, 'chat-network-label')).toBe(true);

    await keyboard('Show', 490);
    expect(hasLabel(testRenderer, 'chat-network-label')).toBe(false);
    expect(hasLabel(testRenderer, 'chat-version-label')).toBe(false);
    expect(hasLabel(testRenderer, 'chat-header-name')).toBe(true);

    await keyboard('Hide');
    expect(hasLabel(testRenderer, 'chat-network-label')).toBe(true);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('keeps the full header in portrait', async () => {
    mockWindow.width = 800;
    mockWindow.height = 1280;
    const testRenderer = await renderChat();
    await keyboard('Show', 490);
    expect(hasLabel(testRenderer, 'chat-network-label')).toBe(true);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('keeps the full header for a floating keyboard', async () => {
    const testRenderer = await renderChat();
    await keyboard('Show', 0);
    expect(hasLabel(testRenderer, 'chat-network-label')).toBe(true);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
