import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import type NetInfoModule from '@react-native-community/netinfo';
import type { NetInfoState } from '@react-native-community/netinfo';
import { client } from '../api/client';
import { configureNetInfo } from './netInfoConfig';

/** How long in the background before a return counts as a possible move. */
export const BACKGROUND_NETWORK_RECHECK_MS = 30_000;

/**
 * How long after a return to the foreground the network is read a second
 * time. iOS can still be getting an address when the app comes back (DHCP took
 * about a second on the 21 Dec 2026 device run), and NetInfo sends no event
 * when it arrives.
 */
export const RETURN_RECHECK_DELAY_MS = 5_000;

/**
 * The Wi-Fi or Ethernet address and subnet NetInfo reports, as one value to
 * compare, or null for a connection type that has neither. IPv4 coming or
 * going on the same Wi-Fi shows up as the address appearing, disappearing or
 * changing. The SSID and BSSID would identify the network too, but need
 * location access on iOS.
 */
export function addressOf(state: NetInfoState): string | null {
  if (state.type !== 'wifi' && state.type !== 'ethernet') {
    return null;
  }
  const details = state.details as {
    ipAddress?: string | null;
    subnet?: string | null;
  } | null;
  return `${details?.ipAddress ?? '-'} ${details?.subnet ?? '-'}`;
}

// NetInfo, configured (no reachability request: #69), or null in a build whose
// pods were installed before it was added: importing it there throws, and at
// the top of a module App imports, that would stop the app launching.
function loadNetInfo(): typeof NetInfoModule | null {
  try {
    const netInfo: typeof NetInfoModule =
      require('@react-native-community/netinfo').default;
    configureNetInfo(netInfo);
    return netInfo;
  } catch (error) {
    console.error('Network changes not watched: NetInfo is not linked:', error);
    return null;
  }
}

/**
 * Tells the engine when the device's network changes (bingle_ux_rn#211, bingle_rust #526):
 * a Wi-Fi to cellular switch, or a move onto an IPv6-only NAT64 network such
 * as App Review's. Without it, sends can fail until the engine's 60 s hold
 * runs out.
 *
 * It calls `client.networkChange()` when the connection type changes to a
 * connected one, or the connection comes back. It also calls it when the type
 * stays Wi-Fi (or Ethernet) and connected but the address or subnet changes
 * (#26): a Wi-Fi to Wi-Fi switch with no disconnect between, or IPv4 coming or
 * going on the same Wi-Fi. Losing the connection isn't a
 * change the engine can act on, so it waits for the next connection. NetInfo's
 * first event is the state at subscription, not a change, so it is skipped.
 * It also calls it when the app returns to the foreground after more than 30 s
 * in the background, as iOS may have moved networks while the app was
 * suspended. A failure is only logged (in the client). A build without NetInfo
 * linked keeps the foreground check.
 *
 * A change made while the app is in the background, such as IPv4 set to
 * manual in Settings, isn't reported by NetInfo when the app comes back (#26
 * part 2). So every return to the foreground calls `NetInfo.refresh()`, which
 * reads the interfaces again and passes the result to the listener, which
 * compares it as above. `NetInfo.fetch()` wouldn't do: it returns the last
 * state NetInfo saw, without asking iOS. After more than 30 s away, the engine
 * has just been told, so a change the refresh finds isn't reported again.
 *
 * The network is read once more `RETURN_RECHECK_DELAY_MS` after the return,
 * since an address that arrives a moment after it (IPv4 set back to automatic,
 * with DHCP still running) brings no NetInfo event either. That second read is
 * reported even after a long absence: the engine was told before the address
 * arrived. Going back to the background, or unmounting, cancels it.
 */
export function useNetworkChange(active: boolean): void {
  useEffect(() => {
    if (!active) {
      return;
    }
    const notify = (reason: string) => {
      console.log(`Network may have changed (${reason}); telling the engine`);
      client.networkChange();
    };

    let last:
      | (Pick<NetInfoState, 'type' | 'isConnected'> & {
          address: string | null;
        })
      | null = null;
    // Set while a refresh runs after a return that has already told the engine.
    let toldOnReturn = false;
    const netInfo = loadNetInfo();
    const unsubscribe = netInfo?.addEventListener(state => {
      const previous = last;
      last = {
        type: state.type,
        isConnected: state.isConnected,
        address: addressOf(state),
      };
      if (previous === null || state.isConnected === false || toldOnReturn) {
        return;
      }
      if (state.type !== previous.type) {
        notify(`connection type ${previous.type} to ${state.type}`);
      } else if (previous.isConnected === false) {
        notify('reconnected');
      } else if (last.address !== previous.address) {
        // The addresses themselves stay out of the log.
        notify(`${state.type} address changed`);
      }
    });

    const recheck = async (alreadyTold: boolean): Promise<void> => {
      if (!netInfo) {
        return;
      }
      toldOnReturn = alreadyTold;
      try {
        await netInfo.refresh();
      } catch (error) {
        console.warn('Network not rechecked on return to the app:', error);
      } finally {
        toldOnReturn = false;
      }
    };

    // The second read after a return, and a count of returns and departures,
    // so a read that settles after the app has left again schedules nothing.
    let secondRead: ReturnType<typeof setTimeout> | null = null;
    let visit = 0;
    const cancelSecondRead = () => {
      visit += 1;
      if (secondRead !== null) {
        clearTimeout(secondRead);
        secondRead = null;
      }
    };
    const readOnReturn = async (alreadyTold: boolean) => {
      cancelSecondRead();
      const thisVisit = visit;
      await recheck(alreadyTold);
      if (!netInfo || thisVisit !== visit) {
        return;
      }
      secondRead = setTimeout(() => {
        secondRead = null;
        recheck(false);
      }, RETURN_RECHECK_DELAY_MS);
    };

    let backgroundedAt: number | null =
      AppState.currentState === 'background' ? Date.now() : null;
    const subscription = AppState.addEventListener(
      'change',
      (next: AppStateStatus) => {
        if (next === 'background') {
          backgroundedAt ??= Date.now();
          cancelSecondRead();
        } else if (next === 'active') {
          const since = backgroundedAt;
          backgroundedAt = null;
          const longAway =
            since !== null &&
            Date.now() - since > BACKGROUND_NETWORK_RECHECK_MS;
          if (longAway) {
            notify('back from the background');
          }
          readOnReturn(longAway);
        }
      },
    );

    return () => {
      cancelSecondRead();
      unsubscribe?.();
      subscription.remove();
    };
  }, [active]);
}
