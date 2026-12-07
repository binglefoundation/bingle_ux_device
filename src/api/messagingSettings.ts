/**
 * Messaging settings policy engine + per-identity persistence (issue bingle_ux_rn#52).
 *
 * Two privacy-sensitive features — notify (give-up push nudge) and
 * store-and-forward (offline delivery via a Sidewinder Mailbox) — plus the
 * outbound content filter (issue bingle_ux_rn#32) and the moderator blocklist (issue bingle_ux_rn#213)
 * are gated by
 * a build-time policy bundled in the per-environment application build config
 * (application_build_config.json, see applicationBuildConfig.ts) layered over
 * the user's own choice, which we persist per network alongside the identity
 * state file.
 *
 * The effective value = policy applied over the persisted user preference.
 */
import { appRecordStore, type AppRecords } from './appRecords';

import {
  ControlVisibility,
  loadApplicationBuildConfig,
  MessagingPolicy,
} from './applicationBuildConfig';
import { client, getStateDir } from './client';

export type { MessagingPolicy };

/** The store-and-forward direction the user has selected (issue bingle_ux_rn#52). */
export type SfMode = 'both' | 'send' | 'receive' | 'none';

/** The user's persisted choices for a given identity. Absent keys fall back to
 * the policy default. */
export interface UserMessagingPrefs {
  notify?: boolean;
  storeAndForward?: SfMode;
  contentFilter?: boolean;
  globalBlock?: boolean;
}

/** A boolean setting after the policy has been applied over the user pref. */
export interface EffectiveToggle {
  value: boolean;
  /** false when the policy is On/Off (locked); true for DefaultOn/DefaultOff. */
  editable: boolean;
}

/** The store-and-forward setting after the build config has been applied. */
export interface EffectiveStoreAndForward {
  mode: SfMode;
  /** false when the policy is On/Off (locked) or the control is hidden. */
  editable: boolean;
  /** false when the build hides the control (issue bingle_ux_rn#58). */
  visible: boolean;
}

/** The full set of messaging settings the app resolves at startup and the
 * Settings screen renders. There is no Sidewinder endpoint: the native core
 * finds the Mailbox node on-chain from the Bingle app id (bingle_rust #246). */
export interface EffectiveMessaging {
  notify: EffectiveToggle;
  storeAndForward: EffectiveStoreAndForward;
  /** Outbound content filter (issue bingle_ux_rn#32); only shown in Settings when editable. */
  contentFilter: EffectiveToggle;
  /** Hide messages from users a moderator has blocked (issue bingle_ux_rn#213); only shown
   * in Settings when editable. */
  globalBlock: EffectiveToggle;
  notifyGatewayUrl: string | null;
  storeAndForwardPollIntervalSecs: number | null;
}

const VALID_SF_MODES: ReadonlySet<string> = new Set([
  'both',
  'send',
  'receive',
  'none',
]);

/** Split a four-way store-and-forward mode into the two independent gates the
 * runtime API (`setStoreAndForward`) and the init config expect. */
export function sfModeToGates(mode: SfMode): {
  send: boolean;
  receive: boolean;
} {
  switch (mode) {
    case 'both':
      return { send: true, receive: true };
    case 'send':
      return { send: true, receive: false };
    case 'receive':
      return { send: false, receive: true };
    case 'none':
    default:
      return { send: false, receive: false };
  }
}

/** Inverse of `sfModeToGates`, for rendering live state read back from the
 * engine's `messagingSettings()`. */
export function gatesToSfMode(send: boolean, receive: boolean): SfMode {
  if (send && receive) {
    return 'both';
  }
  if (send) {
    return 'send';
  }
  if (receive) {
    return 'receive';
  }
  return 'none';
}

export function applyBoolPolicy(
  policy: MessagingPolicy,
  userValue: boolean | undefined,
): EffectiveToggle {
  switch (policy) {
    case 'On':
      return { value: true, editable: false };
    case 'Off':
      return { value: false, editable: false };
    case 'DefaultOn':
      return { value: userValue ?? true, editable: true };
    case 'DefaultOff':
    default:
      return { value: userValue ?? false, editable: true };
  }
}

export function applySfPolicy(
  policy: MessagingPolicy,
  userValue: SfMode | undefined,
): { mode: SfMode; editable: boolean } {
  switch (policy) {
    case 'On':
      return { mode: 'both', editable: false };
    case 'Off':
      return { mode: 'none', editable: false };
    case 'DefaultOn':
      return { mode: userValue ?? 'both', editable: true };
    case 'DefaultOff':
    default:
      return { mode: userValue ?? 'none', editable: true };
  }
}

