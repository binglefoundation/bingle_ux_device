// Content reporting (issue bingle_ux_rn#33): payload contract for the moderators'
// report verification, context selection, the human-readable review, enablement and
// the client-side rate limit / dedup. See src/api/report.ts.
import RNFS from 'react-native-fs';
import * as buildConfigModule from '../src/api/applicationBuildConfig';
import { ApplicationBuildConfig } from '../src/api/applicationBuildConfig';
import { client, Message } from '../src/api/client';
import {
  buildReportPayload,
  checkReportAllowed,
  CONTEXT_MAX_MESSAGES,
  describeReport,
  getReportingConfig,
  isReportAccount,
  moderatorsMessageText,
  parseReportPayload,
  RATE_LIMIT_COUNT,
  RATE_LIMIT_WINDOW_MS,
  ReportBlockedError,
  Reporter,
  selectContext,
  sendReport,
} from '../src/api/report';
import { APP_VERSION } from '../src/constants';

const T0 = Date.UTC(2026, 9, 15, 12, 0, 0);
const MINUTE = 60 * 1000;
const REPORTER: Reporter = { handle: 'alice', address: 'ALICE_ADDR' };

// A received message from bob, or one alice sent, at T0 + `minutes`.
const msg = (
  id: string,
  minutes: number,
  from: 'bob' | 'me' = 'bob',
): Message => ({
  id,
  text: `text ${id}`,
  sender: from,
  sentAt: new Date(T0 + minutes * MINUTE).toISOString(),
  signature: from === 'me' ? null : `sig-${id}`,
  signedSentTime: from === 'me' ? null : T0 + minutes * MINUTE,
  algoAddress: 'BOB_ADDR',
});

