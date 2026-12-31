/**
 * Stage 11C: Unified, versioned Project Arya Backup & Restore Engine.
 * - Schema-versioned JSON with FNV-1a integrity checksum.
 * - Non-destructive merge: prevents duplicates and never silently overwrites newer local data.
 * - Covers Arcade Stats, 1v1 Tournaments, Collection State, and Diary Themes.
 *   (Chat E2EE messages keep using their existing backup inside Messenger;
 *    binary photos/videos/voice notes remain in their private encrypted vault/storage.)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  COLLECTION_STORAGE_KEY,
  loadCollectionState,
  sanitizeCollectionState,
  saveCollectionState,
  type CollectionState,
} from '../collection/collectionCatalog.ts';
import {
  createEmptyGalleryOrg,
  loadGalleryOrg,
  sanitizeGalleryOrg,
  saveGalleryOrg,
  type GalleryOrganizationState,
} from '../gallery/galleryAlbums.ts';
import {
  DIARY_HABITS_STORAGE_KEY,
  loadDiaryHabits,
  sanitizeDiaryHabitsState,
  saveDiaryHabits,
  type DiaryHabitsState,
} from '../diary/diaryHabits.ts';
import {
  sanitizeCalendarEvents,
  type DiaryCalendarEvent,
} from '../diary/diaryCalendarModel.ts';
import {
  DIARY_CALENDAR_EVENTS_KEY,
  loadCalendarEvents,
  saveCalendarEvents,
} from '../diary/diaryCalendarEvents.ts';
import {
  DIARY_THEMES_STORAGE_KEY,
  loadDiaryThemePrefs,
  sanitizeDiaryThemePrefs,
  saveDiaryThemePrefs,
  type DiaryThemePreferences,
} from '../diary/diaryThemes.ts';
import {
  createEmptyTwoPersonState,
  loadTwoPersonState,
  mergeByRev,
  sanitizeTwoPersonState,
  saveTwoPersonState,
  type TwoPersonLocalState,
} from '../features/twoPersonStore.ts';
import {
  loadChessHistory,
  type ChessHistoryRecord,
  CHESS_HISTORY_STORAGE_KEY,
} from '../chess/chessHistoryStore.ts';
import {
  loadDailyChallengeState,
  saveDailyChallengeState,
  type DailyChallengeState,
} from '../games/achievementsAndChallenges.ts';
import {
  createEmptyArcadeStats,
  loadArcadeStats,
  type ArcadeStatsSnapshot,
} from '../games/gameStatsStore.ts';
import {
  loadTournaments,
  sanitizeTournamentList,
  saveTournaments,
  type TournamentRecord,
} from '../tournaments/tournamentEngine.ts';

export const ARYA_BACKUP_APP_ID = 'project-arya-private-backup';
export const ARYA_BACKUP_SCHEMA_VERSION = 1;
const MUSIC_STATE_STORAGE_KEY = '@arya_aaru_melody_state_v1';

export interface DiaryEntryBackupItem {
  id: string;
  entryDate: string;
  title: string;
  body: string;
  mood: string | null;
  visibility: string;
  tags?: string[];
  updatedAt: string;
}

export interface AryaBackupPayload {
  appId: typeof ARYA_BACKUP_APP_ID;
  schemaVersion: number;
  createdAt: string;
  data: {
    arcadeStats: ArcadeStatsSnapshot;
    tournaments: TournamentRecord[];
    collection: CollectionState;
    diaryThemes: DiaryThemePreferences;
    diaryHabits?: DiaryHabitsState;
    diaryCalendarEvents?: DiaryCalendarEvent[];
    galleryOrg?: GalleryOrganizationState;
    musicStateJson?: string | null;
    diaryEntriesBackup?: DiaryEntryBackupItem[];
    twoPersonState?: TwoPersonLocalState;
    chessHistory?: ChessHistoryRecord[];
    dailyChallengeState?: DailyChallengeState;
  };
  checksum: string;
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  payload?: AryaBackupPayload;
}

export interface BackupRestoreReport {
  tournamentsAdded: number;
  tournamentsSkipped: number;
  customThemesAdded: number;
  customThemesSkipped: number;
  collectionUpdated: boolean;
  arcadeStatsUpdated: boolean;
  warnings: string[];
}

export function computeChecksum(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildBackupPayload(data: AryaBackupPayload['data'], now = new Date()): AryaBackupPayload {
  const serialized = JSON.stringify(data);
  return {
    appId: ARYA_BACKUP_APP_ID,
    schemaVersion: ARYA_BACKUP_SCHEMA_VERSION,
    createdAt: now.toISOString(),
    data,
    checksum: computeChecksum(serialized),
  };
}

export function validateBackupJson(rawJson: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { valid: false, error: 'Backup file is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Backup file structure is invalid.' };
  }
  const obj = parsed as Partial<AryaBackupPayload>;
  if (obj.appId !== ARYA_BACKUP_APP_ID) {
    return { valid: false, error: 'Unrecognized backup file (app ID mismatch).' };
  }
  if (obj.schemaVersion !== ARYA_BACKUP_SCHEMA_VERSION) {
    return { valid: false, error: `Unsupported backup schema version: ${String(obj.schemaVersion)}.` };
  }
  if (!obj.data || typeof obj.data !== 'object') {
    return { valid: false, error: 'Backup file is missing data payload.' };
  }
  const expectedChecksum = computeChecksum(JSON.stringify(obj.data));
  if (obj.checksum !== expectedChecksum) {
    return { valid: false, error: 'Backup integrity check failed (file may be corrupted or modified).' };
  }
  return { valid: true, payload: obj as AryaBackupPayload };
}

export async function createFullLocalBackup(
  diaryEntriesBackup?: DiaryEntryBackupItem[],
): Promise<string> {
  const [arcadeStats, tournaments, collection, diaryThemes, diaryHabits, diaryCalendarEvents, galleryOrg, musicStateJson, twoPersonState, chessHistory, dailyChallengeState] = await Promise.all([
    loadArcadeStats(),
    loadTournaments(),
    loadCollectionState(),
    loadDiaryThemePrefs(),
    loadDiaryHabits(),
    loadCalendarEvents(),
    loadGalleryOrg(),
    AsyncStorage.getItem(MUSIC_STATE_STORAGE_KEY).catch(() => null),
    loadTwoPersonState(),
    loadChessHistory(),
    loadDailyChallengeState(),
  ]);
  const payload = buildBackupPayload({
    arcadeStats,
    tournaments,
    collection,
    diaryThemes,
    diaryHabits,
    diaryCalendarEvents,
    galleryOrg,
    musicStateJson,
    twoPersonState,
    chessHistory,
    dailyChallengeState,
    ...(diaryEntriesBackup ? { diaryEntriesBackup } : {}),
  });
  return JSON.stringify(payload, null, 2);
}

/**
 * Pure merge helper used by both restore and unit tests.
 */
