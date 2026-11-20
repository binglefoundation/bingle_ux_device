// A key an earlier install left in the Keychain (issue #141), found when there is no account:
// the app was reinstalled, or this is a new device with the key synced through iCloud Keychain.
// Continuing uses it without the recovery phrase. Another account would replace it, and a synced
// key on every device signed in to the Apple Account, so that path warns first.
import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { client } from '../api/client';
import { APP_NAME } from '../branding';
import { LinkButton, PrimaryButton } from '../components/KeyStorageButtons';
import styles from './KeyStorage.scss';

export interface StoredKey {
  readonly address: string;
  // Kept in iCloud Keychain, so on the user's other devices too.
  readonly synced: boolean;
}

// The start and end of an address, enough to recognise it.
export const shortAddress = (address: string): string =>
  address.length <= 12
    ? address
    : `${address.slice(0, 6)}…${address.slice(-6)}`;

const StoredKeyScreen = ({
  storedKey,
  onRestored,
  onUseAnother,
}: {
  storedKey: StoredKey;
  onRestored: () => void;
  onUseAnother: () => void;
}) => {
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const restore = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.restoreStoredKey();
      onRestored();
    } catch (e) {
      console.warn('Could not use the stored key:', e);
      setError(
        'That account could not be opened. Please try again, or restore it with its recovery phrase.',
      );
      setBusy(false);
    }
  };

  const useAnother = () => {
    if (!storedKey.synced) {
      onUseAnother();
      return;
    }
    Alert.alert(
      'Use a different account?',
      `This account's key is kept in iCloud Keychain. Creating or restoring a different account removes it from every device signed in to your Apple Account, and you'll need its recovery phrase to use it again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Use a different account',
          style: 'destructive',
          onPress: onUseAnother,
        },
      ],
    );
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.section} testID="stored-key-screen">
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.description}>
            {storedKey.synced
              ? `Your iCloud Keychain has the key for a ${APP_NAME} account:`
              : `This iPhone still has the key for a ${APP_NAME} account:`}
          </Text>
          <Text style={styles.address} testID="stored-key-address">
            {shortAddress(storedKey.address)}
          </Text>
          {error !== null && (
            <Text style={styles.errorText} testID="stored-key-error">
              {error}
            </Text>
          )}
          <PrimaryButton
            title="Continue with this account"
            onPress={restore}
            busy={busy}
            testID="stored-key-continue"
          />
          <LinkButton
            title="Use a different account"
            onPress={useAnother}
            disabled={busy}
            testID="stored-key-use-another"
          />
        </View>
      </ScrollView>
    </View>
  );
};

export default StoredKeyScreen;
