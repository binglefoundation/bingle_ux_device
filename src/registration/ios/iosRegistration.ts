// Assembles the iOS evidence for one registration request (issue bingle_ux_rn#90): the signed AppTransaction,
// and an App Attest assertion bound to the address, handle and appTransactionID. The onboarding
// flow (bingle_ux_rn#89) posts it to the registration service with the address and handle.
import { AppAttestDevice, appAttestKeyFile, pagopaAppAttest } from './appAttest';
import {
  AppTransactionSource,
  reactNativeIap,
} from './appTransaction';
import {
  type IosEvidence,
  type RegistrationBinding,
  registrationClientData,
} from './evidence';

export class IosRegistrationEvidence {
  readonly #attest: AppAttestDevice;
  readonly #appTransaction: AppTransactionSource;

  constructor(attest: AppAttestDevice, appTransaction: AppTransactionSource) {
    this.#attest = attest;
    this.#appTransaction = appTransaction;
  }

  // Whether App Attest works here: false on the Simulator and unsupported devices.
  isSupported(): Promise<boolean> {
    return this.#attest.isSupported();
  }

  // The install's App Store environment (`Production` or `Sandbox`).
  async environment(): Promise<string> {
    return (await this.#appTransaction.current()).environment;
  }

  async collect(binding: RegistrationBinding): Promise<IosEvidence> {
    const appTransaction = await this.#appTransaction.current();
    const appAttest = await this.#attest.evidence(
      registrationClientData(binding, appTransaction.appTransactionId),
    );
    return {
      app_attest: appAttest,
      app_transaction: appTransaction.jws,
    };
  }
}

// The app's instance over the real native modules.
export const createIosRegistration = (): IosRegistrationEvidence =>
  new IosRegistrationEvidence(
    new AppAttestDevice(pagopaAppAttest, appAttestKeyFile()),
    new AppTransactionSource(reactNativeIap),
  );
