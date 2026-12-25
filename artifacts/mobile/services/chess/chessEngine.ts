/**
 * Complete, pure deterministic Chess rules engine (zero external dependencies).
 * Implements:
 *  - Legal moves for P, N, B, R, Q, K (rejecting any move leaving own king in check)
 *  - Castling (K/Q side with full unmoved / empty / non-check path validation)
 *  - En passant capture
 *  - Pawn promotion (Q, R, B, N)
 *  - Check, Checkmate, Stalemate, Insufficient Material draw
 *  - Algebraic-style notation & move history
 *  - Chess clocks, resign, draw offer/accept, and fair Bot move picker
 */

export type ChessColor = 'w' | 'b';
export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type ChessTimeControlId = 'blitz3' | 'blitz5' | 'rapid10' | 'unlimited';

export interface ChessPiece {
  type: ChessPieceType;
  color: ChessColor;
}

export interface SquareCoord {
  r: number; // 0 = rank 8 (top), 7 = rank 1 (bottom)
  c: number; // 0 = file a, 7 = file h
}

export interface ChessMove {
  from: SquareCoord;
  to: SquareCoord;
  promotion?: PromotionPiece;
  isCastle?: 'k' | 'q';
  isEnPassant?: boolean;
  isCapture?: boolean;
  notation: string;
}

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface ChessGameState {
  board: Array<Array<ChessPiece | null>>;
  turn: ChessColor;
  castling: CastlingRights;
  enPassantTarget: SquareCoord | null;
  clocksMs: { w: number | null; b: number | null };
  timeControl: ChessTimeControlId;
  history: string[];
  lastMove: { from: SquareCoord; to: SquareCoord } | null;
  inCheck: boolean;
  phase: 'playing' | 'checkmate' | 'stalemate' | 'draw' | 'resigned' | 'timeout';
  winner: ChessColor | 'draw' | null;
  endReason: string | null;
  drawOfferBy: ChessColor | null;
  seq: number;
}

export const CHESS_TIME_CONTROLS: ReadonlyArray<{
  id: ChessTimeControlId;
  label: string;
  initialMs: number | null;
}> = [
  { id: 'blitz3', label: '3 min', initialMs: 3 * 60_000 },
  { id: 'blitz5', label: '5 min', initialMs: 5 * 60_000 },
  { id: 'rapid10', label: '10 min', initialMs: 10 * 60_000 },
  { id: 'unlimited', label: 'No Clock', initialMs: null },
];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const PIECE_VALUE: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

export function coordToSquare(coord: SquareCoord): string {
  return `${FILES[coord.c]}${8 - coord.r}`;
}

export function oppositeColor(color: ChessColor): ChessColor {
  return color === 'w' ? 'b' : 'w';
}

function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

function cloneBoard(board: Array<Array<ChessPiece | null>>): Array<Array<ChessPiece | null>> {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function createInitialChessState(
  timeControl: ChessTimeControlId = 'rapid10',
): ChessGameState {
  const backRow: ChessPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Array<Array<ChessPiece | null>> = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null),
  );
  for (let c = 0; c < 8; c += 1) {
    board[0][c] = { type: backRow[c], color: 'b' };
    board[1][c] = { type: 'p', color: 'b' };
    board[6][c] = { type: 'p', color: 'w' };
    board[7][c] = { type: backRow[c], color: 'w' };
  }
  const tc = CHESS_TIME_CONTROLS.find((t) => t.id === timeControl) ?? CHESS_TIME_CONTROLS[2];
  return {
    board,
    turn: 'w',
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassantTarget: null,
    clocksMs: { w: tc.initialMs, b: tc.initialMs },
    timeControl,
    history: [],
    lastMove: null,
    inCheck: false,
    phase: 'playing',
    winner: null,
    endReason: null,
    drawOfferBy: null,
    seq: 0,
  };
}

export function findKing(board: Array<Array<ChessPiece | null>>, color: ChessColor): SquareCoord | null {
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) return { r, c };
    }
  }
  return null;
}

export function isSquareAttacked(
  board: Array<Array<ChessPiece | null>>,
  target: SquareCoord,
  byColor: ChessColor,
): boolean {
  const { r, c } = target;

  // Pawns
  const pawnDir = byColor === 'w' ? 1 : -1;
  for (const dc of [-1, 1]) {
    const pr = r + pawnDir;
    const pc = c + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.type === 'p') return true;
    }
  }

  // Knights
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [dr, dc] of knightOffsets) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.type === 'n') return true;
    }
  }

  // Kings
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const kr = r + dr;
      const kc = c + dc;
      if (inBounds(kr, kc)) {
        const p = board[kr][kc];
        if (p && p.color === byColor && p.type === 'k') return true;
      }
    }
  }

  // Orthogonal sliders (R, Q)
  const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  for (const [dr, dc] of ortho) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  // Diagonal sliders (B, Q)
  const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (const [dr, dc] of diag) {
    let nr = r + dr;
    let nc = c + dc;
    while (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) return true;
        break;
      }
      nr += dr;
      nc += dc;
    }
  }

  return false;
}

