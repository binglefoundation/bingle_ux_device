import { APP_NAME, DEFAULT_APP_NAME, resolveAppName } from '../src/branding';

// Build-time app branding (issue #46): the app name comes from `app_name` in
// the materialised application build config.
describe('resolveAppName', () => {
  it('uses app_name from the build config', () => {
    expect(resolveAppName({ app_name: 'Bingler' })).toBe('Bingler');
  });

  it('trims surrounding whitespace', () => {
    expect(resolveAppName({ app_name: '  Bingle Client ' })).toBe(
      'Bingle Client',
    );
  });

  it.each([
    ['a missing key', {}],
    ['a blank value', { app_name: '   ' }],
    ['a non-string value', { app_name: 42 }],
    ['a null config', null],
    ['a non-object config', 'Bingler'],
  ])('falls back to the default for %s', (_label, config) => {
    expect(resolveAppName(config)).toBe(DEFAULT_APP_NAME);
  });
});

describe('APP_NAME', () => {
  it('is read from the bundled build config', () => {
    // jest maps application_build_config.json to the tracked staging source.
    const staging = require('../application_build_config_staging.json');
    expect(APP_NAME).toBe(staging.app_name);
  });
});
