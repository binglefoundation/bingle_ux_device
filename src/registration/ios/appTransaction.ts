// The install's signed AppTransaction (issue bingle_ux_rn#90), through react-native-iap's StoreKit 2 bridge.
// Bingle on iOS is a paid app with no in-app purchase (binglefoundation/bingle_ux_rn#86): the
// AppTransaction is the App Store's signed record of the download, and its appTransactionID limits
// each Apple Account to one registration.
import { initConnection, verifyAppOwnership } from 'react-native-iap';

// The react-native-iap calls used, so tests can substitute them.
export interface StoreKitNative {
  initConnection: typeof initConnection;
  verifyAppOwnership: typeof verifyAppOwnership;
}

export const reactNativeIap: StoreKitNative = {
  initConnection,
  verifyAppOwnership,
};

export interface SignedAppTransaction {
  readonly jws: string;
  readonly appTransactionId: string;
  // The App Store environment: `Production`, or `Sandbox` for TestFlight, App Review and
  // development builds.
  readonly environment: string;
}

export class StoreKitError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'StoreKitError';
    this.code = code;
  }
}

export class AppTransactionSource {
  readonly #native: StoreKitNative;
  #connected: Promise<void> | null = null;

  constructor(native: StoreKitNative) {
    this.#native = native;
  }

  // The install's AppTransaction: its signed form (JWS) for the evidence's `app_transaction`, and
  // its appTransactionID, which the evidence's assertion binds to.
  async current(): Promise<SignedAppTransaction> {
    await this.#connect();
    const ownership = await this.#native.verifyAppOwnership({});
    const jws = ownership.signedAppTransactionIOS;
    const appTransactionId = ownership.appTransactionIOS?.appTransactionId;
    if (
      typeof jws !== 'string' ||
      jws.length === 0 ||
      typeof appTransactionId !== 'string' ||
      appTransactionId.length === 0
    ) {
      throw new StoreKitError(
        'no-app-transaction',
        'The App Store has no record of this app install',
      );
    }
    return {
      jws,
      appTransactionId,
      environment: ownership.appTransactionIOS?.environment ?? '',
    };
  }

  #connect(): Promise<void> {
    if (this.#connected === null) {
      this.#connected = this.#native.initConnection().then(connected => {
        if (!connected) {
          this.#connected = null;
          throw new StoreKitError(
            'not-connected',
            'The App Store is not available',
          );
        }
      });
      this.#connected.catch(() => {
        this.#connected = null;
      });
    }
    return this.#connected;
  }
}
