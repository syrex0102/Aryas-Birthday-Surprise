/**
 * Stage 7: Strictly 1v1 Private Tournament Engine (Anup vs Arya).
 * Supports ALL 10 playable games in Best-of-3 / Best-of-5 series,
 * with Daily / Weekly / Custom UTC period boundaries and idempotent match recording.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const TOURNAMENT_GAME_IDS = [
  'carrom',
  'airhockey',
  'chess',
  'ludo',
  'snakes',
  'connect4',
  'cardmatch',
  'tictactoe',
  'rope',
  'dots',
] as const;

export type TournamentGameType = (typeof TOURNAMENT_GAME_IDS)[number];
export type TournamentFormat = 'bo3' | 'bo5';
export type TournamentCadence = 'custom' | 'daily' | 'weekly';
export type TournamentStatus = 'active' | 'completed' | 'cancelled';
export type TournamentPlayer = 'anup' | 'arya';
export type TournamentMatchOutcome = 'anup' | 'arya' | 'draw';

export function isTournamentGameType(value: unknown): value is TournamentGameType {
  return typeof value === 'string' && (TOURNAMENT_GAME_IDS as readonly string[]).includes(value);
}

export interface TournamentMatchRecord {
  matchId: string;
  gameNumber: number;
  outcome: TournamentMatchOutcome;
  note?: string;
  reason?: 'normal' | 'resign' | 'timeout' | 'abandoned';
  recordedAt: string;
  recordedBy: TournamentPlayer;
}

export interface TournamentRecord {
  id: string;
  title: string;
  gameType: TournamentGameType;
  format: TournamentFormat;
  cadence: TournamentCadence;
  /** Explicit UTC boundary key: YYYY-MM-DD (daily), YYYY-Www (weekly), or custom-<id> */
  periodKey: string;
  status: TournamentStatus;
  targetWins: 2 | 3;
  anupWins: number;
  aryaWins: number;
  draws: number;
  winner: TournamentPlayer | null;
  matches: TournamentMatchRecord[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface TournamentStandings {
  totalCompleted: number;
  anupChampionships: number;
  aryaChampionships: number;
  anupPoints: number;
  aryaPoints: number;
  byGame: Record<TournamentGameType, { anup: number; arya: number; played: number }>;
}

export interface TournamentTrophy {
  id: string;
  title: string;
  subtitle: string;
  icon: 'trophy' | 'flame' | 'medal' | 'star' | 'ribbon';
  unlocked: boolean;
  holder: 'anup' | 'arya' | 'shared' | null;
}

export const TOURNAMENT_STORAGE_KEY = 'arya_tournaments_v1';

export const TOURNAMENT_GAMES: ReadonlyArray<{
  id: TournamentGameType;
  label: string;
  route: string;
  color: string;
  icon:
    | 'disc-outline'
    | 'flash-outline'
    | 'shield-outline'
    | 'grid-outline'
    | 'trending-up-outline'
    | 'apps-outline'
    | 'layers-outline'
    | 'close-circle-outline'
    | 'fitness-outline'
    | 'ellipse-outline';
}> = [
  { id: 'carrom', label: 'Carrom', route: '/carrom', color: '#F4C97A', icon: 'disc-outline' },
  { id: 'airhockey', label: 'Air Hockey', route: '/airhockey', color: '#38BDF8', icon: 'flash-outline' },
  { id: 'chess', label: 'Chess', route: '/chess', color: '#D4AF37', icon: 'shield-outline' },
  { id: 'ludo', label: 'Ludo', route: '/ludo', color: '#4ADE80', icon: 'grid-outline' },
  { id: 'snakes', label: 'Snake & Ladders', route: '/snakes', color: '#22C55E', icon: 'trending-up-outline' },
  { id: 'connect4', label: 'Connect 4', route: '/connect4', color: '#F59E0B', icon: 'apps-outline' },
  { id: 'cardmatch', label: 'Memory Cards', route: '/cardmatch', color: '#E879F9', icon: 'layers-outline' },
  { id: 'tictactoe', label: 'Tic-Tac-Toe', route: '/tictactoe', color: '#2DD4BF', icon: 'close-circle-outline' },
  { id: 'rope', label: 'Pull the Rope', route: '/rope', color: '#FB7185', icon: 'fitness-outline' },
  { id: 'dots', label: 'Dots & Boxes', route: '/dots', color: '#60A5FA', icon: 'ellipse-outline' },
];

export function getTargetWins(format: TournamentFormat): 2 | 3 {
  return format === 'bo5' ? 3 : 2;
}

export function getUtcDailyKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getUtcWeeklyKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function makePeriodKey(cadence: TournamentCadence, date = new Date()): string {
  if (cadence === 'daily') return getUtcDailyKey(date);
  if (cadence === 'weekly') return getUtcWeeklyKey(date);
  return `custom-${date.getTime().toString(36)}`;
}

export function createTournament(params: {
  id?: string;
  gameType: TournamentGameType;
  format: TournamentFormat;
  cadence: TournamentCadence;
  title?: string;
  now?: Date;
}): TournamentRecord {
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const gameMeta = TOURNAMENT_GAMES.find((g) => g.id === params.gameType) ?? TOURNAMENT_GAMES[0];
  const cadenceLabel =
    params.cadence === 'daily' ? 'Daily' : params.cadence === 'weekly' ? 'Weekly' : 'Private';
  const formatLabel = params.format === 'bo5' ? 'Best of 5' : 'Best of 3';
  const id = params.id ?? `trn-${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    title: params.title?.trim() || `${cadenceLabel} ${gameMeta.label} (${formatLabel})`,
    gameType: params.gameType,
    format: params.format,
    cadence: params.cadence,
    periodKey: makePeriodKey(params.cadence, now),
    status: 'active',
    targetWins: getTargetWins(params.format),
    anupWins: 0,
    aryaWins: 0,
    draws: 0,
    winner: null,
    matches: [],
    createdAt: nowIso,
    updatedAt: nowIso,
    completedAt: null,
  };
}

/**
 * Pure, idempotent series transition.
 * - Rejects duplicate `matchId` (no-op returning original state + `duplicate: true`).
 * - Rejects recording into completed/cancelled tournaments.
 * - Automatically completes series when a player reaches `targetWins`.
 */
export function recordTournamentMatch(
  tournament: TournamentRecord,
  input: {
    matchId: string;
    outcome: TournamentMatchOutcome;
    recordedBy: TournamentPlayer;
    reason?: TournamentMatchRecord['reason'];
    note?: string;
    now?: Date;
  },
): { tournament: TournamentRecord; duplicate: boolean; rejectedReason?: string } {
  if (!input.matchId || typeof input.matchId !== 'string') {
    return { tournament, duplicate: false, rejectedReason: 'missing_match_id' };
  }
  if (tournament.matches.some((m) => m.matchId === input.matchId)) {
    return { tournament, duplicate: true };
  }
  if (tournament.status !== 'active') {
    return { tournament, duplicate: false, rejectedReason: 'tournament_not_active' };
  }
  if (input.outcome !== 'anup' && input.outcome !== 'arya' && input.outcome !== 'draw') {
    return { tournament, duplicate: false, rejectedReason: 'invalid_outcome' };
  }

  const nowIso = (input.now ?? new Date()).toISOString();
  const nextMatch: TournamentMatchRecord = {
    matchId: input.matchId,
    gameNumber: tournament.matches.length + 1,
    outcome: input.outcome,
    reason: input.reason ?? 'normal',
    note: input.note?.slice(0, 120),
    recordedAt: nowIso,
    recordedBy: input.recordedBy,
  };

  const anupWins = tournament.anupWins + (input.outcome === 'anup' ? 1 : 0);
  const aryaWins = tournament.aryaWins + (input.outcome === 'arya' ? 1 : 0);
  const draws = tournament.draws + (input.outcome === 'draw' ? 1 : 0);

  let status: TournamentStatus = 'active';
  let winner: TournamentPlayer | null = null;
  let completedAt: string | null = null;

  if (anupWins >= tournament.targetWins) {
    status = 'completed';
    winner = 'anup';
    completedAt = nowIso;
  } else if (aryaWins >= tournament.targetWins) {
    status = 'completed';
    winner = 'arya';
    completedAt = nowIso;
  }

  return {
    duplicate: false,
    tournament: {
      ...tournament,
      anupWins,
      aryaWins,
      draws,
      status,
      winner,
      completedAt,
      updatedAt: nowIso,
      matches: [...tournament.matches, nextMatch],
    },
  };
}

export function cancelTournament(tournament: TournamentRecord, now = new Date()): TournamentRecord {
  if (tournament.status !== 'active') return tournament;
  return {
    ...tournament,
    status: 'cancelled',
    updatedAt: now.toISOString(),
  };
}

export function computeTournamentStandings(tournaments: TournamentRecord[]): TournamentStandings {
  const byGame = TOURNAMENT_GAME_IDS.reduce(
    (acc, id) => {
      acc[id] = { anup: 0, arya: 0, played: 0 };
      return acc;
    },
    {} as TournamentStandings['byGame'],
  );
  let totalCompleted = 0;
  let anupChampionships = 0;
  let aryaChampionships = 0;
  let anupPoints = 0;
  let aryaPoints = 0;

  for (const t of tournaments) {
    if (t.status !== 'completed') continue;
    if (!isTournamentGameType(t.gameType)) continue;
    totalCompleted += 1;
    byGame[t.gameType].played += 1;
    if (t.winner === 'anup') {
      anupChampionships += 1;
      byGame[t.gameType].anup += 1;
      anupPoints += t.format === 'bo5' ? 5 : 3;
    } else if (t.winner === 'arya') {
      aryaChampionships += 1;
      byGame[t.gameType].arya += 1;
      aryaPoints += t.format === 'bo5' ? 5 : 3;
    }
    anupPoints += t.anupWins;
    aryaPoints += t.aryaWins;
  }

  return {
    totalCompleted,
    anupChampionships,
    aryaChampionships,
    anupPoints,
    aryaPoints,
    byGame,
  };
}

export function computeTournamentTrophies(tournaments: TournamentRecord[]): TournamentTrophy[] {
  const standings = computeTournamentStandings(tournaments);
  const hasSweep = tournaments.some(
    (t) =>
      t.status === 'completed' &&
      ((t.winner === 'anup' && t.aryaWins === 0) || (t.winner === 'arya' && t.anupWins === 0)),
  );
  const distinctGamesPlayed = TOURNAMENT_GAME_IDS.filter(
    (id) => standings.byGame[id].played > 0,
  ).length;
  const hasThreeGames = distinctGamesPlayed >= 3;
  const hasAllTenGames = distinctGamesPlayed >= TOURNAMENT_GAME_IDS.length;

  const leader: 'anup' | 'arya' | 'shared' | null =
    standings.totalCompleted === 0
      ? null
      : standings.anupChampionships > standings.aryaChampionships
        ? 'anup'
        : standings.aryaChampionships > standings.anupChampionships
          ? 'arya'
          : 'shared';

  return [
    {
      id: 'first-series',
      title: 'First Series Crown',
      subtitle: 'Finish your first 1v1 tournament',
      icon: 'trophy',
      unlocked: standings.totalCompleted >= 1,
      holder: leader,
    },
    {
      id: 'clean-sweep',
      title: 'Clean Sweep',
      subtitle: 'Win a Best-of-3 or Best-of-5 without losing a game',
      icon: 'flame',
      unlocked: hasSweep,
      holder: hasSweep
        ? tournaments.find((t) => t.status === 'completed' && (t.anupWins === 0 || t.aryaWins === 0))?.winner ?? null
        : null,
    },
    {
      id: 'tri-game',
      title: 'Multi-Game Rivals',
      subtitle: 'Complete tournaments across 3+ different games',
      icon: 'medal',
      unlocked: hasThreeGames,
      holder: hasThreeGames ? 'shared' : null,
    },
    {
      id: 'five-cups',
      title: hasAllTenGames ? 'Grand Arcade Legends' : 'Five-Cup Legacy',
      subtitle: hasAllTenGames
        ? 'All 10 games conquered together'
        : `Complete 5 private tournaments (${distinctGamesPlayed}/${TOURNAMENT_GAME_IDS.length} games played)`,
      icon: 'star',
      unlocked: standings.totalCompleted >= 5 || hasAllTenGames,
      holder: standings.totalCompleted >= 5 || hasAllTenGames ? leader : null,
    },
  ];
}

export function sanitizeTournamentList(raw: unknown): TournamentRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: TournamentRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Partial<TournamentRecord>;
    if (!t.id || typeof t.id !== 'string') continue;
    if (!isTournamentGameType(t.gameType)) continue;
    if (t.format !== 'bo3' && t.format !== 'bo5') continue;
    valid.push({
      id: t.id,
      title: typeof t.title === 'string' ? t.title : 'Private Series',
      gameType: t.gameType,
      format: t.format,
      cadence: t.cadence === 'daily' || t.cadence === 'weekly' ? t.cadence : 'custom',
      periodKey: typeof t.periodKey === 'string' ? t.periodKey : makePeriodKey('custom'),
      status: t.status === 'completed' || t.status === 'cancelled' ? t.status : 'active',
      targetWins: t.format === 'bo5' ? 3 : 2,
      anupWins: typeof t.anupWins === 'number' && Number.isFinite(t.anupWins) ? Math.max(0, t.anupWins) : 0,
      aryaWins: typeof t.aryaWins === 'number' && Number.isFinite(t.aryaWins) ? Math.max(0, t.aryaWins) : 0,
      draws: typeof t.draws === 'number' && Number.isFinite(t.draws) ? Math.max(0, t.draws) : 0,
      winner: t.winner === 'anup' || t.winner === 'arya' ? t.winner : null,
      matches: Array.isArray(t.matches) ? t.matches : [],
      createdAt: typeof t.createdAt === 'string' ? t.createdAt : new Date().toISOString(),
      updatedAt: typeof t.updatedAt === 'string' ? t.updatedAt : new Date().toISOString(),
      completedAt: typeof t.completedAt === 'string' ? t.completedAt : null,
    });
  }
  return valid;
}

export async function loadTournaments(): Promise<TournamentRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(TOURNAMENT_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeTournamentList(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function saveTournaments(list: TournamentRecord[]): Promise<void> {
  await AsyncStorage.setItem(TOURNAMENT_STORAGE_KEY, JSON.stringify(list)).catch(() => undefined);
}

/**
 * Pure helper applying one completed match result to matching active series
 * for the given `gameType`. Returns the updated list and affected series IDs.
 */
export function recordOutcomeIntoActiveTournaments(
  list: TournamentRecord[],
  input: {
    gameType: TournamentGameType;
    outcome: TournamentMatchOutcome;
    matchId: string;
    recordedBy?: TournamentPlayer;
    now?: Date;
  },
): { tournaments: TournamentRecord[]; updatedIds: string[] } {
  const now = input.now ?? new Date();
  const dailyKey = getUtcDailyKey(now);
  const weeklyKey = getUtcWeeklyKey(now);
  const updatedIds: string[] = [];

  const next = list.map((t) => {
    if (t.status !== 'active' || t.gameType !== input.gameType) return t;
    if (t.cadence === 'daily' && t.periodKey !== dailyKey) return t;
    if (t.cadence === 'weekly' && t.periodKey !== weeklyKey) return t;
    const res = recordTournamentMatch(t, {
      matchId: `${t.id}-${input.matchId}`,
      outcome: input.outcome,
      recordedBy: input.recordedBy ?? (input.outcome === 'arya' ? 'arya' : 'anup'),
      now,
    });
    if (!res.duplicate && !res.rejectedReason) {
      updatedIds.push(t.id);
      return res.tournament;
    }
    return t;
  });

  return { tournaments: next, updatedIds };
}

/**
 * Automatically records an arcade match win/draw into any active matching 1v1 tournament series.
 */
export async function recordActiveTournamentAutoResult(
  gameType: TournamentGameType,
  outcome: TournamentMatchOutcome,
): Promise<TournamentRecord[]> {
  const current = await loadTournaments();
  if (current.length === 0) return current;
  const matchId = `auto-${gameType}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const { tournaments, updatedIds } = recordOutcomeIntoActiveTournaments(current, {
    gameType,
    outcome,
    matchId,
  });
  if (updatedIds.length > 0) {
    await saveTournaments(tournaments);
  }
  return tournaments;
}
