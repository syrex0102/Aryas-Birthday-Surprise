const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('enc');

// Prevent Metro file-map from reading transient Gradle/CMake build directories during native builds
const prevBlockList = config.resolver.blockList;
const androidBuildPattern = /[\\/](?:android|\.cxx|\.gradle)[\\/](?:build|intermediates)[\\/]/;
config.resolver.blockList = prevBlockList
  ? Array.isArray(prevBlockList)
    ? [...prevBlockList, androidBuildPattern]
    : [prevBlockList, androidBuildPattern]
  : androidBuildPattern;

config.server = {
  ...config.server,
  unstable_serverRoot: __dirname,
};

module.exports = config;
