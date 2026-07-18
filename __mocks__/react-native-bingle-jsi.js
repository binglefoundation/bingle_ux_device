// Resolvable stub for react-native-bingle-jsi.
//
// The real package is a native module linked via a local `file:` path to a
// sibling checkout that is not present in every environment (e.g. CI). Tests
// never use the real implementation: jest.setup.js registers a
// `jest.mock('react-native-bingle-jsi', ...)` factory that fully replaces this
// module. This stub only needs to exist so jest can resolve the module path;
// jest.config.js maps the import here via moduleNameMapper.
module.exports = {};
