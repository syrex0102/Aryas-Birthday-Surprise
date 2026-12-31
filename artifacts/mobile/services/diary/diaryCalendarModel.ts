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

export type CalendarRepeatRule = 'none' | 'weekly' | 'monthly' | 'yearly';

export interface DiaryCalendarEvent {
  id: string;
  dateYmd: string;
  title: string;
  description?: string;
  timeLabel?: string;
  category: DiaryCalendarCategory;
  accentColor: string;
  icon: string;
  repeatRule?: CalendarRepeatRule;
  linkedPhotoId?: number | null;
  linkedMemoryLabel?: string | null;
  authorRole?: 'primary' | 'paired';
  rev?: number;
  deletedAt?: string | null;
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
    repeatRule?: CalendarRepeatRule;
    linkedPhotoId?: number | null;
    linkedMemoryLabel?: string | null;
    authorRole?: 'primary' | 'paired';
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
    repeatRule: input.repeatRule ?? prev?.repeatRule ?? 'none',
    linkedPhotoId: input.linkedPhotoId !== undefined ? input.linkedPhotoId : (prev?.linkedPhotoId ?? null),
    linkedMemoryLabel:
      input.linkedMemoryLabel !== undefined ? input.linkedMemoryLabel : (prev?.linkedMemoryLabel ?? null),
    authorRole: input.authorRole ?? prev?.authorRole,
    rev: (prev?.rev ?? 0) + 1,
    deletedAt: null,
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

function daysInUtcMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function parseYmdParts(ymd: string): { y: number; m: number; d: number } | null {
  if (!isValidYmd(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return { y, m, d };
}

function formatYmdParts(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Timezone/DST-safe Gregorian calendar match for recurring special moments.
 */
export function isEventActiveOnDate(ev: DiaryCalendarEvent, targetYmd: string): boolean {
  if (ev.deletedAt) return false;
  if (ev.dateYmd === targetYmd) return true;
  const rule = ev.repeatRule ?? 'none';
  if (rule === 'none' || targetYmd < ev.dateYmd) return false;

  const start = parseYmdParts(ev.dateYmd);
  const cur = parseYmdParts(targetYmd);
  if (!start || !cur) return false;

  if (rule === 'weekly') {
    const t0 = Date.UTC(start.y, start.m - 1, start.d);
    const t1 = Date.UTC(cur.y, cur.m - 1, cur.d);
    const diffDays = Math.round((t1 - t0) / 86_400_000);
    return diffDays >= 0 && diffDays % 7 === 0;
  }
  if (rule === 'monthly') {
    const clampedDay = Math.min(start.d, daysInUtcMonth(cur.y, cur.m));
    return cur.d === clampedDay;
  }
  // yearly
  if (cur.m !== start.m) return false;
  const clampedDay = Math.min(start.d, daysInUtcMonth(cur.y, cur.m));
  return cur.d === clampedDay;
}

/**
 * Returns the next active YYYY-MM-DD occurrence on or after `todayYmd`, using pure UTC calendar math
 * so local daylight-saving transitions never drift dates by a day.
 */
export function getNextOccurrenceYmd(ev: DiaryCalendarEvent, todayYmd: string): string | null {
  if (ev.deletedAt) return null;
  const start = parseYmdParts(ev.dateYmd);
  const today = parseYmdParts(todayYmd);
  if (!start || !today) return null;

  const rule = ev.repeatRule ?? 'none';
  if (ev.dateYmd >= todayYmd) return ev.dateYmd;
  if (rule === 'none') return null;

  if (rule === 'weekly') {
    const t0 = Date.UTC(start.y, start.m - 1, start.d);
    const t1 = Date.UTC(today.y, today.m - 1, today.d);
    const diffDays = Math.floor((t1 - t0) / 86_400_000);
    const rem = ((diffDays % 7) + 7) % 7;
    const addDays = rem === 0 ? 0 : 7 - rem;
    const nextDt = new Date(t1 + addDays * 86_400_000);
    return nextDt.toISOString().slice(0, 10);
  }
  if (rule === 'monthly') {
    let candY = today.y;
    let candM = today.m;
    let candDay = Math.min(start.d, daysInUtcMonth(candY, candM));
    let candYmd = formatYmdParts(candY, candM, candDay);
    if (candYmd < todayYmd) {
      candM += 1;
      if (candM > 12) {
        candM = 1;
        candY += 1;
      }
      candDay = Math.min(start.d, daysInUtcMonth(candY, candM));
      candYmd = formatYmdParts(candY, candM, candDay);
    }
    return candYmd;
  }
  // yearly
  let candY = today.y;
  let candDay = Math.min(start.d, daysInUtcMonth(candY, start.m));
  let candYmd = formatYmdParts(candY, start.m, candDay);
  if (candYmd < todayYmd) {
    candY += 1;
    candDay = Math.min(start.d, daysInUtcMonth(candY, start.m));
    candYmd = formatYmdParts(candY, start.m, candDay);
  }
  return candYmd;
}

export function computeEventCountdownDays(ev: DiaryCalendarEvent, todayYmd: string): number | null {
  const nextYmd = getNextOccurrenceYmd(ev, todayYmd);
  if (!nextYmd) return null;
  const n = parseYmdParts(nextYmd);
  const t = parseYmdParts(todayYmd);
  if (!n || !t) return null;
  return Math.max(
    0,
    Math.round((Date.UTC(n.y, n.m - 1, n.d) - Date.UTC(t.y, t.m - 1, t.d)) / 86_400_000),
  );
}

/**
 * Deterministic synced merge by `rev` + `updatedAt`, preventing duplicate reminders.
 */
export function mergeSyncedCalendarEvents(
  localEvents: DiaryCalendarEvent[],
  remoteEvents: DiaryCalendarEvent[],
  deletedIds: ReadonlySet<string>,
): DiaryCalendarEvent[] {
  const map = new Map<string, DiaryCalendarEvent>();
  for (const ev of localEvents) {
    if (!deletedIds.has(ev.id) && !ev.deletedAt) map.set(ev.id, ev);
  }
  for (const r of remoteEvents) {
    if (deletedIds.has(r.id) || r.deletedAt) {
      map.delete(r.id);
      continue;
    }
    const existing = map.get(r.id);
    if (!existing) {
      map.set(r.id, r);
      continue;
    }
    const rRev = r.rev ?? 0;
    const eRev = existing.rev ?? 0;
    if (rRev > eRev || (rRev === eRev && r.updatedAt > existing.updatedAt)) {
      // Preserve local device's scheduled notification handle so reschedules never leak duplicates
      map.set(r.id, {
        ...r,
        notificationId: existing.notificationId ?? r.notificationId ?? null,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.dateYmd.localeCompare(b.dateYmd));
}
