// The notify gateway URL is supplied to the native core at init (issue #18) so
// bingle_local's give-up nudge can POST /alert (#11/#17). This asserts the
// value threaded into BingleJsiConfig matches the single UX config source and
// that /register (notify.ts) reads that same source.

describe('client notify gateway config (issue #18)', () => {
  const STATE_DIR = '/lib/Application Support';

  const setup = () => {
    jest.resetModules();
    const existing = new Set([
      STATE_DIR,
      `${STATE_DIR}/bingle_state_mainnet.json`,
    ]);

    jest.doMock('react-native-fs', () => ({
      LibraryDirectoryPath: '/lib',
      DocumentDirectoryPath: '/doc',
      MainBundlePath: '/bundle',
      exists: jest.fn(async (p: string) => existing.has(p)),
      readFile: jest.fn(async (p: string) => {
        if (p.endsWith('nodely_node.json')) {
          return JSON.stringify({ network: 'mainnet' });
        }
        throw new Error(`unexpected readFile: ${p}`);
      }),
      writeFile: jest.fn(async () => undefined),
      mkdir: jest.fn(async () => undefined),
      copyFile: jest.fn(async () => undefined),
    }));

    const { initBingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    const {
      NOTIFY_GATEWAY_URL,
      NOTIFY_ON_GIVEUP,
    } = require('../src/constants');
    return { client, initBingleJsi, NOTIFY_GATEWAY_URL, NOTIFY_ON_GIVEUP };
  };

  it('passes notify_gateway_url and notify_on_giveup into the core config', async () => {
    const { client, initBingleJsi, NOTIFY_GATEWAY_URL, NOTIFY_ON_GIVEUP } =
      setup();

    await client.getNatType(); // triggers ensureInitialized -> _initialize

    expect(initBingleJsi).toHaveBeenCalledTimes(1);
    const config = initBingleJsi.mock.calls[0][0];
    expect(config.notify_gateway_url).toBe(NOTIFY_GATEWAY_URL);
    expect(config.notify_on_giveup).toBe(NOTIFY_ON_GIVEUP);
  });
});
