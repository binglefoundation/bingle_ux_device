import {
  appAccountTokenFor,
  attestationChallenge,
  registrationClientData,
} from '../src/registration/ios/evidence';

// These must match the registration service (registration_service) byte for byte; the values below
// are the service's own test vectors (service/tests/apple/verifier.test.ts).
describe('iOS registration evidence', () => {
  it('derives the appAccountToken the service expects', () => {
    expect(
      appAccountTokenFor(
        'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ',
      ),
    ).toBe('5c6f2732-fc50-8b77-9634-b92f95d054b7');
  });

  it('derives a version 8 UUID per address', () => {
    const token = appAccountTokenFor('ADDRESS-A');
    expect(token).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(appAccountTokenFor('ADDRESS-B')).not.toBe(token);
  });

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
