import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity } from 'react-native';
import styles from './CheckingForMessages.scss';

export interface CheckingForMessagesProps {
  visible: boolean;
  onDismiss?: () => void;
}

/**
 * Affordance shown after a nudge tap while the engine session syncs (issue #12).
 * Deliberately content-free — it names no sender — matching the non-identifying
 * nudge. Rendered inline as a full-width strip (below the screen's status row,
 * above the message list), and tappable to dismiss; otherwise it stays up until
 * a new message arrives.
 */
export const CheckingForMessages = ({
  visible,
  onDismiss,
}: CheckingForMessagesProps) => {
  if (!visible) {
    return null;
  }
  return (
    <TouchableOpacity
      style={styles.banner}
      activeOpacity={0.8}
      onPress={onDismiss}
      accessibilityRole="button"
      accessibilityLabel="Checking for messages, tap to dismiss"
      testID="checking-for-messages"
    >
      <ActivityIndicator size="small" color="#FFFFFF" />
      <Text style={styles.text}>checking for messages…</Text>
      <Text style={styles.dismiss}>✕</Text>
    </TouchableOpacity>
  );
};

export default CheckingForMessages;
