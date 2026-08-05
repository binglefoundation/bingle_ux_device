import { useCallback, useEffect, useState } from 'react';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { client } from '../api/client';
import type { Nudge } from '../context/NudgeContext';

interface BingleApnsModule {
  requestPermission(): void;
}

/**
 * Drives the "checking for messages…" affordance when the user taps a
 * content-free nudge notification (type:"nudge", issue #12). iOS has already
 * foregrounded the app by the time the `bingle:nudgeTap` event arrives; here we
 * drive the app's *existing* engine session to sync queued messages
 * (`client.foregrounding`, idempotent and the same hook the AppState → ACTIVE
 * path uses) and raise the affordance. No new engine, background mode, or
 * window machinery — reuse only.
 *
 * The affordance stays up until a new message arrives or the user dismisses it
 * (the banner is tapped) — the clear side lives in the screen showing it, so we
 * expose `dismissCheckingForMessages`. No-ops off iOS and when the native
 * BingleApns module isn't linked, so the app runs unchanged before the native
 * piece lands.
 */
export function useNudgeTap(active: boolean): Nudge {
  const [checkingForMessages, setCheckingForMessages] = useState(false);

  useEffect(() => {
    if (!active || Platform.OS !== 'ios') {
      return;
    }
    const apns = NativeModules.BingleApns as BingleApnsModule | undefined;
    if (!apns) {
      return;
    }

    const emitter = new NativeEventEmitter(
      NativeModules.BingleApns as ConstructorParameters<
        typeof NativeEventEmitter
      >[0],
    );
    const subscription = emitter.addListener('bingle:nudgeTap', () => {
      console.log('Nudge tapped; checking for messages');
      setCheckingForMessages(true);
      // Reuse the existing session: prompt the engine to refresh its relay
      // registration so active retryers deliver queued messages end-to-end
      // (the same best-effort hook the foreground lifecycle edge uses, #50).
      client
        .foregrounding()
        .catch(error => console.info('nudge foregrounding failed:', error));
    });

    return () => {
      subscription.remove();
    };
  }, [active]);

  const dismissCheckingForMessages = useCallback(
    () => setCheckingForMessages(false),
    [],
  );

  return { checkingForMessages, dismissCheckingForMessages };
}
