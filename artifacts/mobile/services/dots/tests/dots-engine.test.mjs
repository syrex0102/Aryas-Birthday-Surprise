import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyDotsMove,
  chooseBestDotsMove,
  createInitialDotsState,
} from '../dotsEngine.ts';

test('completing a box awards score and grants extra turn', () => {
  let state = createInitialDotsState(4, 'local', 'medium');
  // Draw 3 edges of top-left box (0,0)
  state = applyDotsMove(state, { kind: 'h', row: 0, col: 0 }); // p0 -> p1
  assert.equal(state.turn, 1);
  state = applyDotsMove(state, { kind: 'h', row: 1, col: 0 }); // p1 -> p0
  assert.equal(state.turn, 0);
  state = applyDotsMove(state, { kind: 'v', row: 0, col: 0 }); // p0 -> p1
  assert.equal(state.turn, 1);

  // Bot helper should spot the completing edge v(0,1)
  const best = chooseBestDotsMove(state);
  assert.deepEqual(best, { kind: 'v', row: 0, col: 1 });

  state = applyDotsMove(state, best);
  assert.equal(state.scores[1], 1);
  assert.equal(state.boxes[0][0], 1);
  assert.equal(state.turn, 1, 'Completing a box must grant an extra turn');
});

test('when all boxes are filled, higher total score wins', () => {
  let state = createInitialDotsState(4, 'local', 'pro');
  let guard = 0;
  while (state.phase === 'playing' && guard < 100) {
    const move = chooseBestDotsMove(state);
    assert.ok(move, 'Expected an available move while playing');
    state = applyDotsMove(state, move);
    guard += 1;
  }
  assert.equal(state.phase, 'gameover');
  assert.equal(state.scores[0] + state.scores[1], 9);
  const expectedWinner =
    state.scores[0] > state.scores[1]
      ? 0
      : state.scores[1] > state.scores[0]
        ? 1
        : 'draw';
  assert.equal(state.winner, expectedWinner);
});
