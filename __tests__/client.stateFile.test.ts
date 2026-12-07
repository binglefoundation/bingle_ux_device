// Per-network state file selection and legacy migration (issue bingle_ux_rn#4).
//
// These re-mock react-native-fs per test (the global mock in jest.setup.js is
// too coarse) so we can drive `exists`, `readFile`, and `copyFile` and inspect
// the `local` path handed to initBingleJsi.

describe('client per-network state file (issue bingle_ux_rn#4)', () => {
  const STATE_DIR = '/lib/Application Support';
  const mainnetConfig = JSON.stringify({ network: 'mainnet' });

  type Opts = { existing: Set<string>; nodeConfig?: string | null };

  const setup = (opts: Opts) => {
    jest.resetModules();
    const existing = opts.existing;
    const copyFile = jest.fn(async (_src: string, dest: string) => {
      existing.add(dest); // mirror real RNFS: the dest exists after a copy
    });
    const events: string[] = [];
    const writeFile = jest.fn(async (p: string) => {
      events.push(`writeFile ${p}`);
      existing.add(p);
    });
    const mkdir = jest.fn(async () => undefined);

    jest.doMock('react-native-fs', () => ({
      LibraryDirectoryPath: '/lib',
      DocumentDirectoryPath: '/doc',
      MainBundlePath: '/bundle',
      exists: jest.fn(async (p: string) => existing.has(p)),
      readFile: jest.fn(async (p: string) => {
        if (p.endsWith('nodely_node.json')) {
          if (opts.nodeConfig == null) throw new Error('no node config');
          return opts.nodeConfig;
        }
        throw new Error(`unexpected readFile: ${p}`);
      }),
      writeFile,
      mkdir,
      copyFile,
    }));

    // Device storage (bingle_ux_rn#143) is tested on its own; here only its place in start-up.
    const prepareDeviceStorage = jest.fn(async () => {
      events.push('prepareDeviceStorage');
    });
    jest.doMock('../src/api/deviceStorage', () => ({
      prepareDeviceStorage,
      deviceFilePath: async (name: string) =>
        `${STATE_DIR}/device_only/${name}`,
    }));

    const { initBingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, initBingleJsi, copyFile, writeFile, events };
  };

  it('selects a per-network state file derived from the node config', async () => {
    const { client, initBingleJsi } = setup({
      existing: new Set([STATE_DIR, `${STATE_DIR}/bingle_state_mainnet.json`]),
      nodeConfig: mainnetConfig,
    });

    await client.getNatType(); // triggers ensureInitialized -> _initialize

    expect(initBingleJsi).toHaveBeenCalledTimes(1);
    expect(initBingleJsi.mock.calls[0][0].local).toBe(
      `${STATE_DIR}/bingle_state_mainnet.json`,
    );
  });

  it('falls back to the "unknown" bucket when the network is unreadable', async () => {
    const { client, initBingleJsi } = setup({
      existing: new Set([STATE_DIR, `${STATE_DIR}/bingle_state_unknown.json`]),
      nodeConfig: null, // readFile throws -> selectedNetwork null
    });

    await client.getNatType();

    expect(initBingleJsi.mock.calls[0][0].local).toBe(
      `${STATE_DIR}/bingle_state_unknown.json`,
    );
  });

  it('migrates a legacy single-file state into the per-network file once', async () => {
    const { client, copyFile, writeFile } = setup({
      // Legacy file present, per-network file absent.
      existing: new Set([STATE_DIR, `${STATE_DIR}/bingle_state.json`]),
      nodeConfig: mainnetConfig,
    });

    await client.getNatType();

    expect(copyFile).toHaveBeenCalledWith(
      `${STATE_DIR}/bingle_state.json`,
      `${STATE_DIR}/bingle_state_mainnet.json`,
    );
    // Must not clobber the migrated contents with an empty state.
    expect(writeFile).not.toHaveBeenCalled();
  });

  it('seeds an empty state when there is nothing to migrate', async () => {
    const { client, copyFile, writeFile } = setup({
      existing: new Set([STATE_DIR]), // no legacy, no per-network file
      nodeConfig: mainnetConfig,
    });

    await client.getNatType();

    expect(copyFile).not.toHaveBeenCalled();
    expect(writeFile).toHaveBeenCalledWith(
      `${STATE_DIR}/bingle_state_mainnet.json`,
      '{}',
      'utf8',
    );
  });

  it('sets up device storage before seeding, so a new install is told apart (bingle_ux_rn#143)', async () => {
    const { client, events } = setup({
      existing: new Set([STATE_DIR]),
      nodeConfig: mainnetConfig,
    });

    await client.getNatType();

    expect(events).toEqual([
      'prepareDeviceStorage',
      `writeFile ${STATE_DIR}/bingle_state_mainnet.json`,
    ]);
  });
});
