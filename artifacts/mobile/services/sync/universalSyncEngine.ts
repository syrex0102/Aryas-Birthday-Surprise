/**
 * Universal Sync Engine & Durable Offline Recovery Layer (Section 3F, 3H, 15D).
 *
 * Provides:
 * - Schema-versioned typed sync envelopes (`eventId`, `schemaVersion`, `domain`, `seq`, `createdAt`).
 * - Bounded idempotency deduplication across retries, reconnects, and duplicate broadcasts.
 * - Explicit domain-specific conflict resolution (NO unsafe universal last-write-wins).
 * - Coalesced high-frequency dispatch for drawing strokes & mood-light sliders.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const UNIVERSAL_SYNC_SCHEMA_VERSION = 1;

export type SyncDomain =
  | 'canvas'
  | 'mood_lights'
  | 'playlist'
  | 'calendar'
  | 'gift_capsule'
  | 'cinema'
  | 'transfer'
  | 'read_receipts';

export interface SyncEventEnvelope<TPayload = Record<string, unknown>> {
  eventId: string;
  schemaVersion: number;
  domain: SyncDomain;
  sessionId: string;
  senderDeviceId: string;
  seq: number;
  createdAt: string;
  payload: TPayload;
}

export type SyncConflictPolicy =
  | 'ordered_op_log'
  | 'monotonic_revision'
  | 'deterministic_merge'
  | 'surface_conflict'
  | 'state_machine_guarded'
  | 'epoch_seq_authoritative'
  | 'monotonic_non_downgrade';

export const DOMAIN_CONFLICT_POLICIES: Record<SyncDomain, SyncConflictPolicy> = {
  canvas: 'ordered_op_log',
  mood_lights: 'monotonic_revision',
  playlist: 'deterministic_merge',
  calendar: 'surface_conflict',
  gift_capsule: 'state_machine_guarded',
  cinema: 'epoch_seq_authoritative',
  transfer: 'state_machine_guarded',
  read_receipts: 'monotonic_non_downgrade',
};

export function checkPeerSchemaCompatibility(peerVersion: unknown): {
  compatible: boolean;
  requiresUpgrade: boolean;
  message: string | null;
} {
  if (typeof peerVersion !== 'number' || !Number.isFinite(peerVersion)) {
    return { compatible: true, requiresUpgrade: false, message: null };
  }
  if (peerVersion > UNIVERSAL_SYNC_SCHEMA_VERSION) {
    return {
      compatible: false,
      requiresUpgrade: true,
      message: `Partner device uses newer sync protocol v${peerVersion}. Update app for full compatibility.`,
    };
  }
  return { compatible: true, requiresUpgrade: false, message: null };
}

export class BoundedIdempotencySet {
  private readonly maxSize: number;
  private readonly queue: string[] = [];
  private readonly seen = new Set<string>();

  constructor(maxSize = 512) {
    this.maxSize = Math.max(32, maxSize);
  }

  has(eventId: string): boolean {
    return this.seen.has(eventId);
  }

  mark(eventId: string): boolean {
    if (!eventId || this.seen.has(eventId)) return false;
    this.seen.add(eventId);
    this.queue.push(eventId);
    while (this.queue.length > this.maxSize) {
      const oldest = this.queue.shift();
      if (oldest) this.seen.delete(oldest);
    }
    return true;
  }
}

export function validateSyncEnvelope<T>(
  raw: unknown,
  expectedDomain?: SyncDomain,
): raw is SyncEventEnvelope<T> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const r = raw as Partial<SyncEventEnvelope<T>>;
  if (typeof r.eventId !== 'string' || r.eventId.length < 4 || r.eventId.length > 160) return false;
  if (typeof r.schemaVersion !== 'number' || r.schemaVersion < 1) return false;
  if (typeof r.domain !== 'string' || !(r.domain in DOMAIN_CONFLICT_POLICIES)) return false;
  if (expectedDomain && r.domain !== expectedDomain) return false;
  if (typeof r.sessionId !== 'string' || !r.sessionId) return false;
  if (typeof r.senderDeviceId !== 'string' || !r.senderDeviceId) return false;
  if (typeof r.seq !== 'number' || !Number.isFinite(r.seq) || r.seq < 0) return false;
  if (!r.payload || typeof r.payload !== 'object') return false;
  return true;
}

/**
 * Coalesces rapid continuous slider/gesture events to protect battery & network,
 * while guaranteeing final latest value always emits cleanly.
 */
export function createCoalescedDispatcher<T>(
  intervalMs: number,
  flushFn: (latest: T) => void | Promise<void>,
): {
  push: (value: T) => void;
  flushNow: () => void;
  cancel: () => void;
} {
  let latestValue: T | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastRunAt = 0;

  const emit = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (latestValue === null) return;
    const val = latestValue;
    latestValue = null;
    lastRunAt = Date.now();
    void flushFn(val);
  };

  return {
    push(value: T) {
      latestValue = value;
      const elapsed = Date.now() - lastRunAt;
      if (elapsed >= intervalMs && !timer) {
        emit();
        return;
      }
      if (!timer) {
        timer = setTimeout(emit, Math.max(16, intervalMs - elapsed));
      }
    },
    flushNow() {
      emit();
    },
    cancel() {
      latestValue = null;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}

const OFFLINE_SYNC_QUEUE_KEY = 'arya_universal_sync_offline_queue_v1';

export async function enqueueOfflineSyncEvent(envelope: SyncEventEnvelope): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_SYNC_QUEUE_KEY);
    const list: SyncEventEnvelope[] = raw ? (JSON.parse(raw) as SyncEventEnvelope[]) : [];
    if (list.some((e) => e.eventId === envelope.eventId)) return;
    const next = [...list, envelope].slice(-250);
    await AsyncStorage.setItem(OFFLINE_SYNC_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage error safely
  }
}

export async function readOfflineSyncQueue(): Promise<SyncEventEnvelope[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_SYNC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SyncEventEnvelope[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function ackOfflineSyncEvents(ackIds: readonly string[]): Promise<void> {
  if (ackIds.length === 0) return;
  try {
    const ackSet = new Set(ackIds);
    const list = await readOfflineSyncQueue();
    const remaining = list.filter((e) => !ackSet.has(e.eventId));
    await AsyncStorage.setItem(OFFLINE_SYNC_QUEUE_KEY, JSON.stringify(remaining));
  } catch {
    // Ignore storage cleanup error
  }
}
