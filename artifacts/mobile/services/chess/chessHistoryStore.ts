/**
 * Chess Rematch History Store — persists completed 1v1 matches with verified
 * move lists (`history[]`) and reconstructs any step index for live replay.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createInitialChessState,
  makeChessMove,
  type ChessGameState,
  type ChessTimeControlId,
} from './chessEngine.ts';

export interface ChessHistoryRecord {
  matchId: string;
  playedAt: string;
  timeControl: ChessTimeControlId;
  whiteName: string;
  blackName: string;
  winner: 'w' | 'b' | 'draw';
  endReason: string;
  durationSec: number;
  moveHistory: string[];
  mode: 'online' | 'ai' | 'local';
}

export const CHESS_HISTORY_STORAGE_KEY = 'arya_chess_history_v1';
const MAX_SAVED_CHESS_GAMES = 40;

export async function loadChessHistory(): Promise<ChessHistoryRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(CHESS_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is ChessHistoryRecord =>
        Boolean(r && typeof r.matchId === 'string' && Array.isArray(r.moveHistory)),
    );
  } catch {
    return [];
  }
}

export async function saveChessHistoryRecord(record: ChessHistoryRecord): Promise<ChessHistoryRecord[]> {
  const existing = await loadChessHistory();
  if (existing.some((g) => g.matchId === record.matchId)) {
    return existing;
  }
  const next = [record, ...existing].slice(0, MAX_SAVED_CHESS_GAMES);
  await AsyncStorage.setItem(CHESS_HISTORY_STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  return next;
}

/**
 * Deterministically replay `plyCount` half-moves from an initial board using the
 * real legal move validator in `chessEngine.ts`.
 */
export function replayChessHistoryAtPly(
  moveHistory: readonly string[],
  plyCount: number,
  timeControl: ChessTimeControlId = 'rapid10',
): ChessGameState {
  let state = createInitialChessState(timeControl);
  const clamped = Math.max(0, Math.min(plyCount, moveHistory.length));
  for (let i = 0; i < clamped; i++) {
    const token = moveHistory[i];
    // Parse coordinate notation e.g. e2-e4, g1-f3x, e7-e8=Q
    const m = /^([a-h][1-8])-([a-h][1-8])(?:=([QRBN]))?/i.exec(token);
    if (!m) break;
    const fromC = m[1].charCodeAt(0) - 97;
    const fromR = 8 - Number(m[1][1]);
    const toC = m[2].charCodeAt(0) - 97;
    const toR = 8 - Number(m[2][1]);
    const promo = m[3] ? (m[3].toLowerCase() as 'q' | 'r' | 'b' | 'n') : undefined;
    const step = makeChessMove(state, { r: fromR, c: fromC }, { r: toR, c: toC }, promo);
    if (!step.ok) break;
    state = step.state;
  }
  return state;
}
