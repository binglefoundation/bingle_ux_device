// Message identity and timing (issues bingle_ux_rn#50, bingle_ux_rn#51): getMessages / getConversations
// key messages on the engine's stable id, and order and display them by send
// time rather than the deprecated native `timestamp`. See sentTime and
// deliveredTime in src/api/client.ts.

describe('client message identity and send-time ordering', () => {
  const loadClient = (native: object[]) => {
    jest.resetModules();
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getMessages.mockResolvedValue(native);
    return client;
  };

  const iso = (millis: number) => new Date(millis).toISOString();

  // A store-and-forward message: sent long before this client fetched it.
  const viaMailbox = {
    id: 'envelope-1',
    sender_handle: 'alice',
    recipient_handles: ['me-handle'],
    timestamp: 5_000,
    sent_time: 1_000,
    delivered_time: 5_000,
    signature: 'c2lnLW1haWxib3g=',
    text: 'left in the mailbox',
  };
  // A signed live message: sender-stamped, arrival only in `timestamp`.
  const live = {
    id: 'live-1',
    sender_handle: 'alice',
    recipient_handles: ['me-handle'],
    timestamp: 3_050,
    sent_time: 3_000,
    signature: 'c2lnLWxpdmU=',
    text: 'live',
  };
  // A message this client sent: its send time is its queue time.
  const mine = {
    id: 'mine-1',
    sender_handle: 'me-handle',
    recipient_handles: ['alice'],
    timestamp: 2_000,
    progress: 1.0,
    text: 'mine',
  };

  it('uses the engine message id as the message id', async () => {
    const client = loadClient([viaMailbox, live, mine]);

    const messages = await client.getMessages('alice');

    expect(messages.map((m: any) => m.id).sort()).toEqual([
      'envelope-1',
      'live-1',
      'mine-1',
    ]);
  });

  it('maps sent and received times and the signature', async () => {
    const client = loadClient([viaMailbox, live, mine]);

    const byId = Object.fromEntries(
      (await client.getMessages('alice')).map((m: any) => [m.id, m]),
    );

    expect(byId['envelope-1']).toMatchObject({
      sentAt: iso(1_000),
      deliveredAt: iso(5_000),
      signature: 'c2lnLW1haWxib3g=',
    });
    expect(byId['live-1']).toMatchObject({
      sentAt: iso(3_000),
      deliveredAt: iso(3_050),
      signature: 'c2lnLWxpdmU=',
    });
    expect(byId['mine-1']).toMatchObject({
      sentAt: iso(2_000),
      deliveredAt: null,
      signature: null,
    });
  });

  it('orders a conversation by send time, not arrival', async () => {
    // Native order deliberately scrambled: arrival order would put the
    // mailbox message last.
    const client = loadClient([live, viaMailbox, mine]);

    const messages = await client.getMessages('alice');

    expect(messages.map((m: any) => m.id)).toEqual([
      'envelope-1',
      'mine-1',
      'live-1',
    ]);
  });

  it('picks and orders conversations by their most recently sent message', async () => {
    const fromBob = {
      id: 'bob-1',
      sender_handle: 'bob',
      recipient_handles: ['me-handle'],
      timestamp: 9_000,
      sent_time: 2_500,
      delivered_time: 9_000,
      text: 'late arrival',
    };
    const client = loadClient([viaMailbox, live, mine, fromBob]);

    const conversations = await client.getConversations();

    expect(
      conversations.map((c: any) => [c.contact.handle, c.lastMessage.id]),
    ).toEqual([
      ['alice', 'live-1'],
      ['bob', 'bob-1'],
    ]);
    expect(conversations[1].lastMessage).toMatchObject({
      sentAt: iso(2_500),
      deliveredAt: iso(9_000),
    });
  });
});
