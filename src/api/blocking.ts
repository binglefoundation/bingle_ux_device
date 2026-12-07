/**
 * Self-service blocking (issue bingle_ux_rn#34, App Store guideline 1.2).
 *
 * Blocking is per device and keyed by the user's Algorand address. The engine
 * keeps the block in the identity state and drops the user's live and Mailbox
 * messages; the client hides anything stored before the block. Enabled by the
 * build's `local_block_policy` (on/off only).
 */
import { Alert } from 'react-native';

import { loadApplicationBuildConfig } from './applicationBuildConfig';
import { client } from './client';

/** What a block does, shown wherever the user chooses to block someone. */
export const BLOCK_DESCRIPTION =
  "You won't receive their messages on this device. You can unblock them in Settings.";

export async function isLocalBlockEnabled(): Promise<boolean> {
  const config = await loadApplicationBuildConfig();
  return (
    config.localBlockPolicy === 'On' || config.localBlockPolicy === 'DefaultOn'
  );
}

/**
 * Ask the user to confirm blocking `handle`, then block it. Resolves true once
 * blocked, false if cancelled; rejects if the block fails.
 */
export function confirmAndBlock(
  handle: string,
  address: string | null,
): Promise<boolean> {
  return new Promise((resolve, reject) => {
    Alert.alert(
      `Block ${handle}?`,
      BLOCK_DESCRIPTION,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        {
          text: 'Block',
          style: 'destructive',
          onPress: () => {
            client
              .blockUser(handle, address)
              .then(() => resolve(true))
              .catch(reject);
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
