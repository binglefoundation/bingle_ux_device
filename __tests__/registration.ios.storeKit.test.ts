import type { Purchase, PurchaseError } from 'react-native-iap';
import { appAccountTokenFor } from '../src/registration/ios/evidence';
import {
  IOS_REGISTRATION_PRODUCT_ID,
  RegistrationStoreKit,
  type StoreKitNative,
  StoreKitError,
} from '../src/registration/ios/storeKit';

const ADDRESS = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAY5HFKQ';

const purchase = (overrides: Partial<Record<string, unknown>> = {}): Purchase =>
  ({
    id: '2000000987654321',
    productId: IOS_REGISTRATION_PRODUCT_ID,
    purchaseState: 'purchased',
    purchaseToken: 'header.payload.signature',
    appAccountToken: appAccountTokenFor(ADDRESS),
    platform: 'ios',
    store: 'apple',
    quantity: 1,
    isAutoRenewing: false,
    transactionDate: 0,
    ...overrides,
  }) as unknown as Purchase;

// A scripted react-native-iap: listeners are captured so a test can deliver purchase events.
const fakeNative = () => {
  const updated: Array<(p: Purchase) => void> = [];
  const errors: Array<(e: PurchaseError) => void> = [];
  const removed = { count: 0 };
  const subscription = () => ({
    remove: () => {
      removed.count += 1;
    },
  });
  const native = {
    initConnection: jest.fn(async () => true),
    fetchProducts: jest.fn(async () => [
      { id: IOS_REGISTRATION_PRODUCT_ID, displayPrice: '£4.99' },
    ]),
    requestPurchase: jest.fn(async () => null),
    purchaseUpdatedListener: jest.fn((listener: (p: Purchase) => void) => {
      updated.push(listener);
      return subscription();
    }),
    purchaseErrorListener: jest.fn((listener: (e: PurchaseError) => void) => {
      errors.push(listener);
      return subscription();
    }),
    finishTransaction: jest.fn(async () => undefined),
    getPendingTransactionsIOS: jest.fn(async () => [] as Purchase[]),
    verifyAppOwnership: jest.fn(async () => ({
      status: 'unknown',
      storeId: 'apple',
      signedAppTransactionIOS: 'app.transaction.jws',
      appTransactionIOS: { appTransactionId: '704152000000123' },
    })),
  };
  return {
    native: native as unknown as StoreKitNative & typeof native,
    deliver: (p: Purchase) => updated.forEach(listener => listener(p)),
    fail: (e: PurchaseError) => errors.forEach(listener => listener(e)),
    removed,
  };
};

const flush = () => new Promise<void>(resolve => setImmediate(() => resolve()));