export function isKingInCheck(board: Array<Array<ChessPiece | null>>, color: ChessColor): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king, oppositeColor(color));
}

function buildNotation(
  piece: ChessPiece,
  from: SquareCoord,
  to: SquareCoord,
  opts: { isCapture?: boolean; isCastle?: 'k' | 'q'; promotion?: PromotionPiece },
): string {
  if (opts.isCastle === 'k') return 'O-O';
  if (opts.isCastle === 'q') return 'O-O-O';
  const piecePrefix = piece.type === 'p' ? (opts.isCapture ? FILES[from.c] : '') : piece.type.toUpperCase();
  const cap = opts.isCapture ? 'x' : '';
  const promo = opts.promotion ? `=${opts.promotion.toUpperCase()}` : '';
  return `${piecePrefix}${cap}${coordToSquare(to)}${promo}`;
}

function applyRawMove(
  board: Array<Array<ChessPiece | null>>,
  move: Pick<ChessMove, 'from' | 'to' | 'promotion' | 'isCastle' | 'isEnPassant'>,
): Array<Array<ChessPiece | null>> {
  const next = cloneBoard(board);
  const piece = next[move.from.r][move.from.c];
  if (!piece) return next;
  next[move.from.r][move.from.c] = null;

  if (move.isEnPassant) {
    next[move.from.r][move.to.c] = null;
  }
  if (move.isCastle === 'k') {
    next[move.from.r][5] = next[move.from.r][7];
    next[move.from.r][7] = null;
  } else if (move.isCastle === 'q') {
    next[move.from.r][3] = next[move.from.r][0];
    next[move.from.r][0] = null;
  }

  next[move.to.r][move.to.c] = move.promotion
    ? { type: move.promotion, color: piece.color }
    : piece;
  return next;
}

