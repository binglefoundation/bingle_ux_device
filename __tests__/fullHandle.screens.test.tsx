import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import ChatScreen from '../src/screens/ChatScreen';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import HandleText from '../src/components/HandleText';
import { AccountContext } from '../src/context/AccountContext';
import { client } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';
import { APP_NAME } from '../src/branding';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const LONG_HANDLE = 'very_long_user_handle_for_testing';
const MY_HANDLE = 'another_very_long_user_handle';

// Issue bingle_ux_rn#42: each place that shows a handle does so through HandleText, which
// shows it in full rather than cutting it off.
describe('full handles on screen', () => {
  beforeEach(() => {
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: false, reportHandle: null });
    jest.spyOn(client, 'getMessages').mockResolvedValue([]);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
    jest.spyOn(client, 'getConversations').mockResolvedValue([
      {
        contact: { id: '1', name: LONG_HANDLE, handle: LONG_HANDLE },
      },
      {
        contact: { id: '2', name: 'Bob', handle: 'bob_with_a_long_handle' },
      },
    ]);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const handleTexts = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findAllByType(HandleText).map(node => node.props.children);

  const mount = async (element: React.ReactElement) => {
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <AccountContext.Provider
          value={{
            myHandle: MY_HANDLE,
            isActive: true,
            onAccountDeleted: () => {},
          }}
        >
          {element}
        </AccountContext.Provider>,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return renderer!;
  };

  it('shows the chat header name through HandleText', async () => {
    const renderer = await mount(
      <ChatScreen
        route={{ params: { handle: LONG_HANDLE, name: LONG_HANDLE } }}
        navigation={{ goBack: jest.fn(), navigate: jest.fn() }}
      />,
    );

    expect(
      renderer.root.findByProps({ testID: 'chat-header-name' }).props.children,
    ).toBe(LONG_HANDLE);
    expect(handleTexts(renderer)).toContain(LONG_HANDLE);

    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('shows list names, handles under them, and the header handle through HandleText', async () => {
    const renderer = await mount(
      <ConversationListScreen
        navigation={{
          navigate: jest.fn(),
          addListener: jest.fn(() => jest.fn()),
        }}
      />,
    );

    const texts = handleTexts(renderer);
    expect(texts).toContain(` ${APP_NAME} (${MY_HANDLE})`);
    expect(texts).toContain(LONG_HANDLE);
    expect(texts).toContain('Bob');
    expect(texts).toContain('@bob_with_a_long_handle');
    // A contact named by its handle shows it once, not again beneath.
    expect(texts).not.toContain(`@${LONG_HANDLE}`);

    ReactTestRenderer.act(() => renderer.unmount());
  });
});
