import type { TrackId } from './soundtrackCatalog';

export type CrossfadeDurationSec = 0 | 3 | 5 | 8;
export const CROSSFADE_OPTIONS: readonly CrossfadeDurationSec[] = [0, 3, 5, 8];

export type SleepTimerMode = 'off' | 'minutes' | 'end-of-track';
export type SleepTimerPresetId = 'off' | '5m' | '15m' | '30m' | '45m' | 'end-of-track';

export interface SleepTimerState {
  mode: SleepTimerMode;
  durationMinutes: number | null;
  endsAtMs: number | null;
}

export interface RecentlyPlayedTrackEntry {
  trackId: TrackId;
  playedAt: number;
}

export const SLEEP_TIMER_PRESETS: {
  id: SleepTimerPresetId;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'off', label: 'Timer Off', shortLabel: 'Off' },
  { id: '5m', label: '5 minutes', shortLabel: '5m' },
  { id: '15m', label: '15 minutes', shortLabel: '15m' },
  { id: '30m', label: '30 minutes', shortLabel: '30m' },
  { id: '45m', label: '45 minutes', shortLabel: '45m' },
  { id: 'end-of-track', label: 'End of current song', shortLabel: 'End of song' },
];

export const SLEEP_TIMER_FADE_WINDOW_MS = 5000;
export const MAX_RECENTLY_PLAYED_TRACKS = 10;

export const DEFAULT_SLEEP_TIMER_STATE: SleepTimerState = {
  mode: 'off',
  durationMinutes: null,
  endsAtMs: null,
};

export function normalizeCrossfadeDuration(value: unknown): CrossfadeDurationSec {
  if (value === 0 || value === 3 || value === 5 || value === 8) return value;
  return 3;
}

export function nextCrossfadeDuration(current: CrossfadeDurationSec): CrossfadeDurationSec {
  const index = CROSSFADE_OPTIONS.indexOf(current);
  if (index === -1) return 3;
  return CROSSFADE_OPTIONS[(index + 1) % CROSSFADE_OPTIONS.length];
}

/**
 * Equal-power crossfade gains so overlapping outgoing and incoming tracks maintain smooth loudness.
 */
export function computeEqualPowerCrossfadeGains(
  progress: number,
  masterVolume: number,
): { outgoing: number; incoming: number } {
  const clampedVol = Number.isFinite(masterVolume) ? Math.min(1, Math.max(0, masterVolume)) : 1;
  const t = Number.isFinite(progress) ? Math.min(1, Math.max(0, progress)) : 1;
  const angle = t * (Math.PI / 2);
  const outgoing = Math.round(Math.cos(angle) * clampedVol * 1000) / 1000;
  const incoming = Math.round(Math.sin(angle) * clampedVol * 1000) / 1000;
  return { outgoing, incoming };
}

export function createSleepTimerState(
  preset: SleepTimerPresetId,
  nowMs = Date.now(),
): SleepTimerState {
  if (preset === 'off') {
    return { ...DEFAULT_SLEEP_TIMER_STATE };
  }
  if (preset === 'end-of-track') {
    return {
      mode: 'end-of-track',
      durationMinutes: null,
      endsAtMs: null,
    };
  }
  const minutes = preset === '5m' ? 5 : preset === '15m' ? 15 : preset === '30m' ? 30 : 45;
  return {
    mode: 'minutes',
    durationMinutes: minutes,
    endsAtMs: nowMs + minutes * 60 * 1000,
  };
}

export interface SleepTimerTickResult {
  active: boolean;
  expired: boolean;
  remainingMs: number;
  fadeActive: boolean;
  volumeMultiplier: number;
}

export function evaluateSleepTimerTick(
  timer: SleepTimerState,
  nowMs = Date.now(),
): SleepTimerTickResult {
  if (timer.mode === 'off') {
    return { active: false, expired: false, remainingMs: 0, fadeActive: false, volumeMultiplier: 1 };
  }
  if (timer.mode === 'end-of-track') {
    return { active: true, expired: false, remainingMs: 0, fadeActive: false, volumeMultiplier: 1 };
  }
  const endsAt = timer.endsAtMs ?? 0;
  const remainingMs = Math.max(0, endsAt - nowMs);
  if (remainingMs <= 0) {
    return { active: false, expired: true, remainingMs: 0, fadeActive: true, volumeMultiplier: 0 };
  }
  if (remainingMs <= SLEEP_TIMER_FADE_WINDOW_MS) {
    const ratio = remainingMs / SLEEP_TIMER_FADE_WINDOW_MS;
    const smoothMultiplier = Math.max(0.05, Math.min(1, ratio * ratio));
    return {
      active: true,
      expired: false,
      remainingMs,
      fadeActive: true,
      volumeMultiplier: Math.round(smoothMultiplier * 1000) / 1000,
    };
  }
  return { active: true, expired: false, remainingMs, fadeActive: false, volumeMultiplier: 1 };
}

export function formatSleepTimerRemaining(timer: SleepTimerState, nowMs = Date.now()): string {
  if (timer.mode === 'off') return 'Off';
  if (timer.mode === 'end-of-track') return 'End of song';
  const remainingSec = Math.max(0, Math.ceil(((timer.endsAtMs ?? nowMs) - nowMs) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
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
