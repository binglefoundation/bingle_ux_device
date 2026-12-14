#!/usr/bin/env node
// Set release notes in App Store Connect from <version>.md in release_notes/, or
// in the directory --notes-dir names (issue bingle_ux_rn#175; see scripts/release_notes_lib.js
// for the file). --flavour names the app, whose bundle ID is in the flavour's
// flavour.json (bingle_ux_rn#228): a name under flavours/, or the path of a flavour directory,
// which contains a "/".
//
//   - default: a TestFlight build's "What to Test", once App Store Connect has
//     finished processing it. scripts/build_ipa.sh --upload runs this.
//   - --app-store: "What's New in This Version" on the App Store version being
//     prepared for submission.
//   - --check-key: read the app's name and primary locale, changing nothing.
//
// It signs in with an App Store Connect API key (Users and Access >
// Integrations > App Store Connect API), set in the environment:
//   ASC_KEY_ID     the key's id
//   ASC_ISSUER_ID  the issuer id shown above the keys
//   ASC_KEY_PATH   the .p8 file; default ~/.appstoreconnect/private_keys/AuthKey_<ASC_KEY_ID>.p8
// Keep the .p8 file outside the repo.
//
// Usage:
//   node scripts/asc_notes.js --flavour <flavour> --version <v> --build <n> [--testnet] [--notes <file> | --notes-dir <dir>] [--wait-minutes <m>] [--dry-run]
//   node scripts/asc_notes.js --flavour <flavour> --app-store --version <v> [--notes <file> | --notes-dir <dir>] [--dry-run]
//   node scripts/asc_notes.js --flavour <flavour> --check-key
//
// --dry-run prints the text it would set and needs no key.

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  notesPath,
  readNotes,
  validateNotes,
  whatToTestText,
} = require('./release_notes_lib');
const { loadFlavour } = require('./flavour_files');

const API = 'https://api.appstoreconnect.apple.com/v1';
const POLL_SECONDS = 30;

const parseArgs = argv => {
  const opts = {
    testnet: false,
    appStore: false,
    checkKey: false,
    dryRun: false,
    waitMinutes: 45,
  };
  const value = (i, name) => {
    if (i >= argv.length) throw new Error(`${name} needs a value`);
    return argv[i];
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--version':
        opts.version = value(++i, arg);
        break;
      case '--build':
        opts.build = value(++i, arg);
        break;
      case '--flavour':
        opts.flavour = value(++i, arg);
        break;
      case '--notes-dir':
        opts.notesDir = value(++i, arg);
        break;
      case '--notes':
        opts.notes = value(++i, arg);
        break;
      case '--wait-minutes':
        opts.waitMinutes = Number(value(++i, arg));
        break;
      case '--testnet':
        opts.testnet = true;
        break;
      case '--app-store':
        opts.appStore = true;
        break;
      case '--check-key':
        opts.checkKey = true;
        break;
      case '--dry-run':
        opts.dryRun = true;
        break;
      default:
        throw new Error(`unknown argument ${arg}`);
    }
  }
  if (!opts.flavour) {
    throw new Error('--flavour <name or directory> is required');
  }
  if (opts.notes && opts.notesDir) {
    throw new Error('--notes and --notes-dir both say where the notes are');
  }
  if (opts.checkKey) return opts;
  if (!/^\d+\.\d+\.\d+$/.test(opts.version || '')) {
    throw new Error('--version <x.y.z> is required');
  }
  if (opts.appStore) {
    if (opts.build || opts.testnet) {
      throw new Error('--app-store sets the version, not a build');
    }
  } else if (!/^\d+$/.test(opts.build || '')) {
    throw new Error('--build <number> is required');
  }
  if (!(opts.waitMinutes >= 0)) {
    throw new Error('--wait-minutes needs a number');
  }
  return opts;
};