export function mergeBackupData(
  current: AryaBackupPayload['data'],
  incoming: AryaBackupPayload['data'],
): { merged: AryaBackupPayload['data']; report: BackupRestoreReport } {
  const warnings: string[] = [];

  // 1. Merge tournaments idempotently by ID
  const existingIds = new Set(current.tournaments.map((t) => t.id));
  const incomingSafe = sanitizeTournamentList(incoming.tournaments);
  const tournamentsToAdd: TournamentRecord[] = [];
  let tournamentsSkipped = 0;
  for (const t of incomingSafe) {
    if (existingIds.has(t.id)) tournamentsSkipped += 1;
    else tournamentsToAdd.push(t);
  }
  const mergedTournaments = [...tournamentsToAdd, ...current.tournaments];

  // 2. Merge custom diary themes idempotently by ID; preserve newer global theme
  const curThemes = sanitizeDiaryThemePrefs(current.diaryThemes);
  const incThemes = sanitizeDiaryThemePrefs(incoming.diaryThemes);
  const existingThemeIds = new Set(curThemes.customThemes.map((t) => t.id));
  const addedThemes = incThemes.customThemes.filter((t) => !existingThemeIds.has(t.id));
  const customThemesSkipped = incThemes.customThemes.length - addedThemes.length;
  const mergedThemes: DiaryThemePreferences = {
    globalThemeId: curThemes.globalThemeId,
    perEntryThemeIds: { ...incThemes.perEntryThemeIds, ...curThemes.perEntryThemeIds },
    customThemes: [...curThemes.customThemes, ...addedThemes],
  };

  // 3. Collection: only update if backup is newer
  const curCol = sanitizeCollectionState(current.collection);
  const incCol = sanitizeCollectionState(incoming.collection);
  const collectionUpdated = Date.parse(incCol.updatedAt) > Date.parse(curCol.updatedAt);
  const mergedCollection = collectionUpdated ? incCol : curCol;

  // 4. Arcade stats: only update if backup has strictly more total matches (never wipe progress)
  const curMatches = Object.values(current.arcadeStats ?? createEmptyArcadeStats()).reduce(
    (sum, v) => sum + (v && typeof v === 'object' && 'totalMatches' in v ? (v as { totalMatches: number }).totalMatches : 0),
    0,
  );
  const incMatches = Object.values(incoming.arcadeStats ?? createEmptyArcadeStats()).reduce(
    (sum, v) => sum + (v && typeof v === 'object' && 'totalMatches' in v ? (v as { totalMatches: number }).totalMatches : 0),
    0,
  );
  const arcadeStatsUpdated = incMatches > curMatches;
  if (!arcadeStatsUpdated && incMatches < curMatches) {
    warnings.push('Kept local game stats because they have more recorded matches than the backup.');
  }
  const mergedStats = arcadeStatsUpdated ? incoming.arcadeStats : current.arcadeStats;

  // 5. Merge diary habits non-destructively (union of custom habit definitions & completed IDs per date)
  const mergedHabits = current.diaryHabits
    ? sanitizeDiaryHabitsState(current.diaryHabits)
    : undefined;
  if (incoming.diaryHabits && mergedHabits) {
    const incH = sanitizeDiaryHabitsState(incoming.diaryHabits);
    const seenHabitIds = new Set(mergedHabits.habits.map((h) => h.id));
    for (const h of incH.habits) {
      if (!seenHabitIds.has(h.id)) {
        mergedHabits.habits.push(h);
        seenHabitIds.add(h.id);
      }
    }
    if (!mergedHabits.personalGoal.trim() && incH.personalGoal.trim()) {
      mergedHabits.personalGoal = incH.personalGoal;
    }
    for (const [ymd, ids] of Object.entries(incH.completedByDate)) {
      const existing = mergedHabits.completedByDate[ymd] ?? [];
      mergedHabits.completedByDate[ymd] = Array.from(new Set([...existing, ...ids]));
    }
  }

  // 5b. Merge interactive diary calendar events idempotently by ID
  const curCalEvents = sanitizeCalendarEvents(current.diaryCalendarEvents ?? []);
  const incCalEvents = sanitizeCalendarEvents(incoming.diaryCalendarEvents ?? []);
  const calById = new Map<string, DiaryCalendarEvent>();
  for (const ev of curCalEvents) calById.set(ev.id, ev);
  for (const ev of incCalEvents) {
    const prev = calById.get(ev.id);
    if (!prev || Date.parse(ev.updatedAt) > Date.parse(prev.updatedAt)) {
      calById.set(ev.id, ev);
    }
  }
  const mergedCalEvents = Array.from(calById.values());

  // 6. Merge Gallery custom albums & soft-hide IDs non-destructively
  const curGal = sanitizeGalleryOrg(current.galleryOrg);
  const incGal = sanitizeGalleryOrg(incoming.galleryOrg);
  const galAlbumIds = new Set(curGal.albums.map((a) => a.id));
  const mergedGalleryOrg: GalleryOrganizationState = {
    albums: [...curGal.albums, ...incGal.albums.filter((a) => !galAlbumIds.has(a.id))],
    hiddenIds: Array.from(new Set([...curGal.hiddenIds, ...incGal.hiddenIds])),
  };

  // 7. Merge Two-Person Journey Milestones, Bucket List, Scrapbooks, Gallery Memories & Surprises
  const curTwo = sanitizeTwoPersonState(current.twoPersonState);
  const incTwo = sanitizeTwoPersonState(incoming.twoPersonState);
  const emptyDel = new Set<string>();
  const mergedTwo: TwoPersonLocalState = {
    milestones: mergeByRev(curTwo.milestones, incTwo.milestones, emptyDel),
    bucketItems: mergeByRev(curTwo.bucketItems, incTwo.bucketItems, emptyDel),
    scrapbooks: mergeByRev(curTwo.scrapbooks, incTwo.scrapbooks, emptyDel),
    constellationStars: mergeByRev(curTwo.constellationStars, incTwo.constellationStars, emptyDel),
    galleryMemories: { ...incTwo.galleryMemories, ...curTwo.galleryMemories },
    surprises: mergeByRev(curTwo.surprises, incTwo.surprises, emptyDel),
    mysteryEnvelopes: mergeByRev(curTwo.mysteryEnvelopes, incTwo.mysteryEnvelopes, emptyDel),
    openedSurpriseIds: Array.from(new Set([...curTwo.openedSurpriseIds, ...incTwo.openedSurpriseIds])),
  };

  // 8. Merge Chess history idempotently by matchId
  const curChess = Array.isArray(current.chessHistory) ? current.chessHistory : [];
  const incChess = Array.isArray(incoming.chessHistory) ? incoming.chessHistory : [];
  const seenChess = new Set(curChess.map((c) => c.matchId));
  const mergedChess = [...curChess, ...incChess.filter((c) => !seenChess.has(c.matchId))].slice(0, 40);

  return {
    merged: {
      arcadeStats: mergedStats,
      tournaments: mergedTournaments,
      collection: mergedCollection,
      diaryThemes: mergedThemes,
      galleryOrg: mergedGalleryOrg,
      twoPersonState: mergedTwo,
      chessHistory: mergedChess,
      dailyChallengeState: current.dailyChallengeState ?? incoming.dailyChallengeState,
      musicStateJson: current.musicStateJson ?? incoming.musicStateJson ?? null,
      diaryCalendarEvents: mergedCalEvents,
      ...(mergedHabits ? { diaryHabits: mergedHabits } : incoming.diaryHabits ? { diaryHabits: sanitizeDiaryHabitsState(incoming.diaryHabits) } : {}),
    },
    report: {
      tournamentsAdded: tournamentsToAdd.length,
      tournamentsSkipped,
      customThemesAdded: addedThemes.length,
      customThemesSkipped,
      collectionUpdated,
      arcadeStatsUpdated,
      warnings,
    },
  };
}

