/**
 * Stage 8: Unified Collection Catalog & Milestone Engine.
 * Extends the existing Carrom equipment store (`carromEquipment.ts`) without
 * creating a duplicate inventory database. All cosmetics are purely visual (zero pay-to-win).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getOverallTotals, type ArcadeStatsSnapshot } from '../games/gameStatsStore.ts';
import type { TournamentRecord } from '../tournaments/tournamentEngine.ts';

export type CollectionCategory = 'airhockey' | 'chess' | 'frames';

export interface AirHockeyThemeDef {
  id: string;
  name: string;
  tableColors: [string, string];
  malletAnup: string;
  malletArya: string;
  puckColor: string;
  unlockRequirement: string;
  minMatches: number;
}

export interface ChessThemeDef {
  id: string;
  name: string;
  lightSquare: string;
  darkSquare: string;
  accent: string;
  unlockRequirement: string;
  minMatches: number;
}

export interface ChessPieceStyleDef {
  id: string;
  name: string;
  whiteColor: string;
  blackColor: string;
  unlockRequirement: string;
  minMatches: number;
}

export interface ProfileFrameDef {
  id: string;
  name: string;
  ringColors: [string, string];
  unlockRequirement: string;
  condition: 'always' | 'matches_5' | 'matches_15' | 'streak_3' | 'tournament_win';
}

export interface CollectionState {
  equippedAirHockeyThemeId: string;
  equippedChessThemeId: string;
  equippedChessPieceStyleId?: string;
  equippedFrameId: string;
  updatedAt: string;
}

export interface PlayerProgressSummary {
  level: number;
  xp: number;
  xpIntoLevel: number;
  xpPerLevel: number;
  totalMatches: number;
  tournamentsWon: number;
}

export const COLLECTION_STORAGE_KEY = 'arya_collection_v1';

export const AIR_HOCKEY_THEMES: AirHockeyThemeDef[] = [
  {
    id: 'neon_ice',
    name: 'Neon Ice',
    tableColors: ['#0B2A4A', '#07182B'],
    malletAnup: '#FF4B9E',
    malletArya: '#F5C451',
    puckColor: '#FFFFFF',
    unlockRequirement: 'Unlocked by default',
    minMatches: 0,
  },
  {
    id: 'rose_rink',
    name: 'Velvet Rose',
    tableColors: ['#3B0E2E', '#1E0618'],
    malletAnup: '#F472B6',
    malletArya: '#FDE68A',
    puckColor: '#FFF1F2',
    unlockRequirement: 'Play 3 matches together',
    minMatches: 3,
  },
  {
    id: 'emerald_glow',
    name: 'Emerald Frost',
    tableColors: ['#064E3B', '#022C22'],
    malletAnup: '#34D399',
    malletArya: '#FBBF24',
    puckColor: '#ECFDF5',
    unlockRequirement: 'Play 10 matches together',
    minMatches: 10,
  },
];

export const CHESS_THEMES: ChessThemeDef[] = [
  {
    id: 'royal_walnut',
    name: 'Royal Walnut',
    lightSquare: '#F0D9B5',
    darkSquare: '#B58863',
    accent: '#D4AF37',
    unlockRequirement: 'Unlocked by default',
    minMatches: 0,
  },
  {
    id: 'amethyst_marble',
    name: 'Amethyst Marble',
    lightSquare: '#EDE9FE',
    darkSquare: '#6D28D9',
    accent: '#F472B6',
    unlockRequirement: 'Play 3 matches together',
    minMatches: 3,
  },
  {
    id: 'midnight_emerald',
    name: 'Tournament Emerald',
    lightSquare: '#EEEED2',
    darkSquare: '#769656',
    accent: '#FACC15',
    unlockRequirement: 'Play 10 matches together',
    minMatches: 10,
  },
];

export const CHESS_PIECE_STYLES: ChessPieceStyleDef[] = [
  {
    id: 'classic_pieces',
    name: 'Classic Ivory',
    whiteColor: '#FFFFFF',
    blackColor: '#1A120B',
    unlockRequirement: 'Unlocked by default',
    minMatches: 0,
  },
  {
    id: 'royal_gold_pieces',
    name: 'Royal Gold & Onyx',
    whiteColor: '#FDE68A',
    blackColor: '#0F172A',
    unlockRequirement: 'Play 3 matches together',
    minMatches: 3,
  },
  {
    id: 'ivory_rose_pieces',
    name: 'Rose & Plum',
    whiteColor: '#FCE7F3',
    blackColor: '#4A044E',
    unlockRequirement: 'Play 10 matches together',
    minMatches: 10,
  },
];

export const PROFILE_FRAMES: ProfileFrameDef[] = [
  {
    id: 'classic_rose',
    name: 'Rose Gold',
    ringColors: ['#FF4B9E', '#9333EA'],
    unlockRequirement: 'Unlocked by default',
    condition: 'always',
  },
  {
    id: 'starlight_duo',
    name: 'Starlight Duo',
    ringColors: ['#38BDF8', '#A78BFA'],
    unlockRequirement: 'Finish 5 matches together',
    condition: 'matches_5',
  },
  {
    id: 'hot_streak',
    name: 'Hot Streak',
    ringColors: ['#F97316', '#FACC15'],
    unlockRequirement: 'Reach a 3-win streak',
    condition: 'streak_3',
  },
  {
    id: 'champion_crown',
    name: 'Series Crown',
    ringColors: ['#FDE68A', '#D97706'],
    unlockRequirement: 'Complete any 1v1 tournament',
    condition: 'tournament_win',
  },
  {
    id: 'forever_gold',
    name: 'Forever Legends',
    ringColors: ['#F472B6', '#FDE68A'],
    unlockRequirement: 'Finish 15 matches together',
    condition: 'matches_15',
  },
];

export function createDefaultCollectionState(): CollectionState {
  return {
    equippedAirHockeyThemeId: AIR_HOCKEY_THEMES[0].id,
    equippedChessThemeId: CHESS_THEMES[0].id,
    equippedChessPieceStyleId: CHESS_PIECE_STYLES[0].id,
    equippedFrameId: PROFILE_FRAMES[0].id,
    updatedAt: new Date().toISOString(),
  };
}

export function isAirHockeyThemeUnlocked(def: AirHockeyThemeDef, totalMatches: number): boolean {
  return totalMatches >= def.minMatches;
}

export function isChessThemeUnlocked(def: ChessThemeDef, totalMatches: number): boolean {
  return totalMatches >= def.minMatches;
}

export function isFrameUnlocked(
  frame: ProfileFrameDef,
  stats: ArcadeStatsSnapshot,
  tournaments: TournamentRecord[],
): boolean {
  const totals = getOverallTotals(stats);
  const completedCups = tournaments.filter((t) => t.status === 'completed').length;
  switch (frame.condition) {
    case 'always':
      return true;
    case 'matches_5':
      return totals.totalMatches >= 5;
    case 'matches_15':
      return totals.totalMatches >= 15;
    case 'streak_3':
      return stats.currentStreak.count >= 3;
    case 'tournament_win':
      return completedCups >= 1;
  }
}

export function computePlayerProgress(
  stats: ArcadeStatsSnapshot,
  tournaments: TournamentRecord[],
): PlayerProgressSummary {
  const totals = getOverallTotals(stats);
  const tournamentsWon = tournaments.filter((t) => t.status === 'completed').length;
  const xp = totals.totalMatches * 50 + tournamentsWon * 150;
  const xpPerLevel = 250;
  const level = Math.floor(xp / xpPerLevel) + 1;
  return {
    level,
    xp,
    xpIntoLevel: xp % xpPerLevel,
    xpPerLevel,
    totalMatches: totals.totalMatches,
    tournamentsWon,
  };
}

export function resolveFrame(id: string | undefined): ProfileFrameDef {
  return PROFILE_FRAMES.find((f) => f.id === id) ?? PROFILE_FRAMES[0];
}

export function sanitizeCollectionState(raw: unknown): CollectionState {
  const def = createDefaultCollectionState();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<CollectionState>;
  return {
    equippedAirHockeyThemeId: AIR_HOCKEY_THEMES.some((t) => t.id === r.equippedAirHockeyThemeId)
      ? (r.equippedAirHockeyThemeId as string)
      : def.equippedAirHockeyThemeId,
    equippedChessThemeId: CHESS_THEMES.some((t) => t.id === r.equippedChessThemeId)
      ? (r.equippedChessThemeId as string)
      : def.equippedChessThemeId,
    equippedChessPieceStyleId: CHESS_PIECE_STYLES.some((p) => p.id === r.equippedChessPieceStyleId)
      ? (r.equippedChessPieceStyleId as string)
      : def.equippedChessPieceStyleId,
    equippedFrameId: PROFILE_FRAMES.some((f) => f.id === r.equippedFrameId)
      ? (r.equippedFrameId as string)
      : def.equippedFrameId,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : def.updatedAt,
  };
}

export async function loadCollectionState(): Promise<CollectionState> {
  try {
    const raw = await AsyncStorage.getItem(COLLECTION_STORAGE_KEY);
    if (!raw) return createDefaultCollectionState();
    return sanitizeCollectionState(JSON.parse(raw));
  } catch {
    return createDefaultCollectionState();
  }
}

export async function saveCollectionState(state: CollectionState): Promise<void> {
  await AsyncStorage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
}
