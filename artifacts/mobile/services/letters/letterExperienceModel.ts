import type {
  ContentReadReceipt,
  ReadingContentType,
  ReceiptViewerRole,
} from './readingReceiptsModel.ts';

export const LETTER_THEME_IDS = ['plum', 'parchment', 'rose', 'midnight', 'ivory'] as const;
export type LetterThemeId = (typeof LETTER_THEME_IDS)[number];

const THEME_ID_SET = new Set<string>(LETTER_THEME_IDS);

export function isValidLetterThemeId(value: unknown): value is LetterThemeId {
  return typeof value === 'string' && THEME_ID_SET.has(value);
}

export interface RecentlyOpenedLetter {
  id: number;
  openedAt: number;
}

export interface LetterReadingProgress {
  offset: number;
  ratio: number;
  completed: boolean;
  updatedAt: number;
}

export interface LetterExperienceState {
  themesByLetterId: Record<string, LetterThemeId>;
  recentlyOpened: RecentlyOpenedLetter[];
  readingProgress: Record<string, LetterReadingProgress>;
  openedLetterIds: number[];
  openedShayariIds: number[];
  pendingLetterSyncIds: number[];
  pendingShayariSyncIds: number[];
  receipts: Record<string, ContentReadReceipt>;
}

export const MAX_RECENTLY_OPENED_LETTERS = 18;
export const MAX_UNIQUE_LETTERS = 1550;
export const MAX_UNIQUE_SHAYARI = 1550;

export function createEmptyLetterExperienceState(): LetterExperienceState {
  return {
    themesByLetterId: {},
    recentlyOpened: [],
    readingProgress: {},
    openedLetterIds: [],
    openedShayariIds: [],
    pendingLetterSyncIds: [],
    pendingShayariSyncIds: [],
    receipts: {},
  };
}

function isValidLetterIdNumber(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
}

