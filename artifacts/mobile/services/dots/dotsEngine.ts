/**
 * Pure deterministic engine for Royal Dots & Boxes.
 * Supports 4x4, 5x5, and 6x6 dot grids (3x3, 4x4, 5x5 boxes),
 * extra turn on box completion, Pass & Play, and a smart tactical AI.
 */

export type DotsPlayer = 0 | 1;
export type DotsMode = 'local' | 'bot';
export type DotsDifficulty = 'easy' | 'medium' | 'pro';
export type EdgeKind = 'h' | 'v';

export interface DotsEdgeMove {
  kind: EdgeKind;
  row: number;
  col: number;
}

export interface DotsGameState {
  dotsCount: 4 | 5 | 6; // number of dots per side (boxes = dotsCount - 1)
  mode: DotsMode;
  difficulty: DotsDifficulty;
  turn: DotsPlayer;
  /** Horizontal edges: [dotsCount][dotsCount - 1] -> null | 0 | 1 */
  hEdges: (DotsPlayer | null)[][];
  /** Vertical edges: [dotsCount - 1][dotsCount] -> null | 0 | 1 */
  vEdges: (DotsPlayer | null)[][];
  /** Completed boxes: [dotsCount - 1][dotsCount - 1] -> null | 0 | 1 */
  boxes: (DotsPlayer | null)[][];
  scores: [number, number];
  lastMove: DotsEdgeMove | null;
  phase: 'playing' | 'gameover';
  winner: DotsPlayer | 'draw' | null;
  playerNames: [string, string];
}

export function createInitialDotsState(
  dotsCount: 4 | 5 | 6 = 5,
  mode: DotsMode = 'bot',
  difficulty: DotsDifficulty = 'medium',
): DotsGameState {
  const b = dotsCount - 1;
  return {
    dotsCount,
    mode,
    difficulty,
    turn: 0,
    hEdges: Array.from({ length: dotsCount }, () => Array<DotsPlayer | null>(b).fill(null)),
    vEdges: Array.from({ length: b }, () => Array<DotsPlayer | null>(dotsCount).fill(null)),
    boxes: Array.from({ length: b }, () => Array<DotsPlayer | null>(b).fill(null)),
    scores: [0, 0],
    lastMove: null,
    phase: 'playing',
    winner: null,
    playerNames: ['Anup', mode === 'bot' ? `Bot (${difficulty.toUpperCase()})` : 'Arya'],
  };
}

function countBoxSides(
  hEdges: (DotsPlayer | null)[][],
  vEdges: (DotsPlayer | null)[][],
  r: number,
  c: number,
): number {
  let s = 0;
  if (hEdges[r][c] !== null) s += 1;
  if (hEdges[r + 1][c] !== null) s += 1;
  if (vEdges[r][c] !== null) s += 1;
  if (vEdges[r][c + 1] !== null) s += 1;
  return s;
}

export function getAvailableEdges(state: DotsGameState): DotsEdgeMove[] {
  const n = state.dotsCount;
  const b = n - 1;
  const moves: DotsEdgeMove[] = [];
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < b; c += 1) {
      if (state.hEdges[r][c] === null) moves.push({ kind: 'h', row: r, col: c });
    }
  }
  for (let r = 0; r < b; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (state.vEdges[r][c] === null) moves.push({ kind: 'v', row: r, col: c });
    }
  }
  return moves;
}

export function applyDotsMove(state: DotsGameState, move: DotsEdgeMove): DotsGameState {
  if (state.phase !== 'playing') return state;
  const n = state.dotsCount;
  const b = n - 1;

  if (move.kind === 'h') {
    if (move.row < 0 || move.row >= n || move.col < 0 || move.col >= b) return state;
    if (state.hEdges[move.row][move.col] !== null) return state;
  } else {
    if (move.row < 0 || move.row >= b || move.col < 0 || move.col >= n) return state;
    if (state.vEdges[move.row][move.col] !== null) return state;
  }

  const hEdges = state.hEdges.map((row) => [...row]);
  const vEdges = state.vEdges.map((row) => [...row]);
  const boxes = state.boxes.map((row) => [...row]);
  const scores: [number, number] = [state.scores[0], state.scores[1]];

  if (move.kind === 'h') hEdges[move.row][move.col] = state.turn;
  else vEdges[move.row][move.col] = state.turn;

  let completed = 0;
  for (let r = 0; r < b; r += 1) {
    for (let c = 0; c < b; c += 1) {
      if (boxes[r][c] === null && countBoxSides(hEdges, vEdges, r, c) === 4) {
        boxes[r][c] = state.turn;
        scores[state.turn] += 1;
        completed += 1;
      }
    }
  }

  const totalBoxes = b * b;
  const filled = scores[0] + scores[1];
  const isDone = filled >= totalBoxes;
  const winner: DotsPlayer | 'draw' | null = !isDone
    ? null
    : scores[0] > scores[1]
      ? 0
      : scores[1] > scores[0]
        ? 1
        : 'draw';

  // Completing >= 1 box grants an extra turn!
  const nextTurn: DotsPlayer = isDone
    ? state.turn
    : completed > 0
      ? state.turn
      : state.turn === 0
        ? 1
        : 0;

  return {
    ...state,
    hEdges,
    vEdges,
    boxes,
    scores,
    turn: nextTurn,
    lastMove: move,
    phase: isDone ? 'gameover' : 'playing',
    winner,
  };
}

/**
 * Smart tactical Dots & Boxes AI:
 *  - Claims any move that completes 1 or 2 boxes immediately
 *  - Otherwise prefers "safe" edges that don't leave a 3-sided box for opponent
 *  - Easy mixes in random moves; Pro always picks optimal safe edges
 */
export function chooseBestDotsMove(state: DotsGameState): DotsEdgeMove | null {
  const moves = getAvailableEdges(state);
  if (moves.length === 0) return null;
  if (state.difficulty === 'easy' && Math.random() < 0.45) {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const completing: Array<{ move: DotsEdgeMove; count: number }> = [];
  const safe: DotsEdgeMove[] = [];
  const risky: DotsEdgeMove[] = [];
  const b = state.dotsCount - 1;

  for (const m of moves) {
    const h = state.hEdges.map((r) => [...r]);
    const v = state.vEdges.map((r) => [...r]);
    if (m.kind === 'h') h[m.row][m.col] = state.turn;
    else v[m.row][m.col] = state.turn;

    let doneNow = 0;
    let leavesThree = false;
    for (let r = 0; r < b; r += 1) {
      for (let c = 0; c < b; c += 1) {
        if (state.boxes[r][c] !== null) continue;
        const sides = countBoxSides(h, v, r, c);
        if (sides === 4) doneNow += 1;
        else if (sides === 3) leavesThree = true;
      }
    }
    if (doneNow > 0) completing.push({ move: m, count: doneNow });
    else if (!leavesThree) safe.push(m);
    else risky.push(m);
  }

  if (completing.length > 0) {
    completing.sort((a, b2) => b2.count - a.count);
    return completing[0].move;
  }
  if (safe.length > 0) {
    return safe[Math.floor(Math.random() * safe.length)];
  }
  return risky[Math.floor(Math.random() * risky.length)];
}