export async function restoreFromBackupJson(rawJson: string): Promise<BackupRestoreReport> {
  const check = validateBackupJson(rawJson);
  if (!check.valid || !check.payload) {
    throw new Error(check.error ?? 'Invalid backup file.');
  }
  const [arcadeStats, tournaments, collection, diaryThemes, diaryHabits, diaryCalendarEvents, galleryOrg, musicStateJson, twoPersonState, chessHistory, dailyChallengeState] = await Promise.all([
    loadArcadeStats(),
    loadTournaments(),
    loadCollectionState(),
    loadDiaryThemePrefs(),
    loadDiaryHabits(),
    loadCalendarEvents(),
    loadGalleryOrg(),
    AsyncStorage.getItem(MUSIC_STATE_STORAGE_KEY).catch(() => null),
    loadTwoPersonState(),
    loadChessHistory(),
    loadDailyChallengeState(),
  ]);
  const { merged, report } = mergeBackupData(
    { arcadeStats, tournaments, collection, diaryThemes, diaryHabits, diaryCalendarEvents, galleryOrg, musicStateJson, twoPersonState, chessHistory, dailyChallengeState },
    check.payload.data,
  );
  await Promise.all([
    saveTournaments(merged.tournaments),
    saveCollectionState(merged.collection),
    saveDiaryThemePrefs(merged.diaryThemes),
    merged.diaryCalendarEvents ? saveCalendarEvents(merged.diaryCalendarEvents) : Promise.resolve(),
    merged.twoPersonState ? saveTwoPersonState(merged.twoPersonState) : Promise.resolve(),
    merged.chessHistory && merged.chessHistory.length > 0
      ? AsyncStorage.setItem(CHESS_HISTORY_STORAGE_KEY, JSON.stringify(merged.chessHistory)).catch(() => undefined)
      : Promise.resolve(),
    merged.dailyChallengeState ? saveDailyChallengeState(merged.dailyChallengeState) : Promise.resolve(),
    merged.diaryHabits ? saveDiaryHabits(merged.diaryHabits) : Promise.resolve(),
    merged.galleryOrg ? saveGalleryOrg(merged.galleryOrg) : Promise.resolve(),
    !musicStateJson && merged.musicStateJson
      ? AsyncStorage.setItem(MUSIC_STATE_STORAGE_KEY, merged.musicStateJson).catch(() => undefined)
      : Promise.resolve(),
    report.arcadeStatsUpdated
      ? AsyncStorage.setItem('arya_arcade_stats_v2', JSON.stringify(merged.arcadeStats))
      : Promise.resolve(),
  ]);
  void createEmptyGalleryOrg;
  void COLLECTION_STORAGE_KEY;
  void DIARY_THEMES_STORAGE_KEY;
  void DIARY_HABITS_STORAGE_KEY;
  void DIARY_CALENDAR_EVENTS_KEY;
  return report;
}
