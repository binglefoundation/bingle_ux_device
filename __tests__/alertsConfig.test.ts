// Loading + validating the bundled alerts (notify gateway) config. Verifies the
// iOS bundle read path, snake_case -> camelCase mapping, the notify/store-and-
// forward policy parsing (#52), the legacy notify_on_giveup fallback, and the
// dormant fallback when the config is missing/unreadable. See
// src/api/alertsConfig.ts.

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
          env: 'production',
          notify_policy: 'DefaultOn',
          store_and_forward_policy: 'On',
          sidewinder_node_url: 'http://sw:9101',
          sidewinder_token: 'tok',
          store_and_forward_poll_interval_secs: 600,
          content_filter_policy: 'DefaultOff',
        });
      },
    });

    await expect(loadAlertsConfig()).resolves.toEqual({
      notifyGatewayUrl: 'https://gw.example/dev',
      env: 'production',
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'On',
      storeAndForwardControl: 'show',
      sidewinderNodeUrl: 'http://sw:9101',
      sidewinderToken: 'tok',
      storeAndForwardPollIntervalSecs: 600,
      contentFilterPolicy: 'DefaultOff',
    });
  });

  it('falls back to the legacy notify_on_giveup boolean for the notify policy', async () => {
    const off = setup({
      readFile: async () => JSON.stringify({ notify_on_giveup: false }),
    });
    await expect(off.loadAlertsConfig()).resolves.toMatchObject({
      notifyPolicy: 'DefaultOff',
    });

    const on = setup({
      readFile: async () => JSON.stringify({ notify_on_giveup: true }),
    });
    await expect(on.loadAlertsConfig()).resolves.toMatchObject({
      notifyPolicy: 'DefaultOn',
    });
  });

  it('rejects an invalid policy value and defaults store-and-forward off', async () => {
    const { loadAlertsConfig } = setup({
      readFile: async () =>
        JSON.stringify({
          notify_gateway_url: 'https://gw.example/dev',
          store_and_forward_policy: 'bogus',
        }),
    });

    await expect(loadAlertsConfig()).resolves.toMatchObject({
      storeAndForwardPolicy: 'DefaultOff',
      sidewinderNodeUrl: null,
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
    });
  });

  it('reads the store-and-forward control visibility, defaulting to show', async () => {
    const hidden = setup({
      readFile: async () =>
        JSON.stringify({ store_and_forward_control: 'hide' }),
    });
    await expect(hidden.loadAlertsConfig()).resolves.toMatchObject({
      storeAndForwardControl: 'hide',
    });

    const bogus = setup({
      readFile: async () =>
        JSON.stringify({ store_and_forward_control: 'bogus' }),
    });
    await expect(bogus.loadAlertsConfig()).resolves.toMatchObject({
      storeAndForwardControl: 'show',
    });
  });

  it('defaults the content filter policy to On when absent or invalid', async () => {
    const absent = setup({ readFile: async () => JSON.stringify({}) });
    await expect(absent.loadAlertsConfig()).resolves.toMatchObject({
      contentFilterPolicy: 'On',
    });

    const bogus = setup({
      readFile: async () => JSON.stringify({ content_filter_policy: 'bogus' }),
    });
    await expect(bogus.loadAlertsConfig()).resolves.toMatchObject({
      contentFilterPolicy: 'On',
    });

    const off = setup({
      readFile: async () => JSON.stringify({ content_filter_policy: 'Off' }),
    });
    await expect(off.loadAlertsConfig()).resolves.toMatchObject({
      contentFilterPolicy: 'Off',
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
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'DefaultOff',
      storeAndForwardControl: 'show',
      sidewinderNodeUrl: null,
      sidewinderToken: null,
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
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
      notifyPolicy: 'DefaultOn',
      storeAndForwardPolicy: 'DefaultOff',
      storeAndForwardControl: 'show',
      sidewinderNodeUrl: null,
      sidewinderToken: null,
      storeAndForwardPollIntervalSecs: null,
      contentFilterPolicy: 'On',
    });
  });
});
