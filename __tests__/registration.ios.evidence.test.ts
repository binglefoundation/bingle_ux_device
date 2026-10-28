import {
  attestationChallenge,
  registrationClientData,
} from '../src/registration/ios/evidence';

// These must match the registration service (registration_service) byte for byte; the values below
// are the service's own test vectors (service/tests/apple/verifier.test.ts).
describe('iOS registration evidence', () => {
  it('builds the attestation challenge from the key ID', () => {
    expect(attestationChallenge('a2V5LWlk')).toBe(
      'bingle-app-attest:v1:a2V5LWlk',
    );
  });

  it('binds the assertion to the address, the handle as sent and the appTransactionID', () => {
    expect(
      registrationClientData(
        { address: 'ADDRESS', handle: 'Fred' },
        '2000000123',
      ),
    ).toBe('bingle-registration:v1\nADDRESS\nFred\n2000000123');
  });
});
