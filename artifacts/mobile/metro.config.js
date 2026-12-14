const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('enc');
config.server = {
  ...config.server,
  unstable_serverRoot: __dirname,
};

module.exports = config;
