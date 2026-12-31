// Pure model for encrypted shared music records (Section 13).

export type ListenSyncKind = 'state' | 'seek' | 'stop' | 'ping' | 'pong';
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

export interface ClockOffsetSample {
  rttMs: number;
  /** offsetMs = remoteNowMs - localNowMs (estimated at midpoint of RTT). */
  offsetMs: number;
  recordedAtMs: number;
}

export type DriftCorrectionAction =
  | { kind: 'none'; driftMs: number; targetRate: 1.0 }
  | { kind: 'rate_nudge'; driftMs: number; targetRate: number }
  | { kind: 'hard_seek'; driftMs: number; targetPosSec: number };

// Tight sync thresholds for local offline tracks (25–150ms gentle rate nudge, >150ms clean seek)
export const LISTEN_DRIFT_DEADBAND_MS = 25;
export const LISTEN_DRIFT_HARD_SEEK_MS = 150;
// Keep legacy export stable for existing tests/callers while providing tight sync helpers below.
export const LISTEN_DRIFT_SEEK_THRESHOLD_SEC = 5.0;
export const LISTEN_DRIFT_SEEK_COOLDOWN_MS = 15000;
export const LISTEN_TIGHT_SEEK_COOLDOWN_MS = 1800;
export const LISTEN_LATENCY_COMP_SEC = 0.12;
export const LISTEN_SCHEDULE_MIN_LEAD_MS = 250;
export const LISTEN_SCHEDULE_MAX_LEAD_MS = 500;

/**
 * NTP-style clock offset estimation from ping/pong exchange:
 * t0 = requester send time, t1 = responder receive/send time, t2 = requester receive time.
 */
export function computeClockOffsetSample(params: {
  t0LocalMs: number;
  t1RemoteMs: number;
  t2LocalMs: number;
}): ClockOffsetSample | null {
  const { t0LocalMs, t1RemoteMs, t2LocalMs } = params;
  if (!Number.isFinite(t0LocalMs) || !Number.isFinite(t1RemoteMs) || !Number.isFinite(t2LocalMs)) {
    return null;
  }
  const rttMs = Math.max(0, t2LocalMs - t0LocalMs);
  if (rttMs > 10_000) return null; // Discard badly stalled outlier packets
  const midpointLocal = t0LocalMs + rttMs / 2;
  return {
    rttMs: Math.round(rttMs),
    offsetMs: Math.round(t1RemoteMs - midpointLocal),
    recordedAtMs: t2LocalMs,
  };
}

/**
 * Chooses the most accurate clock offset from the lowest-RTT samples in a window.
 */
export function selectBestClockOffsetMs(samples: ReadonlyArray<ClockOffsetSample>): {
  offsetMs: number;
  rttMs: number;
} {
  if (samples.length === 0) return { offsetMs: 0, rttMs: 0 };
  const sorted = samples.slice().sort((a, b) => a.rttMs - b.rttMs);
  const top = sorted.slice(0, Math.min(3, sorted.length));
  const avgOffset = top.reduce((sum, s) => sum + s.offsetMs, 0) / top.length;
  return {
    offsetMs: Math.round(avgOffset),
    rttMs: top[0].rttMs,
  };
}

/**
 * Computes an RTT-aware future execution instant in shared server/peer time,
 * clamped safely between 250ms and 500ms so both phones trigger locally together.
 */
export function computeScheduledExecuteAtMs(params: {
  nowLocalMs: number;
  clockOffsetMs: number;
  rttMs: number;
}): number {
  const leadMs = Math.max(
    LISTEN_SCHEDULE_MIN_LEAD_MS,
    Math.min(LISTEN_SCHEDULE_MAX_LEAD_MS, Math.round(250 + params.rttMs * 0.65)),
  );
  return Math.round(params.nowLocalMs + params.clockOffsetMs + leadMs);
}

/**
 * Converts a scheduled peer/server execution timestamp back to local wait delay (ms).
 */
export function computeLocalDelayUntilExecutionMs(params: {
  executeAtMs?: number;
  nowLocalMs: number;
  clockOffsetMs: number;
}): number {
  if (typeof params.executeAtMs !== 'number' || !Number.isFinite(params.executeAtMs)) return 0;
  const localTargetMs = params.executeAtMs - params.clockOffsetMs;
  const delta = localTargetMs - params.nowLocalMs;
  return Math.max(0, Math.min(LISTEN_SCHEDULE_MAX_LEAD_MS + 150, Math.round(delta)));
}

