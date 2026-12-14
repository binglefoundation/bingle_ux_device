describe('client unread counts', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  // Messages before READ_SINCE count as read; bob's conversation was read at
  // BOB_READ.
  const READ_SINCE = 1_000_000;
  const BOB_READ = 2_000_000;

  const loadClient = (readState: object) => {
    jest.resetModules();
    const RNFS = require('react-native-fs');
    RNFS.readFile.mockImplementation(async (path: string) =>
      path.includes('read_state_') ? JSON.stringify(readState) : '',
    );
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { DeviceEventEmitter } = require('react-native');
    const clientModule = require('../src/api/client');
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me',
    });
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getMessages.mockResolvedValue([
      // Received before the unread state existed: read.
      {
        id: 'b0',
        sender_handle: 'bob',
        recipient_handles: ['me'],
        timestamp: READ_SINCE - 1,
        text: 'old',
      },
      // Received before bob's conversation was read: read.
      {
        id: 'b1',
        sender_handle: 'Bob',
        recipient_handles: ['me'],
        timestamp: BOB_READ - 1,
        text: 'seen',
      },
      // Sent after it, but fetched from the Mailbox after it: unread.
      {
        id: 'b2',
        sender_handle: 'bob',
        recipient_handles: ['me'],
        timestamp: BOB_READ + 10,
        sent_time: BOB_READ - 500,
        delivered_time: BOB_READ + 10,
        text: 'late',
      },
      {
        id: 'b3',
        sender_handle: 'bob',
        recipient_handles: ['me'],
        timestamp: BOB_READ + 20,
        text: 'new',
      },
      // Sent by me: never unread.
      {
        id: 'm1',
        sender_handle: 'me',
        recipient_handles: ['bob'],
        timestamp: BOB_READ + 30,
        text: 'reply',
      },
      // Carol's conversation was never read: unread after READ_SINCE.
      {
        id: 'c1',
        sender_handle: 'carol',
        recipient_handles: ['me'],
        timestamp: READ_SINCE + 1,
        text: 'hi',
      },
    ]);
    return { client: clientModule.client, clientModule, DeviceEventEmitter };
  };

  const unreadByHandle = async (client: any) =>
    Object.fromEntries(
      (await client.getConversations()).map((c: any) => [
        c.contact.handle,
        c.unreadCount,
      ]),
    );

  it('counts received messages newer than each conversation was last read', async () => {
    const { client } = loadClient({
      since: READ_SINCE,
      lastRead: { bob: BOB_READ },
    });

    expect(await unreadByHandle(client)).toEqual({ bob: 2, carol: 1 });
    expect(await client.getUnreadTotal()).toBe(3);
  });

  it('marking a conversation read clears its count and announces it', async () => {
    const { client, clientModule, DeviceEventEmitter } = loadClient({
      since: READ_SINCE,
      lastRead: { bob: BOB_READ },
    });
    const listener = jest.fn();
    const subscription = DeviceEventEmitter.addListener(
      clientModule.READ_STATE_CHANGED_EVENT,
      listener,
    );
    jest.spyOn(Date, 'now').mockReturnValue(BOB_READ + 1000);

    await client.markConversationRead('BOB ');

    expect(listener).toHaveBeenCalledTimes(1);
    expect(await unreadByHandle(client)).toEqual({ bob: 0, carol: 1 });
    expect(await client.getUnreadTotal()).toBe(1);
    subscription.remove();
  });

  // Each app record save rewrites the engine's whole state file (issue #30).
  it('marking a read conversation read again saves and announces nothing', async () => {
    const { client, clientModule, DeviceEventEmitter } = loadClient({
      since: READ_SINCE,
      lastRead: { bob: BOB_READ },
    });
    const { BingleJsi } = require('react-native-bingle-jsi');
    const readStateSaves = () =>
      (BingleJsi.setAppRecord as jest.Mock).mock.calls.filter(
        ([name]) => name === 'read_state',
      ).length;
    const listener = jest.fn();
    const subscription = DeviceEventEmitter.addListener(
      clientModule.READ_STATE_CHANGED_EVENT,
      listener,
    );
    const now = jest.spyOn(Date, 'now').mockReturnValue(BOB_READ + 1000);

    // Bob has unread messages, so the first one saves.
    await client.markConversationRead('bob');
    expect(listener).toHaveBeenCalledTimes(1);
    const savesAfterFirst = readStateSaves();
    expect(savesAfterFirst).toBeGreaterThan(0);

    now.mockReturnValue(BOB_READ + 5000);
    await client.markConversationRead('bob');
    await client.markConversationRead('Bob ');
    expect(readStateSaves()).toBe(savesAfterFirst);
    expect(listener).toHaveBeenCalledTimes(1);
    subscription.remove();
  });
});
