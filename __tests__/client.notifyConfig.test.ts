// The notify gateway config is bundled per environment (alerts.json) and
// threaded into the native core at init so bingle_local's give-up nudge can POST
// /alert (#11/#17). This asserts the values from the loaded alerts config reach
// BingleJsiConfig. See src/api/alertsConfig.ts.

describe('client notify gateway config (issue #18)', () => {
  const STATE_DIR = '/lib/Application Support';
  const ALERTS = {
    notifyGatewayUrl: 'https://gw.test.example',
    env: 'sandbox' as const,
    notifyOnGiveup: true,
  };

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

    // Stub the alerts loader so the test doesn't depend on RNFS reading a
    // bundled alerts.json; client should thread these values into the config.
    jest.doMock('../src/api/alertsConfig', () => ({
      loadAlertsConfig: jest.fn(async () => ALERTS),
    }));

    const { initBingleJsi } = require('react-native-bingle-jsi');
    const { client } = require('../src/api/client');
    return { client, initBingleJsi };
  };

  it('passes notify_gateway_url and notify_on_giveup from the alerts config into the core config', async () => {
    const { client, initBingleJsi } = setup();

    await client.getNatType(); // triggers ensureInitialized -> _initialize

    expect(initBingleJsi).toHaveBeenCalledTimes(1);
    const config = initBingleJsi.mock.calls[0][0];
    expect(config.notify_gateway_url).toBe(ALERTS.notifyGatewayUrl);
    expect(config.notify_on_giveup).toBe(ALERTS.notifyOnGiveup);
  });
});
