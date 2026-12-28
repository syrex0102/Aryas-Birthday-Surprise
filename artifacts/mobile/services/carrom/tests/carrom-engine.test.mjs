import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BOARD_CENTER,
  BOARD_SIZE,
  COIN_RADIUS,
  POCKETS,
  STRIKER_RADIUS,
  arePiecesSettled,
  clipSegmentToBoard,
  computeAiShot,
  computeAimPreview,
  countRemainingByKind,
  createInitialGameState,
  getSeatPieceColor,
  getSeatRemainingCoins,
  isStrikerPlacementValid,
  resolveCarromTurn,
  stepCarromPhysics,
} from '../carromEngine.ts';

test('all 3 modes spawn authentic piece counts and valid starting state', () => {
  const carrom = createInitialGameState('carrom', 0);
  assert.equal(countRemainingByKind(carrom.pieces, 'white'), 9);
  assert.equal(countRemainingByKind(carrom.pieces, 'black'), 9);
  assert.equal(countRemainingByKind(carrom.pieces, 'queen'), 1);
  assert.equal(countRemainingByKind(carrom.pieces, 'striker'), 1);

  const freestyle = createInitialGameState('freestyle', 0);
  assert.equal(countRemainingByKind(freestyle.pieces, 'white'), 9);
  assert.equal(countRemainingByKind(freestyle.pieces, 'black'), 9);
  assert.equal(countRemainingByKind(freestyle.pieces, 'queen'), 1);

  const pool = createInitialGameState('disc_pool', 0);
  assert.equal(countRemainingByKind(pool.pieces, 'white'), 9);
  assert.equal(countRemainingByKind(pool.pieces, 'black'), 9);
  assert.equal(countRemainingByKind(pool.pieces, 'queen'), 0);
});

test('physics engine resolves elastic collisions, wall bounces, and pocket capture cleanly', () => {
  const state = createInitialGameState('disc_pool', 0);
  const striker = state.pieces.find((p) => p.kind === 'striker');
  assert.ok(striker);
  striker.vx = 0;
  striker.vy = -1250;

  let hitSomething = false;
  for (let i = 0; i < 420; i += 1) {
    const ev = stepCarromPhysics(state.pieces, 1 / 60, 6);
    if (ev.coinHitStrength > 0) hitSomething = true;
    if (arePiecesSettled(state.pieces)) break;
  }

  assert.equal(hitSomething, true, 'Striker should collide with the center cluster');
  assert.equal(arePiecesSettled(state.pieces), true, 'All coins should settle cleanly');

  // Direct pocket capture check
  const coin = state.pieces.find((p) => p.kind === 'white' && !p.pocketed);
  assert.ok(coin);
  coin.x = POCKETS[0].x + 25;
  coin.y = POCKETS[0].y + 25;
  coin.vx = -220;
  coin.vy = -220;
  let captured = false;
  for (let i = 0; i < 60; i += 1) {
    const ev = stepCarromPhysics(state.pieces, 1 / 60, 6);
    if (ev.pocketedIds.includes(coin.id)) {
      captured = true;
      break;
    }
  }
  assert.equal(captured, true, 'Coin aimed at pocket should be captured cleanly');
  assert.equal(coin.pocketed, true);
});

