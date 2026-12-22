import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Image,
  ScrollView,
  Platform,
  Linking,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Clipboard from '@react-native-clipboard/clipboard';
import { Copy, Check } from 'lucide-react-native';
import {
  client,
  KeypairStatus,
  HandleTakenError,
  InvalidPassphraseError,
} from '../api/client';
import { BLOCKCHAIN_RETRY_INTERVAL } from '../constants';
import {
  ReplaceCancelledError,
  withSyncedKeyConsent,
} from '../api/syncedKeyGuard';
import { BingleIcon } from '../components/Icons';
import { RECOVERY_PHRASE_INPUT_PROPS } from '../components/recoveryPhraseInput';
import { useErrorBoundary } from 'react-error-boundary';
import styles from './ActivationScreen.scss';
import { APP_NAME } from '../branding';
import type { FundingMode } from '../api/applicationBuildConfig';
import { ACCENT_COLOR } from '../theme';

// Monospaced font for the wallet address. Resolved once at module load; kept out
// of the .scss module because the transformer has no platform awareness.
const monospaceFontFamily = Platform.select({
  ios: 'Menlo',
  default: 'monospace',
});

// In a prepaid build (issue bingle_ux_rn#106) nothing here mentions Algo or funding: an
// existing account is restored from its recovery phrase, and new accounts come
// from the app-store onboarding flow (bingle_ux_rn#89), which replaces this screen for them.
// Shown when restoring fails for a reason other than the phrase, worded as onboarding's restore.
export const RESTORE_FAILED_MESSAGE =
  'Your account could not be restored. Check your connection and try again.';

