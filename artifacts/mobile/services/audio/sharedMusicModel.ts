// Pure model for encrypted shared music records (Section 13).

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
