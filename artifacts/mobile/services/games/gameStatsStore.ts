import AsyncStorage from '@react-native-async-storage/async-storage';

export type ArcadeGameId = 'carrom' | 'ludo' | 'snakes' | 'rope' | 'dots';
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
  currentStreak: { winner: 'anup' | 'arya' | null; count: number };
}

const STORAGE_KEY = 'arya_arcade_stats_v1';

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
  return {
    anup: stats.carrom.anup + stats.ludo.anup + stats.snakes.anup + stats.rope.anup + stats.dots.anup,
    arya: stats.carrom.arya + stats.ludo.arya + stats.snakes.arya + stats.rope.arya + stats.dots.arya,
    bot: stats.carrom.bot + stats.ludo.bot + stats.snakes.bot + stats.rope.bot + stats.dots.bot,
    totalMatches:
      stats.carrom.totalMatches +
      stats.ludo.totalMatches +
      stats.snakes.totalMatches +
      stats.rope.totalMatches +
      stats.dots.totalMatches,
  };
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
  return next;
}
