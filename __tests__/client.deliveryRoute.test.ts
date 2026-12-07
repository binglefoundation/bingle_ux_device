// How getMessages decides whether a message travelled over a live session or
// through a store-and-forward Mailbox (issue bingle_ux_rn#58). See resolveDeliveryRoute in
// src/api/client.ts.

describe('client getMessages delivery route mapping', () => {
  const loadMessages = async (native: object[]) => {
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
    return client.getMessages('alice');
  };

  const received = {
    sender_handle: 'alice',
    recipient_handles: ['me-handle'],
    timestamp: 1_717_540_000_000,
    text: 'hello',
  };
  const sent = {
    sender_handle: 'me-handle',
    recipient_handles: ['alice'],
    timestamp: 1_717_540_001_000,
    text: 'hi',
    progress: 1.0,
  };

  it('treats a received message with a delivered time as store-and-forward', async () => {
    const messages = await loadMessages([
      {
        ...received,
        sent_time: 1_717_539_000_000,
        delivered_time: 1_717_540_000_000,
      },
    ]);

    expect(messages[0].deliveryRoute).toBe('storeAndForward');
  });

  it('treats a received message without a delivered time as direct', async () => {
    const messages = await loadMessages([
      { ...received, sent_time: null, delivered_time: null },
      received,
    ]);

    expect(messages.map((m: any) => m.deliveryRoute)).toEqual([
      'direct',
      'direct',
    ]);
  });

  it('leaves the route of a sent message unknown when the engine does not report it', async () => {
    const messages = await loadMessages([sent]);

    expect(messages[0].sender).toBe('me');
    expect(messages[0].deliveryRoute).toBeNull();
  });

  it('carries the envelope cipher suite of a store-and-forward message', async () => {
    const suite =
      'HPKE[DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, ChaCha20-Poly1305]';
    const messages = await loadMessages([
      {
        ...received,
        delivered_time: 1_717_540_000_000,
        delivery_route: 'StoreAndForward',
        cipher_suite: suite,
      },
      { ...sent, delivery_route: 'StoreAndForward', cipher_suite: suite },
    ]);

    expect(messages.map((m: any) => m.cipherSuite)).toEqual([suite, suite]);
  });

  it('prefers the route the engine reports, for sent and received messages', async () => {
    const messages = await loadMessages([
      { ...sent, delivery_route: 'StoreAndForward' },
      { ...sent, timestamp: 1_717_540_002_000, delivery_route: 'Direct' },
      {
        ...received,
        delivered_time: 1_717_540_000_000,
        delivery_route: 'Direct',
      },
    ]);

    // Ordered by send time: the received message, then the two sends.
    expect(messages.map((m: any) => m.deliveryRoute)).toEqual([
      'direct',
      'storeAndForward',
      'direct',
    ]);
  });
});
