import { execFileSync } from 'child_process';
import { Buffer } from 'buffer';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import { join } from 'path';

// Release notes files and the App Store Connect text set from them (bingle_ux_rn#175).

const {
  MAX_CHARS,
  notesPath,
  parseNotes,
  validateNotes,
  whatToTestText,
} = require('../scripts/release_notes_lib');
const {
  parseArgs,
  textToSet,
  makeToken,
  flavourBundleId,
} = require('../scripts/asc_notes');

const ROOT = join(__dirname, '..');
const LOCKED = join(ROOT, '__fixtures__/flavours/locked');

const notesFile = (whatsNew, whatToTest) =>
  `# Locked App 1.2.3\n\n## What's New\n\n${whatsNew}\n\n## What to Test\n\n${whatToTest}\n`;

const tmpRoot = () => {
  const root = fs.mkdtempSync(join(os.tmpdir(), 'release-notes-'));
  fs.mkdirSync(join(root, 'release_notes'));
  return root;
};

describe('release_notes_lib', () => {
  it('maps a version to its notes file', () => {
    expect(notesPath('/repo', '1.2.3')).toBe('/repo/release_notes/1.2.3.md');
  });

  it('reads both sections, ignoring the title', () => {
    expect(
      parseNotes(notesFile('- new thing', '- try it\n- and this')),
    ).toEqual({
      whatsNew: '- new thing',
      whatToTest: '- try it\n- and this',
    });
  });

  it('needs both sections', () => {
    expect(() =>
      parseNotes("# Locked App 1.2.3\n\n## What's New\n\n- x\n"),
    ).toThrow(/What to Test/);
  });

  it('accepts a section at the limit and refuses one over it', () => {
    expect(
      validateNotes({ whatsNew: 'a'.repeat(MAX_CHARS), whatToTest: 'b' }),
    ).toEqual([]);
    expect(
      validateNotes({ whatsNew: 'a'.repeat(MAX_CHARS + 1), whatToTest: 'b' }),
    ).toEqual([
      `"What's New" is ${MAX_CHARS + 1} characters; App Store Connect takes ${MAX_CHARS}`,
    ]);
  });

  it('refuses an empty section', () => {
    expect(validateNotes({ whatsNew: '', whatToTest: 'b' })).toEqual([
      `"What's New" is empty`,
    ]);
  });

  it('says TestNet first for a TestNet build', () => {
    const notes = { whatsNew: 'n', whatToTest: '- try it' };
    expect(whatToTestText(notes)).toBe('- try it');
    expect(whatToTestText(notes, { testnet: true })).toBe(
      'TestNet build.\n\n- try it',
    );
  });

  it('check exits non-zero for a file with a missing section', () => {
    const root = tmpRoot();
    const file = join(root, 'release_notes', '1.2.3.md');
    fs.writeFileSync(file, "## What's New\n\n- x\n");
    expect(() =>
      execFileSync(
        'node',
        [join(ROOT, 'scripts/release_notes_lib.js'), 'check', file],
        {
          stdio: 'pipe',
        },
      ),
    ).toThrow(/What to Test/);
  });
});

