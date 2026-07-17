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
];
