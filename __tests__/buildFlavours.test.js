import { execFileSync } from 'child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// The build flavours (issue #106): the tracked config files, and how
// scripts/select_network.sh merges them.

const ROOT = join(__dirname, '..');
const read = name => JSON.parse(readFileSync(join(ROOT, name), 'utf8'));

const ENVIRONMENTS = [
  'application_build_config_staging.json',
  'application_build_config_deployed.json',
];
const POLICY_KEYS = [
  'notify_policy',
  'store_and_forward_policy',
  'content_filter_policy',
  'reporting_policy',
  'eula_policy',
  'local_block_policy',
];

describe('build flavour files', () => {
  const appstore = read('application_build_flavour_appstore.json');
  const development = read('application_build_flavour_development.json');

  it('share no keys with the environment files', () => {
    for (const environment of ENVIRONMENTS) {
      const keys = Object.keys(read(environment));
      for (const flavour of [appstore, development]) {
        expect(Object.keys(flavour).filter(key => keys.includes(key))).toEqual(
          [],
        );
      }
    }
  });

  it('make the App Store flavour prepaid, production APNs and fully locked', () => {
    expect(appstore.funding_mode).toBe('prepaid');
    expect(appstore.env).toBe('production');
    for (const key of POLICY_KEYS) {
      expect([key, appstore[key]]).toEqual([
        key,
        expect.stringMatching(/^(On|Off)$/),
      ]);
    }
    for (const key of [
      'content_filter_policy',
      'reporting_policy',
      'eula_policy',
      'local_block_policy',
    ]) {
      expect([key, appstore[key]]).toEqual([key, 'On']);
    }
    expect(appstore.store_and_forward_control).toBe('hide');
  });

  it('make the development flavour self-funded, sandbox APNs and fully open', () => {
    expect(development.funding_mode).toBe('self_funded');
    expect(development.env).toBe('sandbox');
    for (const key of POLICY_KEYS) {
      expect([key, development[key]]).toEqual([
        key,
        expect.stringMatching(/^Default(On|Off)$/),
      ]);
    }
    expect(development.store_and_forward_control).toBe('show');
  });

  it('give each flavour its own app name (issue #111)', () => {
    expect(appstore.app_name).toBe('Bingler');
    expect(development.app_name).toBe('Bingle Client');
  });

  it('give each flavour its own app IDs (issue #111)', () => {
    expect(appstore.ios_bundle_id).toBe('com.creatotronik.bingler');
    expect(appstore.android_application_id).toBe('com.creatotronik.bingler');
    expect(development.ios_bundle_id).toBe('com.bingle.bingle-ux.ios');
    expect(development.android_application_id).toBe('com.bingle_ux');
  });

  it('default the Xcode bundle ID to the development flavour', () => {
    const xcconfig = readFileSync(
      join(ROOT, 'ios/BuildFlavour.xcconfig'),
      'utf8',
    );
    expect(xcconfig).toContain(
      `BINGLE_BUNDLE_ID = ${development.ios_bundle_id}\n`,
    );
    expect(xcconfig).toContain('#include? "BuildFlavour.generated.xcconfig"');
  });
});