/** Apply the build-time policy and control visibility (issue bingle_ux_rn#58) over the
 * user's choice. A hidden control leaves the user no way to see or change the
 * setting, so the policy value applies and a saved preference is ignored. */
export function resolveStoreAndForward(
  policy: MessagingPolicy,
  control: ControlVisibility,
  userValue: SfMode | undefined,
): EffectiveStoreAndForward {
  if (control === 'hide') {
    return {
      mode: applySfPolicy(policy, undefined).mode,
      editable: false,
      visible: false,
    };
  }
  return { ...applySfPolicy(policy, userValue), visible: true };
}

/** Keep only recognised keys/values so a hand-edited or stale prefs file can't
 * feed junk into the engine. */
function sanitizePrefs(parsed: unknown): UserMessagingPrefs {
  const prefs: UserMessagingPrefs = {};
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.notify === 'boolean') {
      prefs.notify = obj.notify;
    }
    if (
      typeof obj.storeAndForward === 'string' &&
      VALID_SF_MODES.has(obj.storeAndForward)
    ) {
      prefs.storeAndForward = obj.storeAndForward as SfMode;
    }
    if (typeof obj.contentFilter === 'boolean') {
      prefs.contentFilter = obj.contentFilter;
    }
    if (typeof obj.globalBlock === 'boolean') {
      prefs.globalBlock = obj.globalBlock;
    }
  }
  return prefs;
}

// The file the prefs were kept in before bingle_ux_rn#196, next to the per-network
// identity state. They are now an app record in that state file, so mainnet and
// testnet still keep independent choices.
function prefsFilePath(network: string | null): string {
  const suffix =
    network && network.trim().length > 0 ? network.trim() : 'unknown';
  return `${getStateDir()}/messaging_settings_${suffix}.json`;
}

// The user's choices for `network`, as an app record in its state file (bingle_ux_rn#196).
const prefsRecord = (network: string | null, records: AppRecords = client) =>
  appRecordStore<UserMessagingPrefs>(
    'messaging_settings',
    () => prefsFilePath(network),
    sanitizePrefs,
    records,
  );

/** The user's saved choices; `records` reads them during start-up, before the
 * client is ready. */
export async function loadUserPrefs(
  network: string | null,
  records?: AppRecords,
): Promise<UserMessagingPrefs> {
  try {
    return (await prefsRecord(network, records).read()) ?? {};
  } catch (e) {
    // Missing/corrupt prefs must not block startup or the Settings screen; fall
    // back to policy defaults.
    console.warn('Failed to read messaging settings:', e);
    return {};
  }
}

export async function saveUserPrefs(
  network: string | null,
  prefs: UserMessagingPrefs,
): Promise<void> {
  await prefsRecord(network).write(sanitizePrefs(prefs));
}

/**
 * Resolve the effective messaging settings for a network: the build-time policy
 * (from the bundled application build config) applied over the persisted user
 * preference, or over `prefs` when given. Start-up seeds the BingleJsi config
 * from the policy alone (`prefs` = {}), since the saved choices are in the
 * state file the engine hasn't loaded yet, then applies them (bingle_ux_rn#196). The
 * Settings screen renders from the saved choices.
 */
export async function getEffectiveMessaging(
  network: string | null,
  prefs?: UserMessagingPrefs,
): Promise<EffectiveMessaging> {
  const buildConfig = await loadApplicationBuildConfig();
  const saved = prefs ?? (await loadUserPrefs(network));
  return {
    notify: applyBoolPolicy(buildConfig.notifyPolicy, saved.notify),
    storeAndForward: resolveStoreAndForward(
      buildConfig.storeAndForwardPolicy,
      buildConfig.storeAndForwardControl,
      saved.storeAndForward,
    ),
    contentFilter: applyBoolPolicy(
      buildConfig.contentFilterPolicy,
      saved.contentFilter,
    ),
    globalBlock: applyBoolPolicy(
      buildConfig.globalBlockPolicy,
      saved.globalBlock,
    ),
    notifyGatewayUrl: buildConfig.notifyGatewayUrl,
    storeAndForwardPollIntervalSecs:
      buildConfig.storeAndForwardPollIntervalSecs,
  };
}
