// Extra game engines: Chess, Carrom (physics) and the remaining sports/action games.

import type {
  BotDifficulty,
  EngineAction,
  GameEngine,
  GameView,
  GameViewCell,
  PlayerSeat,
  Rng,
} from './types';

const ACCURACY: Record<BotDifficulty, number> = { easy: 0.4, medium: 0.65, hard: 0.85, expert: 1 };
const rnd = (rng: Rng, n: number) => Math.floor(rng() * n);

// =====================================================================
// CHESS
// =====================================================================

interface ChessMove {
  from: number;
  to: number;
  pawn: boolean;
  capture: boolean;
  castle?: 'K' | 'Q';
  ep?: boolean;
}

interface ChessState {
  players: PlayerSeat[];
  turn: number;
  finished: boolean;
  winnerIds: string[];
  board: string[];
  selected: number | null;
  ep: number | null;
  castling: string;
  halfMove: number;
  message: string;
  lastMove: { from: number; to: number } | null;
}

const CHESS_INIT: string[] = [
  ...'rnbqkbnr'.split(''),
  ...'pppppppp'.split(''),
  ...Array(32).fill(''),
  ...'PPPPPPPP'.split(''),
  ...'RNBQKBNR'.split(''),
];
const CHESS_GLYPH: Record<string, string> = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};

const isWhite = (ch: string) => ch !== '' && ch === ch.toUpperCase();
const colorOf = (ch: string): 'w' | 'b' => (isWhite(ch) ? 'w' : 'b');
const enemy = (c: 'w' | 'b') => (c === 'w' ? 'b' : 'w');
const rc = (i: number) => [Math.floor(i / 8), i % 8] as const;
const sq = (r: number, c: number) => r * 8 + c;

function attacked(board: string[], row: number, col: number, by: 'w' | 'b'): boolean {
  const pawnDir = by === 'w' ? 1 : -1; // pawn attacks come from behind
  for (const dc of [-1, 1]) {
    const r = row + pawnDir;
    const c = col + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const ch = board[sq(r, c)];
      if (ch && colorOf(ch) === by && ch.toUpperCase() === 'P') return true;
    }
  }
  const knight = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
  for (const [dr, dc] of knight) {
    const r = row + dr; const c = col + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const ch = board[sq(r, c)];
      if (ch && colorOf(ch) === by && ch.toUpperCase() === 'N') return true;
    }
  }
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    let r = row + dr; let c = col + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const ch = board[sq(r, c)];
      if (ch) {
        if (colorOf(ch) === by && (ch.toUpperCase() === 'R' || ch.toUpperCase() === 'Q')) return true;
        break;
      }
      r += dr; c += dc;
    }
  }
  for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
    let r = row + dr; let c = col + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const ch = board[sq(r, c)];
      if (ch) {
        if (colorOf(ch) === by && (ch.toUpperCase() === 'B' || ch.toUpperCase() === 'Q')) return true;
        break;
      }
      r += dr; c += dc;
    }
  }
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const r = row + dr; const c = col + dc;
      if (r >= 0 && r < 8 && c >= 0 && c < 8) {
        const ch = board[sq(r, c)];
        if (ch && colorOf(ch) === by && ch.toUpperCase() === 'K') return true;
      }
    }
  }
  return false;
}

function kingSquare(board: string[], color: 'w' | 'b'): number {
  const k = color === 'w' ? 'K' : 'k';
  return board.indexOf(k);
}

function inCheck(board: string[], color: 'w' | 'b'): boolean {
  const k = kingSquare(board, color);
  if (k < 0) return false;
  const [r, c] = rc(k);
  return attacked(board, r, c, enemy(color));
}