describe('select_network', () => {
  // A scratch copy of the config sources, so the script never touches the checkout's.
  const scratch = () => {
    const dir = mkdtempSync(join(tmpdir(), 'select-network-'));
    for (const name of [
      'nodely_staging_testnet_node.json',
      'nodely_deployed_mainnet_node.json',
      ...ENVIRONMENTS,
      'application_build_flavour_appstore.json',
      'application_build_flavour_development.json',
    ]) {
      copyFileSync(join(ROOT, name), join(dir, name));
    }
    mkdirSync(join(dir, 'android/app/src/main/assets'), { recursive: true });
    return dir;
  };

  const select = (dir, ...args) =>
    execFileSync(
      'bash',
      [
        '-c',
        'source "$0" && select_network "$@"',
        join(ROOT, 'scripts/select_network.sh'),
        args[0] ?? '',
        dir,
        ...args.slice(1),
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );

  const merged = dir =>
    JSON.parse(
      readFileSync(join(dir, 'application_build_config.json'), 'utf8'),
    );

  it('defaults to the development flavour, as existing callers expect', () => {
    const dir = scratch();
    select(dir, 'testnet');
    expect(merged(dir)).toMatchObject({
      funding_mode: 'self_funded',
      notify_gateway_url: read('application_build_config_staging.json')
        .notify_gateway_url,
      content_filter_policy: 'DefaultOn',
    });
    expect(readFileSync(join(dir, 'nodely_node.json'), 'utf8')).toBe(
      readFileSync(join(dir, 'nodely_staging_testnet_node.json'), 'utf8'),
    );
  });

  it('builds the App Store config on MainNet', () => {
    const dir = scratch();
    select(dir, 'mainnet', 'appstore');
    expect(merged(dir)).toMatchObject({
      funding_mode: 'prepaid',
      env: 'production',
      notify_gateway_url: read('application_build_config_deployed.json')
        .notify_gateway_url,
      notify_policy: 'On',
    });
  });

  const xcconfig = dir =>
    readFileSync(join(dir, 'ios/BuildFlavour.generated.xcconfig'), 'utf8');

  it.each([
    ['development', ['testnet'], 'com.bingle.bingle-ux.ios'],
    ['appstore', ['mainnet', 'appstore'], 'com.creatotronik.bingler'],
  ])('writes the %s bundle ID for Xcode', (_flavour, args, bundleId) => {
    const dir = scratch();
    select(dir, ...args);
    expect(xcconfig(dir)).toContain(`BINGLE_BUNDLE_ID = ${bundleId}\n`);
    expect(merged(dir).ios_bundle_id).toBe(bundleId);
  });

  it.each([['ios_bundle_id'], ['android_application_id']])(
    'refuses a flavour without a valid %s',
    key => {
      const dir = scratch();
      const path = join(dir, 'application_build_flavour_development.json');
      writeFileSync(
        path,
        JSON.stringify({
          ...read('application_build_flavour_development.json'),
          [key]: 'not an id',
        }),
      );
      expect(() => select(dir, 'testnet')).toThrow(
        new RegExp(`${key} .* not a valid app ID`),
      );
    },
  );

  it.each([
    ['development', ['testnet'], 'Bingle Client'],
    ['appstore', ['mainnet', 'appstore'], 'Bingler'],
  ])('names the %s build', (_flavour, args, name) => {
    const dir = scratch();
    select(dir, ...args);
    expect(merged(dir).app_name).toBe(name);
  });

  it.each([
    ['missing', undefined],
    ['blank', '  '],
  ])('refuses a flavour with a %s app_name', (_label, value) => {
    const dir = scratch();
    const path = join(dir, 'application_build_flavour_development.json');
    writeFileSync(
      path,
      JSON.stringify({
        ...read('application_build_flavour_development.json'),
        app_name: value,
      }),
    );
    expect(() => select(dir, 'testnet')).toThrow(
      /app_name .* missing or blank/,
    );
  });

  it('lets a development build be prepaid, with the App Store app IDs', () => {
    const dir = scratch();
    select(dir, 'testnet', 'development', 'prepaid');
    expect(merged(dir)).toMatchObject({
      app_name: 'Bingle Client',
      funding_mode: 'prepaid',
      env: 'sandbox',
      ios_bundle_id: 'com.creatotronik.bingler',
      android_application_id: 'com.creatotronik.bingler',
    });
    expect(xcconfig(dir)).toContain(
      'BINGLE_BUNDLE_ID = com.creatotronik.bingler\n',
    );
  });

  it('keeps the development app IDs for a self-funded development build', () => {
    const dir = scratch();
    select(dir, 'testnet', 'development', 'self_funded');
    expect(merged(dir)).toMatchObject({
      ios_bundle_id: 'com.bingle.bingle-ux.ios',
      android_application_id: 'com.bingle_ux',
    });
  });

  it.each([
    [['testnet', 'appstore'], /MainNet only/],
    [['mainnet', 'appstore', 'self_funded'], /always prepaid/],
    [['mainnet', 'appstore', 'prepaid'], /always prepaid/],
    [['mainnet', 'development', 'free'], /unknown funding mode/],
    [['mainnet', 'beta'], /unknown flavour/],
    [['devnet'], /unknown network/],
  ])('refuses %j', (args, message) => {
    const dir = scratch();
    expect(() => select(dir, ...args)).toThrow(message);
  });

  it('refuses a key set in both the environment and the flavour', () => {
    const dir = scratch();
    const path = join(dir, 'application_build_config_staging.json');
    writeFileSync(
      path,
      JSON.stringify({
        ...read('application_build_config_staging.json'),
        env: 'sandbox',
      }),
    );
    expect(() => select(dir, 'testnet')).toThrow(/env set in both/);
  });
});