test('classic Carrom enforces Queen cover rule and striker foul penalty', () => {
  const state = createInitialGameState('carrom', 0);
  const queen = state.pieces.find((p) => p.kind === 'queen');
  const white = state.pieces.find((p) => p.kind === 'white');
  assert.ok(queen && white);

  // Pocket Queen alone -> pending cover + extra turn
  queen.pocketed = true;
  const r1 = resolveCarromTurn(state, state.pieces, [queen.id]);
  assert.equal(r1.nextState.queenPendingCover, 0);
  assert.equal(r1.nextState.turn, 0);
  assert.equal(r1.summary.extraTurn, true);

  // Miss next shot -> Queen returns to center, turn passes
  const r2 = resolveCarromTurn(r1.nextState, r1.nextState.pieces, []);
  const queenAfterMiss = r2.nextState.pieces.find((p) => p.kind === 'queen');
  assert.ok(queenAfterMiss);
  assert.equal(queenAfterMiss.pocketed, false);
  assert.equal(r2.nextState.queenPendingCover, null);
  assert.equal(r2.nextState.turn, 1);

  // Pocket Queen AND own disc on same shot -> covered immediately!
  const s3 = createInitialGameState('carrom', 0);
  const q3 = s3.pieces.find((p) => p.kind === 'queen');
  const w3 = s3.pieces.find((p) => p.kind === 'white');
  assert.ok(q3 && w3);
  q3.pocketed = true;
  w3.pocketed = true;
  const r3 = resolveCarromTurn(s3, s3.pieces, [q3.id, w3.id]);
  assert.equal(r3.nextState.queenOwner, 0);
  assert.equal(r3.summary.queenCoveredNow, true);

  // Striker foul returns 1 of my pocketed discs to board
  const striker = r3.nextState.pieces.find((p) => p.kind === 'striker');
  assert.ok(striker);
  striker.pocketed = true;
  const r4 = resolveCarromTurn(r3.nextState, r3.nextState.pieces, ['striker']);
  assert.equal(r4.summary.strikerFoul, true);
  assert.equal(r4.summary.penaltyReturned, true);
  assert.equal(countRemainingByKind(r4.nextState.pieces, 'white'), 9);
  assert.equal(r4.nextState.turn, 1);

  // Player 2 (black) pockets a black coin, then fouls -> Player 2's OWN black coin is returned (NOT Player 1's white!)
  const b1 = r4.nextState.pieces.find((p) => p.kind === 'black');
  assert.ok(b1);
  b1.pocketed = true;
  const r5 = resolveCarromTurn(r4.nextState, r4.nextState.pieces, [b1.id]);
  assert.equal(countRemainingByKind(r5.nextState.pieces, 'black'), 8);
  assert.equal(r5.nextState.turn, 1);
  const s2 = r5.nextState.pieces.find((p) => p.kind === 'striker');
  assert.ok(s2);
  s2.pocketed = true;
  const r6 = resolveCarromTurn(r5.nextState, r5.nextState.pieces, ['striker']);
  assert.equal(r6.summary.strikerFoul, true);
  assert.equal(r6.summary.penaltyReturned, true);
  assert.equal(countRemainingByKind(r6.nextState.pieces, 'black'), 9);
  assert.equal(countRemainingByKind(r6.nextState.pieces, 'white'), 9);
  assert.equal(r6.nextState.turn, 0);
});

test('Freestyle awards White=20, Black=10, Queen=50 and triggers win at 120', () => {
  const state = createInitialGameState('freestyle', 0);
  const white = state.pieces.find((p) => p.kind === 'white');
  const black = state.pieces.find((p) => p.kind === 'black');
  const queen = state.pieces.find((p) => p.kind === 'queen');
  assert.ok(white && black && queen);

  white.pocketed = true;
  black.pocketed = true;
  queen.pocketed = true;
  const r1 = resolveCarromTurn(state, state.pieces, [white.id, black.id, queen.id]);
  assert.equal(r1.nextState.scores[0], 80); // 20 + 10 + 50
  assert.equal(r1.nextState.phase, 'aiming');

  // Pocket 2 more white discs (40 pts) -> 120 total -> instant win
  const moreWhites = r1.nextState.pieces.filter((p) => p.kind === 'white' && !p.pocketed).slice(0, 2);
  moreWhites.forEach((w) => {
    w.pocketed = true;
  });
  const r2 = resolveCarromTurn(r1.nextState, r1.nextState.pieces, moreWhites.map((w) => w.id));
  assert.equal(r2.nextState.scores[0], 120);
  assert.equal(r2.nextState.phase, 'gameover');
  assert.equal(r2.nextState.winner, 0);
});

test('Disc Pool declares winner when all 9 own discs are pocketed', () => {
  const state = createInitialGameState('disc_pool', 0);
  const whites = state.pieces.filter((p) => p.kind === 'white');
  whites.forEach((w) => {
    w.pocketed = true;
  });
  const r = resolveCarromTurn(state, state.pieces, [whites[0].id]);
  assert.equal(r.nextState.phase, 'gameover');
  assert.equal(r.nextState.winner, 0);
});

test('baseline validation, aim preview, and AI shot generator work accurately', () => {
  const state = createInitialGameState('disc_pool', 0);
  assert.equal(isStrikerPlacementValid(state.pieces, BOARD_CENTER, 0), true);

  // Place a coin on striker baseline to test overlap guard
  const coin = state.pieces.find((p) => p.kind === 'white');
  assert.ok(coin);
  coin.x = BOARD_CENTER;
  coin.y = 824;
  assert.equal(isStrikerPlacementValid(state.pieces, BOARD_CENTER, 0), false);
  assert.equal(isStrikerPlacementValid(state.pieces, BOARD_CENTER + COIN_RADIUS * 4, 0), true);

  const fresh = createInitialGameState('disc_pool', 0);
  const preview = computeAimPreview(fresh.pieces, BOARD_CENTER, 0, 0, -1, 0.8);
  assert.equal(preview.valid, true);
  assert.equal(preview.hitKind, 'piece');
  assert.ok(preview.hitPoint);

  const aiShot = computeAiShot(fresh, 1, 'pro');
  assert.ok(Number.isFinite(aiShot.strikerX));
  assert.ok(Math.hypot(aiShot.vx, aiShot.vy) > 100);
});

