import { useCallback, useEffect, useState } from 'react';
import {
  DeviceEventEmitter,
  NativeEventEmitter,
  NativeModules,
  Platform,
} from 'react-native';
import { client, type MailboxProgressEvent } from '../api/client';
import type { MailboxCheckProgress, Nudge } from '../context/NudgeContext';

interface BingleApnsModule {
  requestPermission(): void;
}

/**
 * How long the affordance may stay up with no word from the engine (issue
 * bingle_ux_rn#100): store-and-forward receive off, or an engine that never reports a
 * check. Each progress event restarts it, and an `unreachable` stage adds its
 * retry delay, so a slow retry doesn't outlast the banner (issue bingle_ux_rn#174).
 */
export const CHECKING_FOR_MESSAGES_TIMEOUT_MS = 60000;

const STARTING: MailboxCheckProgress = {
  stage: 'starting',
  read: 0,
  retryInSecs: null,
};

/** Fold an engine progress event into the check's state. */
const advance = (
  current: MailboxCheckProgress,
  event: MailboxProgressEvent,
): MailboxCheckProgress => ({
  stage: event.stage,
  read: Math.max(current.read, event.read ?? 0),
  retryInSecs:
    event.stage === 'unreachable' ? (event.retry_in_secs ?? null) : null,
});

/**
 * Drives the "checking for messages…" affordance when the user taps a
 * content-free nudge notification (type:"nudge", issue bingle_ux_rn#12). iOS has already
 * foregrounded the app by the time the `bingle:nudgeTap` event arrives; here we
 * drive the app's *existing* engine session to sync queued messages
 * (`client.foregrounding`, idempotent and the same hook the AppState → ACTIVE
 * path uses) and raise the affordance. No new engine, background mode, or
 * window machinery — reuse only.
 *
 * While it is up, `mailboxCheck` follows the engine's `bingle:onMailboxProgress`
 * stages and counts the messages received (issue bingle_ux_rn#174). The affordance clears
 * app-wide (issue bingle_ux_rn#100) when the engine reports a finished Mailbox check
 * (`bingle:onMailboxChecked`), after {@link CHECKING_FOR_MESSAGES_TIMEOUT_MS}
 * with no engine event, or when the banner is tapped
 * (`dismissCheckingForMessages`). Until the engine reports progress, any
 * inbound message (`bingle:onMessage`) also clears it, as an engine without
 * progress events reports nothing else; once it has, a message adds to the
 * count instead. No-ops off iOS and when the native BingleApns
 * module isn't linked, so the app runs unchanged before the native piece lands.
 */
export function useNudgeTap(active: boolean): Nudge {
  const [mailboxCheck, setMailboxCheck] = useState<MailboxCheckProgress | null>(
    null,
  );
  const checkingForMessages = mailboxCheck !== null;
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
      // A tap during a check keeps its stage and count.
      setMailboxCheck(current => current ?? STARTING);
      setTapCount(count => count + 1);
      // Reuse the existing session: prompt the engine to refresh its relay
      // registration and read the Mailbox now, so queued messages arrive
      // (the same best-effort hook the foreground lifecycle edge uses, bingle_ux_rn#50).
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
    const clear = () => setMailboxCheck(null);
    const subscriptions = [
      DeviceEventEmitter.addListener(
        'bingle:onMailboxProgress',
        (event: MailboxProgressEvent) =>
          setMailboxCheck(current => current && advance(current, event)),
      ),
      DeviceEventEmitter.addListener('bingle:onMessage', () =>
        setMailboxCheck(current =>
          current === null || current.stage === 'starting'
            ? null
            : { ...current, read: current.read + 1 },
        ),
      ),
      DeviceEventEmitter.addListener('bingle:onMailboxChecked', clear),
    ];
    return () => {
      subscriptions.forEach(subscription => subscription.remove());
    };
  }, [checkingForMessages]);

  // The backstop: restarted by each tap and each change of stage or count,
  // and stretched by an announced retry.
  const retryInSecs = mailboxCheck?.retryInSecs ?? 0;
  useEffect(() => {
    if (!checkingForMessages) {
      return;
    }
    const timer = setTimeout(
      () => setMailboxCheck(null),
      CHECKING_FOR_MESSAGES_TIMEOUT_MS + retryInSecs * 1000,
    );
    return () => clearTimeout(timer);
  }, [
    checkingForMessages,
    tapCount,
    mailboxCheck?.stage,
    mailboxCheck?.read,
    retryInSecs,
  ]);

  const dismissCheckingForMessages = useCallback(
    () => setMailboxCheck(null),
    [],
  );

  return { checkingForMessages, mailboxCheck, dismissCheckingForMessages };
}
