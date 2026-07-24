const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const { FileStore } = require('metro-cache');
const fs = require('fs');
const path = require('path');

const projectRoot = __dirname;
const metroCacheDirectory = path.resolve(projectRoot, 'tmp/metro-cache');
const metroFileMapCacheDirectory = path.resolve(
  projectRoot,
  'tmp/metro-file-map',
);

for (const cacheDir of [metroCacheDirectory, metroFileMapCacheDirectory]) {
  fs.mkdirSync(cacheDir, { recursive: true });
}

// react-native-bingle-jsi can be consumed two ways (see LOCAL_BACKEND.md):
//   - a published npm version (e.g. "^0.2.1") -> resolved from node_modules,
//     no extra Metro wiring needed;
//   - a local checkout via a "file:" dependency -> Metro must watch and resolve
//     the out-of-tree source directory.
// package.json is the single source of truth here, matching
// scripts/resolve_jsi_dir.sh. Returns the resolved local path, or null in npm
// mode.
function resolveLocalJsiPath() {
  const pkg = require('./package.json');
  const dep = (pkg.dependencies || {})['react-native-bingle-jsi'] || '';
  if (!dep.startsWith('file:')) {
    return null; // npm mode — nothing special to do.
  }
  const resolved = path.resolve(projectRoot, dep.replace(/^file:/, ''));
  if (!fs.existsSync(resolved)) {
    throw new Error(
      `react-native-bingle-jsi points at a local path that does not exist: ${resolved}\n` +
        'Fix the file: dependency in package.json, or switch to the npm version (see LOCAL_BACKEND.md).',
    );
  }
  return resolved;
}

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
module.exports = (async () => {
  const defaultConfig = await getDefaultConfig(projectRoot);
  const {
    resolver: { sourceExts, assetExts },
  } = defaultConfig;

  const localJsiPath = resolveLocalJsiPath();

  const resolver = {
    sourceExts: [...sourceExts, 'scss', 'sass'],
    assetExts: assetExts.filter(ext => ext !== 'scss' && ext !== 'sass'),
  };

  const config = {
    cacheStores: [
      new FileStore({
        root: metroCacheDirectory,
      }),
    ],
    fileMapCacheDirectory: metroFileMapCacheDirectory,
    transformer: {
      babelTransformerPath: require.resolve('./sassTransformer'),
    },
    resolver,
  };

  // Local backend only: watch and resolve the out-of-tree bingle_jsi checkout.
  // In npm mode the package lives in node_modules, which Metro watches by
  // default, so none of this is needed.
  if (localJsiPath) {
    config.watchFolders = [localJsiPath];
    resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];
    resolver.blockList = [
      new RegExp(
        `${localJsiPath.replace(/[/\\\\]/g, '[/\\\\]')}[/\\\\]node_modules[/\\\\].*`,
      ),
    ];
    resolver.extraNodeModules = new Proxy(
      {
        'react-native-bingle-jsi': localJsiPath,
      },
      {
        get: (target, name) => {
          if (name in target) {
            return target[name];
          }
          // Only redirect to node_modules if it doesn't look like a relative or absolute path
          if (
            typeof name === 'string' &&
            !name.startsWith('.') &&
            !name.startsWith('/')
          ) {
            return path.join(projectRoot, 'node_modules', name);
          }
          return undefined;
        },
      },
    );
  }

  return mergeConfig(defaultConfig, config);
})();
