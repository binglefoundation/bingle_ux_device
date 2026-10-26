import type { AppAttestDevice } from '../src/registration/ios/appAttest';
import { IosRegistrationEvidence } from '../src/registration/ios/iosRegistration';
import type { RegistrationStoreKit } from '../src/registration/ios/storeKit';

describe('IosRegistrationEvidence', () => {
  const attest = {
    evidence: jest.fn(async (clientData: string) => ({
      key_id: 'key',
      attestation: 'attestation',
      assertion: `assertion(${clientData})`,
    })),
  } as unknown as AppAttestDevice;
  const storeKit = {
    appTransaction: jest.fn(async () => ({
      jws: 'app.transaction.jws',
      appTransactionId: '704152000000123',
    })),
  } as unknown as RegistrationStoreKit;

  it('builds paid evidence: AppTransaction, bound assertion and the purchase', async () => {
    const evidence = await new IosRegistrationEvidence(
      attest,
      storeKit,
    ).collect(
      { address: 'ADDRESS', handle: 'Fred' },
      {
        purchase: {} as never,
        transactionJws: 'purchase.jws',
        appAccountToken: null,
      },
    );
    expect(evidence).toEqual({
      app_attest: {
        key_id: 'key',
        attestation: 'attestation',
        assertion:
          'assertion(bingle-registration:v1\nADDRESS\nFred\n704152000000123)',
      },
      app_transaction: 'app.transaction.jws',
      transaction: 'purchase.jws',
    });
  });

  it('omits the transaction for an invite registration', async () => {
    const evidence = await new IosRegistrationEvidence(
      attest,
      storeKit,
    ).collect({
      address: 'ADDRESS',
      handle: 'Fred',
    });
    expect(evidence).not.toHaveProperty('transaction');
  });
});
