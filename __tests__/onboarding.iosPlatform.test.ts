import { AppAttestUnsupportedError } from '../src/registration/ios/appAttest';
import { StoreKitError } from '../src/registration/ios/appTransaction';
import type { IosRegistrationEvidence } from '../src/registration/ios/iosRegistration';
import { IosPlatform } from '../src/onboarding/iosPlatform';
import { IntegrityError } from '../src/onboarding/ports';

const fakeEvidence = (environment = 'Production') => ({
  isSupported: jest.fn(async () => true),
  environment: jest.fn(async () => environment),
  collect: jest.fn(async () => ({ app_transaction: 'jws' })),
});

const platform = (evidence: ReturnType<typeof fakeEvidence>) =>
  new IosPlatform(evidence as unknown as IosRegistrationEvidence);

describe('IosPlatform', () => {
  it('has no paywall and no invite referrer', async () => {
    const ios = platform(fakeEvidence());
    expect(ios.platform).toBe('ios');
    expect(ios.paywall).toBeNull();
    await expect(ios.referrerInvite()).resolves.toBeNull();
  });

  it('reports integrity from App Attest support (false on the Simulator)', async () => {
    const evidence = fakeEvidence();
    evidence.isSupported.mockResolvedValueOnce(false);
    await expect(platform(evidence).integrityAvailable()).resolves.toBe(false);
  });

  it('treats a sandbox (TestFlight) install as beta, and production as not', async () => {
    await expect(platform(fakeEvidence('Sandbox')).betaInstall()).resolves.toBe(
      true,
    );
    await expect(
      platform(fakeEvidence('Production')).betaInstall(),
    ).resolves.toBe(false);
  });

  it('treats an unreadable environment as beta, so backup stays mandatory', async () => {
    const evidence = fakeEvidence();
    evidence.environment.mockRejectedValueOnce(new Error('no store'));
    await expect(platform(evidence).betaInstall()).resolves.toBe(true);
  });

  it('turns unsupported App Attest or a missing AppTransaction into an integrity failure', async () => {
    const evidence = fakeEvidence();
    evidence.collect
      .mockRejectedValueOnce(new AppAttestUnsupportedError())
      .mockRejectedValueOnce(new StoreKitError('no-app-transaction', 'none'));
    const ios = platform(evidence);
    const binding = { address: 'ADDR', handle: 'fred' };
    await expect(ios.evidence(binding)).rejects.toBeInstanceOf(IntegrityError);
    await expect(ios.evidence(binding)).rejects.toBeInstanceOf(IntegrityError);
  });

  it('passes other failures through, to be retried', async () => {
    const evidence = fakeEvidence();
    evidence.collect.mockRejectedValueOnce(
      new StoreKitError('not-connected', 'The App Store is not available'),
    );
    await expect(
      platform(evidence).evidence({ address: 'ADDR', handle: 'fred' }),
    ).rejects.toMatchObject({ code: 'not-connected' });
  });
});
