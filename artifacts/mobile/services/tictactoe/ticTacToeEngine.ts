/**
 * Pure deterministic engine for Tic-Tac-Toe:
 *  - Classic 3x3 (with unbeatable Minimax AI on 'hard')
 *  - Ultimate 9x9 meta-grid (active sub-board routing, sub-board captures, smart AI)
 */

export type TttVariant = 'classic' | 'ultimate';
export type TttPlayer = 0 | 1; // 0 = X (Teal), 1 = O (Rose)
export type TttCell = TttPlayer | null;
export type TttSubWinner = TttPlayer | 'draw' | null;
export type TttMode = 'local' | 'bot';
export type TttDifficulty = 'easy' | 'medium' | 'hard';

export interface TttClassicState {
  variant: 'classic';
  mode: TttMode;
  difficulty: TttDifficulty;
  turn: TttPlayer;
  board: TttCell[]; // length 9
  winLine: number[];
  phase: 'playing' | 'gameover';
  winner: TttPlayer | 'draw' | null;
  movesCount: number;
  playerNames: [string, string];
}

export interface TttUltimateState {
  variant: 'ultimate';
  mode: TttMode;
  difficulty: TttDifficulty;
  turn: TttPlayer;
  boards: TttCell[][]; // 9 boards x 9 cells
  meta: TttSubWinner[]; // length 9
  activeBoard: number | null; // null = free choice
  winLine: number[]; // indices in meta
  lastMove: { board: number; cell: number } | null;
  phase: 'playing' | 'gameover';
  winner: TttPlayer | 'draw' | null;
  movesCount: number;
  playerNames: [string, string];
}

export type TttState = TttClassicState | TttUltimateState;

