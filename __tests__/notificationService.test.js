import { readFileSync } from 'fs';
import { join } from 'path';

// The Notification Service Extension that sets the icon badge while the app is
// closed (issue bingle_ux_rn#180, badge part 2). It is embedded in the app, and the two
// share an App Group named after the flavour's bundle ID, so each flavour gets
// its own.

const ROOT = join(__dirname, '..');
const read = path => readFileSync(join(ROOT, path), 'utf8');
const NAME = 'BingleNotificationService';
const APP_GROUP = 'group.$(BINGLE_BUNDLE_ID)';

const project = read('ios/bingle_ux.xcodeproj/project.pbxproj');

// The body of the PBXNativeTarget with this name.
const nativeTarget = name => {
  const match = project.match(
    new RegExp(
      `/\\* ${name} \\*/ = \\{\\n\\s*isa = PBXNativeTarget;([\\s\\S]*?)\\n\\t\\t\\};`,
    ),
  );
  expect(match).not.toBeNull();
  return match[1];
};

// The string an Info.plist gives a key.
const plistString = (plist, key) =>
  plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`))?.[1];

describe('notification service extension', () => {
  it('is an app extension target with its own bundle ID under the flavour', () => {
    expect(nativeTarget(NAME)).toContain(
      'productType = "com.apple.product-type.app-extension";',
    );
    const bundleIds = project.match(
      /PRODUCT_BUNDLE_IDENTIFIER = "\$\(BINGLE_BUNDLE_ID\)\.NotificationService";/g,
    );
    expect(bundleIds).toHaveLength(2);
  });

  it('is embedded in the app', () => {
    const app = nativeTarget('bingle_ux');
    expect(app).toContain('/* Embed Foundation Extensions */');
    expect(app).toMatch(/\/\* PBXTargetDependency \*\//);
    expect(project).toContain(
      `/* ${NAME}.appex in Embed Foundation Extensions */`,
    );
  });

  it('is embedded before the script phases, which would otherwise form a cycle', () => {
    const app = nativeTarget('bingle_ux');
    expect(app.indexOf('/* Embed Foundation Extensions */')).toBeLessThan(
      app.indexOf('/* [CP] Embed Pods Frameworks */'),
    );
  });

  it('compiles the badge store into both the app and the extension', () => {
    const buildFiles = project.match(
      /\/\* BingleBadgeStore\.swift in Sources \*\/ = \{isa = PBXBuildFile;/g,
    );
    expect(buildFiles).toHaveLength(2);
  });

  it('shares one App Group between the app and the extension', () => {
    for (const entitlements of [
      'ios/bingle_ux/bingle_ux.entitlements',
      'ios/bingle_ux/bingle_ux_push.entitlements',
      'ios/bingle_ux/bingle_ux_attest.entitlements',
      'ios/bingle_ux/bingle_ux_push_attest.entitlements',
      `ios/${NAME}/${NAME}.entitlements`,
    ]) {
      expect(read(entitlements)).toMatch(
        /<key>com\.apple\.security\.application-groups<\/key>\s*<array>\s*<string>group\.\$\(BINGLE_BUNDLE_ID\)<\/string>\s*<\/array>/,
      );
    }
    for (const infoPlist of [
      'ios/bingle_ux/Info.plist',
      `ios/${NAME}/Info.plist`,
    ]) {
      expect(plistString(read(infoPlist), 'BingleAppGroup')).toBe(APP_GROUP);
    }
  });

  it('gives the App Group reason for reading shared defaults in both privacy manifests', () => {
    const appGroupReason =
      /NSPrivacyAccessedAPICategoryUserDefaults<\/string>\s*<key>NSPrivacyAccessedAPITypeReasons<\/key>\s*<array>[^]*?<string>1C8F\.1<\/string>/;
    expect(read('ios/bingle_ux/PrivacyInfo.xcprivacy')).toMatch(appGroupReason);
    expect(read(`ios/${NAME}/PrivacyInfo.xcprivacy`)).toMatch(appGroupReason);
    expect(nativeTarget(NAME)).toContain('/* Resources */');
    expect(
      project.match(
        /\/\* PrivacyInfo\.xcprivacy in Resources \*\/ = \{isa = PBXBuildFile;/g,
      ),
    ).toHaveLength(2);
  });

  it('declares itself a notification service with the app version', () => {
    const plist = read(`ios/${NAME}/Info.plist`);
    expect(plistString(plist, 'NSExtensionPointIdentifier')).toBe(
      'com.apple.usernotifications.service',
    );
    expect(plistString(plist, 'NSExtensionPrincipalClass')).toBe(
      '$(PRODUCT_MODULE_NAME).NotificationService',
    );
    expect(plistString(plist, 'CFBundleVersion')).toBe(
      '$(CURRENT_PROJECT_VERSION)',
    );
    expect(project).toMatch(
      /CURRENT_PROJECT_VERSION = "\$\(BINGLE_BUILD_NUMBER\)";[\s\S]*PRODUCT_BUNDLE_IDENTIFIER = "\$\(BINGLE_BUNDLE_ID\)\.NotificationService";/,
    );
  });
});
