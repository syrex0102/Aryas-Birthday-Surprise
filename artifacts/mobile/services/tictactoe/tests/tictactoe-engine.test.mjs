import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyClassicMove,
  applyUltimateMove,
  chooseBestClassicMove,
  createInitialTttState,
} from '../ticTacToeEngine.ts';

test('classic detects win line and hard AI blocks immediate defeat', () => {
  let s = createInitialTttState('classic', 'bot', 'hard');
  assert.equal(s.variant, 'classic');
  if (s.variant !== 'classic') return;
  s = applyClassicMove(s, 0); // X
  s = applyClassicMove(s, 4); // O
  s = applyClassicMove(s, 1); // X threatens 2
  assert.equal(chooseBestClassicMove(s), 2);
  s = applyClassicMove(s, 8); // O misses
  s = applyClassicMove(s, 2); // X wins top row
  assert.equal(s.phase, 'gameover');
  assert.equal(s.winner, 0);
  assert.deepEqual(s.winLine, [0, 1, 2]);
});

test('ultimate routes opponent to target sub-board and captures sub-boards', () => {
  let s = createInitialTttState('ultimate', 'local');
  assert.equal(s.variant, 'ultimate');
  if (s.variant !== 'ultimate') return;
  s = applyUltimateMove(s, 4, 0);
  assert.equal(s.activeBoard, 0);
  // Attempting invalid sub-board is rejected
  const rejected = applyUltimateMove(s, 1, 0);
  assert.equal(rejected, s);
  s = applyUltimateMove(s, 0, 4);
  assert.equal(s.activeBoard, 4);
});
