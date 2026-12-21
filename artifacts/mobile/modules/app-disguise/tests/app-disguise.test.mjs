import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  APP_DISGUISE_PRESETS,
  getAppDisguisePreset,
  isValidAppDisguiseId,
} from '../src/disguiseCatalog.ts';
import { createSerializedDisguiseApplier } from '../src/disguiseQueue.ts';

const require = createRequire(import.meta.url);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(testDir, '..', '..', '..');
const plugin = require(path.join(mobileRoot, 'plugins', 'with-app-disguise.js'));

test('disguise catalog stays consistent between TypeScript, Kotlin, and Expo config plugin', () => {
  assert.equal(APP_DISGUISE_PRESETS.length, 13);

  const ids = new Set(APP_DISGUISE_PRESETS.map((p) => p.id));
  const aliases = new Set(APP_DISGUISE_PRESETS.map((p) => p.aliasSuffix));
  const mipmaps = new Set(APP_DISGUISE_PRESETS.map((p) => p.mipmapName));
  const labels = new Set(APP_DISGUISE_PRESETS.map((p) => p.appName));

  assert.equal(ids.size, 13);
  assert.equal(aliases.size, 13);
  assert.equal(mipmaps.size, 13);
  assert.equal(labels.size, 13);

  assert.equal(isValidAppDisguiseId('simtool'), true);
  assert.equal(getAppDisguisePreset('simtool').appName, 'SimTool');
  assert.equal(isValidAppDisguiseId('files'), true);
  assert.equal(isValidAppDisguiseId('settings'), true);
  assert.equal(isValidAppDisguiseId('compass'), true);
  assert.equal(isValidAppDisguiseId('recorder'), true);
  assert.equal(isValidAppDisguiseId('scanner'), true);
  assert.equal(isValidAppDisguiseId('updater'), true);
  assert.equal(getAppDisguisePreset('updater').appName, 'System Update');
  assert.equal(isValidAppDisguiseId('notes'), true);
  assert.equal(isValidAppDisguiseId('unknown'), false);
  assert.equal(getAppDisguisePreset('default').defaultEnabled, true);
  assert.equal(
    APP_DISGUISE_PRESETS.filter((p) => p.defaultEnabled).length,
    1,
    'Exactly one launcher alias should be enabled by default',
  );

  // Plugin manifest preset list must mirror TS catalog 1:1
  assert.equal(plugin.DISGUISE_MANIFEST_PRESETS.length, APP_DISGUISE_PRESETS.length);
  for (const preset of APP_DISGUISE_PRESETS) {
    const pluginMatch = plugin.DISGUISE_MANIFEST_PRESETS.find((p) => p.id === preset.id);
    assert.ok(pluginMatch, `Missing plugin preset for ${preset.id}`);
    assert.equal(pluginMatch.aliasSuffix, preset.aliasSuffix);
    assert.equal(pluginMatch.defaultEnabled, preset.defaultEnabled);
  }

  // Verify Kotlin module stays synchronized with all alias suffixes & post-success commit safety
  const ktPath = path.join(
    mobileRoot,
    'modules',
    'app-disguise',
    'android',
    'src',
    'main',
    'java',
    'expo',
    'modules',
    'appdisguise',
    'AppDisguiseModule.kt',
  );
  const ktSource = fs.readFileSync(ktPath, 'utf8');
  for (const preset of APP_DISGUISE_PRESETS) {
    assert.ok(ktSource.includes(`"${preset.aliasSuffix}"`), `Kotlin missing ${preset.aliasSuffix}`);
    assert.ok(ktSource.includes(`"${preset.mipmapName}"`), `Kotlin missing ${preset.mipmapName}`);
  }
  assert.ok(ktSource.includes('operationLock'), 'Kotlin should serialize launcher alias changes');
  assert.ok(
    ktSource.indexOf('.commit()') < ktSource.indexOf('applyAliasSetAtomically(pm, pkg, target'),
    'Kotlin must persist preference before the PackageManager swap restarts the app',
  );
  assert.ok(
    !ktSource.includes('PackageManager.SYNCHRONOUS'),
    'Kotlin must not block the app waiting for launcher broadcasts',
  );
  assert.ok(
    ktSource.includes('PackageManager.DONT_KILL_APP'),
    'Kotlin must keep the process alive so icon switching is instant and does not reset unlock',
  );
  assert.ok(
    ktSource.includes('setComponentEnabledSettings'),
    'Kotlin should apply alias changes in one atomic update on Android 13+ so launchers refresh once',
  );
  assert.ok(
    ktSource.indexOf('COMPONENT_ENABLED_STATE_ENABLED)') <
      ktSource.indexOf('COMPONENT_ENABLED_STATE_DISABLED)'),
    'Kotlin should enable the new launcher alias before disabling the old ones',
  );
});

