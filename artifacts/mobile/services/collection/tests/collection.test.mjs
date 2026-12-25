import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIR_HOCKEY_THEMES,
  CHESS_THEMES,
  PROFILE_FRAMES,
  computePlayerProgress,
  isAirHockeyThemeUnlocked,
  isFrameUnlocked,
  resolveFrame,
  sanitizeCollectionState,
} from '../collectionCatalog.ts';
import { applyMatchResult, createEmptyArcadeStats } from '../../games/gameStatsStore.ts';
import { createTournament, recordTournamentMatch } from '../../tournaments/tournamentEngine.ts';

test('Unknown equipped IDs safely fall back without corrupting collection state', () => {
  const sanitized = sanitizeCollectionState({
    equippedAirHockeyThemeId: 'deleted_skin',
    equippedChessThemeId: 'amethyst_marble',
    equippedFrameId: 'invalid_frame',
  });
  assert.equal(sanitized.equippedAirHockeyThemeId, AIR_HOCKEY_THEMES[0].id);
  assert.equal(sanitized.equippedChessThemeId, 'amethyst_marble');
  assert.equal(sanitized.equippedFrameId, PROFILE_FRAMES[0].id);
  assert.equal(resolveFrame('missing').id, PROFILE_FRAMES[0].id);
});

test('Milestones and XP unlock fairly from real matches and tournament wins', () => {
  let stats = createEmptyArcadeStats();
  assert.equal(isAirHockeyThemeUnlocked(AIR_HOCKEY_THEMES[1], 0), false);
  assert.equal(isFrameUnlocked(PROFILE_FRAMES[2], stats, []), false);

  stats = applyMatchResult(stats, 'carrom', 'anup');
  stats = applyMatchResult(stats, 'airhockey', 'anup');
  stats = applyMatchResult(stats, 'chess', 'anup');
  assert.equal(isAirHockeyThemeUnlocked(AIR_HOCKEY_THEMES[1], 3), true);
  assert.equal(isFrameUnlocked(PROFILE_FRAMES[2], stats, []), true); // 3-win streak

  let t = createTournament({ id: 'cup1', gameType: 'chess', format: 'bo3', cadence: 'daily' });
  t = recordTournamentMatch(t, { matchId: 'm1', outcome: 'anup', recordedBy: 'anup' }).tournament;
  t = recordTournamentMatch(t, { matchId: 'm2', outcome: 'anup', recordedBy: 'anup' }).tournament;

  const progress = computePlayerProgress(stats, [t]);
  assert.equal(progress.xp, 3 * 50 + 150);
  assert.equal(progress.level, 2);
  assert.equal(isFrameUnlocked(PROFILE_FRAMES[3], stats, [t]), true);
  assert.equal(CHESS_THEMES.length >= 3, true);
});