function pseudoMoves(board: string[], color: 'w' | 'b', ep: number | null, castling: string): ChessMove[] {
  const moves: ChessMove[] = [];
  const add = (from: number, to: number, pawn: boolean, capture: boolean, extra: Partial<ChessMove> = {}) => {
    moves.push({ from, to, pawn, capture, ...extra });
  };
  const enemyColor = enemy(color);
  for (let from = 0; from < 64; from++) {
    const ch = board[from];
    if (!ch || colorOf(ch) !== color) continue;
    const kind = ch.toUpperCase();
    const [r, c] = rc(from);
    if (kind === 'P') {
      const dir = color === 'w' ? -1 : 1;
      const homeRow = color === 'w' ? 6 : 1;
      const one = r + dir;
      if (one >= 0 && one < 8 && !board[sq(one, c)]) {
        add(from, sq(one, c), true, false);
        const two = r + dir * 2;
        if (r === homeRow && !board[sq(two, c)]) add(from, sq(two, c), true, false);
      }
      for (const dc of [-1, 1]) {
        const rr = r + dir; const cc = c + dc;
        if (rr < 0 || rr >= 8 || cc < 0 || cc >= 8) continue;
        const target = sq(rr, cc);
        if (board[target] && colorOf(board[target]) === enemyColor) add(from, target, true, true);
        else if (ep === target) add(from, target, true, true, { ep: true });
      }
      continue;
    }
    if (kind === 'N') {
      for (const [dr, dc] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
        const rr = r + dr; const cc = c + dc;
        if (rr < 0 || rr >= 8 || cc < 0 || cc >= 8) continue;
        const t = sq(rr, cc);
        if (!board[t] || colorOf(board[t]) === enemyColor) add(from, t, false, Boolean(board[t]));
      }
      continue;
    }
    if (kind === 'B' || kind === 'R' || kind === 'Q') {
      const dirs: [number, number][] = [];
      if (kind !== 'R') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      if (kind !== 'B') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      for (const [dr, dc] of dirs) {
        let rr = r + dr; let cc = c + dc;
        while (rr >= 0 && rr < 8 && cc >= 0 && cc < 8) {
          const t = sq(rr, cc);
          if (!board[t]) add(from, t, false, false);
          else {
            if (colorOf(board[t]) === enemyColor) add(from, t, false, true);
            break;
          }
          rr += dr; cc += dc;
        }
      }
      continue;
    }
    if (kind === 'K') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const rr = r + dr; const cc = c + dc;
          if (rr < 0 || rr >= 8 || cc < 0 || cc >= 8) continue;
          const t = sq(rr, cc);
          if (!board[t] || colorOf(board[t]) === enemyColor) add(from, t, false, Boolean(board[t]));
        }
      }
      const kingHomeRow = color === 'w' ? 7 : 0;
      if (r === kingHomeRow && c === 4 && !inCheck(board, color)) {
        const kRight = color === 'w' ? castling.includes('K') : castling.includes('k');
        const qRight = color === 'w' ? castling.includes('Q') : castling.includes('q');
        if (kRight && !board[sq(r, 5)] && !board[sq(r, 6)] && board[sq(r, 7)].toUpperCase() === 'R' &&
          !attacked(board, r, 5, enemyColor) && !attacked(board, r, 6, enemyColor)) {
          add(from, sq(r, 6), false, false, { castle: 'K' });
        }
        if (qRight && !board[sq(r, 1)] && !board[sq(r, 2)] && !board[sq(r, 3)] && board[sq(r, 0)].toUpperCase() === 'R' &&
          !attacked(board, r, 3, enemyColor) && !attacked(board, r, 2, enemyColor)) {
          add(from, sq(r, 2), false, false, { castle: 'Q' });
        }
      }
    }
  }
  return moves;
}

function withMove(state: ChessState, move: ChessMove, color: 'w' | 'b'): { board: string[]; ep: number | null; castling: string } {
  const board = [...state.board];
  const piece = board[move.from];
  board[move.from] = '';
  board[move.to] = piece;
  let ep: number | null = null;
  if (move.pawn && Math.abs(rc(move.to)[0] - rc(move.from)[0]) === 2) {
    ep = sq((rc(move.from)[0] + rc(move.to)[0]) / 2, rc(move.to)[1]);
  }
  if (move.ep) {
    const [tr, tc] = rc(move.to);
    board[sq(tr + (color === 'w' ? 1 : -1), tc)] = '';
  }
  if (move.castle === 'K') {
    const row = rc(move.from)[0];
    board[sq(row, 5)] = board[sq(row, 7)];
    board[sq(row, 7)] = '';
  }
  if (move.castle === 'Q') {
    const row = rc(move.from)[0];
    board[sq(row, 3)] = board[sq(row, 0)];
    board[sq(row, 0)] = '';
  }
  // Auto-promote pawns to a queen.
  const [tr2, tc2] = rc(move.to);
  if (piece && piece.toUpperCase() === 'P' && (tr2 === 0 || tr2 === 7)) {
    board[move.to] = color === 'w' ? 'Q' : 'q';
  }
  let castling = state.castling;
  const strip = (letters: string) => {
    for (const l of letters) castling = castling.replace(l, '');
  };
  if (piece === 'K') strip('KQ');
  if (piece === 'k') strip('kq');
  const from = move.from;
  if (from === 63 || move.to === 63) strip('K');
  if (from === 56 || move.to === 56) strip('Q');
  if (from === 7 || move.to === 7) strip('k');
  if (from === 0 || move.to === 0) strip('q');
  return { board, ep, castling };
}