/**
 * Computes smooth playback drift correction for offline local tracks:
 *  - |drift| <= 25ms : locked in sync (rate = 1.0)
 *  - 25ms < |drift| <= 150ms : gentle playbackRate nudge (0.97..1.03)
 *  - |drift| > 150ms : clean hard seek (caller enforces cooldown to avoid seek loops)
 */
export function computeDriftCorrectionAction(params: {
  currentPosSec: number;
  targetPosSec: number;
  isPlaying: boolean;
  lastSeekAtMs?: number;
  nowMs?: number;
  cooldownMs?: number;
}): DriftCorrectionAction {
  const { currentPosSec, targetPosSec, isPlaying } = params;
  if (!Number.isFinite(currentPosSec) || !Number.isFinite(targetPosSec)) {
    return { kind: 'none', driftMs: 0, targetRate: 1.0 };
  }
  // positive driftMs means local phone is BEHIND partner (needs to catch up slightly faster)
  const driftMs = Math.round((targetPosSec - currentPosSec) * 1000);
  const absDrift = Math.abs(driftMs);

  if (absDrift <= LISTEN_DRIFT_DEADBAND_MS) {
    return { kind: 'none', driftMs, targetRate: 1.0 };
  }
  if (!isPlaying) {
    return absDrift > LISTEN_DRIFT_HARD_SEEK_MS
      ? { kind: 'hard_seek', driftMs, targetPosSec: Math.max(0, targetPosSec) }
      : { kind: 'none', driftMs, targetRate: 1.0 };
  }
  if (absDrift <= LISTEN_DRIFT_HARD_SEEK_MS) {
    // Scale nudge smoothly from 0.97..1.03 based on signed drift
    const nudge = Math.max(-0.03, Math.min(0.03, (driftMs / LISTEN_DRIFT_HARD_SEEK_MS) * 0.03));
    const targetRate = Math.round((1.0 + nudge) * 1000) / 1000;
    return { kind: 'rate_nudge', driftMs, targetRate };
  }

  const now = params.nowMs ?? Date.now();
  const lastSeek = params.lastSeekAtMs ?? 0;
  const cooldown = params.cooldownMs ?? LISTEN_TIGHT_SEEK_COOLDOWN_MS;
  if (now - lastSeek < cooldown) {
    // Avoid seek loops on low-end devices during cooldown — apply max gentle rate nudge instead.
    return {
      kind: 'rate_nudge',
      driftMs,
      targetRate: driftMs > 0 ? 1.03 : 0.97,
    };
  }
  return { kind: 'hard_seek', driftMs, targetPosSec: Math.max(0, targetPosSec) };
}

export function formatSyncHealthLabel(params: {
  isSyncOn: boolean;
  isSyncing: boolean;
  hasPartner: boolean;
  driftMs: number | null;
}): string {
  if (params.isSyncing) return 'Resyncing…';
  if (!params.isSyncOn) return 'Independent';
  if (!params.hasPartner) return 'Waiting for partner';
  if (params.driftMs === null) return 'In sync';
  const abs = Math.abs(Math.round(params.driftMs));
  if (abs <= LISTEN_DRIFT_DEADBAND_MS) return 'In sync';
  if (abs <= LISTEN_DRIFT_HARD_SEEK_MS) return `~${abs} ms`;
  return `Resyncing (${abs} ms)`;
}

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

/* -------------------------------------------------------------------------- */
/* Our Playlist Studio (Named Custom Playlists + Honest Local File Refs)      */
/* -------------------------------------------------------------------------- */

export const PLAYLIST_STUDIO_RECORD_TYPE = 'playlist_studio' as const;

export interface LocalAudioTrackRef {
  id: string;
  title: string;
  artist: string;
  durationSec: number;
  sha256?: string | null;
  /** Per-device local file URIs — never falsely claimed available on partner phone without local copy. */
  localUriByDeviceId: Record<string, string>;
}

export interface CustomSharedPlaylist {
  id: string;
  name: string;
  trackIds: string[];
  localRefs: LocalAudioTrackRef[];
  authorRole: 'primary' | 'paired';
  rev: number;
  updatedAtIso: string;
}

export type PlaylistTrackAvailability = 'available' | 'partner_local_only';

export function moveTrackInPlaylist(trackIds: string[], fromIndex: number, toIndex: number): string[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= trackIds.length ||
    toIndex >= trackIds.length ||
    fromIndex === toIndex
  ) {
    return trackIds;
  }
  const copy = trackIds.slice();
  const [item] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, item);
  return copy;
}

