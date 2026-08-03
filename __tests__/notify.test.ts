import { BingleJsi } from 'react-native-bingle-jsi';

// The gateway URL + APNs env now come from the bundled alerts config; mock it so
// these tests don't depend on RNFS reading a bundled alerts.json.
const GATEWAY_URL = 'https://gw.test.example';
jest.mock('../src/api/alertsConfig', () => ({
  loadAlertsConfig: jest.fn(async () => ({
    notifyGatewayUrl: 'https://gw.test.example',
    env: 'sandbox',
    notifyOnGiveup: true,
  })),
}));

import {
  registerPushToken,
  syncPushRegistration,
  NotifyRegisterError,
} from '../src/api/notify';

// Bridge methods come from the shared jest.setup mock; overridden per-test.
const jsi = BingleJsi as unknown as {
  signNotifyEnvelope: jest.Mock;
  keypairStatus: jest.Mock;
  setString: jest.Mock;
  getString: jest.Mock;
};

const okFetch = () =>
  jest.fn(async () => ({ ok: true, status: 200 })) as unknown as typeof fetch;

describe('notify push registration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jsi.signNotifyEnvelope = jest.fn(async () => 'the-sig');
    jsi.keypairStatus = jest.fn(async () => ({ handle: 'alice' }));
    jsi.setString = jest.fn(async () => undefined);
    jsi.getString = jest.fn(async () => null);
    globalThis.fetch = okFetch();
  });

  it('signs via signNotifyEnvelope and POSTs the assembled body', async () => {
    await registerPushToken('device-tok', 'sandbox');

    // route/iss/audience/token/env are exact; nonce/exp are generated.
    expect(jsi.signNotifyEnvelope).toHaveBeenCalledWith(
      'register',
      'alice',
      '',
      'device-tok',
      'sandbox',
      expect.any(String),
      expect.any(Number),
    );
    const signArgs = jsi.signNotifyEnvelope.mock.calls[0];
    const [, , , , , nonce, exp] = signArgs;

    const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe(`${GATEWAY_URL}/register`);
    expect(init.method).toBe('POST');
    // The POSTed body carries the same nonce/exp that were signed, plus the sig.
    expect(JSON.parse(init.body)).toEqual({
      iss: 'alice',
      token: 'device-tok',
      env: 'sandbox',
      nonce,
      exp,
      sig: 'the-sig',
    });
    expect(jsi.setString).toHaveBeenCalledWith(
      'notify.lastRegisteredToken',
      'device-tok',
    );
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
    expect(jsi.setString).not.toHaveBeenCalled();
  });

  it('skips re-registration when the token is unchanged', async () => {
    jsi.getString = jest.fn(async () => 'device-tok');

    const didRegister = await syncPushRegistration('device-tok');

    expect(didRegister).toBe(false);
    expect(jsi.signNotifyEnvelope).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('re-registers when the APNs token rotates', async () => {
    jsi.getString = jest.fn(async () => 'old-tok');

    const didRegister = await syncPushRegistration('new-tok');

    expect(didRegister).toBe(true);
    expect(jsi.signNotifyEnvelope).toHaveBeenCalledWith(
      'register',
      'alice',
      '',
      'new-tok',
      'sandbox',
      expect.any(String),
      expect.any(Number),
    );
  });
});
