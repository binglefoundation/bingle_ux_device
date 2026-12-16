import { execFileSync } from 'child_process';
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

// A flavour that extends another (`"extends": "generic"` in its flavour.json) holds
// only what differs, and takes the rest from the base in the checkout, so a later
// change to the base reaches it. A personal copy of the whole generic flavour missed
// `best_ip_family` when it was added to generic's TestNet environment.

const { flavourBundleId } = require('../scripts/asc_notes');

const ROOT = join(__dirname, '..');
const GENERIC = 'flavours/generic';
const LOCKED = '__fixtures__/flavours/locked';
const read = name => JSON.parse(readFileSync(join(ROOT, name), 'utf8'));
const TEAM = 'AAAAAAAAA1';

// A scratch copy of the config sources, so the script never touches the checkout's.
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), 'flavour-extends-'));
  for (const name of [
    'nodely_staging_testnet_node.json',
    'nodely_deployed_mainnet_node.json',
    'package.json',
  ]) {
    copyFileSync(join(ROOT, name), join(dir, name));
  }
  cpSync(join(ROOT, GENERIC), join(dir, GENERIC), { recursive: true });
  cpSync(join(ROOT, LOCKED), join(dir, 'flavours/locked'), {
    recursive: true,
  });
  mkdirSync(join(dir, 'android/app/src/main/assets'), { recursive: true });
  return dir;
};

const writeJson = (file, value) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value));
};

// A personal flavour outside the checkout: flavour.json and any other files given.
const personal = (flavour, files = {}) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'flavour-')), 'my_app');
  mkdirSync(dir);
  writeJson(join(dir, 'flavour.json'), flavour);
  for (const [name, value] of Object.entries(files)) {
    writeJson(join(dir, name), value);
  }
  return dir;
};

const OVERRIDES = {
  extends: 'generic',
  ios_bundle_id: 'org.example.my-app',
  ios_team_id: TEAM,
  app_name: 'My App',
};

const select = (dir, ...args) =>
  execFileSync(
    'bash',
    [
      '-c',
      'source "$0" && select_network "$@"',
      join(ROOT, 'scripts/select_network.sh'),
      args[0],
      dir,
      ...args.slice(1),
    ],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, DEVELOPMENT_TEAM: '' },
    },
  );

const output = (dir, name) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
const merged = dir => output(dir, 'application_build_config.json');
const terms = dir => output(dir, 'application_terms.json');
const xcconfig = dir =>
  readFileSync(join(dir, 'ios/BuildFlavour.generated.xcconfig'), 'utf8');

