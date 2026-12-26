const { withAndroidManifest, withAppBuildGradle, withMainActivity } = require('expo/config-plugins');

function patchAppBuildGradle(contents) {
  let updated = contents;

  if (!updated.includes('coreLibraryDesugaringEnabled')) {
    if (updated.includes('compileOptions {')) {
      updated = updated.replace(
        /compileOptions\s*\{/,
        'compileOptions {\n        coreLibraryDesugaringEnabled true',
      );
    } else {
      updated = updated.replace(
        /android\s*\{/,
        'android {\n    compileOptions {\n        coreLibraryDesugaringEnabled true\n    }',
      );
    }
  }

  if (!updated.includes('libsignal_jni_testing.so')) {
    updated = updated.replace(
      /android\s*\{/,
      "android {\n    packagingOptions {\n        jniLibs {\n            excludes += ['**/libsignal_jni_testing.so']\n        }\n    }",
    );
  }

  if (!updated.includes('desugar_jdk_libs')) {
    updated = updated.replace(
      /dependencies\s*\{/,
      "dependencies {\n    coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs:2.1.4'",
    );
  }

  return updated;
}

module.exports = function withPrivateVault(config) {
  let next = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults;
    const permissions = manifest.manifest['uses-permission'] ?? [];
    for (const permissionName of [
      'android.permission.USE_BIOMETRIC',
      'android.permission.ACCESS_NETWORK_STATE',
    ]) {
      if (!permissions.some((permission) => permission.$['android:name'] === permissionName)) {
        permissions.push({ $: { 'android:name': permissionName } });
      }
    }
    manifest.manifest['uses-permission'] = permissions;

    // Android 11+ visibility for offline/system speech recognition services
    const queries = manifest.manifest.queries ?? [];
    const hasRecognitionQuery = queries.some((q) =>
      (q.intent ?? []).some((intent) =>
        (intent.action ?? []).some((act) => act.$['android:name'] === 'android.speech.RecognitionService'),
      ),
    );
    if (!hasRecognitionQuery) {
      queries.push({
        intent: [{ action: [{ $: { 'android:name': 'android.speech.RecognitionService' } }] }],
      });
      manifest.manifest.queries = queries;
    }

    const application = manifest.manifest.application?.[0];
    if (application) {
      application.$['android:allowBackup'] = 'false';
      application.$['android:largeHeap'] = 'true';
      const activities = application.activity ?? [];
      for (const act of activities) {
        const name = act.$?.['android:name'] ?? '';
        if (name === '.MainActivity' || name.endsWith('.MainActivity')) {
          act.$['android:supportsPictureInPicture'] = 'true';
          act.$['android:alwaysRetainTaskState'] = 'true';
          if (!act.$['android:launchMode']) {
            act.$['android:launchMode'] = 'singleTask';
          }
          const existingCfg = String(act.$['android:configChanges'] ?? '')
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean);
          for (const requiredToken of [
            'screenSize',
            'smallestScreenSize',
            'screenLayout',
            'orientation',
            'keyboard',
            'keyboardHidden',
            'uiMode',
            'density',
          ]) {
            if (!existingCfg.includes(requiredToken)) {
              existingCfg.push(requiredToken);
            }
          }
          act.$['android:configChanges'] = existingCfg.join('|');
        }
      }
    }

    return modConfig;
  });

  next = withAppBuildGradle(next, (modConfig) => {
    if (modConfig.modResults.language === 'groovy') {
      modConfig.modResults.contents = patchAppBuildGradle(modConfig.modResults.contents);
    }
    return modConfig;
  });

  // Ensure Android never restores stale react-native-screens Fragments across OS process kills
  next = withMainActivity(next, (modConfig) => {
    const contents = modConfig.modResults.contents;
    if (typeof contents === 'string' && contents.includes('super.onCreate(savedInstanceState)')) {
      modConfig.modResults.contents = contents.replace(
        'super.onCreate(savedInstanceState)',
        'super.onCreate(null)',
      );
    }
    return modConfig;
  });

  return next;
};
