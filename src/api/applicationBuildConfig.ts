// Application build configuration, bundled into the build per deployment
// environment. Like the node config (nodely_node.json), a canonical
// `application_build_config.json` is materialised at build time by
// scripts/select_network.sh from the selected flavour directory's flavour.json
// and environment_<testnet|mainnet>.json, and shipped in the app bundle (iOS) / assets (Android).
//
// It carries build-time policy for the notify, store-and-forward and content
// filter settings, plus deployment endpoints. For notify it is the single
// source for both paths: the gateway URL + give-up flag threaded into the
// native core at init (bingle_local's /alert, bingle_ux_rn#11/#17) and the gateway URL +
// APNs environment used by the RN /register call (bingle_ux_rn#10).
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';

// The APNs environment the device token belongs to; must match the environment
// the deployed gateway targets. Driven by the bundled config (currently always
// "sandbox"); to be aligned to the network (mainnet/testnet) later.
export type ApnsEnv = 'sandbox' | 'production';

/**
 * Build-time policy for a user-facing messaging toggle (issue bingle_ux_rn#52). Applied over
 * the user's persisted preference by src/api/messagingSettings.ts:
 *   On         — forced on,  control locked
 *   Off        — forced off, control locked
 *   DefaultOn  — on  initially, user may change
 *   DefaultOff — off initially, user may change
 */
export type MessagingPolicy = 'On' | 'Off' | 'DefaultOn' | 'DefaultOff';

const VALID_POLICIES: ReadonlySet<string> = new Set([
  'On',
  'Off',
  'DefaultOn',
  'DefaultOff',
]);

/**
 * Build-time visibility of a messaging control on the Settings screen (issue
 * bingle_ux_rn#58). `hide` removes the control entirely: the policy value applies and any
 * saved user preference is ignored.
 */
export type ControlVisibility = 'show' | 'hide';

/**
 * How a new account is funded (issue bingle_ux_rn#106): `prepaid` through app-store
 * registration (no Algo funding shown), or `selfFunded`
 * by the user topping up their own address (the generic flavour).
 */
export type FundingMode = 'prepaid' | 'selfFunded';

/**
 * Which IP families the native node uses (issue bingle_ux_rn#208, bingle_rust #494):
 * `auto` is dual-stack, `v4` and `v6` restrict it to one family. Passed to the
 * engine as `BingleJsiConfig.ip_family`.
 */
export type IpFamily = 'auto' | 'v4' | 'v6';

const VALID_IP_FAMILIES: ReadonlySet<string> = new Set(['auto', 'v4', 'v6']);

export const isIpFamily = (value: unknown): value is IpFamily =>
  typeof value === 'string' && VALID_IP_FAMILIES.has(value);

