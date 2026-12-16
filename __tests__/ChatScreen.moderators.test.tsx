// The moderators' conversation (#13): the report account's chat shows its
// name, sent reports as summaries, and offers neither block nor report.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import ChatScreen from '../src/screens/ChatScreen';
import { client, Message } from '../src/api/client';
import * as report from '../src/api/report';
import * as blocking from '../src/api/blocking';
import { MODERATORS_NAME } from '../src/branding';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const REPORT_JSON = JSON.stringify({
  type: report.REPORT_TYPE,
  version: report.REPORT_VERSION,
  reported: { handle: 'bob', address: 'BOB_ADDR' },
  category: 'spam',
  message: { sent_time: Date.UTC(2026, 9, 15, 11) },
  context: [],
});

const MESSAGES: Message[] = [
  {
    id: 'report',
    text: REPORT_JSON,
    sender: 'me',
    sentAt: new Date(Date.UTC(2026, 9, 15, 12)).toISOString(),
  },
  {
    id: 'reply',
    text: 'thanks, we have acted on your report',
    sender: 'adminreport',
    sentAt: new Date(Date.UTC(2026, 9, 15, 13)).toISOString(),
    signature: 'sig',
    algoAddress: 'MOD_ADDR',
  },
];

describe('ChatScreen moderators conversation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(client, 'getMessages').mockResolvedValue(MESSAGES);
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'FullCone' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ALICE_ADDR',
      handle: 'alice',
    });
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: true, reportHandle: '@@admin_report' });
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async (moderators: boolean) => {
    jest.spyOn(report, 'isReportAccount').mockResolvedValue(moderators);
    const navigation = { goBack: jest.fn(), navigate: jest.fn() };
    const route = { params: { handle: 'adminreport', name: 'adminreport' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ChatScreen route={route} navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return { renderer: renderer!, navigation };
  };

  const texts = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .filter((c): c is string => typeof c === 'string');

  it('names the conversation after the moderators', async () => {
    const { renderer } = await render(true);
    expect(
      renderer.root.findByProps({ testID: 'chat-header-name' }).props.children,
    ).toBe(MODERATORS_NAME);
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('shows a sent report as a summary, and the moderator reply as it is', async () => {
    const { renderer } = await render(true);
    const shown = texts(renderer);
    expect(
      shown.some(t => t.startsWith('Report sent: a message from bob')),
    ).toBe(true);
    expect(shown).toContain('thanks, we have acted on your report');
    expect(shown).not.toContain(REPORT_JSON);
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('offers neither report nor block on a moderator message', async () => {
    const { renderer } = await render(true);
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'message-bubble-reply' })
        .props.onLongPress({ nativeEvent: { pageX: 10, pageY: 20 } });
    });
    // Straight to Info: no menu with Report or Block.
    expect(Alert.alert).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'chat-header-menu-button' })
        .props.onPress();
    });
    expect(
      renderer.root.findAllByProps({ testID: 'chat-menu-option-block' }),
    ).toHaveLength(0);
    ReactTestRenderer.act(() => renderer.unmount());
  });

  it('keeps report, block and the raw text in any other conversation', async () => {
    const { renderer } = await render(false);
    expect(texts(renderer)).toContain(REPORT_JSON);
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'message-bubble-reply' })
        .props.onLongPress({ nativeEvent: { pageX: 10, pageY: 20 } });
    });
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    expect(buttons.map((b: { text: string }) => b.text)).toEqual([
      'Info',
      'Report',
      'Block',
      'Cancel',
    ]);
    ReactTestRenderer.act(() => renderer.unmount());
  });
});
