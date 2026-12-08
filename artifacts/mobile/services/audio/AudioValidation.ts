import type {
  RepeatMode,
  SoundtrackTrackMetadata,
  TrackId,
} from './soundtrackCatalog';
import type {
  CrossfadeDurationSec,
  RecentlyPlayedTrackEntry,
  SleepTimerMode,
} from './AudioPlaybackFeatures';

const VALID_TRACK_IDS = new Set<TrackId>([
  'sab-tere',
  'tum-se-hi',
  'hawayein',
  'apna-bana-le',
  'o-maahi',
  'raatan-lambiyan',
  'phir-aur-kya-chahiye',
  'heeriye',
  'tera_ban_jaunga',
  'aakhri_saans_ho',
]);

function isValidTrackId(value: unknown): value is TrackId {
  return typeof value === 'string' && VALID_TRACK_IDS.has(value as TrackId);
}

function boundVolume(volume: number): number {
  if (!Number.isFinite(volume)) return 1;
  return Math.min(1, Math.max(0, Math.round(volume * 100) / 100));
}

export interface AudioHeaderCheckResult {
  valid: boolean;
  detectedFormat?: 'm4a' | 'mp3' | 'wav' | 'ogg' | 'flac' | 'aac-adts';
  reason?: string;
}

export function validateAudioFileHeader(
  bytes: Uint8Array,
  fileNameOrExt?: string,
): AudioHeaderCheckResult {
  if (!(bytes instanceof Uint8Array) || bytes.length < 64) {
    return {
      valid: false,
      reason: 'Audio file is empty or too short to contain valid audio.',
    };
  }

  const startsWith = (ascii: string, offset = 0): boolean => {
    if (bytes.length < offset + ascii.length) return false;
    for (let i = 0; i < ascii.length; i += 1) {
      if (bytes[offset + i] !== ascii.charCodeAt(i)) return false;
    }
    return true;
  };

  if (startsWith('ftyp', 4)) {
    return { valid: true, detectedFormat: 'm4a' };
  }
  if (startsWith('ID3', 0)) {
    return { valid: true, detectedFormat: 'mp3' };
  }
  if (startsWith('RIFF', 0) && startsWith('WAVE', 8)) {
    return { valid: true, detectedFormat: 'wav' };
  }
  if (startsWith('OggS', 0)) {
    return { valid: true, detectedFormat: 'ogg' };
  }
  if (startsWith('fLaC', 0)) {
    return { valid: true, detectedFormat: 'flac' };
  }

  // ADTS AAC frame sync (0xFFFx) vs MP3 frame sync (0xFFEx)
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) {
    return { valid: true, detectedFormat: 'aac-adts' };
  }
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    return { valid: true, detectedFormat: 'mp3' };
  }

  // Reject plain-text / HTML / JSON responses saved by mistake with an audio extension
  const sampleLen = Math.min(64, bytes.length);
  let printableCount = 0;
  for (let i = 0; i < sampleLen; i += 1) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 9 || b === 10 || b === 13) {
      printableCount += 1;
    }
  }
  if (printableCount / sampleLen >= 0.85) {
    return {
      valid: false,
      reason: 'The file appears to contain plain text or HTML instead of audio data.',
    };
  }

  const ext = fileNameOrExt?.toLowerCase().split('.').pop();
  return {
    valid: false,
    reason: ext
      ? `Unsupported or corrupted "${ext}" audio header. Please supply a valid .m4a, .mp3, .aac, .wav, .ogg, or .flac file.`
      : 'Unsupported or corrupted audio file header.',
  };
}

export function buildMissingAudioGuidance(track: SoundtrackTrackMetadata): string {
  return `"${track.title}" offline audio asset (${track.bundledAudioFilename}) is not bundled in this build yet.`;
}

export interface ImportedTrackRecord {
  trackId: TrackId;
  uri: string;
  fileName: string;
  sizeBytes?: number;
  durationSec?: number;
  importedAt: string;
}

export interface PersistedPlaybackState {
  version: 1;
  currentTrackId: TrackId;
  positionSec: number;
  volume: number;
  muted: boolean;
  repeatMode: RepeatMode;
  shuffle: boolean;
  backgroundPlaybackEnabled: boolean;
  userExplicitlySelectedTrack: boolean;
  importedTracks: Partial<Record<TrackId, ImportedTrackRecord>>;
  favoriteTrackIds: TrackId[];
  recentlyPlayed: RecentlyPlayedTrackEntry[];
  crossfadeDurationSec: CrossfadeDurationSec;
  sleepTimerMode: SleepTimerMode;
  sleepTimerEndsAtMs: number | null;
}

