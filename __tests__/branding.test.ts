import { APP_NAME, DEFAULT_APP_NAME, resolveAppName } from '../src/branding';

// Build-time app branding (issues bingle_ux_rn#46, bingle_ux_rn#111): the app name comes from the build
// flavour's `app_name` in the materialised application build config.
describe('resolveAppName', () => {
  it('uses app_name from the build config', () => {
    expect(resolveAppName({ app_name: 'Locked App' })).toBe('Locked App');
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
    ['a non-object config', 'Locked App'],
  ])('falls back to the default for %s', (_label, config) => {
    expect(resolveAppName(config)).toBe(DEFAULT_APP_NAME);
  });
});

describe('APP_NAME', () => {
  it('falls back to the generic flavour name', () => {
    // jest maps application_build_config.json to the tracked staging
    // environment source, which carries no flavour keys such as app_name.
    const generic = require('../flavours/generic/flavour.json');
    expect(DEFAULT_APP_NAME).toBe(generic.app_name);
    expect(APP_NAME).toBe(DEFAULT_APP_NAME);
  });
});
