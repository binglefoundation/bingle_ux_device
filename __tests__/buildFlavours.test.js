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

// The build flavours (issues #106, #111): the tracked config files, and how
// scripts/select_network.sh merges them with the signing.

const ROOT = join(__dirname, '..');
const read = name => JSON.parse(readFileSync(join(ROOT, name), 'utf8'));

const ENVIRONMENTS = [
  'application_build_config_staging.json',
  'application_build_config_deployed.json',
];
const FLAVOURS = [
  'application_build_flavour_generic.json',
  'application_build_flavour_bingler.json',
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
  const bingler = read('application_build_flavour_bingler.json');
  const generic = read('application_build_flavour_generic.json');

  it('share no keys with the environment files', () => {
    for (const environment of ENVIRONMENTS) {
      const keys = Object.keys(read(environment));
      for (const flavour of [bingler, generic]) {
        expect(Object.keys(flavour).filter(key => keys.includes(key))).toEqual(
          [],
        );
      }
    }
  });

  it('leave the APNs environment to the signing', () => {
    for (const name of [...ENVIRONMENTS, ...FLAVOURS]) {
      expect([name, 'env' in read(name)]).toEqual([name, false]);
    }
  });

  it('make the bingler flavour prepaid and fully locked', () => {
    expect(bingler.funding_mode).toBe('prepaid');
    for (const key of POLICY_KEYS) {
      expect([key, bingler[key]]).toEqual([
        key,
        expect.stringMatching(/^(On|Off)$/),
      ]);
    }
    for (const key of [
      'content_filter_policy',
      'reporting_policy',
      'eula_policy',
      'local_block_policy',
      'store_and_forward_policy',
    ]) {
      expect([key, bingler[key]]).toEqual([key, 'On']);
    }
    // Store-and-forward is locked on: held messages for offline recipients,
    // with no control to turn them off.
    expect(bingler.store_and_forward_control).toBe('hide');
  });

  it('make the generic flavour self-funded and fully open', () => {
    expect(generic.funding_mode).toBe('self_funded');
    for (const key of POLICY_KEYS) {
      expect([key, generic[key]]).toEqual([
        key,
        expect.stringMatching(/^Default(On|Off)$/),
      ]);
    }
    expect(generic.store_and_forward_control).toBe('show');
  });

  it('give each flavour its own app name', () => {
    expect(bingler.app_name).toBe('Bingler');
    expect(generic.app_name).toBe('Bingle Client');
  });

  it('give each flavour its own app IDs', () => {
    expect(bingler.ios_bundle_id).toBe('com.creatotronik.bingler');
    expect(bingler.android_application_id).toBe('com.creatotronik.bingler');
    expect(generic.ios_bundle_id).toBe('com.bingle.bingle-ux.ios');
    expect(generic.android_application_id).toBe('com.bingle_ux');
  });

  it('default the Xcode bundle ID to the generic flavour', () => {
    const xcconfig = readFileSync(
      join(ROOT, 'ios/BuildFlavour.xcconfig'),
      'utf8',
    );
    expect(xcconfig).toContain(`BINGLE_BUNDLE_ID = ${generic.ios_bundle_id}\n`);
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
      ...FLAVOURS,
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

  it('defaults to the generic flavour with development signing', () => {
    const dir = scratch();
    select(dir, 'testnet');
    expect(merged(dir)).toMatchObject({
      app_name: 'Bingle Client',
      funding_mode: 'self_funded',
      env: 'sandbox',
      notify_gateway_url: read('application_build_config_staging.json')
        .notify_gateway_url,
      content_filter_policy: 'DefaultOn',
    });
    expect(readFileSync(join(dir, 'nodely_node.json'), 'utf8')).toBe(
      readFileSync(join(dir, 'nodely_staging_testnet_node.json'), 'utf8'),
    );
  });

  it.each([['testnet'], ['mainnet']])(
    'builds a development-signed bingler on %s',
    network => {
      const dir = scratch();
      select(dir, network, 'bingler');
      expect(merged(dir)).toMatchObject({
        app_name: 'Bingler',
        funding_mode: 'prepaid',
        env: 'sandbox',
        ios_bundle_id: 'com.creatotronik.bingler',
        android_application_id: 'com.creatotronik.bingler',
        notify_policy: 'On',
      });
    },
  );

  it('signs a bingler MainNet build for the App Store with production APNs', () => {
    const dir = scratch();
    select(dir, 'mainnet', 'bingler', 'appstore');
    expect(merged(dir)).toMatchObject({
      app_name: 'Bingler',
      funding_mode: 'prepaid',
      env: 'production',
      notify_gateway_url: read('application_build_config_deployed.json')
        .notify_gateway_url,
    });
  });

  const xcconfig = dir =>
    readFileSync(join(dir, 'ios/BuildFlavour.generated.xcconfig'), 'utf8');

  it.each([
    ['generic', ['testnet'], 'com.bingle.bingle-ux.ios'],
    ['bingler', ['testnet', 'bingler'], 'com.creatotronik.bingler'],
  ])('writes the %s bundle ID for Xcode', (_flavour, args, bundleId) => {
    const dir = scratch();
    select(dir, ...args);
    expect(xcconfig(dir)).toContain(`BINGLE_BUNDLE_ID = ${bundleId}\n`);
    expect(merged(dir).ios_bundle_id).toBe(bundleId);
  });

  const withGeneric = (dir, fields) =>
    writeFileSync(
      join(dir, 'application_build_flavour_generic.json'),
      JSON.stringify({
        ...read('application_build_flavour_generic.json'),
        ...fields,
      }),
    );

  it.each([['ios_bundle_id'], ['android_application_id']])(
    'refuses a flavour without a valid %s',
    key => {
      const dir = scratch();
      withGeneric(dir, { [key]: 'not an id' });
      expect(() => select(dir, 'testnet')).toThrow(
        new RegExp(`${key} .* not a valid app ID`),
      );
    },
  );

  it.each([
    ['missing', undefined],
    ['blank', '  '],
  ])('refuses a flavour with a %s app_name', (_label, value) => {
    const dir = scratch();
    withGeneric(dir, { app_name: value });
    expect(() => select(dir, 'testnet')).toThrow(
      /app_name .* missing or blank/,
    );
  });

  it('refuses a flavour that sets env', () => {
    const dir = scratch();
    withGeneric(dir, { env: 'production' });
    expect(() => select(dir, 'testnet')).toThrow(/env is set in .*signing/);
  });

  it.each([
    [['testnet', 'bingler', 'appstore'], /only a bingler MainNet build/],
    [['mainnet', 'generic', 'appstore'], /only a bingler MainNet build/],
    [['mainnet', 'generic', 'adhoc'], /unknown signing/],
    [['mainnet', 'appstore'], /unknown flavour/],
    [['mainnet', 'development'], /unknown flavour/],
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
        funding_mode: 'prepaid',
      }),
    );
    expect(() => select(dir, 'testnet')).toThrow(/funding_mode set in both/);
  });
});
