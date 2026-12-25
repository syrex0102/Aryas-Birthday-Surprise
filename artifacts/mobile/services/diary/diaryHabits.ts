/**
 * Stage 10A: Daily Habits & Personal Goals Tracker for Diary.
 * Persisted cleanly in AsyncStorage and included in verified JSON backups.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface DiaryHabitDef {
  id: string;
  label: string;
  icon: 'heart' | 'water' | 'book' | 'sunny' | 'sparkles';
}

export interface DiaryHabitsState {
  habits: DiaryHabitDef[];
  /** Date YYYY-MM-DD -> list of completed habit IDs */
  completedByDate: Record<string, string[]>;
  personalGoal: string;
  updatedAt: string;
}

export const DIARY_HABITS_STORAGE_KEY = 'arya_diary_habits_v1';

export const DEFAULT_DIARY_HABITS: DiaryHabitDef[] = [
  { id: 'gratitude', label: 'Gratitude note', icon: 'heart' },
  { id: 'water', label: 'Hydration', icon: 'water' },
  { id: 'reading', label: 'Read 10 mins', icon: 'book' },
  { id: 'walk', label: 'Fresh air walk', icon: 'sunny' },
];

export function createDefaultDiaryHabitsState(): DiaryHabitsState {
  return {
    habits: DEFAULT_DIARY_HABITS,
    completedByDate: {},
    personalGoal: 'Write one honest memory every day.',
    updatedAt: new Date().toISOString(),
  };
}

export function toggleHabitForDate(
  state: DiaryHabitsState,
  ymd: string,
  habitId: string,
): DiaryHabitsState {
  const existing = state.completedByDate[ymd] ?? [];
  const nextList = existing.includes(habitId)
    ? existing.filter((id) => id !== habitId)
    : [...existing, habitId];
  return {
    ...state,
    completedByDate: { ...state.completedByDate, [ymd]: nextList },
    updatedAt: new Date().toISOString(),
  };
}

export function getHabitCompletionStreak(
  state: DiaryHabitsState,
  todayYmd: string,
): number {
  let streak = 0;
  let cursor = Date.parse(`${todayYmd}T12:00:00Z`);
  if (Number.isNaN(cursor)) return 0;
  for (let i = 0; i < 365; i += 1) {
    const d = new Date(cursor - i * 86400000);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    const done = state.completedByDate[key] ?? [];
    if (done.length > 0) streak += 1;
    else break;
  }
  return streak;
}

export function sanitizeDiaryHabitsState(raw: unknown): DiaryHabitsState {
  const def = createDefaultDiaryHabitsState();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<DiaryHabitsState>;
  const completedByDate: Record<string, string[]> = {};
  if (r.completedByDate && typeof r.completedByDate === 'object') {
    for (const [k, v] of Object.entries(r.completedByDate)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(v)) {
        completedByDate[k] = v.filter((id): id is string => typeof id === 'string');
      }
    }
  }
  return {
    habits: Array.isArray(r.habits) && r.habits.length > 0 ? r.habits : def.habits,
    completedByDate,
    personalGoal: typeof r.personalGoal === 'string' ? r.personalGoal.slice(0, 140) : def.personalGoal,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : def.updatedAt,
  };
}

export async function loadDiaryHabits(): Promise<DiaryHabitsState> {
  try {
    const raw = await AsyncStorage.getItem(DIARY_HABITS_STORAGE_KEY);
    if (!raw) return createDefaultDiaryHabitsState();
    return sanitizeDiaryHabitsState(JSON.parse(raw));
  } catch {
    return createDefaultDiaryHabitsState();
  }
}

export async function saveDiaryHabits(state: DiaryHabitsState): Promise<void> {
  await AsyncStorage.setItem(DIARY_HABITS_STORAGE_KEY, JSON.stringify(state)).catch(() => undefined);
}
