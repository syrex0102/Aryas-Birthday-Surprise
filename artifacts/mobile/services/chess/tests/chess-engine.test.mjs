import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createInitialChessState,
  getLegalMovesForSquare,
  makeChessMove,
  offerChessDraw,
  resignChessGame,
  respondChessDraw,
} from '../chessEngine.ts';

test('Scholar mate ends in checkmate with White winning', () => {
  let s = createInitialChessState('rapid10');
  const seq = [
    [{ r: 6, c: 4 }, { r: 4, c: 4 }], // e4
    [{ r: 1, c: 4 }, { r: 3, c: 4 }], // e5
    [{ r: 7, c: 5 }, { r: 4, c: 2 }], // Bc4
    [{ r: 0, c: 1 }, { r: 2, c: 2 }], // Nc6
    [{ r: 7, c: 3 }, { r: 3, c: 7 }], // Qh5
    [{ r: 0, c: 6 }, { r: 2, c: 5 }], // Nf6??
    [{ r: 3, c: 7 }, { r: 1, c: 5 }], // Qxf7#
  ];
  for (const [from, to] of seq) {
    const res = makeChessMove(s, from, to);
    assert.equal(res.ok, true);
    s = res.state;
  }
  assert.equal(s.phase, 'checkmate');
  assert.equal(s.winner, 'w');
});

test('illegal moves and out-of-turn moves are strictly rejected', () => {
  const s = createInitialChessState('blitz5');
  // Black cannot move first
  const wrongTurn = makeChessMove(s, { r: 1, c: 4 }, { r: 3, c: 4 });
  assert.equal(wrongTurn.ok, false);
  // Pawn cannot move 3 squares
  const badPawn = makeChessMove(s, { r: 6, c: 0 }, { r: 3, c: 0 });
  assert.equal(badPawn.ok, false);
});

test('castling kingside and en passant work according to official rules', () => {
  // Set up kingside castling for White
  let s = createInitialChessState('unlimited');
  s.board[7][5] = null;
  s.board[7][6] = null;
  const kingMoves = getLegalMovesForSquare(s, { r: 7, c: 4 });
  assert.ok(kingMoves.some((m) => m.isCastle === 'k' && m.to.r === 7 && m.to.c === 6));
  const castled = makeChessMove(s, { r: 7, c: 4 }, { r: 7, c: 6 });
  assert.equal(castled.ok, true);
  assert.equal(castled.state.board[7][6]?.type, 'k');
  assert.equal(castled.state.board[7][5]?.type, 'r');

  // En passant capture
  let ep = createInitialChessState('unlimited');
  ep = makeChessMove(ep, { r: 6, c: 4 }, { r: 4, c: 4 }).state; // e4
  ep = makeChessMove(ep, { r: 1, c: 0 }, { r: 2, c: 0 }).state; // a6
  ep = makeChessMove(ep, { r: 4, c: 4 }, { r: 3, c: 4 }).state; // e5
  ep = makeChessMove(ep, { r: 1, c: 3 }, { r: 3, c: 3 }).state; // d5
  const epRes = makeChessMove(ep, { r: 3, c: 4 }, { r: 2, c: 3 }); // exd6 e.p.
  assert.equal(epRes.ok, true);
  assert.equal(epRes.state.board[3][3], null);
});

test('pawn promotion and draw/resign flows work cleanly', () => {
  let s = createInitialChessState('unlimited');
  s.board[1][0] = { type: 'p', color: 'w' };
  s.board[0][0] = null;
  const promo = makeChessMove(s, { r: 1, c: 0 }, { r: 0, c: 0 }, 'q');
  assert.equal(promo.ok, true);
  assert.equal(promo.state.board[0][0]?.type, 'q');

  const offered = offerChessDraw(promo.state, 'b');
  const drawn = respondChessDraw(offered, true);
  assert.equal(drawn.phase, 'draw');
  assert.equal(drawn.winner, 'draw');

  const resigned = resignChessGame(createInitialChessState('blitz3'), 'w');
  assert.equal(resigned.phase, 'resigned');
  assert.equal(resigned.winner, 'b');
});
