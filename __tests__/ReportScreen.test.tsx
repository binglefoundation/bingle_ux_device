// The report flow (issue bingle_ux_rn#33): reason + details + context consent, a review
// step that must be confirmed before anything is sent, the blocked states, and
// blocking the sender by default (issue bingle_ux_rn#82).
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
    expect(allText(renderer)).toContain('breach of the Bingle Terms of Use.');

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

  describe('blocking the sender (issue bingle_ux_rn#82)', () => {
    beforeEach(() => {
      (blocking.isLocalBlockEnabled as jest.Mock).mockResolvedValue(true);
      jest.spyOn(client, 'blockUser').mockResolvedValue(undefined);
    });

    const sendSpam = async (renderer: ReactTestRenderer.ReactTestRenderer) => {
      await press(renderer, 'report-category-spam');
      await press(renderer, 'report-review-button');
      await press(renderer, 'report-send-button');
    };

    it('blocks the sender by default once the report is sent', async () => {
      const { renderer, navigation } = await render();
      expect(
        renderer.root.findByProps({ testID: 'report-block-switch' }).props
          .value,
      ).toBe(true);
      await press(renderer, 'report-category-spam');
      await press(renderer, 'report-review-button');
      expect(
        renderer.root.findByProps({ testID: 'report-block-summary' }).props
          .children,
      ).toBe('bob will be blocked on this device.');
      expect(client.blockUser).not.toHaveBeenCalled();

      await press(renderer, 'report-send-button');

      expect(report.sendReport).toHaveBeenCalledTimes(1);
      expect(client.blockUser).toHaveBeenCalledWith('bob', 'BOB_ADDR');
      const [title, body, buttons] = (Alert.alert as jest.Mock).mock.calls[0];
      expect(title).toBe('Report sent');
      expect(body).toContain('bob is blocked.');
      expect(buttons.map((b: { text: string }) => b.text)).toEqual(['OK']);
      buttons[0].onPress();
      // The blocked conversation is hidden, so it returns to the list.
      expect(navigation.popToTop).toHaveBeenCalled();
      // The block choice stays on the device.
      const payload = (report.sendReport as jest.Mock).mock.calls[0][2];
      expect(JSON.stringify(payload)).not.toContain('block');
    });

    it('only reports when the reporter unchecks block', async () => {
      const { renderer, navigation } = await render();
      await ReactTestRenderer.act(async () => {
        renderer.root
          .findByProps({ testID: 'report-block-switch' })
          .props.onValueChange(false);
      });
      await press(renderer, 'report-category-spam');
      await press(renderer, 'report-review-button');
      expect(
        renderer.root.findByProps({ testID: 'report-block-summary' }).props
          .children,
      ).toBe('bob will not be blocked.');
      await press(renderer, 'report-send-button');

      expect(report.sendReport).toHaveBeenCalledTimes(1);
      expect(client.blockUser).not.toHaveBeenCalled();
      const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
      buttons[0].onPress();
      expect(navigation.goBack).toHaveBeenCalled();
      expect(navigation.popToTop).not.toHaveBeenCalled();
    });

    it('blocks nobody when the report fails', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      (report.sendReport as jest.Mock).mockRejectedValue(new Error('offline'));
      const { renderer } = await render();
      await sendSpam(renderer);

      expect(client.blockUser).not.toHaveBeenCalled();
      expect(
        renderer.root.findByProps({ testID: 'report-error' }).props.children,
      ).toBe('Could not send the report. Please try again.');
      expect(Alert.alert).not.toHaveBeenCalled();
    });

    it('says so when the report is sent but the block fails', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      (client.blockUser as jest.Mock).mockRejectedValue(new Error('engine'));
      const { renderer, navigation } = await render();
      await sendSpam(renderer);

      expect(report.sendReport).toHaveBeenCalledTimes(1);
      const [title, body, buttons] = (Alert.alert as jest.Mock).mock.calls[0];
      expect(title).toBe('Report sent');
      expect(body).toContain('bob could not be blocked');
      buttons[0].onPress();
      expect(navigation.goBack).toHaveBeenCalled();
      // The report is not sent again.
      expect(
        renderer.root.findByProps({ testID: 'report-send-button' }).props
          .disabled,
      ).toBe(true);
    });
  });

  it('has no block option when local blocking is disabled', async () => {
    jest.spyOn(client, 'blockUser').mockResolvedValue(undefined);
    const { renderer, navigation } = await render();
    expect(
      renderer.root.findAllByProps({ testID: 'report-block-switch' }),
    ).toHaveLength(0);
    await press(renderer, 'report-category-spam');
    await press(renderer, 'report-review-button');
    expect(
      renderer.root.findAllByProps({ testID: 'report-block-summary' }),
    ).toHaveLength(0);
    await press(renderer, 'report-send-button');

    expect(client.blockUser).not.toHaveBeenCalled();
    const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
    expect(buttons).toHaveLength(1);
    buttons[0].onPress();
    expect(navigation.goBack).toHaveBeenCalled();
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
