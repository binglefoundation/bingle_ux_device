import { useEffect, useRef } from 'react';
import { client } from '../api/client';
import { onProtectedDataChange } from '../api/protectedData';

/**
 * Follows the device lock for the sealed state file (issue bingle_ux_rn#142). As the device
 * locks, the engine saves and wipes the file's key from memory; its key item
 * can't be read again until the unlock, and the engine reads it again for the
 * next save. `onUnlock` runs once the device unlocks, so a state file that
 * couldn't open at a locked launch can load.
 */
export function useProtectedData(onUnlock: () => void) {
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;

  useEffect(
    () =>
      onProtectedDataChange({
        willLock: () => {
          client.forgetStateKey().catch(error => {
            console.warn('Could not forget the state file key:', error);
          });
        },
        didUnlock: () => onUnlockRef.current(),
      }),
    [],
  );
}
