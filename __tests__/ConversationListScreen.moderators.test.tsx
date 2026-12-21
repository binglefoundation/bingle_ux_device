// The moderators' conversation in the list (#13): its name and marker instead
// of the raw report handle, sent reports previewed as summaries, the same
// entry from a search, and a refresh when a moderator message arrives.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { DeviceEventEmitter, Text, TextInput, View } from 'react-native';
import HandleText from '../src/components/HandleText';
import ConversationListScreen from '../src/screens/ConversationListScreen';
import { client, Conversation } from '../src/api/client';
import * as report from '../src/api/report';
import { MODERATORS_NAME } from '../src/branding';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('react-error-boundary', () => ({
  useErrorBoundary: () => ({ showBoundary: jest.fn() }),
}));

const REPORT_JSON = JSON.stringify({
  type: report.REPORT_TYPE,
  reported: { handle: 'bob' },
  category: 'spam',
  message: { sent_time: null },
});

const moderators = (text: string): Conversation => ({
  contact: {
    id: 'adminreport',
    name: MODERATORS_NAME,
    handle: 'adminreport',
    moderators: true,
  },
  lastMessage: {
    id: 'm1',
    text,
    sender: 'me',
    sentAt: '2026-11-18T05:00:00.000Z',
  },
  unreadCount: 0,
});

describe('ConversationListScreen moderators conversation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .spyOn(client, 'getNatType')
      .mockResolvedValue({ nat_type: 'Restricted' });
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'networkAvailable').mockResolvedValue(true);
    jest
      .spyOn(report, 'isReportAccount')
      .mockImplementation(async handle => handle === '@@admin_report');
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const renderScreen = async (conversations: Conversation[]) => {
    jest.spyOn(client, 'getConversations').mockResolvedValue(conversations);
    let testRenderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      testRenderer = ReactTestRenderer.create(
        <ConversationListScreen
          navigation={{
            navigate: jest.fn(),
            addListener: jest.fn(() => jest.fn()),
          }}
        />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return testRenderer!;
  };

  const texts = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    testRenderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .filter((c): c is string => typeof c === 'string');

  const markers = (testRenderer: ReactTestRenderer.ReactTestRenderer) =>
    testRenderer.root.findAll(
      node =>
        typeof node.props.testID === 'string' &&
        node.props.testID.startsWith('conversation-moderators-') &&
        typeof node.type !== 'string',
    );

  it('shows the moderators name and marker, not the raw handle', async () => {
    const testRenderer = await renderScreen([
      moderators('thanks for your report'),
    ]);
    const shown = texts(testRenderer);
    expect(shown).toContain(MODERATORS_NAME);
    expect(shown).not.toContain('@adminreport');
    expect(shown).toContain('thanks for your report');
    expect(markers(testRenderer)).toHaveLength(1);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  // #80: beside the shield, the name sat in a row that gave it its own width,
  // so it never shrank and ran into the time. Jest does no layout, so this
  // checks the name has the row's remaining width (the nameFit style, flex: 1)
  // and shrinks when that room is less than the name needs.
  it('fits a long name into the room beside the marker', async () => {
    const testRenderer = await renderScreen([
      moderators('thanks for your report'),
    ]);
    const [nameFit] = testRenderer.root.findAll(
      node =>
        node.props.testID === 'conversation-name-adminreport' &&
        node.type === View,
    );
    expect(nameFit.props.style).toBe('nameFit');
    const [marker] = markers(testRenderer);
    expect(nameFit.parent?.children).toContain(marker);

    const name = nameFit.findByType(HandleText);
    const text = name.findByType(Text);
    const fontSize = () =>
      Object.assign({}, ...[text.props.style].flat(Infinity)).fontSize;
    const fullSize = fontSize();
    await ReactTestRenderer.act(async () => {
      name
        .findByType(View)
        .props.onLayout({ nativeEvent: { layout: { width: 150 } } });
      text.props.onTextLayout({ nativeEvent: { lines: [{ width: 180 }] } });
    });
    expect(fontSize()).toBeLessThan(fullSize);
    expect(text.props.numberOfLines).toBe(1);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('previews a sent report as a summary', async () => {
    const testRenderer = await renderScreen([moderators(REPORT_JSON)]);
    const shown = texts(testRenderer);
    expect(
      shown.some(t => t.startsWith('Report sent: a message from bob')),
    ).toBe(true);
    expect(shown).not.toContain(REPORT_JSON);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('appears when a moderator message arrives', async () => {
    const testRenderer = await renderScreen([]);
    expect(markers(testRenderer)).toHaveLength(0);

    (client.getConversations as jest.Mock).mockResolvedValue([
      moderators('thanks for your report'),
    ]);
    await ReactTestRenderer.act(async () => {
      DeviceEventEmitter.emit('bingle:onMessage', {});
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });

    expect(markers(testRenderer)).toHaveLength(1);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  const search = async (
    testRenderer: ReactTestRenderer.ReactTestRenderer,
    query: string,
  ) => {
    await ReactTestRenderer.act(async () => {
      testRenderer.root.findByType(TextInput).props.onChangeText(query);
    });
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(500);
    });
    for (let i = 0; i < 4; i++) {
      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });
    }
  };

  it('shows a search match for the report account as the moderators entry', async () => {
    jest.useFakeTimers();
    jest
      .spyOn(client, 'handleLookupMatches')
      .mockResolvedValue([
        { id: 'MOD_ID', canonicalHandle: '@@admin_report', exact: false },
      ]);
    const testRenderer = await renderScreen([]);
    await search(testRenderer, 'adminrep');

    const shown = texts(testRenderer);
    expect(shown).toContain(MODERATORS_NAME);
    expect(shown).not.toContain('@@admin_report');
    expect(markers(testRenderer)).toHaveLength(1);
    ReactTestRenderer.act(() => testRenderer.unmount());
  });

  it('never adds a second entry when the conversation already exists', async () => {
    jest.useFakeTimers();
    jest
      .spyOn(client, 'handleLookupMatches')
      .mockResolvedValue([
        { id: 'MOD_ID', canonicalHandle: '@@admin_report', exact: false },
      ]);
    const testRenderer = await renderScreen([
      moderators('thanks for your report'),
    ]);
    await search(testRenderer, 'adminrep');

    expect(markers(testRenderer)).toHaveLength(1);
    expect(texts(testRenderer).filter(t => t === MODERATORS_NAME)).toHaveLength(
      1,
    );
    ReactTestRenderer.act(() => testRenderer.unmount());
  });
});
