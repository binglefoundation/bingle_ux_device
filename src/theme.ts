// The flavour's accent color (issue bingle_ux_rn#229), for components that take a color as a
// prop. The stylesheets get the same one from src/styles/_variables.scss.

// The accent of a flavour that sets none, as in _variables.scss.
export const DEFAULT_ACCENT_COLOR = '#32a87d';

// The accent from a parsed build config, or DEFAULT_ACCENT_COLOR when the key is
// missing or not a color. scripts/select_network.sh has already checked it.
export function resolveAccentColor(config: unknown): string {
  const value =
    config !== null && typeof config === 'object'
      ? (config as { accent_color?: unknown }).accent_color
      : undefined;
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value)
    ? value.toLowerCase()
    : DEFAULT_ACCENT_COLOR;
}

// A plain require (not an import), as in branding.ts.
export const ACCENT_COLOR: string = resolveAccentColor(
  require('../application_build_config.json'),
);
