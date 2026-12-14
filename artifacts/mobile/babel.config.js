const path = require('path');

module.exports = function (api) {
  api.cache(true);
  const babelPresetExpo = require.resolve('babel-preset-expo', {
    paths: [__dirname, path.dirname(require.resolve('expo/package.json', { paths: [__dirname] }))],
  });
  return {
    presets: [[babelPresetExpo, { unstable_transformImportMeta: true }]],
  };
};