function normalizeBoundedUniqueIds(raw: unknown, maxCount: number): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const val of raw) {
    if (isValidLetterIdNumber(val) && val <= maxCount && !seen.has(val)) {
      seen.add(val);
      if (seen.size >= maxCount) break;
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function parseLetterExperienceState(raw: string | null): LetterExperienceState {
  if (!raw) return createEmptyLetterExperienceState();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return createEmptyLetterExperienceState();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyLetterExperienceState();
  }
  const obj = parsed as Record<string, unknown>;

  const themesByLetterId: Record<string, LetterThemeId> = {};
  if (obj.themesByLetterId && typeof obj.themesByLetterId === 'object' && !Array.isArray(obj.themesByLetterId)) {
    for (const [key, theme] of Object.entries(obj.themesByLetterId as Record<string, unknown>)) {
      const numericKey = Number(key);
      if (isValidLetterIdNumber(numericKey) && isValidLetterThemeId(theme)) {
        themesByLetterId[String(numericKey)] = theme;
      }
    }
  }

  const seenRecent = new Set<number>();
  const recentlyOpened: RecentlyOpenedLetter[] = [];
  if (Array.isArray(obj.recentlyOpened)) {
    for (const item of obj.recentlyOpened) {
      if (!item || typeof item !== 'object') continue;
      const entry = item as Record<string, unknown>;
      if (
        isValidLetterIdNumber(entry.id) &&
        typeof entry.openedAt === 'number' &&
        Number.isFinite(entry.openedAt) &&
        !seenRecent.has(entry.id)
      ) {
        seenRecent.add(entry.id);
        recentlyOpened.push({ id: entry.id, openedAt: entry.openedAt });
        if (recentlyOpened.length >= MAX_RECENTLY_OPENED_LETTERS) break;
      }
    }
  }

  const readingProgress: Record<string, LetterReadingProgress> = {};
  if (obj.readingProgress && typeof obj.readingProgress === 'object' && !Array.isArray(obj.readingProgress)) {
    for (const [key, rawProgress] of Object.entries(obj.readingProgress as Record<string, unknown>)) {
      const numericKey = Number(key);
      if (!isValidLetterIdNumber(numericKey) || !rawProgress || typeof rawProgress !== 'object') continue;
      const progress = rawProgress as Record<string, unknown>;
      const offset = typeof progress.offset === 'number' && Number.isFinite(progress.offset)
        ? Math.max(0, progress.offset)
        : 0;
      const ratio = typeof progress.ratio === 'number' && Number.isFinite(progress.ratio)
        ? Math.min(1, Math.max(0, progress.ratio))
        : 0;
      const completed = Boolean(progress.completed) || ratio >= 0.96;
      const updatedAt = typeof progress.updatedAt === 'number' && Number.isFinite(progress.updatedAt)
        ? progress.updatedAt
        : 0;
      readingProgress[String(numericKey)] = { offset, ratio, completed, updatedAt };
    }
  }

  const openedLetterIds = normalizeBoundedUniqueIds(obj.openedLetterIds, MAX_UNIQUE_LETTERS);
  const openedShayariIds = normalizeBoundedUniqueIds(obj.openedShayariIds, MAX_UNIQUE_SHAYARI);
  const pendingLetterSyncIds = normalizeBoundedUniqueIds(obj.pendingLetterSyncIds, MAX_UNIQUE_LETTERS);
  const pendingShayariSyncIds = normalizeBoundedUniqueIds(obj.pendingShayariSyncIds, MAX_UNIQUE_SHAYARI);

  const receipts: Record<string, ContentReadReceipt> = {};
  if (obj.receipts && typeof obj.receipts === 'object' && !Array.isArray(obj.receipts)) {
    for (const [rawKey, rawVal] of Object.entries(obj.receipts as Record<string, unknown>)) {
      if (!rawVal || typeof rawVal !== 'object') continue;
      const r = rawVal as Record<string, unknown>;
      const contentType: ReadingContentType | null =
        r.contentType === 'letter' || r.contentType === 'shayari' ? r.contentType : null;
      const contentItemId = Number(r.contentItemId);
      const viewerRole: ReceiptViewerRole = r.viewerRole === 'primary' ? 'primary' : 'paired';
      const firstOpenedAt = typeof r.firstOpenedAt === 'string' && r.firstOpenedAt ? r.firstOpenedAt : null;
      if (!contentType || !isValidLetterIdNumber(contentItemId) || contentItemId > MAX_UNIQUE_LETTERS || !firstOpenedAt) {
        continue;
      }
      const key = `${viewerRole}:${contentType}:${contentItemId}`;
      const existing = receipts[rawKey] ?? receipts[key];
      const readAt = typeof r.readAt === 'string' && r.readAt ? r.readAt : (existing?.readAt ?? null);
      receipts[key] = {
        contentType,
        contentItemId,
        viewerRole,
        viewerUserId: typeof r.viewerUserId === 'string' ? r.viewerUserId : null,
        firstOpenedAt: existing?.firstOpenedAt && Date.parse(existing.firstOpenedAt) < Date.parse(firstOpenedAt)
          ? existing.firstOpenedAt
          : firstOpenedAt,
        lastOpenedAt: typeof r.lastOpenedAt === 'string' && r.lastOpenedAt ? r.lastOpenedAt : firstOpenedAt,
        readAt,
        updatedAt: typeof r.updatedAt === 'string' && r.updatedAt ? r.updatedAt : firstOpenedAt,
        syncState: r.syncState === 'synced' ? 'synced' : 'pending',
      };
    }
  }

  return {
    themesByLetterId,
    recentlyOpened,
    readingProgress,
    openedLetterIds,
    openedShayariIds,
    pendingLetterSyncIds,
    pendingShayariSyncIds,
    receipts,
  };
}

export function setLetterThemeInState(
  state: LetterExperienceState,
  letterId: number,
  themeId: LetterThemeId,
): LetterExperienceState {
  if (!isValidLetterIdNumber(letterId) || !isValidLetterThemeId(themeId)) {
    return state;
  }
  const key = String(letterId);
  if (state.themesByLetterId[key] === themeId) {
    return state;
  }
  return {
    ...state,
    themesByLetterId: {
      ...state.themesByLetterId,
      [key]: themeId,
    },
  };
}

export function recordRecentlyOpenedInState(
  state: LetterExperienceState,
  letterId: number,
  openedAt = Date.now(),
): LetterExperienceState {
  if (!isValidLetterIdNumber(letterId)) return state;
  const filtered = state.recentlyOpened.filter((item) => item.id !== letterId);
  return {
    ...state,
    recentlyOpened: [{ id: letterId, openedAt }, ...filtered].slice(0, MAX_RECENTLY_OPENED_LETTERS),
  };
}

export function updateReadingProgressInState(
  state: LetterExperienceState,
  letterId: number,
  offset: number,
  ratio: number,
  updatedAt = Date.now(),
): LetterExperienceState {
  if (!isValidLetterIdNumber(letterId)) return state;
  const key = String(letterId);
  const clampedOffset = Number.isFinite(offset) ? Math.max(0, Math.round(offset)) : 0;
  const clampedRatio = Number.isFinite(ratio) ? Math.min(1, Math.max(0, Number(ratio.toFixed(4)))) : 0;
  const previous = state.readingProgress[key];
  const completed = Boolean(previous?.completed) || clampedRatio >= 0.96;
  const effectiveRatio = completed ? Math.max(clampedRatio, 1) : clampedRatio;

  if (
    previous &&
    Math.abs(previous.offset - clampedOffset) < 6 &&
    Math.abs(previous.ratio - effectiveRatio) < 0.01 &&
    previous.completed === completed
  ) {
    return state;
  }

  return {
    ...state,
    readingProgress: {
      ...state.readingProgress,
      [key]: {
        offset: clampedOffset,
        ratio: effectiveRatio,
        completed,
        updatedAt,
      },
    },
  };
}

export function resetReadingProgressInState(
  state: LetterExperienceState,
  letterId: number,
): LetterExperienceState {
  if (!isValidLetterIdNumber(letterId)) return state;
  const key = String(letterId);
  if (!(key in state.readingProgress)) return state;
  const nextProgress = { ...state.readingProgress };
  delete nextProgress[key];
  return {
    ...state,
    readingProgress: nextProgress,
  };
}

export function recordOpenedLetterIdInState(
  state: LetterExperienceState,
  letterId: number,
): LetterExperienceState {
  if (!isValidLetterIdNumber(letterId) || letterId > MAX_UNIQUE_LETTERS) {
    return state;
  }
  if (state.openedLetterIds.includes(letterId)) {
    return state;
  }
  const openedLetterIds = [...state.openedLetterIds, letterId]
    .slice(0, MAX_UNIQUE_LETTERS)
    .sort((a, b) => a - b);
  const pendingLetterSyncIds = state.pendingLetterSyncIds.includes(letterId)
    ? state.pendingLetterSyncIds
    : [...state.pendingLetterSyncIds, letterId];
  return {
    ...state,
    openedLetterIds,
    pendingLetterSyncIds,
  };
}

export function recordOpenedShayariIdInState(
  state: LetterExperienceState,
  shayariId: number,
): LetterExperienceState {
  if (!isValidLetterIdNumber(shayariId) || shayariId > MAX_UNIQUE_SHAYARI) {
    return state;
  }
  if (state.openedShayariIds.includes(shayariId)) {
    return state;
  }
  const openedShayariIds = [...state.openedShayariIds, shayariId]
    .slice(0, MAX_UNIQUE_SHAYARI)
    .sort((a, b) => a - b);
  const pendingShayariSyncIds = state.pendingShayariSyncIds.includes(shayariId)
    ? state.pendingShayariSyncIds
    : [...state.pendingShayariSyncIds, shayariId];
  return {
    ...state,
    openedShayariIds,
    pendingShayariSyncIds,
  };
}

export function mergeRemoteReadingProgressInState(
  state: LetterExperienceState,
  remoteLetterIds: number[],
  remoteShayariIds: number[],
  clearPendingSynced = false,
): LetterExperienceState {
  const remoteLettersSet = new Set(normalizeBoundedUniqueIds(remoteLetterIds, MAX_UNIQUE_LETTERS));
  const remoteShayariSet = new Set(normalizeBoundedUniqueIds(remoteShayariIds, MAX_UNIQUE_SHAYARI));

  const mergedLetters = Array.from(
    new Set([...state.openedLetterIds, ...remoteLettersSet]),
  )
    .slice(0, MAX_UNIQUE_LETTERS)
    .sort((a, b) => a - b);
  const mergedShayari = Array.from(
    new Set([...state.openedShayariIds, ...remoteShayariSet]),
  )
    .slice(0, MAX_UNIQUE_SHAYARI)
    .sort((a, b) => a - b);

  const pendingLetterSyncIds = clearPendingSynced
    ? state.pendingLetterSyncIds.filter((id) => !remoteLettersSet.has(id))
    : state.pendingLetterSyncIds;
  const pendingShayariSyncIds = clearPendingSynced
    ? state.pendingShayariSyncIds.filter((id) => !remoteShayariSet.has(id))
    : state.pendingShayariSyncIds;

  return {
    ...state,
    openedLetterIds: mergedLetters,
    openedShayariIds: mergedShayari,
    pendingLetterSyncIds,
    pendingShayariSyncIds,
  };
}

export function formatReadingProgressSummary(
  openedCount: number,
  totalCount = MAX_UNIQUE_LETTERS,
  noun: 'Letters' | 'Shayari' = 'Letters',
): {
  count: number;
  total: number;
  ratio: number;
  percentText: string;
  label: string;
} {
  const safeTotal = Math.max(1, totalCount);
  const clampedCount = Math.min(safeTotal, Math.max(0, Math.floor(openedCount)));
  const ratio = Math.min(1, Math.max(0, clampedCount / safeTotal));
  const pct = Math.round(ratio * 1000) / 10;
  return {
    count: clampedCount,
    total: safeTotal,
    ratio,
    percentText: `${pct.toFixed(pct % 1 === 0 ? 0 : 1)}%`,
    label: `${clampedCount.toLocaleString('en-US')} / ${safeTotal.toLocaleString('en-US')} ${noun} opened`,
  };
}
