// Assembles the iOS evidence for one registration request (issue #90): the signed AppTransaction,
// an App Attest assertion bound to the address, handle and appTransactionID, and the purchase's
// signed Transaction when there is one. The onboarding flow (#89) posts it to the registration
// service with the address and handle.
import { AppAttestDevice, appAttestKeyFile, pagopaAppAttest } from './appAttest';
import {
  type IosEvidence,
  type RegistrationBinding,
  registrationClientData,
} from './evidence';
import {
  type RegistrationPurchase,
  RegistrationStoreKit,
  reactNativeIap,
} from './storeKit';

export class IosRegistrationEvidence {
  readonly #attest: AppAttestDevice;
  readonly #storeKit: RegistrationStoreKit;

  constructor(attest: AppAttestDevice, storeKit: RegistrationStoreKit) {
    this.#attest = attest;
    this.#storeKit = storeKit;
  }

  // `purchase` is the paid (or TestFlight) registration's purchase; omit it for an invite
  // registration, or for beta without a paywall.
  async collect(
    binding: RegistrationBinding,
    purchase?: RegistrationPurchase,
  ): Promise<IosEvidence> {
    const appTransaction = await this.#storeKit.appTransaction();
    const appAttest = await this.#attest.evidence(
      registrationClientData(binding, appTransaction.appTransactionId),
    );
    return {
      app_attest: appAttest,
      app_transaction: appTransaction.jws,
      ...(purchase === undefined
        ? {}
        : { transaction: purchase.transactionJws }),
    };
  }
}

// The app's instances over the real native modules.
export const createIosRegistration = (): {
  readonly storeKit: RegistrationStoreKit;
  readonly evidence: IosRegistrationEvidence;
} => {
  const storeKit = new RegistrationStoreKit(reactNativeIap);
  return {
    storeKit,
    evidence: new IosRegistrationEvidence(
      new AppAttestDevice(pagopaAppAttest, appAttestKeyFile()),
      storeKit,
    ),
  };
};
