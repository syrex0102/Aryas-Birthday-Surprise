/**
 * Dynamic Expo configuration layered over app.json.
 * Reads build-time Google Maps Platform key from environment variables
 * (never hardcoding secret/restricted credentials into source control).
 */
module.exports = ({ config }) => {
  const googleMapsApiKey = (
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.ANDROID_GOOGLE_MAPS_API_KEY ||
    ''
  ).trim();

  const existingPlugins = Array.isArray(config.plugins) ? config.plugins : [];
  const hasRnMapsPlugin = existingPlugins.some(
    (entry) => entry === 'react-native-maps' || (Array.isArray(entry) && entry[0] === 'react-native-maps'),
  );

  const rnMapsPluginEntry = googleMapsApiKey
    ? ['react-native-maps', { androidGoogleMapsApiKey: googleMapsApiKey }]
    : 'react-native-maps';

  const nextPlugins = hasRnMapsPlugin
    ? existingPlugins.map((entry) =>
        entry === 'react-native-maps' || (Array.isArray(entry) && entry[0] === 'react-native-maps')
          ? rnMapsPluginEntry
          : entry,
      )
    : [...existingPlugins, rnMapsPluginEntry];

  return {
    ...config,
    android: {
      ...(config.android || {}),
      ...(googleMapsApiKey
        ? {
            config: {
              ...((config.android && config.android.config) || {}),
              googleMaps: {
                apiKey: googleMapsApiKey,
              },
            },
          }
        : {}),
    },
    plugins: nextPlugins,
    extra: {
      ...(config.extra || {}),
      googleMapsApiKey,
      hasGoogleMapsApiKey: Boolean(googleMapsApiKey),
    },
  };
};
