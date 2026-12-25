/**
 * Lightweight, deduplicated Celebration Event bus synced optionally by eventId
 * across devices without streaming animation frames or blocking input.
 */
export interface CelebrationEventPayload {
  id: string;
  title: string;
  subtitle?: string;
  accent?: string;
}

type CelebrationListener = (ev: CelebrationEventPayload) => void;

const listeners = new Set<CelebrationListener>();
const shownIds = new Set<string>();

export function subscribeCelebrations(listener: CelebrationListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function triggerCelebration(ev: CelebrationEventPayload): boolean {
  if (!ev.id || shownIds.has(ev.id)) return false;
  shownIds.add(ev.id);
  if (shownIds.size > 120) {
    const first = shownIds.values().next().value;
    if (first) shownIds.delete(first);
  }
  listeners.forEach((cb) => cb(ev));
  return true;
}
