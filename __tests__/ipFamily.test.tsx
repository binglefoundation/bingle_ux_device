// The IP family setting (issue bingle_ux_rn#208): the build's ip_family / ip_family_control
// applied over the user's per-network choice, the Settings "Network" section
// that only builds with the control shown render, and the value the next start
// passes to the engine as BingleJsiConfig.ip_family (bingle_rust #494).

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const IP_STATE_DIR = '/lib/Application Support';
const CHOICE_FILE = `${IP_STATE_DIR}/device_only/ip_family_mainnet.json`;

type Files = Map<string, string>;

const inMemoryFs = (files: Files) => ({
  LibraryDirectoryPath: '/lib',
  DocumentDirectoryPath: '/doc',
  MainBundlePath: '/bundle',
  exists: jest.fn(
    async (p: string) =>
      files.has(p) || [...files.keys()].some(k => k.startsWith(`${p}/`)),
  ),
  readFile: jest.fn(async (p: string) => {
    const text = files.get(p);
    if (text === undefined) {
      throw new Error(`ENOENT: ${p}`);
    }
    return text;
  }),
  writeFile: jest.fn(async (p: string, text: string) => {
    files.set(p, text);
  }),
  mkdir: jest.fn(async () => undefined),
  readDir: jest.fn(async () => []),
  copyFile: jest.fn(async () => undefined),
  unlink: jest.fn(async (p: string) => {
    files.delete(p);
  }),
  moveFile: jest.fn(async () => undefined),
});

// A fresh app start against `files`, with a build config carrying the given IP
// family fields.
const start = (
  files: Files,
  build: { ipFamily: string; ipFamilyControl: string } & Record<
    string,
    unknown
  >,
  network = 'mainnet',
) => {
  jest.resetModules();
  files.set('/bundle/nodely_node.json', JSON.stringify({ network }));
  jest.doMock('react-native-fs', () => inMemoryFs(files));
  jest.doMock('../src/api/applicationBuildConfig', () => {
    const actual = jest.requireActual('../src/api/applicationBuildConfig');
    return {
      ...actual,
      loadApplicationBuildConfig: jest.fn(async () => ({
        fundingMode: 'selfFunded',
        notifyGatewayUrl: null,
        pushRegistration: false,
        env: 'sandbox',
        notifyPolicy: 'DefaultOn',
        storeAndForwardPolicy: 'DefaultOff',
        storeAndForwardControl: 'show',
        storeAndForwardPollIntervalSecs: null,
        contentFilterPolicy: 'On',
        reportingPolicy: 'On',
        reportHandle: null,
        eulaPolicy: 'On',
        localBlockPolicy: 'On',
        communityGuidelinesUrl: null,
        iosBundleId: null,
        registrarUrl: null,
        buildNumber: null,
        ipv6TriangleTest: false,
        bestIpFamily: null,
        ageRestrictions: false,
        ...build,
      })),
    };
  });
  const { initBingleJsi } = require('react-native-bingle-jsi');
  const { client } = require('../src/api/client');
  return { client, initBingleJsi };
};

// The ip_family the engine was started with.
const startedIpFamily = async (
  files: Files,
  build: { ipFamily: string; ipFamilyControl: string },
  network = 'mainnet',
) => {
  const { client, initBingleJsi } = start(files, build, network);
  await client.getNatType(); // ensureInitialized -> _initialize
  expect(initBingleJsi).toHaveBeenCalledTimes(1);
  return initBingleJsi.mock.calls[0][0].ip_family;
};