describe('RegistrationStoreKit', () => {
  it('fetches the registration product for its store price', async () => {
    const { native } = fakeNative();
    const product = await new RegistrationStoreKit(native).product();
    expect(product).toMatchObject({ displayPrice: '£4.99' });
    expect(native.fetchProducts).toHaveBeenCalledWith({
      skus: [IOS_REGISTRATION_PRODUCT_ID],
      type: 'in-app',
    });
  });

  it('reports an unavailable product', async () => {
    const { native } = fakeNative();
    native.fetchProducts.mockResolvedValueOnce([]);
    await expect(
      new RegistrationStoreKit(native).product(),
    ).rejects.toMatchObject({
      code: 'product-unavailable',
    });
  });

  it('returns the signed AppTransaction and its appTransactionID', async () => {
    const { native } = fakeNative();
    await expect(
      new RegistrationStoreKit(native).appTransaction(),
    ).resolves.toEqual({
      jws: 'app.transaction.jws',
      appTransactionId: '704152000000123',
    });
  });

  it('refuses when the App Store has no AppTransaction', async () => {
    const { native } = fakeNative();
    native.verifyAppOwnership.mockResolvedValueOnce({
      status: 'unknown',
      storeId: 'apple',
      signedAppTransactionIOS: null,
      appTransactionIOS: null,
    } as never);
    await expect(
      new RegistrationStoreKit(native).appTransaction(),
    ).rejects.toMatchObject({ code: 'no-app-transaction' });
  });

  it('buys with the appAccountToken derived from the address and leaves it unfinished', async () => {
    const { native, deliver, removed } = fakeNative();
    const store = new RegistrationStoreKit(native);
    const outcome = store.purchase(ADDRESS);
    await flush();
    expect(native.requestPurchase).toHaveBeenCalledWith({
      request: {
        apple: {
          sku: IOS_REGISTRATION_PRODUCT_ID,
          appAccountToken: '5c6f2732-fc50-8b77-9634-b92f95d054b7',
        },
      },
      type: 'in-app',
    });
    deliver(purchase());
    await expect(outcome).resolves.toMatchObject({
      status: 'purchased',
      purchase: {
        transactionJws: 'header.payload.signature',
        appAccountToken: '5c6f2732-fc50-8b77-9634-b92f95d054b7',
      },
    });
    expect(native.finishTransaction).not.toHaveBeenCalled();
    expect(removed.count).toBe(2);
  });

  it('takes the purchase from requestPurchase when it resolves with one', async () => {
    const { native } = fakeNative();
    native.requestPurchase.mockResolvedValueOnce(purchase() as never);
    await expect(
      new RegistrationStoreKit(native).purchase(ADDRESS),
    ).resolves.toMatchObject({ status: 'purchased' });
  });

  it('ignores events for other products', async () => {
    const { native, deliver } = fakeNative();
    const outcome = new RegistrationStoreKit(native).purchase(ADDRESS);
    await flush();
    deliver(purchase({ productId: 'other' }));
    deliver(purchase());
    await expect(outcome).resolves.toMatchObject({ status: 'purchased' });
  });

  it('reports a cancelled sheet', async () => {
    const { native, fail } = fakeNative();
    const outcome = new RegistrationStoreKit(native).purchase(ADDRESS);
    await flush();
    fail({ code: 'user-cancelled', message: 'cancelled' } as PurchaseError);
    await expect(outcome).resolves.toEqual({ status: 'cancelled' });
  });

  it('reports a pending purchase (Ask to Buy)', async () => {
    const { native, deliver } = fakeNative();
    const outcome = new RegistrationStoreKit(native).purchase(ADDRESS);
    await flush();
    deliver(purchase({ purchaseState: 'pending' }));
    await expect(outcome).resolves.toEqual({ status: 'pending' });
  });

  it('reports a deferred payment error as pending', async () => {
    const { native, fail } = fakeNative();
    const outcome = new RegistrationStoreKit(native).purchase(ADDRESS);
    await flush();
    fail({ code: 'deferred-payment', message: 'deferred' } as PurchaseError);
    await expect(outcome).resolves.toEqual({ status: 'pending' });
  });

  it('rejects other purchase errors', async () => {
    const { native, fail } = fakeNative();
    const outcome = new RegistrationStoreKit(native).purchase(ADDRESS);
    await flush();
    fail({ code: 'network-error', message: 'offline' } as PurchaseError);
    await expect(outcome).rejects.toBeInstanceOf(StoreKitError);
  });

  it('rejects a purchase without a signed transaction', async () => {
    const { native, deliver } = fakeNative();
    const outcome = new RegistrationStoreKit(native).purchase(ADDRESS);
    await flush();
    deliver(purchase({ purchaseToken: null }));
    await expect(outcome).rejects.toMatchObject({ code: 'missing-jws' });
  });

  it('rejects a purchase whose token is the bare transaction ID', async () => {
    const { native, deliver } = fakeNative();
    const outcome = new RegistrationStoreKit(native).purchase(ADDRESS);
    await flush();
    deliver(purchase({ purchaseToken: '2000000987654321' }));
    await expect(outcome).rejects.toMatchObject({ code: 'missing-jws' });
  });

  it('lists unfinished registration purchases and matches one to the stored address', async () => {
    const { native } = fakeNative();
    native.getPendingTransactionsIOS.mockResolvedValueOnce([
      purchase({ id: 'other-product', productId: 'other' }),
      purchase({ id: 'still-pending', purchaseState: 'pending' }),
      purchase({
        id: 'someone-else',
        appAccountToken: appAccountTokenFor('OTHER'),
      }),
      purchase({ id: 'mine' }),
    ]);
    const unfinished = await new RegistrationStoreKit(native).unfinished();
    expect(unfinished.map(p => p.purchase.id)).toEqual([
      'someone-else',
      'mine',
    ]);
    expect(
      RegistrationStoreKit.forAddress(unfinished, ADDRESS)?.purchase.id,
    ).toBe('mine');
    expect(
      RegistrationStoreKit.forAddress(unfinished, 'NOBODY'),
    ).toBeUndefined();
  });

  it('finishes a purchase as a consumable', async () => {
    const { native } = fakeNative();
    const store = new RegistrationStoreKit(native);
    const p = purchase();
    await store.finish({
      purchase: p,
      transactionJws: 'jws',
      appAccountToken: null,
    });
    expect(native.finishTransaction).toHaveBeenCalledWith({
      purchase: p,
      isConsumable: true,
    });
  });

  it('connects once, and retries a failed connection', async () => {
    const { native } = fakeNative();
    native.initConnection.mockResolvedValueOnce(false);
    const store = new RegistrationStoreKit(native);
    await expect(store.product()).rejects.toMatchObject({
      code: 'not-connected',
    });
    await store.product();
    await store.appTransaction();
    expect(native.initConnection).toHaveBeenCalledTimes(2);
  });
});
