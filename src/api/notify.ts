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
import { BingleJsi } from 'react-native-bingle-jsi';
import { getNotifyGatewayUrl, APNS_ENV } from '../constants';

export type ApnsEnv = 'sandbox' | 'production';

// The signed `/register` body the gateway expects (notify_service design §3).
export interface RegisterEnvelope {
  iss: string;
  token: string;
  env: ApnsEnv;
  nonce: string;
  exp: number;
  sig: string;
}

// `bingle_jsi` (Rust, PR #52) surface used here. `signNotifyEnvelope` builds the
// canonical `bingle-notify:v1` message (bodyHash = sha256(token + "\n" + env)
// for register) from these fields and signs it with the active key using
// Algorand's "MX" byte-signing prefix, returning the base64 signature.
interface NotifyBridge {
  signNotifyEnvelope(
    route: string,
    iss: string,
    audience: string,
    token: string,
    env: string,
    nonce: string,
    exp: number,
  ): Promise<string>;
  keypairStatus(): Promise<{ handle: string | null }>;
  setString(key: string, value: string): Promise<void>;
  getString(key: string): Promise<string | null>;
}
const bridge = BingleJsi as unknown as NotifyBridge;

// KV key holding the last token we successfully registered, for rotation checks.
const LAST_TOKEN_KEY = 'notify.lastRegisteredToken';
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
  env: ApnsEnv = APNS_ENV,
): Promise<void> {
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
    env,
    nonce,
    exp,
  );

  const body: RegisterEnvelope = {
    iss: handle,
    token: deviceToken,
    env,
    nonce,
    exp,
    sig,
  };
  const response = await fetch(`${getNotifyGatewayUrl()}/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new NotifyRegisterError(response.status);
  }
  await bridge.setString(LAST_TOKEN_KEY, deviceToken);
}

// Register only when the token is new (first run or APNs rotation). Idempotent,
// so it is safe to call on every launch and on every token callback. Returns
// true if it (re)registered, false if the token was already registered.
export async function syncPushRegistration(
  deviceToken: string,
  env: ApnsEnv = APNS_ENV,
): Promise<boolean> {
  const last = await bridge.getString(LAST_TOKEN_KEY);
  if (last === deviceToken) {
    return false;
  }
  await registerPushToken(deviceToken, env);
  return true;
}