function legalMoves(state: ChessState, color: 'w' | 'b'): ChessMove[] {
  const pseudo = pseudoMoves(state.board, color, state.ep, state.castling);
  return pseudo.filter((m) => {
    const next = withMove(state, m, color);
    return !inCheck(next.board, color);
  });
}

const CHESS_VALUES: Record<string, number> = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 0 };

function chessEval(board: string[], color: 'w' | 'b'): number {
  let score = 0;
  board.forEach((ch, i) => {
    if (!ch) return;
    const kind = ch.toUpperCase();
    const [r, c] = rc(i);
    const center = 2 - Math.abs(3.5 - r) * 0.15 - Math.abs(3.5 - c) * 0.15;
    const v = CHESS_VALUES[kind] + (kind === 'P' ? (colorOf(ch) === 'w' ? (6 - r) * 0.05 : (r - 1) * 0.05) : center * 0.05);
    score += colorOf(ch) === color ? v : -v;
  });
  return score;
}

const EXPECTED_CHESS_KEYS = ['select', 'move'];

const chess: GameEngine = {
  family: 'chess',
  createInitialState(players): ChessState {
    return {
      players,
      turn: 0,
      finished: false,
      winnerIds: [],
      board: [...CHESS_INIT],
      selected: null,
      ep: null,
      castling: 'KQkq',
      halfMove: 0,
      message: 'White moves first. Tap a piece, then a highlighted square.',
      lastMove: null,
    };
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: ChessState, playerId, action) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    const color: 'w' | 'b' = state.turn === 0 ? 'w' : 'b';
    if (typeof action.sq === 'number') {
      const idx = action.sq;
      const ch = state.board[idx];
      if (!ch || colorOf(ch) !== color) return { state, error: 'Pick your own piece.' };
      return { state: { ...state, selected: idx, message: 'Tap a highlighted square to move.' } };
    }
    if (typeof action.to === 'number') {
      if (state.selected === null) return { state, error: 'Pick a piece first.' };
      const legal = legalMoves(state, color);
      const move = legal.find((m) => m.from === state.selected && m.to === action.to);
      if (!move) return { state, error: 'That move is not legal.' };
      const next = withMove(state, move, color);
      const nextColor = enemy(color);
      const nextState: ChessState = {
        ...state,
        board: next.board,
        ep: next.ep,
        castling: next.castling,
        selected: null,
        lastMove: { from: move.from, to: move.to },
        halfMove: move.pawn || move.capture ? 0 : state.halfMove + 1,
        turn: state.turn === 0 ? 1 : 0,
      };
      // Only two seats are supported by rule; extra seats are ignored for chess.
      nextState.turn = state.players.findIndex((p) => p.id === (state.turn === 0 ? state.players[1]?.id : state.players[0]?.id));
      if (nextState.turn < 0) nextState.turn = 0;
      const replies = legalMoves(nextState, nextColor);
      const checked = inCheck(nextState.board, nextColor);
      if (replies.length === 0) {
        nextState.finished = true;
        nextState.winnerIds = checked ? [playerId] : [];
        nextState.message = checked ? `${current.name} wins by checkmate!` : 'Stalemate — draw.';
      } else if (nextState.halfMove >= 120) {
        nextState.finished = true;
        nextState.winnerIds = [];
        nextState.message = 'Draw by 60-move rule.';
      } else {
        nextState.message = `${current.name} moved.${checked ? ' Check!' : ''}`;
      }
      return { state: nextState };
    }
    return { state, error: 'Unknown action.' };
  },
  botAction(state: any, playerId, difficulty, rng) {
    if (state.selected !== null) {
      const color: 'w' | 'b' = state.turn === 0 ? 'w' : 'b';
      const legal = legalMoves(state, color).filter((m) => m.from === state.selected);
      if (legal.length > 0) return { type: 'move', to: legal[rnd(rng, legal.length)].to };
    }
    const color: 'w' | 'b' = state.turn === 0 ? 'w' : 'b';
    const legal = legalMoves(state, color);
    if (legal.length === 0) return null;
    const scored = legal.map((m) => {
      const next = withMove(state, m, color);
      let v = chessEval(next.board, color);
      // Prefer moves that give check or capture material.
      if (inCheck(next.board, enemy(color))) v += 0.4;
      return { m, v };
    });
    scored.sort((a, b) => b.v - a.v);
    const smart = rng() < ACCURACY[difficulty as BotDifficulty];
    const pick = smart ? scored[0].m : scored[rnd(rng, scored.length)].m;
    // Bots act in two steps: select, then move on the next bot call.
    return state.selected === pick.from ? { type: 'move', to: pick.to } : { type: 'select', sq: pick.from, _to: pick.to };
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: ChessState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const color: 'w' | 'b' = state.turn === 0 ? 'w' : 'b';
    const legal = myTurn ? legalMoves(state, color) : [];
    const dests = state.selected !== null ? legal.filter((m) => m.from === state.selected) : [];
    const cells: GameViewCell[] = state.board.map((ch, i) => {
      const [r, c] = rc(i);
      const dark = (r + c) % 2 === 1;
      const isDest = dests.some((m) => m.to === i);
      const selectable = myTurn && Boolean(ch) && colorOf(ch) === color && state.selected === null;
      const action = selectable
        ? { sq: i }
        : state.selected === i
          ? { sq: i }
          : isDest
            ? { to: i }
            : undefined;
      const tone = state.selected === i
        ? 'accent'
        : isDest
          ? 'win'
          : i === state.lastMove?.to
            ? 'p3'
            : dark
              ? 'muted'
              : 'hidden';
      return {
        label: ch ? CHESS_GLYPH[ch] ?? ch : '',
        tone,
        action,
        disabled: !action,
      };
    });
    const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
    return {
      headline: state.finished
        ? winnerName ? `${winnerName} wins!` : 'Draw!'
        : `${current?.name ?? ''}'s turn (${color === 'w' ? 'White' : 'Black'})`,
      prompt: state.message,
      scores: state.players.slice(0, 2).map((p, idx) => ({
        label: p.id,
        value: idx === 0 ? 'White' : 'Black',
        active: idx === state.turn && !state.finished,
        winner: state.finished && state.winnerIds.includes(p.id),
      })),
      board: { cols: 8, cells },
    };
  },
};
void EXPECTED_CHESS_KEYS;

