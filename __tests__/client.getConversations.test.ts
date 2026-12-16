describe('client getConversations handle normalization', () => {
  const loadClient = () => {
    jest.resetModules();
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, BingleJsi };
  };

  it('merges conversations when handle casing differs', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'my-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([
      { id: 'RELAY_ID', handle: 'relay_staging_2' },
    ]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        sender_handle: 'Relay_staging_2',
        recipient_handles: ['my-handle'],
        timestamp: 1_717_540_000_000,
        text: 'received from relay',
      },
      {
        sender_handle: 'my-handle',
        recipient_handles: ['relay_staging_2'],
        timestamp: 1_717_540_100_000,
        text: 'sent to relay',
      },
    ]);

    const conversations = await client.getConversations();

    expect(conversations).toHaveLength(1);
    expect(conversations[0].contact).toMatchObject({
      id: 'RELAY_ID',
      name: 'relay_staging_2',
      handle: 'relay_staging_2',
    });
    expect(conversations[0].lastMessage?.text).toBe('sent to relay');
  });

  // The report account (bingle_ux_rn#33 hid it; #13 shows moderators'
  // replies): hidden while the user has only sent reports, shown as the
  // moderators' conversation once it has sent something.
  describe('the report account', () => {
    const REPORT_SENT = {
      sender_handle: 'my-handle',
      recipient_handles: ['@@admin_report'],
      timestamp: 1_717_540_000_000,
      text: '{"type":"bingle_report"}',
    };
    const MODERATOR_REPLY = {
      sender_handle: 'adminreport',
      recipient_handles: ['my-handle'],
      timestamp: 1_717_540_050_000,
      text: 'thanks, we have acted on your report',
    };
    const FROM_BOB = {
      sender_handle: 'bob',
      recipient_handles: ['my-handle'],
      timestamp: 1_717_540_100_000,
      text: 'hello',
    };

    const loadWithReportHandle = (
      reportHandle: string | null,
      messages: object[],
    ) => {
      jest.resetModules();
      jest.doMock('../src/api/applicationBuildConfig', () => ({
        loadApplicationBuildConfig: jest.fn(async () => ({ reportHandle })),
      }));
      const { BingleJsi } = require('react-native-bingle-jsi');
      const { client } = require('../src/api/client');
      const { MODERATORS_NAME } = require('../src/branding');
      BingleJsi.keypairStatus.mockResolvedValue({
        status: 'ACTIVE',
        id: 'MY_ALGO_ID',
        handle: 'my-handle',
      });
      BingleJsi.getContacts.mockResolvedValue([]);
      BingleJsi.getMessages.mockResolvedValue(messages);
      return { client, MODERATORS_NAME };
    };

    afterEach(() => jest.dontMock('../src/api/applicationBuildConfig'));

    type Row = {
      contact: { handle: string; name: string; moderators?: boolean };
      lastMessage?: { text: string };
    };

    it('stays hidden when the user has only sent reports', async () => {
      const { client } = loadWithReportHandle('@@admin_report', [
        REPORT_SENT,
        FROM_BOB,
      ]);
      const conversations: Row[] = await client.getConversations();
      expect(conversations.map(c => c.contact.handle)).toEqual(['bob']);
    });

    it('shows an incoming-only exchange as the moderators conversation', async () => {
      const { client, MODERATORS_NAME } = loadWithReportHandle(
        '@@admin_report',
        [MODERATOR_REPLY],
      );
      const conversations: Row[] = await client.getConversations();
      expect(conversations).toHaveLength(1);
      expect(conversations[0].contact).toMatchObject({
        handle: 'adminreport',
        name: MODERATORS_NAME,
        moderators: true,
      });
      expect(conversations[0].lastMessage?.text).toBe(MODERATOR_REPLY.text);
    });

    it('merges both directions into one conversation, matched by engine key', async () => {
      const { client, MODERATORS_NAME } = loadWithReportHandle(
        '@@admin_report',
        [REPORT_SENT, MODERATOR_REPLY, FROM_BOB],
      );
      const conversations: Row[] = await client.getConversations();
      expect(conversations.map(c => c.contact.name)).toEqual([
        'bob',
        MODERATORS_NAME,
      ]);
      const moderators = conversations[1];
      expect(moderators.contact.handle).toBe('adminreport');
      expect(moderators.lastMessage?.text).toBe(MODERATOR_REPLY.text);

      // The chat shows the report sent to "@@admin_report" and the reply
      // from "adminreport" together.
      const messages: { text: string }[] =
        await client.getMessages('adminreport');
      expect(messages.map(m => m.text)).toEqual([
        REPORT_SENT.text,
        MODERATOR_REPLY.text,
      ]);
    });

    it('treats the account as an ordinary contact when the build has no report handle', async () => {
      const { client } = loadWithReportHandle(null, [
        REPORT_SENT,
        MODERATOR_REPLY,
      ]);
      const conversations: Row[] = await client.getConversations();
      expect(
        conversations.map(c => [c.contact.handle, !!c.contact.moderators]),
      ).toEqual([
        ['adminreport', false],
        ['@@admin_report', false],
      ]);
    });
  });
});
