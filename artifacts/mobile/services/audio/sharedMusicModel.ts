// Pure model for encrypted shared music records (Section 13).

export type ListenSyncKind = 'state' | 'seek' | 'stop';
export type ListenSyncOrigin = 'live' | 'persisted';

export interface ListenSyncOrderState {
  sessionId: string;
  seq: number;
  /** Shared monotonic command epoch; higher epoch always supersedes older commands across both devices. */
  epoch?: number;
  senderDeviceId?: string;
  sentAtMs: number;
  origin?: ListenSyncOrigin;
}

// Keep threshold high enough that normal mobile network/decode jitter never
// triggers an ExoPlayer seek (which causes 1-2s silence during smooth playback).
export const LISTEN_DRIFT_SEEK_THRESHOLD_SEC = 5.0;
export const LISTEN_DRIFT_SEEK_COOLDOWN_MS = 15000;
export const LISTEN_LATENCY_COMP_SEC = 0.12;

/**
 * Decides whether a shared-music update must be applied. Ordering is based on
 * the sender app session and its sequence number, never on comparing two
 * phones' wall clocks. A fresh live session always wins over old stored state.
 */
export function shouldAcceptListenSync(params: {
  previous: ListenSyncOrderState | null;
  next: ListenSyncOrderState;
}): boolean {
  const { previous, next } = params;
  if (!previous) return true;
  // Shared Lamport epoch prevents delayed drift pulses or echoes from reverting a newer track choice!
  const prevEpoch = typeof previous.epoch === 'number' && previous.epoch > 0 ? previous.epoch : 0;
  const nextEpoch = typeof next.epoch === 'number' && next.epoch > 0 ? next.epoch : 0;
  if (prevEpoch > 0 && nextEpoch > 0) {
    if (nextEpoch < prevEpoch) return false;
    if (nextEpoch > prevEpoch) return true;
    // Equal epoch tie-break: deterministic deviceId order, then sender seq.
    if (previous.senderDeviceId && next.senderDeviceId && previous.senderDeviceId !== next.senderDeviceId) {
      return next.senderDeviceId.toLowerCase() < previous.senderDeviceId.toLowerCase();
    }
  }
  if (previous.sessionId !== next.sessionId) {
    // A new app session on the partner phone starts a fresh sequence. The
    // receive layer separately drops old stored snapshots and stale history.
    return true;
  }
  if (next.seq > 0 && previous.seq > 0) {
    return next.seq > previous.seq;
  }
  // Legacy payloads without a sequence number fall back to receipt order.
  return next.sentAtMs > previous.sentAtMs;
}

/**
 * Computes the playback position the receiver should be at right now.
 * Live messages use the receive time plus a small latency allowance, so phone
 * clock offsets never move the timeline. Stored records add the elapsed time
 * since the record was written, limited to a safe range.
 */
export function computeListenTargetPositionSec(params: {
  positionSec: number;
  isPlaying: boolean;
  sentAtMs: number;
  receivedAtMs: number;
  origin: ListenSyncOrigin;
  durationSec: number;
  latencyCompSec?: number;
}): number {
  const base = Number.isFinite(params.positionSec) ? Math.max(0, params.positionSec) : 0;
  const latency = Number.isFinite(params.latencyCompSec)
    ? Math.max(0, params.latencyCompSec as number)
    : LISTEN_LATENCY_COMP_SEC;
  let elapsed = 0;
  if (params.isPlaying) {
    if (params.origin === 'live') {
      elapsed = latency;
    } else {
      const rawAge = (params.receivedAtMs - params.sentAtMs) / 1000;
      elapsed = Number.isFinite(rawAge) ? Math.min(600, Math.max(0, rawAge)) : 0;
    }
  }
  const duration = Number.isFinite(params.durationSec) && params.durationSec > 0 ? params.durationSec : 0;
  const maxPos = duration > 0 ? Math.max(0, duration - 0.25) : Number.MAX_SAFE_INTEGER;
  return Math.min(maxPos, Math.max(0, base + elapsed));
}

export function shouldSeekForDrift(currentSec: number, targetSec: number): boolean {
  if (!Number.isFinite(currentSec) || !Number.isFinite(targetSec)) return false;
  return Math.abs(currentSec - targetSec) > LISTEN_DRIFT_SEEK_THRESHOLD_SEC;
}

/**
 * Deterministic tie-breaker when both phones tap Sync ON at almost the same moment.
 * Returns true if `incomingDeviceId` should win over `localDeviceId` when both
 * devices independently started a session within the race window.
 */
export function shouldRemoteWinSimultaneousSync(params: {
  localDeviceId: string;
  incomingDeviceId: string;
  localTrackId: string;
  incomingTrackId: string;
  localStartedAtMs: number;
  receivedAtMs: number;
  raceWindowMs?: number;
}): boolean {
  if (!params.localTrackId || !params.incomingTrackId) return false;
  if (params.localTrackId === params.incomingTrackId) return false;
  const windowMs = params.raceWindowMs ?? 4500;
  if (params.localStartedAtMs <= 0) return false;
  if (params.receivedAtMs - params.localStartedAtMs > windowMs) return false;
  return params.incomingDeviceId.toLowerCase() < params.localDeviceId.toLowerCase();
}

