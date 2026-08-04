import { useEffect, useRef } from 'react';
import { useNudge, type Nudge } from '../context/NudgeContext';

/**
 * Shared wiring for the nudge "checking for messages…" affordance (issue #12)
 * on a screen that shows messages. Returns the nudge state to render the banner,
 * and auto-dismisses it once a *new* inbound message arrives after the tap — the
 * whole point of the nudge.
 *
 * The caller passes a monotonic `inboundSignal` that only increases when new
 * inbound activity lands (the Chat screen uses its inbound message count; the
 * conversation list uses the newest inbound message timestamp). We snapshot it
 * when checking begins and dismiss when it grows past the snapshot. A tap on the
 * banner (its own `onDismiss`) clears it too.
 */
export function useNudgeAffordance(inboundSignal: number): Nudge {
  const nudge = useNudge();
  const { checkingForMessages, dismissCheckingForMessages } = nudge;
  const baselineRef = useRef<number | null>(null);

  useEffect(() => {
    if (!checkingForMessages) {
      // Reset so the next tap re-snapshots against a fresh baseline.
      baselineRef.current = null;
      return;
    }
    if (baselineRef.current === null) {
      baselineRef.current = inboundSignal;
      return;
    }
    if (inboundSignal > baselineRef.current) {
      dismissCheckingForMessages();
    }
  }, [checkingForMessages, inboundSignal, dismissCheckingForMessages]);

  return nudge;
}
