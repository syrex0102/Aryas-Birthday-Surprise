import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_TARGET_GOALS,
  PUCK_R,
  TABLE_H,
  TABLE_W,
  applyMalletTarget,
  clampMalletPosition,
  computeAirHockeyBotTarget,
  createInitialAirHockeyState,
  resetAfterGoal,
  stepAirHockey,
} from '../airHockeyEngine.ts';

test('mallet clamping strictly keeps each player on their own half-court', () => {
  const bottom = clampMalletPosition(0, -100, 100);
  assert.ok(bottom.x > 0 && bottom.x < TABLE_W);
  assert.ok(bottom.y > TABLE_H / 2);

  const top = clampMalletPosition(1, TABLE_W + 200, TABLE_H - 10);
  assert.ok(top.x > 0 && top.x < TABLE_W);
  assert.ok(top.y < TABLE_H / 2);
});

test('puck bounces cleanly off side walls and detects goals inside the goal mouth', () => {
  let state = createInitialAirHockeyState(7, 180);
  state.puck = { x: PUCK_R + 2, y: TABLE_H / 2, vx: -900, vy: 0 };
  const wallRes = stepAirHockey(state, 0.016);
  assert.equal(wallRes.events.wallHit, true);
  assert.ok(wallRes.state.puck.vx > 0);

  // Top goal scored by bottom player (seat 0)
  state = createInitialAirHockeyState(7, 180);
  state.puck = { x: TABLE_W / 2, y: PUCK_R + 1, vx: 0, vy: -900 };
  const goalRes = stepAirHockey(state, 0.016);
  assert.equal(goalRes.events.scoredBy, 0);
  assert.equal(goalRes.state.scores[0], 1);
  assert.equal(goalRes.state.phase, 'goal');

  const faceoff = resetAfterGoal(goalRes.state, 1);
  assert.equal(faceoff.phase, 'playing');
  assert.equal(faceoff.puck.vx, 0);
});

test('reaching target goals ends the match cleanly and awards victory', () => {
  let state = createInitialAirHockeyState(DEFAULT_TARGET_GOALS, 180);
  state.scores = [DEFAULT_TARGET_GOALS - 1, 2];
  state.puck = { x: TABLE_W / 2, y: PUCK_R + 1, vx: 0, vy: -900 };
  const res = stepAirHockey(state, 0.016);
  assert.equal(res.state.phase, 'gameover');
  assert.equal(res.state.winner, 0);
});

test('mallet collision transfers momentum and bot stays constrained to top half', () => {
  let state = createInitialAirHockeyState(7, 180);
  state.puck = { x: TABLE_W / 2, y: TABLE_H - 310, vx: 0, vy: 200 };
  state = applyMalletTarget(state, 0, TABLE_W / 2, TABLE_H - 250, 0.016);
  const res = stepAirHockey(state, 0.016);
  assert.equal(res.events.malletHit, true);
  assert.ok(res.state.puck.vy < 0);

  const botPos = computeAirHockeyBotTarget(state, 'hard', 0.016);
  assert.ok(botPos.y < TABLE_H / 2);
});

test('stationary mallet velocity decays smoothly and corner-goal shots score fairly', () => {
  let state = createInitialAirHockeyState(7, 180);
  state = applyMalletTarget(state, 0, TABLE_W / 2 + 120, TABLE_H - 220, 0.016);
  assert.ok(Math.abs(state.mallets[0].vx) > 0);
  for (let i = 0; i < 24; i += 1) {
    state = stepAirHockey(state, 0.016).state;
  }
  assert.ok(Math.abs(state.mallets[0].vx) < 10);

  // Near-post shot inside expanded 400px goal mouth scores cleanly
  let postState = createInitialAirHockeyState(7, 180);
  postState.puck = { x: 335, y: 18, vx: 0, vy: -900 };
  const postRes = stepAirHockey(postState, 0.016);
  assert.equal(postRes.events.scoredBy, 0);
});
