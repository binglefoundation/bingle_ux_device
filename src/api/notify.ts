// Push-notification registration with the notify_service gateway (issue #10,
// design §5). When the device has an APNs token, we sign a `/register` envelope
// and POST it so the gateway can later wake this device with a content-free
// nudge. Re-registration on token rotation is idempotent.
//
// This is the `bingle_ux_rn` (Part B) half of #10. The envelope is signed by
// the native Rust core (`bingle_jsi`, PR #52) via `signNotifyEnvelope`, so the
// signing key never leaves the engine and the canonical bytes match the
// gateway's `verify.ts` (guarded by the cross-impl test vector). The APNs
// permission request + device-token delivery are the native iOS piece.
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

// `bingle_jsi` (Rust, PR #52) surface used here. `signNotifyEnvelope` builds the
// canonical `bingle-notify:v1` message (for register, bodyHash =
// sha256(token + "\n" + env), plus "\n" + topic when there is one) from these
// fields and signs it with the active key using Algorand's "MX" byte-signing
// prefix, returning the base64 signature.
interface NotifyBridge {
  signNotifyEnvelope(
    route: string,
    iss: string,
    audience: string,
    token: string,
    env: string,
    topic: string | null,
    nonce: string,
    exp: number,
  ): Promise<string>;
  keypairStatus(): Promise<{ handle: string | null }>;
}
const bridge = BingleJsi as unknown as NotifyBridge;

// The last token we successfully registered is remembered so a later call can
// detect APNs rotation and skip re-registering an unchanged token. The bingle_jsi
// bridge has no KV store, so persist it with react-native-fs in the same
// per-platform state dir the client uses (src/api/client.ts getStateDir).
function lastTokenFilePath(): string {
  const stateDir =
    Platform.OS === 'ios'
      ? `${RNFS.LibraryDirectoryPath}/Application Support`
      : RNFS.DocumentDirectoryPath;
  return `${stateDir}/notify_last_token.txt`;
}

async function readLastRegisteredToken(): Promise<string | null> {
  const path = lastTokenFilePath();
  if (!(await RNFS.exists(path))) {
    return null;
  }
  const token = (await RNFS.readFile(path, 'utf8')).trim();
  return token.length > 0 ? token : null;
}

async function writeLastRegisteredToken(token: string): Promise<void> {
  const path = lastTokenFilePath();
  const dir = path.slice(0, path.lastIndexOf('/'));
  if (!(await RNFS.exists(dir))) {
    await RNFS.mkdir(dir);
  }
  await RNFS.writeFile(path, token, 'utf8');
}
// The gateway accepts an exp up to 60s ahead; 30s absorbs request latency.
const EXP_SKEW_SECONDS = 30;

export class NotifyRegisterError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`/register failed: HTTP ${status}`);
    this.name = 'NotifyRegisterError';
    this.status = status;
  }
}

// 16 bytes of entropy as hex. The gateway treats the nonce as an opaque replay
// key (NONCE#<pubkey>/<nonce>), so any unique string works. TODO: use a CSPRNG
// once one is available in the RN runtime.
function makeNonce(): string {
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += Math.floor(Math.random() * 16).toString(16);
  }
  return nonce;
}

// Sign the device token via the Rust core and POST it to the gateway. On
// success, remember the token so a later call can detect rotation.
export async function registerPushToken(
  deviceToken: string,
  env?: ApnsEnv,
): Promise<void> {
  console.log('Registering push token:', deviceToken);
  // Gateway URL + APNs env come from the bundled application build config
  // (application_build_config.json); an explicit env arg overrides it. No
  // gateway configured => nothing to do.
  const buildConfig = await loadApplicationBuildConfig();
  if (!buildConfig.notifyGatewayUrl) {
    console.info('No notify gateway configured; skipping push registration');
    return;
  }
  const resolvedEnv = env ?? buildConfig.env;
  // APNs is iOS-only, so only an iOS build has a topic to send.
  const topic = Platform.OS === 'ios' ? buildConfig.iosBundleId : null;

  const { handle } = await bridge.keypairStatus();
  if (!handle) {
    throw new Error('cannot register for push: no active handle');
  }

  const nonce = makeNonce();
  const exp = Math.floor(Date.now() / 1000) + EXP_SKEW_SECONDS;
  const sig = await bridge.signNotifyEnvelope(
    'register',
    handle,
    '', // audience: empty for register
    deviceToken,
    resolvedEnv,
    topic,
    nonce,
    exp,
  );

  const body: RegisterEnvelope = {
    iss: handle,
    token: deviceToken,
    env: resolvedEnv,
    ...(topic !== null ? { topic } : {}),
    nonce,
    exp,
    sig,
  };
  console.log('Sending push registration request:', body);
  const response = await fetch(`${buildConfig.notifyGatewayUrl}/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    console.warn('Push registration failed:', response.status);
    throw new NotifyRegisterError(response.status);
  }
  console.log('Push registration successful, remembering token');
  await writeLastRegisteredToken(deviceToken);
}

// Register only when the token is new (first run or APNs rotation). Idempotent,
// so it is safe to call on every launch and on every token callback. Returns
// true if it (re)registered, false if the token was already registered.
export async function syncPushRegistration(
  deviceToken: string,
  env?: ApnsEnv,
): Promise<boolean> {
  console.log('Syncing push registration for token:', deviceToken);
  const last = await readLastRegisteredToken();
  if (last === deviceToken) {
    console.log('Push registration already synced');
    return false;
  }
  await registerPushToken(deviceToken, env);
  console.log('Push registration successful');
  return true;
}