export function createOrUpdateCustomPlaylist(
  playlists: CustomSharedPlaylist[],
  input: {
    id?: string;
    name: string;
    trackIds: string[];
    localRefs?: LocalAudioTrackRef[];
    authorRole: 'primary' | 'paired';
    nowIso?: string;
  },
): { playlists: CustomSharedPlaylist[]; saved: CustomSharedPlaylist } {
  const existing = input.id ? playlists.find((p) => p.id === input.id) : undefined;
  const nowIso = input.nowIso ?? new Date().toISOString();
  const saved: CustomSharedPlaylist = {
    id: existing?.id ?? input.id ?? `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim().slice(0, 60) || 'Our Custom Mix',
    trackIds: Array.from(new Set(input.trackIds.filter(Boolean))),
    localRefs: input.localRefs ?? existing?.localRefs ?? [],
    authorRole: existing?.authorRole ?? input.authorRole,
    rev: (existing?.rev ?? 0) + 1,
    updatedAtIso: nowIso,
  };
  const next = [saved, ...playlists.filter((p) => p.id !== saved.id)].slice(0, 40);
  return { playlists: next, saved };
}

export function resolvePlaylistTrackAvailability(params: {
  trackId: string;
  catalogTrackIds: ReadonlySet<string>;
  localRefs: ReadonlyArray<LocalAudioTrackRef>;
  currentDeviceId: string | null;
}): { status: PlaylistTrackAvailability; localUri: string | null } {
  if (params.catalogTrackIds.has(params.trackId)) {
    return { status: 'available', localUri: null };
  }
  const ref = params.localRefs.find((r) => r.id === params.trackId);
  if (!ref) {
    return { status: 'partner_local_only', localUri: null };
  }
  const uri = params.currentDeviceId ? ref.localUriByDeviceId[params.currentDeviceId] ?? null : null;
  if (uri) return { status: 'available', localUri: uri };
  const firstFallback = Object.values(ref.localUriByDeviceId)[0] ?? null;
  return firstFallback && !params.currentDeviceId
    ? { status: 'available', localUri: firstFallback }
    : { status: 'partner_local_only', localUri: null };
}

export function mergeCustomSharedPlaylists(
  localList: CustomSharedPlaylist[],
  remoteRecords: SharedRecordLike[],
): CustomSharedPlaylist[] {
  const map = new Map<string, CustomSharedPlaylist>();
  for (const pl of localList) map.set(pl.id, pl);
  for (const rec of remoteRecords) {
    if (
      rec.recordType !== PLAYLIST_STUDIO_RECORD_TYPE &&
      !(rec.recordType === MUSIC_PLAYLIST_RECORD_TYPE && rec.id.startsWith('pl-'))
    ) {
      continue;
    }
    if (rec.deletedAt) {
      map.delete(rec.id);
      continue;
    }
    const d = rec.data;
    if (!d || typeof d.name !== 'string' || !Array.isArray(d.trackIds)) continue;
    const incoming: CustomSharedPlaylist = {
      id: rec.id,
      name: d.name,
      trackIds: d.trackIds.filter((x): x is string => typeof x === 'string' && x.length > 0),
      localRefs: Array.isArray(d.localRefs) ? (d.localRefs as LocalAudioTrackRef[]) : [],
      authorRole: rec.ownerRole,
      rev: typeof d.rev === 'number' ? d.rev : 1,
      updatedAtIso: typeof d.updatedAtIso === 'string' ? d.updatedAtIso : rec.updatedAt,
    };
    const prev = map.get(incoming.id);
    if (!prev) {
      map.set(incoming.id, incoming);
      continue;
    }
    // Union local device file references across both phones so local file on Phone A and Phone B never clobber!
    const mergedLocalRefs = new Map<string, LocalAudioTrackRef>();
    for (const r of prev.localRefs) mergedLocalRefs.set(r.id, r);
    for (const r of incoming.localRefs) {
      const existingRef = mergedLocalRefs.get(r.id);
      mergedLocalRefs.set(r.id, {
        ...r,
        localUriByDeviceId: {
          ...(existingRef?.localUriByDeviceId ?? {}),
          ...(r.localUriByDeviceId ?? {}),
        },
      });
    }
    const newer =
      incoming.rev > prev.rev ||
      (incoming.rev === prev.rev && incoming.updatedAtIso > prev.updatedAtIso)
        ? incoming
        : prev;
    map.set(incoming.id, {
      ...newer,
      localRefs: Array.from(mergedLocalRefs.values()),
    });
  }
  return Array.from(map.values()).sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
}
