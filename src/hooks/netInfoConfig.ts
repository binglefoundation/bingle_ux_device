import type NetInfoModule from '@react-native-community/netinfo';

/**
 * NetInfo's settings for this app (#69).
 *
 * NetInfo's iOS module doesn't report internet reachability, so by default its
 * JavaScript fetches `https://clients3.google.com/generate_204` every 60 s
 * while connected (every 5 s while that fails) to find out. Google would then
 * see every user's IP address once a minute. The app doesn't need it:
 * `useNetworkChange` reads only the connection type, `isConnected` and the
 * Wi-Fi address, which iOS reports natively, and nothing reads
 * `isInternetReachable`, which becomes `null` (unknown) on iOS. The engine
 * finds its NAT types and addresses itself, with STUN and the triangle tests.
 */
export const NETINFO_CONFIGURATION = {
  reachabilityShouldRun: (): boolean => false,
};

/**
 * Applies `NETINFO_CONFIGURATION`. Configuring tears down NetInfo's existing
 * listeners, so call it before subscribing. A failure is logged, and NetInfo
 * keeps its defaults.
 */
export function configureNetInfo(netInfo: typeof NetInfoModule): void {
  try {
    netInfo.configure(NETINFO_CONFIGURATION);
  } catch (error) {
    console.warn('NetInfo not configured; it keeps its defaults:', error);
  }
}
