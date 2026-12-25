import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultDiaryHabitsState,
  getHabitCompletionStreak,
  sanitizeDiaryHabitsState,
  toggleHabitForDate,
} from '../diaryHabits.ts';

test('Diary habits toggle per date and compute consecutive streak accurately', () => {
  let s = createDefaultDiaryHabitsState();
  s = toggleHabitForDate(s, '2026-12-23', 'gratitude');
  s = toggleHabitForDate(s, '2026-12-24', 'reading');
  s = toggleHabitForDate(s, '2026-12-25', 'water');
  assert.equal(getHabitCompletionStreak(s, '2026-12-25'), 3);

  s = toggleHabitForDate(s, '2026-12-25', 'water');
  assert.equal(getHabitCompletionStreak(s, '2026-12-25'), 0);

  const sanitized = sanitizeDiaryHabitsState({ completedByDate: { bad: [1, 2], '2026-12-24': ['reading', 42] } });
  assert.deepEqual(sanitized.completedByDate, { '2026-12-24': ['reading'] });
});