test('applyDisguiseManifest moves MAIN/LAUNCHER into idempotent activity-alias entries while preserving deep links', () => {
  const sampleManifest = {
    manifest: {
      application: [
        {
          activity: [
            {
              $: { 'android:name': '.MainActivity', 'android:exported': 'true' },
              'intent-filter': [
                {
                  action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
                  category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
                },
                {
                  action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
                  category: [
                    { $: { 'android:name': 'android.intent.category.DEFAULT' } },
                    { $: { 'android:name': 'android.intent.category.BROWSABLE' } },
                  ],
                  data: [{ $: { 'android:scheme': 'mobile' } }],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  plugin.applyDisguiseManifest(sampleManifest);
  plugin.applyDisguiseManifest(sampleManifest);

  const app = sampleManifest.manifest.application[0];
  const mainActivity = app.activity[0];
  assert.equal(mainActivity['intent-filter'].length, 1);
  assert.equal(mainActivity['intent-filter'][0].action[0].$['android:name'], 'android.intent.action.VIEW');

  const aliases = app['activity-alias'];
  assert.equal(aliases.length, 13);

  const enabledAliases = aliases.filter((a) => a.$['android:enabled'] === 'true');
  assert.equal(enabledAliases.length, 1);
  assert.equal(enabledAliases[0].$['android:name'], '.MainActivityDefault');
  assert.equal(enabledAliases[0].$['android:targetActivity'], '.MainActivity');
  assert.equal(enabledAliases[0].$['android:icon'], '@mipmap/ic_launcher');
  assert.equal(enabledAliases[0].$['android:roundIcon'], '@mipmap/ic_launcher');
});

test('writeDisguiseIconResources creates valid adaptive icons, vectors, and fallback PNGs', () => {
  const tmpAndroidRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arya-disguise-test-'));
  try {
    plugin.writeDisguiseIconResources(tmpAndroidRoot);
    const resDir = path.join(tmpAndroidRoot, 'app', 'src', 'main', 'res');
    const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

    for (const preset of APP_DISGUISE_PRESETS) {
      if (preset.id === 'default') continue;
      const adaptivePath = path.join(resDir, 'mipmap-anydpi-v26', `${preset.mipmapName}.xml`);
      const bgPath = path.join(resDir, 'drawable', `${preset.mipmapName}_bg.xml`);
      const fgPath = path.join(resDir, 'drawable', `${preset.mipmapName}_fg.xml`);
      const pngPathXhdpi = path.join(resDir, 'mipmap-xhdpi', `${preset.mipmapName}.png`);
      const pngPathXxhdpi = path.join(resDir, 'mipmap-xxhdpi', `${preset.mipmapName}.png`);
      const pngPath = path.join(resDir, 'mipmap-xxxhdpi', `${preset.mipmapName}.png`);

      assert.equal(fs.existsSync(adaptivePath), true, `Missing adaptive xml for ${preset.id}`);
      assert.equal(fs.existsSync(bgPath), true, `Missing bg vector for ${preset.id}`);
      assert.equal(fs.existsSync(fgPath), true, `Missing fg vector for ${preset.id}`);
      assert.equal(fs.existsSync(pngPathXhdpi), true, `Missing xhdpi png fallback for ${preset.id}`);
      assert.equal(fs.existsSync(pngPathXxhdpi), true, `Missing xxhdpi png fallback for ${preset.id}`);
      assert.equal(fs.existsSync(pngPath), true, `Missing png fallback for ${preset.id}`);

      const pngBytes = fs.readFileSync(pngPath);
      assert.equal(pngBytes.subarray(0, 8).equals(pngMagic), true);
      assert.ok(fs.readFileSync(fgPath, 'utf8').includes('<vector'));
    }
  } finally {
    fs.rmSync(tmpAndroidRoot, { recursive: true, force: true });
  }
});

test('createSerializedDisguiseApplier runs icon switches sequentially and retains prior state on error', async () => {
  const events = [];
  let activeState = 'default';
  let inFlight = 0;
  let maxConcurrent = 0;

  const serializedApply = createSerializedDisguiseApplier(async (presetId) => {
    inFlight += 1;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    events.push(`start:${presetId}`);
    try {
      await new Promise((resolve) => setTimeout(resolve, presetId === 'weather' ? 25 : 5));
      if (presetId === 'notes') {
        throw new Error('PackageManager rejected component swap');
      }
      activeState = presetId;
      events.push(`done:${presetId}`);
      return {
        success: true,
        activeId: presetId,
        changed: true,
        message: 'ok',
      };
    } finally {
      inFlight -= 1;
    }
  });

  const p1 = serializedApply('weather');
  const p2 = serializedApply('notes').catch((err) => ({ error: err.message }));
  const p3 = serializedApply('clock');

  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);

  assert.equal(maxConcurrent, 1, 'Serialized applier must never run two switches concurrently');
  assert.deepEqual(events, [
    'start:weather',
    'done:weather',
    'start:notes',
    'start:clock',
    'done:clock',
  ]);
  assert.equal(r1.activeId, 'weather');
  assert.equal(r2.error, 'PackageManager rejected component swap');
  assert.equal(r3.activeId, 'clock');
  assert.equal(activeState, 'clock');
});
