// Shown when the age check (#54) stops the app: the user is under 13, didn't
// share an age range where the law requires one, or the range couldn't be read.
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
  declined: {
    title: 'Share your age range to continue',
    message: `The law where you live requires ${APP_NAME} to check the age range on your Apple Account before you use it. ${APP_NAME} only learns which range you're in, and keeps that on this device.`,
  },
  failed: {
    title: "Your age range couldn't be checked",
    message: `The law where you live requires ${APP_NAME} to check the age range on your Apple Account before you use it, and the check didn't work. Check your internet connection, then try again.`,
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
