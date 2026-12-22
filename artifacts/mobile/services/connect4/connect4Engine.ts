/**
 * Pure deterministic engine for Connect 4 (7x6 Gravity Board).
 * Supports Online, Pass & Play, and 3 AI difficulties (Easy / Medium / Hard).
 */

export const C4_ROWS = 6;
export const C4_COLS = 7;

export type C4Player = 0 | 1;
export type C4Cell = C4Player | null;
export type C4Mode = 'local' | 'bot';
export type C4Difficulty = 'easy' | 'medium' | 'hard';

export interface C4Coord {
  row: number;
  col: number;
}

export interface C4GameState {
  board: C4Cell[][];
  mode: C4Mode;
  difficulty: C4Difficulty;
  turn: C4Player;
  phase: 'playing' | 'gameover';
  winner: C4Player | 'draw' | null;
  winningCells: C4Coord[];
  lastMove: C4Coord | null;
  movesCount: number;
  playerNames: [string, string];
}

export function createInitialC4State(
  mode: C4Mode = 'bot',
  difficulty: C4Difficulty = 'medium',
  names?: [string, string],
): C4GameState {
  return {
    board: Array.from({ length: C4_ROWS }, () => Array<C4Cell>(C4_COLS).fill(null)),
    mode,
    difficulty,
    turn: 0,
    phase: 'playing',
    winner: null,
    winningCells: [],
    lastMove: null,
    movesCount: 0,
    playerNames: names ?? ['Anup', mode === 'bot' ? `Bot (${difficulty.toUpperCase()})` : 'Arya'],
  };
}

export function findDropRow(board: C4Cell[][], col: number): number {
  if (col < 0 || col >= C4_COLS) return -1;
  for (let r = C4_ROWS - 1; r >= 0; r -= 1) {
    if (board[r][col] === null) return r;
  }
  return -1;
}

export function getValidC4Cols(state: C4GameState): number[] {
  if (state.phase !== 'playing') return [];
  const cols: number[] = [];
  for (let c = 0; c < C4_COLS; c += 1) {
    if (state.board[0][c] === null) cols.push(c);
  }
  return cols;
}

const DIRECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
];

export function findWinningLine(board: C4Cell[][], player: C4Player): C4Coord[] {
  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c < C4_COLS; c += 1) {
      if (board[r][c] !== player) continue;
      for (const [dr, dc] of DIRECTIONS) {
        const line: C4Coord[] = [{ row: r, col: c }];
        for (let step = 1; step < 4; step += 1) {
          const nr = r + dr * step;
          const nc = c + dc * step;
          if (nr < 0 || nr >= C4_ROWS || nc < 0 || nc >= C4_COLS || board[nr][nc] !== player) {
            break;
          }
          line.push({ row: nr, col: nc });
        }
        if (line.length === 4) return line;
      }
    }
  }
  return [];
}

export function applyC4Move(state: C4GameState, col: number): C4GameState {
  if (state.phase !== 'playing') return state;
  const row = findDropRow(state.board, col);
  if (row === -1) return state;

  const board = state.board.map((r) => [...r]);
  board[row][col] = state.turn;
  const winningCells = findWinningLine(board, state.turn);
  const movesCount = state.movesCount + 1;
  const isWin = winningCells.length === 4;
  const isDraw = !isWin && movesCount >= C4_ROWS * C4_COLS;

  return {
    ...state,
    board,
    lastMove: { row, col },
    movesCount,
    winningCells,
    phase: isWin || isDraw ? 'gameover' : 'playing',
    winner: isWin ? state.turn : isDraw ? 'draw' : null,
    turn: isWin || isDraw ? state.turn : state.turn === 0 ? 1 : 0,
  };
}

function scoreWindow(window: C4Cell[], me: C4Player): number {
  const opp: C4Player = me === 0 ? 1 : 0;
  let mine = 0;
  let theirs = 0;
  let empty = 0;
  for (const cell of window) {
    if (cell === me) mine += 1;
    else if (cell === opp) theirs += 1;
    else empty += 1;
  }
  if (mine === 4) return 10000;
  if (mine === 3 && empty === 1) return 120;
  if (mine === 2 && empty === 2) return 14;
  if (theirs === 3 && empty === 1) return -130;
  if (theirs === 2 && empty === 2) return -10;
  return 0;
}

function evaluateBoard(board: C4Cell[][], me: C4Player): number {
  let score = 0;
  const centerCol = Math.floor(C4_COLS / 2);
  for (let r = 0; r < C4_ROWS; r += 1) {
    if (board[r][centerCol] === me) score += 8;
  }
  // Horizontal
  for (let r = 0; r < C4_ROWS; r += 1) {
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      score += scoreWindow([board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]], me);
    }
  }
  // Vertical
  for (let c = 0; c < C4_COLS; c += 1) {
    for (let r = 0; r <= C4_ROWS - 4; r += 1) {
      score += scoreWindow([board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]], me);
    }
  }
  // Diagonals
  for (let r = 0; r <= C4_ROWS - 4; r += 1) {
    for (let c = 0; c <= C4_COLS - 4; c += 1) {
      score += scoreWindow([board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]], me);
      score += scoreWindow([board[r + 3][c], board[r + 2][c + 1], board[r + 1][c + 2], board[r][c + 3]], me);
    }
  }
  return score;
}

const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];

export function chooseBestC4Col(state: C4GameState): number | null {
  const valid = getValidC4Cols(state);
  if (valid.length === 0) return null;

  const me = state.turn;
  const opp: C4Player = me === 0 ? 1 : 0;

  if (state.difficulty === 'easy') {
    // Take immediate win if visible, otherwise random valid column
    for (const c of valid) {
      if (applyC4Move(state, c).winner === me) return c;
    }
    return valid[Math.floor(Math.random() * valid.length)];
  }

  // Immediate win
  for (const c of COL_ORDER) {
    if (!valid.includes(c)) continue;
    if (applyC4Move(state, c).winner === me) return c;
  }
  // Immediate block
  const oppState: C4GameState = { ...state, turn: opp };
  for (const c of COL_ORDER) {
    if (!valid.includes(c)) continue;
    if (applyC4Move(oppState, c).winner === opp) return c;
  }

  if (state.difficulty === 'medium') {
    let bestCol = valid[0];
    let bestScore = -Infinity;
    for (const c of COL_ORDER) {
      if (!valid.includes(c)) continue;
      const next = applyC4Move(state, c);
      const s = evaluateBoard(next.board, me);
      if (s > bestScore) {
        bestScore = s;
        bestCol = c;
      }
    }
    return bestCol;
  }

  // Hard: 2-ply alpha-beta lookahead minimizing opponent's best reply
  let bestCol = valid[0];
  let bestScore = -Infinity;
  for (const c of COL_ORDER) {
    if (!valid.includes(c)) continue;
    const afterMe = applyC4Move(state, c);
    if (afterMe.winner === me) return c;
    const oppCols = getValidC4Cols(afterMe);
    let worstForMe = Infinity;
    if (oppCols.length === 0) {
      worstForMe = 0;
    } else {
      for (const oc of COL_ORDER) {
        if (!oppCols.includes(oc)) continue;
        const afterOpp = applyC4Move(afterMe, oc);
        if (afterOpp.winner === opp) {
          worstForMe = -50000;
          break;
        }
        const s = evaluateBoard(afterOpp.board, me);
        if (s < worstForMe) worstForMe = s;
      }
    }
    if (worstForMe > bestScore) {
      bestScore = worstForMe;
      bestCol = c;
    }
  }
  return bestCol;
}