const ActivationScreen = ({
  onActivated,
  onBlockchainError,
  fundingMode,
}: {
  onActivated: () => void;
  onBlockchainError: () => void;
  fundingMode: FundingMode;
}) => {
  const prepaid = fundingMode === 'prepaid';
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<KeypairStatus>('None');
  const [requiredAlgo, setRequiredAlgo] = useState<number | undefined>();
  const [address, setAddress] = useState<string | undefined>();
  const [handle, setHandle] = useState('');
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importPassphrase, setImportPassphrase] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const { showBoundary } = useErrorBoundary();

  const refreshStatus = useCallback(async () => {
    try {
      const data = await client.getKeypairStatus();
      if (data.status === 'NO_BLOCKCHAIN') {
        onBlockchainError();
        return;
      }
      setStatus(data.status);
      setRequiredAlgo(data.requiredAlgo);
      setAddress(data.address);
      if (data.status === 'ACTIVE') {
        onActivated();
      }
    } catch (error) {
      if (error instanceof Error && error.message === 'NoBlockchain') {
        onBlockchainError();
      } else {
        showBoundary(error);
      }
    }
  }, [onActivated, onBlockchainError, showBoundary]);

  useEffect(() => {
    refreshStatus();
    const interval = setInterval(refreshStatus, BLOCKCHAIN_RETRY_INTERVAL);
    return () => clearInterval(interval);
  }, [refreshStatus]);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      await withSyncedKeyConsent(replace => client.generateKeypair(replace));
      const data = await client.getKeypairStatus();
      setStatus(data.status);
      setRequiredAlgo(data.requiredAlgo);
      setAddress(data.address);
    } catch (error: any) {
      if (error instanceof ReplaceCancelledError) {
        // The user kept their synced account key (bingle_ux_rn#179): nothing changed.
      } else if (error?.message === 'NoBlockchain') {
        onBlockchainError();
      } else {
        showBoundary(error);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!importPassphrase.trim()) return;
    setImportError(null);
    setLoading(true);
    try {
      await withSyncedKeyConsent(replace =>
        client.importKeypair(importPassphrase, replace),
      );
      setImportPassphrase('');
      setImporting(false);
      // The imported account may already be funded/registered; let refreshStatus
      // drive the UI (funding screen, register screen, or straight to Chats).
      await refreshStatus();
    } catch (error: any) {
      if (error instanceof ReplaceCancelledError) {
        // The user kept their synced account key (bingle_ux_rn#179): nothing changed.
      } else if (error?.message === 'NoBlockchain') {
        onBlockchainError();
      } else if (error instanceof InvalidPassphraseError) {
        setImportError(error.message);
      } else {
        // The phrase was fine but restoring failed, for example storing the
        // key: say so, and keep the phrase in the field to try again (issue #86).
        console.warn('Could not restore the account:', error?.message);
        setImportError(RESTORE_FAILED_MESSAGE);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleCopyAddress = () => {
    if (address) {
      Clipboard.setString(address);
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    }
  };

  const handleOpenWallet = () => {
    if (fundUrl) {
      Linking.openURL(fundUrl).catch(err =>
        console.error('Failed to open URL:', err),
      );
    }
  };

  const handleCopyUrl = () => {
    if (fundUrl) {
      Clipboard.setString(fundUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    }
  };

  // Round the required top-up UP to the displayed precision (2 dp). `toFixed`
  // rounds to nearest, which can show e.g. 0.72 for a real 0.7249 shortfall;
  // paying the shown 0.72 then leaves a sub-cent shortfall that displays as
  // "0.00", asking the user to "top up 0.00 Algo" forever. Ceiling to cents
  // guarantees the shown amount clears the requirement. The 1e-9 nudge absorbs
  // float error so exact values (0.72) don't tip up to the next cent.
  const fundAmount = requiredAlgo ?? 1.5;
  const fundAmountRounded = Math.ceil(fundAmount * 100 - 1e-9) / 100;
  const fundAmountDisplay = fundAmountRounded.toFixed(2);
  const fundUrl = address
    ? `algorand://${address}?amount=${fundAmountRounded}`
    : '';
  const qrCodeUrl = address
    ? `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(fundUrl)}`
    : '';

  const handleRegister = async () => {
    if (!handle.trim()) return;
    setRegisterError(null);
    setLoading(true);
    try {
      await client.registerKeypair(handle);
      onActivated();
    } catch (error: any) {
      if (error?.message === 'NoBlockchain') {
        onBlockchainError();
      } else {
        if (
          error instanceof HandleTakenError ||
          (error instanceof Error &&
            error.message.includes('Handle already in use'))
        ) {
          setRegisterError(
            'Handle already in use. Please choose a different handle.',
          );
        } else {
          showBoundary(error);
        }
        // The attempt failed without spending: re-query so the displayed
        // funding/balance state reflects reality instead of the pre-attempt values.
        await refreshStatus();
      }
    } finally {
      setLoading(false);
    }
  };

  if (importing) {
    return (
      <View
        style={[
          styles.container,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <KeyboardAvoidingView style={styles.importPage} behavior="padding">
          <ScrollView
            contentContainerStyle={styles.importContent}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.title}>Import account</Text>
            <Text style={styles.description}>
              Enter the 25-word recovery phrase of an existing Bingle account.
            </Text>
            <TextInput
              style={styles.importInput}
              placeholder="word1 word2 … word25"
              placeholderTextColor="#8E8E93"
              value={importPassphrase}
              onChangeText={value => {
                setImportPassphrase(value);
                if (importError) {
                  setImportError(null);
                }
              }}
              {...RECOVERY_PHRASE_INPUT_PROPS}
              multiline
              textAlignVertical="top"
              editable={!loading}
              testID="import-passphrase-input"
            />
            {importError && <Text style={styles.errorText}>{importError}</Text>}
            <TouchableOpacity
              style={styles.button}
              onPress={handleImport}
              disabled={loading}
              testID="import-passphrase-submit"
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>Import</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setImporting(false);
                setImportError(null);
              }}
              style={[styles.linkButton, styles.importCancel]}
              disabled={loading}
              testID="import-passphrase-cancel"
            >
              <Text style={styles.linkText}>Cancel</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        { paddingTop: insets.top, paddingBottom: insets.bottom },
      ]}
    >
      <KeyboardAvoidingView style={styles.page} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <BingleIcon size={60} />
          <Text style={styles.title}>Activate {APP_NAME}</Text>

          {status === 'None' && prepaid && (
            <View style={styles.section} testID="activation-prepaid-none">
              <Text style={styles.description}>
                Restore your {APP_NAME} account with its recovery phrase.
              </Text>
              <TouchableOpacity
                style={styles.button}
                onPress={() => {
                  setImportError(null);
                  setImporting(true);
                }}
                testID="import-passphrase-toggle"
              >
                <Text style={styles.buttonText}>Restore account</Text>
              </TouchableOpacity>
              <Text style={styles.description}>
                Creating a new account isn't available in this build yet.
              </Text>
            </View>
          )}

          {status === 'UNFUNDED' && prepaid && (
            <View style={styles.section} testID="activation-prepaid-inactive">
              <Text style={styles.description}>
                This account hasn't been set up yet, and setting up new accounts
                isn't available in this build yet.
              </Text>
            </View>
          )}

          {status === 'None' && !prepaid && (
            <View style={styles.section}>
              <Text style={styles.description}>
                You need to generate a new Algorand keypair to use {APP_NAME}.
              </Text>
              <TouchableOpacity
                style={styles.button}
                onPress={handleGenerate}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.buttonText}>Generate Keypair</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setImportError(null);
                  setImporting(true);
                }}
                style={[styles.linkButton, styles.importToggle]}
                testID="import-passphrase-toggle"
              >
                <Text style={styles.linkText}>Import existing passphrase</Text>
              </TouchableOpacity>
            </View>
          )}

          {status === 'UNFUNDED' && !prepaid && address && (
            <View style={styles.section}>
              <Text style={styles.subtitle}>Activation Required</Text>
              <Text style={styles.description}>
                To activate {APP_NAME}, top up this Algorand address with{' '}
                {fundAmountDisplay} Algo to reach the required balance
              </Text>

              <View
                style={[
                  styles.qrContainer,
                  {
                    shadowOffset: { width: 0, height: 4 },
                  },
                ]}
              >
                <Image source={{ uri: qrCodeUrl }} style={styles.qrCode} />
              </View>

              <View style={styles.addressBox}>
                <View style={styles.addressTextContainer}>
                  <Text
                    style={[
                      styles.addressText,
                      { fontFamily: monospaceFontFamily },
                    ]}
                  >
                    {address}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleCopyAddress}
                  style={styles.copyButton}
                >
                  {copiedAddress ? (
                    <Check size={20} color={ACCENT_COLOR} />
                  ) : (
                    <Copy size={20} color={ACCENT_COLOR} />
                  )}
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                onPress={handleOpenWallet}
                style={styles.linkButton}
              >
                <Text style={styles.linkText}>Open in Algorand Wallet</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleCopyUrl}
                style={styles.linkButton}
              >
                <View style={styles.linkWithIcon}>
                  {copiedUrl ? (
                    <Check size={18} color={ACCENT_COLOR} />
                  ) : (
                    <Copy size={18} color={ACCENT_COLOR} />
                  )}
                  <Text style={styles.linkText}>
                    {copiedUrl ? 'Copied Link' : 'Copy Link'}
                  </Text>
                </View>
              </TouchableOpacity>

              <Text style={styles.status}>Status: Waiting for funding...</Text>
              <ActivityIndicator style={styles.spinner} />
            </View>
          )}

          {status === 'FUNDED' && (
            <View style={styles.section}>
              <Text style={styles.description}>
                {prepaid
                  ? 'Choose your handle to start messaging.'
                  : 'Account funded! Now register your handle to start messaging.'}
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Enter your handle (e.g. alice)"
                value={handle}
                onChangeText={value => {
                  setHandle(value);
                  if (registerError) {
                    setRegisterError(null);
                  }
                }}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                autoComplete="off"
                textContentType="none"
                testID="activation-handle-input"
              />
              {registerError && (
                <Text style={styles.errorText}>{registerError}</Text>
              )}
              <TouchableOpacity
                style={styles.button}
                onPress={handleRegister}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.buttonText}>Register Handle</Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
};

export default ActivationScreen;