describe('asc_notes', () => {
  it('needs a version and a build for TestFlight', () => {
    expect(() => parseArgs(['--flavour', 'locked', '--build', '7'])).toThrow(
      /--version/,
    );
    expect(() =>
      parseArgs(['--flavour', 'locked', '--version', '1.2.3']),
    ).toThrow(/--build/);
    expect(
      parseArgs([
        '--flavour',
        'locked',
        '--version',
        '1.2.3',
        '--build',
        '7',
        '--testnet',
      ]),
    ).toMatchObject({
      version: '1.2.3',
      build: '7',
      testnet: true,
      appStore: false,
    });
  });

  it('sets the App Store version, not a build, with --app-store', () => {
    expect(
      parseArgs(['--flavour', 'locked', '--app-store', '--version', '1.2.3']),
    ).toMatchObject({
      appStore: true,
    });
    expect(() =>
      parseArgs([
        '--flavour',
        'locked',
        '--app-store',
        '--version',
        '1.2.3',
        '--build',
        '7',
      ]),
    ).toThrow(/not a build/);
  });

  it('refuses an unknown argument', () => {
    expect(() =>
      parseArgs([
        '--flavour',
        'locked',
        '--version',
        '1.2.3',
        '--build',
        '7',
        '--uplaod',
      ]),
    ).toThrow(/unknown argument/);
  });

  it('picks the section for the field', () => {
    const root = tmpRoot();
    fs.writeFileSync(notesPath(root, '1.2.3'), notesFile('- new', '- try'));
    expect(
      textToSet(
        parseArgs([
          '--flavour',
          'locked',
          '--version',
          '1.2.3',
          '--build',
          '7',
        ]),
        root,
      ),
    ).toBe('- try');
    expect(
      textToSet(
        parseArgs([
          '--flavour',
          'locked',
          '--version',
          '1.2.3',
          '--build',
          '7',
          '--testnet',
        ]),
        root,
      ),
    ).toBe('TestNet build.\n\n- try');
    expect(
      textToSet(
        parseArgs(['--flavour', 'locked', '--app-store', '--version', '1.2.3']),
        root,
      ),
    ).toBe('- new');
  });

  it('says so when the version has no notes', () => {
    expect(() =>
      textToSet(
        parseArgs([
          '--flavour',
          'locked',
          '--version',
          '9.9.9',
          '--build',
          '7',
        ]),
        tmpRoot(),
      ),
    ).toThrow(/no release notes/);
  });

  // Issue bingle_ux_rn#228: the app is the flavour's, and the notes can be elsewhere.
  it('needs a flavour, even to check the key', () => {
    expect(() => parseArgs(['--check-key'])).toThrow(/--flavour/);
    expect(() => parseArgs(['--version', '1.2.3', '--build', '7'])).toThrow(
      /--flavour/,
    );
  });

  it("reads the bundle ID from the flavour's name or directory", () => {
    expect(flavourBundleId('generic', ROOT)).toBe('com.bingle.bingle-ux.ios');
    expect(flavourBundleId(LOCKED, ROOT)).toBe('com.example.locked');
    const dir = fs.mkdtempSync(join(os.tmpdir(), 'flavour-'));
    const write = value =>
      fs.writeFileSync(join(dir, 'flavour.json'), JSON.stringify(value));
    expect(() => flavourBundleId(dir, ROOT)).toThrow(/no flavour at/);
    write({ ios_bundle_id: 'org.example.app' });
    expect(flavourBundleId(dir, ROOT)).toBe('org.example.app');
    write({ ios_bundle_id: 'a.b&filter[x]=y' });
    expect(() => flavourBundleId(dir, ROOT)).toThrow(/no valid ios_bundle_id/);
    write({ ios_bundle_id: ['org.example.app'] });
    expect(() => flavourBundleId(dir, ROOT)).toThrow(/no valid ios_bundle_id/);
    write({});
    expect(() => flavourBundleId(dir, ROOT)).toThrow(/no valid ios_bundle_id/);
  });

  it('takes the notes from another directory', () => {
    const dir = fs.mkdtempSync(join(os.tmpdir(), 'notes-'));
    fs.writeFileSync(join(dir, '1.2.3.md'), notesFile('- new', '- elsewhere'));
    const args = ['--version', '1.2.3', '--build', '7', '--notes-dir', dir];
    const parsed = parseArgs(['--flavour', 'locked', ...args]);
    expect(textToSet(parsed, tmpRoot())).toBe('- elsewhere');
    expect(() =>
      parseArgs(['--flavour', 'locked', ...args, '--notes', 'x.md']),
    ).toThrow(/both/);
  });

  it('signs a token App Store Connect can verify', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'P-256',
    });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const token = makeToken(
      { keyId: 'KEY123', issuerId: 'issuer-1', privateKey: pem },
      1_000_000,
    );
    const [header, payload, signature] = token.split('.');
    const decode = part =>
      JSON.parse(Buffer.from(part, 'base64url').toString());
    expect(decode(header)).toEqual({ alg: 'ES256', kid: 'KEY123', typ: 'JWT' });
    expect(decode(payload)).toEqual({
      iss: 'issuer-1',
      iat: 1000,
      exp: 2200,
      aud: 'appstoreconnect-v1',
    });
    expect(
      crypto.verify(
        'sha256',
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        Buffer.from(signature, 'base64url'),
      ),
    ).toBe(true);
  });
});