describe('a flavour that extends generic', () => {
  it('takes its overrides on top of the base flavour.json', () => {
    const dir = scratch();
    const said = select(dir, 'testnet', personal(OVERRIDES));
    const { extends: _name, ios_team_id: _team, ...shown } = OVERRIDES;
    const {
      ios_team_id: _baseTeam,
      appstore_signing: _signing,
      ...base
    } = read(`${GENERIC}/flavour.json`);
    expect(merged(dir)).toMatchObject({ ...base, ...shown });
    expect(merged(dir)).not.toHaveProperty('extends');
    expect(merged(dir)).not.toHaveProperty('ios_team_id');
    expect(xcconfig(dir)).toContain('BINGLE_BUNDLE_ID = org.example.my-app\n');
    expect(xcconfig(dir)).toContain(`BINGLE_DEVELOPMENT_TEAM = ${TEAM}\n`);
    expect(xcconfig(dir)).toContain('from the my_app flavour');
    expect(said).toMatch(/, extending .*flavours\/generic\)/);
  });

  it.each([['testnet'], ['mainnet']])(
    'takes the %s environment and the terms it lacks from the base',
    network => {
      const dir = scratch();
      select(dir, network, personal(OVERRIDES));
      expect(merged(dir)).toMatchObject(
        read(`${GENERIC}/environment_${network}.json`),
      );
      expect(terms(dir)).toEqual(read(`${GENERIC}/terms.json`));
    },
  );

  it("picks up a later change to the base's environment file", () => {
    const dir = scratch();
    const flavour = personal(OVERRIDES);
    const environmentPath = join(dir, GENERIC, 'environment_testnet.json');
    const { best_ip_family: _best, ...before } = read(
      `${GENERIC}/environment_testnet.json`,
    );
    writeJson(environmentPath, before);
    select(dir, 'testnet', flavour);
    expect(merged(dir)).not.toHaveProperty('best_ip_family');
    // The base gains a key, as generic's TestNet file gained best_ip_family.
    writeJson(environmentPath, { ...before, best_ip_family: true });
    select(dir, 'testnet', flavour);
    expect(merged(dir)).toHaveProperty('best_ip_family', true);
  });

  it("merges its own environment file key by key with the base's", () => {
    const dir = scratch();
    const gateway = 'https://notify.example.org';
    select(
      dir,
      'testnet',
      personal(OVERRIDES, {
        'environment_testnet.json': {
          ipv6_triangle_test: false,
          notify_gateway_url: gateway,
        },
      }),
    );
    expect(merged(dir)).toMatchObject({
      ...read(`${GENERIC}/environment_testnet.json`),
      ipv6_triangle_test: false,
      notify_gateway_url: gateway,
    });
    // The other network still has the base's alone.
    select(
      dir,
      'mainnet',
      personal(OVERRIDES, {
        'environment_testnet.json': { ipv6_triangle_test: false },
      }),
    );
    expect(merged(dir)).not.toHaveProperty('ipv6_triangle_test');
  });

  it('uses its own terms whole, not merged with the base', () => {
    const dir = scratch();
    const own = read(`${LOCKED}/terms.json`);
    select(dir, 'testnet', personal(OVERRIDES, { 'terms.json': own }));
    expect(terms(dir)).toEqual(own);
  });

  it('can be a flavour under flavours/', () => {
    const dir = scratch();
    writeJson(join(dir, 'flavours/mine/flavour.json'), OVERRIDES);
    select(dir, 'testnet', 'mine');
    expect(merged(dir).app_name).toBe('My App');
  });

  it.each([
    ['a missing base', 'nope', /extends in .* is "nope"; expected the name/],
    ['a path', '../generic', /extends in .* is "..\/generic"/],
    ['a blank name', '', /extends in .* is ""/],
    ['not a name', 7, /extends in .* is 7/],
  ])('refuses %s, keeping the last config', (_label, name, message) => {
    const dir = scratch();
    select(dir, 'testnet');
    expect(() =>
      select(dir, 'testnet', personal({ ...OVERRIDES, extends: name })),
    ).toThrow(message);
    expect(merged(dir).app_name).toBe('Bingle Client');
  });

  it('refuses a base that extends another, or itself', () => {
    const dir = scratch();
    writeJson(join(dir, 'flavours/mine/flavour.json'), OVERRIDES);
    expect(() =>
      select(dir, 'testnet', personal({ ...OVERRIDES, extends: 'mine' })),
    ).toThrow(/extends mine, which extends another/);
    writeJson(join(dir, 'flavours/mine/flavour.json'), {
      ...OVERRIDES,
      extends: 'mine',
    });
    expect(() => select(dir, 'testnet', 'mine')).toThrow(/extends itself/);
  });

  // The checks apply to the merged result.
  it.each([
    [{ app_name: ' ' }, {}, /app_name .* missing or blank/],
    [{ ios_bundle_id: 'not an id' }, {}, /ios_bundle_id .* not a valid app ID/],
    [{ ios_team_id: 'short' }, {}, /ios_team_id .* not an Apple team ID/],
    [{ env: 'production' }, {}, /env is set in .*signing/],
    [{}, { env: 'production' }, /env is set in .*signing/],
    [{}, { funding_mode: 'prepaid' }, /funding_mode set in both/],
    [{ registrar_url: null }, {}, /registrar_url set in both/],
    [{}, { ios_team_id: TEAM }, /ios_team_id is set in .*environment/],
    [{}, { extends: 'generic' }, /extends is set in .*belongs in flavour/],
  ])(
    'refuses overrides %j and environment %j',
    (fields, environment, message) => {
      const dir = scratch();
      const flavour = personal(
        { ...OVERRIDES, ...fields },
        { 'environment_testnet.json': environment },
      );
      expect(() => select(dir, 'testnet', flavour)).toThrow(message);
    },
  );

  it('refuses a key the base environment has, set in its flavour.json', () => {
    const dir = scratch();
    expect(() =>
      select(
        dir,
        'testnet',
        personal({ ...OVERRIDES, report_handle: '@@my_report' }),
      ),
    ).toThrow(/report_handle set in both/);
  });

  it('refuses a flavour.json that is not an object', () => {
    const dir = scratch();
    const flavour = personal(OVERRIDES);
    writeFileSync(join(flavour, 'flavour.json'), '["generic"]');
    expect(() => select(dir, 'testnet', flavour)).toThrow(
      /must hold a JSON object/,
    );
  });

  it('gives the App Store notes its bundle ID, its own or the base one', () => {
    const flavour = personal(OVERRIDES);
    expect(flavourBundleId(flavour, ROOT)).toBe('org.example.my-app');
    const dir = scratch();
    writeJson(join(dir, 'flavours/mine/flavour.json'), {
      extends: 'generic',
    });
    expect(flavourBundleId('mine', dir)).toBe(
      read(`${GENERIC}/flavour.json`).ios_bundle_id,
    );
  });
});

describe('a flavour without extends', () => {
  it('builds as it is', () => {
    const dir = scratch();
    const flavour = join(mkdtempSync(join(tmpdir(), 'flavour-')), 'locked');
    cpSync(join(ROOT, LOCKED), flavour, { recursive: true });
    select(dir, 'mainnet', 'locked');
    const byName = readFileSync(join(dir, 'application_build_config.json'));
    select(dir, 'mainnet', flavour);
    expect(readFileSync(join(dir, 'application_build_config.json'))).toEqual(
      byName,
    );
    const {
      ios_team_id: _team,
      appstore_signing: _signing,
      ...shown
    } = read(`${LOCKED}/flavour.json`);
    expect(merged(dir)).toEqual({
      ...read(`${LOCKED}/environment_mainnet.json`),
      ...shown,
      env: 'sandbox',
      app_version: read('package.json').version,
      build_number: 1,
    });
    expect(terms(dir)).toEqual(read(`${LOCKED}/terms.json`));
  });

  it.each([['environment_testnet.json'], ['terms.json']])(
    'takes nothing from generic when it lacks %s',
    file => {
      const dir = scratch();
      const flavour = join(mkdtempSync(join(tmpdir(), 'flavour-')), 'my_app');
      cpSync(join(ROOT, GENERIC), flavour, { recursive: true });
      rmSync(join(flavour, file));
      expect(() => select(dir, 'testnet', flavour)).toThrow(
        new RegExp(`not found: .*my_app/${file}`),
      );
      expect(existsSync(join(dir, 'application_build_config.json'))).toBe(
        false,
      );
    },
  );
});
