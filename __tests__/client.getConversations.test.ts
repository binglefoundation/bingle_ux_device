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

  it('hides the conversation with the report handle', async () => {
    jest.resetModules();
    jest.doMock('../src/api/applicationBuildConfig', () => ({
      loadApplicationBuildConfig: jest.fn(async () => ({
        reportHandle: 'Bingle_Reports',
      })),
    }));
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'my-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        sender_handle: 'my-handle',
        recipient_handles: ['bingle_reports'],
        timestamp: 1_717_540_000_000,
        text: '{"type":"bingle_report"}',
      },
      {
        sender_handle: 'bob',
        recipient_handles: ['my-handle'],
        timestamp: 1_717_540_100_000,
        text: 'hello',
      },
    ]);

    const conversations = await client.getConversations();

    expect(
      conversations.map(
        (c: { contact: { handle: string } }) => c.contact.handle,
      ),
    ).toEqual(['bob']);
    jest.dontMock('../src/api/applicationBuildConfig');
  });
});
