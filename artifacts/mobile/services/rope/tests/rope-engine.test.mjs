import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ROPE_DIFFICULTIES,
  ROPE_WINS_TO_MATCH,
  ROPE_WIN_THRESHOLD,
  applyRopeTap,
  createInitialRopeState,
  startNextRopeRound,
} from '../ropeEngine.ts';

test('starting points are strictly 0-0 and Hacker bot is dramatically stronger than others', () => {
  const state = createInitialRopeState('bot', 'hacker', ROPE_WINS_TO_MATCH);
  assert.equal(state.players[0].roundsWon, 0);
  assert.equal(state.players[1].roundsWon, 0);
  assert.equal(state.ropePos, 0);
  assert.equal(state.players[1].name, 'HACKER BOT');

  const hard = ROPE_DIFFICULTIES.find((d) => d.id === 'hard');
  const hacker = ROPE_DIFFICULTIES.find((d) => d.id === 'hacker');
  assert.ok(hard && hacker);
  assert.ok(hacker.tapMs < hard.tapMs);
  assert.ok(hacker.tapPower > hard.tapPower);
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
