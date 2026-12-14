// A flavour's files, for scripts/select_network.sh, scripts/release_notes.sh and
// scripts/asc_notes.js.
//
// A flavour directory holds flavour.json, environment_<testnet|mainnet>.json and
// terms.json, and optionally icons/. Its flavour.json may instead say
// `"extends": "generic"` (the name of any flavour under the checkout's flavours/)
// and hold only the keys it changes. Then:
//   - its flavour.json is the base's with its own keys on top, without `extends`;
//   - an environment file it has is merged key by key on top of the base's, so it
//     can add or change one key; one it lacks is the base's;
//   - terms.json, if it has one, replaces the base's whole, as terms are a contract
//     that a mix of two would not be; otherwise it is the base's;
//   - icons/, if it has one, is its own; otherwise the base's, if that has one.
// So a later change to the base reaches every flavour that extends it. A base may
// not itself extend another.

const fs = require('fs');
const path = require('path');

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const fail = message => {
  throw new Error(message);
};

const isDirectory = dir => fs.existsSync(dir) && fs.statSync(dir).isDirectory();

const readObject = file => {
  let value;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`${file} is not valid JSON: ${error.message}`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail(`${file} must hold a JSON object`);
  }
  return value;
};

const notFound = file =>
  fail(`application build config source not found: ${file}`);

// Load the flavour in `dir`, whose base, if it extends one, is in `flavoursDir`.
const loadFlavour = (dir, flavoursDir) => {
  const ownFlavourPath = path.join(dir, 'flavour.json');
  if (!fs.existsSync(ownFlavourPath)) notFound(ownFlavourPath);
  const own = readObject(ownFlavourPath);

  let base = null;
  let flavour = own;
  let flavourSource = ownFlavourPath;
  if ('extends' in own) {
    const { extends: name, ...overrides } = own;
    const baseDir = path.join(flavoursDir, String(name));
    if (typeof name !== 'string' || !NAME.test(name) || !isDirectory(baseDir)) {
      fail(
        `extends in ${ownFlavourPath} is ${JSON.stringify(name)}; expected the name of a flavour under ${flavoursDir}, such as "generic"`,
      );
    }
    if (fs.realpathSync(baseDir) === fs.realpathSync(dir)) {
      fail(`${ownFlavourPath} extends itself`);
    }
    const baseFlavourPath = path.join(baseDir, 'flavour.json');
    if (!fs.existsSync(baseFlavourPath)) notFound(baseFlavourPath);
    const baseFlavour = readObject(baseFlavourPath);
    if ('extends' in baseFlavour) {
      fail(
        `${ownFlavourPath} extends ${name}, which extends another; a base must be a whole flavour`,
      );
    }
    base = { name, dir: fs.realpathSync(baseDir) };
    flavour = { ...baseFlavour, ...overrides };
    flavourSource = `${ownFlavourPath} (extending ${baseFlavourPath})`;
  }

  // A file of the flavour's own, or else its base's.
  const find = file => {
    const ownPath = path.join(dir, file);
    if (fs.existsSync(ownPath)) return ownPath;
    const basePath = base && path.join(base.dir, file);
    if (basePath !== null && fs.existsSync(basePath)) return basePath;
    return notFound(ownPath);
  };

  const environment = network => {
    const file = `environment_${network}.json`;
    const ownPath = path.join(dir, file);
    const basePath = base && path.join(base.dir, file);
    const sources = [ownPath, basePath].filter(
      source => source !== null && fs.existsSync(source),
    );
    if (sources.length === 0) notFound(ownPath);
    // The base's first, so the flavour's own keys win.
    const values = sources.reverse().map(source => {
      const value = readObject(source);
      if ('extends' in value) {
        fail(`extends is set in ${source}; it belongs in flavour.json`);
      }
      return value;
    });
    return {
      config: Object.assign({}, ...values),
      source:
        sources.length === 1
          ? sources[0]
          : `${ownPath} (extending ${sources[0]})`,
    };
  };

  const iconsDir = () => {
    if (base === null || fs.existsSync(path.join(dir, 'icons'))) return dir;
    return fs.existsSync(path.join(base.dir, 'icons')) ? base.dir : dir;
  };

  return {
    base,
    flavour,
    flavourSource,
    environment,
    termsPath: () => find('terms.json'),
    iconsDir,
  };
};

module.exports = { loadFlavour };