export function getLegalMovesForSquare(state: ChessGameState, from: SquareCoord): ChessMove[] {
  if (state.phase !== 'playing' || !inBounds(from.r, from.c)) return [];
  const piece = state.board[from.r][from.c];
  if (!piece || piece.color !== state.turn) return [];

  const pseudo: ChessMove[] = [];
  const color = piece.color;
  const enemy = oppositeColor(color);

  const pushIfLegal = (move: Omit<ChessMove, 'notation'>) => {
    const testBoard = applyRawMove(state.board, move);
    if (!isKingInCheck(testBoard, color)) {
      pseudo.push({
        ...move,
        notation: buildNotation(piece, move.from, move.to, move),
      });
    }
  };

  if (piece.type === 'p') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    const promoRow = color === 'w' ? 0 : 7;

    const r1 = from.r + dir;
    if (inBounds(r1, from.c) && !state.board[r1][from.c]) {
      if (r1 === promoRow) {
        for (const promotion of ['q', 'r', 'b', 'n'] as PromotionPiece[]) {
          pushIfLegal({ from, to: { r: r1, c: from.c }, promotion });
        }
      } else {
        pushIfLegal({ from, to: { r: r1, c: from.c } });
        const r2 = from.r + dir * 2;
        if (from.r === startRow && !state.board[r2][from.c]) {
          pushIfLegal({ from, to: { r: r2, c: from.c } });
        }
      }
    }

    for (const dc of [-1, 1]) {
      const nc = from.c + dc;
      if (!inBounds(r1, nc)) continue;
      const target = state.board[r1][nc];
      if (target && target.color === enemy) {
        if (r1 === promoRow) {
          for (const promotion of ['q', 'r', 'b', 'n'] as PromotionPiece[]) {
            pushIfLegal({ from, to: { r: r1, c: nc }, isCapture: true, promotion });
          }
        } else {
          pushIfLegal({ from, to: { r: r1, c: nc }, isCapture: true });
        }
      } else if (
        state.enPassantTarget &&
        state.enPassantTarget.r === r1 &&
        state.enPassantTarget.c === nc
      ) {
        pushIfLegal({ from, to: { r: r1, c: nc }, isCapture: true, isEnPassant: true });
      }
    }
  } else if (piece.type === 'n') {
    const offsets = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of offsets) {
      const nr = from.r + dr;
      const nc = from.c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = state.board[nr][nc];
      if (!target || target.color === enemy) {
        pushIfLegal({ from, to: { r: nr, c: nc }, isCapture: Boolean(target) });
      }
    }
  } else if (piece.type === 'b' || piece.type === 'r' || piece.type === 'q') {
    const dirs: Array<[number, number]> = [];
    if (piece.type === 'b' || piece.type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    if (piece.type === 'r' || piece.type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    for (const [dr, dc] of dirs) {
      let nr = from.r + dr;
      let nc = from.c + dc;
      while (inBounds(nr, nc)) {
        const target = state.board[nr][nc];
        if (!target) {
          pushIfLegal({ from, to: { r: nr, c: nc } });
        } else {
          if (target.color === enemy) {
            pushIfLegal({ from, to: { r: nr, c: nc }, isCapture: true });
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  } else if (piece.type === 'k') {
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const nr = from.r + dr;
        const nc = from.c + dc;
        if (!inBounds(nr, nc)) continue;
        const target = state.board[nr][nc];
        if (!target || target.color === enemy) {
          pushIfLegal({ from, to: { r: nr, c: nc }, isCapture: Boolean(target) });
        }
      }
    }
    // Castling
    const homeRow = color === 'w' ? 7 : 0;
    const canK = color === 'w' ? state.castling.wK : state.castling.bK;
    const canQ = color === 'w' ? state.castling.wQ : state.castling.bQ;
    if (from.r === homeRow && from.c === 4 && !isKingInCheck(state.board, color)) {
      if (
        canK &&
        !state.board[homeRow][5] &&
        !state.board[homeRow][6] &&
        state.board[homeRow][7]?.type === 'r' &&
        state.board[homeRow][7]?.color === color &&
        !isSquareAttacked(state.board, { r: homeRow, c: 5 }, enemy) &&
        !isSquareAttacked(state.board, { r: homeRow, c: 6 }, enemy)
      ) {
        pushIfLegal({ from, to: { r: homeRow, c: 6 }, isCastle: 'k' });
      }
      if (
        canQ &&
        !state.board[homeRow][3] &&
        !state.board[homeRow][2] &&
        !state.board[homeRow][1] &&
        state.board[homeRow][0]?.type === 'r' &&
        state.board[homeRow][0]?.color === color &&
        !isSquareAttacked(state.board, { r: homeRow, c: 3 }, enemy) &&
        !isSquareAttacked(state.board, { r: homeRow, c: 2 }, enemy)
      ) {
        pushIfLegal({ from, to: { r: homeRow, c: 2 }, isCastle: 'q' });
      }
    }
  }

  return pseudo;
}

export function getAllLegalMoves(state: ChessGameState): ChessMove[] {
  const moves: ChessMove[] = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const p = state.board[r][c];
      if (p && p.color === state.turn) {
        moves.push(...getLegalMovesForSquare(state, { r, c }));
      }
    }
  }
  return moves;
}

function isInsufficientMaterial(board: Array<Array<ChessPiece | null>>): boolean {
  const pieces: ChessPiece[] = [];
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const p = board[r][c];
      if (p && p.type !== 'k') pieces.push(p);
    }
  }
  if (pieces.length === 0) return true;
  if (pieces.length === 1 && (pieces[0].type === 'n' || pieces[0].type === 'b')) return true;
  return false;
}

