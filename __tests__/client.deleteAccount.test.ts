// Delete my account (issue bingle_ux_rn#45): the client calls the engine's deleteAccount
// (react-native-bingle-jsi 0.3.35, bingle_rust #100), clears the app's own
// unread state and icon badge, and initialises afresh on its next call, so the
// app re-enters first run.

describe('client.deleteAccount (issue bingle_ux_rn#45)', () => {
  const STATE_DIR = '/lib/Application Support';
  const READ_STATE = `${STATE_DIR}/read_state_mainnet.json`;

  const setup = (withDelete = true) => {
    jest.resetModules();
    const existing = new Set([
      STATE_DIR,
      `${STATE_DIR}/bingle_state_mainnet.json`,
      READ_STATE,
    ]);
    const unlink = jest.fn(async (p: string) => {
      existing.delete(p);
    });
    jest.doMock('react-native-fs', () => ({
      LibraryDirectoryPath: '/lib',
      DocumentDirectoryPath: '/doc',
      MainBundlePath: '/bundle',
      exists: jest.fn(async (p: string) => existing.has(p)),
      readFile: jest.fn(async (p: string) => {
        if (p.endsWith('nodely_node.json')) {
          return JSON.stringify({ network: 'mainnet' });
        }
        if (p === READ_STATE) {
          return JSON.stringify({ since: 1, lastRead: { bob: 2 } });
        }
        throw new Error(`unexpected readFile: ${p}`);
      }),
      writeFile: jest.fn(async () => undefined),
      unlink,
      mkdir: jest.fn(async () => undefined),
      copyFile: jest.fn(async () => undefined),
    }));
    jest.doMock('../src/api/applicationBuildConfig', () => ({
      loadApplicationBuildConfig: jest.fn(async () => ({
        notifyGatewayUrl: null,
        env: 'sandbox',
        notifyPolicy: 'Off',
        storeAndForwardPolicy: 'Off',
        storeAndForwardControl: 'hide',
        storeAndForwardPollIntervalSecs: null,
      })),
    }));

    const ReactNative = require('react-native');
    const setBadgeCount = jest.fn();
    ReactNative.NativeModules.BingleApns = { setBadgeCount };
    ReactNative.NativeModules.BingleJsi = {
      addListener: jest.fn(),
      removeListeners: jest.fn(),
    };
    const addListener = jest.spyOn(
      ReactNative.NativeEventEmitter.prototype,
      'addListener',
    );

    const jsi = require('react-native-bingle-jsi');
    const deleteAccount = jest.fn(async () => undefined);
    if (withDelete) {
      jsi.BingleJsi.deleteAccount = deleteAccount;
    } else {
      delete jsi.BingleJsi.deleteAccount;
    }
    const { client } = require('../src/api/client');
    return {
      client,
      initBingleJsi: jsi.initBingleJsi as jest.Mock,
      deleteAccount,
      setBadgeCount,
      unlink,
      addListener,
    };
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports whether the engine can delete an account', () => {
    expect(setup(true).client.canDeleteAccount()).toBe(true);
    expect(setup(false).client.canDeleteAccount()).toBe(false);
  });

  it('deletes through the engine, then clears the unread state and badge', async () => {
    const { client, deleteAccount, setBadgeCount, unlink } = setup();
    await client.getUnreadTotal().catch(() => undefined);

    await client.deleteAccount();

    expect(deleteAccount).toHaveBeenCalledTimes(1);
    expect(unlink).toHaveBeenCalledWith(READ_STATE);
    expect(setBadgeCount).toHaveBeenCalledWith(0);
  });

  it('initialises afresh after deleting, without adding the listeners again', async () => {
    const { client, initBingleJsi, addListener } = setup();
    await client.getNatType();
    const listeners = addListener.mock.calls.length;
    expect(listeners).toBeGreaterThan(0);
    expect(initBingleJsi).toHaveBeenCalledTimes(1);

    await client.deleteAccount();
    await client.getNatType();

    expect(initBingleJsi).toHaveBeenCalledTimes(2);
    expect(addListener.mock.calls.length).toBe(listeners);
  });

  it('changes nothing in the app when the engine rejects', async () => {
    const { client, deleteAccount, setBadgeCount, unlink, initBingleJsi } =
      setup();
    deleteAccount.mockRejectedValueOnce(new Error('Retryable: opt-out failed'));

    await expect(client.deleteAccount()).rejects.toThrow('Retryable');

    expect(unlink).not.toHaveBeenCalled();
    expect(setBadgeCount).not.toHaveBeenCalled();
    await client.getNatType();
    expect(initBingleJsi).toHaveBeenCalledTimes(1);
  });

  it('says a newer build is needed when the engine has no deleteAccount', async () => {
    const { client } = setup(false);

    await expect(client.deleteAccount()).rejects.toThrow('newer app build');
  });
});
