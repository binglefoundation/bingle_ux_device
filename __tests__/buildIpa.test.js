import { execFileSync } from 'child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

// scripts/build_ipa.sh's argument checks (issues #106, #118), which run before
// anything is selected or built.

const SCRIPT = join(__dirname, '..', 'scripts/build_ipa.sh');

const buildIpa = (...args) =>
  execFileSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });

describe('build_ipa.sh', () => {
  it.each([
    [['--upload']],
    [['--testnet', '--flavour', 'bingler', '--upload']],
  ])('refuses %j without App Store signing', args => {
    expect(() => buildIpa(...args)).toThrow(/--upload needs --appstore/);
  });

  it('refuses to install an App Store build', () => {
    expect(() =>
      buildIpa(
        '--flavour',
        'bingler',
        '--appstore',
        '--upload',
        '--install-all',
      ),
    ).toThrow(/can't be installed directly/);
  });

  it('refuses an unknown argument', () => {
    expect(() => buildIpa('--uplaod')).toThrow();
  });

  // Issue #227: the whole script, with a stub xcodebuild, in a git checkout.
  const ROOT = join(__dirname, '..');
  const checkout = () => {
    const dir = mkdtempSync(join(tmpdir(), 'build-ipa-'));
    for (const name of [
      'scripts',
      'flavours',
      'package.json',
      '.gitignore',
      'nodely_staging_testnet_node.json',
      'nodely_deployed_mainnet_node.json',
    ]) {
      cpSync(join(ROOT, name), join(dir, name), { recursive: true });
    }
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
    const build = (...args) =>
      execFileSync('bash', [join(dir, 'scripts/build_ipa.sh'), ...args], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      });
    return { dir, git, build };
  };
  const version = require('../package.json').version;

  it('builds the generic flavour with no arguments', () => {
    const { dir, git, build } = checkout();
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
    build('--testnet', '--flavour', `${flavour}/`);
    expect(readdirSync(join(dir, 'deliverables'))).toEqual([
      `bingle_ios_${version}_1_my_app_testnet.ipa`,
    ]);
    expect(git('status', '--porcelain')).toBe('');
    // So an App Store build from the same checkout isn't refused.
    build('--flavour', 'bingler', '--appstore');
    expect(
      existsSync(
        join(
          dir,
          `deliverables/bingle_ios_${version}_1_bingler_mainnet_appstore.ipa`,
        ),
      ),
    ).toBe(true);
  });
});
