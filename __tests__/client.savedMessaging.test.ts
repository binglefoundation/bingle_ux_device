// The user's notify and store-and-forward choices are an app record in the
// state file (issue #196), which the engine loads during initBingleJsi. So the
// engine starts from the build policy's defaults, and start-up applies the
// saved choices with the runtime setters before it resolves: before anything is
// sent or polled. The old messaging_settings file moves into the record.

describe('client saved messaging settings (#196)', () => {
  const STATE_DIR = '/lib/Application Support';
  const LEGACY = `${STATE_DIR}/messaging_settings_mainnet.json`;
  const BUILD_CONFIG = {
    notifyGatewayUrl: 'https://gw.test.example',
    env: 'sandbox' as const,
    notifyPolicy: 'DefaultOn' as const,
    storeAndForwardPolicy: 'DefaultOff' as const,
    storeAndForwardControl: 'show' as const,
    contentFilterPolicy: 'DefaultOn' as const,
    storeAndForwardPollIntervalSecs: null,
  };

  const setup = (opts: { record?: string; legacy?: string }) => {
    jest.resetModules();
    const files = new Map<string, string>();
    if (opts.legacy !== undefined) {
      files.set(LEGACY, opts.legacy);
    }
    const existing = new Set([
      STATE_DIR,
      `${STATE_DIR}/bingle_state_mainnet.json`,
    ]);
    const events: string[] = [];

    jest.doMock('react-native-fs', () => ({
      LibraryDirectoryPath: '/lib',
      DocumentDirectoryPath: '/doc',
      MainBundlePath: '/bundle',
      exists: jest.fn(async (p: string) => existing.has(p) || files.has(p)),
      readFile: jest.fn(async (p: string) => {
        if (p.endsWith('nodely_node.json')) {
          return JSON.stringify({ network: 'mainnet' });
        }
        const text = files.get(p);
        if (text === undefined) {
          throw new Error(`unexpected readFile: ${p}`);
        }
        return text;
      }),
      writeFile: jest.fn(async () => undefined),
      unlink: jest.fn(async (p: string) => {
        files.delete(p);
      }),
      mkdir: jest.fn(async () => undefined),
      copyFile: jest.fn(async () => undefined),
    }));
    jest.doMock('../src/api/applicationBuildConfig', () => ({
      loadApplicationBuildConfig: jest.fn(async () => BUILD_CONFIG),
    }));
    jest.doMock('../src/api/deviceStorage', () => ({
      prepareDeviceStorage: jest.fn(async () => undefined),
      deviceFilePath: async (name: string) =>
        `${STATE_DIR}/device_only/${name}`,
    }));

    const jsi = require('react-native-bingle-jsi');
    let record: string | null = opts.record ?? null;
    jsi.initBingleJsi.mockImplementation(async () => {
      events.push('initBingleJsi');
    });
    // Like the iOS bridge, a missing record resolves as undefined.
    jsi.BingleJsi.appRecord.mockImplementation(async (name: string) =>
      name === 'messaging_settings' && record !== null ? record : undefined,
    );
    jsi.BingleJsi.setAppRecord.mockImplementation(
      async (_name: string, json: string) => {
        record = json;
      },
    );
    jsi.BingleJsi.setStoreAndForward = jest.fn(
      async (send: boolean, receive: boolean) => {
        events.push(`setStoreAndForward ${send} ${receive}`);
      },
    );
    jsi.BingleJsi.setNotify = jest.fn(async (enabled: boolean) => {
      events.push(`setNotify ${enabled}`);
    });
    const { client } = require('../src/api/client');
    return { client, jsi, events, files, record: () => record };
  };

  it('starts from the policy defaults, then applies the saved choices before resolving', async () => {
    const { client, jsi, events } = setup({
      record: JSON.stringify({ storeAndForward: 'both', notify: false }),
    });

    await client.getNatType();

    const config = jsi.initBingleJsi.mock.calls[0][0];
    expect(config.store_and_forward_send).toBe(false);
    expect(config.store_and_forward_receive).toBe(false);
    expect(config.notify_on_giveup).toBe(true);
    expect(events).toEqual([
      'initBingleJsi',
      'setStoreAndForward true true',
      'setNotify false',
    ]);
  });

  it('moves the old messaging_settings file into the record', async () => {
    const { client, events, files, record } = setup({
      legacy: JSON.stringify({ storeAndForward: 'send' }),
    });

    await client.getNatType();

    expect(JSON.parse(record()!)).toEqual({ storeAndForward: 'send' });
    expect(files.has(LEGACY)).toBe(false);
    expect(events).toContain('setStoreAndForward true false');
  });

  it('keeps the policy defaults when nothing is saved', async () => {
    const { client, events } = setup({});

    await client.getNatType();

    expect(events).toEqual([
      'initBingleJsi',
      'setStoreAndForward false false',
      'setNotify true',
    ]);
  });
});
