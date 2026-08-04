import { useEffect, useState } from 'react';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { client } from '../api/client';

// How long the transient "checking for messages…" affordance stays up after a
// nudge tap — long enough to read, short enough to feel momentary. The engine
// session keeps syncing regardless; the indicator is cosmetic (issue #12).
const NUDGE_INDICATOR_MS = 4000;

interface BingleApnsModule {
  requestPermission(): void;
}

/**
 * Surfaces a transient "checking for messages…" affordance when the user taps a
 * content-free nudge notification (type:"nudge", issue #12). iOS has already
 * foregrounded the app by the time the `bingle:nudgeTap` event arrives; here we
 * drive the app's *existing* engine session to sync queued messages
 * (`client.foregrounding`, idempotent and the same hook the AppState → ACTIVE
 * path uses) and show the indicator briefly. No new engine, background mode, or
 * window machinery — reuse only.
 *
 * Returns whether the indicator should currently be shown. No-ops off iOS and
 * when the native BingleApns module isn't linked, so the app runs unchanged
 * before the native piece lands.
 */
export function useNudgeTap(active: boolean): boolean {
  const [checking, setChecking] = useState(false);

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
    let clearTimer: ReturnType<typeof setTimeout> | undefined;
    const subscription = emitter.addListener('bingle:nudgeTap', () => {
      console.log('Nudge tapped; checking for messages');
      setChecking(true);
      // Reuse the existing session: prompt the engine to refresh its relay
      // registration so active retryers deliver queued messages end-to-end
      // (the same best-effort hook the foreground lifecycle edge uses, #50).
      client
        .foregrounding()
        .catch(error => console.info('nudge foregrounding failed:', error));
      // Restart the timer on each tap so repeated nudges keep the indicator up.
      if (clearTimer) {
        clearTimeout(clearTimer);
      }
      clearTimer = setTimeout(() => setChecking(false), NUDGE_INDICATOR_MS);
    });

    return () => {
      subscription.remove();
      if (clearTimer) {
        clearTimeout(clearTimer);
      }
    };
  }, [active]);

  return checking;
}
