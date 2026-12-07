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
}

export const MAX_RECENTLY_OPENED_LETTERS = 18;

export function createEmptyLetterExperienceState(): LetterExperienceState {
  return {
    themesByLetterId: {},
    recentlyOpened: [],
    readingProgress: {},
  };
}

function isValidLetterIdNumber(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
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

  return { themesByLetterId, recentlyOpened, readingProgress };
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
