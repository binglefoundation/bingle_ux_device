const crypto = require('crypto');
const metroBabelTransformer = require('@react-native/metro-babel-transformer');
const sass = require('sass');
const sassTransformer = require('react-native-sass-transformer');

const { rgb, styleTheme, styleThemeKey } = require('./scripts/flavour_theme');

// flavour-color($key, $fallback) in a stylesheet: the selected flavour's colour, or
// the fallback (bingle_ux_rn#229).
const flavourColor = (key, fallback) => {
  const colour = styleTheme(__dirname)[key.getValue()];
  if (colour === undefined) {
    return fallback;
  }
  return new sass.types.Color(...rgb(colour));
};

// Metro's cache keeps compiled stylesheets, so the colours are part of its key, or a
// build could have the last flavour's.
module.exports.getCacheKey = () =>
  crypto
    .createHash('md5')
    .update(metroBabelTransformer.getCacheKey())
    .update(styleThemeKey(__dirname))
    .digest('hex');

module.exports.transform = ({ src, filename, options, ...rest }) => {
  if (!filename.endsWith('.scss') && !filename.endsWith('.sass')) {
    return sassTransformer.transform({ src, filename, options, ...rest });
  }

  const currentSassOptions = options?.sassOptions ?? {};
  const silenceDeprecations = new Set([
    ...(currentSassOptions.silenceDeprecations ?? []),
    'legacy-js-api',
  ]);

  const nextOptions = {
    ...(options ?? {}),
    sassOptions: {
      ...currentSassOptions,
      functions: {
        ...currentSassOptions.functions,
        'flavour-color($key, $fallback)': flavourColor,
      },
      silenceDeprecations: Array.from(silenceDeprecations),
    },
  };

  return sassTransformer.transform({
    src,
    filename,
    options: nextOptions,
    ...rest,
  });
};
