import { readFileSync } from 'fs';
import { join } from 'path';

// Export compliance (issue bingle_ux_rn#36): the
// app's encryption needs no documentation while France is excluded, so the
// Info.plist declares it and App Store Connect skips the per-build questions.

describe('export compliance', () => {
  it('declares no encryption needing export documentation', () => {
    const plist = readFileSync(
      join(__dirname, '..', 'ios/bingle_ux/Info.plist'),
      'utf8',
    );
    expect(plist).toMatch(
      /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/,
    );
  });
});