// The bundle ID of the flavour, which App Store Connect knows the app by.
const flavourBundleId = (flavour, root) => {
  const dir = flavour.includes('/')
    ? flavour
    : path.join(root, 'flavours', flavour);
  const file = path.join(dir, 'flavour.json');
  if (!fs.existsSync(file)) throw new Error(`no flavour at ${file}`);
  // A flavour that extends another may take its bundle ID from it.
  const bundleId = loadFlavour(dir, path.join(root, 'flavours')).flavour
    .ios_bundle_id;
  if (
    typeof bundleId !== 'string' ||
    !/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(bundleId)
  ) {
    throw new Error(`no valid ios_bundle_id in ${file}`);
  }
  return bundleId;
};

// The text to set, from the notes file, checked against the field's limit.
const textToSet = (opts, root) => {
  const file =
    opts.notes ||
    (opts.notesDir
      ? path.join(opts.notesDir, `${opts.version}.md`)
      : notesPath(root, opts.version));
  if (!fs.existsSync(file)) {
    throw new Error(`no release notes at ${file}`);
  }
  const notes = readNotes(file);
  const errors = validateNotes(notes);
  if (errors.length) throw new Error(`${file}: ${errors.join('; ')}`);
  return opts.appStore
    ? notes.whatsNew
    : whatToTestText(notes, { testnet: opts.testnet });
};

const base64url = data => Buffer.from(data).toString('base64url');

