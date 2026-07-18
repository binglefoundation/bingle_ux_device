module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  moduleNameMapper: {
    '\\.(scss)$': '<rootDir>/__mocks__/styleMock.js',
    // Resolve the native jsi package to a stub so tests run without the local
    // sibling checkout (e.g. in CI). jest.setup.js mocks its behaviour.
    '^react-native-bingle-jsi$':
      '<rootDir>/__mocks__/react-native-bingle-jsi.js',
  },
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|@react-navigation|@react-navigation/native|react-native-fs|react-native-svg)/)',
  ],
};