// =====================================================================
// CARROM (touch-based striker physics, 3 modes)
// =====================================================================

type CarromMode = 'classic' | 'freestyle' | 'practice';
type CoinKind = 'white' | 'black' | 'queen' | 'striker';

interface CarromCoin {
  id: string;
  kind: CoinKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pocketed: boolean;
}

interface CarromState {
  players: PlayerSeat[];
  turn: number;
  finished: boolean;
  winnerIds: string[];
  mode: CarromMode;
  coins: CarromCoin[];
  scores: Record<string, number>;
  strikerX: number;
  queenPendingBy: string | null;
  queenCovered: boolean;
  message: string;
  shotCount: number;
}

const CARROM_POCKETS: [number, number][] = [[5, 5], [95, 5], [5, 95], [95, 95]];
const CARROM_COIN_R = 2.1;
const CARROM_STRIKER_R = 2.3;

function carromBaseY(turn: number, players: number): number {
  // With two seats the second player shoots from the top baseline.
  return players > 1 && turn === 1 ? 18 : 82;
}

function makeCarromState(players: PlayerSeat[], mode: CarromMode): CarromState {
  const coins: CarromCoin[] = [];
  coins.push({ id: 'queen', kind: 'queen', x: 50, y: 50, vx: 0, vy: 0, pocketed: false });
  const ring = 8.5;
  for (let i = 0; i < 9; i++) {
    const a = (Math.PI * 2 * i) / 9;
    coins.push({ id: `w${i}`, kind: 'white', x: 50 + Math.cos(a) * ring, y: 50 + Math.sin(a) * ring, vx: 0, vy: 0, pocketed: false });
    const a2 = a + Math.PI / 9;
    coins.push({ id: `b${i}`, kind: 'black', x: 50 + Math.cos(a2) * (ring + 3.6), y: 50 + Math.sin(a2) * (ring + 3.6), vx: 0, vy: 0, pocketed: false });
  }
  // Extra central black coin.
  coins.push({ id: 'b9', kind: 'black', x: 50, y: 53.5, vx: 0, vy: 0, pocketed: false });
  return {
    players,
    turn: 0,
    finished: false,
    winnerIds: [],
    mode,
    coins,
    scores: Object.fromEntries(players.map((p) => [p.id, 0])),
    strikerX: 50,
    queenPendingBy: null,
    queenCovered: false,
    message: mode === 'practice' ? 'Drag back from the striker and release to shoot.' : 'Aim from the striker on your baseline and release to shoot.',
    shotCount: 0,
  };
}

