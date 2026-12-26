import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_MATCH_PALETTE_ID,
  TUNED_PUCK_PALETTES,
  getReadablePaletteAccent,
  normalizePuckPaletteId,
  parseMatchPalettePayload,
  resolveMatchPaletteState,
  resolveQueenAppearance,
} from '../gamePuckPalettes.ts';

test('defines all 6 tuned presets with Emerald & Obsidian as default', () => {
  assert.equal(DEFAULT_MATCH_PALETTE_ID, 'emerald-obsidian');
  assert.equal(TUNED_PUCK_PALETTES.length, 6);
  const ids = TUNED_PUCK_PALETTES.map((p) => p.id);
  assert.deepEqual(ids, [
    'emerald-obsidian',
    'classic-ivory-ebony',
    'sapphire-amber',
    'teal-plum',
    'rose-slate',
    'jade-pearl',
  ]);
});

test('every preset keeps P1, P2, and Queen visually distinct and shifts Queen outer ring when needed', () => {
  for (const preset of TUNED_PUCK_PALETTES) {
    const resolved = resolveMatchPaletteState(preset.id, false);
    assert.notEqual(resolved.p1Color.primary, resolved.p2Color.primary);
    assert.notEqual(resolved.p1Color.primary, resolved.queen.primary);
    assert.notEqual(resolved.p2Color.primary, resolved.queen.primary);
    assert.equal(resolved.queen.primary, '#C81E3A');
  }

  assert.equal(resolveQueenAppearance('rose-slate').outerGoldRing, '#FFE169');
  assert.equal(resolveQueenAppearance('sapphire-amber').outerGoldRing, '#FFE169');
  assert.equal(resolveQueenAppearance('emerald-obsidian').outerGoldRing, '#F5C542');
});

test('P1/P2 color swap flips coin assignment identically and preserves classic chess flag', () => {
  const normal = resolveMatchPaletteState('classic-ivory-ebony', false);
  const swapped = resolveMatchPaletteState('classic-ivory-ebony', true);

  assert.equal(normal.p1Color.primary, '#F4EFE6');
  assert.equal(normal.p2Color.primary, '#1F2229');
  assert.equal(normal.p1Color.hudBorder, '#334155');
  assert.equal(normal.chessUsesTraditionalPieces, true);

  assert.equal(swapped.p1Color.primary, '#1F2229');
  assert.equal(swapped.p2Color.primary, '#F4EFE6');
  assert.equal(swapped.chessUsesTraditionalPieces, false);
});

test('normalizePuckPaletteId and parseMatchPalettePayload sanitize unknown values safely', () => {
  assert.equal(normalizePuckPaletteId('unknown-preset'), 'emerald-obsidian');
  assert.equal(normalizePuckPaletteId('sapphire-amber'), 'sapphire-amber');

  assert.deepEqual(
    parseMatchPalettePayload({ paletteId: 'teal-plum', swapped: true }),
    { paletteId: 'teal-plum', swapped: true },
  );
  assert.equal(parseMatchPalettePayload({}), null);
});

test('getReadablePaletteAccent adapts Ivory/Pearl on light boards and Obsidian/Ebony on dark arenas', () => {
  const ivory = resolveMatchPaletteState('classic-ivory-ebony', false);
  assert.equal(getReadablePaletteAccent(ivory.p1Color, 'light'), ivory.p1Color.rim);
  assert.equal(getReadablePaletteAccent(ivory.p2Color, 'dark'), ivory.p2Color.highlight);
});
