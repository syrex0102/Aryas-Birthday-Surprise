import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  isTournamentGameType,
  recordActiveTournamentAutoResult,
} from '../tournaments/tournamentEngine.ts';

export type ArcadeGameId =
  | 'carrom'
  | 'ludo'
  | 'snakes'
  | 'rope'
  | 'dots'
  | 'connect4'
  | 'cardmatch'
  | 'tictactoe'
  | 'airhockey'
  | 'chess';
export type ArcadeWinnerKey = 'anup' | 'arya' | 'bot' | 'draw';

export interface PerGameWinStats {
  anup: number;
  arya: number;
  bot: number;
  draws: number;
  totalMatches: number;
}

export interface ArcadeStatsSnapshot {
  carrom: PerGameWinStats;
  ludo: PerGameWinStats;
  snakes: PerGameWinStats;
  rope: PerGameWinStats;
  dots: PerGameWinStats;
  connect4: PerGameWinStats;
  cardmatch: PerGameWinStats;
  tictactoe: PerGameWinStats;
  airhockey: PerGameWinStats;
  chess: PerGameWinStats;
  currentStreak: { winner: 'anup' | 'arya' | null; count: number };
}

const STORAGE_KEY = 'arya_arcade_stats_v2';
const GAME_IDS: ArcadeGameId[] = [
  'carrom',
  'ludo',
  'snakes',
  'rope',
  'dots',
  'connect4',
  'cardmatch',
  'tictactoe',
  'airhockey',
  'chess',
];

const EMPTY_GAME = (): PerGameWinStats => ({
  anup: 0,
  arya: 0,
  bot: 0,
  draws: 0,
  totalMatches: 0,
});

export function createEmptyArcadeStats(): ArcadeStatsSnapshot {
  return {
    carrom: EMPTY_GAME(),
    ludo: EMPTY_GAME(),
    snakes: EMPTY_GAME(),
    rope: EMPTY_GAME(),
    dots: EMPTY_GAME(),
    connect4: EMPTY_GAME(),
    cardmatch: EMPTY_GAME(),
    tictactoe: EMPTY_GAME(),
    airhockey: EMPTY_GAME(),
    chess: EMPTY_GAME(),
    currentStreak: { winner: null, count: 0 },
  };
}

export function applyMatchResult(
  prev: ArcadeStatsSnapshot,
  game: ArcadeGameId,
  winner: ArcadeWinnerKey,
): ArcadeStatsSnapshot {
  const g = { ...prev[game] };
  g.totalMatches += 1;
  if (winner === 'anup') g.anup += 1;
  else if (winner === 'arya') g.arya += 1;
  else if (winner === 'bot') g.bot += 1;
  else g.draws += 1;

  let currentStreak = prev.currentStreak;
  if (winner === 'anup' || winner === 'arya') {
    currentStreak =
      prev.currentStreak.winner === winner
        ? { winner, count: prev.currentStreak.count + 1 }
        : { winner, count: 1 };
  }

  return {
    ...prev,
    [game]: g,
    currentStreak,
  };
}

export function getOverallTotals(stats: ArcadeStatsSnapshot): {
  anup: number;
  arya: number;
  bot: number;
  totalMatches: number;
} {
  let anup = 0;
  let arya = 0;
  let bot = 0;
  let totalMatches = 0;
  for (const id of GAME_IDS) {
    anup += stats[id].anup;
    arya += stats[id].arya;
    bot += stats[id].bot;
    totalMatches += stats[id].totalMatches;
  }
  return { anup, arya, bot, totalMatches };
}

export async function loadArcadeStats(): Promise<ArcadeStatsSnapshot> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyArcadeStats();
    const parsed = JSON.parse(raw) as Partial<ArcadeStatsSnapshot>;
    return {
      carrom: { ...EMPTY_GAME(), ...(parsed.carrom ?? {}) },
      ludo: { ...EMPTY_GAME(), ...(parsed.ludo ?? {}) },
      snakes: { ...EMPTY_GAME(), ...(parsed.snakes ?? {}) },
      rope: { ...EMPTY_GAME(), ...(parsed.rope ?? {}) },
      dots: { ...EMPTY_GAME(), ...(parsed.dots ?? {}) },
      connect4: { ...EMPTY_GAME(), ...(parsed.connect4 ?? {}) },
      cardmatch: { ...EMPTY_GAME(), ...(parsed.cardmatch ?? {}) },
      tictactoe: { ...EMPTY_GAME(), ...(parsed.tictactoe ?? {}) },
      airhockey: { ...EMPTY_GAME(), ...(parsed.airhockey ?? {}) },
      chess: { ...EMPTY_GAME(), ...(parsed.chess ?? {}) },
      currentStreak: parsed.currentStreak ?? { winner: null, count: 0 },
    };
  } catch {
    return createEmptyArcadeStats();
  }
}

export async function recordArcadeMatchWin(
  game: ArcadeGameId,
  winner: ArcadeWinnerKey,
): Promise<ArcadeStatsSnapshot> {
  const current = await loadArcadeStats();
  const next = applyMatchResult(current, game, winner);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  if ((winner === 'anup' || winner === 'arya' || winner === 'draw') && isTournamentGameType(game)) {
    void recordActiveTournamentAutoResult(game, winner).catch(() => undefined);
  }
  return next;
}

export async function resetArcadeStats(): Promise<ArcadeStatsSnapshot> {
  const empty = createEmptyArcadeStats();
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(empty)).catch(() => undefined);
  return empty;
}
