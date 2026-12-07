// Push-notification registration with the notification gateway (issue bingle_ux_rn#10). When the device has an APNs token, we sign a `/register` envelope
// and POST it so the gateway can later wake this device with a content-free
// nudge. Re-registration on token rotation is idempotent, and an unchanged
// registration is refreshed weekly, before the gateway's 60 days run out.
//
// This is the `bingle_ux_rn` (Part B) half of bingle_ux_rn#10. The whole signed body is
// built by the native Rust core (`bingle_jsi` `buildNotifyRegisterRequest`,
// bingle_rust #392), so the signing key never leaves the engine, the canonical
// bytes match the gateway's `verify.ts`, and the nonce and expiry are set only
// once the engine's lock is held (issue bingle_ux_rn#147). The APNs permission request and
// device-token delivery are the native iOS piece.
//
// The envelope names the account by its address, never by its handle
// (bingle_rust #590), so the core fills it in from the key it signs with.
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { BingleJsi } from 'react-native-bingle-jsi';
import { loadApplicationBuildConfig, ApnsEnv } from './applicationBuildConfig';
import { deviceFilePath } from './deviceStorage';

export type { ApnsEnv };

// The signed `/register` body the gateway expects.
export interface RegisterEnvelope {
  v: number;
  // The account's address.
  iss: string;
  token: string;
  env: ApnsEnv;
  // The APNs topic (the app's bundle ID, bingle_ux_rn#111); omitted when there is none, so
  // the gateway uses its default.
  topic?: string;
  nonce: string;
  exp: number;
  sig: string;
}

// `bingle_jsi` surface used here. `buildNotifyRegisterRequest` (bingle_rust
// #392) returns the complete signed `/register` body, with a fresh nonce and
// an `exp` counted from when it signs, so time spent waiting for the engine
// can't leave the envelope expired on arrival (issue bingle_ux_rn#147).
interface NotifyBridge {
  buildNotifyRegisterRequest(
    token: string,
    env: string,
    topic: string | null,
  ): Promise<RegisterEnvelope>;
  keypairStatus(): Promise<{ id: string | null; handle: string | null }>;
}
const bridge = BingleJsi as unknown as NotifyBridge;

// What a registration is for. APNs tokens belong to the app install, not the
// account, so a token alone can't say whether this account is registered: a new
// or restored account, or another network (whose gateway URL differs), must
// register again even with the same token (issue bingle_ux_rn#146).
interface PushRegistration {
  // The envelope version. A registration made with an earlier one isn't read by
  // the gateway, so an upgraded app registers again (bingle_rust #590).
  version: number;
  gatewayUrl: string;
  address: string;
  env: ApnsEnv;
  topic: string | null;
  token: string;
}

// What is saved: the registration, and when the gateway accepted it.
interface SavedRegistration extends PushRegistration {
  // Milliseconds since the epoch.
  registeredAt: number;
}

// The gateway forgets a registration 60 days after it was last sent, so an
// unchanged one is sent again once it is a week old. A device that is opened
// at least every 53 days keeps getting pushes.
const REFRESH_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

// The last registration the gateway accepted. The bingle_jsi bridge has no KV
// store, so persist it with react-native-fs. The push token belongs to this
// device, so it is kept in device_only/, never backed up (bingle_ux_rn#143).
function registrationFilePath(): Promise<string> {
  return deviceFilePath('notify_registration.json');
}

// Before bingle_ux_rn#146 only the token was saved. It can't tell which account it was
// registered for, so it's removed and the device registers again.
function legacyTokenFilePath(): Promise<string> {
  return deviceFilePath('notify_last_token.txt');
}

async function readLastRegistration(): Promise<SavedRegistration | null> {
  const path = await registrationFilePath();
  if (!(await RNFS.exists(path))) {
    return null;
  }
  try {
    const parsed = JSON.parse(await RNFS.readFile(path, 'utf8'));
    return parsed && typeof parsed === 'object'
      ? (parsed as SavedRegistration)
      : null;
  } catch {
    return null;
  }
}

async function writeLastRegistration(
  registration: SavedRegistration,
): Promise<void> {
  await RNFS.writeFile(
    await registrationFilePath(),
    JSON.stringify(registration),
    'utf8',
  );
  const legacy = await legacyTokenFilePath();
  if (await RNFS.exists(legacy)) {
    await RNFS.unlink(legacy);
  }
}

const ENVELOPE_VERSION = 2;

