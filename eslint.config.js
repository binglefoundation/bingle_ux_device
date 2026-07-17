const reactNativeConfig = require('@react-native/eslint-config/flat');

module.exports = [
  ...reactNativeConfig,
  {
    ignores: [
      'node_modules/',
      'vendor/',
      'android/',
      'ios/',
      'build/',
      '.bundle/',
    ],
  },
  {
    // jest.setup.js runs in the Jest environment but is not matched by the
    // shared config's test-file globs (it is not a *.test.* / __tests__ file),
    // so declare the Jest globals it relies on here.
    files: ['jest.setup.js', 'jest.config.js'],
    languageOptions: {
      globals: {
        jest: 'readonly',
      },
    },
  },
  {
    // Promote these from the shared config's default 'warn' to 'error' so they
    // act as a quality gate: no inline styles (keep styles in the .scss modules)
    // and no variable shadowing. Scoped to TS files, which is where the shared
    // config registers the react-native and @typescript-eslint plugins these
    // rules come from.
    files: ['**/*.ts', '**/*.tsx'],
    rules: {
      'react-native/no-inline-styles': 'error',
      '@typescript-eslint/no-shadow': 'error',
    },
  },
];
