import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_VIDEO_FILTER_PREFS,
  VIDEO_FILTERS,
  clamp01,
  computeBeautyOverlay,
  computePreviewLayers,
  describeFilterIntensity,
  isLowPowerDevice,
  normalizeVideoFilterPrefs,
} from '../videoFilterModel.ts';

test('legacy 14-filter presets are removed and only clean Natural Beauty Mode remains', () => {
  assert.equal(VIDEO_FILTERS.length, 1);
  assert.equal(VIDEO_FILTERS[0].id, 'natural-beauty');
  for (const f of VIDEO_FILTERS) {
    assert.ok(!/zeiss|leica|monochrome|sunset|cinema/i.test(f.name));
  }
});

test('Beauty Mode is OFF by default and mounts zero layers and zero blur', () => {
  assert.equal(DEFAULT_VIDEO_FILTER_PREFS.enabled, false);
  assert.equal(DEFAULT_VIDEO_FILTER_PREFS.naturalSkin, true);
  const off = computeBeautyOverlay(DEFAULT_VIDEO_FILTER_PREFS, false);
  assert.deepEqual(off.layers, []);
  assert.equal(off.blurIntensity, 0);
  assert.deepEqual(computePreviewLayers(DEFAULT_VIDEO_FILTER_PREFS, false), []);
});

test('Natural Skin guard caps softness blur and warm glow so skin stays real', () => {
  const natural = computeBeautyOverlay(
    { enabled: true, softness: 1, glow: 1, brightness: 1, naturalSkin: true },
    false,
  );
  const full = computeBeautyOverlay(
    { enabled: true, softness: 1, glow: 1, brightness: 1, naturalSkin: false },
    false,
  );

  assert.ok(natural.blurIntensity > 0 && natural.blurIntensity <= 7);
  assert.ok(full.blurIntensity > natural.blurIntensity && full.blurIntensity <= 12);
  assert.ok(natural.layers.length === 2);
  assert.ok(natural.layers[0].opacity <= 0.11, 'warm glow must stay ultra-subtle');
  assert.ok(natural.layers[1].opacity <= 0.09, 'brightness lift must stay subtle');
  assert.ok(natural.layers[0].opacity < full.layers[0].opacity);
});

test('low-power devices get gentler blur and opacity', () => {
  assert.equal(isLowPowerDevice({ totalMemoryBytes: 2 * 1024 ** 3 }), true);
  assert.equal(isLowPowerDevice({ isLowRamDevice: true, totalMemoryBytes: 8 * 1024 ** 3 }), true);
  assert.equal(isLowPowerDevice({ totalMemoryBytes: 8 * 1024 ** 3, processorCount: 8 }), false);

  const prefs = { enabled: true, softness: 0.9, glow: 0.8, brightness: 0.6, naturalSkin: false };
  const normal = computeBeautyOverlay(prefs, false);
  const lite = computeBeautyOverlay(prefs, true);
  assert.ok(lite.blurIntensity < normal.blurIntensity);
  assert.ok(lite.layers[0].opacity < normal.layers[0].opacity);
});

test('normalizeVideoFilterPrefs repairs invalid values and migrates legacy beautyIntensity', () => {
  assert.deepEqual(normalizeVideoFilterPrefs(null), DEFAULT_VIDEO_FILTER_PREFS);

  const migrated = normalizeVideoFilterPrefs({
    filterId: 'zeiss-natural',
    filterIntensity: 0.8,
    beautyIntensity: 0.5,
    skinToneProtect: true,
  });
  assert.equal(migrated.enabled, true);
  assert.equal(migrated.softness, 0.5);
  assert.equal(migrated.naturalSkin, true);

  const clamped = normalizeVideoFilterPrefs({
    enabled: true,
    softness: 4,
    glow: -1,
    brightness: 'NaN',
    naturalSkin: false,
  });
  assert.equal(clamped.enabled, true);
  assert.equal(clamped.softness, 1);
  assert.equal(clamped.glow, 0);
  assert.equal(clamped.brightness, 0);
  assert.equal(clamped.naturalSkin, false);

  assert.equal(clamp01('0.42'), 0.42);
  assert.equal(describeFilterIntensity(0.75), '75%');
});
