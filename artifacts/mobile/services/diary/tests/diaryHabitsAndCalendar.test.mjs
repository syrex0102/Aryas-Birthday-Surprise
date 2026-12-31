import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createCustomHabit,
  createDefaultDiaryHabitsState,
  deleteCustomHabit,
  getHabitCompletionStreak,
  getHabitDayProgress,
  getHabitWeeklyProgress,
  isHabitScheduledOnDate,
  sanitizeDiaryHabitsState,
  savePersonalGoalState,
  toggleHabitForDate,
  updateCustomHabit,
} from '../diaryHabits.ts';
import {
  computeEventCountdownDays,
  getCalendarMonthMeta,
  getEventsForDate,
  getNextOccurrenceYmd,
  isEventActiveOnDate,
  isValidYmd,
  mergeSyncedCalendarEvents,
  removeCalendarEventFromList,
  sanitizeCalendarEvents,
  upsertCalendarEventInList,
} from '../diaryCalendarModel.ts';
import { buildBackupPayload, mergeBackupData, validateBackupJson } from '../../backup/aryaBackupService.ts';
import { createEmptyArcadeStats } from '../../games/gameStatsStore.ts';
import { createDefaultCollectionState } from '../../collection/collectionCatalog.ts';
import { createDefaultDiaryThemePrefs } from '../diaryThemes.ts';

test('personal goal saves, edits, and deletes persistently without clearing habits', () => {
  let state = createDefaultDiaryHabitsState();
  state = savePersonalGoalState(state, '  Capture one grateful photo daily  ');
  assert.equal(state.personalGoal, 'Capture one grateful photo daily');

  state = toggleHabitForDate(state, '2026-12-25', 'gratitude');
  state = savePersonalGoalState(state, '');
  assert.equal(state.personalGoal, '');
  assert.deepEqual(state.completedByDate['2026-12-25'], ['gratitude']);
});

test('custom habit CRUD, weekday schedules, and historical date completions stay accurate & duplicate-free', () => {
  let state = createDefaultDiaryHabitsState();
  // Create a habit scheduled only on Fridays (UTC weekday 5) & Saturdays (6)
  state = createCustomHabit(state, {
    label: 'Long Weekend Walk',
    description: 'Walk 25 mins together',
    icon: 'fitness',
    scheduleDays: [5, 6],
    reminderTime: '18:30',
  });
  const created = state.habits[state.habits.length - 1];
  assert.equal(created.label, 'Long Weekend Walk');
  assert.equal(isHabitScheduledOnDate(created, '2026-12-25'), true); // Friday
  assert.equal(isHabitScheduledOnDate(created, '2026-12-24'), false); // Thursday

  // Edit & toggle without losing past day records
  state = toggleHabitForDate(state, '2026-12-24', 'gratitude');
  state = toggleHabitForDate(state, '2026-12-25', created.id);
  state = toggleHabitForDate(state, '2026-12-25', 'gratitude');
  state = updateCustomHabit(state, created.id, { label: 'Evening Walk Together' });
  assert.equal(state.habits.find((h) => h.id === created.id)?.label, 'Evening Walk Together');

  // Verify no duplicates on sanitize and historical day counts remain intact
  const sanitized = sanitizeDiaryHabitsState({
    ...state,
    completedByDate: { ...state.completedByDate, '2026-12-25': [created.id, created.id, 'gratitude'] },
  });
  assert.equal(sanitized.completedByDate['2026-12-25'].length, 2);
  assert.equal(getHabitCompletionStreak(sanitized, '2026-12-25'), 2);
  assert.equal(getHabitDayProgress(sanitized, '2026-12-25').completed, 2);
  assert.ok(getHabitWeeklyProgress(sanitized, '2026-12-25').completedCount >= 3);

  state = deleteCustomHabit(state, created.id);
  assert.equal(state.habits.some((h) => h.id === created.id), false);
});

