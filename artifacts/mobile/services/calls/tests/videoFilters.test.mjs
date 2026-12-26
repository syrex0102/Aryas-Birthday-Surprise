import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_VIDEO_FILTER_PREFS,
  VIDEO_FILTERS,
  applyBeautyPreset,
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

test('Beauty Mode is OFF by default and bypasses all processing cleanly', () => {
  assert.equal(DEFAULT_VIDEO_FILTER_PREFS.enabled, false);
  assert.equal(DEFAULT_VIDEO_FILTER_PREFS.preset, 'off');
  assert.equal(DEFAULT_VIDEO_FILTER_PREFS.naturalSkin, true);
  const off = computeBeautyOverlay(DEFAULT_VIDEO_FILTER_PREFS, false);
  assert.equal(off.bypassProcessing, true);
  assert.deepEqual(off.layers, []);
  assert.equal(off.blurIntensity, 0);
  assert.equal(off.cssFilterFallback, 'none');
  assert.equal(off.shader.enabled, false);
  assert.deepEqual(computePreviewLayers(DEFAULT_VIDEO_FILTER_PREFS, false), []);
});

test('Natural Beauty and Soft Glow keep whole-frame blur at 0 and preserve sharp edges via shader params', () => {
  const natural = computeBeautyOverlay(applyBeautyPreset('natural'), false);
  const softGlow = computeBeautyOverlay(applyBeautyPreset('soft-glow'), false);

  assert.equal(natural.bypassProcessing, false);
  assert.equal(natural.blurIntensity, 0, 'whole-frame BlurView smear must remain disabled');
  assert.equal(softGlow.blurIntensity, 0);
  assert.ok(natural.shader.enabled && natural.shader.edgeSharpness >= 0.85);
  assert.ok(natural.shader.skinMaskStrength >= 0.9);
  assert.ok(natural.layers.length === 2);
  assert.ok(natural.layers[0].opacity <= 0.085, 'warm glow must stay ultra-subtle');
  assert.ok(natural.layers[1].opacity <= 0.065, 'brightness lift must stay subtle');
  assert.ok(softGlow.shader.softness > natural.shader.softness);

  const backOff = applyBeautyPreset('off', softGlow.shader.enabled ? applyBeautyPreset('soft-glow') : undefined);
  assert.equal(backOff.enabled, false);
  assert.equal(backOff.preset, 'off');
});

test('low-power devices scale down beauty intensity cleanly without adding blur', () => {
  assert.equal(isLowPowerDevice({ totalMemoryBytes: 2 * 1024 ** 3 }), true);
  assert.equal(isLowPowerDevice({ isLowRamDevice: true, totalMemoryBytes: 8 * 1024 ** 3 }), true);
  assert.equal(isLowPowerDevice({ totalMemoryBytes: 8 * 1024 ** 3, processorCount: 8 }), false);

  const prefs = { enabled: true, softness: 0.9, glow: 0.8, brightness: 0.6, naturalSkin: false };
  const normal = computeBeautyOverlay(prefs, false);
  const lite = computeBeautyOverlay(prefs, true);
  assert.equal(lite.blurIntensity, 0);
  assert.ok(lite.shader.softness < normal.shader.softness);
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