test('authoritative player ownership mapping never credits opponent coins', () => {
  const state = createInitialGameState('carrom', 0);
  assert.equal(getSeatPieceColor(state, 0), 'white');
  assert.equal(getSeatPieceColor(state, 1), 'black');
  assert.equal(getSeatRemainingCoins(state, 0), 9);
  assert.equal(getSeatRemainingCoins(state, 1), 9);

  // Player 0 (white) pockets a BLACK coin -> counts for seat 1 (black), turn passes!
  const blackCoin = state.pieces.find((p) => p.kind === 'black');
  assert.ok(blackCoin);
  blackCoin.pocketed = true;
  const r1 = resolveCarromTurn(state, state.pieces, [blackCoin.id]);
  assert.equal(r1.nextState.scores[0], 0, 'Seat 0 must NOT gain points for opponent black coin');
  assert.equal(r1.nextState.scores[1], 1, 'Seat 1 (black owner) owns the pocketed black coin');
  assert.equal(r1.summary.extraTurn, false, 'Pocketing opponent coin must NOT grant extra turn');
  assert.equal(r1.nextState.turn, 1);

  // Player 1 (black) pockets a WHITE coin -> counts for seat 0 (white), turn passes back!
  const whiteCoin = r1.nextState.pieces.find((p) => p.kind === 'white');
  assert.ok(whiteCoin);
  whiteCoin.pocketed = true;
  const r2 = resolveCarromTurn(r1.nextState, r1.nextState.pieces, [whiteCoin.id]);
  assert.equal(r2.nextState.scores[0], 1, 'Seat 0 (white owner) owns the pocketed white coin');
  assert.equal(r2.nextState.scores[1], 1, 'Seat 1 must NOT gain points for opponent white coin');
  assert.equal(r2.summary.extraTurn, false);
  assert.equal(r2.nextState.turn, 0);
});

test('fast Miniclip Carrom physics breaks powerfully and settles promptly without slow-motion', () => {
  const state = createInitialGameState('carrom', 0);
  const striker = state.pieces.find((p) => p.kind === 'striker');
  assert.ok(striker);
  striker.vx = 0;
  striker.vy = -2400;

  let hitTick = -1;
  let settleTick = -1;
  for (let tick = 1; tick <= 240; tick += 1) {
    const ev = stepCarromPhysics(state.pieces, 1 / 60, 6);
    if (hitTick === -1 && ev.coinHitStrength > 0.2) hitTick = tick;
    if (hitTick !== -1 && arePiecesSettled(state.pieces)) {
      settleTick = tick;
      break;
    }
  }
  assert.ok(hitTick > 0 && hitTick <= 16, `Break should hit cluster fast (got tick ${hitTick})`);
  assert.ok(settleTick > hitTick && settleTick <= 240, `Pieces should settle crisply within 4s (got tick ${settleTick})`);
});

test('clipSegmentToBoard and computeAimPreview stay strictly inside board boundaries', () => {
  const clipped = clipSegmentToBoard(BOARD_SIZE - 40, 120, 1, -1, 300, STRIKER_RADIUS);
  assert.ok(clipped.x >= STRIKER_RADIUS && clipped.x <= BOARD_SIZE - STRIKER_RADIUS);
  assert.ok(clipped.y >= STRIKER_RADIUS && clipped.y <= BOARD_SIZE - STRIKER_RADIUS);

  const state = createInitialGameState('carrom', 0);
  const preview = computeAimPreview(state.pieces, 500, 0, 0.9, -0.45, 0.8);
  assert.ok(preview.hitPoint);
  assert.ok(preview.hitPoint.x >= STRIKER_RADIUS && preview.hitPoint.x <= BOARD_SIZE - STRIKER_RADIUS);
  assert.ok(preview.hitPoint.y >= STRIKER_RADIUS && preview.hitPoint.y <= BOARD_SIZE - STRIKER_RADIUS);
});
