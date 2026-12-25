import type { AppIconName } from '@/components/AppIcon';

export interface InAppNotificationPayload {
  id: string;
  title: string;
  body: string;
  icon?: AppIconName;
  accentColor?: string;
  route?: string;
  read: boolean;
  createdAtMs: number;
}

type NotificationListener = (items: InAppNotificationPayload[]) => void;

const MAX_ITEMS = 20;
let history: InAppNotificationPayload[] = [];
const listeners = new Set<NotificationListener>();

function emit() {
  const snapshot = [...history];
  for (const l of listeners) l(snapshot);
}

export function subscribeInAppNotifications(listener: NotificationListener): () => void {
  listeners.add(listener);
  listener([...history]);
  return () => {
    listeners.delete(listener);
  };
}

export function pushInAppNotification(input: {
  title: string;
  body: string;
  icon?: AppIconName;
  accentColor?: string;
  route?: string;
}): InAppNotificationPayload {
  const item: InAppNotificationPayload = {
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: input.title.trim() || 'Private Update',
    body: input.body.trim(),
    icon: input.icon ?? 'heart-filled',
    accentColor: input.accentColor ?? '#FF5AA8',
    route: input.route,
    read: false,
    createdAtMs: Date.now(),
  };
  history = [item, ...history].slice(0, MAX_ITEMS);
  emit();
  return item;
}

export function markInAppNotificationRead(id: string): void {
  history = history.map((n) => (n.id === id ? { ...n, read: true } : n));
  emit();
}

export function dismissInAppNotification(id: string): void {
  history = history.filter((n) => n.id !== id);
  emit();
}

export function getInAppNotificationsSnapshot(): InAppNotificationPayload[] {
  return [...history];
}
