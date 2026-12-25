/**
 * Interactive Diary Calendar Events, Special Memories, Anniversaries, Birthdays & Reminders.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CALENDAR_CATEGORY_META,
  getCalendarMonthMeta,
  getEventsForDate,
  isValidYmd,
  removeCalendarEventFromList,
  sanitizeCalendarEvents,
  upsertCalendarEventInList,
  type DiaryCalendarCategory,
  type DiaryCalendarEvent,
} from './diaryCalendarModel.ts';

export {
  CALENDAR_CATEGORY_META,
  getCalendarMonthMeta,
  getEventsForDate,
  isValidYmd,
  removeCalendarEventFromList,
  sanitizeCalendarEvents,
  upsertCalendarEventInList,
  type DiaryCalendarCategory,
  type DiaryCalendarEvent,
};

export const DIARY_CALENDAR_EVENTS_KEY = 'arya_diary_calendar_events_v1';

export async function loadCalendarEvents(): Promise<DiaryCalendarEvent[]> {
  try {
    const raw = await AsyncStorage.getItem(DIARY_CALENDAR_EVENTS_KEY);
    if (!raw) return [];
    return sanitizeCalendarEvents(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function saveCalendarEvents(events: DiaryCalendarEvent[]): Promise<void> {
  await AsyncStorage.setItem(DIARY_CALENDAR_EVENTS_KEY, JSON.stringify(events)).catch(() => undefined);
}
