import React, { useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackIcon } from '../components/Icons';
import { client } from '../api/client';
import { useAccount } from '../context/AccountContext';
import styles from './DeleteAccountScreen.scss';

/**
 * What to tell the user when deleting fails. Every failure is safe to retry:
 * the engine changes nothing until the on-chain step succeeds, and a retry
 * resumes a part-way failure (bingle_rust #100). The iOS bridge's message names
 * the failure; the Android bridge sends only UniFFI's `reason=…`, so Android
 * falls through to the generic text.
 */
export const deleteErrorText = (error: unknown): string => {
  const message = error instanceof Error ? error.message : String(error);
  if (/NoBlockchain/i.test(message)) {
    return "Can't reach the Algorand network, so nothing was deleted. Check your connection and try again.";
  }
  if (/Retryable/i.test(message)) {
    return "Couldn't remove your handle from the blockchain, so nothing was deleted. Try again.";
  }
  if (/InternalError/i.test(message)) {
    return 'Your handle was removed, but clearing this device failed. Try again to finish.';
  }
  const reason = message.replace(/^reason=/, '');
  return `Couldn't delete your account: ${reason}. Try again.`;
};

/**
 * Delete my account (issue bingle_ux_rn#45, App Store guideline 5.1.1(v)). The user types
 * their handle to enable the button, so a stray tap can't delete. Deleting opts
 * the account out of the Bingle DApp and clears this device; the app then
 * returns to first run.
 */
const DeleteAccountScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const { myHandle, onAccountDeleted } = useAccount();
  const [entered, setEntered] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const matches = myHandle !== null && entered.trim() === myHandle;
  const showMismatch = entered.trim().length > 0 && !matches;

  const handleDelete = async () => {
    if (!matches || deleting) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await client.deleteAccount();
    } catch (e) {
      setError(deleteErrorText(e));
      setDeleting(false);
      return;
    }
    // The app leaves the signed-in screens, so this one unmounts.
    onAccountDeleted();
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          disabled={deleting}
          testID="delete-account-cancel"
        >
          <BackIcon size={24} />
          <Text style={styles.backText}>Cancel</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Delete my account</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={[
          styles.bodyContent,
          { paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        // On iOS, inset the content by the keyboard, so the delete button
        // below the handle field can scroll above it (#79).
        automaticallyAdjustKeyboardInsets
        testID="delete-account-scroll"
      >
        <Text style={styles.warning}>
          This permanently deletes your account. It can't be undone.
        </Text>
        <Text style={styles.paragraph}>Deleting:</Text>
        <Text style={styles.bullet}>
          • releases your handle{myHandle ? ` ${myHandle}` : ''}, so anyone can
          register it
        </Text>
        <Text style={styles.bullet}>
          • removes your key, recovery phrase, contacts and messages from this
          device
        </Text>
        <Text style={styles.paragraph}>
          Your blockchain address stays funded on the blockchain. Only someone
          with your recovery phrase can use it, so if you might want it later,
          use Export Key in the menu first.
        </Text>

        <Text style={styles.label}>
          To confirm, type your handle{myHandle ? `, ${myHandle}` : ''}:
        </Text>
        <TextInput
          style={styles.input}
          value={entered}
          onChangeText={setEntered}
          editable={!deleting}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          placeholder="Your handle"
          testID="delete-account-handle-input"
        />
        {showMismatch ? (
          <Text style={styles.hint} testID="delete-account-mismatch">
            That isn't your handle. Type it exactly as shown above.
          </Text>
        ) : null}

        {error ? (
          <Text style={styles.error} testID="delete-account-error">
            {error}
          </Text>
        ) : null}

        <TouchableOpacity
          style={[
            styles.deleteButton,
            !matches || deleting ? styles.deleteButtonDisabled : null,
          ]}
          onPress={handleDelete}
          disabled={!matches || deleting}
          accessibilityRole="button"
          accessibilityState={{ disabled: !matches || deleting }}
          testID="delete-account-confirm"
        >
          {deleting ? (
            <View style={styles.deletingRow}>
              <ActivityIndicator color="#FFFFFF" />
              <Text style={styles.deleteButtonText}>
                Deleting your account…
              </Text>
            </View>
          ) : (
            <Text style={styles.deleteButtonText}>
              {error ? 'Try again' : 'Delete my account'}
            </Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

export default DeleteAccountScreen;
