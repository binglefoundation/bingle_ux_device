import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { BingleJsi } from 'react-native-bingle-jsi';

// The gateway URL + APNs env now come from the bundled application build
// config; mock it so these tests don't depend on RNFS reading a bundled
// application_build_config.json.
const GATEWAY_URL = 'https://gw.test.example';
const BUNDLE_ID = 'com.example.locked';
jest.mock('../src/api/applicationBuildConfig', () => ({
  loadApplicationBuildConfig: jest.fn(async () => ({
    notifyGatewayUrl: 'https://gw.test.example',
    pushRegistration: true,
    env: 'sandbox',
    notifyOnGiveup: true,
    iosBundleId: 'com.example.locked',
  })),
}));

import {
  pushRegistrationEnabled,
  registerPushToken,
  syncPushRegistration,
  NotifyRegisterError,
} from '../src/api/notify';
import { loadApplicationBuildConfig } from '../src/api/applicationBuildConfig';

// Bridge methods come from the shared jest.setup mock; overridden per-test.
const jsi = BingleJsi as unknown as {
  buildNotifyRegisterRequest: jest.Mock;
  keypairStatus: jest.Mock;
};

// The last registration is persisted via react-native-fs (mocked in
// jest.setup); its file drives the skip logic.
const rnfs = RNFS as unknown as {
  exists: jest.Mock;
  mkdir: jest.Mock;
  readFile: jest.Mock;
  writeFile: jest.Mock;
  unlink: jest.Mock;
};

const okFetch = () =>
  jest.fn(async () => ({ ok: true, status: 200 })) as unknown as typeof fetch;

// What the Rust core returns for a registration: the whole signed body.
const ADDRESS = 'ALICEADDRESS';
const builtBody = (token: string, env: string, topic: string | null) => ({
  v: 2,
  iss: ADDRESS,
  token,
  env,
  ...(topic ? { topic } : {}),
  nonce: 'native-nonce',
  exp: 1893456000,
  sig: 'the-sig',
});

// The tests' clock, and a day in milliseconds.
const NOW = Date.UTC(2026, 11, 2);
const DAY = 24 * 60 * 60 * 1000;

const savedRegistration = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    version: 2,
    gatewayUrl: GATEWAY_URL,
    address: ADDRESS,
    env: 'sandbox',
    topic: BUNDLE_ID,
    token: 'device-tok',
    registeredAt: NOW - DAY,
    ...overrides,
  });

