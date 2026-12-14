import { useEffect, useRef, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import type { ListeningEvent } from '../api/client';

/**
 * A counter that increments whenever the P2P transport comes up — i.e. a
 * `bingle:onListening` event changes `listening` from false to true.
 *
 * Transport-gated work (handle lookups, "you appear to be offline" hints) is
 * driven by `client.networkAvailable()`, which is only re-evaluated inside a
 * screen effect. If that effect's deps don't change when listening starts, a
 * stale "offline" state from before the transport was up sticks around. Include
 * the returned value in such an effect's dependency array so it re-runs once
 * the transport becomes available.
 *
 * The engine also sends the event with `listening` still true when only the
 * IPv6 reachability or the family in use changes (react-native-bingle-jsi
 * 0.4.2); those don't count, so they don't rerun the lookups (issue #17).
 */
export function useTransportNonce(): number {
  const [nonce, setNonce] = useState(0);
  const listeningRef = useRef(false);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      'bingle:onListening',
      (event: ListeningEvent) => {
        const listening = event?.listening === true;
        if (listening && !listeningRef.current) {
          setNonce(n => n + 1);
        }
        listeningRef.current = listening;
      },
    );
    return () => subscription.remove();
  }, []);

  return nonce;
}