function sameRegistration(a: PushRegistration, b: PushRegistration): boolean {
  return (
    a.gatewayUrl === b.gatewayUrl &&
    a.version === b.version &&
    a.address === b.address &&
    a.env === b.env &&
    a.topic === b.topic &&
    a.token === b.token
  );
}

// Whether the gateway still has this registration. One saved without a time,
// or with a time in the future (the clock was changed), is treated as old: a
// missing time makes the age NaN, which fails both comparisons.
function recentlyRegistered(saved: SavedRegistration, now: number): boolean {
  const age = now - saved.registeredAt;
  return age >= 0 && age < REFRESH_AFTER_MS;
}

export class NotifyRegisterError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`/register failed: HTTP ${status}`);
    this.name = 'NotifyRegisterError';
    this.status = status;
  }
}

// The registration this device should have now, or null when no gateway is
// configured or the build doesn't register for push (bingle_ux_rn#225). Throws when there
// is no active handle: the gateway refuses an account without one.
async function wantedRegistration(
  deviceToken: string,
  env?: ApnsEnv,
): Promise<PushRegistration | null> {
  // Gateway URL + APNs env come from the bundled application build config
  // (application_build_config.json); an explicit env arg overrides it.
  const buildConfig = await loadApplicationBuildConfig();
  if (!buildConfig.notifyGatewayUrl) {
    console.info('No notify gateway configured; skipping push registration');
    return null;
  }
  if (!buildConfig.pushRegistration) {
    console.info('This build does not register for push');
    return null;
  }
  const { id, handle } = await bridge.keypairStatus();
  if (!id || !handle) {
    throw new Error('cannot register for push: no active handle');
  }
  return {
    version: ENVELOPE_VERSION,
    gatewayUrl: buildConfig.notifyGatewayUrl,
    address: id,
    env: env ?? buildConfig.env,
    // APNs is iOS-only, so only an iOS build has a topic to send.
    topic: Platform.OS === 'ios' ? buildConfig.iosBundleId : null,
    token: deviceToken,
  };
}

async function postRegistration(registration: PushRegistration): Promise<void> {
  const body = await bridge.buildNotifyRegisterRequest(
    registration.token,
    registration.env,
    registration.topic,
  );
  // The account can change while the core is waiting, or an older core can be
  // linked. Remembering that as this registration would stop the right one.
  if (body.iss !== registration.address || body.v !== registration.version) {
    throw new Error('cannot register for push: not the registration wanted');
  }
  // The gateway expects no topic field at all when there's none.
  const { topic, ...rest } = body;
  const payload: RegisterEnvelope = topic ? { ...rest, topic } : rest;
  console.log('Sending push registration request');
  const response = await fetch(`${registration.gatewayUrl}/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    console.warn('Push registration failed:', response.status);
    throw new NotifyRegisterError(response.status);
  }
  console.log('Push registration successful, remembering it');
  await writeLastRegistration({ ...registration, registeredAt: Date.now() });
}

/** Whether this build registers for push at all, and so should ask for
 * notification permission (bingle_ux_rn#225). */
export async function pushRegistrationEnabled(): Promise<boolean> {
  const { pushRegistration, notifyGatewayUrl } =
    await loadApplicationBuildConfig();
  return pushRegistration && notifyGatewayUrl !== null;
}

// Build the signed body natively and POST it to the gateway. On success,
// remember what was registered so a later call can skip an unchanged one.
export async function registerPushToken(
  deviceToken: string,
  env?: ApnsEnv,
): Promise<void> {
  console.log('Registering push token');
  const registration = await wantedRegistration(deviceToken, env);
  if (!registration) {
    return;
  }
  await postRegistration(registration);
}

// Register unless this exact registration (version, gateway, account, env,
// topic and token) was accepted in the last week. Idempotent, so it is safe to
// call on every launch and on every token callback. Returns true if it
// (re)registered.
export async function syncPushRegistration(
  deviceToken: string,
  env?: ApnsEnv,
): Promise<boolean> {
  console.log('Syncing push registration');
  const wanted = await wantedRegistration(deviceToken, env);
  if (!wanted) {
    return false;
  }
  const last = await readLastRegistration();
  if (
    last &&
    sameRegistration(last, wanted) &&
    recentlyRegistered(last, Date.now())
  ) {
    console.log('Push registration already synced');
    return false;
  }
  await postRegistration(wanted);
  return true;
}
