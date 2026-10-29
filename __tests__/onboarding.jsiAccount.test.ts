import { BingleJsi } from 'react-native-bingle-jsi';
import { client } from '../src/api/client';
import { JsiOnboardingAccount } from '../src/onboarding/jsiAccount';

const RECOVERY_KEYPAIR = { id: 'RECOVERY_ADDRESS', passphrase: 'r' };

const COSIGN = {
  signRegistrationGroup: jest.fn(async () => ['s1']),
  beginRecoveryKeypair: jest.fn(async () => RECOVERY_KEYPAIR),
  signRecoveryGroup: jest.fn(async () => ['r1']),
  completeRecoveryKeypair: jest.fn(async () => RECOVERY_KEYPAIR),
};

const native = BingleJsi as unknown as Record<string, unknown>;

const withCosign = () => Object.assign(native, COSIGN);

const withoutCosign = () => {
  Object.keys(COSIGN).forEach(name => {
    delete native[name];
  });
};

describe('JsiOnboardingAccount', () => {
  afterEach(() => {
    withoutCosign();
    jest.restoreAllMocks();
  });

  it('is unavailable until the native core has the #344 methods', async () => {
    withoutCosign();
    const account = new JsiOnboardingAccount();
    expect(account.available()).toBe(false);
    await expect(account.createAccount()).rejects.toThrow(
      'This build cannot create accounts',
    );
    withCosign();
    expect(account.available()).toBe(true);
  });

  it('creates the account and signs groups through the native core', async () => {
    withCosign();
    const generate = jest
      .spyOn(client, 'generateKeypair')
      .mockResolvedValueOnce(undefined);
    jest
      .spyOn(client, 'getKeypairStatus')
      .mockResolvedValueOnce({ status: 'UNFUNDED', address: 'NEW_ADDRESS' });
    const account = new JsiOnboardingAccount();
    await expect(account.createAccount()).resolves.toBe('NEW_ADDRESS');
    expect(generate).toHaveBeenCalled();
    const group = {
      registration_id: 'id',
      transactions: ['t0', 't1'],
      sign_indexes: [1],
    };
    await expect(account.signRegistration(group, 'Fred')).resolves.toEqual([
      's1',
    ]);
    expect(COSIGN.signRegistrationGroup).toHaveBeenCalledWith(
      ['t0', 't1'],
      [1],
      'Fred',
    );
    await expect(account.beginRecovery()).resolves.toBe('RECOVERY_ADDRESS');
    await expect(account.signRecovery(group, 'Fred2')).resolves.toEqual(['r1']);
    expect(COSIGN.signRecoveryGroup).toHaveBeenCalledWith(
      ['t0', 't1'],
      [1],
      'Fred2',
    );
    await account.completeRecovery();
    expect(COSIGN.completeRecoveryKeypair).toHaveBeenCalled();
  });

  it('reports no account only when the status says there is none', async () => {
    const account = new JsiOnboardingAccount();
    const status = jest.spyOn(client, 'getKeypairStatus');
    status.mockResolvedValueOnce({ status: 'None' });
    await expect(account.currentAddress()).resolves.toBeNull();
    status.mockResolvedValueOnce({ status: 'UNFUNDED', address: 'ADDR' });
    await expect(account.currentAddress()).resolves.toBe('ADDR');
    // Unknown (no blockchain): never "no account", which would replace it.
    status.mockResolvedValueOnce({ status: 'NO_BLOCKCHAIN' });
    await expect(account.currentAddress()).rejects.toThrow('unavailable');
  });

  it('reads the recovery phrase from the exported key', async () => {
    jest
      .spyOn(client, 'getExportedKey')
      .mockResolvedValueOnce({ id: 'ADDR', passphrase: 'one two' });
    await expect(new JsiOnboardingAccount().recoveryPhrase()).resolves.toBe(
      'one two',
    );
  });
});
