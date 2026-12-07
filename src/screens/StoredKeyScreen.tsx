// A key an earlier install left in the Keychain (issue bingle_ux_rn#141), found when there is no account:
// the app was reinstalled, or this is a new device with the key synced through iCloud Keychain.
// Continuing uses it without the recovery phrase. Creating or restoring another account instead
// asks before it replaces a synced key (bingle_ux_rn#179, src/api/syncedKeyGuard.ts).
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { client } from '../api/client';
import { APP_NAME } from '../branding';
import { shortAddress } from '../api/syncedKeyGuard';
import { LinkButton, PrimaryButton } from '../components/KeyStorageButtons';
import styles from './KeyStorage.scss';

export interface StoredKey {
  readonly address: string;
  // Kept in iCloud Keychain, so on the user's other devices too.
  readonly synced: boolean;
}

const StoredKeyScreen = ({
  storedKey,
  onRestored,
  onUseAnother,
}: {
  storedKey: StoredKey;
  // Stays busy until it resolves, so nothing else shows while the app opens the account.
  onRestored: () => Promise<void>;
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
      await onRestored();
    } catch (e) {
      console.warn('Could not use the stored key:', e);
      setError(
        'That account could not be opened. Please try again, or restore it with its recovery phrase.',
      );
      setBusy(false);
    }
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
            onPress={onUseAnother}
            disabled={busy}
            testID="stored-key-use-another"
          />
        </View>
      </ScrollView>
    </View>
  );
};

export default StoredKeyScreen;
