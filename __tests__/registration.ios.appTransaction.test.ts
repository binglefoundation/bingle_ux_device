import {
  AppTransactionSource,
  type StoreKitNative,
} from '../src/registration/ios/appTransaction';

const fakeNative = () => {
  const native = {
    initConnection: jest.fn(async () => true),
    verifyAppOwnership: jest.fn(async () => ({
      status: 'unknown',
      storeId: 'apple',
      signedAppTransactionIOS: 'app.transaction.jws',
      appTransactionIOS: {
        appTransactionId: '704152000000123',
        environment: 'Sandbox',
      },
    })),
  };
  return native as unknown as StoreKitNative & typeof native;
};

describe('AppTransactionSource', () => {
  it('returns the signed AppTransaction, its appTransactionID and environment', async () => {
    const native = fakeNative();
    await expect(new AppTransactionSource(native).current()).resolves.toEqual({
      jws: 'app.transaction.jws',
      appTransactionId: '704152000000123',
      environment: 'Sandbox',
    });
  });

  it('refuses when the App Store has no AppTransaction', async () => {
    const native = fakeNative();
    native.verifyAppOwnership.mockResolvedValueOnce({
      status: 'unknown',
      storeId: 'apple',
      signedAppTransactionIOS: null,
      appTransactionIOS: null,
    } as never);
    await expect(
      new AppTransactionSource(native).current(),
    ).rejects.toMatchObject({ code: 'no-app-transaction' });
  });

  it('connects once, and retries a failed connection', async () => {
    const native = fakeNative();
    native.initConnection.mockResolvedValueOnce(false);
    const source = new AppTransactionSource(native);
    await expect(source.current()).rejects.toMatchObject({
      code: 'not-connected',
    });
    await source.current();
    await source.current();
    expect(native.initConnection).toHaveBeenCalledTimes(2);
  });
});