// An ES256 JSON Web Token for the API, valid for 20 minutes (Apple's maximum).
const makeToken = ({ keyId, issuerId, privateKey }, now = Date.now()) => {
  const iat = Math.floor(now / 1000);
  const header = base64url(
    JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }),
  );
  const payload = base64url(
    JSON.stringify({
      iss: issuerId,
      iat,
      exp: iat + 1200,
      aud: 'appstoreconnect-v1',
    }),
  );
  const signature = crypto.sign('sha256', Buffer.from(`${header}.${payload}`), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${header}.${payload}.${base64url(signature)}`;
};

const loadKey = env => {
  const keyId = env.ASC_KEY_ID;
  const issuerId = env.ASC_ISSUER_ID;
  if (!keyId || !issuerId) {
    throw new Error(
      'set ASC_KEY_ID and ASC_ISSUER_ID to use the App Store Connect API',
    );
  }
  const keyPath =
    env.ASC_KEY_PATH ||
    path.join(
      os.homedir(),
      '.appstoreconnect',
      'private_keys',
      `AuthKey_${keyId}.p8`,
    );
  if (!fs.existsSync(keyPath)) {
    throw new Error(`no API key file at ${keyPath}; set ASC_KEY_PATH`);
  }
  return { keyId, issuerId, privateKey: fs.readFileSync(keyPath, 'utf8') };
};

const client = key => {
  const request = async (method, url, body) => {
    const res = await fetch(url.startsWith('http') ? url : `${API}${url}`, {
      method,
      headers: {
        Authorization: `Bearer ${makeToken(key)}`,
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`${method} ${url}: ${res.status} ${text}`);
    }
    return text ? JSON.parse(text) : {};
  };
  return {
    get: url => request('GET', url),
    post: (url, body) => request('POST', url, body),
    patch: (url, body) => request('PATCH', url, body),
  };
};

const findApp = async (api, bundleId) => {
  const res = await api.get(`/apps?filter[bundleId]=${bundleId}`);
  const app = res.data && res.data[0];
  if (!app) throw new Error(`no app with bundle id ${bundleId}`);
  return app;
};

// Waits for the uploaded build to appear and finish processing.
const findProcessedBuild = async (
  api,
  appId,
  { version, build, waitMinutes },
) => {
  const deadline = Date.now() + waitMinutes * 60 * 1000;
  for (;;) {
    const res = await api.get(
      `/builds?filter[app]=${appId}&filter[version]=${build}&filter[preReleaseVersion.version]=${version}`,
    );
    const found = res.data && res.data[0];
    const state = found ? found.attributes.processingState : 'not uploaded yet';
    if (state === 'VALID') return found;
    if (state === 'FAILED' || state === 'INVALID') {
      throw new Error(`build ${version} (${build}) is ${state}`);
    }
    if (Date.now() >= deadline) {
      throw new Error(
        `build ${version} (${build}) is still ${state} after ${waitMinutes} minutes; run this again later`,
      );
    }
    console.log(
      `Build ${version} (${build}) is ${state}; checking again in ${POLL_SECONDS}s...`,
    );
    await new Promise(resolve => setTimeout(resolve, POLL_SECONDS * 1000));
  }
};

const setWhatToTest = async (api, app, opts, text) => {
  const build = await findProcessedBuild(api, app.id, opts);
  const locale = app.attributes.primaryLocale;
  const existing = await api.get(`/builds/${build.id}/betaBuildLocalizations`);
  const loc = (existing.data || []).find(l => l.attributes.locale === locale);
  if (loc) {
    await api.patch(`/betaBuildLocalizations/${loc.id}`, {
      data: {
        type: 'betaBuildLocalizations',
        id: loc.id,
        attributes: { whatsNew: text },
      },
    });
  } else {
    await api.post('/betaBuildLocalizations', {
      data: {
        type: 'betaBuildLocalizations',
        attributes: { locale, whatsNew: text },
        relationships: { build: { data: { type: 'builds', id: build.id } } },
      },
    });
  }
  console.log(
    `Set "What to Test" (${locale}) on build ${opts.version} (${opts.build}).`,
  );
};

const setWhatsNew = async (api, app, opts, text) => {
  const res = await api.get(
    `/apps/${app.id}/appStoreVersions?filter[platform]=IOS&filter[versionString]=${opts.version}`,
  );
  const version = (res.data || [])[0];
  if (!version) {
    throw new Error(
      `no App Store version ${opts.version}; create it in App Store Connect first`,
    );
  }
  const state =
    version.attributes.appVersionState || version.attributes.appStoreState;
  const locale = app.attributes.primaryLocale;
  const locs = await api.get(
    `/appStoreVersions/${version.id}/appStoreVersionLocalizations`,
  );
  const loc = (locs.data || []).find(l => l.attributes.locale === locale);
  if (!loc)
    throw new Error(`version ${opts.version} has no ${locale} localization`);
  try {
    await api.patch(`/appStoreVersionLocalizations/${loc.id}`, {
      data: {
        type: 'appStoreVersionLocalizations',
        id: loc.id,
        attributes: { whatsNew: text },
      },
    });
  } catch (e) {
    throw new Error(
      `version ${opts.version} is ${state}, and App Store Connect refused the text: ${e.message}`,
    );
  }
  console.log(
    `Set "What's New" (${locale}) on App Store version ${opts.version}.`,
  );
};

const main = async (argv, env) => {
  const opts = parseArgs(argv);
  const root = path.join(__dirname, '..');
  const bundleId = flavourBundleId(opts.flavour, root);
  if (opts.checkKey) {
    const app = await findApp(client(loadKey(env)), bundleId);
    console.log(
      `Key works: ${app.attributes.name} (${bundleId}), app ${app.id}, primary locale ${app.attributes.primaryLocale}.`,
    );
    return;
  }
  const text = textToSet(opts, root);
  if (opts.dryRun) {
    console.log(text);
    return;
  }
  const api = client(loadKey(env));
  const app = await findApp(api, bundleId);
  if (opts.appStore) {
    await setWhatsNew(api, app, opts, text);
  } else {
    await setWhatToTest(api, app, opts, text);
  }
};

module.exports = { parseArgs, textToSet, makeToken, flavourBundleId };

if (require.main === module) {
  main(process.argv.slice(2), process.env).catch(e => {
    console.error(`Error: ${e.message}`);
    process.exit(1);
  });
}
