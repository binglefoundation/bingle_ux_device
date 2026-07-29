import { version as APP_VERSION_RAW } from '../package.json';

export const BLOCKCHAIN_RETRY_INTERVAL = 30000;

// The app's own package version (e.g. "0.2.5"), surfaced in the header next to
// the network and on the About screen.
export const APP_VERSION: string = APP_VERSION_RAW;

// GitHub repositories, linked from the About screen.
export const REPO_URL_APP = 'https://github.com/binglefoundation/bingle_ux_rn';
export const REPO_URL_CORE = 'https://github.com/binglefoundation/bingle_rust';

// One-line copyright / license statement shown on the About screen.
export const LICENSE_LINE =
  '© 2026 Bingle Foundation. Released under the MIT License.';

// Notify (push-nudge) gateway base URL — the notify_service stack's ApiBaseUrl.
// TODO: drive this per network/env instead of the hard-coded dev stack.
export const NOTIFY_GATEWAY_URL =
  'https://3dr4s7ww1h.execute-api.us-east-1.amazonaws.com/dev';

// The APNs environment the device token belongs to; must match the environment
// the deployed gateway targets. Debug/dev builds get sandbox tokens.
export const APNS_ENV: 'sandbox' | 'production' = __DEV__
  ? 'sandbox'
  : 'production';

// Header label combining the network and app version, e.g. "Mainnet 0.2.5".
// The network is shown as-is (the header style capitalizes it); when it is not
// yet known we fall back to just the version.
export function formatNetworkVersion(network: string | null): string {
  const trimmed = network?.trim();
  return trimmed ? `${trimmed} ${APP_VERSION}` : `v${APP_VERSION}`;
}
