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

// The notify (push-nudge) gateway URL, APNs env, and give-up flag now live in
// the per-environment application build config bundled into the build
// (application_build_config_*.json -> application_build_config.json); see
// src/api/applicationBuildConfig.ts. They are no longer constants here.

// Label combining the network and app version, e.g. "Mainnet 0.2.5", with the
// build number when known, e.g. "Mainnet 0.2.5 (build 310)" (#125). The network
// is shown as-is (the header style capitalizes it); when it is not yet known we
// fall back to just the version.
export function formatNetworkVersion(
  network: string | null,
  buildNumber: number | null = null,
): string {
  const trimmed = network?.trim();
  const version = trimmed ? `${trimmed} ${APP_VERSION}` : `v${APP_VERSION}`;
  return buildNumber === null ? version : `${version} (build ${buildNumber})`;
}
