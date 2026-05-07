const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const path = require('path');

const projectRoot = __dirname;
const jsiModulePath = path.resolve(projectRoot, '../bingle_rust_branches/master/bingle_jsi');

const defaultConfig = getDefaultConfig(projectRoot);

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const config = {
  transformer: {
    babelTransformerPath: require.resolve('react-native-sass-transformer'),
  },
  watchFolders: [
    jsiModulePath
  ],
  resolver: {
    sourceExts: [...defaultConfig.resolver.sourceExts, 'scss', 'sass'],
    nodeModulesPaths: [
      path.resolve(projectRoot, 'node_modules'),
    ],
    blockList: [
      new RegExp(`${jsiModulePath.replace(/[/\\\\]/g, '[/\\\\]')}[/\\\\]node_modules[/\\\\].*`),
    ],
  },
};

const merged = mergeConfig(defaultConfig, config);

// Add extraNodeModules as a Proxy to handle resolution for the linked package
merged.resolver.extraNodeModules = new Proxy({
  ...merged.resolver.extraNodeModules,
  'react-native-bingle-jsi': jsiModulePath,
}, {
  get: (target, name) => {
    if (name in target) {
      return target[name];
    }
    return path.join(projectRoot, 'node_modules', name);
  },
});

module.exports = merged;
