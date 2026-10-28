import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { BingleJsi } from 'react-native-bingle-jsi';

// The gateway URL + APNs env now come from the bundled application build
// config; mock it so these tests don't depend on RNFS reading a bundled
// application_build_config.json.
const GATEWAY_URL = 'https://gw.test.example';
const BUNDLE_ID = 'com.creatotronik.bingler';
jest.mock('../src/api/applicationBuildConfig', () => ({
  loadApplicationBuildConfig: jest.fn(async () => ({
    notifyGatewayUrl: 'https://gw.test.example',
    env: 'sandbox',
    notifyOnGiveup: true,
    iosBundleId: 'com.creatotronik.bingler',
  })),
}));

import {
  registerPushToken,
  syncPushRegistration,
  NotifyRegisterError,
} from '../src/api/notify';
import { loadApplicationBuildConfig } from '../src/api/applicationBuildConfig';

// Bridge methods come from the shared jest.setup mock; overridden per-test.
const jsi = BingleJsi as unknown as {
  signNotifyEnvelope: jest.Mock;
  keypairStatus: jest.Mock;
};

// The last-registered token is persisted via react-native-fs (mocked in
// jest.setup); the token file drives the rotation/skip logic.
const rnfs = RNFS as unknown as {
  exists: jest.Mock;
  mkdir: jest.Mock;
  readFile: jest.Mock;
  writeFile: jest.Mock;
};

const okFetch = () =>
  jest.fn(async () => ({ ok: true, status: 200 })) as unknown as typeof fetch;

describe('notify push registration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jsi.signNotifyEnvelope = jest.fn(async () => 'the-sig');
    jsi.keypairStatus = jest.fn(async () => ({ handle: 'alice' }));
    // Default: state dir exists, no token file yet (first registration).
    rnfs.exists = jest.fn(async () => true);
    rnfs.mkdir = jest.fn(async () => undefined);
    rnfs.readFile = jest.fn(async () => '');
    rnfs.writeFile = jest.fn(async () => undefined);
    globalThis.fetch = okFetch();
  });

  // Undoes jest.replaceProperty (Platform.OS) between tests.
  afterEach(() => jest.restoreAllMocks());

  it('signs via signNotifyEnvelope and POSTs the assembled body', async () => {
    await registerPushToken('device-tok', 'sandbox');

    // route/iss/audience/token/env/topic are exact; nonce/exp are generated.
    expect(jsi.signNotifyEnvelope).toHaveBeenCalledWith(
      'register',
      'alice',
      '',
      'device-tok',
      'sandbox',
      BUNDLE_ID,
      expect.any(String),
      expect.any(Number),
    );
    const signArgs = jsi.signNotifyEnvelope.mock.calls[0];
    const [, , , , , , nonce, exp] = signArgs;

    const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe(`${GATEWAY_URL}/register`);
    expect(init.method).toBe('POST');
    // The POSTed body carries the same nonce/exp that were signed, plus the sig.
    expect(JSON.parse(init.body)).toEqual({
      iss: 'alice',
      token: 'device-tok',
      env: 'sandbox',
      topic: BUNDLE_ID,
      nonce,
      exp,
      sig: 'the-sig',
    });
    expect(rnfs.writeFile).toHaveBeenCalledWith(
      expect.stringContaining('notify_last_token.txt'),
      'device-tok',
      'utf8',
    );
  });

  it('signs and sends no topic when the bundle has no iOS bundle ID', async () => {
    (loadApplicationBuildConfig as jest.Mock).mockResolvedValueOnce({
      notifyGatewayUrl: GATEWAY_URL,
      env: 'sandbox',
      iosBundleId: null,
    });

    await registerPushToken('device-tok');

    expect(jsi.signNotifyEnvelope.mock.calls[0][5]).toBeNull();
    const [, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(init.body)).not.toHaveProperty('topic');
  });

  it('signs and sends no topic off iOS, as APNs is iOS-only', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');

    await registerPushToken('device-tok');

    expect(jsi.signNotifyEnvelope.mock.calls[0][5]).toBeNull();
    const [, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(JSON.parse(init.body)).not.toHaveProperty('topic');
  });

  it('throws when there is no active handle', async () => {
    jsi.keypairStatus = jest.fn(async () => ({ handle: null }));
    await expect(registerPushToken('device-tok')).rejects.toThrow(
      /no active handle/,
    );
    expect(jsi.signNotifyEnvelope).not.toHaveBeenCalled();
  });

  it('throws NotifyRegisterError and does not persist on a non-2xx', async () => {
    globalThis.fetch = jest.fn(async () => ({
      ok: false,
      status: 401,
    })) as unknown as typeof fetch;

    await expect(registerPushToken('device-tok')).rejects.toBeInstanceOf(
      NotifyRegisterError,
    );
    expect(rnfs.writeFile).not.toHaveBeenCalled();
  });

  it('skips re-registration when the token is unchanged', async () => {
    rnfs.readFile = jest.fn(async () => 'device-tok');

    const didRegister = await syncPushRegistration('device-tok');

    expect(didRegister).toBe(false);
    expect(jsi.signNotifyEnvelope).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('re-registers when the APNs token rotates', async () => {
    rnfs.readFile = jest.fn(async () => 'old-tok');

    const didRegister = await syncPushRegistration('new-tok');

    expect(didRegister).toBe(true);
    expect(jsi.signNotifyEnvelope).toHaveBeenCalledWith(
      'register',
      'alice',
      '',
      'new-tok',
      'sandbox',
      BUNDLE_ID,
      expect.any(String),
      expect.any(Number),
    );
  });
});