export const DEFAULT_PERSISTED_PLAYBACK_STATE: PersistedPlaybackState = {
  version: 1,
  currentTrackId: 'sab-tere',
  positionSec: 0,
  volume: 1,
  muted: false,
  repeatMode: 'all',
  shuffle: false,
  backgroundPlaybackEnabled: true,
  userExplicitlySelectedTrack: false,
  importedTracks: {},
  favoriteTrackIds: [],
  recentlyPlayed: [],
  crossfadeDurationSec: 3,
  sleepTimerMode: 'off',
  sleepTimerEndsAtMs: null,
};

const VALID_REPEAT_MODES = new Set<RepeatMode>(['off', 'all', 'one']);

export function parsePlaybackPersistenceState(raw: string | null | undefined): PersistedPlaybackState {
  if (!raw || typeof raw !== 'string') {
    return { ...DEFAULT_PERSISTED_PLAYBACK_STATE, importedTracks: {} };
  }

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_PERSISTED_PLAYBACK_STATE, importedTracks: {} };
    }

    const currentTrackId: TrackId = isValidTrackId(parsed.currentTrackId)
      ? parsed.currentTrackId
      : 'sab-tere';
    const positionSec =
      typeof parsed.positionSec === 'number' && Number.isFinite(parsed.positionSec) && parsed.positionSec >= 0
        ? parsed.positionSec
        : 0;
    const volume =
      typeof parsed.volume === 'number' ? boundVolume(parsed.volume) : 1;
    const muted = typeof parsed.muted === 'boolean' ? parsed.muted : false;
    const repeatMode: RepeatMode =
      typeof parsed.repeatMode === 'string' && VALID_REPEAT_MODES.has(parsed.repeatMode as RepeatMode)
        ? (parsed.repeatMode as RepeatMode)
        : 'all';
    const shuffle = typeof parsed.shuffle === 'boolean' ? parsed.shuffle : false;
    const backgroundPlaybackEnabled =
      typeof parsed.backgroundPlaybackEnabled === 'boolean' ? parsed.backgroundPlaybackEnabled : true;
    const userExplicitlySelectedTrack =
      typeof parsed.userExplicitlySelectedTrack === 'boolean' ? parsed.userExplicitlySelectedTrack : false;

    const importedTracks: Partial<Record<TrackId, ImportedTrackRecord>> = {};
    if (parsed.importedTracks && typeof parsed.importedTracks === 'object') {
      for (const [key, entry] of Object.entries(parsed.importedTracks as Record<string, unknown>)) {
        if (!isValidTrackId(key) || !entry || typeof entry !== 'object') continue;
        const candidate = entry as Record<string, unknown>;
        if (typeof candidate.uri !== 'string' || !candidate.uri.trim()) continue;
        importedTracks[key] = {
          trackId: key,
          uri: candidate.uri,
          fileName: typeof candidate.fileName === 'string' ? candidate.fileName : `${key}.m4a`,
          sizeBytes: typeof candidate.sizeBytes === 'number' ? candidate.sizeBytes : undefined,
          durationSec: typeof candidate.durationSec === 'number' ? candidate.durationSec : undefined,
          importedAt: typeof candidate.importedAt === 'string' ? candidate.importedAt : new Date(0).toISOString(),
        };
      }
    }

    const favoriteSet = new Set<TrackId>();
    if (Array.isArray(parsed.favoriteTrackIds)) {
      for (const item of parsed.favoriteTrackIds) {
        if (isValidTrackId(item)) favoriteSet.add(item);
      }
    }

    const recentSeen = new Set<TrackId>();
    const recentlyPlayed: RecentlyPlayedTrackEntry[] = [];
    if (Array.isArray(parsed.recentlyPlayed)) {
      for (const entry of parsed.recentlyPlayed) {
        if (!entry || typeof entry !== 'object') continue;
        const rawEntry = entry as Record<string, unknown>;
        if (
          isValidTrackId(rawEntry.trackId) &&
          typeof rawEntry.playedAt === 'number' &&
          Number.isFinite(rawEntry.playedAt) &&
          !recentSeen.has(rawEntry.trackId)
        ) {
          recentSeen.add(rawEntry.trackId);
          recentlyPlayed.push({ trackId: rawEntry.trackId, playedAt: rawEntry.playedAt });
          if (recentlyPlayed.length >= 10) break;
        }
      }
    }

    const crossfadeDurationSec: CrossfadeDurationSec =
      parsed.crossfadeDurationSec === 0 ||
      parsed.crossfadeDurationSec === 3 ||
      parsed.crossfadeDurationSec === 5 ||
      parsed.crossfadeDurationSec === 8
        ? parsed.crossfadeDurationSec
        : 3;
    const rawSleepMode = parsed.sleepTimerMode;
    const sleepTimerEndsAtMs =
      typeof parsed.sleepTimerEndsAtMs === 'number' && Number.isFinite(parsed.sleepTimerEndsAtMs)
        ? parsed.sleepTimerEndsAtMs
        : null;
    const sleepTimerMode: SleepTimerMode =
      rawSleepMode === 'end-of-track'
        ? 'end-of-track'
        : rawSleepMode === 'minutes' && sleepTimerEndsAtMs && sleepTimerEndsAtMs > 0
          ? 'minutes'
          : 'off';

    return {
      version: 1,
      currentTrackId,
      positionSec,
      volume,
      muted,
      repeatMode,
      shuffle,
      backgroundPlaybackEnabled,
      userExplicitlySelectedTrack,
      importedTracks,
      favoriteTrackIds: Array.from(favoriteSet),
      recentlyPlayed,
      crossfadeDurationSec,
      sleepTimerMode,
      sleepTimerEndsAtMs: sleepTimerMode === 'minutes' ? sleepTimerEndsAtMs : null,
    };
  } catch {
    return {
      ...DEFAULT_PERSISTED_PLAYBACK_STATE,
      importedTracks: {},
      favoriteTrackIds: [],
      recentlyPlayed: [],
    };
  }
}

