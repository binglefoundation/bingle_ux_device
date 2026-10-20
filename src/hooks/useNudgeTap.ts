import { useCallback, useEffect, useState } from 'react';
import {
  DeviceEventEmitter,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native';
import { client } from '../api/client';
import type { Nudge } from '../context/NudgeContext';

interface BingleApnsModule {
  requestPermission(): void;
}

/**
 * How long the affordance may stay up with nothing clearing it (issue #100):
 * store-and-forward receive off, or an engine that never reports a check.
 */
export const CHECKING_FOR_MESSAGES_TIMEOUT_MS = 60000;

/**
 * Drives the "checking for messages…" affordance when the user taps a
 * content-free nudge notification (type:"nudge", issue #12). iOS has already
 * foregrounded the app by the time the `bingle:nudgeTap` event arrives; here we
 * drive the app's *existing* engine session to sync queued messages
 * (`client.foregrounding`, idempotent and the same hook the AppState → ACTIVE
 * path uses) and raise the affordance. No new engine, background mode, or
 * window machinery — reuse only.
 *
 * The affordance clears app-wide (issue #100) when any inbound message arrives
 * (`bingle:onMessage`, direct or read from the Mailbox), when the engine reports
 * a finished Mailbox check (`bingle:onMailboxChecked`), after
 * {@link CHECKING_FOR_MESSAGES_TIMEOUT_MS}, or when the banner is tapped
 * (`dismissCheckingForMessages`). No-ops off iOS and when the native BingleApns
 * module isn't linked, so the app runs unchanged before the native piece lands.
 */
export function useNudgeTap(active: boolean): Nudge {
  const [checkingForMessages, setCheckingForMessages] = useState(false);
  // Bumped on every tap, so a tap while already checking restarts the timeout.
  const [tapCount, setTapCount] = useState(0);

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
      setTapCount(count => count + 1);
      // Reuse the existing session: prompt the engine to refresh its relay
      // registration and read the Mailbox now, so queued messages arrive
      // (the same best-effort hook the foreground lifecycle edge uses, #50).
      client
        .foregrounding()
        .catch(error => console.info('nudge foregrounding failed:', error));
    });

    return () => {
      subscription.remove();
    };
  }, [active]);

  useEffect(() => {
    if (!checkingForMessages) {
      return;
    }
    const clear = () => setCheckingForMessages(false);
    const subscriptions = [
      DeviceEventEmitter.addListener('bingle:onMessage', clear),
      DeviceEventEmitter.addListener('bingle:onMailboxChecked', clear),
    ];
    const timer = setTimeout(clear, CHECKING_FOR_MESSAGES_TIMEOUT_MS);
    return () => {
      subscriptions.forEach(subscription => subscription.remove());
      clearTimeout(timer);
    };
  }, [checkingForMessages, tapCount]);

  const dismissCheckingForMessages = useCallback(
    () => setCheckingForMessages(false),
    [],
  );

  return { checkingForMessages, dismissCheckingForMessages };
}
