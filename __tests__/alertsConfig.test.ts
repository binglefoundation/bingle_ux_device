// Loading + validating the bundled alerts (notify gateway) config. Verifies the
// iOS bundle read path, snake_case -> camelCase mapping, and the dormant
// fallback when the config is missing/unreadable. See src/api/alertsConfig.ts.

describe('alerts config loader', () => {
  const setup = (opts: { readFile: (p: string) => Promise<string> }) => {
    jest.resetModules();
    jest.doMock('react-native', () => ({ Platform: { OS: 'ios' } }));
    jest.doMock('react-native-fs', () => ({
      MainBundlePath: '/bundle',
      DocumentDirectoryPath: '/doc',
      readFile: jest.fn(opts.readFile),
      copyFileAssets: jest.fn(async () => undefined),
    }));
    return require('../src/api/alertsConfig');
  };

  it('parses the bundled alerts.json into a typed config', async () => {
    const { loadAlertsConfig } = setup({
      readFile: async (p: string) => {
        expect(p).toBe('/bundle/alerts.json');
        return JSON.stringify({
          notify_gateway_url: 'https://gw.example/dev',
          env: 'sandbox',
          notify_on_giveup: true,
        });
      },
    });

    await expect(loadAlertsConfig()).resolves.toEqual({
      notifyGatewayUrl: 'https://gw.example/dev',
      env: 'sandbox',
      notifyOnGiveup: true,
    });
  });

  it('falls back to a dormant sandbox config when the file is unreadable', async () => {
    const { loadAlertsConfig } = setup({
      readFile: async () => {
        throw new Error('missing');
      },
    });

    await expect(loadAlertsConfig()).resolves.toEqual({
      notifyGatewayUrl: null,
      env: 'sandbox',
      notifyOnGiveup: true,
    });
  });

  it('treats a blank url as dormant and defaults env to sandbox', async () => {
    const { loadAlertsConfig } = setup({
      readFile: async () =>
        JSON.stringify({ notify_gateway_url: '   ', env: 'weird' }),
    });

    await expect(loadAlertsConfig()).resolves.toEqual({
      notifyGatewayUrl: null,
      env: 'sandbox',
      notifyOnGiveup: true,
    });
  });
});
