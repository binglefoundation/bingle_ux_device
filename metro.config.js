const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const path = require('path');

const projectRoot = __dirname;
const jsiModulePath = path.resolve(projectRoot, '../bingle_rust_branches/master/bingle_jsi');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
module.exports = (async () => {
  const defaultConfig = await getDefaultConfig(projectRoot);
  const {
    resolver: { sourceExts, assetExts }
  } = defaultConfig;

  const config = {
    transformer: {
      babelTransformerPath: require.resolve('react-native-sass-transformer'),
    },
    watchFolders: [
      jsiModulePath
    ],
    resolver: {
      sourceExts: [...sourceExts, 'scss', 'sass'],
      assetExts: assetExts.filter(ext => ext !== 'scss' && ext !== 'sass'),
      nodeModulesPaths: [
        path.resolve(projectRoot, 'node_modules'),
      ],
      blockList: [
        new RegExp(`${jsiModulePath.replace(/[/\\\\]/g, '[/\\\\]')}[/\\\\]node_modules[/\\\\].*`),
      ],
      extraNodeModules: new Proxy({
        'react-native-bingle-jsi': jsiModulePath,
      }, {
        get: (target, name) => {
          if (name in target) {
            return target[name];
          }
          // Only redirect to node_modules if it doesn't look like a relative or absolute path
          if (typeof name === 'string' && !name.startsWith('.') && !name.startsWith('/')) {
            return path.join(projectRoot, 'node_modules', name);
          }
          return undefined;
        },
      }),
    },
  };

  return mergeConfig(defaultConfig, config);
})();
