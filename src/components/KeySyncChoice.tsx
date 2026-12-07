// Where the account key is kept (issue bingle_ux_rn#141): synced through iCloud Keychain, or on this device
// only. Shown on the onboarding backup and restore screens, at launch while no choice is
// recorded, and in Settings.
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styles from './KeySyncChoice.scss';

const OPTIONS: { sync: boolean; label: string; description: string }[] = [
  {
    sync: true,
    label: 'Back up with iCloud Keychain (recommended)',
    description:
      'Your account key is kept in iCloud Keychain, end-to-end encrypted, so your other Apple devices and a new iPhone signed in to your Apple Account can use it.',
  },
  {
    sync: false,
    label: 'Keep on this device only',
    description:
      "Your account key never leaves this iPhone. If you lose it, you'll need your recovery phrase.",
  },
];

export const KeySyncChoice = ({
  sync,
  onChange,
  disabled = false,
  testID = 'key-sync',
}: {
  sync: boolean;
  onChange: (sync: boolean) => void;
  disabled?: boolean;
  testID?: string;
}) => (
  <View style={styles.container} testID={testID} accessibilityRole="radiogroup">
    {OPTIONS.map(option => {
      const selected = option.sync === sync;
      return (
        <TouchableOpacity
          key={String(option.sync)}
          style={[styles.option, disabled && styles.optionDisabled]}
          activeOpacity={disabled ? 1 : 0.7}
          disabled={disabled}
          onPress={() => onChange(option.sync)}
          accessibilityRole="radio"
          accessibilityState={{ selected, disabled }}
          testID={`${testID}-${option.sync ? 'icloud' : 'device'}`}
        >
          <View style={styles.radio}>
            {selected ? <View style={styles.radioDot} /> : null}
          </View>
          <View style={styles.labelColumn}>
            <Text style={styles.label}>{option.label}</Text>
            <Text style={styles.description}>{option.description}</Text>
          </View>
        </TouchableOpacity>
      );
    })}
  </View>
);
