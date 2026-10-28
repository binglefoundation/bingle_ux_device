import type { AppAttestDevice } from '../src/registration/ios/appAttest';
import type { AppTransactionSource } from '../src/registration/ios/appTransaction';
import { IosRegistrationEvidence } from '../src/registration/ios/iosRegistration';

describe('IosRegistrationEvidence', () => {
  const attest = {
    evidence: jest.fn(async (clientData: string) => ({
      key_id: 'key',
      attestation: 'attestation',
      assertion: `assertion(${clientData})`,
    })),
  } as unknown as AppAttestDevice;
  const appTransaction = {
    current: jest.fn(async () => ({
      jws: 'app.transaction.jws',
      appTransactionId: '704152000000123',
    })),
  } as unknown as AppTransactionSource;

  it('builds the evidence: the AppTransaction and an assertion bound to it', async () => {
    const evidence = await new IosRegistrationEvidence(
      attest,
      appTransaction,
    ).collect({ address: 'ADDRESS', handle: 'Fred' });
    expect(evidence).toEqual({
      app_attest: {
        key_id: 'key',
        attestation: 'attestation',
        assertion:
          'assertion(bingle-registration:v1\nADDRESS\nFred\n704152000000123)',
      },
      app_transaction: 'app.transaction.jws',
    });
  });
});
