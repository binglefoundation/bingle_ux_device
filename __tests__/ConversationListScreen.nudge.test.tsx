import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { TouchableOpacity } from 'react-native';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import CheckingForMessages from '../src/components/CheckingForMessages';
import { NudgeContext, type Nudge } from '../src/context/NudgeContext';
import { client } from '../src/api/client';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

// The nudge-tap "checking for messages…" banner also appears on the conversation
// list, below its header (bingle_ux_rn#12). The screen only renders the shared nudge state;
// clearing it is app-wide (useNudgeTap, bingle_ux_rn#100).
describe('ConversationListScreen nudge affordance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(client, 'getConversations').mockResolvedValue([]);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Restricted' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const renderScreen = async (nudge: Nudge) => {
    const navigation = {
      navigate: jest.fn(),
      addListener: jest.fn(() => jest.fn()),
    };
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <NudgeContext.Provider value={nudge}>
          <ConversationListScreen navigation={navigation} />
        </NudgeContext.Provider>,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  const banner = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    testRenderer.root.findByType(CheckingForMessages).props.visible;

  it('shows the banner while checking, hides it otherwise', async () => {
    const idle = await renderScreen({
      checkingForMessages: false,
      mailboxCheck: null,
      dismissCheckingForMessages: jest.fn(),
    });
    expect(banner(idle)).toBe(false);
    ReactTestRenderer.act(() => idle.unmount());

    const checking = await renderScreen({
      checkingForMessages: true,
      mailboxCheck: null,
      dismissCheckingForMessages: jest.fn(),
    });
    expect(banner(checking)).toBe(true);
    ReactTestRenderer.act(() => checking.unmount());
  });

  it('dismisses when the banner is tapped', async () => {
    const dismiss = jest.fn();
    const testRenderer = await renderScreen({
      checkingForMessages: true,
      mailboxCheck: null,
      dismissCheckingForMessages: dismiss,
    });

    const pressable = testRenderer.root
      .findByType(CheckingForMessages)
      .findByType(TouchableOpacity);
    await ReactTestRenderer.act(async () => {
      pressable.props.onPress();
    });

    expect(dismiss).toHaveBeenCalledTimes(1);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('shows the Mailbox check stage in the banner (bingle_ux_rn#174)', async () => {
    const mailboxCheck = {
      stage: 'reading' as const,
      read: 2,
      retryInSecs: null,
    };
    const testRenderer = await renderScreen({
      checkingForMessages: true,
      mailboxCheck,
      dismissCheckingForMessages: jest.fn(),
    });

    const shown = testRenderer.root.findByType(CheckingForMessages);
    expect(shown.props.progress).toEqual(mailboxCheck);
    expect(
      shown.findByProps({ testID: 'checking-for-messages-text' }).props
        .children,
    ).toBe('received 2 messages…');
    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
