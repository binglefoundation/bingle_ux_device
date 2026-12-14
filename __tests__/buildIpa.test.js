import { execFileSync } from 'child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// scripts/build_ipa.sh's argument checks (issues bingle_ux_rn#106, bingle_ux_rn#118), which run before
// anything is selected or built.

const SCRIPT = join(__dirname, '..', 'scripts/build_ipa.sh');

const buildIpa = (...args) =>
  execFileSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

describe('build_ipa.sh', () => {
  it.each([[['--upload']], [['--testnet', '--flavour', 'locked', '--upload']]])(
    'refuses %j without App Store signing',
    args => {
      expect(() => buildIpa(...args)).toThrow(/--upload needs --appstore/);
    },
  );

  it('refuses to install an App Store build', () => {
    expect(() =>
      buildIpa(
        '--flavour',
        'locked',
        '--appstore',
        '--upload',
        '--install-all',
      ),
    ).toThrow(/can't be installed directly/);
  });

  it('refuses an unknown argument', () => {
    expect(() => buildIpa('--uplaod')).toThrow();
  });

  // Issue bingle_ux_rn#227: the whole script, with a stub xcodebuild, in a git checkout.
  const ROOT = join(__dirname, '..');
  const TEAM = 'AAAAAAAAA1';
  const commitAll = dir => {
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
    return git;
  };
  const checkout = () => {
    const dir = mkdtempSync(join(tmpdir(), 'build-ipa-'));
    for (const name of [
      'scripts',
      'flavours/generic',
      'ios/bingle_ux/Images.xcassets',
      'android/app/src/main/res',
      'package.json',
      '.gitignore',
      'nodely_staging_testnet_node.json',
      'nodely_deployed_mainnet_node.json',
    ]) {
      cpSync(join(ROOT, name), join(dir, name), { recursive: true });
    }
    // A flavour that can be signed for the App Store (bingle_ux_rn#230).
    cpSync(
      join(ROOT, '__fixtures__/flavours/locked'),
      join(dir, 'flavours/locked'),
      { recursive: true },
    );
    mkdirSync(join(dir, 'ios/bingle_ux.xcworkspace'), { recursive: true });
    const bin = mkdtempSync(join(tmpdir(), 'stub-bin-'));
    writeFileSync(
      join(bin, 'xcodebuild'),
      `#!/usr/bin/env bash
while [[ $# -gt 0 ]]; do
  if [[ "$1" == "-exportPath" ]]; then mkdir -p "$2" && touch "$2/app.ipa"; fi
  shift
done
`,
    );
    chmodSync(join(bin, 'xcodebuild'), 0o755);
    const git = commitAll(dir);
    const { DEVELOPMENT_TEAM, ...cleanEnv } = process.env;
    let extraEnv = {};
    const withEnv = values => {
      extraEnv = values;
    };
    const build = (...args) =>
      execFileSync('bash', [join(dir, 'scripts/build_ipa.sh'), ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...cleanEnv,
          ASC_KEY_ID: '',
          ASC_ISSUER_ID: '',
          PATH: `${bin}:${process.env.PATH}`,
          ...extraEnv,
        },
      });
    return { dir, git, build, withEnv };
  };
  const version = require('../package.json').version;

  it('builds the generic flavour with no arguments but a team', () => {
    const { dir, git, build, withEnv } = checkout();
    withEnv({ DEVELOPMENT_TEAM: TEAM });
    build();
    expect(readdirSync(join(dir, 'deliverables'))).toEqual([
      `bingle_ios_${version}_1_generic_mainnet.ipa`,
    ]);
    expect(git('status', '--porcelain')).toBe('');
  });

  it('builds a directory outside the checkout, named after it, without dirtying it', () => {
    const { dir, git, build } = checkout();
    const flavour = join(mkdtempSync(join(tmpdir(), 'flavour-')), 'my_app');
    cpSync(join(ROOT, 'flavours/generic'), flavour, { recursive: true });
    const file = join(flavour, 'flavour.json');
    writeFileSync(
      file,
      JSON.stringify({
        ...JSON.parse(readFileSync(file, 'utf8')),
        ios_team_id: TEAM,
      }),
    );
    build('--testnet', '--flavour', `${flavour}/`);
    expect(readdirSync(join(dir, 'deliverables'))).toEqual([
      `bingle_ios_${version}_1_my_app_testnet.ipa`,
    ]);
    expect(git('status', '--porcelain')).toBe('');
    // So an App Store build from the same checkout isn't refused.
    build('--flavour', 'locked', '--appstore');
    expect(
      existsSync(
        join(
          dir,
          `deliverables/bingle_ios_${version}_1_locked_mainnet_appstore.ipa`,
        ),
      ),
    ).toBe(true);
  });

  // Issue bingle_ux_rn#228: an outside flavour that can be signed for the App Store.
  const overlay = (fields = {}) => {
    const repo = mkdtempSync(join(tmpdir(), 'overlay-'));
    const flavour = join(repo, 'my_app');
    cpSync(join(ROOT, 'flavours/generic'), flavour, { recursive: true });
    const file = join(flavour, 'flavour.json');
    writeFileSync(
      file,
      JSON.stringify({
        ...JSON.parse(readFileSync(file, 'utf8')),
        appstore_signing: true,
        ios_team_id: 'AAAAAAAAA1',
        ...fields,
      }),
    );
    return { repo, flavour };
  };
  const exportOptions = (dir, name = 'ExportOptions') =>
    readFileSync(join(dir, `tmp/ipa-build/${name}.plist`), 'utf8');

  it('signs a committed outside flavour for the App Store, with its team', () => {
    const { dir, build } = checkout();
    const { repo, flavour } = overlay();
    commitAll(repo);
    build('--flavour', flavour, '--appstore');
    expect(readdirSync(join(dir, 'deliverables'))).toEqual([
      `bingle_ios_${version}_1_my_app_mainnet_appstore.ipa`,
    ]);
    expect(exportOptions(dir)).toContain('<string>AAAAAAAAA1</string>');
  });

  // A committed flavour that extends generic takes the files it lacks from the
  // checkout, which has no uncommitted changes either.
  it('signs a committed outside flavour that extends generic for the App Store', () => {
    const { dir, build } = checkout();
    const repo = mkdtempSync(join(tmpdir(), 'overlay-'));
    const flavour = join(repo, 'my_app');
    mkdirSync(flavour);
    writeFileSync(
      join(flavour, 'flavour.json'),
      JSON.stringify({
        extends: 'generic',
        ios_bundle_id: 'org.example.my-app',
        appstore_signing: true,
        ios_team_id: 'AAAAAAAAA1',
      }),
    );
    const git = commitAll(repo);
    build('--flavour', flavour, '--appstore');
    expect(readdirSync(join(dir, 'deliverables'))).toEqual([
      `bingle_ios_${version}_1_my_app_mainnet_appstore.ipa`,
    ]);
    // Its own files must still be committed.
    writeFileSync(join(flavour, 'terms.json'), '{}');
    expect(() => build('--flavour', flavour, '--appstore')).toThrow(
      /flavour directory with no uncommitted changes/,
    );
    writeFileSync(join(repo, '.gitignore'), 'terms.json\n');
    git('add', '.gitignore');
    git('commit', '-q', '-m', 'ignore');
    expect(() => build('--flavour', flavour, '--appstore')).toThrow(
      /needs terms\.json committed/,
    );
  });

  it('uploads with the team and takes the notes from another directory', () => {
    const { dir, build } = checkout();
    const { repo, flavour } = overlay();
    commitAll(repo);
    const notes = mkdtempSync(join(tmpdir(), 'release notes-'));
    const args = ['--flavour', flavour, '--appstore', '--upload'];
    expect(build(...args, '--notes-dir', notes)).toContain(
      `No ${notes}/${version}.md`,
    );
    writeFileSync(join(notes, `${version}.md`), 'x');
    const output = build(...args, '--notes-dir', notes);
    expect(exportOptions(dir, 'UploadOptions')).toContain('AAAAAAAAA1');
    // The command it suggests can be pasted and run as it is.
    const command = output.match(/node scripts\/asc_notes\.js .*/)[0];
    writeFileSync(
      join(notes, `${version}.md`),
      "## What's New\n\n- new\n\n## What to Test\n\n- try it\n",
    );
    expect(
      execFileSync('bash', ['-c', `${command} --dry-run`], {
        cwd: dir,
        encoding: 'utf8',
      }),
    ).toBe('- try it\n');
    expect(() => build(...args, '--notes-dir', `${notes}/none`)).toThrow(
      /release notes directory not found/,
    );
  });

  it.each([
    [
      'an edited file',
      ({ flavour }) => writeFileSync(join(flavour, 'terms.json'), '{}'),
    ],
    [
      'a deleted file',
      ({ flavour }) => rmSync(join(flavour, 'environment_testnet.json')),
    ],
    [
      'an untracked file',
      ({ flavour }) => writeFileSync(join(flavour, 'new.json'), '{}'),
    ],
    [
      'a staged file',
      ({ flavour, git }) => {
        writeFileSync(join(flavour, 'new.json'), '{}');
        git('add', '-A');
      },
    ],
  ])('refuses App Store signing of a flavour with %s', (_label, change) => {
    const { dir, build } = checkout();
    const { repo, flavour } = overlay();
    const git = commitAll(repo);
    change({ flavour, git });
    expect(() => build('--flavour', flavour, '--appstore')).toThrow(
      /flavour directory with no uncommitted changes/,
    );
    expect(existsSync(join(dir, 'application_build_config.json'))).toBe(false);
  });

  it.each([['flavour.json'], ['environment_mainnet.json'], ['terms.json']])(
    'refuses App Store signing with %s ignored by git',
    name => {
      const { build } = checkout();
      const { repo, flavour } = overlay();
      writeFileSync(join(repo, '.gitignore'), `${name}\n`);
      commitAll(repo);
      expect(() => build('--flavour', flavour, '--appstore')).toThrow(
        new RegExp(`needs ${name} committed`),
      );
    },
  );

  it('refuses App Store signing with an icon ignored by git', () => {
    const { build } = checkout();
    const { repo, flavour } = overlay({ icon_background: undefined });
    mkdirSync(join(flavour, 'icons/ios'), { recursive: true });
    writeFileSync(join(flavour, 'icons/ios/icon-1024.png'), 'x');
    writeFileSync(join(repo, '.gitignore'), '*.png\n');
    commitAll(repo);
    expect(() => build('--flavour', flavour, '--appstore')).toThrow(
      /needs every file in .*icons committed/,
    );
  });

  it('refuses App Store signing of a flavour outside git, but builds it for development', () => {
    const { build } = checkout();
    const { flavour } = overlay();
    expect(() => build('--flavour', flavour, '--appstore')).toThrow(
      /flavour directory in a git checkout/,
    );
    build('--flavour', flavour);
  });

  it('ignores changes elsewhere in the repository that holds the flavour', () => {
    const { build } = checkout();
    const { repo, flavour } = overlay();
    commitAll(repo);
    writeFileSync(join(repo, 'elsewhere'), 'x');
    build('--flavour', flavour, '--appstore');
  });

  it('refuses the generic flavour for the App Store', () => {
    const { build } = checkout();
    expect(() => build('--appstore')).toThrow(
      /can't be signed for the App Store/,
    );
  });

  it("signs with the flavour's team, or DEVELOPMENT_TEAM", () => {
    const { dir, build, withEnv } = checkout();
    build('--flavour', overlay().flavour);
    expect(exportOptions(dir)).toContain(`<string>${TEAM}</string>`);
    withEnv({ DEVELOPMENT_TEAM: 'BBBBBBBBB2' });
    build();
    expect(exportOptions(dir)).toContain('<string>BBBBBBBBB2</string>');
    expect(
      readFileSync(join(dir, 'ios/BuildFlavour.generated.xcconfig'), 'utf8'),
    ).toContain('BINGLE_DEVELOPMENT_TEAM = BBBBBBBBB2\n');
  });

  it('refuses to build an .ipa with no team', () => {
    const { dir, build } = checkout();
    const { flavour } = overlay({ ios_team_id: '' });
    expect(() => build('--flavour', flavour)).toThrow(/needs a signing team/);
    // The generic flavour as it is, with nothing archived.
    expect(() => build()).toThrow(
      /the generic flavour has none.*Set your Apple team/,
    );
    expect(existsSync(join(dir, 'tmp/ipa-build'))).toBe(false);
  });
});
