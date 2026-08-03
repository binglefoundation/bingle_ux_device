// Alerts (notify gateway) configuration, bundled into the build per deployment
// environment. Like the node config (nodely_node.json), a canonical `alerts.json`
// is materialised at build time by scripts/select_network.sh from the tracked
// alerts_staging.json / alerts_deployed.json sources (testnet -> staging,
// mainnet -> deployed) and shipped in the app bundle (iOS) / assets (Android).
//
// This is the single source for both notify paths: the gateway URL + give-up
// flag threaded into the native core at init (bingle_local's /alert, #11/#17)
// and the gateway URL + APNs environment used by the RN /register call (#10).
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';

// The APNs environment the device token belongs to; must match the environment
// the deployed gateway targets. Driven by the bundled config (currently always
// "sandbox"); to be aligned to the network (mainnet/testnet) later.
export type ApnsEnv = 'sandbox' | 'production';

export interface AlertsConfig {
  // Notify gateway base URL, or null to leave the nudge/registration dormant.
  notifyGatewayUrl: string | null;
  // APNs environment for /register (and the gateway's push target).
  env: ApnsEnv;
  // Whether a message give-up should POST an /alert nudge (bingle_local #11).
  notifyOnGiveup: boolean;
}

// Safe fallback when the bundled config is missing or unreadable: dormant (no
// gateway URL) with a sandbox env, so a config problem never crashes the app or
// sends production traffic.
const DORMANT: AlertsConfig = {
  notifyGatewayUrl: null,
  env: 'sandbox',
  notifyOnGiveup: true,
};

let cached: AlertsConfig | null = null;

// Read the canonical alerts.json from the platform's bundle. iOS bundles it at
// the app root; Android ships it as an asset that must be copied out before it
// can be read (mirrors how client.ts handles nodely_node.json).
async function readAlertsJson(): Promise<string> {
  if (Platform.OS === 'ios') {
    return RNFS.readFile(`${RNFS.MainBundlePath}/alerts.json`, 'utf8');
  }
  const dest = `${RNFS.DocumentDirectoryPath}/alerts.json`;
  await RNFS.copyFileAssets('alerts.json', dest);
  return RNFS.readFile(dest, 'utf8');
}

// Load, validate, and cache the bundled alerts config. Cached because it is read
// on both the init path and every /register; the bundle cannot change at runtime.
export async function loadAlertsConfig(): Promise<AlertsConfig> {
  if (cached) {
    return cached;
  }
  try {
    const raw = await readAlertsJson();
    const parsed = JSON.parse(raw) as {
      notify_gateway_url?: unknown;
      env?: unknown;
      notify_on_giveup?: unknown;
    };
    const url =
      typeof parsed.notify_gateway_url === 'string' &&
      parsed.notify_gateway_url.trim().length > 0
        ? parsed.notify_gateway_url.trim()
        : null;
    cached = {
      notifyGatewayUrl: url,
      env: parsed.env === 'production' ? 'production' : 'sandbox',
      notifyOnGiveup:
        typeof parsed.notify_on_giveup === 'boolean'
          ? parsed.notify_on_giveup
          : true,
    };
  } catch (e) {
    console.warn('Failed to read alerts config; notify stays dormant:', e);
    cached = DORMANT;
  }
  return cached;
}
