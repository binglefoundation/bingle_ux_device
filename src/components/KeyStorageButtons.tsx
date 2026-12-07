// The buttons of the key storage screens (issues bingle_ux_rn#141, bingle_ux_rn#142), styled as onboarding's.
import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity } from 'react-native';
import styles from '../screens/KeyStorage.scss';

export const PrimaryButton = ({
  title,
  onPress,
  disabled = false,
  busy = false,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  testID: string;
}) => (
  <TouchableOpacity
    style={[styles.button, (disabled || busy) && styles.buttonDisabled]}
    onPress={onPress}
    disabled={disabled || busy}
    testID={testID}
  >
    {busy ? (
      <ActivityIndicator color="#fff" />
    ) : (
      <Text style={styles.buttonText}>{title}</Text>
    )}
  </TouchableOpacity>
);

export const LinkButton = ({
  title,
  onPress,
  disabled = false,
  testID,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) => (
  <TouchableOpacity
    style={styles.linkButton}
    onPress={onPress}
    disabled={disabled}
    testID={testID}
  >
    <Text style={styles.linkText}>{title}</Text>
  </TouchableOpacity>
);