function carromSimulate(state: CarromState, dirX: number, dirY: number, power: number): { coins: CarromCoin[]; pocketed: CoinKind[] } {
  const striker: CarromCoin = {
    id: 'striker',
    kind: 'striker',
    x: state.strikerX,
    y: carromBaseY(state.turn, state.players.length),
    vx: dirX * power * 78,
    vy: dirY * power * 78,
    pocketed: false,
  };
  const bodies: CarromCoin[] = [
    striker,
    ...state.coins.filter((c) => !c.pocketed).map((c) => ({ ...c, vx: 0, vy: 0 })),
  ];
  const pocketedNow: CoinKind[] = [];
  const FRICTION = 0.986;
  for (let step = 0; step < 2600; step++) {
    let moving = false;
    for (const b of bodies) {
      if (b.pocketed) continue;
      b.x += b.vx;
      b.y += b.vy;
      b.vx *= FRICTION;
      b.vy *= FRICTION;
      const r = b.kind === 'striker' ? CARROM_STRIKER_R : CARROM_COIN_R;
      // Pocket check first, then wall bounce.
      let inPocket = false;
      for (const [px, py] of CARROM_POCKETS) {
        if (Math.hypot(b.x - px, b.y - py) < 4.4) {
          b.pocketed = true;
          b.vx = 0; b.vy = 0;
          inPocket = true;
          pocketedNow.push(b.kind);
          break;
        }
      }
      if (inPocket) continue;
      if (b.x < r) { b.x = r; b.vx = -b.vx * 0.72; }
      if (b.x > 100 - r) { b.x = 100 - r; b.vx = -b.vx * 0.72; }
      if (b.y < r) { b.y = r; b.vy = -b.vy * 0.72; }
      if (b.y > 100 - r) { b.y = 100 - r; b.vy = -b.vy * 0.72; }
      if (Math.hypot(b.vx, b.vy) > 0.08) moving = true;
    }
    // Pairwise collisions (equal mass circles).
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i]; const b = bodies[j];
        if (a.pocketed || b.pocketed) continue;
        const ra = a.kind === 'striker' ? CARROM_STRIKER_R : CARROM_COIN_R;
        const rb = b.kind === 'striker' ? CARROM_STRIKER_R : CARROM_COIN_R;
        const dx = b.x - a.x; const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = ra + rb;
        if (dist === 0 || dist >= min) continue;
        const nx = dx / dist; const ny = dy / dist;
        const overlap = min - dist;
        a.x -= nx * overlap * 0.5; a.y -= ny * overlap * 0.5;
        b.x += nx * overlap * 0.5; b.y += ny * overlap * 0.5;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const impulse = rel * 0.94;
          a.vx += impulse * nx; a.vy += impulse * ny;
          b.vx -= impulse * nx; b.vy -= impulse * ny;
        }
      }
    }
    if (!moving) break;
  }
  // Keep only board coins (striker is re-placed next shot).
  const coins = state.coins.map((c) => {
    const live = bodies.find((b) => b.id === c.id);
    if (!live) return c;
    return { ...c, x: live.x, y: live.y, vx: 0, vy: 0, pocketed: live.pocketed };
  });
  return { coins, pocketed: pocketedNow };
}