export function makeChessMove(
  state: ChessGameState,
  from: SquareCoord,
  to: SquareCoord,
  promotion?: PromotionPiece,
): { ok: true; state: ChessGameState; move: ChessMove } | { ok: false; error: string } {
  if (state.phase !== 'playing') {
    return { ok: false, error: 'Game has already ended.' };
  }
  const legal = getLegalMovesForSquare(state, from);
  const matching = legal.find(
    (m) =>
      m.to.r === to.r &&
      m.to.c === to.c &&
      (m.promotion === undefined || m.promotion === (promotion ?? 'q')),
  );
  if (!matching) {
    return { ok: false, error: 'Illegal move.' };
  }

  const piece = state.board[from.r][from.c]!;
  const nextBoard = applyRawMove(state.board, matching);
  const nextTurn = oppositeColor(state.turn);

  const nextCastling: CastlingRights = { ...state.castling };
  if (piece.type === 'k') {
    if (piece.color === 'w') { nextCastling.wK = false; nextCastling.wQ = false; }
    else { nextCastling.bK = false; nextCastling.bQ = false; }
  }
  if (piece.type === 'r') {
    if (from.r === 7 && from.c === 0) nextCastling.wQ = false;
    if (from.r === 7 && from.c === 7) nextCastling.wK = false;
    if (from.r === 0 && from.c === 0) nextCastling.bQ = false;
    if (from.r === 0 && from.c === 7) nextCastling.bK = false;
  }
  if (to.r === 7 && to.c === 0) nextCastling.wQ = false;
  if (to.r === 7 && to.c === 7) nextCastling.wK = false;
  if (to.r === 0 && to.c === 0) nextCastling.bQ = false;
  if (to.r === 0 && to.c === 7) nextCastling.bK = false;

  const enPassantTarget: SquareCoord | null =
    piece.type === 'p' && Math.abs(to.r - from.r) === 2
      ? { r: (from.r + to.r) / 2, c: from.c }
      : null;

  const inCheck = isKingInCheck(nextBoard, nextTurn);
  const nextBase: ChessGameState = {
    ...state,
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassantTarget,
    lastMove: { from, to },
    inCheck,
    drawOfferBy: null,
    seq: state.seq + 1,
  };

  const nextMoves = getAllLegalMoves(nextBase);
  let phase: ChessGameState['phase'] = 'playing';
  let winner: ChessColor | 'draw' | null = null;
  let endReason: string | null = null;
  let notation = matching.notation;

  if (nextMoves.length === 0) {
    if (inCheck) {
      phase = 'checkmate';
      winner = state.turn;
      endReason = 'Checkmate';
      notation += '#';
    } else {
      phase = 'stalemate';
      winner = 'draw';
      endReason = 'Stalemate';
    }
  } else if (isInsufficientMaterial(nextBoard)) {
    phase = 'draw';
    winner = 'draw';
    endReason = 'Insufficient material';
  } else if (inCheck) {
    notation += '+';
  }

  return {
    ok: true,
    move: { ...matching, notation },
    state: {
      ...nextBase,
      history: [...state.history, notation],
      phase,
      winner,
      endReason,
    },
  };
}

export function resignChessGame(state: ChessGameState, color: ChessColor): ChessGameState {
  if (state.phase !== 'playing') return state;
  return {
    ...state,
    phase: 'resigned',
    winner: oppositeColor(color),
    endReason: `${color === 'w' ? 'White' : 'Black'} resigned`,
    drawOfferBy: null,
    seq: state.seq + 1,
  };
}

export function offerChessDraw(state: ChessGameState, color: ChessColor): ChessGameState {
  if (state.phase !== 'playing') return state;
  return { ...state, drawOfferBy: color, seq: state.seq + 1 };
}

export function respondChessDraw(state: ChessGameState, accept: boolean): ChessGameState {
  if (state.phase !== 'playing' || !state.drawOfferBy) return state;
  if (!accept) return { ...state, drawOfferBy: null, seq: state.seq + 1 };
  return {
    ...state,
    phase: 'draw',
    winner: 'draw',
    endReason: 'Draw agreed',
    drawOfferBy: null,
    seq: state.seq + 1,
  };
}

export function timeoutChessClock(state: ChessGameState, color: ChessColor): ChessGameState {
  if (state.phase !== 'playing') return state;
  return {
    ...state,
    clocksMs: { ...state.clocksMs, [color]: 0 },
    phase: 'timeout',
    winner: oppositeColor(color),
    endReason: `${color === 'w' ? 'White' : 'Black'} ran out of time`,
    seq: state.seq + 1,
  };
}

/** Fair bot picker using strictly legal moves and material/check evaluation. */
export function pickChessBotMove(state: ChessGameState): ChessMove | null {
  const moves = getAllLegalMoves(state);
  if (moves.length === 0) return null;

  let bestScore = -Infinity;
  let bestMoves: ChessMove[] = [];
  for (const m of moves) {
    const res = makeChessMove(state, m.from, m.to, m.promotion);
    if (!res.ok) continue;
    const ns = res.state;
    let score = 0;
    if (ns.phase === 'checkmate') score = 100_000;
    else {
      for (let r = 0; r < 8; r += 1) {
        for (let c = 0; c < 8; c += 1) {
          const p = ns.board[r][c];
          if (!p) continue;
          const val = PIECE_VALUE[p.type] + (r >= 2 && r <= 5 && c >= 2 && c <= 5 ? 12 : 0);
          score += p.color === state.turn ? val : -val;
        }
      }
      if (ns.inCheck) score += 45;
      score += Math.random() * 14;
    }
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [m];
    } else if (score === bestScore) {
      bestMoves.push(m);
    }
  }
  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? moves[0];
}
