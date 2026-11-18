import { readFileSync } from 'fs';
import { join } from 'path';

// pod install rewrites the app's privacy manifest, and the Podfile then sorts
// its API entries and their reasons, so every install writes the same file. The
// committed file must already be in that order, or pod install leaves it
// modified and an App Store build refuses the checkout.

const ROOT = join(__dirname, '..');
const read = path => readFileSync(join(ROOT, path), 'utf8');

// Each accessed API's type and reasons, in file order.
const accessedApis = manifest =>
  [
    ...manifest.matchAll(
      /<key>NSPrivacyAccessedAPIType<\/key>\s*<string>([^<]*)<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>([^]*?)<\/array>/g,
    ),
  ].map(([, type, reasons]) => ({
    type,
    reasons: [...reasons.matchAll(/<string>([^<]*)<\/string>/g)].map(
      ([, reason]) => reason,
    ),
  }));

const sorted = values => [...values].sort();

describe('app privacy manifest order', () => {
  const apis = accessedApis(read('ios/bingle_ux/PrivacyInfo.xcprivacy'));

  it('lists its API types sorted', () => {
    expect(apis.length).toBeGreaterThan(0);
    const types = apis.map(api => api.type);
    expect(types).toEqual(sorted(types));
  });

  it('lists each API type’s reasons sorted', () => {
    for (const api of apis) {
      expect(api.reasons).toEqual(sorted(api.reasons));
    }
  });

  it('is sorted by the Podfile after React Native rewrites it', () => {
    const podfile = read('ios/Podfile');
    expect(podfile).toMatch(
      /react_native_post_install\([^]*?\)[^]*?PrivacyInfo\.xcprivacy[^]*?sort_by/,
    );
  });
});
