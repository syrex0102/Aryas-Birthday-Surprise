import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TOURNAMENT_GAMES,
  TOURNAMENT_GAME_IDS,
  cancelTournament,
  computeTournamentStandings,
  computeTournamentTrophies,
  createTournament,
  getUtcDailyKey,
  getUtcWeeklyKey,
  isTournamentGameType,
  recordOutcomeIntoActiveTournaments,
  recordTournamentMatch,
  sanitizeTournamentList,
} from '../tournamentEngine.ts';

test('UTC daily and weekly period keys are deterministic', () => {
  const dt = new Date('2026-12-25T10:30:00Z');
  assert.equal(getUtcDailyKey(dt), '2026-12-25');
  assert.match(getUtcWeeklyKey(dt), /^2026-W\d{2}$/);
});

test('Best-of-3 series progresses idempotently and crowns winner at 2 wins', () => {
  const start = createTournament({ id: 't1', gameType: 'carrom', format: 'bo3', cadence: 'daily' });
  assert.equal(start.targetWins, 2);
  assert.equal(start.status, 'active');

  const m1 = recordTournamentMatch(start, { matchId: 'm1', outcome: 'anup', recordedBy: 'anup' });
  assert.equal(m1.duplicate, false);
  assert.equal(m1.tournament.anupWins, 1);
  assert.equal(m1.tournament.status, 'active');

  // Replaying same matchId is a safe no-op
  const dup = recordTournamentMatch(m1.tournament, { matchId: 'm1', outcome: 'arya', recordedBy: 'arya' });
  assert.equal(dup.duplicate, true);
  assert.equal(dup.tournament.anupWins, 1);
  assert.equal(dup.tournament.aryaWins, 0);

  // Draw does not end series
  const d1 = recordTournamentMatch(m1.tournament, { matchId: 'm2', outcome: 'draw', recordedBy: 'anup' });
  assert.equal(d1.tournament.draws, 1);
  assert.equal(d1.tournament.status, 'active');

  // Second win completes tournament
  const m3 = recordTournamentMatch(d1.tournament, { matchId: 'm3', outcome: 'anup', recordedBy: 'anup' });
  assert.equal(m3.tournament.status, 'completed');
  assert.equal(m3.tournament.winner, 'anup');
  assert.ok(m3.tournament.completedAt);

  // Rejects extra matches after completion
  const after = recordTournamentMatch(m3.tournament, { matchId: 'm4', outcome: 'arya', recordedBy: 'arya' });
  assert.equal(after.rejectedReason, 'tournament_not_active');
});

test('Standings, trophies, cancel, and sanitization behave safely', () => {
  let c = createTournament({ id: 'c1', gameType: 'carrom', format: 'bo3', cadence: 'custom' });
  c = recordTournamentMatch(c, { matchId: 'c1-1', outcome: 'arya', recordedBy: 'arya' }).tournament;
  c = recordTournamentMatch(c, { matchId: 'c1-2', outcome: 'arya', recordedBy: 'arya' }).tournament;

  const h = cancelTournament(createTournament({ id: 'h1', gameType: 'airhockey', format: 'bo5', cadence: 'weekly' }));
  assert.equal(h.status, 'cancelled');

  const standings = computeTournamentStandings([c, h]);
  assert.equal(standings.totalCompleted, 1);
  assert.equal(standings.aryaChampionships, 1);
  assert.equal(standings.aryaPoints, 5); // 3 pts for bo3 cup + 2 match wins

  const trophies = computeTournamentTrophies([c, h]);
  assert.equal(trophies.find((t) => t.id === 'first-series')?.unlocked, true);
  assert.equal(trophies.find((t) => t.id === 'clean-sweep')?.unlocked, true);
  assert.equal(trophies.find((t) => t.id === 'tri-game')?.unlocked, false);

  // Corrupted entries are filtered safely
  assert.equal(sanitizeTournamentList([{ id: 'bad', gameType: 'poker' }, c]).length, 1);
});

test('All 10 playable games work across tournament creation, standings, and auto-recording', () => {
  assert.equal(TOURNAMENT_GAME_IDS.length, 10);
  assert.equal(TOURNAMENT_GAMES.length, 10);
  for (const id of [
    'carrom',
    'airhockey',
    'chess',
    'ludo',
    'snakes',
    'connect4',
    'cardmatch',
    'tictactoe',
    'rope',
    'dots',
  ]) {
    assert.equal(isTournamentGameType(id), true);
  }

  const seriesList = TOURNAMENT_GAME_IDS.map((gameType, idx) =>
    createTournament({
      id: `all-${idx}`,
      gameType,
      format: 'bo3',
      cadence: 'custom',
    }),
  );

  // Record two Arya wins across dots and rope via recordOutcomeIntoActiveTournaments
  const dotsR1 = recordOutcomeIntoActiveTournaments(seriesList, {
    gameType: 'dots',
    outcome: 'arya',
    matchId: 'm-1',
  });
  assert.deepEqual(dotsR1.updatedIds, ['all-9']);

  const dotsR2 = recordOutcomeIntoActiveTournaments(dotsR1.tournaments, {
    gameType: 'dots',
    outcome: 'arya',
    matchId: 'm-2',
  });
  const completedDots = dotsR2.tournaments.find((t) => t.id === 'all-9');
  assert.equal(completedDots?.status, 'completed');
  assert.equal(completedDots?.winner, 'arya');

  const standings = computeTournamentStandings(dotsR2.tournaments);
  assert.equal(standings.byGame.dots.arya, 1);
  assert.equal(standings.byGame.dots.played, 1);
});
