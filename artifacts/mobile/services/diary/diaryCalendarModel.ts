/**
 * Pure Diary Calendar Event Model & Leap-Year Date Math (zero native imports for clean unit testing).
 */

export type DiaryCalendarCategory =
  | 'memory'
  | 'anniversary'
  | 'birthday'
  | 'milestone'
  | 'important'
  | 'reminder'
  | 'event'
  | 'note';

export interface DiaryCalendarEvent {
  id: string;
  dateYmd: string;
  title: string;
  description?: string;
  timeLabel?: string;
  category: DiaryCalendarCategory;
  accentColor: string;
  icon: string;
  reminderEnabled?: boolean;
  notificationId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CALENDAR_CATEGORY_META: Record<
  DiaryCalendarCategory,
  { label: string; color: string; icon: string }
> = {
  memory: { label: 'Special Memory', color: '#F472B6', icon: 'sparkles' },
  anniversary: { label: 'Anniversary', color: '#FB7185', icon: 'heart' },
  birthday: { label: 'Birthday', color: '#FACC15', icon: 'gift' },
  milestone: { label: 'Milestone', color: '#C084FC', icon: 'trophy' },
  important: { label: 'Important Date', color: '#F59E0B', icon: 'star' },
  reminder: { label: 'Reminder', color: '#38BDF8', icon: 'notifications' },
  event: { label: 'Event', color: '#34D399', icon: 'calendar' },
  note: { label: 'Daily Note', color: '#E2E8F0', icon: 'document-text' },
};

export function isValidYmd(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const [yStr, mStr, dStr] = ymd.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (m < 1 || m > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function getCalendarMonthMeta(monthOffset: number, anchorDate = new Date()): {
  year: number;
  monthIndex: number;
  ym: string;
  label: string;
  daysInMonth: number;
  startWeekday: number;
} {
  const viewDate = new Date(
    Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth() + monthOffset, 1),
  );
  const year = viewDate.getUTCFullYear();
  const monthIndex = viewDate.getUTCMonth();
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const startWeekday = (viewDate.getUTCDay() + 6) % 7;
  const ym = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const label = viewDate.toLocaleDateString([], { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { year, monthIndex, ym, label, daysInMonth, startWeekday };
}

export function sanitizeCalendarEvents(raw: unknown): DiaryCalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: DiaryCalendarEvent[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<DiaryCalendarEvent>;
    if (typeof r.id !== 'string' || typeof r.title !== 'string' || !r.title.trim()) continue;
    if (typeof r.dateYmd !== 'string' || !isValidYmd(r.dateYmd)) continue;
    const cat: DiaryCalendarCategory =
      r.category && r.category in CALENDAR_CATEGORY_META ? r.category : 'memory';
    const meta = CALENDAR_CATEGORY_META[cat];
    out.push({
      id: r.id,
      dateYmd: r.dateYmd,
      title: r.title.trim().slice(0, 80),
      description: typeof r.description === 'string' ? r.description.trim().slice(0, 400) : undefined,
      timeLabel: typeof r.timeLabel === 'string' && r.timeLabel.trim() ? r.timeLabel.trim().slice(0, 16) : undefined,
      category: cat,
      accentColor: typeof r.accentColor === 'string' ? r.accentColor : meta.color,
      icon: typeof r.icon === 'string' ? r.icon : meta.icon,
      reminderEnabled: Boolean(r.reminderEnabled),
      notificationId: typeof r.notificationId === 'string' ? r.notificationId : null,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
    });
  }
  return out;
}

export function getEventsForDate(
  events: DiaryCalendarEvent[],
  dateYmd: string,
): DiaryCalendarEvent[] {
  return events
    .filter((ev) => ev.dateYmd === dateYmd)
    .sort((a, b) => (a.timeLabel ?? '').localeCompare(b.timeLabel ?? '') || a.createdAt.localeCompare(b.createdAt));
}

export function upsertCalendarEventInList(
  events: DiaryCalendarEvent[],
  input: {
    id?: string;
    dateYmd: string;
    title: string;
    description?: string;
    timeLabel?: string;
    category: DiaryCalendarCategory;
    accentColor?: string;
    icon?: string;
    reminderEnabled?: boolean;
    notificationId?: string | null;
  },
): { events: DiaryCalendarEvent[]; saved: DiaryCalendarEvent } {
  const prev = input.id ? events.find((e) => e.id === input.id) : undefined;
  const now = new Date().toISOString();
  const meta = CALENDAR_CATEGORY_META[input.category];
  const saved: DiaryCalendarEvent = {
    id: prev?.id ?? input.id ?? `cal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    dateYmd: input.dateYmd,
    title: input.title.trim().slice(0, 80),
    description: input.description?.trim().slice(0, 400) || undefined,
    timeLabel: input.timeLabel?.trim().slice(0, 16) || undefined,
    category: input.category,
    accentColor: input.accentColor ?? meta.color,
    icon: input.icon ?? meta.icon,
    reminderEnabled: Boolean(input.reminderEnabled),
    notificationId: input.notificationId !== undefined ? input.notificationId : (prev?.notificationId ?? null),
    createdAt: prev?.createdAt ?? now,
    updatedAt: now,
  };
  const next = [saved, ...events.filter((e) => e.id !== saved.id)].slice(0, 300);
  return { events: next, saved };
}

export function removeCalendarEventFromList(
  events: DiaryCalendarEvent[],
  id: string,
): { events: DiaryCalendarEvent[]; removed: DiaryCalendarEvent | null } {
  const removed = events.find((e) => e.id === id) ?? null;
  return { events: events.filter((e) => e.id !== id), removed };
}