const postedBody = () => {
  const [, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
  return JSON.parse(init.body);
};

describe('notify push registration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (loadApplicationBuildConfig as jest.Mock).mockResolvedValue({
      notifyGatewayUrl: GATEWAY_URL,
      pushRegistration: true,
      env: 'sandbox',
      iosBundleId: BUNDLE_ID,
    });
    jsi.buildNotifyRegisterRequest = jest.fn(
      async (token: string, env: string, topic: string | null) =>
        builtBody(token, env, topic),
    );
    jsi.keypairStatus = jest.fn(async () => ({
      id: ADDRESS,
      handle: 'alice',
    }));
    // Default: state dir exists, nothing registered yet.
    rnfs.exists = jest.fn(async (path: string) => !path.endsWith('.json'));
    rnfs.mkdir = jest.fn(async () => undefined);
    rnfs.readFile = jest.fn(async () => '');
    rnfs.writeFile = jest.fn(async () => undefined);
    rnfs.unlink = jest.fn(async () => undefined);
    globalThis.fetch = okFetch();
    jest.spyOn(Date, 'now').mockReturnValue(NOW);
  });

  // Undoes jest.replaceProperty (Platform.OS) between tests.
  afterEach(() => jest.restoreAllMocks());

  it('POSTs the body the Rust core builds, unchanged (bingle_ux_rn#147)', async () => {
    await registerPushToken('device-tok', 'sandbox');

    expect(jsi.buildNotifyRegisterRequest).toHaveBeenCalledWith(
      'device-tok',
      'sandbox',
      BUNDLE_ID,
    );
    const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe(`${GATEWAY_URL}/register`);
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual(
      builtBody('device-tok', 'sandbox', BUNDLE_ID),
    );
  });

  it('remembers what it registered, and drops the old token-only file', async () => {
    await registerPushToken('device-tok', 'sandbox');

    expect(rnfs.writeFile).toHaveBeenCalledWith(
      expect.stringContaining('/device_only/notify_registration.json'),
      savedRegistration({ registeredAt: NOW }),
      'utf8',
    );
    expect(rnfs.unlink).toHaveBeenCalledWith(
      expect.stringContaining('notify_last_token.txt'),
    );
  });

  it('sends no topic when the bundle has no iOS bundle ID', async () => {
    (loadApplicationBuildConfig as jest.Mock).mockResolvedValueOnce({
      notifyGatewayUrl: GATEWAY_URL,
      pushRegistration: true,
      env: 'sandbox',
      iosBundleId: null,
    });

    await registerPushToken('device-tok');

    expect(jsi.buildNotifyRegisterRequest.mock.calls[0][2]).toBeNull();
    expect(postedBody()).not.toHaveProperty('topic');
  });

  it('sends no topic off iOS, as APNs is iOS-only', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');

    await registerPushToken('device-tok');

    expect(jsi.buildNotifyRegisterRequest.mock.calls[0][2]).toBeNull();
    expect(postedBody()).not.toHaveProperty('topic');
  });

  it('sends no topic field when the core returns a null one', async () => {
    jsi.buildNotifyRegisterRequest = jest.fn(async () => ({
      ...builtBody('device-tok', 'sandbox', null),
      topic: null,
    }));

    await registerPushToken('device-tok');

    expect(postedBody()).not.toHaveProperty('topic');
  });

  it('sends the gateway no handle (bingle_rust #590)', async () => {
    await registerPushToken('device-tok');

    expect(postedBody()).toMatchObject({ v: 2, iss: ADDRESS });
    expect(JSON.stringify(postedBody())).not.toContain('alice');
  });

  it.each([
    ['another account', { iss: 'BOBADDRESS' }],
    ['another version', { v: 1 }],
    ['no version', { v: undefined }],
  ])('sends nothing when the core signs for %s', async (_label, change) => {
    jsi.buildNotifyRegisterRequest = jest.fn(async () => ({
      ...builtBody('device-tok', 'sandbox', BUNDLE_ID),
      ...change,
    }));

    await expect(registerPushToken('device-tok')).rejects.toThrow(
      /not the registration wanted/,
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(rnfs.writeFile).not.toHaveBeenCalled();
  });

  it.each([
    ['handle', { id: ADDRESS, handle: null }],
    ['account', { id: null, handle: 'alice' }],
  ])('throws when there is no active %s', async (_label, status) => {
    jsi.keypairStatus = jest.fn(async () => status);
    await expect(registerPushToken('device-tok')).rejects.toThrow(
      /no active handle/,
    );
    expect(jsi.buildNotifyRegisterRequest).not.toHaveBeenCalled();
  });

  it('does nothing when no gateway is configured', async () => {
    (loadApplicationBuildConfig as jest.Mock).mockResolvedValueOnce({
      notifyGatewayUrl: null,
      env: 'sandbox',
      iosBundleId: BUNDLE_ID,
    });

    expect(await syncPushRegistration('device-tok')).toBe(false);
    expect(globalThis.fetch).not.toHaveBeenCalled();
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

  // Issue bingle_ux_rn#225: the gateway URL alone, which alerts need, doesn't register.
  it('never registers in a build without push registration', async () => {
    (loadApplicationBuildConfig as jest.Mock).mockResolvedValue({
      notifyGatewayUrl: GATEWAY_URL,
      pushRegistration: false,
      env: 'sandbox',
      iosBundleId: BUNDLE_ID,
    });
    await registerPushToken('device-tok');
    expect(await syncPushRegistration('device-tok')).toBe(false);
    expect(jsi.buildNotifyRegisterRequest).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it.each([
    [true, GATEWAY_URL, true],
    [true, null, false],
    [false, GATEWAY_URL, false],
    [false, null, false],
  ])(
    'with push registration %p and gateway %p, enabled is %p',
    async (pushRegistration, notifyGatewayUrl, enabled) => {
      (loadApplicationBuildConfig as jest.Mock).mockResolvedValue({
        pushRegistration,
        notifyGatewayUrl,
      });
      expect(await pushRegistrationEnabled()).toBe(enabled);
    },
  );

  describe('syncPushRegistration (bingle_ux_rn#146)', () => {
    const withSaved = (saved: string) => {
      rnfs.exists = jest.fn(async () => true);
      rnfs.readFile = jest.fn(async () => saved);
    };

    it('skips an unchanged registration', async () => {
      withSaved(savedRegistration());

      expect(await syncPushRegistration('device-tok')).toBe(false);
      expect(jsi.buildNotifyRegisterRequest).not.toHaveBeenCalled();
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });

    it.each([
      ['the APNs token rotates', { token: 'old-tok' }],
      ['another account used this token', { address: 'BOBADDRESS' }],
      ['it was for another network', { gatewayUrl: 'https://other.example' }],
      ['the APNs environment differs', { env: 'production' }],
      ['it used an earlier envelope', { version: 1 }],
      ['the topic differs', { topic: 'com.example.other' }],
      ['it is a week old', { registeredAt: NOW - 7 * DAY }],
      ['it has no time', { registeredAt: undefined }],
      ['its time is in the future', { registeredAt: NOW + DAY }],
    ])('registers again when %s', async (_label, overrides) => {
      withSaved(savedRegistration(overrides));

      expect(await syncPushRegistration('device-tok')).toBe(true);
      expect(jsi.buildNotifyRegisterRequest).toHaveBeenCalledWith(
        'device-tok',
        'sandbox',
        BUNDLE_ID,
      );
    });

    it('skips one registered just under a week ago', async () => {
      withSaved(savedRegistration({ registeredAt: NOW - 7 * DAY + 1 }));

      expect(await syncPushRegistration('device-tok')).toBe(false);
    });

    it('saves the time of a refresh, so the next launch skips it', async () => {
      let saved = savedRegistration({ registeredAt: NOW - 30 * DAY });
      rnfs.exists = jest.fn(async () => true);
      rnfs.readFile = jest.fn(async () => saved);
      rnfs.writeFile = jest.fn(async (_path: string, text: string) => {
        saved = text;
      });

      expect(await syncPushRegistration('device-tok')).toBe(true);
      expect(JSON.parse(saved).registeredAt).toBe(NOW);
      expect(await syncPushRegistration('device-tok')).toBe(false);
    });

    it('registers again once after an upgrade from handles', async () => {
      // What the app saved before bingle_rust #590.
      let saved = JSON.stringify({
        gatewayUrl: GATEWAY_URL,
        handle: 'alice',
        env: 'sandbox',
        topic: BUNDLE_ID,
        token: 'device-tok',
      });
      rnfs.exists = jest.fn(async () => true);
      rnfs.readFile = jest.fn(async () => saved);
      rnfs.writeFile = jest.fn(async (_path: string, text: string) => {
        saved = text;
      });

      expect(await syncPushRegistration('device-tok')).toBe(true);
      expect(saved).not.toContain('alice');
      expect(await syncPushRegistration('device-tok')).toBe(false);
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });

    it('registers when only the old token-only file exists', async () => {
      // notify_registration.json is absent; the legacy file names the token.
      rnfs.exists = jest.fn(async (path: string) => !path.endsWith('.json'));
      rnfs.readFile = jest.fn(async () => 'device-tok');

      expect(await syncPushRegistration('device-tok')).toBe(true);
      expect(rnfs.unlink).toHaveBeenCalledWith(
        expect.stringContaining('notify_last_token.txt'),
      );
    });

    it('registers when the saved registration is unreadable', async () => {
      withSaved('not json');

      expect(await syncPushRegistration('device-tok')).toBe(true);
    });
  });
});

it('never logs the push token or the signed request', async () => {
  globalThis.fetch = okFetch();
  jsi.keypairStatus.mockResolvedValue({
    id: ADDRESS,
    handle: 'sam-secret-handle',
  });
  jsi.buildNotifyRegisterRequest.mockResolvedValue(
    builtBody('secret-token', 'sandbox', BUNDLE_ID),
  );
  const spies = (['log', 'info', 'debug', 'warn', 'error'] as const).map(m =>
    jest.spyOn(console, m).mockImplementation(() => undefined),
  );
  await registerPushToken('secret-token');
  await syncPushRegistration('secret-token-2');
  expect(globalThis.fetch).toHaveBeenCalled();
  const logged = JSON.stringify(spies.map(spy => spy.mock.calls));
  spies.forEach(spy => spy.mockRestore());
  expect(logged).not.toContain('secret');
  expect(logged).not.toContain('the-sig');
});
