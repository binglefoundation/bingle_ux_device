import { useEffect, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';

/**
 * A counter that increments whenever the P2P transport comes up — i.e. a
 * `bingle:onListening` event fires with `listening === true`.
 *
 * Transport-gated work (handle lookups, "you appear to be offline" hints) is
 * driven by `client.networkAvailable()`, which is only re-evaluated inside a
 * screen effect. If that effect's deps don't change when listening starts, a
 * stale "offline" state from before the transport was up sticks around. Include
 * the returned value in such an effect's dependency array so it re-runs once
 * the transport becomes available.
 */
export function useTransportNonce(): number {
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener(
      'bingle:onListening',
      (event: { listening: boolean; nat_type: string }) => {
        if (event?.listening) {
          setNonce(n => n + 1);
        }
      },
    );
    return () => subscription.remove();
  }, []);

  return nonce;
}
