import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import type { MailboxCheckProgress } from '../context/NudgeContext';
import styles from './CheckingForMessages.scss';

export interface CheckingForMessagesProps {
  visible: boolean;
  progress?: MailboxCheckProgress | null;
  onDismiss?: () => void;
}

/** The bar's steps, in order; `unreachable` stays on the connecting step. */
const STEPS = ['starting', 'connecting', 'reading'] as const;

const stepOf = (progress: MailboxCheckProgress | null | undefined): number => {
  if (!progress) {
    return 0;
  }
  if (progress.stage === 'unreachable') {
    return STEPS.indexOf('connecting');
  }
  return STEPS.indexOf(progress.stage);
};

/** The banner's text for a stage of the check (issue bingle_ux_rn#174). */
export const progressText = (
  progress: MailboxCheckProgress | null | undefined,
): string => {
  if (progress && progress.read > 0) {
    return progress.read === 1
      ? 'received 1 message…'
      : `received ${progress.read} messages…`;
  }
  switch (progress?.stage) {
    case 'connecting':
      return 'connecting to your Mailbox…';
    case 'reading':
      return 'reading your Mailbox…';
    case 'unreachable':
      return progress.retryInSecs !== null
        ? `can't reach your Mailbox, retrying in ${progress.retryInSecs}s…`
        : "can't reach your Mailbox, retrying…";
    default:
      return 'checking for messages…';
  }
};

/**
 * Affordance shown after a nudge tap while the engine session syncs (issue bingle_ux_rn#12).
 * Deliberately content-free — it names no sender — matching the non-identifying
 * nudge. Rendered inline as a full-width strip (below the screen's status row,
 * above the message list), and tappable to dismiss. Its text and stepped bar
 * follow the Mailbox check's stage and count the messages received (issue
 * bingle_ux_rn#174); there is no percentage, as nobody knows how many messages wait.
 */
export const CheckingForMessages = ({
  visible,
  progress,
  onDismiss,
}: CheckingForMessagesProps) => {
  if (!visible) {
    return null;
  }
  const text = progressText(progress);
  const step = stepOf(progress);
  return (
    <TouchableOpacity
      style={styles.banner}
      activeOpacity={0.8}
      onPress={onDismiss}
      accessibilityRole="button"
      accessibilityLabel={`${text} Tap to dismiss`}
      testID="checking-for-messages"
    >
      <View style={styles.row}>
        <ActivityIndicator size="small" color="#FFFFFF" />
        <Text style={styles.text} testID="checking-for-messages-text">
          {text}
        </Text>
        <Text style={styles.dismiss}>✕</Text>
      </View>
      <View style={styles.steps} testID="checking-for-messages-steps">
        {STEPS.map((name, index) => (
          <View
            key={name}
            style={[
              styles.step,
              index <= step ? styles.stepDone : null,
              progress?.stage === 'unreachable' && index === step
                ? styles.stepWarning
                : null,
            ]}
          />
        ))}
      </View>
    </TouchableOpacity>
  );
};

export default CheckingForMessages;
