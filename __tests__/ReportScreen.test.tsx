// The report flow (issue #33): reason + details + context consent, a review
// step that must be confirmed before anything is sent, and the blocked states.
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import { Alert, Text } from 'react-native';
import ReportScreen from '../src/screens/ReportScreen';
import { client, Message } from '../src/api/client';
import * as blocking from '../src/api/blocking';
import * as report from '../src/api/report';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const T0 = Date.UTC(2026, 9, 15, 12, 0, 0);

const MESSAGES: Message[] = [
  {
    id: 'm0',
    text: 'earlier',
    sender: 'bob',
    sentAt: new Date(T0).toISOString(),
    signature: 'sig-m0',
    signedSentTime: T0,
    algoAddress: 'BOB_ADDR',
  },
  {
    id: 'bad',
    text: 'something nasty',
    sender: 'bob',
    sentAt: new Date(T0 + 60_000).toISOString(),
    signature: 'sig-bad',
    signedSentTime: T0 + 60_000,
    algoAddress: 'BOB_ADDR',
  },
];

describe('ReportScreen', () => {
  beforeEach(() => {
    jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
    jest.clearAllMocks();
    jest.spyOn(client, 'getNetwork').mockResolvedValue('testnet');
    jest.spyOn(client, 'getKeypairStatus').mockResolvedValue({
      status: 'ACTIVE',
      requiredAlgo: 0,
      address: 'ALICE_ADDR',
      handle: 'alice',
    });
    jest.spyOn(client, 'getMessages').mockResolvedValue(MESSAGES);
    jest
      .spyOn(report, 'getReportingConfig')
      .mockResolvedValue({ enabled: true, reportHandle: 'bingle_reports' });
    jest.spyOn(report, 'loadReportLog').mockResolvedValue([]);
    jest.spyOn(report, 'sendReport').mockResolvedValue(undefined);
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const render = async () => {
    const navigation = { goBack: jest.fn(), popToTop: jest.fn() };
    const route = { params: { handle: 'bob', messageId: 'bad' } };
    let renderer: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      renderer = ReactTestRenderer.create(
        <ReportScreen route={route} navigation={navigation} />,
      );
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
    });
    return { renderer: renderer!, navigation };
  };

  const press = async (
    renderer: ReactTestRenderer.ReactTestRenderer,
    testID: string,
  ) => {
    await ReactTestRenderer.act(async () => {
      await renderer.root.findByProps({ testID }).props.onPress();
    });
  };

  const allText = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root
      .findAllByType(Text)
      .map(node => node.props.children)
      .flat()
      .join(' ');

  it('needs a reason before the report can be reviewed, and says so', async () => {
    const { renderer } = await render();
    expect(
      renderer.root.findByProps({ testID: 'report-review-button' }).props
        .disabled,
    ).toBe(true);
    expect(
      renderer.root.findByProps({ testID: 'report-hint' }).props.children,
    ).toBe('Choose a reason to continue.');

    await press(renderer, 'report-category-spam');

    expect(
      renderer.root.findByProps({ testID: 'report-review-button' }).props
        .disabled,
    ).toBe(false);
    expect(
      renderer.root.findAllByProps({ testID: 'report-hint' }),
    ).toHaveLength(0);
  });

  it('requires details for "Something else"', async () => {
    const { renderer } = await render();
    await press(renderer, 'report-category-other');
    expect(
      renderer.root.findByProps({ testID: 'report-review-button' }).props
        .disabled,
    ).toBe(true);
    expect(
      renderer.root.findByProps({ testID: 'report-hint' }).props.children,
    ).toBe('Add details to continue.');

    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'report-details-input' })
        .props.onChangeText('it is bad');
    });

    expect(
      renderer.root.findByProps({ testID: 'report-review-button' }).props
        .disabled,
    ).toBe(false);
  });

  it('shows the full report and the EULA warning, and sends only when confirmed', async () => {
    const { renderer, navigation } = await render();
    await press(renderer, 'report-category-harassment');
    await ReactTestRenderer.act(async () => {
      renderer.root
        .findByProps({ testID: 'report-context-switch' })
        .props.onValueChange(true);
    });
    await press(renderer, 'report-review-button');

    // Reviewing alone sends nothing.
    expect(report.sendReport).not.toHaveBeenCalled();
    const review = renderer.root.findByProps({
      testID: 'report-review-text',
    }).props.children;
    expect(review).toContain('Reported user: bob');
    expect(review).toContain('Reason: Harassment or bullying');
    expect(review).toContain('something nasty');
    expect(review).toContain('Conversation context (1):');
    expect(allText(renderer)).toContain('breach of the Bingle Terms of Use');

    await press(renderer, 'report-send-button');

    expect(report.sendReport).toHaveBeenCalledTimes(1);
    const [network, reportHandle, payload] = (report.sendReport as jest.Mock)
      .mock.calls[0];
    expect(network).toBe('testnet');
    expect(reportHandle).toBe('bingle_reports');
    expect(payload).toMatchObject({
      reporter: { handle: 'alice', address: 'ALICE_ADDR' },
      category: 'harassment',
      message: { id: 'bad', signature: 'sig-bad', sent_time: T0 + 60_000 },
      context: [{ id: 'm0' }],
    });

    // The acknowledgement closes the screen.
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe('Report sent');
    buttons[0].onPress();
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('offers to block the sender after the report is sent', async () => {
    (blocking.isLocalBlockEnabled as jest.Mock).mockResolvedValue(true);
    jest.spyOn(blocking, 'confirmAndBlock').mockResolvedValue(true);
    const { renderer, navigation } = await render();
    await press(renderer, 'report-category-spam');
    await press(renderer, 'report-review-button');
    await press(renderer, 'report-send-button');

    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    expect(buttons.map((b: { text: string }) => b.text)).toEqual([
      'Block bob',
      'OK',
    ]);
    await ReactTestRenderer.act(async () => {
      buttons[0].onPress();
      await Promise.resolve();
    });

    expect(blocking.confirmAndBlock).toHaveBeenCalledWith('bob', 'BOB_ADDR');
    // Blocking leaves the conversation as well as the report.
    expect(navigation.popToTop).toHaveBeenCalled();
  });

  it('lets the reporter go back from review without sending', async () => {
    const { renderer } = await render();
    await press(renderer, 'report-category-spam');
    await press(renderer, 'report-review-button');
    await press(renderer, 'report-edit-button');

    expect(report.sendReport).not.toHaveBeenCalled();
    expect(
      renderer.root.findAllByProps({ testID: 'report-review-button' }),
    ).not.toHaveLength(0);
  });

  it('explains instead of offering a report when rate limited', async () => {
    (report.loadReportLog as jest.Mock).mockResolvedValue(
      Array.from({ length: report.RATE_LIMIT_COUNT }, (_, i) => ({
        messageId: `x${i}`,
        at: Date.now(),
      })),
    );
    const { renderer } = await render();

    expect(
      renderer.root.findByProps({ testID: 'report-blocked' }).props.children,
    ).toContain('maximum number of reports');
    expect(
      renderer.root.findAllByProps({ testID: 'report-review-button' }),
    ).toHaveLength(0);
  });

  it('is unavailable when the build disables reporting', async () => {
    (report.getReportingConfig as jest.Mock).mockResolvedValue({
      enabled: false,
      reportHandle: null,
    });
    const { renderer } = await render();

    expect(
      renderer.root.findByProps({ testID: 'report-blocked' }).props.children,
    ).toBe('Reporting is not available in this build.');
  });
});
