const { withAndroidManifest } = require('@expo/config-plugins');

module.exports = function withPrivateVault(config) {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults;
    const permissions = manifest.manifest['uses-permission'] ?? [];
    const permissionName = 'android.permission.USE_BIOMETRIC';

    if (!permissions.some((permission) => permission.$['android:name'] === permissionName)) {
      permissions.push({ $: { 'android:name': permissionName } });
      manifest.manifest['uses-permission'] = permissions;
    }

    const application = manifest.manifest.application?.[0];
    if (application) {
      application.$['android:allowBackup'] = 'false';
    }

    return modConfig;
  });
};
