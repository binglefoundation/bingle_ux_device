// The account key in the iOS Keychain (issue bingle_ux_rn#141): the client asks the engine
// for the Keychain store on iOS only, reads the recovery phrase for Export Key
// from the engine (bingle_rust #466) rather than the state file, and reports no
// key storage settings where the phrase stays in the file.

describe('client key storage (issue bingle_ux_rn#141)', () => {
  const setup = (os: 'ios' | 'android') => {
    jest.resetModules();
    jest.doMock('react-native-fs', () => ({
      LibraryDirectoryPath: '/lib',
      DocumentDirectoryPath: '/doc',
      MainBundlePath: '/bundle',
      exists: jest.fn(async () => true),
      readFile: jest.fn(async (p: string) => {
        if (p.endsWith('nodely_node.json')) {
          return JSON.stringify({ network: 'mainnet' });
        }
        throw new Error(`unexpected readFile: ${p}`);
      }),
      writeFile: jest.fn(async () => undefined),
      mkdir: jest.fn(async () => undefined),
      copyFileAssets: jest.fn(async () => undefined),
    }));
    const ReactNative = require('react-native');
    ReactNative.Platform.OS = os;
    const { initBingleJsi, BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, initBingleJsi, BingleJsi };
  };

  beforeEach(() => {
    // No node, build or messaging config files here: the client logs and
    // carries on without them.
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    require('react-native').Platform.OS = 'ios';
    jest.restoreAllMocks();
  });

  it('keeps the phrase in the Keychain on iOS', async () => {
    const { client, initBingleJsi } = setup('ios');
    await client.getNatType();
    expect(initBingleJsi.mock.calls[0][0].key_storage).toBe('keychain');
  });

  it('keeps the phrase in the state file on Android', async () => {
    const { client, initBingleJsi } = setup('android');
    await client.getNatType();
    expect(initBingleJsi.mock.calls[0][0].key_storage).toBe('file');
  });

  it('reads the phrase for Export Key from the engine, not the state file', async () => {
    const { client, BingleJsi } = setup('ios');
    BingleJsi.exportKeypair.mockResolvedValueOnce({
      id: 'ADDR',
      passphrase: 'one two three',
    });
    await expect(client.getExportedKey()).resolves.toEqual({
      id: 'ADDR',
      passphrase: 'one two three',
    });
  });

  it('reports no key storage settings for the file store', async () => {
    const { client, BingleJsi } = setup('android');
    BingleJsi.keyStorageStatus.mockResolvedValueOnce({
      backend: 'file',
      device_only: true,
      sync_choice_pending: false,
      phrase_backed_up: false,
      reinstall_detected: false,
      stored_address: null,
      install_count: 0,
      last_install_at: null,
    });
    await expect(client.keyStorageStatus()).resolves.toBeNull();
    BingleJsi.keyStorageStatus.mockResolvedValueOnce({
      backend: 'file',
      device_only: true,
      sync_choice_pending: false,
      phrase_backed_up: false,
      reinstall_detected: false,
      stored_address: null,
      install_count: 0,
      last_install_at: null,
    });
    await client.markPhraseBackedUp();
    expect(BingleJsi.markPhraseBackedUp).not.toHaveBeenCalled();
  });

  it('maps the sync choice onto device-only mode', async () => {
    const { client, BingleJsi } = setup('ios');
    await client.setKeySync(true);
    expect(BingleJsi.setDeviceOnly).toHaveBeenLastCalledWith(false);
    await client.setKeySync(false);
    expect(BingleJsi.setDeviceOnly).toHaveBeenLastCalledWith(true);
  });

  it("doesn't replace a synced key unless asked, and names the stored account when refused (bingle_ux_rn#179)", async () => {
    const { client, BingleJsi } = setup('ios');
    await client.generateKeypair();
    expect(BingleJsi.generateKeypair).toHaveBeenCalledTimes(1);
    await client.generateKeypair(true);
    expect(BingleJsi.generateKeypairReplacing).toHaveBeenCalledWith(true);
    expect(BingleJsi.generateKeypair).toHaveBeenCalledTimes(1);

    BingleJsi.generateKeypair.mockRejectedValueOnce(
      new Error('SyncedKeyWouldBeReplaced(storedAddress: "ABC234XYZ")'),
    );
    await expect(client.generateKeypair()).rejects.toMatchObject({
      name: 'SyncedKeyWouldBeReplaced',
      storedAddress: 'ABC234XYZ',
    });
  });

  it('reports a refused import as the synced key, not a bad phrase (bingle_ux_rn#179)', async () => {
    const { client, BingleJsi } = setup('ios');
    const phrase = Array.from({ length: 25 }, () => 'abandon').join(' ');
    BingleJsi.importKeypair.mockRejectedValueOnce(
      new Error('SyncedKeyWouldBeReplaced(storedAddress: "ABC234XYZ")'),
    );
    await expect(client.importKeypair(phrase)).rejects.toMatchObject({
      name: 'SyncedKeyWouldBeReplaced',
      storedAddress: 'ABC234XYZ',
    });
    expect(BingleJsi.importKeypair).toHaveBeenLastCalledWith(phrase);
    await client.importKeypair(phrase, true);
    expect(BingleJsi.importKeypairReplacing).toHaveBeenCalledWith(phrase, true);
  });
});
