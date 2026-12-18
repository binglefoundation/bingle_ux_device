// Shown when the age check (#54) stops the app: the user is under 13, has
// Screen Time's Communication Limits on (#56), didn't share an age range where
// the law requires one, or the check couldn't run.
import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { ShieldAlert } from 'lucide-react-native';
import styles from './AgeCheckScreen.scss';
import { APP_NAME } from '../branding';
import { type BlockingOutcome, MINIMUM_AGE } from '../api/ageAssurance';

interface Props {
  reason: BlockingOutcome;
  onCheckAgain: () => void;
}

const TEXT: Record<BlockingOutcome, { title: string; message: string }> = {
  under13: {
    title: `${APP_NAME} is for ages ${MINIMUM_AGE} and over`,
    message: `Your Apple Account's age range is under ${MINIMUM_AGE}, so ${APP_NAME} can't be used on it. If the age range is wrong, a parent or guardian can change it in Family Sharing, then tap Check again.`,
  },
  communicationLimits: {
    title: `${APP_NAME} can't be used with Communication Limits on`,
    message: `A parent or guardian has turned on Communication Limits in Screen Time for your Apple Account. ${APP_NAME} can't check who you talk to against them, so it can't be used while they're on. A parent or guardian can turn them off in Screen Time, then tap Check again.`,
  },
  declined: {
    title: 'Share your age range to continue',
    message: `The law where you live requires ${APP_NAME} to check the age range on your Apple Account before you use it. ${APP_NAME} only learns which range you're in, and keeps that on this device.`,
  },
  failed: {
    title: "Your age range couldn't be checked",
    message: `Where the law requires it, ${APP_NAME} checks the age range on your Apple Account before you use it, and the check didn't work. Check your internet connection, then try again.`,
  },
};

const AgeCheckScreen: React.FC<Props> = ({ reason, onCheckAgain }) => {
  const { title, message } = TEXT[reason];
  return (
    <View style={styles.container} testID={`age-check-${reason}`}>
      <ShieldAlert size={80} color="#8E8E93" style={styles.icon} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      <TouchableOpacity
        style={styles.button}
        onPress={onCheckAgain}
        testID="age-check-again"
      >
        <Text style={styles.buttonText}>Check again</Text>
      </TouchableOpacity>
    </View>
  );
};

export default AgeCheckScreen;
