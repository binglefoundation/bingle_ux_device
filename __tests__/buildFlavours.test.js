import { execFileSync } from 'child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';

// The build flavours (issues #106, #111): the tracked config files, and how
// scripts/select_network.sh merges them with the signing, the version and the
// build number (#116).

const ROOT = join(__dirname, '..');
const read = name => JSON.parse(readFileSync(join(ROOT, name), 'utf8'));

const ENVIRONMENTS = [
  'flavours/generic/environment_testnet.json',
  'flavours/generic/environment_mainnet.json',
  'flavours/bingler/environment_testnet.json',
  'flavours/bingler/environment_mainnet.json',
];
const FLAVOURS = [
  'flavours/generic/flavour.json',
  'flavours/bingler/flavour.json',
];
const TERMS = ['flavours/generic/terms.json', 'flavours/bingler/terms.json'];
const POLICY_KEYS = [
  'notify_policy',
  'store_and_forward_policy',
  'content_filter_policy',
  'reporting_policy',
  'eula_policy',
  'local_block_policy',
  'global_block_policy',
];

describe('build flavour files', () => {
  const bingler = read('flavours/bingler/flavour.json');
  const generic = read('flavours/generic/flavour.json');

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
      'global_block_policy',
      'store_and_forward_policy',
    ]) {
      expect([key, bingler[key]]).toEqual([key, 'On']);
    }
    // Store-and-forward is locked on: held messages for offline recipients,
    // with no control to turn them off.
    expect(bingler.store_and_forward_control).toBe('hide');
  });

  // Issue #208, App Store guideline 2.5.19: the App Store build is always
  // dual-stack, with no IP family control.
  it('make the bingler flavour dual-stack with no IP family control', () => {
    expect(bingler.ip_family).toBe('auto');
    expect(bingler.ip_family_control).toBe('hide');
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

  it('make the generic flavour dual-stack with the IP family control shown', () => {
    expect(generic.ip_family).toBe('auto');
    expect(generic.ip_family_control).toBe('show');
  });

  it('give each flavour its own terms, and the generic ones no product name', () => {
    const [genericTerms, binglerTerms] = TERMS.map(read);
    expect(genericTerms.id).not.toBe(binglerTerms.id);
    expect(JSON.stringify(genericTerms)).not.toMatch(/bingler|creatotronik/i);
    // Only Bingler's users have records from before ids; generic ones are asked.
    expect(binglerTerms.accepts_records_without_id).toBe(true);
    expect(genericTerms.accepts_records_without_id).toBeUndefined();
  });

  // Issue #225: only a bundle ID the gateway pushes for can register; sending
  // alerts, which needs the gateway URL, stays with both.
  it('register only the bingler flavour for push, and let both send alerts', () => {
    expect(bingler.push_registration).toBe('on');
    expect(generic.push_registration).toBe('off');
    for (const environment of ENVIRONMENTS) {
      expect(read(environment).notify_gateway_url).toMatch(/^https:/);
    }
    expect(generic.notify_policy).toBe('DefaultOn');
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

  it('give the Xcode target its version and build number from the flavour settings', () => {
    const pbxproj = readFileSync(
      join(ROOT, 'ios/bingle_ux.xcodeproj/project.pbxproj'),
      'utf8',
    );
    expect(pbxproj).not.toMatch(
      /MARKETING_VERSION = (?!"\$\(BINGLE_MARKETING_VERSION\)")/,
    );
    expect(pbxproj).not.toMatch(
      /CURRENT_PROJECT_VERSION = (?!"\$\(BINGLE_BUILD_NUMBER\)")/,
    );
    const xcconfig = readFileSync(
      join(ROOT, 'ios/BuildFlavour.xcconfig'),
      'utf8',
    );
    expect(xcconfig).toContain('BINGLE_MARKETING_VERSION = 0.0.0\n');
    expect(xcconfig).toContain('BINGLE_BUILD_NUMBER = 1\n');
  });
});

describe('select_network', () => {
  // A scratch copy of the config sources, so the script never touches the checkout's.
  const scratch = () => {
    const dir = mkdtempSync(join(tmpdir(), 'select-network-'));
    for (const name of [
      'nodely_staging_testnet_node.json',
      'nodely_deployed_mainnet_node.json',
      'package.json',
      ...ENVIRONMENTS,
      ...FLAVOURS,
      ...TERMS,
    ]) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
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
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env },
      },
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
      notify_gateway_url: read('flavours/generic/environment_testnet.json')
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
    select(dir, 'mainnet', 'bingler', 'appstore', '7');
    expect(merged(dir)).toMatchObject({
      app_name: 'Bingler',
      funding_mode: 'prepaid',
      env: 'production',
      notify_gateway_url: read('flavours/generic/environment_mainnet.json')
        .notify_gateway_url,
    });
  });

  it('signs a bingler TestNet build for the App Store with the staging stack', () => {
    const dir = scratch();
    select(dir, 'testnet', 'bingler', 'appstore', '7');
    expect(merged(dir)).toMatchObject({
      app_name: 'Bingler',
      funding_mode: 'prepaid',
      env: 'production',
      registrar_url: read('flavours/generic/environment_testnet.json')
        .registrar_url,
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
      join(dir, 'flavours/generic/flavour.json'),
      JSON.stringify({
        ...read('flavours/generic/flavour.json'),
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
    [['testnet', 'generic', 'appstore', '7'], /can't be signed for the App/],
    [['mainnet', 'generic', 'appstore', '7'], /can't be signed for the App/],
    [['mainnet', 'generic', 'adhoc'], /unknown signing/],
    [['mainnet', 'appstore'], /unknown flavour/],
    [['mainnet', 'development'], /unknown flavour/],
    [['devnet'], /unknown network/],
  ])('refuses %j', (args, message) => {
    const dir = scratch();
    expect(() => select(dir, ...args)).toThrow(message);
  });

  // Issue #224: each flavour asks its users to accept its own terms.
  const bundledTerms = dir =>
    JSON.parse(readFileSync(join(dir, 'application_terms.json'), 'utf8'));

  it("bundles the selected flavour's terms, replacing the last ones", () => {
    const dir = scratch();
    select(dir, 'testnet', 'bingler');
    expect(bundledTerms(dir)).toEqual(read('flavours/bingler/terms.json'));
    select(dir, 'testnet');
    expect(bundledTerms(dir)).toEqual(read('flavours/generic/terms.json'));
  });

  it('refuses a flavour with no terms', () => {
    const dir = scratch();
    rmSync(join(dir, 'flavours/generic/terms.json'));
    expect(() => select(dir, 'testnet')).toThrow(
      /flavours\/generic\/terms\.json/,
    );
  });

  it('refuses terms that are not valid JSON', () => {
    const dir = scratch();
    writeFileSync(join(dir, 'flavours/generic/terms.json'), '{');
    expect(() => select(dir, 'testnet')).toThrow(/not valid JSON/);
  });

  it.each([
    ['id', undefined],
    ['id', ' '],
    ['accepts_records_without_id', 'yes'],
    ['version', '2'],
    ['version', 0],
    ['title', ''],
    ['terms_url', 'http://example.org'],
    ['privacy_url', undefined],
    ['privacy_url', ''],
    ['sections', []],
    ['sections', [{ heading: 'No text' }]],
    ['sections', [{ paragraphs: [] }]],
    ['sections', [{ paragraphs: 'not a list' }]],
    ['sections', [{ paragraphs: [''] }]],
    ['sections', [null]],
  ])('refuses terms whose %s is %j, keeping the last config', (key, value) => {
    const dir = scratch();
    select(dir, 'testnet', 'bingler');
    writeFileSync(
      join(dir, 'flavours/generic/terms.json'),
      JSON.stringify({
        ...read('flavours/generic/terms.json'),
        [key]: value,
      }),
    );
    expect(() => select(dir, 'testnet')).toThrow(
      new RegExp(`${key} in .* not valid`),
    );
    expect(merged(dir).app_name).toBe('Bingler');
    expect(bundledTerms(dir).id).toBe('bingler');
  });

  const VERSION = read('package.json').version;

  it('sets the version from package.json and the given build number', () => {
    const dir = scratch();
    select(dir, 'mainnet', 'bingler', 'appstore', '42');
    expect(merged(dir)).toMatchObject({
      app_version: VERSION,
      build_number: 42,
    });
    expect(xcconfig(dir)).toContain(`BINGLE_MARKETING_VERSION = ${VERSION}\n`);
    expect(xcconfig(dir)).toContain('BINGLE_BUILD_NUMBER = 42\n');
  });

  it('numbers the build by the commit count of a git checkout', () => {
    const dir = scratch();
    const git = (...args) =>
      execFileSync(
        'git',
        [
          '-C',
          dir,
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.org',
          ...args,
        ],
        { stdio: 'ignore' },
      );
    git('init', '-q');
    git('commit', '-q', '--allow-empty', '-m', 'one');
    git('commit', '-q', '--allow-empty', '-m', 'two');
    git('commit', '-q', '--allow-empty', '-m', 'three');
    select(dir, 'mainnet', 'bingler', 'appstore');
    expect(merged(dir).build_number).toBe(3);
    expect(xcconfig(dir)).toContain('BINGLE_BUILD_NUMBER = 3\n');
  });

  it('numbers a development build 1 outside a git checkout', () => {
    const dir = scratch();
    select(dir, 'testnet');
    expect(merged(dir)).toMatchObject({
      app_version: VERSION,
      build_number: 1,
    });
  });

  it('refuses App Store signing with no build number outside a git checkout', () => {
    const dir = scratch();
    expect(() => select(dir, 'mainnet', 'bingler', 'appstore')).toThrow(
      /not a git checkout; pass a build number/,
    );
  });

  it.each([['0'], ['-1'], ['1.5'], ['abc'], ['1000000000']])(
    'refuses build number %s',
    buildNumber => {
      const dir = scratch();
      expect(() =>
        select(dir, 'testnet', 'generic', 'development', buildNumber),
      ).toThrow(/not a positive integer/);
    },
  );

  it('refuses a package.json version Apple would reject', () => {
    const dir = scratch();
    writeFileSync(
      join(dir, 'package.json'),
      JSON.stringify({ ...read('package.json'), version: '0.3.26-beta.1' }),
    );
    expect(() => select(dir, 'testnet')).toThrow(/up to three integers/);
  });

  it.each([['app_version'], ['build_number']])(
    'refuses a flavour that sets %s',
    key => {
      const dir = scratch();
      withGeneric(dir, { [key]: key === 'build_number' ? 9 : '9.9.9' });
      expect(() => select(dir, 'testnet')).toThrow(
        new RegExp(`${key} is set in .*; it comes from`),
      );
    },
  );

  // Issue #227: the flavour is a directory, which can be outside the checkout.
  const external = (name, fields = {}, environment = {}) => {
    const dir = join(mkdtempSync(join(tmpdir(), 'flavour-')), name);
    mkdirSync(dir);
    const write = (file, value) =>
      writeFileSync(join(dir, file), JSON.stringify(value));
    write('flavour.json', {
      ...read('flavours/generic/flavour.json'),
      app_name: 'My App',
      ...fields,
    });
    write('terms.json', {
      ...read('flavours/generic/terms.json'),
      id: 'my-app',
    });
    for (const network of ['testnet', 'mainnet']) {
      write(`environment_${network}.json`, {
        ...read(`flavours/generic/environment_${network}.json`),
        registrar_url: `https://${network}.example.org`,
        ...environment,
      });
    }
    return dir;
  };

  it.each([['testnet'], ['mainnet']])(
    'builds a directory outside the checkout on %s without dirtying it',
    network => {
      const dir = scratch();
      copyFileSync(join(ROOT, '.gitignore'), join(dir, '.gitignore'));
      const git = (...args) =>
        execFileSync(
          'git',
          [
            '-C',
            dir,
            '-c',
            'user.name=t',
            '-c',
            'user.email=t@example.org',
            '-c',
            'commit.gpgsign=false',
            ...args,
          ],
          { encoding: 'utf8' },
        );
      git('init', '-q');
      git('add', '-A');
      git('commit', '-q', '-m', 'all');
      const flavour = external('my_app');
      const before = readdirSync(flavour);
      select(dir, network, flavour);
      expect(merged(dir)).toMatchObject({
        app_name: 'My App',
        registrar_url: `https://${network}.example.org`,
        env: 'sandbox',
      });
      expect(bundledTerms(dir).id).toBe('my-app');
      expect(xcconfig(dir)).toContain('from the my_app flavour');
      expect(git('status', '--porcelain')).toBe('');
      expect(git('ls-files', 'flavours')).toContain('flavours/generic');
      expect(readdirSync(flavour)).toEqual(before);
    },
  );

  it('takes a path relative to the current directory, with a trailing slash', () => {
    const dir = scratch();
    const flavour = external('my_app');
    const run = path =>
      execFileSync(
        'bash',
        [
          '-c',
          'cd "$1" && source "$0" && select_network testnet "$2" "$3"',
          join(ROOT, 'scripts/select_network.sh'),
          dirname(flavour),
          dir,
          path,
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
    run('./my_app/');
    expect(merged(dir).app_name).toBe('My App');
    // Without a slash it is the name of a built-in flavour.
    expect(() => run('my_app')).toThrow(/unknown flavour/);
  });

  it.each([['flavour.json'], ['environment_testnet.json'], ['terms.json']])(
    'refuses a directory without %s, keeping the last config',
    file => {
      const dir = scratch();
      select(dir, 'testnet');
      const flavour = external('my_app');
      rmSync(join(flavour, file));
      expect(() => select(dir, 'testnet', flavour)).toThrow(
        new RegExp(`not found: .*${file}`),
      );
      expect(merged(dir).app_name).toBe('Bingle Client');
      expect(bundledTerms(dir).id).not.toBe('my-app');
    },
  );

  it.each([['my app'], ['-x'], ['a;b']])(
    'refuses a directory named %j, which names the build',
    name => {
      const dir = scratch();
      expect(() => select(dir, 'testnet', external(name))).toThrow(
        /flavour directory name/,
      );
    },
  );

  it.each([['.'], ['..'], ['/no/such/flavour'], ['my_app']])(
    'refuses %s as a flavour',
    flavour => {
      expect(() => select(scratch(), 'testnet', flavour)).toThrow(
        /unknown flavour/,
      );
    },
  );

  // Issue #228: App Store signing and the team are the flavour's.
  describe('signing', () => {
    const saved = process.env.DEVELOPMENT_TEAM;
    beforeEach(() => {
      delete process.env.DEVELOPMENT_TEAM;
    });
    afterEach(() => {
      delete process.env.DEVELOPMENT_TEAM;
      if (saved !== undefined) process.env.DEVELOPMENT_TEAM = saved;
    });
    const TEAM = 'AAAAAAAAA1';
    const OTHER = 'BBBBBBBBB2';

    it('signs any directory that allows it for the App Store, with its team', () => {
      const dir = scratch();
      const flavour = external('my_app', {
        appstore_signing: true,
        ios_team_id: TEAM,
      });
      select(dir, 'mainnet', flavour, 'appstore', '7');
      expect(merged(dir).env).toBe('production');
      expect(xcconfig(dir)).toContain(`BINGLE_DEVELOPMENT_TEAM = ${TEAM}\n`);
    });

    it.each([
      [{ appstore_signing: false }, /can't be signed for the App Store/],
      [{ appstore_signing: undefined }, /can't be signed for the App Store/],
      [{ appstore_signing: 'true' }, /must be true or false/],
      [{ appstore_signing: true, ios_team_id: '' }, /needs ios_team_id/],
      [{ appstore_signing: true, ios_team_id: undefined }, /needs ios_team_id/],
    ])(
      'refuses App Store signing of a flavour called bingler with %j',
      (fields, message) => {
        const dir = scratch();
        select(dir, 'testnet');
        expect(() =>
          select(dir, 'mainnet', external('bingler', fields), 'appstore', '7'),
        ).toThrow(message);
        expect(merged(dir).env).toBe('sandbox');
      },
    );

    it.each([['short'], ['AAAAAAAAA1; x'], [7], [null]])(
      'refuses %j as a team',
      team => {
        expect(() =>
          select(
            scratch(),
            'testnet',
            external('my_app', { ios_team_id: team }),
          ),
        ).toThrow(/ios_team_id .* not an Apple team ID/);
      },
    );

    it('lets DEVELOPMENT_TEAM override the team for development signing only', () => {
      const dir = scratch();
      const flavour = external('my_app', {
        appstore_signing: true,
        ios_team_id: TEAM,
      });
      process.env.DEVELOPMENT_TEAM = OTHER;
      select(dir, 'testnet', flavour);
      expect(xcconfig(dir)).toContain(`BINGLE_DEVELOPMENT_TEAM = ${OTHER}\n`);
      expect(() => select(dir, 'mainnet', flavour, 'appstore', '7')).toThrow(
        /unset it for App Store signing/,
      );
      process.env.DEVELOPMENT_TEAM = TEAM;
      select(dir, 'mainnet', flavour, 'appstore', '7');
      expect(merged(dir).env).toBe('production');
      process.env.DEVELOPMENT_TEAM = 'x y';
      expect(() => select(dir, 'testnet', flavour)).toThrow(
        /DEVELOPMENT_TEAM is not/,
      );
    });

    it('needs no team for development', () => {
      const dir = scratch();
      select(dir, 'testnet', external('my_app', { ios_team_id: undefined }));
      expect(xcconfig(dir)).toMatch(/^BINGLE_DEVELOPMENT_TEAM = $/m);
    });

    it('keeps the signing settings out of the bundled config', () => {
      const dir = scratch();
      select(dir, 'mainnet', 'bingler', 'appstore', '7');
      expect(merged(dir)).not.toHaveProperty('ios_team_id');
      expect(merged(dir)).not.toHaveProperty('appstore_signing');
    });

    it.each([['ios_team_id'], ['appstore_signing']])(
      'refuses %s in an environment file',
      key => {
        const flavour = external('my_app', {}, { [key]: true });
        expect(() => select(scratch(), 'testnet', flavour)).toThrow(
          new RegExp(`${key} is set in`),
        );
      },
    );

    it('lets only the bingler flavour into the App Store, of the built-in ones', () => {
      expect(read('flavours/bingler/flavour.json').appstore_signing).toBe(true);
      expect(read('flavours/generic/flavour.json').appstore_signing).toBe(
        false,
      );
    });

    // Issue #226: the entitlements follow the settings that use them.
    const entitlementKeys = settings => {
      const name = settings.match(/^BINGLE_ENTITLEMENTS = (.*)$/m)[1];
      const text = readFileSync(
        join(ROOT, `ios/bingle_ux/${name}.entitlements`),
        'utf8',
      );
      return [...text.matchAll(/<key>([^<]*)<\/key>/g)].map(match => match[1]);
    };
    const PUSH = 'aps-environment';
    const ATTEST = 'com.apple.developer.devicecheck.appattest-environment';
    const GROUP = 'com.apple.security.application-groups';

    it.each([
      ['generic', 'development', [GROUP]],
      ['bingler', 'development', [PUSH, ATTEST, GROUP]],
      ['bingler', 'appstore', [PUSH, ATTEST, GROUP]],
    ])('signs %s for %s with %j', (flavour, signing, keys) => {
      const dir = scratch();
      select(dir, 'mainnet', flavour, signing, '7');
      expect(entitlementKeys(xcconfig(dir))).toEqual(keys);
    });

    it.each([
      ['on', 'prepaid', [PUSH, ATTEST, GROUP]],
      ['on', 'self_funded', [PUSH, GROUP]],
      ['off', 'prepaid', [ATTEST, GROUP]],
      ['off', 'self_funded', [GROUP]],
      // The app reads these as no push and prepaid.
      [undefined, undefined, [ATTEST, GROUP]],
    ])(
      'signs a directory with push %s and %s funding with %j',
      (push, funding, keys) => {
        const dir = scratch();
        select(
          dir,
          'testnet',
          external('my_app', {
            push_registration: push,
            funding_mode: funding,
          }),
        );
        expect(entitlementKeys(xcconfig(dir))).toEqual(keys);
      },
    );

    it.each([
      ['push_registration', 'On'],
      ['push_registration', true],
      ['push_registration', null],
      ['funding_mode', 'selfFunded'],
      ['funding_mode', ''],
    ])('refuses a %s of %j, keeping the last settings', (key, value) => {
      const dir = scratch();
      select(dir, 'testnet', 'bingler');
      const before = xcconfig(dir);
      expect(() =>
        select(dir, 'testnet', external('my_app', { [key]: value })),
      ).toThrow(new RegExp(`${key} in .* expected`));
      expect(xcconfig(dir)).toBe(before);
    });

    it('gives Xcode the entitlements, by default the app group alone', () => {
      const text = name => readFileSync(join(ROOT, name), 'utf8');
      expect(entitlementKeys(text('ios/BuildFlavour.xcconfig'))).toEqual([
        GROUP,
      ]);
      expect(
        text('ios/bingle_ux.xcodeproj/project.pbxproj').match(
          /CODE_SIGN_ENTITLEMENTS = "?bingle_ux\/[^;]*;/g,
        ),
      ).toEqual(
        Array(2).fill(
          'CODE_SIGN_ENTITLEMENTS = "bingle_ux/$(BINGLE_ENTITLEMENTS).entitlements";',
        ),
      );
    });

    it('signs push and App Attest for development, as exports replace them', () => {
      for (const name of ['_push', '_attest', '_push_attest']) {
        const text = readFileSync(
          join(ROOT, `ios/bingle_ux/bingle_ux${name}.entitlements`),
          'utf8',
        );
        const values = [
          ...text.matchAll(/-environment<\/key>\s*<string>([^<]*)</g),
        ];
        expect(values.length).toBe(name === '_push_attest' ? 2 : 1);
        expect(values.map(match => match[1])).toEqual(
          values.map(() => 'development'),
        );
      }
    });

    it('leaves no team or product ID in the scripts or the Xcode project', () => {
      const teams = ['generic', 'bingler'].map(
        name => read(`flavours/${name}/flavour.json`).ios_team_id,
      );
      const files = [
        ...readdirSync(join(ROOT, 'scripts')).map(name => `scripts/${name}`),
        'ios/bingle_ux.xcodeproj/project.pbxproj',
        'ios/BuildFlavour.xcconfig',
      ];
      for (const file of files) {
        const text = readFileSync(join(ROOT, file), 'utf8');
        for (const id of [...teams, 'com.creatotronik']) {
          expect([file, id, text.includes(id)]).toEqual([file, id, false]);
        }
      }
      const pbxproj = readFileSync(
        join(ROOT, 'ios/bingle_ux.xcodeproj/project.pbxproj'),
        'utf8',
      );
      expect(pbxproj.match(/DEVELOPMENT_TEAM = [^;]*;/g)).toEqual(
        Array(4).fill('DEVELOPMENT_TEAM = "$(BINGLE_DEVELOPMENT_TEAM)";'),
      );
    });
  });

  it.each([
    ['the generic flavour as it is', {}, {}, true],
    ['an empty report_handle', {}, { report_handle: '' }, false],
    ['a reporting_policy of Off', { reporting_policy: 'Off' }, {}, false],
  ])('sets reporting from %s', async (_label, fields, environment, enabled) => {
    const dir = scratch();
    select(dir, 'testnet', external('my_app', fields, environment));
    jest.resetModules();
    const RNFS = require('react-native-fs');
    RNFS.readFile.mockResolvedValueOnce(
      readFileSync(join(dir, 'application_build_config.json'), 'utf8'),
    );
    const { getReportingConfig } = require('../src/api/report');
    expect((await getReportingConfig()).enabled).toBe(enabled);
  });

  it('refuses a key set in both the environment and the flavour', () => {
    const dir = scratch();
    const path = join(dir, 'flavours/generic/environment_testnet.json');
    writeFileSync(
      path,
      JSON.stringify({
        ...read('flavours/generic/environment_testnet.json'),
        funding_mode: 'prepaid',
      }),
    );
    expect(() => select(dir, 'testnet')).toThrow(/funding_mode set in both/);
  });
});
