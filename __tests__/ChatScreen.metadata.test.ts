import {
  buildMessageMetadata,
  computeMetadataPopoverLayout,
  formatMetadataTimestamp,
} from '../src/screens/ChatScreen';
import type { Message } from '../src/api/client';

const baseMessage: Message = {
  id: 'message-1',
  text: 'hello',
  sender: 'alice',
  timestamp: '2024-01-02T15:04:00.000Z',
};

describe('ChatScreen metadata helpers', () => {
  it('formats missing timestamps as Unknown', () => {
    expect(formatMetadataTimestamp(undefined)).toBe('Unknown');
    expect(formatMetadataTimestamp(null)).toBe('Unknown');
  });

  it('builds received metadata rows using algo address, cipher and timestamp', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'alice',
      algoAddress: 'ALGO_RECEIVED_ID',
      cipherSuite: 'TLS_AES_128_GCM_SHA256',
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Algo address', value: 'ALGO_RECEIVED_ID' },
      { label: 'Cipher', value: 'TLS_AES_128_GCM_SHA256' },
      { label: 'Timestamp', value: formatMetadataTimestamp(message.timestamp) },
    ]);
  });

  it('builds sent metadata rows with pending state', () => {
    const message: Message = {
      ...baseMessage,
      sender: 'me',
      algoAddress: 'ALGO_SENT_ID',
      isPending: true,
      sentAt: null,
    };

    expect(buildMessageMetadata(message)).toEqual([
      { label: 'Algo address', value: 'ALGO_SENT_ID' },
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
      { label: 'Algo address', value: 'ALGO_SENT_ID' },
      { label: 'Sent', value: formatMetadataTimestamp(message.sentAt) },
    ]);
  });

  it('positions metadata popover above sent messages and keeps it on screen', () => {
    expect(computeMetadataPopoverLayout({
      anchorX: 360,
      anchorY: 620,
      isSentMessage: true,
      rowCount: 3,
      viewportWidth: 390,
      viewportHeight: 844,
      topInset: 47,
    })).toEqual({
      top: 524,
      left: 134,
    });
  });

  it('moves metadata popover below when there is no room above and clamps left edge', () => {
    expect(computeMetadataPopoverLayout({
      anchorX: 8,
      anchorY: 80,
      isSentMessage: false,
      rowCount: 3,
      viewportWidth: 390,
      viewportHeight: 844,
      topInset: 47,
    })).toEqual({
      top: 90,
      left: 16,
    });
  });
});
