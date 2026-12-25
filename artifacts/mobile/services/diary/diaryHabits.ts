/**
 * Stage 10A+: Daily Habits & Personal Goals Engine for Diary.
 * Supports full Custom Habit CRUD, weekday/daily schedules, enable/disable,
 * date-keyed historical completions (deduplicated), and persistent Personal Goal.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export type HabitIconId =
  | 'heart'
  | 'water'
  | 'book'
  | 'sunny'
  | 'sparkles'
  | 'fitness'
  | 'moon'
  | 'pencil'
  | 'musical-notes'
  | 'people';

export interface DiaryHabitDef {
  id: string;
  label: string;
  description?: string;
  icon: HabitIconId;
  /** 0=Sun .. 6=Sat. Omit or empty => scheduled daily. */
  scheduleDays?: number[];
  enabled?: boolean;
  reminderTime?: string | null;
  createdAt?: string;
}

export interface DiaryHabitsState {
  habits: DiaryHabitDef[];
  /** Date YYYY-MM-DD -> deduplicated list of completed habit IDs */
  completedByDate: Record<string, string[]>;
  personalGoal: string;
  personalGoalUpdatedAt?: string;
  updatedAt: string;
}

export const DIARY_HABITS_STORAGE_KEY = 'arya_diary_habits_v1';

export const HABIT_ICON_CHOICES: readonly { id: HabitIconId; label: string }[] = [
  { id: 'heart', label: 'Heart' },
  { id: 'water', label: 'Water' },
  { id: 'book', label: 'Read' },
  { id: 'sunny', label: 'Outdoor' },
  { id: 'sparkles', label: 'Reflect' },
  { id: 'fitness', label: 'Exercise' },
  { id: 'moon', label: 'Rest' },
  { id: 'pencil', label: 'Write' },
  { id: 'musical-notes', label: 'Music' },
  { id: 'people', label: 'Together' },
];

export const DEFAULT_DIARY_HABITS: DiaryHabitDef[] = [
  { id: 'gratitude', label: 'Gratitude note', icon: 'heart', enabled: true },
  { id: 'water', label: 'Hydration', icon: 'water', enabled: true },
  { id: 'reading', label: 'Read 10 mins', icon: 'book', enabled: true },
  { id: 'walk', label: 'Fresh air walk', icon: 'sunny', enabled: true },
];

const VALID_ICONS = new Set<HabitIconId>(HABIT_ICON_CHOICES.map((c) => c.id));

export function createDefaultDiaryHabitsState(): DiaryHabitsState {
  const now = new Date().toISOString();
  return {
    habits: DEFAULT_DIARY_HABITS.map((h) => ({ ...h })),
    completedByDate: {},
    personalGoal: 'Write one honest memory every day.',
    personalGoalUpdatedAt: now,
    updatedAt: now,
  };
}

export function isHabitScheduledOnDate(habit: DiaryHabitDef, ymd: string): boolean {
  if (habit.enabled === false) return false;
  if (!Array.isArray(habit.scheduleDays) || habit.scheduleDays.length === 0) return true;
  const ts = Date.parse(`${ymd}T12:00:00Z`);
  if (Number.isNaN(ts)) return true;
  const dow = new Date(ts).getUTCDay();
  return habit.scheduleDays.includes(dow);
}

export function getHabitsForDate(state: DiaryHabitsState, ymd: string): DiaryHabitDef[] {
  return state.habits.filter((h) => isHabitScheduledOnDate(h, ymd));
}

export function toggleHabitForDate(
  state: DiaryHabitsState,
  ymd: string,
  habitId: string,
): DiaryHabitsState {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return state;
  const existing = Array.from(new Set(state.completedByDate[ymd] ?? []));
  const nextList = existing.includes(habitId)
    ? existing.filter((id) => id !== habitId)
    : [...existing, habitId];
  return {
    ...state,
    completedByDate: { ...state.completedByDate, [ymd]: nextList },
    updatedAt: new Date().toISOString(),
  };
}

