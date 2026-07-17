const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const { FileStore } = require('metro-cache');
const fs = require('fs');
const path = require('path');

const projectRoot = __dirname;
const jsiModulePath = path.resolve(
  projectRoot,
  '../bingle_rust_branches/master/bingle_jsi',
);
const metroCacheDirectory = path.resolve(projectRoot, 'tmp/metro-cache');
const metroFileMapCacheDirectory = path.resolve(
  projectRoot,
  'tmp/metro-file-map',
);

for (const cacheDir of [metroCacheDirectory, metroFileMapCacheDirectory]) {
  fs.mkdirSync(cacheDir, { recursive: true });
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
    watchFolders: [jsiModulePath],
    resolver: {
      sourceExts: [...sourceExts, 'scss', 'sass'],
      assetExts: assetExts.filter(ext => ext !== 'scss' && ext !== 'sass'),
      nodeModulesPaths: [path.resolve(projectRoot, 'node_modules')],
      blockList: [
        new RegExp(
          `${jsiModulePath.replace(/[/\\\\]/g, '[/\\\\]')}[/\\\\]node_modules[/\\\\].*`,
        ),
      ],
      extraNodeModules: new Proxy(
        {
          'react-native-bingle-jsi': jsiModulePath,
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
      ),
    },
  };

  return mergeConfig(defaultConfig, config);
})();
