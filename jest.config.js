const rnJestPreset = require('@react-native/jest-preset');

module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  transform: {
    // The preset only transforms .js/.ts/.tsx. Some deps (e.g. lucide-react-native)
    // resolve to an ESM .mjs build in CI, so run those through babel-jest too.
    ...rnJestPreset.transform,
    '^.+\\.mjs$': 'babel-jest',
  },
  moduleNameMapper: {
    '\\.(scss)$': '<rootDir>/__mocks__/styleMock.js',
    // Resolve the native jsi package to a stub so tests run without the local
    // sibling checkout (e.g. in CI). jest.setup.js mocks its behaviour.
    '^react-native-bingle-jsi$':
      '<rootDir>/__mocks__/react-native-bingle-jsi.js',
    // The build-time application_build_config.json (src/branding.ts) is
    // gitignored and materialised per network by select_network.sh; tests use
    // the tracked staging source.
    '(^|/)application_build_config\\.json$':
      '<rootDir>/application_build_config_staging.json',
    // Likewise application_terms.json (src/legal/terms.ts): tests use the
    // generic flavour's terms unless they mock it.
    '(^|/)application_terms\\.json$':
      '<rootDir>/application_terms_generic.json',
  },
  transformIgnorePatterns: [
    // Allow-list packages that ship ESM (.mjs) so Babel transforms them instead
    // of jest choking on `export`/`import`. lucide-react-native in particular is
    // resolved to its ESM build in CI.
    'node_modules/(?!(react-native|@react-native|@react-navigation|@react-navigation/native|react-native-fs|react-native-svg|react-native-safe-area-context|react-native-screens|lucide-react-native)/)',
  ],
  reporters: [
    'default',
    // Emit JUnit XML so CI can publish a per-test summary. Written to tmp/ (gitignored).
    ['jest-junit', { outputDirectory: 'tmp', outputName: 'junit.xml' }],
  ],
};
