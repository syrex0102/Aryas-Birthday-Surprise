import type { TrackId } from './soundtrackCatalog';

export type CrossfadeDurationSec = 0 | 3 | 5 | 8;
export const CROSSFADE_OPTIONS: readonly CrossfadeDurationSec[] = [0, 3, 5, 8];

export type PlaybackSpeedOption = 0.75 | 1 | 1.25 | 1.5 | 2;
export const PLAYBACK_SPEED_OPTIONS: readonly PlaybackSpeedOption[] = [0.75, 1, 1.25, 1.5, 2];

export type SoundProfileId = 'natural' | 'warm-night' | 'clarity';

export interface RecentlyPlayedTrackEntry {
  trackId: TrackId;
  playedAt: number;
}

export interface MusicListeningStats {
  totalListeningSec: number;
  playCountsByTrack: Partial<Record<TrackId, number>>;
}

export interface SongMemoryNote {
  memoryNote: string;
  dedicatedBy?: string;
  updatedAt: number;
}

export const MAX_RECENTLY_PLAYED_TRACKS = 10;
export const MAX_QUEUE_LENGTH = 50;

export function normalizeCrossfadeDuration(value: unknown): CrossfadeDurationSec {
  if (value === 0 || value === 3 || value === 5 || value === 8) return value;
  return 0;
}

export function nextCrossfadeDuration(current: CrossfadeDurationSec): CrossfadeDurationSec {
  const index = CROSSFADE_OPTIONS.indexOf(current);
  if (index < 0) return 0;
  return CROSSFADE_OPTIONS[(index + 1) % CROSSFADE_OPTIONS.length];
}

export function normalizePlaybackRate(value: unknown): PlaybackSpeedOption {
  if (value === 0.75 || value === 1 || value === 1.25 || value === 1.5 || value === 2) {
    return value;
  }
  return 1;
}

export function nextPlaybackRate(current: PlaybackSpeedOption): PlaybackSpeedOption {
  const index = PLAYBACK_SPEED_OPTIONS.indexOf(current);
  if (index < 0) return 1;
  return PLAYBACK_SPEED_OPTIONS[(index + 1) % PLAYBACK_SPEED_OPTIONS.length];
}

/**
 * Equal-power perceptual S-curve crossfade gains so overlapping outgoing and incoming
 * tracks maintain steady perceived loudness without abrupt volume jumps.
 */
export function computeEqualPowerCrossfadeGains(
  progress: number,
  masterVolume: number,
): { outgoing: number; incoming: number } {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  const target = Math.min(1, Math.max(0, Number.isFinite(masterVolume) ? masterVolume : 1));
  const smooth = clamped * clamped * (3 - 2 * clamped);
  const angle = smooth * (Math.PI / 2);
  return {
    outgoing: Math.round(target * Math.cos(angle) * 1000) / 1000,
    incoming: Math.round(target * Math.sin(angle) * 1000) / 1000,
  };
}

/** Computes a bounded loudness-normalization gain from extracted track RMS bins. */
export function computeNormalizationGain(
  waveformBins: number[] | null | undefined,
  enabled: boolean,
  profile: SoundProfileId = 'natural',
): number {
  const profileTrim = profile === 'warm-night' ? 0.92 : profile === 'clarity' ? 1.0 : 1.0;
  if (!enabled || !waveformBins || waveformBins.length === 0) {
    return profileTrim;
  }
  let sumSq = 0;
  let count = 0;
  for (const bin of waveformBins) {
    if (typeof bin === 'number' && Number.isFinite(bin) && bin > 0.04) {
      sumSq += bin * bin;
      count += 1;
    }
  }
  if (count === 0) return profileTrim;
  const rms = Math.sqrt(sumSq / count);
  // Normalize toward target reference 0.44 without boosting above 1.0 digital ceiling
  const ratio = 0.44 / Math.max(0.18, rms);
  const clamped = Math.min(1.0, Math.max(0.58, ratio));
  return Math.round(clamped * profileTrim * 1000) / 1000;
}

