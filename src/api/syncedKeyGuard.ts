// Replacing a key the user syncs through iCloud Keychain removes that account
// from every device on their Apple Account (issue bingle_ux_rn#179, bingle_rust #452). The
// engine refuses it until the app says the user agreed: this asks, then retries.
import { Alert } from 'react-native';
import { APP_NAME } from '../branding';
import { client, SyncedKeyWouldBeReplacedError } from './client';

// The user kept the synced key: nothing changed.
export class ReplaceCancelledError extends Error {
  constructor() {
    super('The synced account key was kept');
    this.name = 'ReplaceCancelled';
  }
}

// Asks whether to replace the synced key for `storedAddress`.
export type ConfirmReplace = (storedAddress: string) => Promise<boolean>;

// The start and end of an address, enough to recognise it.
export const shortAddress = (address: string): string =>
  address.length <= 12
    ? address
    : `${address.slice(0, 6)}…${address.slice(-6)}`;

export const confirmReplaceWithAlert: ConfirmReplace = async storedAddress => {
  const keyStorage = await client.keyStorageStatus().catch(() => null);
  const account =
    storedAddress.length > 0
      ? `The ${APP_NAME} account ${shortAddress(storedAddress)}`
      : `Another ${APP_NAME} account`;
  const backupNote =
    keyStorage?.phrase_backed_up === true
      ? ''
      : `\n\nIf you haven't saved its recovery phrase, cancel, then reopen ${APP_NAME} and choose Continue with this account to back it up first.`;
  return new Promise(resolve => {
    Alert.alert(
      'Replace the account on all your devices?',
      `${account} is kept in iCloud Keychain. Replacing it removes it from every device signed in to your Apple Account, and they'll need its recovery phrase to use it again.${backupNote}`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Replace on all devices',
          style: 'destructive',
          onPress: () => resolve(true),
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
};

// Runs `op` without replacing a synced key; if the engine refuses, asks the
// user and runs it again replacing the key, or rejects with
// ReplaceCancelledError.
export async function withSyncedKeyConsent<T>(
  op: (replaceSyncedKey: boolean) => Promise<T>,
  confirm: ConfirmReplace = confirmReplaceWithAlert,
): Promise<T> {
  try {
    return await op(false);
  } catch (error) {
    if (!(error instanceof SyncedKeyWouldBeReplacedError)) {
      throw error;
    }
    if (!(await confirm(error.storedAddress))) {
      throw new ReplaceCancelledError();
    }
    return op(true);
  }
}
