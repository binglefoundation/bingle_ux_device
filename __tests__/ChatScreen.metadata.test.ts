import {
  buildMessageMetadata,
  computeMetadataPopoverLayout,
  formatMetadataTimestamp,
} from '../src/components/InfoBox';
import type { Message } from '../src/api/client';

const HPKE_SUITE =
  'HPKE[DHKEM(X25519, HKDF-SHA256), HKDF-SHA256, ChaCha20-Poly1305]';

const baseMessage: Message = {
  id: 'message-1',
  text: 'hello',
  sender: 'alice',
  sentAt: '2024-01-02T15:04:00.000Z',
  deliveredAt: '2024-01-02T15:04:30.000Z',
};

describe('ChatScreen metadata helpers', () => {
  it('formats missing timestamps as Unknown', () => {
    expect(formatMetadataTimestamp(undefined)).toBe('Unknown');
    expect(formatMetadataTimestamp(null)).toBe('Unknown');
  });

  it('formats valid timestamps as YYYY-MM-DD hh:mm:ss', () => {
    expect(formatMetadataTimestamp('2024-01-02T03:04:05')).toBe(
      '2024-01-02 03:04:05',
    );
  });

  it('builds received metadata rows using algo address, cipher, sent and received times', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'alice',
      algoAddress: 'ALGO_RECEIVED_ID',
      cipherSuite: 'TLS_AES_128_GCM_SHA256',
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Id', value: 'ALGO_RECEIVED_ID', copyable: true },
      { label: 'Cipher', value: 'TLS_AES_128_GCM_SHA256' },
      { label: 'Sent', value: formatMetadataTimestamp(message.sentAt) },
      {
        label: 'Received',
        value: formatMetadataTimestamp(message.deliveredAt),
      },
    ]);
  });

  it('shows the delivery route of a received message', () => {
    const viaMailbox: Message = {
      ...baseMessage,
      algoAddress: 'ALGO_RECEIVED_ID',
      cipherSuite: HPKE_SUITE,
      deliveryRoute: 'storeAndForward',
    };
    expect(buildMessageMetadata(viaMailbox)).toEqual([
      { label: 'Id', value: 'ALGO_RECEIVED_ID', copyable: true },
      { label: 'Delivery', value: 'Store and forward' },
      { label: 'Cipher', value: HPKE_SUITE },
      { label: 'Sent', value: formatMetadataTimestamp(viaMailbox.sentAt) },
      {
        label: 'Received',
        value: formatMetadataTimestamp(viaMailbox.deliveredAt),
      },
    ]);

    const live: Message = { ...viaMailbox, deliveryRoute: 'direct' };
    expect(buildMessageMetadata(live)[1]).toEqual({
      label: 'Delivery',
      value: 'Direct',
    });
  });

  it('shows the delivery route of a sent message once the engine reports it', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'me',
      algoAddress: 'ALGO_SENT_ID',
      isPending: false,
      sentAt: '2024-02-03T12:15:00.000Z',
      deliveryRoute: 'storeAndForward',
      cipherSuite: HPKE_SUITE,
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Id', value: 'ALGO_SENT_ID', copyable: true },
      { label: 'Delivery', value: 'Store and forward' },
      { label: 'Sent', value: formatMetadataTimestamp(message.sentAt) },
      { label: 'Cipher', value: HPKE_SUITE },
    ]);
  });

  it('omits the cipher row for a failed send', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'me',
      algoAddress: 'ALGO_SENT_ID',
      isPending: false,
      sentAt: '2024-02-03T12:15:00.000Z',
      failureReason: 'Peer unreachable',
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Id', value: 'ALGO_SENT_ID', copyable: true },
      { label: 'Sent', value: formatMetadataTimestamp(message.sentAt) },
      { label: 'Error', value: 'Peer unreachable', multiline: true },
    ]);
  });

  it('builds sent metadata rows with pending state', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'me',
      algoAddress: 'ALGO_SENT_ID',
      isPending: true,
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Id', value: 'ALGO_SENT_ID', copyable: true },
      { label: 'Sent', value: '<pending>' },
    ]);
  });

  it('builds sent metadata rows with sent timestamp when not pending', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'me',
      algoAddress: 'ALGO_SENT_ID',
      isPending: false,
      sentAt: '2024-02-03T12:15:00.000Z',
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Id', value: 'ALGO_SENT_ID', copyable: true },
      { label: 'Sent', value: formatMetadataTimestamp(message.sentAt) },
      { label: 'Cipher', value: 'Unknown' },
    ]);
  });

  it('falls back to message id when algo address is missing', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'me',
      algoAddress: null,
      isPending: true,
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Id', value: 'message-1', copyable: true },
      { label: 'Sent', value: '<pending>' },
    ]);
  });

  it('positions metadata popover above sent messages and keeps it on screen', () => {
    expect(
      computeMetadataPopoverLayout({
        anchorX: 360,
        anchorY: 620,
        isSentMessage: true,
        rowCount: 3,
        viewportWidth: 390,
        viewportHeight: 844,
        topInset: 47,
      }),
    ).toEqual({
      top: 488,
      left: 81.5,
    });
  });

  it('moves metadata popover below when there is no room above and clamps left edge', () => {
    expect(
      computeMetadataPopoverLayout({
        anchorX: 8,
        anchorY: 80,
        isSentMessage: false,
        rowCount: 3,
        viewportWidth: 390,
        viewportHeight: 844,
        topInset: 47,
      }),
    ).toEqual({
      top: 90,
      left: 16,
    });
  });
});