export function createCustomHabit(
  state: DiaryHabitsState,
  input: {
    label: string;
    description?: string;
    icon?: HabitIconId;
    scheduleDays?: number[];
    reminderTime?: string | null;
  },
): DiaryHabitsState {
  const cleanLabel = input.label.trim().slice(0, 64);
  if (!cleanLabel) return state;
  const cleanDays = Array.isArray(input.scheduleDays)
    ? Array.from(new Set(input.scheduleDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort()
    : undefined;
  const newHabit: DiaryHabitDef = {
    id: `hab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: cleanLabel,
    description: input.description?.trim().slice(0, 140) || undefined,
    icon: input.icon && VALID_ICONS.has(input.icon) ? input.icon : 'sparkles',
    scheduleDays: cleanDays && cleanDays.length > 0 && cleanDays.length < 7 ? cleanDays : undefined,
    enabled: true,
    reminderTime: input.reminderTime?.trim() || null,
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    habits: [...state.habits, newHabit],
    updatedAt: new Date().toISOString(),
  };
}

export function updateCustomHabit(
  state: DiaryHabitsState,
  habitId: string,
  patch: {
    label?: string;
    description?: string;
    icon?: HabitIconId;
    scheduleDays?: number[];
    enabled?: boolean;
    reminderTime?: string | null;
  },
): DiaryHabitsState {
  return {
    ...state,
    habits: state.habits.map((h) => {
      if (h.id !== habitId) return h;
      const cleanLabel = patch.label !== undefined ? patch.label.trim().slice(0, 64) || h.label : h.label;
      const cleanDays =
        patch.scheduleDays !== undefined
          ? Array.from(
              new Set(patch.scheduleDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
            ).sort()
          : h.scheduleDays;
      return {
        ...h,
        label: cleanLabel,
        description:
          patch.description !== undefined
            ? patch.description.trim().slice(0, 140) || undefined
            : h.description,
        icon: patch.icon && VALID_ICONS.has(patch.icon) ? patch.icon : h.icon,
        scheduleDays: cleanDays && cleanDays.length > 0 && cleanDays.length < 7 ? cleanDays : undefined,
        enabled: patch.enabled !== undefined ? patch.enabled : h.enabled ?? true,
        reminderTime: patch.reminderTime !== undefined ? patch.reminderTime : h.reminderTime,
      };
    }),
    updatedAt: new Date().toISOString(),
  };
}

export function deleteCustomHabit(state: DiaryHabitsState, habitId: string): DiaryHabitsState {
  return {
    ...state,
    habits: state.habits.filter((h) => h.id !== habitId),
    updatedAt: new Date().toISOString(),
  };
}

export function savePersonalGoalState(state: DiaryHabitsState, goalText: string): DiaryHabitsState {
  const now = new Date().toISOString();
  return {
    ...state,
    personalGoal: goalText.trim().slice(0, 160),
    personalGoalUpdatedAt: now,
    updatedAt: now,
  };
}

export function getHabitDayProgress(
  state: DiaryHabitsState,
  ymd: string,
): { completed: number; total: number; pct: number } {
  const active = getHabitsForDate(state, ymd);
  const doneSet = new Set(state.completedByDate[ymd] ?? []);
  const completed = active.filter((h) => doneSet.has(h.id)).length;
  const total = active.length;
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { completed, total, pct };
}

export function getHabitWeeklyProgress(
  state: DiaryHabitsState,
  endYmd: string,
): { completedCount: number; scheduledCount: number; pct: number } {
  const cursor = Date.parse(`${endYmd}T12:00:00Z`);
  if (Number.isNaN(cursor)) return { completedCount: 0, scheduledCount: 0, pct: 0 };
  let completedCount = 0;
  let scheduledCount = 0;
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(cursor - i * 86400000);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    const p = getHabitDayProgress(state, key);
    completedCount += p.completed;
    scheduledCount += p.total;
  }
  const pct = scheduledCount > 0 ? Math.round((completedCount / scheduledCount) * 100) : 0;
  return { completedCount, scheduledCount, pct };
}

export function getHabitCompletionStreak(
  state: DiaryHabitsState,
  todayYmd: string,
): number {
  let streak = 0;
  const cursor = Date.parse(`${todayYmd}T12:00:00Z`);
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
        completedByDate[k] = Array.from(
          new Set(v.filter((id): id is string => typeof id === 'string' && id.length > 0)),
        );
      }
    }
  }
  const habits: DiaryHabitDef[] = Array.isArray(r.habits)
    ? r.habits
        .filter((h): h is DiaryHabitDef => Boolean(h && typeof h.id === 'string' && typeof h.label === 'string' && h.label.trim()))
        .map((h) => ({
          id: h.id,
          label: h.label.trim().slice(0, 64),
          description: typeof h.description === 'string' ? h.description.slice(0, 140) : undefined,
          icon: VALID_ICONS.has(h.icon) ? h.icon : 'sparkles',
          scheduleDays: Array.isArray(h.scheduleDays)
            ? h.scheduleDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
            : undefined,
          enabled: h.enabled !== false,
          reminderTime: typeof h.reminderTime === 'string' ? h.reminderTime : null,
          createdAt: typeof h.createdAt === 'string' ? h.createdAt : undefined,
        }))
    : def.habits;

  return {
    habits,
    completedByDate,
    personalGoal: typeof r.personalGoal === 'string' ? r.personalGoal.slice(0, 160) : def.personalGoal,
    personalGoalUpdatedAt: typeof r.personalGoalUpdatedAt === 'string' ? r.personalGoalUpdatedAt : undefined,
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
