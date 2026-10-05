import React, { useCallback } from 'react';
import {
  GestureResponderEvent,
  Modal,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import type { Message } from '../api/client';
import styles from './InfoBox.scss';

const METADATA_POPOVER_WIDTH_RATIO = 0.75;
const METADATA_POPOVER_EDGE_MARGIN = 16;
const METADATA_POPOVER_VERTICAL_GAP = 10;
const METADATA_POPOVER_BASE_HEIGHT = 20;
const METADATA_POPOVER_ROW_HEIGHT = 34;

const padTwoDigits = (value: number) => String(value).padStart(2, '0');

export const formatMetadataTimestamp = (
  timestamp: string | null | undefined,
) => {
  if (!timestamp) {
    return 'Unknown';
  }

  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) {
    return timestamp;
  }

  return `${parsed.getFullYear()}-${padTwoDigits(parsed.getMonth() + 1)}-${padTwoDigits(parsed.getDate())} ${padTwoDigits(parsed.getHours())}:${padTwoDigits(parsed.getMinutes())}:${padTwoDigits(parsed.getSeconds())}`;
};

export type MetadataRow = {
  label: string;
  value: string;
  copyable?: boolean;
  multiline?: boolean;
  numberOfLines?: number;
  ellipsizeMode?: 'head' | 'middle' | 'tail' | 'clip';
};

const DELIVERY_ROUTE_LABELS = {
  direct: 'Direct',
  storeAndForward: 'Store and forward',
};

export const buildMessageMetadata = (message: Message): MetadataRow[] => {
  const resolvedId = message.algoAddress ?? message.id;
  const idRow = { label: 'Id', value: resolvedId, copyable: true };
  const deliveryRows: MetadataRow[] = message.deliveryRoute
    ? [
        {
          label: 'Delivery',
          value: DELIVERY_ROUTE_LABELS[message.deliveryRoute],
        },
      ]
    : [];

  if (message.sender === 'me') {
    const rows: MetadataRow[] = [
      idRow,
      ...deliveryRows,
      {
        label: 'Sent',
        value: message.isPending
          ? '<pending>'
          : formatMetadataTimestamp(message.sentAt),
      },
    ];

    // The engine records the cipher once a send completes (bingle_rust #292),
    // so only a delivered message has one to show.
    if (!message.isPending && !message.failureReason) {
      rows.push({ label: 'Cipher', value: message.cipherSuite ?? 'Unknown' });
    }

    if (message.failureReason) {
      rows.push({
        label: 'Error',
        value: message.failureReason,
        multiline: true,
      });
    }

    return rows;
  }

  return [
    idRow,
    ...deliveryRows,
    { label: 'Cipher', value: message.cipherSuite ?? 'Unknown' },
    { label: 'Sent', value: formatMetadataTimestamp(message.sentAt) },
    {
      label: 'Received',
      value: formatMetadataTimestamp(message.deliveredAt),
    },
  ];
};

type MetadataPopoverLayoutInput = {
  anchorX: number;
  anchorY: number;
  isSentMessage: boolean;
  rowCount: number;
  viewportWidth: number;
  viewportHeight: number;
  topInset: number;
};

type MetadataPopoverLayout = {
  top: number;
  left: number;
};

const clamp = (value: number, minimum: number, maximum: number) => {
  if (minimum > maximum) {
    return minimum;
  }

  return Math.min(Math.max(value, minimum), maximum);
};

export const computeMetadataPopoverLayout = ({
  anchorX,
  anchorY,
  isSentMessage,
  rowCount,
  viewportWidth,
  viewportHeight,
  topInset,
}: MetadataPopoverLayoutInput): MetadataPopoverLayout => {
  const popoverWidth = viewportWidth * METADATA_POPOVER_WIDTH_RATIO;
  const estimatedHeight =
    METADATA_POPOVER_BASE_HEIGHT + rowCount * METADATA_POPOVER_ROW_HEIGHT;
  const minLeft = METADATA_POPOVER_EDGE_MARGIN;
  const maxLeft = viewportWidth - METADATA_POPOVER_EDGE_MARGIN - popoverWidth;

  const preferredLeft = isSentMessage
    ? anchorX - popoverWidth + 24
    : anchorX - 20;

  const left = clamp(preferredLeft, minLeft, maxLeft);

  const preferredAboveTop =
    anchorY - estimatedHeight - METADATA_POPOVER_VERTICAL_GAP;
  const minTop = topInset + METADATA_POPOVER_EDGE_MARGIN;
  const maxTop =
    viewportHeight - METADATA_POPOVER_EDGE_MARGIN - estimatedHeight;

  let top = preferredAboveTop;
  if (top < minTop) {
    top = anchorY + METADATA_POPOVER_VERTICAL_GAP;
  }

  top = clamp(top, minTop, maxTop);

  return { top, left };
};

type InfoBoxProps = {
  visible: boolean;
  rows: MetadataRow[];
  top: number;
  left: number;
  onDismiss: () => void;
};

export const InfoBox = ({
  visible,
  rows,
  top,
  left,
  onDismiss,
}: InfoBoxProps) => {
  const handleCopy = useCallback(
    (value: string, event?: GestureResponderEvent) => {
      event?.stopPropagation();
      Clipboard.setString(value);
    },
    [],
  );

  if (!visible) {
    return null;
  }

  return (
    <Modal transparent visible animationType="none" onRequestClose={onDismiss}>
      <TouchableOpacity
        style={styles.metadataModalRoot}
        activeOpacity={1}
        onPress={onDismiss}
      >
        <TouchableOpacity
          style={[
            styles.metadataPopover,
            {
              width: `${METADATA_POPOVER_WIDTH_RATIO * 100}%`,
              top,
              left,
            },
          ]}
          activeOpacity={1}
          onPress={onDismiss}
        >
          {rows.map(row => {
            const numberOfLines = row.multiline
              ? undefined
              : (row.numberOfLines ?? 1);
            const ellipsizeMode = row.multiline
              ? undefined
              : (row.ellipsizeMode ?? (row.copyable ? 'middle' : 'tail'));

            return (
              <View key={row.label} style={styles.metadataLine}>
                <Text style={styles.metadataLabel}>{row.label}:</Text>
                <View style={styles.metadataValueRow}>
                  <Text
                    style={[
                      styles.metadataValue,
                      row.copyable ? styles.metadataCopyableValue : null,
                    ]}
                    numberOfLines={numberOfLines}
                    ellipsizeMode={ellipsizeMode}
                  >
                    {row.value}
                  </Text>
                  {row.copyable && (
                    <TouchableOpacity
                      style={styles.metadataCopyButton}
                      onPress={event => handleCopy(row.value, event)}
                    >
                      <Text style={styles.metadataCopyText}>Copy</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            );
          })}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
};
