// The iOS side of onboarding (bingle_ux_rn#89): App Attest and the AppTransaction (bingle_ux_rn#90, bingle_ux_rn#113). iOS is a paid
// app with no in-app purchase (bingle_ux_rn#86), so there is no paywall and no invite referrer.
import { AppAttestUnsupportedError } from '../registration/ios/appAttest';
import { StoreKitError } from '../registration/ios/appTransaction';
import type { IosRegistrationEvidence } from '../registration/ios/iosRegistration';
import {
  IntegrityError,
  type RegistrationBinding,
  type RegistrationPlatform,
} from './ports';

export class IosPlatform implements RegistrationPlatform {
  readonly platform = 'ios' as const;
  readonly paywall = null;
  readonly #evidence: IosRegistrationEvidence;

  constructor(evidence: IosRegistrationEvidence) {
    this.#evidence = evidence;
  }

  integrityAvailable(): Promise<boolean> {
    return this.#evidence.isSupported();
  }

  // TestFlight and App Review installs run in the App Store sandbox: their registrations are beta
  // registrations, whose backup is mandatory. If the environment can't be read, backup is
  // mandatory too.
  async betaInstall(): Promise<boolean> {
    try {
      return (await this.#evidence.environment()) !== 'Production';
    } catch {
      return true;
    }
  }

  async evidence(binding: RegistrationBinding): Promise<object> {
    try {
      return await this.#evidence.collect(binding);
    } catch (error) {
      if (
        error instanceof AppAttestUnsupportedError ||
        (error instanceof StoreKitError && error.code === 'no-app-transaction')
      ) {
        throw new IntegrityError(error.message);
      }
      throw error;
    }
  }

  async referrerInvite(): Promise<string | null> {
    return null;
  }
}
