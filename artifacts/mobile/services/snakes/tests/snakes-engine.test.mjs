import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SNAKES_LADDERS,
  SNAKES_SLIDES,
  applySnakesRoll,
  createInitialSnakesState,
  getSnakesStepPath,
  squareToGridCoords,
} from '../snakesEngine.ts';

test('serpentine 1-100 coordinates zig-zag correctly', () => {
  assert.deepEqual(squareToGridCoords(1), { row: 9, col: 0 });
  assert.deepEqual(squareToGridCoords(10), { row: 9, col: 9 });
  assert.deepEqual(squareToGridCoords(11), { row: 8, col: 9 });
  assert.deepEqual(squareToGridCoords(20), { row: 8, col: 0 });
  assert.deepEqual(squareToGridCoords(100), { row: 0, col: 0 });
});

test('ladders go strictly up and snakes go strictly down without overlapping starts', () => {
  const ladderStarts = new Set(SNAKES_LADDERS.map((l) => l.from));
  const snakeStarts = new Set(SNAKES_SLIDES.map((s) => s.from));
  for (const l of SNAKES_LADDERS) {
    assert.ok(l.to > l.from, `Ladder ${l.from}->${l.to} must ascend`);
    assert.equal(snakeStarts.has(l.from), false);
  }
  for (const s of SNAKES_SLIDES) {
    assert.ok(s.to < s.from, `Snake ${s.from}->${s.to} must descend`);
    assert.equal(ladderStarts.has(s.from), false);
  }
});

test('rolling onto ladder climbs, snake slides, 6 grants extra roll, exact 100 wins', () => {
  let state = createInitialSnakesState('duel', true);
  // 1 + 3 = 4 -> ladder to 14
  state = applySnakesRoll(state, 3);
  assert.equal(state.players[0].position, 14);
  assert.equal(state.lastMove?.kind, 'ladder');
  assert.equal(state.turnIndex, 1);

  // Player 2 rolls 6 -> 1 + 6 = 7, keeps turn!
  state = applySnakesRoll(state, 6);
  assert.equal(state.players[1].position, 7);
  assert.equal(state.turnIndex, 1);

  // Force snake hit: put p1 at 14, roll 2 -> 16 -> snake to 6
  state.players[1].position = 14;
  state = applySnakesRoll(state, 2);
  assert.equal(state.players[1].position, 6);
  assert.equal(state.lastMove?.kind, 'snake');

  // Exact finish blocked when overshooting 100
  state.players[0].position = 98;
  state.turnIndex = 0;
  state = applySnakesRoll(state, 5);
  assert.equal(state.players[0].position, 98);
  assert.equal(state.lastMove?.kind, 'blocked');

  // Exact roll reaches 100 -> win!
  state.turnIndex = 0;
  state = applySnakesRoll(state, 2);
  assert.equal(state.phase, 'gameover');
  assert.equal(state.winner?.id, 'p0');
});

test('six-to-start rule and step-by-step cell path work accurately', () => {
  let state = createInitialSnakesState('duel', true, true);
  assert.equal(state.players[0].position, 0);
  state = applySnakesRoll(state, 4);
  assert.equal(state.players[0].position, 0);
  assert.equal(state.lastMove?.kind, 'need_six');
  assert.equal(state.turnIndex, 1);

  state = applySnakesRoll(state, 6);
  assert.equal(state.players[1].position, 1);
  assert.equal(state.lastMove?.kind, 'enter');
  assert.equal(state.turnIndex, 1); // bonus roll on 6!

  assert.deepEqual(getSnakesStepPath(0, 1), [1]);
  assert.deepEqual(getSnakesStepPath(4, 8), [5, 6, 7, 8]);
});
