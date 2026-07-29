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
// This is the single source of truth for the gateway (issue #18): it is passed
// into the native core at init as BingleJsiConfig.notify_gateway_url so
// bingle_local's give-up nudge can POST /alert (#11/#17), and it is the same
// base URL the RN /register call uses (#10). Dev default until the settings
// dialog lands (follow-up); drive this per network/env there.
export const NOTIFY_GATEWAY_URL =
  'https://3dr4s7ww1h.execute-api.us-east-1.amazonaws.com/dev';

// Whether a message give-up should POST an /alert nudge to the gateway. Mirrors
// bingle_local's LocalApiConfig.notify_on_giveup (#11, default true) and is
// threaded into the core alongside the gateway URL at init (#17/#18).
export const NOTIFY_ON_GIVEUP = true;

// The app's configured notify gateway base URL. Single accessor so both the
// init path (BingleJsiConfig.notify_gateway_url) and /register read one value,
// and so the coming settings dialog has a single hook point to override it.
// Today it just returns the dev default above.
export function getNotifyGatewayUrl(): string {
  return NOTIFY_GATEWAY_URL;
}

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
