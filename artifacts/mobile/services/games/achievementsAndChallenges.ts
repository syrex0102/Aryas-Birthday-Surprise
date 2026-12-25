/**
 * Real, deterministic Achievement Collection & Daily Two-Player Challenge engine.
 * Computes unlocks solely from genuine user activity (matches, tournaments,
 * milestones, bucket list, scrapbooks, chess history, music minutes).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { MusicListeningStats } from '../audio/AudioPlaybackFeatures.ts';
import { getOverallTotals, type ArcadeStatsSnapshot } from './gameStatsStore.ts';
import { getUtcDailyKey, type TournamentRecord } from '../tournaments/tournamentEngine.ts';
import type { BucketItem, JourneyMilestone, ScrapbookPage } from '../features/twoPersonStore.ts';

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  category: 'Games' | 'Tournaments' | 'Memories' | 'Melody';
  target: number;
  icon: string;
}

export interface AchievementProgress extends AchievementDef {
  current: number;
  unlocked: boolean;
}

export interface DailyChallengeDef {
  dayKey: string;
  id: string;
  title: string;
  description: string;
  gameOrRoute: 'carrom' | 'airhockey' | 'chess' | 'bucket' | 'melody';
  routePath: string;
  ctaLabel: string;
}

export interface DailyChallengeState {
  dayKey: string;
  disabled: boolean;
  skippedDayKeys: string[];
  anupCompletedDayKeys: string[];
  aryaCompletedDayKeys: string[];
}

export const DAILY_CHALLENGE_STORAGE_KEY = 'arya_daily_challenge_v1';

export const ACHIEVEMENTS_CATALOG: readonly AchievementDef[] = [
  {
    id: 'first_match',
    title: 'First Spark',
    description: 'Finish your first 1v1 match together.',
    category: 'Games',
    target: 1,
    icon: 'sparkles',
  },
  {
    id: 'rivalry_10',
    title: 'friendly Rivals',
    description: 'Play 10 matches together across all games.',
    category: 'Games',
    target: 10,
    icon: 'flame',
  },
  {
    id: 'carrom_striker',
    title: 'Carrom Queen Hunter',
    description: 'Finish 5 Carrom matches together.',
    category: 'Games',
    target: 5,
    icon: 'disc',
  },
  {
    id: 'chess_tactician',
    title: 'Grandmaster Duo',
    description: 'Finish 3 Chess matches together.',
    category: 'Games',
    target: 3,
    icon: 'shield',
  },
  {
    id: 'airhockey_duelist',
    title: 'Rink Lightning',
    description: 'Finish 3 Air Hockey matches together.',
    category: 'Games',
    target: 3,
    icon: 'flash',
  },
  {
    id: 'series_champion',
    title: 'Series Sovereign',
    description: 'Complete your first Best-of-3 or Best-of-5 1v1 tournament.',
    category: 'Tournaments',
    target: 1,
    icon: 'trophy',
  },
  {
    id: 'win_streak_3',
    title: 'Unstoppable Three',
    description: 'Reach a 3-win streak in Head-to-Head play.',
    category: 'Tournaments',
    target: 3,
    icon: 'ribbon',
  },
  {
    id: 'story_keeper',
    title: 'Story Keepers',
    description: 'Save 3 Journey Timeline milestones or Scrapbook pages.',
    category: 'Memories',
    target: 3,
    icon: 'book',
  },
  {
    id: 'bucket_dreamer',
    title: 'Dream Chasers',
    description: 'Complete a shared Bucket List goal together.',
    category: 'Memories',
    target: 1,
    icon: 'checkmark-circle',
  },
  {
    id: 'melody_20m',
    title: 'Midnight Duet',
    description: 'Listen to 20 minutes of shared music together.',
    category: 'Melody',
    target: 20,
    icon: 'musical-notes',
  },
];

export function evaluateAchievements(params: {
  stats: ArcadeStatsSnapshot;
  tournaments: TournamentRecord[];
  milestones: JourneyMilestone[];
  scrapbooks: ScrapbookPage[];
  bucketItems: BucketItem[];
  musicStats?: MusicListeningStats;
}): AchievementProgress[] {
  const totals = getOverallTotals(params.stats);
  const completedCups = params.tournaments.filter((t) => t.status === 'completed').length;
  const carromCount = params.stats.carrom.totalMatches;
  const chessCount = params.stats.chess.totalMatches;
  const airCount = params.stats.airhockey.totalMatches;
  const storyCount = params.milestones.length + params.scrapbooks.length;
  const bucketDone = params.bucketItems.filter((b) => b.status === 'completed').length;
  const musicMins = Math.floor((params.musicStats?.totalListeningSec ?? 0) / 60);

  const values: Record<string, number> = {
    first_match: totals.totalMatches,
    rivalry_10: totals.totalMatches,
    carrom_striker: carromCount,
    chess_tactician: chessCount,
    airhockey_duelist: airCount,
    series_champion: completedCups,
    win_streak_3: params.stats.currentStreak.count,
    story_keeper: storyCount,
    bucket_dreamer: bucketDone,
    melody_20m: musicMins,
  };

  return ACHIEVEMENTS_CATALOG.map((def) => {
    const raw = Math.max(0, values[def.id] ?? 0);
    return {
      ...def,
      title: def.id === 'rivalry_10' ? 'Friendly Rivals' : def.title,
      current: Math.min(raw, def.target),
      unlocked: raw >= def.target,
    };
  });
}

const DAILY_POOL: readonly Omit<DailyChallengeDef, 'dayKey'>[] = [
  {
    id: 'carrom_match',
    title: 'Carrom Board Duel',
    description: 'Play one clean match of Classic or Disc Pool Carrom today.',
    gameOrRoute: 'carrom',
    routePath: '/carrom',
    ctaLabel: 'Open Carrom',
  },
  {
    id: 'chess_match',
    title: 'Two-Player Checkmate',
    description: 'Challenge each other to a 5+ min Rapid Chess match.',
    gameOrRoute: 'chess',
    routePath: '/chess',
    ctaLabel: 'Open Chess',
  },
  {
    id: 'airhockey_match',
    title: 'Fast Rink Duel',
    description: 'First to 5 goals wins in private 1v1 Air Hockey.',
    gameOrRoute: 'airhockey',
    routePath: '/airhockey',
    ctaLabel: 'Open Air Hockey',
  },
  {
    id: 'bucket_check',
    title: 'Our Next Dream',
    description: 'Add a new dream or check off one goal in Our Bucket List.',
    gameOrRoute: 'bucket',
    routePath: '/bucket-list',
    ctaLabel: 'Open Bucket List',
  },
  {
    id: 'melody_sync',
    title: 'Listen Together',
    description: 'Turn on Pair Sync and enjoy one full song together in Melody.',
    gameOrRoute: 'melody',
    routePath: '/(tabs)/melody',
    ctaLabel: 'Open Melody',
  },
];

export function getDailyChallengeForDate(date = new Date()): DailyChallengeDef {
  const dayKey = getUtcDailyKey(date);
  let hash = 0;
  for (let i = 0; i < dayKey.length; i++) {
    hash = (hash * 31 + dayKey.charCodeAt(i)) >>> 0;
  }
  const picked = DAILY_POOL[hash % DAILY_POOL.length];
  return { ...picked, dayKey };
}

export function createDefaultDailyChallengeState(date = new Date()): DailyChallengeState {
  return {
    dayKey: getUtcDailyKey(date),
    disabled: false,
    skippedDayKeys: [],
    anupCompletedDayKeys: [],
    aryaCompletedDayKeys: [],
  };
}

export async function loadDailyChallengeState(): Promise<DailyChallengeState> {
  try {
    const raw = await AsyncStorage.getItem(DAILY_CHALLENGE_STORAGE_KEY);
    if (!raw) return createDefaultDailyChallengeState();
    const parsed = JSON.parse(raw) as Partial<DailyChallengeState>;
    return {
      dayKey: typeof parsed.dayKey === 'string' ? parsed.dayKey : getUtcDailyKey(),
      disabled: Boolean(parsed.disabled),
      skippedDayKeys: Array.isArray(parsed.skippedDayKeys) ? parsed.skippedDayKeys.slice(-14) : [],
      anupCompletedDayKeys: Array.isArray(parsed.anupCompletedDayKeys) ? parsed.anupCompletedDayKeys.slice(-14) : [],
      aryaCompletedDayKeys: Array.isArray(parsed.aryaCompletedDayKeys) ? parsed.aryaCompletedDayKeys.slice(-14) : [],
    };
  } catch {
    return createDefaultDailyChallengeState();
  }
}

export async function saveDailyChallengeState(state: DailyChallengeState): Promise<void> {
  await AsyncStorage.setItem(DAILY_CHALLENGE_STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
}
