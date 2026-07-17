const sassTransformer = require('react-native-sass-transformer');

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
