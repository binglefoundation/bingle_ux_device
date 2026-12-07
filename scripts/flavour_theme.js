// A flavour's colours (bingle_ux_rn#229), optional keys of its flavour.json:
//   icon_background   the app icon's background, behind the white mark
//   text_color        the app's main text
//   background_color  the app's screens
//   accent_color      buttons, links, switches and icons
// select_network.sh checks them and puts them in application_build_config.json.
// sassTransformer.js compiles all but the first into the stylesheets,
// and src/theme.ts gives components the accent. A flavour without
// them gets the standard colours.

const fs = require('fs');
const path = require('path');

const COLOUR = /^#[0-9A-Fa-f]{6}$/;
const STYLE_KEYS = ['text_color', 'background_color', 'accent_color'];
const KEYS = ['icon_background', ...STYLE_KEYS];

// Surfaces that keep their colours and have main text on them: inputs, toolbars
// and the two message bubbles (src/styles/_variables.scss).
const SURFACES = ['#ffffff', '#f2f2f7', '#f9f9f9', '#fff9c4', '#c3e3c8'];

const rgb = colour =>
  [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16));

// The Web Content Accessibility Guidelines (WCAG) relative luminance and contrast ratio.
const luminance = colour => {
  const [r, g, b] = rgb(colour).map(value => {
    const c = value / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};

// What is wrong with a config's colours, or null.
const themeError = config => {
  for (const key of KEYS) {
    const value = config[key];
    if (
      value !== undefined &&
      (typeof value !== 'string' || !COLOUR.test(value))
    ) {
      return `${key} is not a colour like #1A2B3C`;
    }
  }
  const {
    icon_background: icon,
    text_color: text = '#000000',
    background_color: background = '#ffffff',
    accent_color: accent,
  } = config;
  if (icon !== undefined && contrast(icon, '#ffffff') < 3) {
    return 'icon_background is too light for the white mark on it (the contrast must be at least 3:1)';
  }
  // The greys and the bubbles are fixed, and made for a light screen.
  if (luminance(background) < 0.8) {
    return 'background_color is too dark for the rest of the app (its luminance must be at least 0.8)';
  }
  for (const surface of [background, ...SURFACES]) {
    if (contrast(text, surface) < 4.5) {
      return `text_color is too light to read on ${surface} (the contrast must be at least 4.5:1)`;
    }
  }
  // White text on it, and links in it on a screen, a menu or an input.
  if (accent !== undefined) {
    for (const surface of ['#ffffff', '#f2f2f7', background]) {
      if (contrast(accent, surface) < 4.5) {
        return `accent_color is too light against ${surface} (the contrast must be at least 4.5:1)`;
      }
    }
  }
  return null;
};

// The colours the stylesheets use, from the selected flavour's config. A missing
// config has none. It can't be a broken one: the app bundles the same file.
const styleTheme = root => {
  const file = path.join(root, 'application_build_config.json');
  const config = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : {};
  return Object.fromEntries(
    STYLE_KEYS.filter(key => COLOUR.test(config[key] ?? '')).map(key => [
      key,
      config[key].toLowerCase(),
    ]),
  );
};

const styleThemeKey = root => JSON.stringify(styleTheme(root));

module.exports = { rgb, contrast, themeError, styleTheme, styleThemeKey };

if (require.main === module) {
  console.log(styleThemeKey(path.join(__dirname, '..')));
}
