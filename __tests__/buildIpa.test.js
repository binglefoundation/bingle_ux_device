import { execFileSync } from 'child_process';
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

  it('refuses to upload a TestNet build: TestFlight builds are MainNet', () => {
    expect(() =>
      buildIpa('--testnet', '--flavour', 'bingler', '--appstore', '--upload'),
    ).toThrow(/--upload needs --mainnet/);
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
});
