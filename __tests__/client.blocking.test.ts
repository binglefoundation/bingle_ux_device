// Self-service blocking in the client (issue bingle_ux_rn#34): blockUser records an
// unknown sender as a contact before blocking, and messages stored before a
// block are hidden from conversations and chats.
describe('client blocking', () => {
  const loadClient = () => {
    jest.resetModules();
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ID',
      handle: 'me',
    });
    return { client, BingleJsi };
  };

  it('adds an unknown sender as a contact, then blocks their address', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([]);

    await client.blockUser('bob', 'BOB_ADDR');

    expect(BingleJsi.addContact).toHaveBeenCalledWith(
      'bob',
      'BOB_ADDR',
      'Received',
    );
    expect(BingleJsi.blockContact).toHaveBeenCalledWith('BOB_ADDR');
  });

  it('blocks a known contact without re-adding it', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([
      { handle: 'bob', id: 'BOB_ADDR' },
    ]);

    await client.blockUser('bob', 'BOB_ADDR');

    expect(BingleJsi.addContact).not.toHaveBeenCalled();
    expect(BingleJsi.blockContact).toHaveBeenCalledWith('BOB_ADDR');
  });

  it('looks up the address when the caller has none', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.handleLookup.mockResolvedValue('LOOKED_UP_ADDR');

    await client.blockUser('bob', null);

    expect(BingleJsi.handleLookup).toHaveBeenCalledWith('bob');
    expect(BingleJsi.blockContact).toHaveBeenCalledWith('LOOKED_UP_ADDR');
  });

  it('unblocks and lists blocked contacts', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getBlockedContacts.mockResolvedValue([
      { handle: 'bob', id: 'BOB_ADDR' },
    ]);

    await expect(client.getBlockedContacts()).resolves.toEqual([
      { id: 'BOB_ADDR', name: 'bob', handle: 'bob' },
    ]);
    await client.unblockUser('BOB_ADDR');
    expect(BingleJsi.unblockContact).toHaveBeenCalledWith('BOB_ADDR');
  });

  it('hides conversations and messages stored before a block', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getBlockedContacts.mockResolvedValue([
      { handle: '@@Bob_X', id: 'BOB_ADDR' },
    ]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        id: 'b1',
        sender_handle: 'bobx',
        recipient_handles: ['me'],
        timestamp: 1_000,
        text: 'from blocked bob',
      },
      {
        id: 'b2',
        sender_handle: 'me',
        recipient_handles: ['bobx'],
        timestamp: 2_000,
        text: 'to blocked bob',
      },
      {
        id: 'c1',
        sender_handle: 'carol',
        recipient_handles: ['me'],
        timestamp: 3_000,
        text: 'hi from carol',
      },
    ]);

    const conversations = await client.getConversations();
    expect(
      conversations.map(
        (c: { contact: { handle: string } }) => c.contact.handle,
      ),
    ).toEqual(['carol']);
    await expect(client.getMessages('bobx')).resolves.toEqual([]);
  });

  // A moderator's on-chain block (bingle_ux_rn#214, bingle_rust #533) hides the same way.
  it('hides conversations and messages with a contact a moderator has blocked', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getBlockedContacts.mockResolvedValue([]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        id: 'm1',
        sender_handle: 'mallory',
        recipient_handles: ['me'],
        timestamp: 1_000,
        text: 'from blocked mallory',
      },
      {
        id: 'm2',
        sender_handle: 'me',
        recipient_handles: ['mallory'],
        timestamp: 2_000,
        text: 'to blocked mallory',
      },
      {
        id: 'c1',
        sender_handle: 'carol',
        recipient_handles: ['me'],
        timestamp: 3_000,
        text: 'hi from carol',
      },
    ]);

    const conversations = await client.getConversations();
    expect(
      conversations.map(
        (c: { contact: { handle: string } }) => c.contact.handle,
      ),
    ).toEqual(['carol']);
    await expect(client.getMessages('mallory')).resolves.toEqual([]);
  });

  it('hides both kinds of block together', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getBlockedContacts.mockResolvedValue([
      { handle: 'bob', id: 'BOB_ADDR' },
    ]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);
    BingleJsi.getMessages.mockResolvedValue(
      ['bob', 'mallory', 'carol'].map((sender, i) => ({
        id: `m${i}`,
        sender_handle: sender,
        recipient_handles: ['me'],
        timestamp: 1_000 * (i + 1),
        text: `from ${sender}`,
      })),
    );

    const conversations = await client.getConversations();
    expect(
      conversations.map(
        (c: { contact: { handle: string } }) => c.contact.handle,
      ),
    ).toEqual(['carol']);
  });

  // The engine keeps a moderator-blocked user in getContacts(), and every
  // contact gets a conversation row, so the contact itself must be dropped too.
  it('drops a moderator-blocked contact with no messages from the conversation list', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
      { handle: 'carol', id: 'CAROL_ADDR' },
    ]);
    BingleJsi.getBlockedContacts.mockResolvedValue([]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);
    BingleJsi.getMessages.mockResolvedValue([]);

    const conversations = await client.getConversations();
    expect(
      conversations.map(
        (c: { contact: { handle: string } }) => c.contact.handle,
      ),
    ).toEqual(['carol']);
  });

  it('leaves moderator blocks out of the Settings blocked list', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getBlockedContacts.mockResolvedValue([]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);

    await expect(client.getBlockedContacts()).resolves.toEqual([]);
  });

  // bingle_ux_rn#214: a blocked user is invisible: not suggested, not found by search, and
  // can't be messaged.
  it('leaves a moderator-blocked user out of contacts', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
      { handle: 'carol', id: 'CAROL_ADDR' },
    ]);
    BingleJsi.getBlockedContacts.mockResolvedValue([]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);

    const contacts = await client.getContacts();
    expect(contacts.map((c: { handle: string }) => c.handle)).toEqual([
      'carol',
    ]);
  });

  it('leaves blocked users out of handle search', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getBlockedContacts.mockResolvedValue([
      { handle: 'bob', id: 'BOB_ADDR' },
    ]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);
    BingleJsi.handleLookupMatches.mockResolvedValue([
      { id: 'BOB_ADDR', canonical_handle: 'bob', exact: false },
      { id: 'MALLORY_ADDR', canonical_handle: 'Mallory', exact: false },
      { id: 'BOBBY_ADDR', canonical_handle: 'bobby', exact: false },
    ]);

    const matches = await client.handleLookupMatches('bo');
    expect(
      matches.map((m: { canonicalHandle: string }) => m.canonicalHandle),
    ).toEqual(['bobby']);
  });

  it('reports both kinds of block from isBlocked', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getBlockedContacts.mockResolvedValue([
      { handle: 'bob', id: 'BOB_ADDR' },
    ]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);

    await expect(client.isBlocked('bob')).resolves.toBe(true);
    await expect(client.isBlocked('@Mallory')).resolves.toBe(true);
    await expect(client.isBlocked('carol')).resolves.toBe(false);
  });

  it("won't queue a message to a blocked user", async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.getBlockedContacts.mockResolvedValue([]);
    BingleJsi.getModeratorBlockedContacts.mockResolvedValue([
      { handle: 'mallory', id: 'MALLORY_ADDR' },
    ]);

    await expect(client.queueMessage('mallory', 'hi')).rejects.toThrow(
      'blocked',
    );
    expect(BingleJsi.queueMessage).not.toHaveBeenCalled();
  });
});
