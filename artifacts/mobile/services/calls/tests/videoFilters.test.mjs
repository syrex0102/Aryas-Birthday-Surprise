import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_VIDEO_FILTER_PREFS,
  VIDEO_FILTERS,
  clamp01,
  computePreviewLayers,
  getVideoFilter,
  isLowPowerDevice,
  normalizeVideoFilterPrefs,
} from '../videoFilterModel.ts';

test('filter collection has all 14 requested looks with unique ids and the Original camera option', () => {
  assert.equal(VIDEO_FILTERS.length, 14);
  assert.equal(new Set(VIDEO_FILTERS.map((f) => f.id)).size, 14);
  const names = VIDEO_FILTERS.map((f) => f.name);
  assert.ok(names.includes('Original Camera'));
  for (const wanted of [
    'ZEISS Natural Portrait-inspired',
    'ZEISS Cinematic-inspired',
    'ZEISS Soft Contrast-inspired',
    'ZEISS Portrait Glow-inspired',
    'Leica Natural-inspired',
    'Leica Classic-inspired',
    'Leica Warm Tone-inspired',
    'Leica Monochrome-inspired',
    'Soft Romantic',
    'Warm Sunset',
    'Cool Cinema',
    'Natural Skin',
    'Gentle Beauty',
  ]) {
    assert.ok(names.includes(wanted), `missing filter ${wanted}`);
  }
  // No official certification wording.
  for (const filter of VIDEO_FILTERS) {
    assert.ok(!/official|certified/i.test(filter.tagline));
  }
});

test('original camera applies no layers and intensity scales tint opacity', () => {
  assert.equal(DEFAULT_VIDEO_FILTER_PREFS.beautyIntensity, 0, 'Beauty Mode is OFF by default');
  assert.deepEqual(computePreviewLayers(DEFAULT_VIDEO_FILTER_PREFS, false), []);
  // Beauty works on its own even when the Original camera is selected.
  const beautyOnly = computePreviewLayers({ ...DEFAULT_VIDEO_FILTER_PREFS, beautyIntensity: 0.5 }, false);
  assert.equal(beautyOnly.length, 1);
  assert.ok(beautyOnly[0].opacity > 0.1);

  const soft = { filterId: 'leica-warm', filterIntensity: 0.5, beautyIntensity: 0, skinToneProtect: false };
  const full = { ...soft, filterIntensity: 1 };
  const softLayers = computePreviewLayers(soft, false);
  const fullLayers = computePreviewLayers(full, false);
  assert.equal(softLayers[0].opacity, fullLayers[0].opacity / 2);
  assert.equal(fullLayers[0].color, '#E8A45C');
  assert.ok(computePreviewLayers({ ...full, filterIntensity: 0 }, false).length === 0);
});

test('skin-tone protection lowers warm tint and beauty adds a gentle glow', () => {
  const base = { filterId: 'warm-sunset', filterIntensity: 1, beautyIntensity: 0.4, skinToneProtect: true };
  const protectedLayers = computePreviewLayers(base, false);
  const rawLayers = computePreviewLayers({ ...base, skinToneProtect: false }, false);
  assert.ok(protectedLayers[0].opacity < rawLayers[0].opacity);
  // Beauty layer is capped so skin never looks over-smoothed.
  const beautyLayer = protectedLayers[protectedLayers.length - 1];
  assert.ok(beautyLayer.opacity <= 0.22);
  // Beauty does not add anything when beauty intensity is zero.
  const noBeauty = computePreviewLayers({ ...base, beautyIntensity: 0 }, false);
  assert.ok(noBeauty.length < protectedLayers.length);
});

test('low-power phones get a reduced, lighter layer stack (graceful fallback)', () => {
  assert.equal(isLowPowerDevice({ totalMemoryBytes: 2 * 1024 ** 3 }), true);
  assert.equal(isLowPowerDevice({ isLowRamDevice: true, totalMemoryBytes: 8 * 1024 ** 3 }), true);
  assert.equal(isLowPowerDevice({ totalMemoryBytes: 8 * 1024 ** 3, processorCount: 8 }), false);

  const prefs = { filterId: 'zeiss-cinematic', filterIntensity: 1, beautyIntensity: 0.6, skinToneProtect: false };
  const full = computePreviewLayers(prefs, false);
  const lite = computePreviewLayers(prefs, true);
  assert.ok(lite.length < full.length, 'lite stack must have fewer layers');
  assert.ok(lite[0].opacity < full[0].opacity, 'lite tint must be softer');
});

test('monochrome filter uses grey layers and prefs normalize safely', () => {
  const layers = computePreviewLayers(
    { filterId: 'leica-mono', filterIntensity: 1, beautyIntensity: 0, skinToneProtect: false },
    false,
  );
  assert.equal(layers[0].color, '#8A8A8A');
  assert.ok(layers.length >= 2);

  assert.deepEqual(normalizeVideoFilterPrefs(null), DEFAULT_VIDEO_FILTER_PREFS);
  const repaired = normalizeVideoFilterPrefs({ filterId: 'nope', filterIntensity: 5, beautyIntensity: -2 });
  assert.equal(repaired.filterId, 'original');
  assert.equal(repaired.filterIntensity, 1);
  assert.equal(repaired.beautyIntensity, 0);
  assert.equal(repaired.skinToneProtect, true);
  assert.equal(getVideoFilter('unknown').id, 'original');
  assert.equal(clamp01('0.5'), 0.5);
});
