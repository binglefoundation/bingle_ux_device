import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import styles from './CheckingForMessages.scss';

export interface CheckingForMessagesProps {
  visible: boolean;
}

/**
 * Transient, non-blocking affordance shown after a nudge tap while the engine
 * session syncs (issue #12). Deliberately content-free — it names no sender —
 * matching the non-identifying nudge. Overlays the top of the screen and passes
 * touches through (pointerEvents="none") so it never blocks the conversation
 * list beneath it.
 */
export const CheckingForMessages = ({ visible }: CheckingForMessagesProps) => {
  if (!visible) {
    return null;
  }
  return (
    <View style={styles.container} pointerEvents="none">
      <View style={styles.pill}>
        <ActivityIndicator size="small" color="#FFFFFF" />
        <Text style={styles.text}>checking for messages…</Text>
      </View>
    </View>
  );
};

export default CheckingForMessages;