// Renders Settings in the current module registry (after `start`).
const renderSettings = async () => {
  const React = require('react');
  const ReactTestRenderer = require('react-test-renderer');
  const SettingsScreen = require('../src/screens/SettingsScreen').default;
  const { client } = require('../src/api/client');
  const messaging = require('../src/api/messagingSettings');
  const blocking = require('../src/api/blocking');
  const deviceStorage = require('../src/api/deviceStorage');
  jest.spyOn(client, 'getNetwork').mockResolvedValue('mainnet');
  jest.spyOn(client, 'keyStorageStatus').mockResolvedValue(null);
  jest.spyOn(blocking, 'isLocalBlockEnabled').mockResolvedValue(false);
  jest.spyOn(deviceStorage, 'includeInBackups').mockResolvedValue(null);
  jest.spyOn(messaging, 'getEffectiveMessaging').mockResolvedValue({
    notify: { value: false, editable: true },
    storeAndForward: { mode: 'none', editable: true, visible: true },
    contentFilter: { value: true, editable: true },
    globalBlock: { value: true, editable: false },
    notifyGatewayUrl: null,
    storeAndForwardPollIntervalSecs: null,
  });
  let renderer: any;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      React.createElement(SettingsScreen, {
        navigation: { goBack: jest.fn() },
      }),
    );
  });
  await ReactTestRenderer.act(async () => {
    await Promise.resolve();
  });
  const press = async (testID: string) => {
    await ReactTestRenderer.act(async () => {
      renderer.root.findByProps({ testID }).props.onPress();
    });
    await ReactTestRenderer.act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  const has = (testID: string) =>
    renderer.root.findAllByProps({ testID }).length > 0;
  const selected = () =>
    ['auto', 'v4', 'v6'].filter(
      value =>
        renderer.root.findByProps({
          testID: `settings-ip-family-option-${value}`,
        }).props.accessibilityState.selected,
    );
  return { renderer, press, has, selected };
};

describe('IP family setting (issue bingle_ux_rn#208)', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('with the control hidden (the App Store build)', () => {
    const HIDDEN = { ipFamily: 'v4', ipFamilyControl: 'hide' };

    it('shows no Network section', async () => {
      const files: Files = new Map();
      start(files, HIDDEN);
      const settings = await renderSettings();

      expect(settings.has('settings-network')).toBe(false);
      expect(settings.has('settings-ip-family-option-auto')).toBe(false);
    });

    it("starts the engine with the build's value, ignoring a saved choice", async () => {
      const files: Files = new Map([
        [CHOICE_FILE, JSON.stringify({ ipFamily: 'v6' })],
      ]);
      await expect(startedIpFamily(files, HIDDEN)).resolves.toBe('v4');
    });

    it('starts the engine dual-stack with the control hidden and the default', async () => {
      await expect(
        startedIpFamily(new Map(), {
          ipFamily: 'auto',
          ipFamilyControl: 'hide',
        }),
      ).resolves.toBe('auto');
    });
  });

  describe('with the control shown (developer and test builds)', () => {
    const SHOWN = { ipFamily: 'auto', ipFamilyControl: 'show' };

    it('renders the Network section with the three choices', async () => {
      const files: Files = new Map();
      start(files, SHOWN);
      const settings = await renderSettings();

      expect(settings.has('settings-network')).toBe(true);
      for (const value of ['auto', 'v4', 'v6']) {
        expect(settings.has(`settings-ip-family-option-${value}`)).toBe(true);
      }
      expect(settings.selected()).toEqual(['auto']);
    });

    it('persists the choice per network and passes it on the next start', async () => {
      const files: Files = new Map();
      start(files, SHOWN);
      const settings = await renderSettings();

      await settings.press('settings-ip-family-option-v6');

      expect(settings.selected()).toEqual(['v6']);
      expect(JSON.parse(files.get(CHOICE_FILE)!)).toEqual({ ipFamily: 'v6' });

      // The next start on the same network uses it…
      await expect(startedIpFamily(files, SHOWN)).resolves.toBe('v6');
      // …and the other network keeps its own (none: the build's value).
      await expect(startedIpFamily(files, SHOWN, 'testnet')).resolves.toBe(
        'auto',
      );
    });

    it('shows the saved choice when Settings reopens', async () => {
      const files: Files = new Map([
        [CHOICE_FILE, JSON.stringify({ ipFamily: 'v4' })],
      ]);
      start(files, SHOWN);
      const settings = await renderSettings();

      expect(settings.selected()).toEqual(['v4']);
    });

    it("uses the build's value when the saved choice is unreadable", async () => {
      const files: Files = new Map([[CHOICE_FILE, '{"ipFamily":"v5"}']]);
      await expect(
        startedIpFamily(files, { ipFamily: 'v6', ipFamilyControl: 'show' }),
      ).resolves.toBe('v6');
    });
  });
});

