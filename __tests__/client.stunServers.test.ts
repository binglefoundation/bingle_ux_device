// The app's tsconfig has no Node types; Jest provides these at runtime.
declare const __dirname: string;
const { readFileSync } = require('fs');
const { join } = require('path');

// STUN servers on an IPv6-only (NAT64) network (issue bingle_ux_rn#204). The native core
// builds in a default STUN list by hostname (bingle_rust #496), so a release
// build passes no `stun_servers_file`; the bundled stunservers.txt is only a
// developer override, passed by a development build when it lists a server.

const BUNDLED_STUN_SERVERS = readFileSync(
  join(__dirname, '..', 'stunservers.txt'),
  'utf8',
);

describe('client STUN servers (issue bingle_ux_rn#204)', () => {
  const setup = ({
    os = 'ios',
    dev,
    stunServers = BUNDLED_STUN_SERVERS,
  }: {
    os?: 'ios' | 'android';
    dev: boolean;
    stunServers?: string;
  }) => {
    jest.resetModules();
    (globalThis as any).__DEV__ = dev;
    const fs = {
      LibraryDirectoryPath: '/lib',
      DocumentDirectoryPath: '/doc',
      MainBundlePath: '/bundle',
      exists: jest.fn(async () => true),
      readFile: jest.fn(async (p: string) => {
        if (p.endsWith('nodely_node.json')) {
          return JSON.stringify({ network: 'mainnet' });
        }
        if (p.endsWith('stunservers.txt')) {
          return stunServers;
        }
        throw new Error(`unexpected readFile: ${p}`);
      }),
      writeFile: jest.fn(async () => undefined),
      mkdir: jest.fn(async () => undefined),
      copyFileAssets: jest.fn(async () => undefined),
    };
    jest.doMock('react-native-fs', () => fs);
    require('react-native').Platform.OS = os;
    const { initBingleJsi, BingleJsi } = require('react-native-bingle-jsi');
    const { client, listsStunServer } = require('../src/api/client');
    return { client, initBingleJsi, BingleJsi, fs, listsStunServer };
  };

  const startConfig = async (options: Parameters<typeof setup>[0]) => {
    const context = setup(options);
    await context.client.getNatType(); // ensureInitialized -> _initialize
    expect(context.initBingleJsi).toHaveBeenCalledTimes(1);
    return { ...context, config: context.initBingleJsi.mock.calls[0][0] };
  };

  const stunReads = (fs: { readFile: jest.Mock }) =>
    fs.readFile.mock.calls.filter(([p]) => p.endsWith('stunservers.txt'));

  const stunCopies = (fs: { copyFileAssets: jest.Mock }) =>
    fs.copyFileAssets.mock.calls.filter(([name]) => name === 'stunservers.txt');

  beforeEach(() => {
    // No build or messaging config files here: the client logs and carries on.
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    (globalThis as any).__DEV__ = true;
    require('react-native').Platform.OS = 'ios';
    jest.restoreAllMocks();
  });

  it.each(['ios', 'android'] as const)(
    'a release build on %s passes no stun_servers_file and never touches the file',
    async os => {
      const { config, fs } = await startConfig({
        os,
        dev: false,
        stunServers: '10.0.0.1:3478\n',
      });

      expect(config.stun_servers_file).toBeNull();
      expect(config.stun_servers).toBeNull();
      expect(stunReads(fs)).toEqual([]);
      expect(stunCopies(fs)).toEqual([]);
    },
  );

  it('the committed stunservers.txt lists no server, so the core default applies', async () => {
    const { listsStunServer } = setup({ dev: true });
    expect(listsStunServer(BUNDLED_STUN_SERVERS)).toBe(false);

    const { config } = await startConfig({ dev: true });
    expect(config.stun_servers_file).toBeNull();
  });

  it('a development build passes the bundled file when it lists a server', async () => {
    const { config } = await startConfig({
      dev: true,
      stunServers: '# LocalNet\n192.168.1.20:3478\n',
    });

    expect(config.stun_servers_file).toBe('/bundle/stunservers.txt');
  });

  it('a development build on Android copies the override on every start', async () => {
    const { config, fs } = await startConfig({
      os: 'android',
      dev: true,
      stunServers: 'stun.example.test:3478\n',
    });

    // Copied although a copy already exists (exists() is true), so an edited
    // override replaces a stale earlier copy.
    expect(stunCopies(fs)).toEqual([
      ['stunservers.txt', '/doc/stunservers.txt'],
    ]);
    expect(config.stun_servers_file).toBe('/doc/stunservers.txt');
  });

  it('a development build falls back to the core default when the file is unreadable', async () => {
    const context = setup({ dev: true });
    context.fs.readFile.mockImplementation(async (p: string) => {
      if (p.endsWith('nodely_node.json')) {
        return JSON.stringify({ network: 'mainnet' });
      }
      throw new Error('missing');
    });
    await context.client.getNatType();

    expect(context.initBingleJsi.mock.calls[0][0].stun_servers_file).toBeNull();
  });

  it('listsStunServer ignores blank and comment lines', () => {
    const { listsStunServer } = setup({ dev: true });
    expect(listsStunServer('')).toBe(false);
    expect(listsStunServer('# a\n\n   # b\r\n')).toBe(false);
    expect(listsStunServer('# a\r\n  [2001:db8::1]:3478 \r\n')).toBe(true);
  });
});

// The NoConnection heuristic's Algorand probe (issue bingle_ux_rn#204).
describe('client.algorandReachable (issue bingle_ux_rn#204)', () => {
  const setup = () => {
    jest.resetModules();
    jest.doMock('react-native-fs', () => ({
      LibraryDirectoryPath: '/lib',
      DocumentDirectoryPath: '/doc',
      MainBundlePath: '/bundle',
      exists: jest.fn(async () => true),
      readFile: jest.fn(async () => JSON.stringify({ network: 'mainnet' })),
      writeFile: jest.fn(async () => undefined),
      mkdir: jest.fn(async () => undefined),
    }));
    const { BingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, BingleJsi };
  };

  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['a fresh funded account read', { status: 'FUNDED', stale: false }, true],
    ['an active account memo', { status: 'ACTIVE', stale: false }, true],
    [
      'a last-known status during an outage',
      { status: 'ACTIVE', stale: true },
      false,
    ],
    ['no keypair (nothing read)', { status: 'None', stale: false }, false],
  ])('is %s -> %s', async (_label, resp, expected) => {
    const { client, BingleJsi } = setup();
    BingleJsi.keypairStatus.mockResolvedValueOnce(resp);
    await expect(client.algorandReachable()).resolves.toBe(expected);
  });

  it('is false when the engine reports NoBlockchain', async () => {
    const { client, BingleJsi } = setup();
    BingleJsi.keypairStatus.mockRejectedValueOnce(new Error('NoBlockchain'));
    await expect(client.algorandReachable()).resolves.toBe(false);
  });
});