export interface ApplicationBuildConfig {
  // Build-time funding mode (bingle_ux_rn#106), from the flavour overlay.
  fundingMode: FundingMode;
  // Notify gateway base URL, or null to leave the nudge/registration dormant.
  notifyGatewayUrl: string | null;
  // Whether this device registers for push (bingle_ux_rn#225). Separate from sending alerts,
  // which needs only the gateway URL: receiving also needs the app's bundle ID and
  // Apple team to be ones the gateway pushes for.
  pushRegistration: boolean;
  // APNs environment for /register (and the gateway's push target), from the
  // build's signing: sandbox when development-signed, production for the App
  // Store (scripts/select_network.sh).
  env: ApnsEnv;
  // Build-time policy for the notify (give-up nudge) toggle (issue bingle_ux_rn#52).
  notifyPolicy: MessagingPolicy;
  // Build-time policy for the store-and-forward control (issue bingle_ux_rn#52).
  storeAndForwardPolicy: MessagingPolicy;
  // Whether the store-and-forward control is rendered at all (issue bingle_ux_rn#58).
  storeAndForwardControl: ControlVisibility;
  // There is no Sidewinder endpoint here: the native core finds the Mailbox
  // node on-chain from the network's Bingle app id and reaches it over mutual
  // TLS (bingle_rust #246). An old bundle's Sidewinder URL and token keys are
  // ignored.
  // Foreground Mailbox poll cadence in seconds; null uses the jsi default.
  storeAndForwardPollIntervalSecs: number | null;
  // Build-time policy for the outbound content filter (issue bingle_ux_rn#32, App Store
  // guideline 1.2). Off for builds that don't need it (e.g. EU-notarized).
  contentFilterPolicy: MessagingPolicy;
  // Build-time policy for content reporting (issue bingle_ux_rn#33, guideline 1.2). Read
  // as on/off only: On/DefaultOn enable it, Off/DefaultOff disable it; there is
  // no user toggle.
  reportingPolicy: MessagingPolicy;
  // The handle reports are sent to; null hides reporting.
  reportHandle: string | null;
  // Build-time policy for requiring acceptance of the Terms of Use (issue bingle_ux_rn#35).
  // On/off only, like reportingPolicy.
  eulaPolicy: MessagingPolicy;
  // Build-time policy for self-service blocking (issue bingle_ux_rn#34). On/off only, like
  // reportingPolicy.
  localBlockPolicy: MessagingPolicy;
  // Build-time policy for the moderator blocklist (bingle_rust #95): when on,
  // the engine drops messages from a sender a moderator has blocked on chain
  // (the DApp's blocked_user bit). DefaultOn/DefaultOff let the user change it
  // in Settings (issue bingle_ux_rn#213), like contentFilterPolicy.
  globalBlockPolicy: MessagingPolicy;
  // The public Community Guidelines page, linked from About; null hides the
  // link. (The Terms of Use are bundled and shown in-app.)
  communityGuidelinesUrl: string | null;
  // The flavour's iOS bundle ID (bingle_ux_rn#111), sent as the APNs topic in /register so
  // the gateway pushes to this app; null when the bundle has none.
  iosBundleId: string | null;
  // The registration service base URL for app-store
  // onboarding (bingle_ux_rn#89), including the stage; null leaves onboarding unavailable.
  registrarUrl: string | null;
  // The build number (bingle_ux_rn#116; CFBundleVersion / Android versionCode) that
  // scripts/select_network.sh writes; null when the bundle has none.
  buildNumber: number | null;
  // The build's IP family (bingle_ux_rn#208). With the control hidden it is the value the
  // engine uses; with it shown, the default for the user's choice. A build
  // with `v4` switches IPv6 off for everyone on it.
  ipFamily: IpFamily;
  // Whether Settings shows the IP family control (bingle_ux_rn#208). Hidden in an App
  // Store build, which has no hidden features (guideline 2.5.19).
  ipFamilyControl: ControlVisibility;
  // Whether the engine runs its IPv6 triangle test (bingle_ux_rn#245, bingle_rust #587),
  // which publishes a reachable IPv6 address as `endpoint6`. null leaves the
  // engine's default, which is on since react-native-bingle-jsi 0.4.1; true or
  // false overrides it for builds on that network. There is no user setting.
  ipv6TriangleTest: boolean | null;
  // Whether the engine ranks IPv4 and IPv6 and registers with its relay over the
  // family with the best connectivity (#31, bingle_rust #601). null leaves the
  // engine's default, which is off in react-native-bingle-jsi 0.4.2 until it has
  // been verified on TestNet; true or false overrides it for builds on that
  // network. There is no user setting.
  bestIpFamily: boolean | null;
  // Whether the app reads the user's age range from the App Store (Declared
  // Age Range, iOS 26 and later) where a region's law requires it, and stops
  // users under 13 (#54). The flavour's `age_restrictions`; only true turns it
  // on. Its entitlement follows the same key (scripts/select_network.sh).
  ageRestrictions: boolean;
}

