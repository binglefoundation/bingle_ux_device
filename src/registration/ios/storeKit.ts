// StoreKit 2 for registration (issue #90), through react-native-iap: the registration product, a
// purchase bound to the new address by its appAccountToken, the signed AppTransaction, and
// finishing a purchase only once the registration service reports `finish_purchase`.
import {
  type Product,
  type Purchase,
  type PurchaseError,
  ErrorCode,
  fetchProducts,
  finishTransaction,
  getPendingTransactionsIOS,
  initConnection,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  verifyAppOwnership,
} from 'react-native-iap';
import { appAccountTokenFor } from './evidence';

// The consumable registration product, as configured in App Store Connect (#92) and in the
// registration service's `product_allow_list`.
export const IOS_REGISTRATION_PRODUCT_ID = 'bingle.registration';

// The react-native-iap calls used, so tests can substitute them.
export interface StoreKitNative {
  initConnection: typeof initConnection;
  fetchProducts: typeof fetchProducts;
  requestPurchase: typeof requestPurchase;
  purchaseUpdatedListener: typeof purchaseUpdatedListener;
  purchaseErrorListener: typeof purchaseErrorListener;
  finishTransaction: typeof finishTransaction;
  getPendingTransactionsIOS: typeof getPendingTransactionsIOS;
  verifyAppOwnership: typeof verifyAppOwnership;
}

export const reactNativeIap: StoreKitNative = {
  initConnection,
  fetchProducts,
  requestPurchase,
  purchaseUpdatedListener,
  purchaseErrorListener,
  finishTransaction,
  getPendingTransactionsIOS,
  verifyAppOwnership,
};

// A registration purchase: its signed Transaction (JWS) for the evidence, and the address its
// appAccountToken binds it to (known only for a purchase made in this session, or matched to a
// stored address when resuming).
export interface RegistrationPurchase {
  readonly purchase: Purchase;
  readonly transactionJws: string;
  readonly appAccountToken: string | null;
}

export interface SignedAppTransaction {
  readonly jws: string;
  readonly appTransactionId: string;
}

export type PurchaseOutcome =
  | { readonly status: 'purchased'; readonly purchase: RegistrationPurchase }
  // Ask to Buy, or a payment that needs more action: StoreKit delivers it later, as an unfinished
  // transaction on a later launch.
  | { readonly status: 'pending' }
  | { readonly status: 'cancelled' };

export class StoreKitError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'StoreKitError';
    this.code = code;
  }
}

const isPending = (error: PurchaseError): boolean =>
  error.code === ErrorCode.Pending || error.code === ErrorCode.DeferredPayment;

const asRegistrationPurchase = (purchase: Purchase): RegistrationPurchase => {
  // react-native-iap falls back to the bare transaction ID when StoreKit gives no JWS.
  const transactionJws = purchase.purchaseToken;
  if (
    typeof transactionJws !== 'string' ||
    transactionJws.split('.').length !== 3
  ) {
    throw new StoreKitError(
      'missing-jws',
      'The purchase has no signed transaction',
    );
  }
  const token =
    'appAccountToken' in purchase ? purchase.appAccountToken : undefined;
  return {
    purchase,
    transactionJws,
    appAccountToken: typeof token === 'string' ? token.toLowerCase() : null,
  };
};

export class RegistrationStoreKit {
  readonly #native: StoreKitNative;
  readonly #productId: string;
  #connected: Promise<void> | null = null;

  constructor(native: StoreKitNative, productId = IOS_REGISTRATION_PRODUCT_ID) {
    this.#native = native;
    this.#productId = productId;
  }

  // The registration product, for the paywall's store-localised price (`displayPrice`).
  async product(): Promise<Product> {
    await this.#connect();
    const products = await this.#native.fetchProducts({
      skus: [this.#productId],
      type: 'in-app',
    });
    const product = (products ?? []).find(
      candidate => 'id' in candidate && candidate.id === this.#productId,
    );
    if (product === undefined) {
      throw new StoreKitError(
        'product-unavailable',
        'The registration product is not available',
      );
    }
    return product as Product;
  }

  // The install's AppTransaction: its signed form (JWS) for the evidence's `app_transaction`, and
  // its appTransactionID, which the evidence's assertion binds to.
  async appTransaction(): Promise<SignedAppTransaction> {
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
    return { jws, appTransactionId };
  }

  // Buys the registration for `address`. The transaction is left unfinished: call `finish` only
  // once the registration service reports `finish_purchase`.
  async purchase(address: string): Promise<PurchaseOutcome> {
    await this.#connect();
    const appAccountToken = appAccountTokenFor(address);
    return new Promise<PurchaseOutcome>((resolve, reject) => {
      let settled = false;
      const subscriptions: Array<{ remove(): void }> = [];
      const settle = (run: () => void) => {
        if (!settled) {
          settled = true;
          subscriptions.forEach(subscription => subscription.remove());
          run();
        }
      };
      const onPurchase = (purchase: Purchase) => {
        if (purchase.productId !== this.#productId) {
          return;
        }
        if (purchase.purchaseState === 'pending') {
          settle(() => resolve({ status: 'pending' }));
          return;
        }
        settle(() => {
          try {
            resolve({
              status: 'purchased',
              purchase: asRegistrationPurchase(purchase),
            });
          } catch (error) {
            reject(error);
          }
        });
      };
      subscriptions.push(this.#native.purchaseUpdatedListener(onPurchase));
      subscriptions.push(
        this.#native.purchaseErrorListener(error => {
          if (error.productId != null && error.productId !== this.#productId) {
            return;
          }
          settle(() => {
            if (error.code === ErrorCode.UserCancelled) {
              resolve({ status: 'cancelled' });
            } else if (isPending(error)) {
              resolve({ status: 'pending' });
            } else {
              reject(new StoreKitError(String(error.code), error.message));
            }
          });
        }),
      );
      this.#native
        .requestPurchase({
          request: { apple: { sku: this.#productId, appAccountToken } },
          type: 'in-app',
        })
        .then(result => {
          const purchase = Array.isArray(result) ? result[0] : result;
          if (purchase != null) {
            onPurchase(purchase);
          }
        })
        .catch((error: unknown) =>
          settle(() =>
            reject(
              error instanceof Error
                ? error
                : new StoreKitError('purchase-failed', String(error)),
            ),
          ),
        );
    });
  }

  // Registration purchases StoreKit still holds unfinished: bought but never registered (the app
  // was closed, the network failed, or an Ask to Buy was approved later). Onboarding resumes the
  // registration for the one whose appAccountToken matches the stored address.
  async unfinished(): Promise<RegistrationPurchase[]> {
    await this.#connect();
    const pending = await this.#native.getPendingTransactionsIOS();
    return pending
      .filter(
        purchase =>
          purchase.productId === this.#productId &&
          purchase.purchaseState === 'purchased',
      )
      .map(asRegistrationPurchase);
  }

  // Finishes a registration purchase, after the service reports `finish_purchase`.
  async finish(purchase: RegistrationPurchase): Promise<void> {
    await this.#connect();
    await this.#native.finishTransaction({
      purchase: purchase.purchase,
      isConsumable: true,
    });
  }

  // The purchase among `purchases` bound to `address`, if any.
  static forAddress(
    purchases: readonly RegistrationPurchase[],
    address: string,
  ): RegistrationPurchase | undefined {
    const token = appAccountTokenFor(address);
    return purchases.find(purchase => purchase.appAccountToken === token);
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
