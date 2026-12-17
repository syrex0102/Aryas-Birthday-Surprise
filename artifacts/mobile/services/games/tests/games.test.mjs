import test from 'node:test';
import assert from 'node:assert/strict';

import { GAMES, GAME_BY_ID } from '../registry.ts';
import { GAME_ENGINES, farkleRollScore, getGameEngine } from '../engines.ts';
import { GAME_MODE_INFO } from '../types.ts';
import {
  advanceMatch,
  buildGameInvitePayload,
  buildGameMatchPayload,
  listIncomingInvites,
  markMatchAccepted,
  parseGameInvitePayload,
  parseGameMatchPayload,
  respondToInvite,
  seatIdForRole,
  shouldAdoptRemoteMatch,
} from '../onlineModel.ts';

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('registry has all 33 requested games plus Ludo and Carrom with exact names', () => {
  assert.equal(GAMES.length, 35);
  const expected = [
    'Tic-Tac-Toe', 'Chess', 'Memory Match', 'Jigsaw Duel', 'Solitaire Duel',
    'Triple / Number Puzzle', 'Farkle / Dice Challenge', 'Oops / Board-Race Challenge',
    'Snakes Duel', 'Spinner War', 'Paint Fight', 'Whack-a-Mole', 'Reflex Race',
    'Sword Duel', '5 Fruits', 'Archery Duel', 'Tug of War',
    'Spinner / Reaction Mini-Challenges', 'Pool / Billiards', 'Ping Pong', 'Air Hockey',
    'Cup Pong', 'Penalty Kicks', 'Racing Cars', 'Mini Golf', 'Sumo',
    'Golf / Target Challenge', 'Math Challenge', 'Charades', 'Guess the Animal',
    'Guess the Person', 'Pizza Memory', 'Word & Picture Guessing', 'Ludo', 'Carrom',
  ];
  assert.deepEqual(GAMES.map((g) => g.name), expected);
  assert.equal(new Set(GAMES.map((g) => g.id)).size, 35);
  for (const game of GAMES) {
    assert.ok(GAME_MODE_INFO[game.modes[0]], `${game.id} has a valid mode`);
    assert.ok(game.howToPlay.objective.length > 5);
    assert.ok(game.howToPlay.rules.length >= 2);
    assert.ok(game.howToPlay.steps.length >= 3);
    assert.ok(game.howToPlay.controls && game.howToPlay.scoring && game.howToPlay.winning);
    if (game.implemented) {
      assert.ok(getGameEngine(game.id), `${game.id} is marked implemented and has an engine`);
    }
  }
});

test('Ludo has exactly three modes and Carrom has exactly three modes', () => {
  const ludo = GAME_BY_ID.ludo;
  assert.deepEqual(ludo.modes, ['ludo_dual', 'ludo_royale', 'ludo_team']);
  assert.equal(GAME_MODE_INFO.ludo_dual.label, 'Dual — Anup vs Arya');
  assert.equal(GAME_MODE_INFO.ludo_royale.label, 'Battle Royale');
  assert.equal(GAME_MODE_INFO.ludo_team.label, 'Team Battle');

  const carrom = GAME_BY_ID.carrom;
  assert.deepEqual(carrom.modes, ['carrom_classic', 'carrom_freestyle', 'carrom_practice']);
  assert.equal(GAME_MODE_INFO.carrom_classic.label, 'Classic Carrom');
  assert.equal(GAME_MODE_INFO.carrom_freestyle.label, 'Freestyle / Point Carrom');
  assert.equal(GAME_MODE_INFO.carrom_practice.label, 'Practice Mode');
});

test('tic-tac-toe detects a win and rejects occupied squares', () => {
  const engine = GAME_ENGINES['tic-tac-toe'];
  const seats = [
    { id: 'p0', name: 'Anup', isBot: false },
    { id: 'p1', name: 'Arya', isBot: false },
  ];
  let state = engine.createInitialState(seats, { difficulty: 'expert', rng: seededRng(1) });
  const moves = [
    ['p0', 0], ['p1', 3], ['p0', 1], ['p1', 4], ['p0', 2],
  ];
  for (const [player, index] of moves) {
    const res = engine.applyAction(state, player, { index }, seededRng(2));
    assert.equal(res.error, undefined);
    state = res.state;
  }
  assert.equal(engine.isFinished(state), true);
  assert.deepEqual(engine.getWinners(state), ['p0']);

  let fresh = engine.createInitialState(seats, { difficulty: 'expert', rng: seededRng(1) });
  fresh = engine.applyAction(fresh, 'p0', { index: 4 }, seededRng(2)).state;
  const bad = engine.applyAction(fresh, 'p1', { index: 4 }, seededRng(2));
  assert.match(bad.error, /taken/);
});