const carrom: GameEngine = {
  family: 'carrom-physics',
  createInitialState(players, options): CarromState {
    const mode: CarromMode =
      options.modeId === 'carrom_freestyle' ? 'freestyle' : options.modeId === 'carrom_practice' ? 'practice' : 'classic';
    return makeCarromState(mode === 'practice' ? [players[0]] : players.slice(0, 2), mode);
  },
  getCurrentPlayerId(state: any) { return state.finished ? null : state.players[state.turn]?.id ?? null; },
  applyAction(state: CarromState, playerId, action, rng) {
    if (state.finished) return { state, error: 'Match is over.' };
    const current = state.players[state.turn];
    if (!current || current.id !== playerId) return { state, error: 'Not your turn.' };
    if (action.type !== 'shoot') return { state, error: 'Unknown action.' };
    let dx = Number(action.dx); let dy = Number(action.dy);
    const power = Math.max(0.15, Math.min(1, Number(action.power)));
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { state, error: 'Bad aim.' };
    const len = Math.hypot(dx, dy);
    if (len < 0.001) return { state, error: 'Drag to aim first.' };
    dx /= len; dy /= len;
    const strikerX = Number.isFinite(Number(action.strikerX))
      ? Math.max(14, Math.min(86, Number(action.strikerX)))
      : state.strikerX;
    const shotState: CarromState = { ...state, strikerX };
    const { coins, pocketed } = carromSimulate(shotState, dx, dy, power);
    const strikerFoul = pocketed.includes('striker');
    const pocketedQueen = pocketed.includes('queen');
    const ownKind: CoinKind = state.players.length > 1 && state.turn === 1 ? 'black' : 'white';
    const oppKind: CoinKind = ownKind === 'white' ? 'black' : 'white';
    const ownPicked = pocketed.filter((k) => k === ownKind).length;
    const oppPicked = pocketed.filter((k) => k === oppKind).length;
    const anyPicked = pocketed.filter((k) => k === 'white' || k === 'black').length;
    const scores = { ...state.scores };
    const mode = state.mode;
    let message = '';
    let turn = state.turn;
    let queenPendingBy = state.queenPendingBy;
    let queenCovered = state.queenCovered;
    const hadPending = queenPendingBy === playerId;

    if (mode === 'practice') {
      let gained = ownPicked * 1 + oppPicked * 1;
      if (pocketedQueen) { gained += 3; queenCovered = true; }
      if (strikerFoul) { gained = Math.max(0, gained - 1); message = 'Foul! Striker pocketed. '; }
      scores[playerId] = (scores[playerId] ?? 0) + gained;
      message += `Pocketed ${anyPicked + (pocketedQueen ? 1 : 0)} coin(s) for ${gained} points.`;
    } else if (mode === 'freestyle') {
      let gained = anyPicked + (pocketedQueen ? 3 : 0);
      if (strikerFoul) { gained = Math.max(0, gained - 1); message = 'Foul! Striker pocketed. '; }
      scores[playerId] = (scores[playerId] ?? 0) + gained;
      const continueTurn = (anyPicked > 0 || pocketedQueen) && !strikerFoul;
      if (!continueTurn) turn = (state.turn + 1) % state.players.length;
      message += `+${gained} points.`;
    } else {
      // Classic Carrom: pocket your colour coins and cover the Queen.
      let gained = ownPicked;
      let queenGain = 0;
      if (hadPending) {
        if (ownPicked > 0) { queenCovered = true; queenPendingBy = null; queenGain = 3; message += 'Queen covered! +3. '; }
        else {
          // Queen returns to the centre.
          const qIdx = coins.findIndex((c) => c.kind === 'queen');
          if (qIdx >= 0) { coins[qIdx] = { ...coins[qIdx], x: 50, y: 50, pocketed: false }; }
          queenPendingBy = null;
          message += 'Queen was not covered and returns to the board. ';
        }
      }
      if (pocketedQueen) {
        queenPendingBy = playerId;
        message += 'Queen pocketed — cover it by pocketing your own coin. ';
      }
      if (strikerFoul) { gained = Math.max(0, gained - 1); message += 'Foul! Striker pocketed (-1). '; }
      scores[playerId] = (scores[playerId] ?? 0) + gained + queenGain;
      if (oppPicked > 0) message += `Opponent's coin pocketed (no points). `;
      const continueTurn = ownPicked > 0 && !strikerFoul;
      if (!continueTurn) {
        turn = (state.turn + 1) % state.players.length;
        // An uncovered Queen returns when the turn passes.
        if (queenPendingBy !== null) {
          const qIdx = coins.findIndex((c) => c.kind === 'queen');
          if (qIdx >= 0 && coins[qIdx].pocketed) {
            coins[qIdx] = { ...coins[qIdx], x: 50, y: 50, pocketed: false };
          }
          queenPendingBy = null;
          message += 'Queen returns to the board. ';
        }
      }
      if (gained + queenGain > 0) message += `+${gained + queenGain} points. `;
    }
    void rng;

    // End conditions.
    const remaining = (k: CoinKind) => coins.filter((c) => c.kind === k && !c.pocketed).length;
    let finished = false;
    let winnerIds: string[] = [];
    if (mode === 'practice') {
      finished = coins.every((c) => c.pocketed);
      if (finished) { winnerIds = [playerId]; message = `Practice complete — ${scores[playerId]} points!`; }
    } else if (mode === 'freestyle') {
      const reached = state.players.find((p) => (scores[p.id] ?? 0) >= 9);
      if (reached) { finished = true; winnerIds = [reached.id]; message = `${reached.name} reached 9 points!`; }
    } else {
      const coloursDone = remaining('white') === 0 || remaining('black') === 0;
      if (coloursDone && queenPendingBy === null) {
        finished = true;
        const best = Math.max(...state.players.map((p) => scores[p.id] ?? 0));
        const leaders = state.players.filter((p) => (scores[p.id] ?? 0) === best);
        winnerIds = leaders.length === 1 ? [leaders[0].id] : [];
        message = leaders.length === 1 ? `${leaders[0].name} wins with ${best} points!` : 'Carrom match drawn!';
      }
    }
    return {
      state: {
        ...state,
        coins,
        scores,
        turn: finished ? state.turn : mode === 'practice' ? 0 : turn,
        finished,
        winnerIds,
        queenPendingBy,
        queenCovered,
        strikerX: 50,
        shotCount: state.shotCount + 1,
        message: message.trim() || 'Shot taken.',
      },
    };
  },
  botAction(state: any, playerId, difficulty, rng) {
    const ownKind: CoinKind = state.players.length > 1 && state.turn === 1 ? 'black' : 'white';
    const baseY = carromBaseY(state.turn, state.players.length);
    const targets: CarromCoin[] = state.coins.filter((c: CarromCoin) => {
      if (c.pocketed) return false;
      if (state.mode === 'classic') return c.kind === ownKind || c.kind === 'queen';
      return c.kind !== 'striker';
    });
    const errorScale = { easy: 0.55, medium: 0.32, hard: 0.18, expert: 0.07 }[difficulty as BotDifficulty];
    const jitter = () => (rng() * 2 - 1) * errorScale;
    if (targets.length === 0) {
      return { type: 'shoot', strikerX: 50, dx: 0.3 + jitter(), dy: -1, power: 0.5 };
    }
    // Pick the coin nearest to a pocket and aim through it.
    let best: { coin: CarromCoin; value: number; px: number; py: number } | null = null;
    for (const coin of targets) {
      for (const [px, py] of CARROM_POCKETS) {
        const d = Math.hypot(coin.x - px, coin.y - py);
        if (!best || d < best.value) best = { coin, value: d, px, py };
      }
    }
    const target = best!;
    const baseX = Math.max(16, Math.min(84, target.coin.x * 0.7 + target.px * 0.3));
    const strikerY = baseY;
    // Aim slightly behind the coin relative to the pocket for a clean cut.
    const dirToPocketX = target.px - target.coin.x;
    const dirToPocketY = target.py - target.coin.y;
    const pocketLen = Math.hypot(dirToPocketX, dirToPocketY) || 1;
    const aimX = target.coin.x - (dirToPocketX / pocketLen) * 1.2;
    const aimY = target.coin.y - (dirToPocketY / pocketLen) * 1.2;
    const dx = aimX - baseX;
    const dy = aimY - strikerY;
    const len = Math.hypot(dx, dy) || 1;
    const power = Math.max(0.35, Math.min(0.95, len / 90 + 0.35));
    return {
      type: 'shoot',
      strikerX: Math.round(baseX * 10) / 10,
      dx: dx / len + jitter(),
      dy: dy / len + jitter(),
      power,
    };
  },
  isFinished(state: any) { return state.finished; },
  getWinners(state: any) { return state.winnerIds; },
  getView(state: CarromState, viewerId): GameView {
    const current = state.players[state.turn];
    const myTurn = !state.finished && current?.id === viewerId;
    const modeLabel =
      state.mode === 'classic' ? 'Classic Carrom' : state.mode === 'freestyle' ? 'Freestyle / Point Carrom' : 'Practice Mode';
    const remaining = (k: CoinKind) => state.coins.filter((c) => c.kind === k && !c.pocketed).length;
    const winnerName = state.players.find((p) => p.id === state.winnerIds[0])?.name;
    const boardCells = [];
    for (let r = 0; r < 10; r++) {
      for (let c = 0; c < 10; c++) {
        const x = c * 10 + 5;
        const y = r * 10 + 5;
        const coin = state.coins.find((co) => !co.pocketed && Math.hypot(co.x - x, co.y - y) < 4.5);
        let label = '';
        let tone = (r + c) % 2 === 0 ? 'hidden' : 'muted';
        if (coin) {
          label = coin.kind === 'queen' ? '👑' : coin.kind === 'white' ? '⚪' : '⚫';
          tone = coin.kind === 'queen' ? 'win' : coin.kind === 'white' ? 'p0' : 'p1';
        }
        if (r === 9 && Math.abs(x - state.strikerX) < 6) {
          label = label || '⚪';
          tone = 'accent';
        }
        boardCells.push({ label, tone: tone as any, disabled: true });
      }
    }
    return {
      headline: state.finished
        ? winnerName ? `${winnerName} wins!` : 'Match complete'
        : state.mode === 'practice'
          ? `Practice — ${state.players[0]?.name ?? 'You'}`
          : `${current?.name ?? ''}'s turn`,
      prompt: state.message,
      scores: state.players.map((p, idx) => ({
        label: p.id,
        value: `${state.scores[p.id] ?? 0} pts`,
        active: idx === state.turn && !state.finished,
        winner: state.finished && state.winnerIds.includes(p.id),
      })),
      board: { cols: 10, cells: boardCells },
      info:
        state.mode === 'classic'
          ? `${modeLabel} · White left: ${remaining('white')} · Black left: ${remaining('black')} · Queen: ${
              state.coins.find((c) => c.kind === 'queen')?.pocketed
                ? state.queenCovered ? 'covered (+3)' : state.queenPendingBy ? 'needs cover' : 'in centre'
                : 'on board'
            }`
          : `${modeLabel} · Coins left: ${remaining('white') + remaining('black') + (state.coins.find((c) => c.kind === 'queen')?.pocketed ? 0 : 1)}`,
      buttons: [
        { label: 'Shoot Up', action: { type: 'shoot', dx: 0, dy: -1, power: 0.7, strikerX: state.strikerX }, disabled: !myTurn },
        { label: 'Shoot Left', action: { type: 'shoot', dx: -0.7, dy: -0.7, power: 0.7, strikerX: state.strikerX }, disabled: !myTurn },
        { label: 'Shoot Right', action: { type: 'shoot', dx: 0.7, dy: -0.7, power: 0.7, strikerX: state.strikerX }, disabled: !myTurn },
        { label: 'Hard Shot', action: { type: 'shoot', dx: 0, dy: -1, power: 0.95, strikerX: state.strikerX }, kind: 'secondary', disabled: !myTurn },
      ],
    };
  },
};

export const EXTRA_ENGINES: Record<string, GameEngine> = {
  chess,
  carrom,
};
