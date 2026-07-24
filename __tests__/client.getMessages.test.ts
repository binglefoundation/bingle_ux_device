describe('client getMessages cipher suite mapping', () => {
  const loadClient = () => {
    jest.resetModules();
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, BingleJsi };
  };

  it('prefers explicit cipher_suite field when present', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        sender_handle: 'alice',
        recipient_handles: ['me-handle'],
        timestamp: 1_717_540_000_000,
        text: '{"cipher_suite":"WRONG","text":"Echo"}',
        cipher_suite: 'TLS_AES_256_GCM_SHA384',
      },
    ]);

    const messages = await client.getMessages('alice');

    expect(messages).toHaveLength(1);
    expect(messages[0].cipherSuite).toBe('TLS_AES_256_GCM_SHA384');
  });

  it('extracts cipher_suite from JSON text when native field is missing', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        sender_handle: 'alice',
        recipient_handles: ['me-handle'],
        timestamp: 1_717_540_000_000,
        text: '{"cipher_suite":"ECDHE-ECDSA-AES256-GCM-SHA384","text":"Echo: 1136 Fri"}',
      },
    ]);

    const messages = await client.getMessages('alice');

    expect(messages).toHaveLength(1);
    expect(messages[0].cipherSuite).toBe('ECDHE-ECDSA-AES256-GCM-SHA384');
  });

  it('keeps cipherSuite null when text is plain and native field is missing', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        sender_handle: 'alice',
        recipient_handles: ['me-handle'],
        timestamp: 1_717_540_000_000,
        text: 'Echo: 1136 Fri',
      },
    ]);

    const messages = await client.getMessages('alice');

    expect(messages).toHaveLength(1);
    expect(messages[0].cipherSuite).toBeNull();
  });

  it('uses recipient id for sent messages and sender id for received messages', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([
      { id: 'ALICE_ID', handle: 'alice' },
    ]);
    BingleJsi.getMessages.mockResolvedValue([
      {
        sender_handle: 'alice',
        recipient_handles: ['me-handle'],
        timestamp: 1_717_540_000_000,
        text: 'received from alice',
      },
      {
        sender_handle: 'me-handle',
        recipient_handles: ['alice'],
        timestamp: 1_717_540_100_000,
        text: 'sent to alice',
      },
    ]);

    const messages = await client.getMessages('alice');

    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({
      sender: 'alice',
      algoAddress: 'ALICE_ID',
    });
    expect(messages[1]).toMatchObject({
      sender: 'me',
      algoAddress: 'ALICE_ID',
    });
  });

  it('coalesces overlapping getMessages calls into one native snapshot request', async () => {
    const { client, BingleJsi } = loadClient();
    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([
      { id: 'ALICE_ID', handle: 'alice' },
      { id: 'BOB_ID', handle: 'bob' },
    ]);

    let resolveMessages: ((value: unknown) => void) | undefined;
    BingleJsi.getMessages.mockImplementation(
      () =>
        new Promise(resolve => {
          resolveMessages = resolve;
        }),
    );

    const alicePromise = client.getMessages('alice');
    const bobPromise = client.getMessages('bob');

    await new Promise<void>(resolve => setTimeout(() => resolve(), 0));

    expect(BingleJsi.getMessages).toHaveBeenCalledTimes(1);
    expect(BingleJsi.keypairStatus).toHaveBeenCalledTimes(1);
    expect(BingleJsi.getContacts).toHaveBeenCalledTimes(1);

    resolveMessages!([
      {
        sender_handle: 'alice',
        recipient_handles: ['me-handle'],
        timestamp: 1_717_540_000_000,
        text: 'echo from alice',
      },
      {
        sender_handle: 'bob',
        recipient_handles: ['me-handle'],
        timestamp: 1_717_540_100_000,
        text: 'echo from bob',
      },
    ]);

    const [aliceMessages, bobMessages] = await Promise.all([
      alicePromise,
      bobPromise,
    ]);

    expect(aliceMessages).toHaveLength(1);
    expect(aliceMessages[0].sender).toBe('alice');
    expect(bobMessages).toHaveLength(1);
    expect(bobMessages[0].sender).toBe('bob');
  });

  it('refreshes in-flight snapshot when an onMessage event arrives mid-read', async () => {
    jest.resetModules();

    const listenerByEvent = new Map<string, (event: any) => void>();
    const reactNative: any = require('react-native');
    reactNative.NativeModules.BingleJsi =
      reactNative.NativeModules.BingleJsi ?? {};

    const addListenerSpy = jest
      .spyOn(reactNative.NativeEventEmitter.prototype, 'addListener')
      .mockImplementation((...args: unknown[]) => {
        const eventName = args[0] as string;
        const listener = args[1] as (event: any) => void;
        listenerByEvent.set(eventName, listener);
        return {
          remove: jest.fn(),
        };
      });

    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');

    BingleJsi.keypairStatus.mockResolvedValue({
      status: 'ACTIVE',
      id: 'MY_ALGO_ID',
      handle: 'me-handle',
    });
    BingleJsi.getContacts.mockResolvedValue([
      { id: 'ALICE_ID', handle: 'alice' },
    ]);

    let resolveFirstRead: ((value: any[]) => void) | null = null;
    BingleJsi.getMessages
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            resolveFirstRead = resolve;
          }),
      )
      .mockResolvedValueOnce([
        {
          sender_handle: 'alice',
          recipient_handles: ['me-handle'],
          timestamp: 1_717_540_001_000,
          text: '{"cipher_suite":"ECDHE-ECDSA-AES256-GCM-SHA384","text":"Echo: 1136 Fri"}',
        },
      ]);

    const messagesPromise = client.getMessages('alice');
    await new Promise<void>(resolve => setTimeout(() => resolve(), 0));

    const onMessage = listenerByEvent.get('onMessage');
    expect(onMessage).toBeDefined();
    onMessage?.({ sender_handle: 'alice', sender_id: 'ALICE_ID' });

    (resolveFirstRead as ((value: any[]) => void) | null)?.([
      {
        sender_handle: 'alice',
        recipient_handles: ['me-handle'],
        timestamp: 1_717_540_000_000,
        text: 'stale payload',
      },
    ]);

    const messages = await messagesPromise;

    expect(BingleJsi.getMessages).toHaveBeenCalledTimes(2);
    expect(messages).toHaveLength(1);
    expect(messages[0].cipherSuite).toBe('ECDHE-ECDSA-AES256-GCM-SHA384');

    addListenerSpy.mockRestore();
  });
});