// Safe fallback when the bundled config is missing or unreadable: notify on but
// dormant (no gateway URL), store-and-forward off, so a config problem never
// crashes the app or sends production traffic. The content filter fails closed
// (On) so a config problem can't ship an App Store build without it, and so does
// the funding mode (prepaid), so it can't show Algo funding in one either.
const DORMANT: ApplicationBuildConfig = {
  fundingMode: 'prepaid',
  notifyGatewayUrl: null,
  pushRegistration: false,
  env: 'sandbox',
  notifyPolicy: 'DefaultOn',
  storeAndForwardPolicy: 'DefaultOff',
  storeAndForwardControl: 'show',
  storeAndForwardPollIntervalSecs: null,
  contentFilterPolicy: 'On',
  reportingPolicy: 'On',
  reportHandle: null,
  eulaPolicy: 'On',
  localBlockPolicy: 'On',
  globalBlockPolicy: 'On',
  communityGuidelinesUrl: null,
  iosBundleId: null,
  registrarUrl: null,
  buildNumber: null,
  ipFamily: 'auto',
  ipFamilyControl: 'hide',
  ipv6TriangleTest: null,
  bestIpFamily: null,
  // Fails closed, like the content filter.
  ageRestrictions: true,
};

function parsePolicy(
  value: unknown,
  fallback: MessagingPolicy,
): MessagingPolicy {
  return typeof value === 'string' && VALID_POLICIES.has(value)
    ? (value as MessagingPolicy)
    : fallback;
}

function parseNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : null;
}

// An absent ip_family is `auto`; an unrecognised one is too, with a warning,
// so a typo in a flavour file can't take a family away.
function parseIpFamily(value: unknown): IpFamily {
  if (value === undefined || value === null) {
    return 'auto';
  }
  if (isIpFamily(value)) {
    return value;
  }
  console.warn(
    `Unknown ip_family ${JSON.stringify(value)} in the build config; using auto.`,
  );
  return 'auto';
}

// An engine option that the build may override per network, such as
// ipv6_triangle_test (bingle_rust #587) or best_ip_family (bingle_rust #601).
// An absent or null key leaves the engine's default, never false, so a build
// without the key follows the engine when its default changes. Anything else
// but a boolean leaves the default too, with a warning, so a quoted "false"
// doesn't look like it switched the option off.
function parseEngineOverride(key: string, value: unknown): boolean | null {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value !== undefined && value !== null) {
    console.warn(
      `${key} ${JSON.stringify(value)} in the build config is not true or false; leaving the engine's default.`,
    );
  }
  return null;
}

// A feature the flavour turns on, such as age_restrictions (#54). Only true
// turns it on. Anything but a boolean or absent is off, with a warning.
function parseFlag(key: string, value: unknown): boolean {
  if (typeof value === 'boolean') {
    return value;
  }
  if (value !== undefined && value !== null) {
    console.warn(
      `${key} ${JSON.stringify(value)} in the build config is not true or false; leaving it off.`,
    );
  }
  return false;
}

let cached: ApplicationBuildConfig | null = null;

// Read the canonical application_build_config.json from the platform's bundle.
// iOS bundles it at the app root; Android ships it as an asset that must be
// copied out before it can be read (mirrors how client.ts handles
// nodely_node.json).
async function readBuildConfigJson(): Promise<string> {
  if (Platform.OS === 'ios') {
    return RNFS.readFile(
      `${RNFS.MainBundlePath}/application_build_config.json`,
      'utf8',
    );
  }
  const dest = `${RNFS.DocumentDirectoryPath}/application_build_config.json`;
  await RNFS.copyFileAssets('application_build_config.json', dest);
  return RNFS.readFile(dest, 'utf8');
}

