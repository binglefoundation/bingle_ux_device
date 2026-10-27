// Build-time app branding (issues #46, #111). The app's display name comes from
// the `app_name` key of the build flavour (application_build_flavour_*.json:
// "Bingler" for the App Store, "Bingle Client" for development), which
// scripts/select_network.sh materialises as application_build_config.json at
// the project root. Metro bundles it here so the name is available
// synchronously for UI strings; the native home-screen name is set from the
// same key by the iOS "Apply app branding" build phase and by
// android/app/build.gradle.
//
// Only the client app's name is branded: references to the protocol or its
// operator ("Bingle account", "Bingle network", "Bingle Foundation", the Terms
// of Use) stay as-is.

// The development flavour's name, used when no build config names the app.
export const DEFAULT_APP_NAME = 'Bingle Client';

// The app name from a parsed build config, or DEFAULT_APP_NAME when the key is
// missing, not a string, or blank.
export function resolveAppName(config: unknown): string {
  const value =
    config !== null && typeof config === 'object'
      ? (config as { app_name?: unknown }).app_name
      : undefined;
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : DEFAULT_APP_NAME;
}

// A plain require (not an import) so type checking does not depend on the
// gitignored, build-time file existing.
export const APP_NAME: string = resolveAppName(
  require('../application_build_config.json'),
);