const WIN_LINES: ReadonlyArray<[number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function find3WinLine(cells: ReadonlyArray<TttSubWinner>, player: TttPlayer): number[] {
  for (const [a, b, c] of WIN_LINES) {
    if (cells[a] === player && cells[b] === player && cells[c] === player) {
      return [a, b, c];
    }
  }
  return [];
}

function isBoardFull(cells: ReadonlyArray<TttSubWinner>): boolean {
  for (let i = 0; i < 9; i += 1) {
    if (cells[i] === null) return false;
  }
  return true;
}

export function createInitialTttState(
  variant: TttVariant = 'classic',
  mode: TttMode = 'bot',
  difficulty: TttDifficulty = 'hard',
  names?: [string, string],
): TttState {
  const playerNames: [string, string] =
    names ?? ['Anup', mode === 'bot' ? `Bot (${difficulty.toUpperCase()})` : 'Arya'];
  if (variant === 'classic') {
    return {
      variant: 'classic',
      mode,
      difficulty,
      turn: 0,
      board: Array<TttCell>(9).fill(null),
      winLine: [],
      phase: 'playing',
      winner: null,
      movesCount: 0,
      playerNames,
    };
  }
  return {
    variant: 'ultimate',
    mode,
    difficulty,
    turn: 0,
    boards: Array.from({ length: 9 }, () => Array<TttCell>(9).fill(null)),
    meta: Array<TttSubWinner>(9).fill(null),
    activeBoard: null,
    winLine: [],
    lastMove: null,
    phase: 'playing',
    winner: null,
    movesCount: 0,
    playerNames,
  };
}

export function applyClassicMove(state: TttClassicState, cell: number): TttClassicState {
  if (state.phase !== 'playing' || cell < 0 || cell >= 9 || state.board[cell] !== null) return state;
  const board = [...state.board];
  board[cell] = state.turn;
  const winLine = find3WinLine(board, state.turn);
  const movesCount = state.movesCount + 1;
  const isWin = winLine.length === 3;
  const isDraw = !isWin && isBoardFull(board);
  return {
    ...state,
    board,
    winLine,
    movesCount,
    phase: isWin || isDraw ? 'gameover' : 'playing',
    winner: isWin ? state.turn : isDraw ? 'draw' : null,
    turn: isWin || isDraw ? state.turn : state.turn === 0 ? 1 : 0,
  };
}

export function applyUltimateMove(
  state: TttUltimateState,
  boardIdx: number,
  cellIdx: number,
): TttUltimateState {
  if (state.phase !== 'playing') return state;
  if (boardIdx < 0 || boardIdx >= 9 || cellIdx < 0 || cellIdx >= 9) return state;
  if (state.activeBoard !== null && state.activeBoard !== boardIdx) return state;
  if (state.meta[boardIdx] !== null) return state;
  if (state.boards[boardIdx][cellIdx] !== null) return state;

  const boards = state.boards.map((b) => [...b]);
  boards[boardIdx][cellIdx] = state.turn;
  const meta = [...state.meta];

  const subWin = find3WinLine(boards[boardIdx], state.turn);
  if (subWin.length === 3) {
    meta[boardIdx] = state.turn;
  } else if (isBoardFull(boards[boardIdx])) {
    meta[boardIdx] = 'draw';
  }

  const metaWin = find3WinLine(meta, state.turn);
  const isWin = metaWin.length === 3;
  const isDraw = !isWin && isBoardFull(meta);
  const nextActive = isWin || isDraw ? null : meta[cellIdx] === null ? cellIdx : null;

  return {
    ...state,
    boards,
    meta,
    activeBoard: nextActive,
    winLine: metaWin,
    lastMove: { board: boardIdx, cell: cellIdx },
    movesCount: state.movesCount + 1,
    phase: isWin || isDraw ? 'gameover' : 'playing',
    winner: isWin ? state.turn : isDraw ? 'draw' : null,
    turn: isWin || isDraw ? state.turn : state.turn === 0 ? 1 : 0,
  };
}

function minimaxClassic(board: TttCell[], current: TttPlayer, me: TttPlayer, depth: number): number {
  const opp: TttPlayer = me === 0 ? 1 : 0;
  if (find3WinLine(board, me).length === 3) return 10 - depth;
  if (find3WinLine(board, opp).length === 3) return depth - 10;
  if (isBoardFull(board)) return 0;

  let best = current === me ? -Infinity : Infinity;
  for (let i = 0; i < 9; i += 1) {
    if (board[i] !== null) continue;
    board[i] = current;
    const score = minimaxClassic(board, current === 0 ? 1 : 0, me, depth + 1);
    board[i] = null;
    best = current === me ? Math.max(best, score) : Math.min(best, score);
  }
  return best;
}

export function chooseBestClassicMove(state: TttClassicState): number | null {
  if (state.phase !== 'playing') return null;
  const empty: number[] = [];
  for (let i = 0; i < 9; i += 1) if (state.board[i] === null) empty.push(i);
  if (empty.length === 0) return null;

  if (state.difficulty === 'easy') {
    return empty[Math.floor(Math.random() * empty.length)];
  }
  if (state.difficulty === 'medium' && Math.random() < 0.35) {
    return empty[Math.floor(Math.random() * empty.length)];
  }

  const me = state.turn;
  const copy = [...state.board];
  let bestCell = empty[0];
  let bestScore = -Infinity;
  for (const i of empty) {
    copy[i] = me;
    const score = minimaxClassic(copy, me === 0 ? 1 : 0, me, 0);
    copy[i] = null;
    if (score > bestScore) {
      bestScore = score;
      bestCell = i;
    }
  }
  return bestCell;
}

export function chooseBestUltimateMove(
  state: TttUltimateState,
): { board: number; cell: number } | null {
  if (state.phase !== 'playing') return null;
  const allowedBoards: number[] = [];
  for (let b = 0; b < 9; b += 1) {
    if (state.meta[b] === null && (state.activeBoard === null || state.activeBoard === b)) {
      allowedBoards.push(b);
    }
  }
  const moves: { board: number; cell: number }[] = [];
  for (const b of allowedBoards) {
    for (let c = 0; c < 9; c += 1) {
      if (state.boards[b][c] === null) moves.push({ board: b, cell: c });
    }
  }
  if (moves.length === 0) return null;
  if (state.difficulty === 'easy') {
    return moves[Math.floor(Math.random() * moves.length)];
  }

  const me = state.turn;
  const opp: TttPlayer = me === 0 ? 1 : 0;
  let best = moves[0];
  let bestScore = -Infinity;

  for (const m of moves) {
    const next = applyUltimateMove(state, m.board, m.cell);
    let score = 0;
    if (next.winner === me) return m;
    if (next.meta[m.board] === me) score += 200;
    if (m.cell === 4) score += 12;
    else if (m.cell === 0 || m.cell === 2 || m.cell === 6 || m.cell === 8) score += 6;
    if (m.board === 4) score += 10;
    // Prefer not granting free-choice board to opponent
    if (next.activeBoard === null) score -= 24;
    // Check if opponent can immediately claim the sub-board we send them to
    if (next.activeBoard !== null) {
      const tb = next.boards[next.activeBoard];
      for (let c = 0; c < 9; c += 1) {
        if (tb[c] !== null) continue;
        const test = [...tb];
        test[c] = opp;
        if (find3WinLine(test, opp).length === 3) {
          score -= 90;
          break;
        }
      }
    }
    // Slight jitter for variety on medium
    if (state.difficulty === 'medium') score += Math.random() * 18;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}
