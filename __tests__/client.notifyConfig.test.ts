// The notify + store-and-forward config is bundled per environment
// (application_build_config.json) and threaded into the native core at init:
// bingle_local's give-up nudge can POST /alert (bingle_ux_rn#11/#17/#18), and the
// store-and-forward gates drive offline delivery (epic bingle_ux_rn#200 / bingle_ux_rn#52). The
// effective values are the build-time policy applied over the user's persisted
// preference (src/api/messagingSettings.ts). This asserts they reach
// BingleJsiConfig, and that no Sidewinder endpoint does: the native core finds
// the Mailbox node on-chain from the app id (bingle_rust #246).

describe('client messaging config (issues bingle_ux_rn#18 / bingle_ux_rn#52)', () => {
  const STATE_DIR = '/lib/Application Support';
  // ApplicationBuildConfig shape: policy-based notify/store-and-forward. `On`
  // forces notify on; store-and-forward `On` maps to both gates.
  const BUILD_CONFIG = {
    notifyGatewayUrl: 'https://gw.test.example',
    env: 'sandbox' as const,
    notifyPolicy: 'On' as const,
    storeAndForwardPolicy: 'On' as const,
    storeAndForwardControl: 'show' as const,
    storeAndForwardPollIntervalSecs: 600,
  };

  const setup = (overrides: Record<string, unknown> = {}) => {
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

    // Stub the build config loader so the test doesn't depend on RNFS reading a
    // bundled application_build_config.json; the effective settings (no user
    // pref stored) should thread these values into the config.
    jest.doMock('../src/api/applicationBuildConfig', () => ({
      loadApplicationBuildConfig: jest.fn(async () => ({
        ...BUILD_CONFIG,
        ...overrides,
      })),
    }));

    const { initBingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, initBingleJsi };
  };

  it('threads notify + store-and-forward settings into the core config', async () => {
    const { client, initBingleJsi } = setup();

    await client.getNatType(); // triggers ensureInitialized -> _initialize

    expect(initBingleJsi).toHaveBeenCalledTimes(1);
    const config = initBingleJsi.mock.calls[0][0];
    expect(config.notify_gateway_url).toBe(BUILD_CONFIG.notifyGatewayUrl);
    // notifyPolicy 'On' => notify give-up enabled.
    expect(config.notify_on_giveup).toBe(true);
    // storeAndForwardPolicy 'On' => both gates on.
    expect(config.store_and_forward_send).toBe(true);
    expect(config.store_and_forward_receive).toBe(true);
    expect(Object.keys(config).some(k => /sidewinder/i.test(k))).toBe(false);
    expect(config.store_and_forward_poll_interval_secs).toBe(
      BUILD_CONFIG.storeAndForwardPollIntervalSecs,
    );
  });

  it('delivers queued messages with the shared sender (bingle_ux_rn#43)', async () => {
    const { client, initBingleJsi } = setup();

    await client.getNatType();

    expect(initBingleJsi.mock.calls[0][0].send_pending_messages).toBe(true);
  });

  it.each([
    ['On', true],
    ['DefaultOn', true],
    ['Off', false],
    ['DefaultOff', false],
  ])(
    'builds the moderator blocklist at the globalBlockPolicy %s default (bingle_rust #95, #213)',
    async (globalBlockPolicy, enabled) => {
      const { client, initBingleJsi } = setup({ globalBlockPolicy });

      await client.getNatType();

      expect(initBingleJsi.mock.calls[0][0].enable_global_block).toBe(enabled);
    },
  );
});