test('calendar date validation, leap-year months, and interactive special event CRUD work accurately', () => {
  assert.equal(isValidYmd('2024-02-29'), true);
  assert.equal(isValidYmd('2026-02-29'), false);
  assert.equal(isValidYmd('2028-02-29'), true);

  const febLeap = getCalendarMonthMeta(0, new Date('2024-02-10T12:00:00Z'));
  assert.equal(febLeap.daysInMonth, 29);
  const febNormal = getCalendarMonthMeta(0, new Date('2026-02-10T12:00:00Z'));
  assert.equal(febNormal.daysInMonth, 28);

  let events = [];
  const res1 = upsertCalendarEventInList(events, {
    dateYmd: '2026-12-26',
    title: 'Midnight Cake Surprise',
    description: 'Candles on the terrace',
    timeLabel: '23:55',
    category: 'anniversary',
    reminderEnabled: true,
  });
  events = res1.events;
  assert.equal(getEventsForDate(events, '2026-12-26').length, 1);

  const edited = upsertCalendarEventInList(events, {
    id: res1.saved.id,
    dateYmd: '2026-12-26',
    title: 'Midnight Terrace Surprise',
    category: 'anniversary',
  });
  events = edited.events;
  assert.equal(events.length, 1);
  assert.equal(events[0].title, 'Midnight Terrace Surprise');

  const safeSanitized = sanitizeCalendarEvents([...events, { id: 'bad', dateYmd: '2026-02-30', title: 'Bad' }]);
  assert.equal(safeSanitized.length, 1);

  const removed = removeCalendarEventFromList(events, res1.saved.id);
  assert.equal(removed.events.length, 0);
});

test('backup payload checksum validates and merges custom habits and calendar events non-destructively', () => {
  const habitsA = createCustomHabit(createDefaultDiaryHabitsState(), { label: 'Habit A', icon: 'heart' });
  const habitsB = createCustomHabit(createDefaultDiaryHabitsState(), { label: 'Habit B', icon: 'book' });
  const evA = upsertCalendarEventInList([], {
    dateYmd: '2026-12-25',
    title: 'Note A',
    category: 'memory',
  }).events;
  const evB = upsertCalendarEventInList([], {
    dateYmd: '2026-12-26',
    title: 'Note B',
    category: 'birthday',
  }).events;

  const incomingPayload = buildBackupPayload({
    arcadeStats: createEmptyArcadeStats(),
    tournaments: [],
    collection: createDefaultCollectionState(),
    diaryThemes: createDefaultDiaryThemePrefs(),
    diaryHabits: habitsB,
    diaryCalendarEvents: evB,
  });
  const check = validateBackupJson(JSON.stringify(incomingPayload));
  assert.equal(check.valid, true);

  const { merged } = mergeBackupData(
    {
      arcadeStats: createEmptyArcadeStats(),
      tournaments: [],
      collection: createDefaultCollectionState(),
      diaryThemes: createDefaultDiaryThemePrefs(),
      diaryHabits: habitsA,
      diaryCalendarEvents: evA,
    },
    incomingPayload.data,
  );
  assert.equal(merged.diaryHabits?.habits.some((h) => h.label === 'Habit A'), true);
  assert.equal(merged.diaryHabits?.habits.some((h) => h.label === 'Habit B'), true);
  assert.equal(merged.diaryCalendarEvents?.length, 2);
});

test('Special Moments calendar handles repeat rules, leap years, UTC countdowns, and synced merge', () => {
  const yearly = upsertCalendarEventInList([], {
    dateYmd: '2024-02-29',
    title: 'Leap Year Promise',
    category: 'anniversary',
    repeatRule: 'yearly',
    authorRole: 'primary',
  }).events[0];

  assert.equal(isEventActiveOnDate(yearly, '2026-02-28'), true);
  assert.equal(getNextOccurrenceYmd(yearly, '2026-02-20'), '2026-02-28');
  assert.equal(computeEventCountdownDays(yearly, '2026-02-20'), 8);

  const monthly31 = upsertCalendarEventInList([], {
    dateYmd: '2026-01-31',
    title: 'Monthly Date Check-in',
    category: 'milestone',
    repeatRule: 'monthly',
  }).events[0];
  assert.equal(isEventActiveOnDate(monthly31, '2026-02-28'), true);

  const localCopy = [{ ...yearly, notificationId: 'local-notif-1', rev: 1 }];
  const remoteNewer = [{ ...yearly, title: 'Updated Promise', notificationId: null, rev: 2, updatedAt: '2026-12-31T10:00:00.000Z' }];
  const merged = mergeSyncedCalendarEvents(localCopy, remoteNewer, new Set());
  assert.equal(merged[0].title, 'Updated Promise');
  // Local reminder ID is preserved so syncing from partner never duplicates reminders
  assert.equal(merged[0].notificationId, 'local-notif-1');
});