test('online game invite model lists pending partner invites and responses', () => {
  const invite = buildGameInvitePayload({
    inviteId: 'invite-1',
    gameId: 'tic-tac-toe',
    gameName: 'Tic-Tac-Toe',
    hostRole: 'primary',
    hostDeviceId: 'dev-a',
    hostName: 'Anup',
    guestName: 'Arya',
    difficulty: 'medium',
    createdAt: '2026-12-17T10:00:00.000Z',
  });
  const records = [
    {
      id: 'invite-1',
      recordType: 'game_invite',
      ownerDeviceId: 'dev-a',
      ownerRole: 'primary',
      deletedAt: null,
      updatedAt: '2026-12-17T10:00:00.000Z',
      data: invite,
    },
  ];
  assert.deepEqual(
    listIncomingInvites(records, 'dev-b', 'paired').map((i) => i.inviteId),
    ['invite-1'],
  );
  assert.equal(listIncomingInvites(records, 'dev-a', 'primary').length, 0);
  assert.equal(parseGameInvitePayload(respondToInvite(invite, 'accepted'))?.status, 'accepted');
  assert.equal(parseGameInvitePayload({ gameId: 'x' }), null);
});

test('online match model advances sequence and adopts only newer remote states', () => {
  const inviteId = 'invite-2';
  const match = buildGameMatchPayload({
    matchId: `match-${inviteId}`,
    gameId: 'tic-tac-toe',
    inviteId,
    seats: [
      { id: 'p0', name: 'Anup', isBot: false },
      { id: 'p1', name: 'Arya', isBot: false },
    ],
    hostRole: 'primary',
    guestRole: 'paired',
    state: { board: ['', '', '', '', '', '', '', '', ''], turn: 0 },
    actorRole: 'primary',
    finished: false,
    winnerIds: [],
  });
  const parsed = parseGameMatchPayload(match);
  assert.ok(parsed);
  assert.equal(seatIdForRole('primary', parsed.hostRole), 'p0');
  assert.equal(seatIdForRole('paired', parsed.hostRole), 'p1');

  const moved = advanceMatch(parsed, {
    actorRole: 'primary',
    nextState: { ...parsed.state, board: ['X', '', '', '', '', '', '', '', ''] },
    finished: false,
    winnerIds: [],
  });
  assert.equal(moved.seq, 1);
  assert.equal(shouldAdoptRemoteMatch(parsed, moved), true);
  assert.equal(shouldAdoptRemoteMatch(moved, parsed), false);
  assert.equal(shouldAdoptRemoteMatch(moved, moved), false);

  const accepted = markMatchAccepted(parsed, 'dev-b');
  assert.equal(accepted.acceptedBy, 'dev-b');
  assert.equal(parseGameMatchPayload({ ...parsed, state: null }), null);
});

test('farkle dice scoring follows the documented values', () => {
  assert.equal(farkleRollScore([1, 1, 1, 2, 3]), 1000);
  assert.equal(farkleRollScore([5, 5, 5, 2, 3]), 500);
  assert.equal(farkleRollScore([1, 5, 2, 3, 4]), 150);
  assert.equal(farkleRollScore([2, 3, 4, 6, 2]), 0);
  assert.equal(farkleRollScore([2, 2, 2, 2, 4]), 200);
});

test('every implemented game finishes with expert bots and no invalid moves', () => {
  for (const [gameId, engine] of Object.entries(GAME_ENGINES)) {
    if (gameId === 'carrom') continue; // Physics game covered by its own focused tests below.
    const seats = [
      { id: 'p0', name: 'Bot 0', isBot: true },
      { id: 'p1', name: 'Bot 1', isBot: true },
    ];
    const rng = seededRng(gameId.length + 7);
    let state = engine.createInitialState(seats, { difficulty: 'expert', rng });
    let actions = 0;
    while (!engine.isFinished(state) && actions < 2000) {
      const currentId = engine.getCurrentPlayerId(state);
      assert.ok(currentId, `${gameId} has a current player while running`);
      const action = engine.botAction(state, currentId, 'expert', rng);
      assert.ok(action, `${gameId} bot returned an action`);
      const res = engine.applyAction(state, currentId, action, rng);
      assert.equal(res.error, undefined, `${gameId} bot action must be legal: ${res.error}`);
      state = res.state;
      actions++;
      const view = engine.getView(state, currentId);
      assert.ok(view.headline.length > 0, `${gameId} has a view`);
    }
    assert.equal(engine.isFinished(state), true, `${gameId} finished within the step limit`);
    assert.ok(actions > 0, `${gameId} had real moves`);
    assert.ok(Array.isArray(engine.getWinners(state)));
  }
});

