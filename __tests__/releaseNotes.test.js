import { execFileSync } from 'child_process';
import { Buffer } from 'buffer';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import { join } from 'path';

// Release notes files and the App Store Connect text set from them (#175).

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

const notesFile = (whatsNew, whatToTest) =>
  `# Bingler 1.2.3\n\n## What's New\n\n${whatsNew}\n\n## What to Test\n\n${whatToTest}\n`;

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
      parseNotes("# Bingler 1.2.3\n\n## What's New\n\n- x\n"),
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
    expect(() => parseArgs(['--flavour', 'bingler', '--build', '7'])).toThrow(
      /--version/,
    );
    expect(() =>
      parseArgs(['--flavour', 'bingler', '--version', '1.2.3']),
    ).toThrow(/--build/);
    expect(
      parseArgs([
        '--flavour',
        'bingler',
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
      parseArgs(['--flavour', 'bingler', '--app-store', '--version', '1.2.3']),
    ).toMatchObject({
      appStore: true,
    });
    expect(() =>
      parseArgs([
        '--flavour',
        'bingler',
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
        'bingler',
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
          'bingler',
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
          'bingler',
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
        parseArgs([
          '--flavour',
          'bingler',
          '--app-store',
          '--version',
          '1.2.3',
        ]),
        root,
      ),
    ).toBe('- new');
  });

  it('says so when the version has no notes', () => {
    expect(() =>
      textToSet(
        parseArgs([
          '--flavour',
          'bingler',
          '--version',
          '9.9.9',
          '--build',
          '7',
        ]),
        tmpRoot(),
      ),
    ).toThrow(/no release notes/);
  });

  // Issue #228: the app is the flavour's, and the notes can be elsewhere.
  it('needs a flavour, even to check the key', () => {
    expect(() => parseArgs(['--check-key'])).toThrow(/--flavour/);
    expect(() => parseArgs(['--version', '1.2.3', '--build', '7'])).toThrow(
      /--flavour/,
    );
  });

  it("reads the bundle ID from the flavour's name or directory", () => {
    expect(flavourBundleId('bingler', ROOT)).toBe('com.creatotronik.bingler');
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
    const parsed = parseArgs(['--flavour', 'bingler', ...args]);
    expect(textToSet(parsed, tmpRoot())).toBe('- elsewhere');
    expect(() =>
      parseArgs(['--flavour', 'bingler', ...args, '--notes', 'x.md']),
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
});
