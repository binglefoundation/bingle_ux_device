// The sealed state file (issue bingle_ux_rn#142): the client seals the state file on iOS
// only, maps a recovery phrase that doesn't open a restored file onto
// InvalidPassphraseError, forgets the file's key only once initialised, and
// deletes a restored file the user can't open.

describe('client sealed state file (issue bingle_ux_rn#142)', () => {
  const STATE_FILE = '/lib/Application Support/bingle_state_mainnet.json';

  const setup = (os: 'ios' | 'android' = 'ios') => {
    jest.resetModules();
    const unlink = jest.fn(async () => undefined);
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
      unlink,
    }));
    const ReactNative = require('react-native');
    ReactNative.Platform.OS = os;
    const { initBingleJsi, BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, initBingleJsi, BingleJsi, unlink };
  };

  const PHRASE = Array.from({ length: 25 }, (_, i) => `word${i + 1}`).join(' ');

  beforeEach(() => {
    // No build or messaging config files here: the client logs and carries on.
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    require('react-native').Platform.OS = 'ios';
    jest.restoreAllMocks();
  });

  it('seals the state file on iOS', async () => {
    const { client, initBingleJsi } = setup('ios');
    await client.getNatType();
    expect(initBingleJsi.mock.calls[0][0].encrypt_state).toBe(true);
  });

  it('keeps the state file plain on Android, which has no Keychain store', async () => {
    const { client, initBingleJsi } = setup('android');
    await client.getNatType();
    expect(initBingleJsi.mock.calls[0][0].encrypt_state).toBe(false);
  });

  it('loads the state file again from its path', async () => {
    const { client, BingleJsi } = setup();
    await client.reloadState();
    expect(BingleJsi.load).toHaveBeenCalledWith(STATE_FILE);
  });

  it('opens a restored file with the normalised phrase', async () => {
    const { client, BingleJsi } = setup();
    await client.openStateWithRecoveryPhrase(`  ${PHRASE.toUpperCase()} `);
    expect(BingleJsi.openStateWithRecoveryPhrase).toHaveBeenCalledWith(PHRASE);
  });

  it("says so when the phrase doesn't open the file", async () => {
    const { client, BingleJsi } = setup();
    BingleJsi.openStateWithRecoveryPhrase.mockRejectedValueOnce(
      new Error('RecoveryPhraseRequired(reason: "wrong phrase")'),
    );
    await expect(client.openStateWithRecoveryPhrase(PHRASE)).rejects.toThrow(
      "That recovery phrase doesn't open these messages",
    );
  });

  it('refuses a phrase with the wrong number of words before the engine sees it', async () => {
    const { client, BingleJsi } = setup();
    await expect(
      client.openStateWithRecoveryPhrase('two words'),
    ).rejects.toMatchObject({ name: 'InvalidPassphrase' });
    expect(BingleJsi.openStateWithRecoveryPhrase).not.toHaveBeenCalled();
  });

  it('forgets the key only once the engine is initialised', async () => {
    const { client, BingleJsi, initBingleJsi } = setup();
    await client.forgetStateKey();
    expect(initBingleJsi).not.toHaveBeenCalled();
    expect(BingleJsi.forgetStateKey).not.toHaveBeenCalled();

    await client.getNatType();
    await client.forgetStateKey();
    expect(BingleJsi.forgetStateKey).toHaveBeenCalledTimes(1);
  });

  it('deletes a restored file it cannot open, and initialises afresh', async () => {
    const { client, initBingleJsi, unlink } = setup();
    await client.discardStateFile();
    expect(unlink).toHaveBeenCalledWith(STATE_FILE);
    expect(initBingleJsi).toHaveBeenCalledTimes(1);
    await client.getNatType();
    expect(initBingleJsi).toHaveBeenCalledTimes(2);
  });
});