export function serializePlaybackPersistenceState(state: PersistedPlaybackState): string {
  return JSON.stringify({
    ...state,
    version: 1,
    volume: boundVolume(state.volume),
    positionSec: Number.isFinite(state.positionSec) && state.positionSec >= 0
      ? Math.round(state.positionSec * 100) / 100
      : 0,
  });
}

export interface BackgroundPlaybackDescription {
  pillLabel: string;
  title: string;
  summary: string;
  toggleFeedback: string;
}

/** Provides user-facing labels and concise behavior copy for Background Play mode. */
export function describeBackgroundPlaybackMode(enabled: boolean): BackgroundPlaybackDescription {
  if (enabled) {
    return {
      pillLabel: 'Background: On',
      title: 'Keep Playing in Background',
      summary: 'Keeps playing when minimized or screen locked, with notification controls.',
      toggleFeedback:
        'Background Play On. Music stays playing when you switch apps or lock screen.',
    };
  }
  return {
    pillLabel: 'Background: Off',
    title: 'Auto Pause on Leave',
    summary: 'Pauses automatically whenever you leave the app or turn off the screen.',
    toggleFeedback:
      'Background Play Off. Music pauses automatically when you leave the app or lock screen.',
  };
}

export type BackgroundAppStateAction =
  | 'pause-on-background'
  | 'sync-foreground-lockscreen'
  | 'enforce-paused-on-foreground'
  | 'resync-foreground'
  | 'persist-only';

/** Resolves deterministic foreground/background playback transitions across AppState updates. */
export function evaluateBackgroundAppStateTransition(params: {
  nextState: 'active' | 'background' | 'inactive' | string;
  backgroundPlaybackEnabled: boolean;
  pausedDueToBackgroundPolicy: boolean;
}): BackgroundAppStateAction {
  if (params.nextState === 'background') {
    return params.backgroundPlaybackEnabled
      ? 'sync-foreground-lockscreen'
      : 'pause-on-background';
  }
  if (params.nextState !== 'active') {
    return 'persist-only';
  }
  if (!params.backgroundPlaybackEnabled && params.pausedDueToBackgroundPolicy) {
    return 'enforce-paused-on-foreground';
  }
  return 'resync-foreground';
}

// Modular Phase 2 extension contract: strictly disabled in Phase 1 (offline-first).
export interface OfflineAudioPhaseConfig {
  readonly phase: 'offline-only';
  readonly allowRemoteStreaming: false;
}

export const AUDIO_PHASE_CONFIG: OfflineAudioPhaseConfig = {
  phase: 'offline-only',
  allowRemoteStreaming: false,
};