export function enqueueQueueTrack(
  queue: TrackId[],
  trackId: TrackId,
  allowDuplicates = true,
): TrackId[] {
  if (!allowDuplicates && queue.includes(trackId)) {
    return queue;
  }
  return [...queue, trackId].slice(0, MAX_QUEUE_LENGTH);
}

export function playNextInQueue(
  queue: TrackId[],
  trackId: TrackId,
  allowDuplicates = true,
): TrackId[] {
  const base = allowDuplicates ? queue : queue.filter((id) => id !== trackId);
  return [trackId, ...base].slice(0, MAX_QUEUE_LENGTH);
}

export function removeQueueItem(queue: TrackId[], index: number): TrackId[] {
  if (index < 0 || index >= queue.length) return queue;
  return [...queue.slice(0, index), ...queue.slice(index + 1)];
}

export function reorderQueueItem(queue: TrackId[], fromIndex: number, toIndex: number): TrackId[] {
  if (
    fromIndex < 0 ||
    fromIndex >= queue.length ||
    toIndex < 0 ||
    toIndex >= queue.length ||
    fromIndex === toIndex
  ) {
    return queue;
  }
  const next = [...queue];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function clearUpNextQueue(): TrackId[] {
  return [];
}

export function consumeNextFromQueue(queue: TrackId[]): { nextTrackId: TrackId | null; remaining: TrackId[] } {
  if (queue.length === 0) return { nextTrackId: null, remaining: queue };
  return { nextTrackId: queue[0], remaining: queue.slice(1) };
}

export function toggleFavoriteTrackInList(
  favorites: TrackId[],
  trackId: TrackId,
): TrackId[] {
  if (favorites.includes(trackId)) {
    return favorites.filter((id) => id !== trackId);
  }
  return [trackId, ...favorites];
}

export function recordRecentlyPlayedTrack(
  recent: RecentlyPlayedTrackEntry[],
  trackId: TrackId,
  playedAt = Date.now(),
): RecentlyPlayedTrackEntry[] {
  const existing = recent[0];
  if (existing && existing.trackId === trackId && playedAt - existing.playedAt < 5000) {
    return recent;
  }
  const filtered = recent.filter((item) => item.trackId !== trackId);
  return [{ trackId, playedAt }, ...filtered].slice(0, MAX_RECENTLY_PLAYED_TRACKS);
}

export function recordTrackStartCount(
  stats: MusicListeningStats,
  trackId: TrackId,
): MusicListeningStats {
  return {
    totalListeningSec: stats.totalListeningSec,
    playCountsByTrack: {
      ...stats.playCountsByTrack,
      [trackId]: (stats.playCountsByTrack[trackId] ?? 0) + 1,
    },
  };
}

export function recordListeningProgressSeconds(
  stats: MusicListeningStats,
  deltaSec: number,
): MusicListeningStats {
  if (!Number.isFinite(deltaSec) || deltaSec <= 0 || deltaSec > 30) return stats;
  return {
    ...stats,
    totalListeningSec: Math.round((stats.totalListeningSec + deltaSec) * 10) / 10,
  };
}

export function sampleWaveformEnergyAtProgress(
  bins: number[] | null | undefined,
  currentSec: number,
  durationSec: number,
): number {
  if (!bins || bins.length === 0 || durationSec <= 0) return 0.35;
  const ratio = Math.min(0.999, Math.max(0, currentSec / durationSec));
  const index = Math.floor(ratio * bins.length);
  const value = bins[index];
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0.1, value)) : 0.35;
}

/**
 * Determines whether the compact mini-player above bottom navigation should be shown.
 * Hidden on Melody (which renders the full player) and whenever audio is not actively playing
 * so no blank bar or pause-state card occupies space above the tab bar.
 */
export function shouldShowMiniPlayer(params: {
  activeRouteName?: string;
  hasCurrentTrack: boolean;
  playbackStatus: 'idle' | 'loading' | 'playing' | 'paused' | 'error' | 'missing';
  isPlaying: boolean;
  finalePlayerVisible?: boolean;
}): boolean {
  if (params.activeRouteName === 'melody') return false;
  if (params.finalePlayerVisible) return false;
  if (!params.hasCurrentTrack) return false;
  return params.playbackStatus === 'playing' && params.isPlaying;
}
