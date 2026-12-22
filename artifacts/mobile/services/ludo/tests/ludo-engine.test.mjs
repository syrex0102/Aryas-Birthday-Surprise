import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_LUDO_RULES,
  LUDO_HOME_STEP,
  LUDO_MAIN_PATH,
  applyLudoMove,
  applyLudoMoveWithEvents,
  applyLudoRoll,
  buildSeatsForPreset,
  chooseBestLudoMove,
  createInitialLudoState,
  getControllableColor,
  getLegalMoves,
  getRingIndex,
  getTokenMoveProgressSteps,
} from '../ludoEngine.ts';

test('main path has 52 unique outer coordinates and valid presets', () => {
  assert.equal(LUDO_MAIN_PATH.length, 52);
  const uniq = new Set(LUDO_MAIN_PATH.map(([r, c]) => `${r},${c}`));
  assert.equal(uniq.size, 52);

  assert.equal(buildSeatsForPreset('duel').filter((s) => s.controller !== 'off').length, 2);
  assert.equal(buildSeatsForPreset('ffa4').filter((s) => s.controller !== 'off').length, 4);
  const couples = buildSeatsForPreset('team_couples');
  assert.equal(couples.find((s) => s.name === 'Anup')?.team, 'A');
  assert.equal(couples.find((s) => s.name === 'Arya')?.team, 'A');
  const mixed = buildSeatsForPreset('team_mixed');
  assert.equal(mixed.find((s) => s.name === 'Anup')?.team, 'A');
  assert.equal(mixed.find((s) => s.name === 'Arya')?.team, 'B');
});

test('rolling 6 opens a token and grants extra turn; three 6s forfeits turn', () => {
  let state = createInitialLudoState(buildSeatsForPreset('duel'), DEFAULT_LUDO_RULES, 'duel');
  assert.equal(getLegalMoves(state, 3).length, 0);

  state = applyLudoRoll(state, 6);
  assert.equal(state.phase, 'move');
  const legal = getLegalMoves(state, 6);
  assert.equal(legal.length, 4);

  state = applyLudoMove(state, legal[0].id);
  assert.equal(state.turnColor, 'red'); // extra turn on 6!
  assert.equal(state.tokens[0].progress, 1);

  // Simulate 2nd & 3rd consecutive 6
  state = applyLudoRoll(state, 6);
  state = applyLudoMove(state, 'red-1');
  state = applyLudoRoll(state, 6);
  assert.equal(state.phase, 'roll');
  assert.equal(state.turnColor, 'yellow'); // forfeited after 3rd six!
});

test('capture sends enemy home, never captures teammates in Team Up', () => {
  // Team Up: Red (Anup, A) + Yellow (Arya, A) vs Green (Bot 1, B) + Blue (Bot 2, B)
  let state = createInitialLudoState(buildSeatsForPreset('team_couples'), DEFAULT_LUDO_RULES, 'team_couples');
  // Put Red token at progress 2 (ring index 1, unsafe), Green at same ring index 1 (progress 40)
  const red = state.tokens.find((t) => t.id === 'red-0');
  const green = state.tokens.find((t) => t.id === 'green-0');
  const yellow = state.tokens.find((t) => t.id === 'yellow-0');
  assert.ok(red && green && yellow);

  red.progress = 1; // ring 0 (safe)
  green.progress = 41; // ring 1 (unsafe) -> (13 + 40) % 52 = 1
  assert.equal(getRingIndex('green', green.progress), 1);

  state = applyLudoRoll(state, 1);
  state = applyLudoMove(state, 'red-0');
  assert.equal(green.progress === 0 || state.tokens.find((t) => t.id === 'green-0')?.progress === 0, true);
  assert.equal(state.turnColor, 'red'); // capture grants extra turn!

  // Now put teammate Yellow on ring index 2 and land Red on ring index 2 -> NO capture!
  const y2 = state.tokens.find((t) => t.id === 'yellow-0');
  const r2 = state.tokens.find((t) => t.id === 'red-0');
  y2.progress = 29; // (26 + 28) % 52 = 2
  r2.progress = 2; // ring 1
  state.diceValue = null;
  state.phase = 'roll';
  state = applyLudoRoll(state, 1);
  state = applyLudoMove(state, 'red-0');
  assert.equal(state.tokens.find((t) => t.id === 'yellow-0')?.progress, 29);
});

test('Team Up allows finished player to control partner tokens and wins together', () => {
  let state = createInitialLudoState(buildSeatsForPreset('team_couples'), DEFAULT_LUDO_RULES, 'team_couples');
  // Finish all Red tokens
  state.tokens.filter((t) => t.color === 'red').forEach((t) => { t.progress = LUDO_HOME_STEP; });
  assert.equal(getControllableColor(state, 'red'), 'yellow');

  // Put all Yellow tokens home except yellow-0 at 56
  state.tokens.filter((t) => t.color === 'yellow').forEach((t, idx) => { t.progress = idx === 0 ? 56 : LUDO_HOME_STEP; });
  state = applyLudoRoll(state, 1);
  const best = chooseBestLudoMove(state);
  assert.equal(best, 'yellow-0');
  state = applyLudoMove(state, best);
  assert.equal(state.phase, 'gameover');
  assert.equal(state.winningTeam, 'A');
});

test('step-by-step path, move events, and difficulty AI stay strictly legal', () => {
  let state = createInitialLudoState(buildSeatsForPreset('duel'), DEFAULT_LUDO_RULES, 'duel');
  // Token in yard needs a 6 to open -> 1 step [1]
  assert.deepEqual(getTokenMoveProgressSteps(state.tokens[0], 4), []);
  assert.deepEqual(getTokenMoveProgressSteps(state.tokens[0], 6), [1]);

  state = applyLudoRoll(state, 6);
  const openEvents = applyLudoMoveWithEvents(state, 'red-0');
  assert.ok(openEvents);
  assert.deepEqual(openEvents.progressSteps, [1]);
  assert.equal(openEvents.enteredSafeZone, true);
  assert.equal(openEvents.extraTurn, true);

  // Move forward 4 cells -> [2, 3, 4, 5]
  const s2 = applyLudoRoll(openEvents.nextState, 4);
  const moveEvents = applyLudoMoveWithEvents(s2, 'red-0');
  assert.ok(moveEvents);
  assert.deepEqual(moveEvents.progressSteps, [2, 3, 4, 5]);
  assert.equal(moveEvents.nextState.tokens.find((t) => t.id === 'red-0')?.progress, 5);

  // Easy/medium/hard AI all return strictly legal tokens
  const s3 = applyLudoRoll(moveEvents.nextState, 6);
  for (const diff of ['easy', 'medium', 'hard']) {
    const pick = chooseBestLudoMove(s3, diff);
    assert.ok(pick && getLegalMoves(s3, 6).some((t) => t.id === pick));
  }
});
