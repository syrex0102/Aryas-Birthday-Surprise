/**
 * Stage 10A: Daily Diary Reminder scheduler using already-installed expo-notifications.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

export interface DiaryReminderSettings {
  enabled: boolean;
  hour: number;
  minute: number;
  notificationId: string | null;
}

const STORAGE_KEY = 'arya_diary_reminder_v1';

export const DEFAULT_DIARY_REMINDER: DiaryReminderSettings = {
  enabled: false,
  hour: 21,
  minute: 0,
  notificationId: null,
};

export async function loadDiaryReminder(): Promise<DiaryReminderSettings> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DIARY_REMINDER;
    return { ...DEFAULT_DIARY_REMINDER, ...(JSON.parse(raw) as Partial<DiaryReminderSettings>) };
  } catch {
    return DEFAULT_DIARY_REMINDER;
  }
}

export async function saveDiaryReminder(next: DiaryReminderSettings): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
}

export async function toggleDailyDiaryReminder(
  enable: boolean,
  hour = 21,
  minute = 0,
): Promise<DiaryReminderSettings> {
  const prev = await loadDiaryReminder();
  if (prev.notificationId) {
    await Notifications.cancelScheduledNotificationAsync(prev.notificationId).catch(() => undefined);
  }
  if (!enable) {
    const off: DiaryReminderSettings = { enabled: false, hour, minute, notificationId: null };
    await saveDiaryReminder(off);
    return off;
  }
  const perms = await Notifications.getPermissionsAsync();
  const granted =
    perms.status === 'granted' ||
    (await Notifications.requestPermissionsAsync()).status === 'granted';
  if (!granted) {
    const denied: DiaryReminderSettings = { enabled: false, hour, minute, notificationId: null };
    await saveDiaryReminder(denied);
    throw new Error('Notification permission is required for diary reminders.');
  }
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Our Shared Journal',
      body: 'Take a quiet moment to write today’s memory.',
      data: { type: 'diary_reminder' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
    },
  });
  const saved: DiaryReminderSettings = { enabled: true, hour, minute, notificationId: id };
  await saveDiaryReminder(saved);
  return saved;
}
