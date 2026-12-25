import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ROPE_BASE_TAP,
  ROPE_DIFFICULTIES,
  ROPE_WINS_TO_MATCH,
  ROPE_WIN_THRESHOLD,
  applyRopeTap,
  createInitialRopeState,
  startNextRopeRound,
} from '../ropeEngine.ts';

test('starting points are strictly 0-0 and only fair NOOB/PRO/HARD bots exist (no HACKER)', () => {
  const ids = ROPE_DIFFICULTIES.map((d) => d.id);
  assert.deepEqual(ids, ['noob', 'pro', 'hard']);

  const noob = ROPE_DIFFICULTIES.find((d) => d.id === 'noob');
  const pro = ROPE_DIFFICULTIES.find((d) => d.id === 'pro');
  const hard = ROPE_DIFFICULTIES.find((d) => d.id === 'hard');
  assert.ok(noob && pro && hard);
  assert.ok(hard.tapMs < pro.tapMs && pro.tapMs < noob.tapMs);

  // Every bot must use the exact same pull strength rules as a human player
  assert.equal(noob.tapPower, ROPE_BASE_TAP);
  assert.equal(pro.tapPower, ROPE_BASE_TAP);
  assert.equal(hard.tapPower, ROPE_BASE_TAP);

  const state = createInitialRopeState('bot', 'hard', ROPE_WINS_TO_MATCH);
  assert.equal(state.players[0].roundsWon, 0);
  assert.equal(state.players[1].roundsWon, 0);
  assert.equal(state.ropePos, 0);
  assert.equal(state.players[1].name, 'HARD BOT');
});

test('first player to win 3 rounds wins the match', () => {
  let state = createInitialRopeState('local', 'pro', 3);

  // Round 1
  state = applyRopeTap(state, 0, ROPE_WIN_THRESHOLD);
  assert.equal(state.phase, 'round_over');
  assert.equal(state.players[0].roundsWon, 1);

  // Round 2
  state = startNextRopeRound(state);
  assert.equal(state.ropePos, 0);
  state = applyRopeTap(state, 0, ROPE_WIN_THRESHOLD);
  assert.equal(state.phase, 'round_over');
  assert.equal(state.players[0].roundsWon, 2);

  // Round 3 -> Match Winner!
  state = startNextRopeRound(state);
  state = applyRopeTap(state, 0, ROPE_WIN_THRESHOLD);
  assert.equal(state.phase, 'gameover');
  assert.equal(state.players[0].roundsWon, 3);
  assert.equal(state.matchWinner, 0);
});
