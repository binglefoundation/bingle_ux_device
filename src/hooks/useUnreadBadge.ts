import { useEffect } from 'react';
import {
  AppState,
  DeviceEventEmitter,
  NativeModules,
  Platform,
} from 'react-native';
import { client, READ_STATE_CHANGED_EVENT } from '../api/client';

interface BingleApnsBadgeModule {
  setBadgeCount?(count: number): void;
}

/** The events after which the unread total may have changed. */
export const UNREAD_BADGE_EVENTS = [
  'bingle:onMessage',
  'bingle:onMailboxChecked',
  READ_STATE_CHANGED_EVENT,
];

/**
 * Keeps the app icon badge at the total unread count (issue bingle_ux_rn#180, badge part
 * 1). It recounts once the account is active, after a message arrives, a
 * Mailbox check finishes or a conversation is read, and when the app comes to
 * the foreground or goes to the background. The badge isn't touched while the
 * app is closed; part 2 adds that.
 *
 * No-ops off iOS and when the native module lacks `setBadgeCount` (a build
 * from before it).
 */
export function useUnreadBadge(active: boolean): void {
  useEffect(() => {
    if (!active || Platform.OS !== 'ios') {
      return;
    }
    const apns = NativeModules.BingleApns as BingleApnsBadgeModule | undefined;
    const setBadgeCount = apns?.setBadgeCount;
    if (typeof setBadgeCount !== 'function') {
      return;
    }

    let disposed = false;
    // Only the latest count is applied, so a slow recount can't overwrite a
    // newer one.
    let latest = 0;
    const refresh = () => {
      const request = ++latest;
      client
        .getUnreadTotal()
        .then(total => {
          if (!disposed && request === latest) {
            setBadgeCount.call(apns, total);
          }
        })
        .catch(error => console.info('unread badge refresh failed:', error));
    };

    refresh();
    const subscriptions = [
      ...UNREAD_BADGE_EVENTS.map(event =>
        DeviceEventEmitter.addListener(event, refresh),
      ),
      AppState.addEventListener('change', nextState => {
        if (nextState === 'active' || nextState === 'background') {
          refresh();
        }
      }),
    ];
    return () => {
      disposed = true;
      subscriptions.forEach(subscription => subscription.remove());
    };
  }, [active]);
}
