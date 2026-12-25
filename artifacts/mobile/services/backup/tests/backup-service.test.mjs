import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupPayload,
  mergeBackupData,
  validateBackupJson,
} from '../aryaBackupService.ts';
import { createEmptyArcadeStats, applyMatchResult } from '../../games/gameStatsStore.ts';
import { createDefaultCollectionState } from '../../collection/collectionCatalog.ts';
import { createDefaultDiaryThemePrefs } from '../../diary/diaryThemes.ts';
import { createTournament } from '../../tournaments/tournamentEngine.ts';

test('Backup checksum validation catches tampered or malformed files', () => {
  const payload = buildBackupPayload({
    arcadeStats: createEmptyArcadeStats(),
    tournaments: [],
    collection: createDefaultCollectionState(),
    diaryThemes: createDefaultDiaryThemePrefs(),
  });
  const ok = validateBackupJson(JSON.stringify(payload));
  assert.equal(ok.valid, true);

  const tampered = { ...payload, data: { ...payload.data, tournaments: [createTournament({ id: 'x', gameType: 'chess', format: 'bo3', cadence: 'daily' })] } };
  const bad = validateBackupJson(JSON.stringify(tampered));
  assert.equal(bad.valid, false);
  assert.match(bad.error ?? '', /integrity/i);

  assert.equal(validateBackupJson('{broken').valid, false);
});

test('Restore merge prevents duplicate tournaments and preserves newer local stats', () => {
  const t1 = createTournament({ id: 't1', gameType: 'carrom', format: 'bo3', cadence: 'daily' });
  const t2 = createTournament({ id: 't2', gameType: 'chess', format: 'bo5', cadence: 'weekly' });
  const localStats = applyMatchResult(applyMatchResult(createEmptyArcadeStats(), 'carrom', 'anup'), 'chess', 'arya');

  const { merged, report } = mergeBackupData(
    {
      arcadeStats: localStats,
      tournaments: [t1],
      collection: { ...createDefaultCollectionState(), updatedAt: '2026-12-25T10:00:00Z' },
      diaryThemes: createDefaultDiaryThemePrefs(),
    },
    {
      arcadeStats: createEmptyArcadeStats(),
      tournaments: [t1, t2],
      collection: { ...createDefaultCollectionState(), equippedFrameId: 'hot_streak', updatedAt: '2026-12-20T10:00:00Z' },
      diaryThemes: {
        ...createDefaultDiaryThemePrefs(),
        customThemes: [
          {
            id: 'custom-1',
            name: 'Sunset',
            category: 'custom',
            backgroundColors: ['#111', '#222'],
            cardSurface: '#333',
            textColor: '#fff',
            accentColor: '#f4c',
            paperStyle: 'dotted',
            fontScale: 'normal',
          },
        ],
      },
    },
  );

  assert.equal(report.tournamentsAdded, 1);
  assert.equal(report.tournamentsSkipped, 1);
  assert.equal(merged.tournaments.length, 2);
  assert.equal(report.arcadeStatsUpdated, false);
  assert.equal(report.collectionUpdated, false);
  assert.equal(report.customThemesAdded, 1);
  assert.equal(report.warnings.length, 1);
});
