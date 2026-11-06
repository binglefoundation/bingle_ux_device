// Push-notification registration with the notify_service gateway (issue #10,
// design §5). When the device has an APNs token, we sign a `/register` envelope
// and POST it so the gateway can later wake this device with a content-free
// nudge. Re-registration on token rotation is idempotent.
//
// This is the `bingle_ux_rn` (Part B) half of #10. The whole signed body is
// built by the native Rust core (`bingle_jsi` `buildNotifyRegisterRequest`,
// bingle_rust #392), so the signing key never leaves the engine, the canonical
// bytes match the gateway's `verify.ts`, and the nonce and expiry are set only
// once the engine's lock is held (issue #147). The APNs permission request and
// device-token delivery are the native iOS piece.
import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { BingleJsi } from 'react-native-bingle-jsi';
import { loadApplicationBuildConfig, ApnsEnv } from './applicationBuildConfig';

export type { ApnsEnv };

// The signed `/register` body the gateway expects (notify_service design §3).
export interface RegisterEnvelope {
  iss: string;
  token: string;
  env: ApnsEnv;
  // The APNs topic (the app's bundle ID, #111); omitted when there is none, so
  // the gateway uses its default.
  topic?: string;
  nonce: string;
  exp: number;
  sig: string;
}

// `bingle_jsi` surface used here. `buildNotifyRegisterRequest` (bingle_rust
// #392) returns the complete signed `/register` body, with a fresh nonce and
// an `exp` counted from when it signs, so time spent waiting for the engine
// can't leave the envelope expired on arrival (issue #147).
interface NotifyBridge {
  buildNotifyRegisterRequest(
    iss: string,
    token: string,
    env: string,
    topic: string | null,
  ): Promise<RegisterEnvelope>;
  keypairStatus(): Promise<{ handle: string | null }>;
}
const bridge = BingleJsi as unknown as NotifyBridge;

// What a registration is for. APNs tokens belong to the app install, not the
// account, so a token alone can't say whether this account is registered: a new
// or restored account, or another network (whose gateway URL differs), must
// register again even with the same token (issue #146).
interface PushRegistration {
  gatewayUrl: string;
  handle: string;
  env: ApnsEnv;
  topic: string | null;
  token: string;
}

function stateDir(): string {
  return Platform.OS === 'ios'
    ? `${RNFS.LibraryDirectoryPath}/Application Support`
    : RNFS.DocumentDirectoryPath;
}

// The last registration the gateway accepted. The bingle_jsi bridge has no KV
// store, so persist it with react-native-fs in the same per-platform state dir
// the client uses (src/api/client.ts getStateDir).
function registrationFilePath(): string {
  return `${stateDir()}/notify_registration.json`;
}

// Before #146 only the token was saved. It can't tell which account it was
// registered for, so it's removed and the device registers again.
function legacyTokenFilePath(): string {
  return `${stateDir()}/notify_last_token.txt`;
}

async function readLastRegistration(): Promise<PushRegistration | null> {
  const path = registrationFilePath();
  if (!(await RNFS.exists(path))) {
    return null;
  }
  try {
    const parsed = JSON.parse(await RNFS.readFile(path, 'utf8'));
    return parsed && typeof parsed === 'object'
      ? (parsed as PushRegistration)
      : null;
  } catch {
    return null;
  }
}

async function writeLastRegistration(
  registration: PushRegistration,
): Promise<void> {
  const dir = stateDir();
  if (!(await RNFS.exists(dir))) {
    await RNFS.mkdir(dir);
  }
  await RNFS.writeFile(
    registrationFilePath(),
    JSON.stringify(registration),
    'utf8',
  );
  const legacy = legacyTokenFilePath();
  if (await RNFS.exists(legacy)) {
    await RNFS.unlink(legacy);
  }
}

function sameRegistration(a: PushRegistration, b: PushRegistration): boolean {
  return (
    a.gatewayUrl === b.gatewayUrl &&
    a.handle === b.handle &&
    a.env === b.env &&
    a.topic === b.topic &&
    a.token === b.token
  );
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
// configured. Throws when there is no active handle to register under.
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
  const { handle } = await bridge.keypairStatus();
  if (!handle) {
    throw new Error('cannot register for push: no active handle');
  }
  return {
    gatewayUrl: buildConfig.notifyGatewayUrl,
    handle,
    env: env ?? buildConfig.env,
    // APNs is iOS-only, so only an iOS build has a topic to send.
    topic: Platform.OS === 'ios' ? buildConfig.iosBundleId : null,
    token: deviceToken,
  };
}

async function postRegistration(registration: PushRegistration): Promise<void> {
  const body = await bridge.buildNotifyRegisterRequest(
    registration.handle,
    registration.token,
    registration.env,
    registration.topic,
  );
  // The gateway expects no topic field at all when there's none.
  const { topic, ...rest } = body;
  const payload: RegisterEnvelope = topic ? { ...rest, topic } : rest;
  console.log('Sending push registration request:', payload);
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
  await writeLastRegistration(registration);
}

// Build the signed body natively and POST it to the gateway. On success,
// remember what was registered so a later call can skip an unchanged one.
export async function registerPushToken(
  deviceToken: string,
  env?: ApnsEnv,
): Promise<void> {
  console.log('Registering push token:', deviceToken);
  const registration = await wantedRegistration(deviceToken, env);
  if (!registration) {
    return;
  }
  await postRegistration(registration);
}

// Register unless this exact registration (gateway, handle, env, topic and
// token) was already accepted. Idempotent, so it is safe to call on every
// launch and on every token callback. Returns true if it (re)registered.
export async function syncPushRegistration(
  deviceToken: string,
  env?: ApnsEnv,
): Promise<boolean> {
  console.log('Syncing push registration for token:', deviceToken);
  const wanted = await wantedRegistration(deviceToken, env);
  if (!wanted) {
    return false;
  }
  const last = await readLastRegistration();
  if (last && sameRegistration(last, wanted)) {
    console.log('Push registration already synced');
    return false;
  }
  await postRegistration(wanted);
  return true;
}
