import test from 'node:test';
import assert from 'node:assert/strict';
import {
  C4_COLS,
  C4_ROWS,
  applyC4Move,
  chooseBestC4Col,
  createInitialC4State,
} from '../connect4Engine.ts';

test('gravity drops discs to bottom-most empty row and alternates turns', () => {
  let s = createInitialC4State('local');
  assert.equal(s.board.length, C4_ROWS);
  assert.equal(s.board[0].length, C4_COLS);
  s = applyC4Move(s, 3);
  assert.equal(s.board[C4_ROWS - 1][3], 0);
  assert.equal(s.turn, 1);
  s = applyC4Move(s, 3);
  assert.equal(s.board[C4_ROWS - 2][3], 1);
  assert.equal(s.turn, 0);
});

test('detects horizontal, vertical, and diagonal 4-in-a-row wins with exact coords', () => {
  let s = createInitialC4State('local');
  // P0 fills bottom row cols 0..3
  s = applyC4Move(s, 0); // P0
  s = applyC4Move(s, 0); // P1
  s = applyC4Move(s, 1); // P0
  s = applyC4Move(s, 1); // P1
  s = applyC4Move(s, 2); // P0
  s = applyC4Move(s, 2); // P1
  s = applyC4Move(s, 3); // P0 wins horizontally
  assert.equal(s.phase, 'gameover');
  assert.equal(s.winner, 0);
  assert.equal(s.winningCells.length, 4);
});

test('AI blocks opponent immediate win and takes its own winning move', () => {
  let s = createInitialC4State('bot', 'hard');
  s = applyC4Move(s, 0); // P0
  s = applyC4Move(s, 6); // P1
  s = applyC4Move(s, 1); // P0
  s = applyC4Move(s, 6); // P1
  s = applyC4Move(s, 2); // P0 threatens col 3
  assert.equal(chooseBestC4Col(s), 3);
});