export const MUSIC_PLAYBACK_RECORD_TYPE = 'music_playback' as const;
export const MUSIC_PLAYLIST_RECORD_TYPE = 'music_playlist' as const;
export const MUSIC_PLAYBACK_RECORD_ID = 'now-playing';
export const MUSIC_PLAYLIST_RECORD_ID = 'our-playlist';

export interface MusicPlaybackPayload {
  trackId: string;
  trackTitle: string;
  isPlaying: boolean;
  positionSec: number;
  senderName: string;
  senderRole: 'primary' | 'paired';
  senderDeviceId: string;
  updatedAtIso: string;
}

export interface MusicPlaylistPayload {
  trackIds: string[];
  authorName: string;
  updatedAtIso: string;
}

export interface SharedRecordLike {
  id: string;
  recordType: string;
  ownerDeviceId: string;
  ownerRole: 'primary' | 'paired';
  deletedAt?: string | null;
  updatedAt: string;
  data: Record<string, unknown> | null;
}

export function buildMusicPlaybackPayload(params: {
  trackId: string;
  trackTitle: string;
  isPlaying: boolean;
  positionSec: number;
  senderName: string;
  senderRole: 'primary' | 'paired';
  senderDeviceId: string;
  updatedAtIso?: string;
}): MusicPlaybackPayload {
  return {
    trackId: params.trackId,
    trackTitle: params.trackTitle,
    isPlaying: params.isPlaying,
    positionSec: Math.max(0, Number.isFinite(params.positionSec) ? params.positionSec : 0),
    senderName: params.senderName,
    senderRole: params.senderRole,
    senderDeviceId: params.senderDeviceId,
    updatedAtIso: params.updatedAtIso ?? new Date().toISOString(),
  };
}

export function parseMusicPlaybackPayload(raw: unknown): MusicPlaybackPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.trackId !== 'string' || !v.trackId) return null;
  if (typeof v.senderDeviceId !== 'string' || !v.senderDeviceId) return null;
  const role = v.senderRole === 'paired' ? 'paired' : v.senderRole === 'primary' ? 'primary' : null;
  if (!role) return null;
  const updatedAtIso =
    typeof v.updatedAtIso === 'string' && !Number.isNaN(Date.parse(v.updatedAtIso))
      ? v.updatedAtIso
      : new Date(0).toISOString();
  return {
    trackId: v.trackId,
    trackTitle: typeof v.trackTitle === 'string' ? v.trackTitle : '',
    isPlaying: Boolean(v.isPlaying),
    positionSec: typeof v.positionSec === 'number' && v.positionSec >= 0 ? v.positionSec : 0,
    senderName: typeof v.senderName === 'string' && v.senderName ? v.senderName : 'Partner',
    senderRole: role,
    senderDeviceId: v.senderDeviceId,
    updatedAtIso,
  };
}

/** Latest shared playback record written by another device. */
export function pickPartnerPlayback(
  records: SharedRecordLike[],
  myDeviceId: string | null,
): MusicPlaybackPayload | null {
  if (!myDeviceId) return null;
  let best: MusicPlaybackPayload | null = null;
  for (const rec of records) {
    if (rec.recordType !== MUSIC_PLAYBACK_RECORD_TYPE || rec.deletedAt || !rec.data) continue;
    if (rec.ownerDeviceId.toLowerCase() === myDeviceId.toLowerCase()) continue;
    const payload = parseMusicPlaybackPayload(rec.data);
    if (!payload) continue;
    if (!best || Date.parse(payload.updatedAtIso) > Date.parse(best.updatedAtIso)) {
      best = payload;
    }
  }
  return best;
}

export function buildMusicPlaylistPayload(params: {
  trackIds: string[];
  authorName: string;
  updatedAtIso?: string;
}): MusicPlaylistPayload {
  return {
    trackIds: Array.from(new Set(params.trackIds.filter((id) => typeof id === 'string' && id))),
    authorName: params.authorName,
    updatedAtIso: params.updatedAtIso ?? new Date().toISOString(),
  };
}

export function parseMusicPlaylistPayload(raw: unknown): MusicPlaylistPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (!Array.isArray(v.trackIds)) return null;
  return {
    trackIds: Array.from(
      new Set(v.trackIds.filter((id): id is string => typeof id === 'string' && id.length > 0)),
    ),
    authorName: typeof v.authorName === 'string' ? v.authorName : 'Partner',
    updatedAtIso:
      typeof v.updatedAtIso === 'string' && !Number.isNaN(Date.parse(v.updatedAtIso))
        ? v.updatedAtIso
        : new Date(0).toISOString(),
  };
}

/** Merge the shared playlist records from both partners, keeping playlist order. */
export function mergeSharedPlaylists(records: SharedRecordLike[]): string[] {
  const sorted = records
    .filter((r) => r.recordType === MUSIC_PLAYLIST_RECORD_TYPE && !r.deletedAt && r.data)
    .slice()
    .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt));
  const merged: string[] = [];
  for (const rec of sorted) {
    const parsed = parseMusicPlaylistPayload(rec.data);
    if (!parsed) continue;
    for (const id of parsed.trackIds) {
      if (!merged.includes(id)) merged.push(id);
    }
  }
  return merged;
}