// Load, validate, and cache the bundled application build config. Cached
// because it is read on both the init path and every /register; the bundle
// cannot change at runtime.
export async function loadApplicationBuildConfig(): Promise<ApplicationBuildConfig> {
  if (cached) {
    return cached;
  }
  try {
    const raw = await readBuildConfigJson();
    const parsed = JSON.parse(raw) as {
      funding_mode?: unknown;
      notify_gateway_url?: unknown;
      push_registration?: unknown;
      env?: unknown;
      notify_on_giveup?: unknown;
      notify_policy?: unknown;
      store_and_forward_policy?: unknown;
      store_and_forward_control?: unknown;
      store_and_forward_poll_interval_secs?: unknown;
      content_filter_policy?: unknown;
      reporting_policy?: unknown;
      report_handle?: unknown;
      eula_policy?: unknown;
      local_block_policy?: unknown;
      global_block_policy?: unknown;
      community_guidelines_url?: unknown;
      ios_bundle_id?: unknown;
      registrar_url?: unknown;
      build_number?: unknown;
      ip_family?: unknown;
      ip_family_control?: unknown;
      ipv6_triangle_test?: unknown;
      best_ip_family?: unknown;
      age_restrictions?: unknown;
    };
    // notify_policy is the current key; fall back to the legacy notify_on_giveup
    // boolean (true/absent -> DefaultOn, false -> DefaultOff) so older bundles
    // keep working.
    const legacyNotifyDefault: MessagingPolicy =
      parsed.notify_on_giveup === false ? 'DefaultOff' : 'DefaultOn';
    cached = {
      // Anything but an explicit self_funded is prepaid (fail closed).
      fundingMode:
        parsed.funding_mode === 'self_funded' ? 'selfFunded' : 'prepaid',
      notifyGatewayUrl: parseNullableString(parsed.notify_gateway_url),
      // Anything but an explicit on is off.
      pushRegistration: parsed.push_registration === 'on',
      env: parsed.env === 'production' ? 'production' : 'sandbox',
      notifyPolicy: parsePolicy(parsed.notify_policy, legacyNotifyDefault),
      storeAndForwardPolicy: parsePolicy(
        parsed.store_and_forward_policy,
        'DefaultOff',
      ),
      storeAndForwardControl:
        parsed.store_and_forward_control === 'hide' ? 'hide' : 'show',
      storeAndForwardPollIntervalSecs:
        typeof parsed.store_and_forward_poll_interval_secs === 'number'
          ? parsed.store_and_forward_poll_interval_secs
          : null,
      contentFilterPolicy: parsePolicy(parsed.content_filter_policy, 'On'),
      reportingPolicy: parsePolicy(parsed.reporting_policy, 'On'),
      reportHandle: parseNullableString(parsed.report_handle),
      eulaPolicy: parsePolicy(parsed.eula_policy, 'On'),
      localBlockPolicy: parsePolicy(parsed.local_block_policy, 'On'),
      globalBlockPolicy: parsePolicy(parsed.global_block_policy, 'On'),
      communityGuidelinesUrl: parseNullableString(
        parsed.community_guidelines_url,
      ),
      iosBundleId: parseNullableString(parsed.ios_bundle_id),
      registrarUrl: parseNullableString(parsed.registrar_url),
      buildNumber:
        Number.isInteger(parsed.build_number) &&
        (parsed.build_number as number) > 0
          ? (parsed.build_number as number)
          : null,
      ipFamily: parseIpFamily(parsed.ip_family),
      // Anything but an explicit show is hidden (fail closed, guideline 2.5.19).
      ipFamilyControl: parsed.ip_family_control === 'show' ? 'show' : 'hide',
      ipv6TriangleTest: parseEngineOverride(
        'ipv6_triangle_test',
        parsed.ipv6_triangle_test,
      ),
      bestIpFamily: parseEngineOverride(
        'best_ip_family',
        parsed.best_ip_family,
      ),
      ageRestrictions: parseFlag('age_restrictions', parsed.age_restrictions),
    };
  } catch (e) {
    console.warn(
      'Failed to read application build config; notify stays dormant:',
      e,
    );
    cached = DORMANT;
  }
  return cached;
}