describe('release_notes.sh', () => {
  const run = (...args) =>
    execFileSync('bash', [join(ROOT, 'scripts/release_notes.sh'), ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

  it('refuses something that is not a version', () => {
    expect(() => run('1.2')).toThrow(/isn't a version/);
    expect(() => run('1.2.3', '--since', 'latest')).toThrow(/isn't a version/);
  });

  it('refuses an unknown argument', () => {
    expect(() => run('--forse')).toThrow(/unknown argument/);
  });

  it('looks for the notes in the given directory, relative to where it runs', () => {
    const dir = fs.mkdtempSync(join(os.tmpdir(), 'notes-'));
    fs.writeFileSync(join(dir, '1.2.3.md'), 'x');
    const inDir = (...args) =>
      execFileSync(
        'bash',
        [join(ROOT, 'scripts/release_notes.sh'), '1.2.3', ...args],
        { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
      );
    expect(() => inDir('--notes-dir', '.')).toThrow(
      /1\.2\.3\.md already exists/,
    );
    expect(() => inDir('--notes-dir', dir)).toThrow(/already exists/);
    expect(() => inDir('--notes-dir', '')).toThrow(/needs a directory/);
  });

  // Issue bingle_ux_rn#230: the notes name the flavour's app.
  it('needs a flavour with a name', () => {
    const dir = fs.mkdtempSync(join(os.tmpdir(), 'notes-'));
    const notes = ['1.2.3', '--notes-dir', dir];
    expect(() => run(...notes)).toThrow(/--flavour is needed/);
    expect(() => run(...notes, '--flavour', 'nope')).toThrow(/unknown flavour/);
    fs.writeFileSync(join(dir, 'flavour.json'), '{"app_name":" "}');
    expect(() => run(...notes, '--flavour', dir)).toThrow(/no app_name in/);
  });

  it("drafts notes with the flavour's app name", () => {
    const repo = fs.mkdtempSync(join(os.tmpdir(), 'notes-repo-'));
    const bin = fs.mkdtempSync(join(os.tmpdir(), 'stub-bin-'));
    fs.cpSync(join(ROOT, 'scripts'), join(repo, 'scripts'), {
      recursive: true,
    });
    fs.cpSync(LOCKED, join(repo, 'flavours/locked'), { recursive: true });
    const git = (...args) =>
      execFileSync('git', [
        '-C',
        repo,
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.org',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ]);
    git('init', '-q');
    for (const version of ['1.2.2', '1.2.3']) {
      fs.writeFileSync(
        join(repo, 'package.json'),
        JSON.stringify({ version }, null, 2),
      );
      git('add', '-A');
      git('commit', '-q', '-m', version);
    }
    const stub = (name, body) =>
      fs.writeFileSync(join(bin, name), `#!/usr/bin/env bash\n${body}\n`, {
        mode: 0o755,
      });
    stub('gh', 'echo "- a commit"');
    stub(
      'claude',
      `cat > "${bin}/prompt"; printf "# x\\n## What's New\\n\\n- x\\n\\n## What to Test\\n\\n- y\\n"`,
    );
    // The flavour's path is relative to where the script runs.
    execFileSync(
      'bash',
      [join(repo, 'scripts/release_notes.sh'), '--flavour', './locked'],
      {
        cwd: join(repo, 'flavours'),
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
        stdio: 'pipe',
      },
    );
    expect(fs.existsSync(join(repo, 'release_notes/1.2.3.md'))).toBe(true);
    const prompt = fs.readFileSync(join(bin, 'prompt'), 'utf8');
    expect(prompt).toContain('version 1.2.3 of Locked App, an iOS');
    expect(prompt).toContain('\n# Locked App 1.2.3\n');
    expect(prompt).not.toContain('{{');
  });
});
