import { BingleJsi } from 'react-native-bingle-jsi';
import { client } from '../src/api/client';
import { JsiOnboardingAccount } from '../src/onboarding/jsiAccount';

const native = jest.mocked(BingleJsi);

describe('JsiOnboardingAccount', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates the account and signs groups through the native core', async () => {
    native.signRegistrationGroup.mockResolvedValueOnce(['s1']);
    native.signRecoveryGroup.mockResolvedValueOnce(['r1']);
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
    expect(native.signRegistrationGroup).toHaveBeenCalledWith(
      ['t0', 't1'],
      [1],
      'Fred',
    );
    await expect(account.beginRecovery()).resolves.toBe('MOCK_RECOVERY_ID');
    await expect(account.signRecovery(group, 'Fred2')).resolves.toEqual(['r1']);
    expect(native.signRecoveryGroup).toHaveBeenCalledWith(
      ['t0', 't1'],
      [1],
      'Fred2',
    );
    await account.completeRecovery();
    expect(native.completeRecoveryKeypair).toHaveBeenCalled();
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
