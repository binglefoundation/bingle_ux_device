// A state file restored from a device backup (issue bingle_ux_rn#142). It is sealed under a
// key that stays on the old device and under the recovery phrase, so it opens
// here only with the phrase, which brings the messages back. Without the
// phrase, the user can start afresh without them.
import React, { useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { client } from '../api/client';
import { APP_NAME } from '../branding';
import { LinkButton, PrimaryButton } from '../components/KeyStorageButtons';
import styles from './KeyStorage.scss';

const RestoredStateScreen = ({ onDone }: { onDone: () => void }) => {
  const insets = useSafeAreaInsets();
  const [phrase, setPhrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.openStateWithRecoveryPhrase(phrase);
      onDone();
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'InvalidPassphrase'
          ? e.message
          : 'Your messages could not be opened. Please try again.',
      );
      setBusy(false);
    }
  };

  const discard = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.discardStateFile();
      onDone();
    } catch (e) {
      console.warn('Could not discard the restored state file:', e);
      setError('That could not be done. Please try again.');
      setBusy(false);
    }
  };

  const confirmDiscard = () =>
    Alert.alert(
      'Start without these messages?',
      `Your messages and contacts from the backup are deleted from this iPhone. You can still restore your ${APP_NAME} account with its recovery phrase later.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete and start',
          style: 'destructive',
          onPress: discard,
        },
      ],
    );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.section} testID="restored-state-screen">
          <Text style={styles.title}>Open your messages</Text>
          <Text style={styles.description}>
            This iPhone has your {APP_NAME} messages from a backup. They're
            encrypted, so enter your 25-word recovery phrase to open them.
          </Text>
          <TextInput
            style={styles.phraseInput}
            placeholder="word1 word2 … word25"
            placeholderTextColor="#8E8E93"
            value={phrase}
            onChangeText={setPhrase}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            autoComplete="off"
            textContentType="none"
            multiline
            textAlignVertical="top"
            editable={!busy}
            testID="restored-state-input"
          />
          {error !== null && (
            <Text style={styles.errorText} testID="restored-state-error">
              {error}
            </Text>
          )}
          <PrimaryButton
            title="Open"
            onPress={open}
            disabled={phrase.trim().length === 0}
            busy={busy}
            testID="restored-state-open"
          />
          <LinkButton
            title="I don't have my recovery phrase"
            onPress={confirmDiscard}
            disabled={busy}
            testID="restored-state-discard"
          />
        </View>
      </ScrollView>
    </View>
  );
};

export default RestoredStateScreen;