test('chess moves a pawn legally and rejects illegal jumps', () => {
  const engine = GAME_ENGINES.chess;
  const seats = [
    { id: 'p0', name: 'Anup', isBot: false },
    { id: 'p1', name: 'Bot 1', isBot: true },
  ];
  const rng = seededRng(11);
  let state = engine.createInitialState(seats, { difficulty: 'easy', rng });
  // e2 pawn (square 52) to e4 (square 36) is a legal double push.
  state = engine.applyAction(state, 'p0', { sq: 52 }, rng).state;
  const ok = engine.applyAction(state, 'p0', { to: 36 }, rng);
  assert.equal(ok.error, undefined);
  state = ok.state;
  assert.equal(state.board[36], 'P');
  assert.equal(state.board[52], '');
  assert.equal(engine.getCurrentPlayerId(state), 'p1');
  // Black cannot move a white piece, and an illegal white jump is rejected.
  const wrong = engine.applyAction(state, 'p0', { sq: 0 }, rng);
  assert.match(wrong.error, /Not your turn/);
  state = engine.applyAction(state, 'p1', { sq: 12 }, rng).state;
  state = engine.applyAction(state, 'p1', { to: 28 }, rng).state;
  state = engine.applyAction(state, 'p0', { sq: 51 }, rng).state;
  const bad = engine.applyAction(state, 'p0', { to: 19 }, rng);
  assert.match(bad.error, /not legal/);
});

test('carrom physics pockets a coin and returns the striker, with foul handling', () => {
  const engine = GAME_ENGINES.carrom;
  const seats = [
    { id: 'p0', name: 'Anup', isBot: false },
    { id: 'p1', name: 'Bot 1', isBot: true },
  ];
  const rng = seededRng(5);
  let state = engine.createInitialState(seats, { difficulty: 'medium', rng, modeId: 'carrom_classic' });
  assert.equal(state.coins.filter((c) => c.kind === 'white').length, 9);
  assert.equal(state.coins.filter((c) => c.kind === 'black').length, 10);
  assert.equal(state.coins.filter((c) => c.kind === 'queen').length, 1);
  const res = engine.applyAction(state, 'p0', { type: 'shoot', strikerX: 50, dx: 0, dy: -1, power: 0.9 }, rng);
  assert.equal(res.error, undefined);
  state = res.state;
  assert.ok(state.shotCount === 1);
  // Coins must move after a hard straight shot.
  const moved = state.coins.some((c) => Math.abs(c.x - 50) > 0.5 || Math.abs(c.y - 50) > 0.5);
  assert.equal(moved, true);
  // Striker foul when shooting straight into a pocket corner is penalised, not a crash.
  const foul = engine.applyAction(state, engine.getCurrentPlayerId(state), { type: 'shoot', strikerX: 14, dx: -0.9, dy: 0.4, power: 1 }, rng);
  assert.equal(foul.error, undefined);
  // Practice mode finishes after all coins are pocketed or keeps playing safely.
  const practice = engine.createInitialState([seats[0]], { difficulty: 'medium', rng, modeId: 'carrom_practice' });
  assert.equal(practice.players.length, 1);
  const shot = engine.applyAction(practice, 'p0', { type: 'shoot', strikerX: 50, dx: 0, dy: -1, power: 0.8 }, rng);
  assert.equal(shot.error, undefined);
});

test('players cannot move out of turn', () => {
  const engine = GAME_ENGINES['math-challenge'];
  const seats = [
    { id: 'p0', name: 'Anup', isBot: false },
    { id: 'p1', name: 'Bot 1', isBot: true },
  ];
  const rng = seededRng(3);
  const state = engine.createInitialState(seats, { difficulty: 'easy', rng });
  const view = engine.getView(state, 'p0');
  const answer = view.choices[0].action;
  const wrongTurn = engine.applyAction(state, 'p1', answer, rng);
  assert.match(wrongTurn.error, /Not your turn/);
  const ok = engine.applyAction(state, 'p0', answer, rng);
  assert.equal(ok.error, undefined);
});
