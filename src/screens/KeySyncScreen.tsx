// The iCloud Keychain choice at launch (issue bingle_ux_rn#141), while none is recorded: after the update
// moves an existing account key into the Keychain, or when the app was closed before the
// onboarding choice. The key stays on this device until the user chooses.
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { client } from '../api/client';
import { APP_NAME } from '../branding';
import { KeySyncChoice } from '../components/KeySyncChoice';
import { PrimaryButton } from '../components/KeyStorageButtons';
import styles from './KeyStorage.scss';

const KeySyncScreen = ({ onDone }: { onDone: () => void }) => {
  const insets = useSafeAreaInsets();
  const [sync, setSync] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.setKeySync(sync);
      onDone();
    } catch (e) {
      console.warn('Could not record the iCloud Keychain choice:', e);
      setError('That choice could not be saved. Please try again.');
      setBusy(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.section} testID="key-sync-screen">
          <Text style={styles.title}>Your account key</Text>
          <Text style={styles.description}>
            {APP_NAME} keeps your account key in the iPhone's Keychain, out of
            device backups. Choose whether iCloud Keychain keeps a copy for your
            other devices.
          </Text>
          <KeySyncChoice
            sync={sync}
            onChange={setSync}
            disabled={busy}
            testID="key-sync-screen-choice"
          />
          {error !== null && (
            <Text style={styles.errorText} testID="key-sync-screen-error">
              {error}
            </Text>
          )}
          <PrimaryButton
            title="Continue"
            onPress={save}
            busy={busy}
            testID="key-sync-screen-continue"
          />
        </View>
      </ScrollView>
    </View>
  );
};

export default KeySyncScreen;
