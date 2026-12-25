import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILT_IN_DIARY_THEMES,
  createDefaultDiaryThemePrefs,
  resolveDiaryTheme,
  sanitizeDiaryThemePrefs,
} from '../diaryThemes.ts';
import {
  mergeDiaryAndLegacySketches,
  sanitizeDiarySketchList,
} from '../diarySketchModel.ts';
import { normalizePaintDocument } from '../../../components/gallery/studio/studioEngine.ts';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(testDir, '..', '..', '..');

test('all required built-in diary themes exist and resolve per-entry without data loss', () => {
  const names = BUILT_IN_DIARY_THEMES.map((t) => t.name);
  for (const required of [
    'Midnight Plum',
    'Romantic Pink',
    'Lavender Dreams',
    'Warm Paper',
    'Minimal Ivory',
    'Classic Journal',
    'Soft Pastel',
  ]) {
    assert.equal(names.includes(required), true, `Missing required diary theme: ${required}`);
  }

  const prefs = sanitizeDiaryThemePrefs({
    ...createDefaultDiaryThemePrefs(),
    globalThemeId: 'midnight_plum',
    perEntryThemeIds: { 'entry-1': 'lavender_dreams', 'entry-2': 'romantic_pink' },
  });
  assert.equal(resolveDiaryTheme(prefs, null).id, 'midnight_plum');
  assert.equal(resolveDiaryTheme(prefs, 'entry-1').id, 'lavender_dreams');
  assert.equal(resolveDiaryTheme(prefs, 'entry-2').id, 'romantic_pink');
  assert.equal(resolveDiaryTheme(prefs, 'unknown-entry').id, 'midnight_plum');
});

test('legacy Gallery drawings merge seamlessly into Diary sketches with preserved strokes', () => {
  const legacyDrawing = {
    id: 'gdraw-legacy-1',
    title: 'Sunset Sketch',
    createdAt: '2026-12-20T10:00:00Z',
    updatedAt: '2026-12-20T10:05:00Z',
    data: {
      strokes: [{ style: 'pen', d: 'M 10 10 L 80 90', color: '#FF5AA8', width: 5, opacity: 1 }],
      shapes: [],
      stickers: [],
    },
  };
  const diarySketch = sanitizeDiarySketchList([
    {
      id: 'dsk-2',
      title: 'Diary Doodle',
      createdAt: '2026-12-25T10:00:00Z',
      updatedAt: '2026-12-25T10:05:00Z',
      data: normalizePaintDocument({ strokes: [{ id: 's1', kind: 'stroke', style: 'ink', d: 'M 5 5 L 20 20', color: '#FFF', width: 4, opacity: 1 }], shapes: [], stickers: [] }),
    },
  ]);

  const merged = mergeDiaryAndLegacySketches(diarySketch, [legacyDrawing]);
  assert.equal(merged.length, 2);
  const migrated = merged.find((d) => d.id === 'gdraw-legacy-1');
  assert.ok(migrated);
  assert.equal(migrated.migratedFromGallery, true);
  assert.equal(migrated.data.canvasWidth, 900);
  assert.equal(migrated.data.canvasHeight, 1120);

  // Fresh blank canvas defaults to wide landscape 1280x720
  const freshLandscape = normalizePaintDocument(null);
  assert.equal(freshLandscape.canvasWidth, 1280);
  assert.equal(freshLandscape.canvasHeight, 720);
});

test('Paint Studio entry point is removed from Gallery and lives inside Diary with landscape orientation', () => {
  const gallerySrc = fs.readFileSync(path.join(mobileRoot, 'components/GalleryExperience.tsx'), 'utf8');
  assert.equal(gallerySrc.includes('RealPaintStudioModal'), false);
  assert.equal(gallerySrc.includes('Canvas &amp; Sketches'), false);
  assert.equal(gallerySrc.includes('Open Gallery Paint Studio'), false);

  const diarySrc = fs.readFileSync(path.join(mobileRoot, 'app/(tabs)/diary.tsx'), 'utf8');
  assert.ok(diarySrc.includes('Diary Paint Studio'));
  assert.ok(diarySrc.includes('DiaryCalendarPanel'));
  assert.ok(diarySrc.includes('DiaryHabitsPanel'));
  assert.ok(diarySrc.includes("diaryViewMode === 'entries' ? filteredEntries : []"));

  const studioSrc = fs.readFileSync(path.join(mobileRoot, 'components/common/RealPaintStudio.tsx'), 'utf8');
  assert.ok(studioSrc.includes("setScreenOrientation('landscape')"));
  assert.ok(studioSrc.includes("setScreenOrientation('portrait')"));
});
