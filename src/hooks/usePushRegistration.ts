import { useEffect } from 'react';
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { pushRegistrationEnabled, syncPushRegistration } from '../api/notify';

interface BingleApnsModule {
  requestPermission(): void;
}

/**
 * Registers this device's APNs token with the notify gateway once the account
 * is ACTIVE (issue bingle_ux_rn#10). Asks the native `BingleApns` module for notification
 * permission, then registers the device token it emits (and re-registers on
 * rotation). Registration is best-effort — a failure only logs.
 *
 * A build that doesn't register for push, or has no gateway, never asks for
 * permission (bingle_ux_rn#225). No-ops off iOS and when the native module isn't linked
 * yet, so the app runs unchanged before the native piece is added to the build.
 */
export function usePushRegistration(active: boolean): void {
  useEffect(() => {
    if (!active || Platform.OS !== 'ios') {
      console.log('Push registration disabled');
      return;
    }
    const apns = NativeModules.BingleApns as BingleApnsModule | undefined;
    if (!apns) {
      console.error('Push registration disabled: native module not linked');
      return;
    }

    let cancelled = false;
    let subscription: { remove: () => void } | null = null;
    const start = async () => {
      if (!(await pushRegistrationEnabled()) || cancelled) {
        return;
      }
      const emitter = new NativeEventEmitter<{
        'bingle:apnsToken': [{ token: string }];
      }>(
        NativeModules.BingleApns as ConstructorParameters<
          typeof NativeEventEmitter
        >[0],
      );
      subscription = emitter.addListener(
        'bingle:apnsToken',
        (event: { token: string }) => {
          console.log('Received APNs token, will register');
          syncPushRegistration(event.token)
            .then(() => {
              console.log('Push registration successful');
            })
            .catch(error => console.error('push registration failed:', error));
        },
      );

      console.log('Requesting push notification permission');
      apns.requestPermission();
    };
    start().catch(error =>
      console.error('push registration failed to start:', error),
    );

    return () => {
      cancelled = true;
      console.log('Removing push notification permission listener');
      subscription?.remove();
    };
  }, [active]);
}