describe('report', () => {
  describe('selectContext', () => {
    it('takes the 5 previous messages when few are within 5 minutes', () => {
      const conversation = [0, 1, 2, 3, 4, 5, 6, 60].map((m, i) =>
        msg(`m${i}`, m),
      );
      const context = selectContext(conversation, conversation[7]);
      expect(context.map(m => m.id)).toEqual(['m2', 'm3', 'm4', 'm5', 'm6']);
    });

    it('takes every message in the previous 5 minutes when there are more', () => {
      // Eight messages in the minute before the reported one, two older ones.
      const conversation = [
        msg('old1', 0),
        msg('old2', 1),
        ...Array.from({ length: 8 }, (_, i) => msg(`r${i}`, 10 + i * 0.1)),
        msg('reported', 11),
      ];
      const context = selectContext(conversation, conversation[10]);
      expect(context).toHaveLength(8);
      expect(context[0].id).toBe('r0');
    });

    it('caps the context size', () => {
      const conversation = Array.from({ length: 80 }, (_, i) =>
        msg(`m${i}`, i * 0.01),
      );
      const context = selectContext(conversation, conversation[79]);
      expect(context).toHaveLength(CONTEXT_MAX_MESSAGES);
      expect(context[context.length - 1].id).toBe('m78');
    });

    it('is empty for the first message of a conversation', () => {
      const conversation = [msg('m0', 0), msg('m1', 1)];
      expect(selectContext(conversation, conversation[0])).toEqual([]);
    });
  });

  describe('buildReportPayload', () => {
    const conversation = [msg('m0', 0), msg('m1', 1, 'me'), msg('reported', 2)];

    it('carries the signed envelope and every required field', () => {
      const payload = buildReportPayload(
        {
          reporter: REPORTER,
          reportedHandle: 'bob',
          message: conversation[2],
          conversation,
          category: 'harassment',
          details: '  rude  ',
          includeContext: true,
        },
        T0 + 10 * MINUTE,
      );

      expect(payload).toEqual({
        type: 'bingle_report',
        version: 1,
        reporter: { handle: 'alice', address: 'ALICE_ADDR' },
        reported: { handle: 'bob', address: 'BOB_ADDR' },
        category: 'harassment',
        details: 'rude',
        message: {
          id: 'reported',
          sender_handle: 'bob',
          sender_address: 'BOB_ADDR',
          recipient_address: 'ALICE_ADDR',
          sent_time: T0 + 2 * MINUTE,
          text: 'text reported',
          signature: 'sig-reported',
        },
        context: [
          {
            id: 'm0',
            sender_handle: 'bob',
            sender_address: 'BOB_ADDR',
            recipient_address: 'ALICE_ADDR',
            sent_time: T0,
            text: 'text m0',
            signature: 'sig-m0',
          },
          {
            // The reporter's own message is unsigned and addressed to bob.
            id: 'm1',
            sender_handle: 'alice',
            sender_address: 'ALICE_ADDR',
            recipient_address: 'BOB_ADDR',
            sent_time: null,
            text: 'text m1',
            signature: null,
          },
        ],
        reported_at: T0 + 10 * MINUTE,
        app_version: APP_VERSION,
      });
    });

    it('sends no context when consent is declined, and null for blank details', () => {
      const payload = buildReportPayload({
        reporter: REPORTER,
        reportedHandle: 'bob',
        message: conversation[2],
        conversation,
        category: 'spam',
        details: '   ',
        includeContext: false,
      });
      expect(payload.context).toEqual([]);
      expect(payload.details).toBeNull();
    });

    it('renders a human-readable review', () => {
      const text = describeReport(
        buildReportPayload({
          reporter: REPORTER,
          reportedHandle: 'bob',
          message: conversation[2],
          conversation,
          category: 'scam',
          details: 'asked for money',
          includeContext: true,
        }),
        true,
      );
      expect(text).toContain('Reported user: bob');
      expect(text).toContain('Reason: Scam or fraud');
      expect(text).toContain('Your description: asked for money');
      expect(text).toContain('text reported');
      expect(text).toContain('Conversation context (2):');
      expect(text).toContain('alice: text m1');
    });

    // The three context cases on the confirm step (#12).
    const review = (index: number, includeContext: boolean) =>
      describeReport(
        buildReportPayload({
          reporter: REPORTER,
          reportedHandle: 'bob',
          message: conversation[index],
          conversation,
          category: 'spam',
          details: '',
          includeContext,
        }),
        includeContext,
      );

    it('says context was not included when the switch is off', () => {
      const text = review(2, false);
      expect(text).toContain('Conversation context: not included');
      expect(text).not.toContain('no earlier messages');
    });

    it('says there were no earlier messages when the switch is on but nothing precedes the message', () => {
      const text = review(0, true);
      expect(text).toContain(
        'Conversation context: none: there are no earlier messages in this conversation on this device',
      );
      expect(text).not.toContain('not included');
    });

    it('lists the context when the switch is on and earlier messages exist', () => {
      const text = review(2, true);
      expect(text).toContain('Conversation context (2):');
      expect(text).not.toContain('not included');
      expect(text).not.toContain('no earlier messages');
    });
  });

  // Sent reports in the moderators' conversation (#13).
  describe('moderators conversation text', () => {
    const payload = buildReportPayload({
      reporter: REPORTER,
      reportedHandle: 'bob',
      message: msg('reported', 2),
      conversation: [msg('reported', 2)],
      category: 'scam',
      details: '',
      includeContext: false,
    });
    const json = JSON.stringify(payload);

    it('reads a sent report back from its JSON', () => {
      expect(parseReportPayload(json)).toEqual(payload);
    });

    it('treats other text, and other JSON, as an ordinary message', () => {
      expect(parseReportPayload('hello')).toBeNull();
      expect(parseReportPayload('{not json')).toBeNull();
      expect(parseReportPayload('{"type":"other"}')).toBeNull();
    });

    it('shows a sent report as a summary naming the reported user', () => {
      const text = moderatorsMessageText(json);
      expect(text).toMatch(/^Report sent: a message from bob \(/);
      expect(text).toContain('Reason: Scam or fraud');
      expect(text).not.toContain('{');
    });

    it('leaves a moderator message as it is', () => {
      expect(moderatorsMessageText('thanks for your report')).toBe(
        'thanks for your report',
      );
    });
  });

  describe('isReportAccount', () => {
    afterEach(() => jest.restoreAllMocks());

    const withReportHandle = (reportHandle: string | null) =>
      jest
        .spyOn(buildConfigModule, 'loadApplicationBuildConfig')
        .mockResolvedValue({ reportHandle } as ApplicationBuildConfig);

    it('matches by engine handle key, whatever the punctuation or case', async () => {
      withReportHandle('@@admin_report');
      await expect(isReportAccount('adminreport')).resolves.toBe(true);
      await expect(isReportAccount('@@Admin_Report')).resolves.toBe(true);
      await expect(isReportAccount('bob')).resolves.toBe(false);
    });

    it('matches nothing when the build has no report handle', async () => {
      withReportHandle(null);
      await expect(isReportAccount('adminreport')).resolves.toBe(false);
    });
  });

  describe('getReportingConfig', () => {
    afterEach(() => jest.restoreAllMocks());

    const withConfig = (over: Partial<ApplicationBuildConfig>) =>
      jest
        .spyOn(buildConfigModule, 'loadApplicationBuildConfig')
        .mockResolvedValue({
          fundingMode: 'selfFunded',
          notifyGatewayUrl: null,
          pushRegistration: false,
          env: 'sandbox',
          notifyPolicy: 'DefaultOn',
          storeAndForwardPolicy: 'DefaultOff',
          storeAndForwardControl: 'show',
          storeAndForwardPollIntervalSecs: null,
          contentFilterPolicy: 'On',
          reportingPolicy: 'On',
          reportHandle: 'bingle_reports',
          eulaPolicy: 'On',
          localBlockPolicy: 'On',
          globalBlockPolicy: 'On',
          communityGuidelinesUrl: null,
          iosBundleId: null,
          registrarUrl: null,
          buildNumber: null,
          ipFamily: 'auto',
          ipFamilyControl: 'hide',
          ipv6TriangleTest: false,
          bestIpFamily: null,
          ageRestrictions: false,
          ...over,
        });

    it('is enabled with an on policy and a report handle', async () => {
      withConfig({ reportingPolicy: 'DefaultOn' });
      await expect(getReportingConfig()).resolves.toEqual({
        enabled: true,
        reportHandle: 'bingle_reports',
      });
    });

    it('is disabled by an off policy or a missing handle', async () => {
      withConfig({ reportingPolicy: 'Off' });
      await expect(getReportingConfig()).resolves.toEqual({
        enabled: false,
        reportHandle: null,
      });
      withConfig({ reportingPolicy: 'DefaultOff' });
      expect((await getReportingConfig()).enabled).toBe(false);
      withConfig({ reportHandle: null });
      expect((await getReportingConfig()).enabled).toBe(false);
    });
  });

  describe('rate limit and dedup', () => {
    it('blocks a repeat report of the same message', () => {
      expect(checkReportAllowed([{ messageId: 'm1', at: 0 }], 'm1', T0)).toBe(
        'duplicate',
      );
    });

    it('allows up to the limit within the window, then blocks', () => {
      const log = Array.from({ length: RATE_LIMIT_COUNT - 1 }, (_, i) => ({
        messageId: `m${i}`,
        at: T0 - i * MINUTE,
      }));
      expect(checkReportAllowed(log, 'new', T0)).toBeNull();
      const full = [...log, { messageId: 'last', at: T0 }];
      expect(checkReportAllowed(full, 'new', T0)).toBe('rate_limited');
      // Once the window passes, reporting is allowed again.
      expect(
        checkReportAllowed(full, 'new', T0 + RATE_LIMIT_WINDOW_MS),
      ).toBeNull();
    });
  });

  describe('sendReport', () => {
    // The report log's app record (bingle_ux_rn#196).
    let reportLog: string | null = null;

    beforeEach(() => {
      (RNFS.exists as jest.Mock).mockReset();
      (RNFS.readFile as jest.Mock).mockReset();
      (RNFS.writeFile as jest.Mock).mockReset();
      jest.spyOn(client, 'queueMessage').mockResolvedValue(undefined);
      reportLog = null;
      jest.spyOn(client, 'appRecord').mockImplementation(async () => reportLog);
      jest
        .spyOn(client, 'setAppRecord')
        .mockImplementation(async (_name: string, json: string) => {
          reportLog = json;
        });
    });
    afterEach(() => jest.restoreAllMocks());

    const payload = () =>
      buildReportPayload(
        {
          reporter: REPORTER,
          reportedHandle: 'bob',
          message: msg('reported', 0),
          conversation: [msg('reported', 0)],
          category: 'spam',
          details: '',
          includeContext: false,
        },
        T0,
      );

    it('queues the JSON report to the report handle and logs it', async () => {
      (RNFS.exists as jest.Mock).mockResolvedValue(false);

      await sendReport('testnet', 'bingle_reports', payload());

      expect(client.queueMessage).toHaveBeenCalledTimes(1);
      const [to, text] = (client.queueMessage as jest.Mock).mock.calls[0];
      expect(to).toBe('bingle_reports');
      expect(JSON.parse(text)).toMatchObject({
        type: 'bingle_report',
        message: { id: 'reported', signature: 'sig-reported' },
      });
      expect(client.setAppRecord).toHaveBeenCalledWith(
        'report_log',
        expect.any(String),
      );
      expect(JSON.parse(reportLog!)).toEqual([
        { messageId: 'reported', at: T0 },
      ]);
    });

    it('refuses a duplicate without sending', async () => {
      (RNFS.exists as jest.Mock).mockResolvedValue(false);
      reportLog = JSON.stringify([{ messageId: 'reported', at: T0 - MINUTE }]);

      await expect(
        sendReport('testnet', 'bingle_reports', payload()),
      ).rejects.toBeInstanceOf(ReportBlockedError);
      expect(client.queueMessage).not.toHaveBeenCalled();
    });
  });
});