// Issue bingle_ux_rn#245 and #20: the build's ipv6_triangle_test reaches the engine, and
// null leaves the engine's default.
describe('IPv6 triangle test', () => {
  it.each([true, false, null])(
    'passes ipv6_triangle_test %p to the engine',
    async value => {
      const { client, initBingleJsi } = start(new Map(), {
        ipFamily: 'auto',
        ipFamilyControl: 'hide',
        ipv6TriangleTest: value,
      });
      await client.getNatType();
      expect(initBingleJsi.mock.calls[0][0].ipv6_triangle_test).toBe(value);
    },
  );
});

// Issue #31: the build's best_ip_family reaches the engine, and null leaves the
// engine's default (bingle_rust #601).
describe('best IP family', () => {
  it.each([true, false, null])(
    'passes best_ip_family %p to the engine',
    async value => {
      const { client, initBingleJsi } = start(new Map(), {
        ipFamily: 'auto',
        ipFamilyControl: 'hide',
        bestIpFamily: value,
        ageRestrictions: false,
      });
      await client.getNatType();
      expect(initBingleJsi.mock.calls[0][0].best_ip_family).toBe(value);
    },
  );

  // From the bundled file through the real loader, so a missing key can't
  // become false on the way to the engine.
  it.each([
    [{}, null],
    [{ best_ip_family: null }, null],
    [{ best_ip_family: true }, true],
  ])(
    'passes the bundled config %p to the engine as %p',
    async (content, expected) => {
      jest.resetModules();
      const files: Files = new Map([
        ['/bundle/nodely_node.json', JSON.stringify({ network: 'testnet' })],
        ['/bundle/application_build_config.json', JSON.stringify(content)],
      ]);
      jest.doMock('react-native-fs', () => inMemoryFs(files));
      jest.dontMock('../src/api/applicationBuildConfig');
      const { initBingleJsi } = require('react-native-bingle-jsi');
      const { client } = require('../src/api/client');
      await client.getNatType();
      expect(initBingleJsi).toHaveBeenCalledTimes(1);
      expect(initBingleJsi.mock.calls[0][0].best_ip_family).toBe(expected);
    },
  );
});

// Issue #17: getNatType() passes through the IPv6 reachability, the family in
// use and NAT64 (react-native-bingle-jsi 0.4.2) for the connection indicator.
describe('getNatType IPv6 fields', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const startWith = (response: Record<string, unknown>) => {
    const { client } = start(new Map(), {
      ipFamily: 'auto',
      ipFamilyControl: 'hide',
    });
    const { BingleJsi } = require('react-native-bingle-jsi');
    BingleJsi.getNatType.mockResolvedValue(response);
    return client;
  };

  it('returns all four fields', async () => {
    const client = startWith({
      nat_type: 'Symmetric',
      nat_type_v6: 'OpenFirewalled',
      ip_family_in_use: 'V6',
      ipv4_via_nat64: true,
    });
    await expect(client.getNatType()).resolves.toEqual({
      nat_type: 'Symmetric',
      nat_type_v6: 'OpenFirewalled',
      ip_family_in_use: 'V6',
      ipv4_via_nat64: true,
    });
  });

  it('leaves out the fields an older engine does not send', async () => {
    const client = startWith({ nat_type: 'Restricted' });
    const status = await client.getNatType();
    expect(status.nat_type).toBe('Restricted');
    expect(status.nat_type_v6).toBeUndefined();
    expect(status.ip_family_in_use).toBeUndefined();
    expect(status.ipv4_via_nat64).toBeUndefined();
  });
});
