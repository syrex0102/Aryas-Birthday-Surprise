/**
 * Stage 7: Strictly 1v1 Private Tournament Engine (Anup vs Arya).
 * Supports Carrom, Air Hockey, and Chess in Best-of-3 / Best-of-5 series,
 * with Daily / Weekly / Custom UTC period boundaries and idempotent match recording.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type TournamentGameType = 'carrom' | 'airhockey' | 'chess';
export type TournamentFormat = 'bo3' | 'bo5';
export type TournamentCadence = 'custom' | 'daily' | 'weekly';
export type TournamentStatus = 'active' | 'completed' | 'cancelled';
export type TournamentPlayer = 'anup' | 'arya';
export type TournamentMatchOutcome = 'anup' | 'arya' | 'draw';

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

export const TOURNAMENT_GAMES: Array<{ id: TournamentGameType; label: string; route: string; color: string }> = [
  { id: 'carrom', label: 'Carrom', route: '/carrom', color: '#F4C97A' },
  { id: 'airhockey', label: 'Air Hockey', route: '/airhockey', color: '#38BDF8' },
  { id: 'chess', label: 'Chess', route: '/chess', color: '#D4AF37' },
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
  const byGame: TournamentStandings['byGame'] = {
    carrom: { anup: 0, arya: 0, played: 0 },
    airhockey: { anup: 0, arya: 0, played: 0 },
    chess: { anup: 0, arya: 0, played: 0 },
  };
  let totalCompleted = 0;
  let anupChampionships = 0;
  let aryaChampionships = 0;
  let anupPoints = 0;
  let aryaPoints = 0;

  for (const t of tournaments) {
    if (t.status !== 'completed') continue;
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
  const hasAllThree =
    standings.byGame.carrom.played > 0 &&
    standings.byGame.airhockey.played > 0 &&
    standings.byGame.chess.played > 0;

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
      title: 'Tri-Game Rivals',
      subtitle: 'Complete tournaments in Carrom, Air Hockey & Chess',
      icon: 'medal',
      unlocked: hasAllThree,
      holder: hasAllThree ? 'shared' : null,
    },
    {
      id: 'five-cups',
      title: 'Five-Cup Legacy',
      subtitle: 'Complete 5 private tournaments together',
      icon: 'star',
      unlocked: standings.totalCompleted >= 5,
      holder: standings.totalCompleted >= 5 ? leader : null,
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
    if (t.gameType !== 'carrom' && t.gameType !== 'airhockey' && t.gameType !== 'chess') continue;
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
