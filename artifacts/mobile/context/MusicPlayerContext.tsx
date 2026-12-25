import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AppState,
  PermissionsAndroid,
  Platform,
  type AppStateStatus,
} from 'react-native';
import {
  createAudioPlayer,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import {
  clearPendingBackgroundResume,
  registerBackgroundMusic,
  stopForegroundAudio,
} from '@/context/AudioCoordinator';
import { PlaybackProgressStore } from '@/context/PlaybackProgressStore';
import { AaruAudioSystem } from '@/modules/aaru-audio-system';
import { usePrivateAccess } from '@/modules/private-vault/PrivateAccessContext';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';
import {
  ensurePrivateAudioSandbox,
  loadOrExtractTrackWaveform,
  loadPersistedPlaybackState,
  removeCustomImportedTrack,
  resolveTrackArtworkUri,
  resolveTrackAudioSource,
  savePersistedPlaybackState,
  type ResolvedTrackSource,
} from '@/services/audio/AudioStorageService';
import {
  DEFAULT_PERSISTED_PLAYBACK_STATE,
  buildMissingAudioGuidance,
  evaluateBackgroundAppStateTransition,
  type ImportedTrackRecord,
  type PersistedPlaybackState,
} from '@/services/audio/AudioValidation';
import {
  clearUpNextQueue,
  computeEqualPowerCrossfadeGains,
  computeNormalizationGain,
  consumeNextFromQueue,
  enqueueQueueTrack,
  nextCrossfadeDuration,
  nextPlaybackRate,
  normalizeCrossfadeDuration,
  normalizePlaybackRate,
  playNextInQueue,
  recordListeningProgressSeconds,
  recordRecentlyPlayedTrack,
  recordTrackStartCount,
  removeQueueItem,
  reorderQueueItem,
  toggleFavoriteTrackInList,
  type CrossfadeDurationSec,
  type MusicListeningStats,
  type PlaybackSpeedOption,
  type RecentlyPlayedTrackEntry,
  type SongMemoryNote,
  type SoundProfileId,
} from '@/services/audio/AudioPlaybackFeatures';
import {
  SOUNDTRACK_TRACKS,
  TRACK_ORDER,
  clampSeekPosition,
  clampVolume,
  evaluateSectionChange,
  getTrackById,
  nextRepeatMode,
  resolveAdjacentTrackId,
  type RepeatMode,
  type SoundtrackSectionId,
  type SoundtrackTrackMetadata,
  type TrackId,
} from '@/services/audio/soundtrackCatalog';

export type CentralizedPlaybackStatus =
  | 'idle'
  | 'loading'
  | 'playing'
  | 'paused'
  | 'error'
  | 'missing';

interface TrackLoadOptions {
  autoplay?: boolean;
  startPositionSec?: number;
  explicitUserChoice?: boolean;
  /** Skip crossfade fade-out/in (e.g. remote sync switches) for instant playback without silence. */
  skipCrossfade?: boolean;
}

function isPlayerReadyStatus(status: {
  didJustFinish?: boolean;
  isLoaded?: boolean;
  playbackState?: string;
}): boolean {
  if (status.didJustFinish) return false;
  if (
    status.playbackState === 'buffering' ||
    status.playbackState === 'idle' ||
    status.playbackState === 'ended'
  ) {
    return false;
  }
  return Boolean(status.isLoaded || status.playbackState === 'ready');
}

export interface ListenTogetherPartnerState {
  senderName: string;
  trackId: TrackId;
  trackTitle: string;
  isPlaying: boolean;
  estimatedPos: number;
  sentAtMs: number;
}

export interface MusicPlayerContextValue {
  tracks: readonly SoundtrackTrackMetadata[];
  currentTrack: SoundtrackTrackMetadata;
  currentTrackId: TrackId;
  playbackStatus: CentralizedPlaybackStatus;
  isPlaying: boolean;
  isLoading: boolean;
  volume: number;
  muted: boolean;
  repeatMode: RepeatMode;
  shuffle: boolean;
  backgroundPlaybackEnabled: boolean;
  errorMessage: string | null;
  interruptionNotice: string | null;
  sandboxProtected: boolean;
  trackSources: Partial<Record<TrackId, ResolvedTrackSource>>;
  importedTracks: Partial<Record<TrackId, ImportedTrackRecord>>;
  favoriteTrackIds: TrackId[];
  recentlyPlayed: RecentlyPlayedTrackEntry[];
  crossfadeDurationSec: CrossfadeDurationSec;
  upNextQueue: TrackId[];
  allowQueueDuplicates: boolean;
  playbackRate: PlaybackSpeedOption;
  normalizationEnabled: boolean;
  soundProfileId: SoundProfileId;
  listeningStats: MusicListeningStats;
  songMemories: Partial<Record<TrackId, SongMemoryNote>>;
  liveSpectrumLevels: number[];
  equalizerCapabilities: { nativeHardwareEqSupported: boolean; note: string };
  currentTrackWaveform: number[] | null;
  waveformLoading: boolean;
  isFavoriteTrack: (trackId: TrackId) => boolean;
  toggleFavoriteTrack: (trackId: TrackId) => void;
  setCrossfadeDuration: (sec: CrossfadeDurationSec) => void;
  cycleCrossfadeDuration: () => void;
  enqueueTrack: (trackId: TrackId) => void;
  playNextTrack: (trackId: TrackId) => void;
  removeQueuedTrack: (index: number) => void;
  reorderQueuedTrack: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
  toggleAllowQueueDuplicates: () => void;
  setPlaybackRate: (rate: PlaybackSpeedOption) => void;
  cyclePlaybackRate: () => void;
  toggleNormalization: () => void;
  setSoundProfile: (profile: SoundProfileId) => void;
  setSongMemory: (trackId: TrackId, note: string, dedicatedBy?: string) => void;
  resetListeningStats: () => void;
  selectTrack: (trackId: TrackId, options?: TrackLoadOptions) => Promise<void>;
  playTrack: (trackId?: TrackId) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  pause: (notice?: string) => void;
  resume: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seekTo: (seconds: number) => Promise<void>;
  stop: () => Promise<void>;
  stopRevision: number;
  /** Current logic position from the single active player, used for shared sync. */
  getLivePositionSec: () => number;
  setVolume: (nextVolume: number, persist?: boolean) => void;
  toggleMute: () => void;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  setBackgroundPlaybackEnabled: (enabled: boolean) => void;
  setActiveSection: (section: SoundtrackSectionId) => void;
  isFullPlayerOpen: boolean;
  fullPlayerShowQueue: boolean;
  openFullPlayer: (options?: { showQueue?: boolean }) => void;
  closeFullPlayer: () => void;
  seekRevision: number;
  listeningTogetherOn: boolean;
  setListeningTogetherOn: (on: boolean) => void;
  syncingTogether: boolean;
  setSyncingTogether: (syncing: boolean) => void;
  listenTogetherPartner: ListenTogetherPartnerState | null;
  setListenTogetherPartner: (partner: ListenTogetherPartnerState | null) => void;
  registerListenTogetherToggleHandler: (handler: (() => Promise<void>) | null) => void;
  toggleListeningTogether: () => Promise<void>;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | undefined>(undefined);

const LOAD_TIMEOUT_MS = 8500;
const STATUS_POLL_INTERVAL_MS = 200;
const PERSIST_POSITION_INTERVAL_MS = 4000;

export function MusicPlayerProvider({ children }: { children: React.ReactNode }) {
  const { unlocked: vaultUnlocked, audioAuthorized, runWithExternalActivity } = usePrivateAccess();
  // Keep music alive across temporary background vault UI clears (screen off / app switching);
  // only lock audio before first unlock in this launch or after explicit device revocation/destroy.
  const unlocked = audioAuthorized || vaultUnlocked;

  const [currentTrackId, setCurrentTrackId] = useState<TrackId>('sab-tere');
  const [playbackStatus, setPlaybackStatus] = useState<CentralizedPlaybackStatus>('idle');
  const [volume, setVolumeState] = useState<number>(1);
  const [muted, setMuted] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [backgroundPlaybackEnabled, setBackgroundPlaybackEnabledState] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [interruptionNotice, setInterruptionNotice] = useState<string | null>(null);
  const [sandboxProtected, setSandboxProtected] = useState<boolean>(false);
  const [trackSources, setTrackSources] = useState<Partial<Record<TrackId, ResolvedTrackSource>>>({});
  const [importedTracks, setImportedTracks] = useState<Partial<Record<TrackId, ImportedTrackRecord>>>({});
  const [favoriteTrackIds, setFavoriteTrackIds] = useState<TrackId[]>([]);
  const [recentlyPlayed, setRecentlyPlayed] = useState<RecentlyPlayedTrackEntry[]>([]);
  const [crossfadeDurationSec, setCrossfadeDurationState] = useState<CrossfadeDurationSec>(3);
  const [upNextQueue, setUpNextQueueState] = useState<TrackId[]>([]);
  const [allowQueueDuplicates, setAllowQueueDuplicates] = useState<boolean>(true);
  const [playbackRate, setPlaybackRateState] = useState<PlaybackSpeedOption>(1);
  const [normalizationEnabled, setNormalizationEnabled] = useState<boolean>(false);
  const [soundProfileId, setSoundProfileId] = useState<SoundProfileId>('natural');
  const [listeningStats, setListeningStats] = useState<MusicListeningStats>({
    totalListeningSec: 0,
    playCountsByTrack: {},
  });
  const [songMemories, setSongMemories] = useState<Partial<Record<TrackId, SongMemoryNote>>>({});
  const [liveSpectrumLevels, setLiveSpectrumLevels] = useState<number[]>([]);
  const [equalizerCapabilities, setEqualizerCapabilities] = useState<{
    nativeHardwareEqSupported: boolean;
    note: string;
  }>({
    nativeHardwareEqSupported: false,
    note: 'Playback rate, RMS loudness normalization, and system routing run natively; Android system EQ depends on device session HAL.',
  });
  const [currentTrackWaveform, setCurrentTrackWaveform] = useState<number[] | null>(null);
  const [waveformLoading, setWaveformLoading] = useState<boolean>(false);
  const [isFullPlayerOpen, setIsFullPlayerOpen] = useState<boolean>(false);
  const [fullPlayerShowQueue, setFullPlayerShowQueue] = useState<boolean>(false);
  const [seekRevision, setSeekRevision] = useState<number>(0);
  const [stopRevision, setStopRevision] = useState<number>(0);
  const [listeningTogetherOn, setListeningTogetherOn] = useState<boolean>(false);
  const [syncingTogether, setSyncingTogether] = useState<boolean>(false);
  const [listenTogetherPartner, setListenTogetherPartner] = useState<ListenTogetherPartnerState | null>(null);
  const listenTogetherToggleHandlerRef = useRef<(() => Promise<void>) | null>(null);

  const activeSectionRef = useRef<SoundtrackSectionId>('home');

  const playerRef = useRef<AudioPlayer | null>(null);
  const fadingOutPlayerRef = useRef<AudioPlayer | null>(null);
  const crossfadeIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoCrossfadeTriggeredRef = useRef<string | null>(null);
  const playerSampleSubRef = useRef<{ remove: () => void } | null>(null);
  const lastStatTickAtRef = useRef<number>(0);
  const waveformCacheRef = useRef<Partial<Record<TrackId, { uri: string; bins: number[] }>>>({});
  const lastRecordedPlayedRef = useRef<string | null>(null);
  const lockScreenAttachedPlayerRef = useRef<AudioPlayer | null>(null);
  const lockScreenRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playerStatusSubRef = useRef<{ remove: () => void } | null>(null);
  const handleStatusRef = useRef<((status: AudioStatus) => void) | null>(null);
  const loadedSourceUriRef = useRef<string | null>(null);
  const loadedTrackIdRef = useRef<TrackId | null>(null);
  const loadGenerationRef = useRef<number>(0);
  const loadTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intentToPlayRef = useRef<boolean>(false);
  const pendingSeekSecRef = useRef<number | null>(null);
  const lastPositionRef = useRef<number>(0);
  const lastSeekGuardRef = useRef<{ atMs: number; targetSec: number } | null>(null);
  const lastDurationRef = useRef<number>(getTrackById('sab-tere').expectedDurationSec);
  const lastPersistedAtRef = useRef<number>(0);
  const finishedGuardRef = useRef<string | null>(null);
  const ignoringEndedUntilResetRef = useRef<boolean>(false);
  const pausedByCallRef = useRef<boolean>(false);
  const pausedByBackgroundPolicyRef = useRef<boolean>(false);
  const notificationPermissionAskedRef = useRef<boolean>(false);
  const userExplicitTrackRef = useRef<boolean>(false);
  const hydratedRef = useRef<boolean>(false);
  const lastAudioModeBgRef = useRef<boolean | null>(null);

  // Refs synced to latest values for native callbacks without recreating listeners
  const stateRef = useRef({
    unlocked,
    currentTrackId,
    playbackStatus,
    volume,
    muted,
    repeatMode,
    shuffle,
    backgroundPlaybackEnabled,
    importedTracks,
    trackSources,
    favoriteTrackIds,
    recentlyPlayed,
    crossfadeDurationSec,
    upNextQueue,
    allowQueueDuplicates,
    playbackRate,
    normalizationEnabled,
    soundProfileId,
    listeningStats,
    songMemories,
  });
  stateRef.current = {
    unlocked,
    currentTrackId,
    playbackStatus,
    volume,
    muted,
    repeatMode,
    shuffle,
    backgroundPlaybackEnabled,
    importedTracks,
    trackSources,
    favoriteTrackIds,
    recentlyPlayed,
    crossfadeDurationSec,
    upNextQueue,
    allowQueueDuplicates,
    playbackRate,
    normalizationEnabled,
    soundProfileId,
    listeningStats,
    songMemories,
  };

  const getEffectiveTrackVolume = useCallback((trackId: TrackId, baseVolOverride?: number) => {
    if (stateRef.current.muted) return 0;
    const baseVol = clampVolume(baseVolOverride ?? stateRef.current.volume);
    const normGain = computeNormalizationGain(
      waveformCacheRef.current[trackId]?.bins,
      stateRef.current.normalizationEnabled,
      stateRef.current.soundProfileId,
    );
    return clampVolume(baseVol * normGain);
  }, []);

  const persistCurrentState = useCallback(
    (overrides?: Partial<PersistedPlaybackState>) => {
      if (!hydratedRef.current || !stateRef.current.unlocked) return;
      const snap: PersistedPlaybackState = {
        version: 1,
        currentTrackId: overrides?.currentTrackId ?? stateRef.current.currentTrackId,
        positionSec: overrides?.positionSec ?? lastPositionRef.current,
        volume: overrides?.volume ?? stateRef.current.volume,
        muted: overrides?.muted ?? stateRef.current.muted,
        repeatMode: overrides?.repeatMode ?? stateRef.current.repeatMode,
        shuffle: overrides?.shuffle ?? stateRef.current.shuffle,
        backgroundPlaybackEnabled:
          overrides?.backgroundPlaybackEnabled ?? stateRef.current.backgroundPlaybackEnabled,
        userExplicitlySelectedTrack:
          overrides?.userExplicitlySelectedTrack ?? userExplicitTrackRef.current,
        importedTracks: overrides?.importedTracks ?? stateRef.current.importedTracks,
        favoriteTrackIds: overrides?.favoriteTrackIds ?? stateRef.current.favoriteTrackIds,
        recentlyPlayed: overrides?.recentlyPlayed ?? stateRef.current.recentlyPlayed,
        crossfadeDurationSec:
          overrides?.crossfadeDurationSec ?? stateRef.current.crossfadeDurationSec,
        upNextQueue: overrides?.upNextQueue ?? stateRef.current.upNextQueue,
        allowQueueDuplicates:
          overrides?.allowQueueDuplicates ?? stateRef.current.allowQueueDuplicates,
        playbackRate: overrides?.playbackRate ?? stateRef.current.playbackRate,
        normalizationEnabled:
          overrides?.normalizationEnabled ?? stateRef.current.normalizationEnabled,
        soundProfileId: overrides?.soundProfileId ?? stateRef.current.soundProfileId,
        listeningStats: overrides?.listeningStats ?? stateRef.current.listeningStats,
        songMemories: overrides?.songMemories ?? stateRef.current.songMemories,
      };
      lastPersistedAtRef.current = Date.now();
      void savePersistedPlaybackState(snap);
    },
    [],
  );

  const commitTrackId = useCallback((trackId: TrackId) => {
    if (stateRef.current.currentTrackId !== trackId) {
      // Never show the previous song's waveform while the new one loads.
      setCurrentTrackWaveform(null);
      setWaveformLoading(false);
    }
    stateRef.current.currentTrackId = trackId;
    setCurrentTrackId(trackId);
  }, []);

  const commitPlaybackStatus = useCallback((status: CentralizedPlaybackStatus) => {
    stateRef.current.playbackStatus = status;
    setPlaybackStatus(status);
  }, []);

  const clearLoadTimeout = useCallback(() => {
    if (loadTimeoutRef.current !== null) {
      clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = null;
    }
  }, []);

  const ensureAndroidNotificationPermission = useCallback(async (backgroundEnabled: boolean) => {
    if (!backgroundEnabled || Platform.OS !== 'android') return;
    const androidApi =
      typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version);
    if (!Number.isFinite(androidApi) || androidApi < 33) {
      return;
    }
    try {
      const perm = 'android.permission.POST_NOTIFICATIONS' as const;
      const alreadyGranted = await PermissionsAndroid.check(perm);
      if (alreadyGranted || notificationPermissionAskedRef.current) {
        return;
      }
      notificationPermissionAskedRef.current = true;
      await runWithExternalActivity('permission', () =>
        requestWithPremiumPrompt(
          'notifications',
          async () => PermissionsAndroid.check(perm),
          async () => (await PermissionsAndroid.request(perm)) === PermissionsAndroid.RESULTS.GRANTED,
          { rememberDecline: true },
        ),
      );
    } catch {
      // Non-fatal: playback still proceeds if system prompt is skipped or declined
    }
  }, [runWithExternalActivity]);

  const syncLockScreen = useCallback(
    async (player: AudioPlayer, trackId: TrackId) => {
      if (Platform.OS === 'web') return;
      if (!stateRef.current.backgroundPlaybackEnabled) {
        if (lockScreenAttachedPlayerRef.current === player) {
          try {
            player.clearLockScreenControls();
          } catch {
            // Ignore cleanup errors when background playback is disabled
          }
          lockScreenAttachedPlayerRef.current = null;
        }
        return;
      }

      // Avoid starting a fresh Android foreground MediaSessionService once already backgrounded
      // (Android 12+ throws ForegroundServiceStartNotAllowedException). Updating an active one is safe.
      if (lockScreenAttachedPlayerRef.current !== player && AppState.currentState !== 'active') {
        return;
      }

      const track = getTrackById(trackId);
      const rawArtworkUrl = await resolveTrackArtworkUri(trackId);
      if (
        playerRef.current !== player ||
        !stateRef.current.unlocked ||
        !stateRef.current.backgroundPlaybackEnabled
      ) {
        return;
      }
      if (lockScreenAttachedPlayerRef.current !== player && AppState.currentState !== 'active') {
        return;
      }
      // Expo Audio records coerce artworkUrl via java.net.URL on Android; reject bare drawable names
      // so a MalformedURLException never silently blocks MediaSession foreground service startup.
      const validArtworkUrl =
        rawArtworkUrl && /^(file|https?):\/\//i.test(rawArtworkUrl)
          ? rawArtworkUrl
          : undefined;
      const baseMetadata = {
        title: track.title,
        artist: track.artist,
        albumTitle: `Aaru's Melody · ${track.album}`,
      };
      const metadata = validArtworkUrl
        ? { ...baseMetadata, artworkUrl: validArtworkUrl }
        : baseMetadata;

      // Reuse the active MediaSession across track switches instead of tearing down and rebuilding
      // the foreground service session on every song change.
      if (lockScreenAttachedPlayerRef.current === player) {
        try {
          player.updateLockScreenMetadata(metadata);
          return;
        } catch {
          if (validArtworkUrl) {
            try {
              player.updateLockScreenMetadata(baseMetadata);
              return;
            } catch {
              lockScreenAttachedPlayerRef.current = null;
            }
          } else {
            lockScreenAttachedPlayerRef.current = null;
          }
        }
      }
      try {
        lockScreenAttachedPlayerRef.current = player;
        player.setActiveForLockScreen(true, metadata, {
          showSeekBackward: true,
          showSeekForward: true,
        });
        if (lockScreenRetryTimerRef.current !== null) {
          clearTimeout(lockScreenRetryTimerRef.current);
        }
        // Re-sync metadata once AudioControlsService completes async foreground binding
        lockScreenRetryTimerRef.current = setTimeout(() => {
          lockScreenRetryTimerRef.current = null;
          if (
            playerRef.current === player &&
            lockScreenAttachedPlayerRef.current === player &&
            stateRef.current.unlocked &&
            stateRef.current.backgroundPlaybackEnabled
          ) {
            try {
              player.updateLockScreenMetadata(metadata);
            } catch {
              // Ignore if service detached
            }
          }
        }, 380);
      } catch {
        if (validArtworkUrl) {
          try {
            player.setActiveForLockScreen(true, baseMetadata, {
              showSeekBackward: true,
              showSeekForward: true,
            });
            return;
          } catch {
            lockScreenAttachedPlayerRef.current = null;
          }
        } else {
          lockScreenAttachedPlayerRef.current = null;
        }
      }
    },
    [],
  );

  const ensurePlayer = useCallback((): AudioPlayer => {
    if (playerRef.current) return playerRef.current;

    const player = createAudioPlayer(null, {
      updateInterval: STATUS_POLL_INTERVAL_MS,
      keepAudioSessionActive: true,
    });
    player.volume = stateRef.current.muted ? 0 : clampVolume(stateRef.current.volume);
    player.muted = stateRef.current.muted;
    player.loop = stateRef.current.repeatMode === 'one';
    playerStatusSubRef.current?.remove();
    playerStatusSubRef.current = player.addListener('playbackStatusUpdate', (status) => {
      handleStatusRef.current?.(status);
    });
    playerRef.current = player;
    return player;
  }, []);

  const clearCrossfadeTransition = useCallback(() => {
    if (crossfadeIntervalRef.current !== null) {
      clearInterval(crossfadeIntervalRef.current);
      crossfadeIntervalRef.current = null;
    }
    const fading = fadingOutPlayerRef.current;
    fadingOutPlayerRef.current = null;
    if (fading) {
      try {
        fading.pause();
      } catch {
        // Ignore fade cleanup error
      }
      try {
        fading.remove();
      } catch {
        // Ignore release error
      }
    }
    if (playerRef.current && !stateRef.current.muted) {
      try {
        playerRef.current.volume = getEffectiveTrackVolume(stateRef.current.currentTrackId);
      } catch {
        // Ignore volume reset error
      }
    }
  }, [getEffectiveTrackVolume]);

  const disposePlayer = useCallback(() => {
    clearLoadTimeout();
    clearCrossfadeTransition();
    autoCrossfadeTriggeredRef.current = null;
    if (lockScreenRetryTimerRef.current !== null) {
      clearTimeout(lockScreenRetryTimerRef.current);
      lockScreenRetryTimerRef.current = null;
    }
    intentToPlayRef.current = false;
    pendingSeekSecRef.current = null;
    loadedSourceUriRef.current = null;
    loadedTrackIdRef.current = null;
    lockScreenAttachedPlayerRef.current = null;
    pausedByBackgroundPolicyRef.current = false;
    playerStatusSubRef.current?.remove();
    playerStatusSubRef.current = null;
    const player = playerRef.current;
    playerRef.current = null;
    if (player) {
      try {
        player.pause();
      } catch {
        // Ignore teardown errors
      }
      if (Platform.OS !== 'web') {
        try {
          player.clearLockScreenControls();
        } catch {
          // Ignore teardown errors
        }
      }
      try {
        player.remove();
      } catch {
        // Ignore release errors
      }
    }
    PlaybackProgressStore.reset();
    commitPlaybackStatus('idle');
  }, [clearLoadTimeout, commitPlaybackStatus]);

  // Hold Android PARTIAL_WAKE_LOCK only while playing/loading in background so Doze never stalls audio
  useEffect(() => {
    const active =
      unlocked &&
      backgroundPlaybackEnabled &&
      (playbackStatus === 'playing' || playbackStatus === 'loading');
    void AaruAudioSystem.setPlaybackWakeLock(active);
    return () => {
      if (!active) return;
      void AaruAudioSystem.setPlaybackWakeLock(false);
    };
  }, [backgroundPlaybackEnabled, playbackStatus, unlocked]);

  // Configure Expo audio mode ONLY when background setting or lock changes (never per-track!)
  useEffect(() => {
    if (!unlocked) return;
    if (lastAudioModeBgRef.current === backgroundPlaybackEnabled) return;
    lastAudioModeBgRef.current = backgroundPlaybackEnabled;
    void setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: backgroundPlaybackEnabled,
      interruptionMode: 'doNotMix',
    }).catch(() => {
      lastAudioModeBgRef.current = null;
    });
  }, [backgroundPlaybackEnabled, unlocked]);

  // Hydrate persisted state and verify offline audio sandbox on unlock; clear immediately if locked
  useEffect(() => {
    if (!unlocked) {
      hydratedRef.current = false;
      clearPendingBackgroundResume();
      disposePlayer();
      return;
    }

    let cancelled = false;
    void (async () => {
      const [sandboxInfo, persisted] = await Promise.all([
        ensurePrivateAudioSandbox(),
        loadPersistedPlaybackState(),
      ]);
      if (cancelled) return;

      setSandboxProtected(sandboxInfo.noMediaProtected);
      // Always use bundled soundtrack files cleanly (purge any legacy imported audio overrides).
      const staleImportedIds = Object.keys(persisted.importedTracks ?? {}) as TrackId[];
      if (staleImportedIds.length > 0) {
        void Promise.all(staleImportedIds.map((id) => removeCustomImportedTrack(id))).catch(() => undefined);
      }
      stateRef.current.importedTracks = {};
      setImportedTracks({});
      stateRef.current.volume = persisted.volume;
      setVolumeState(persisted.volume);
      stateRef.current.muted = persisted.muted;
      setMuted(persisted.muted);
      stateRef.current.repeatMode = persisted.repeatMode;
      setRepeatMode(persisted.repeatMode);
      stateRef.current.shuffle = persisted.shuffle;
      setShuffle(persisted.shuffle);
      stateRef.current.backgroundPlaybackEnabled = persisted.backgroundPlaybackEnabled;
      setBackgroundPlaybackEnabledState(persisted.backgroundPlaybackEnabled);
      stateRef.current.favoriteTrackIds = persisted.favoriteTrackIds;
      setFavoriteTrackIds(persisted.favoriteTrackIds);
      stateRef.current.recentlyPlayed = persisted.recentlyPlayed;
      setRecentlyPlayed(persisted.recentlyPlayed);
      stateRef.current.crossfadeDurationSec = persisted.crossfadeDurationSec;
      setCrossfadeDurationState(persisted.crossfadeDurationSec);
      const nextQueue = persisted.upNextQueue ?? [];
      stateRef.current.upNextQueue = nextQueue;
      setUpNextQueueState(nextQueue);
      const nextAllowDupes = persisted.allowQueueDuplicates ?? true;
      stateRef.current.allowQueueDuplicates = nextAllowDupes;
      setAllowQueueDuplicates(nextAllowDupes);
      const nextRate = normalizePlaybackRate(persisted.playbackRate);
      stateRef.current.playbackRate = nextRate;
      setPlaybackRateState(nextRate);
      const nextNorm = Boolean(persisted.normalizationEnabled);
      stateRef.current.normalizationEnabled = nextNorm;
      setNormalizationEnabled(nextNorm);
      const nextProfile = persisted.soundProfileId ?? 'natural';
      stateRef.current.soundProfileId = nextProfile;
      setSoundProfileId(nextProfile);
      const nextStats = persisted.listeningStats ?? { totalListeningSec: 0, playCountsByTrack: {} };
      stateRef.current.listeningStats = nextStats;
      setListeningStats(nextStats);
      const nextMemories = persisted.songMemories ?? {};
      stateRef.current.songMemories = nextMemories;
      setSongMemories(nextMemories);

      userExplicitTrackRef.current = persisted.userExplicitlySelectedTrack;

      const initialTrackId = persisted.currentTrackId;
      const initialResolved = await resolveTrackAudioSource(initialTrackId);
      if (cancelled) return;

      const eagerMap: Partial<Record<TrackId, ResolvedTrackSource>> = {
        [initialTrackId]: initialResolved,
      };
      stateRef.current.trackSources = eagerMap;
      setTrackSources((prev) => ({ ...prev, ...eagerMap }));

      const trackMeta = getTrackById(initialTrackId);
      const source = eagerMap[initialTrackId];
      commitTrackId(initialTrackId);

      const initialDuration = source?.durationSec ?? trackMeta.expectedDurationSec;
      const restoredPos = clampSeekPosition(persisted.positionSec, initialDuration);
      lastPositionRef.current = restoredPos;
      lastDurationRef.current = initialDuration;
      PlaybackProgressStore.update(restoredPos, initialDuration, true);

      if (source && !source.uri) {
        commitPlaybackStatus(source.availability === 'missing' ? 'missing' : 'error');
        setErrorMessage(source.errorMessage ?? buildMissingAudioGuidance(trackMeta));
      } else {
        commitPlaybackStatus(restoredPos > 0 ? 'paused' : 'idle');
        setErrorMessage(null);
      }

      hydratedRef.current = true;
      if (staleImportedIds.length > 0) {
        persistCurrentState({ importedTracks: {} });
      }

      // Resolve remaining bundled assets gradually after hydration so unlock never stalls low-RAM flash I/O
      const remainingIds = TRACK_ORDER.filter((id) => !(id in eagerMap));
      for (const id of remainingIds) {
        if (cancelled) return;
        const resolved = await resolveTrackAudioSource(id);
        if (cancelled) return;
        setTrackSources((prev) => {
          if (prev[id]) return prev;
          const next = { ...prev, [id]: resolved };
          stateRef.current.trackSources = next;
          return next;
        });
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [commitPlaybackStatus, commitTrackId, disposePlayer, unlocked]);

  const loadAndOptionallyPlayRef = useRef<
    ((trackId: TrackId, options?: TrackLoadOptions) => Promise<void>) | null
  >(null);

  const loadAndOptionallyPlay = useCallback(
    async (trackId: TrackId, options: TrackLoadOptions = {}) => {
      if (!stateRef.current.unlocked) return;

      const generation = ++loadGenerationRef.current;
      const {
        autoplay = false,
        startPositionSec,
        explicitUserChoice = false,
        skipCrossfade = false,
      } = options;

      if (explicitUserChoice) {
        userExplicitTrackRef.current = true;
      }

      const track = getTrackById(trackId);
      const wasSameActiveTrack = trackId === stateRef.current.currentTrackId;
      commitTrackId(trackId);
      setErrorMessage(null);
      setInterruptionNotice(null);
      finishedGuardRef.current = null;
      pausedByCallRef.current = false;

      if (autoplay) {
        pausedByBackgroundPolicyRef.current = false;
        clearPendingBackgroundResume();
        stopForegroundAudio();
        void ensureAndroidNotificationPermission(stateRef.current.backgroundPlaybackEnabled);
        // Only reconfigure Android AudioMode if it actually changed; calling setAudioModeAsync
        // on every track switch/resume briefly drops AudioFocus and causes a 1-2s silence gap!
        if (lastAudioModeBgRef.current !== stateRef.current.backgroundPlaybackEnabled) {
          lastAudioModeBgRef.current = stateRef.current.backgroundPlaybackEnabled;
          await setAudioModeAsync({
            playsInSilentMode: true,
            shouldPlayInBackground: stateRef.current.backgroundPlaybackEnabled,
            interruptionMode: 'doNotMix',
          }).catch(() => {
            lastAudioModeBgRef.current = null;
          });
          if (generation !== loadGenerationRef.current || !stateRef.current.unlocked) {
            return;
          }
        }
      }

      const customRecord = stateRef.current.importedTracks[trackId];
      const existingResolved = stateRef.current.trackSources[trackId];
      const resolved =
        existingResolved && existingResolved.uri
          ? existingResolved
          : await resolveTrackAudioSource(trackId, customRecord);

      if (generation !== loadGenerationRef.current || !stateRef.current.unlocked) {
        return;
      }

      setTrackSources((prev) => {
        const next = { ...prev, [trackId]: resolved };
        stateRef.current.trackSources = next;
        return next;
      });

      if (!resolved.uri) {
        clearLoadTimeout();
        intentToPlayRef.current = false;
        loadedSourceUriRef.current = null;
        loadedTrackIdRef.current = trackId;
        PlaybackProgressStore.update(0, 0, true);
        commitPlaybackStatus(resolved.availability === 'missing' ? 'missing' : 'error');
        setErrorMessage(resolved.errorMessage ?? buildMissingAudioGuidance(track));
        try {
          playerRef.current?.pause();
        } catch {
          // Ignore
        }
        persistCurrentState({ currentTrackId: trackId, positionSec: 0 });
        return;
      }

      const targetDuration = resolved.durationSec ?? track.expectedDurationSec;
      lastDurationRef.current = targetDuration;
      autoCrossfadeTriggeredRef.current = null;

      const effectiveVol = getEffectiveTrackVolume(trackId);
      const shouldCrossfade =
        !skipCrossfade &&
        autoplay &&
        Platform.OS !== 'web' &&
        // Crossfade creates a second player, which breaks the single media
        // session on Android while the app is in the background.
        AppState.currentState === 'active' &&
        !stateRef.current.muted &&
        effectiveVol > 0.04 &&
        stateRef.current.crossfadeDurationSec > 0 &&
        loadedTrackIdRef.current !== null &&
        loadedTrackIdRef.current !== trackId &&
        Boolean(playerRef.current?.playing) &&
        stateRef.current.playbackStatus === 'playing';

      let outgoingFadeStarted = false;
      const outgoingTrackId = loadedTrackIdRef.current ?? trackId;
      if (shouldCrossfade && playerRef.current) {
        clearCrossfadeTransition();
        const outgoingPlayer = playerRef.current;
        playerStatusSubRef.current?.remove();
        playerStatusSubRef.current = null;
        playerSampleSubRef.current?.remove();
        playerSampleSubRef.current = null;
        playerRef.current = null;
        lockScreenAttachedPlayerRef.current = null;
        fadingOutPlayerRef.current = outgoingPlayer;
        outgoingFadeStarted = true;
      } else {
        clearCrossfadeTransition();
      }

      const player = ensurePlayer();
      player.volume = outgoingFadeStarted ? 0 : effectiveVol;
      player.muted = stateRef.current.muted;
      player.loop = stateRef.current.repeatMode === 'one';
      try {
        player.setPlaybackRate(stateRef.current.playbackRate, 'medium');
      } catch {
        // Ignore rate error before source ready
      }

      if (outgoingFadeStarted && fadingOutPlayerRef.current) {
        const crossfadeMs = stateRef.current.crossfadeDurationSec * 1000;
        const outgoingPlayer = fadingOutPlayerRef.current;
        const waitStartedAt = Date.now();
        let fadeStartedAt: number | null = null;
        crossfadeIntervalRef.current = setInterval(() => {
          const incomingReady =
            playerRef.current === player &&
            (Boolean(player.playing) || player.currentTime > 0.015 || Date.now() - waitStartedAt >= 2000);
          if (!incomingReady) {
            try {
              if (fadingOutPlayerRef.current === outgoingPlayer) {
                outgoingPlayer.volume = getEffectiveTrackVolume(outgoingTrackId);
              }
            } catch {
              // Outgoing player may already be torn down
            }
            return;
          }
          if (fadeStartedAt === null) {
            fadeStartedAt = Date.now();
          }
          const elapsed = Date.now() - fadeStartedAt;
          const progress = Math.min(1, elapsed / crossfadeMs);
          const masterNow = stateRef.current.muted ? 0 : clampVolume(stateRef.current.volume);
          const gains = computeEqualPowerCrossfadeGains(progress, masterNow);
          const outNorm = computeNormalizationGain(
            waveformCacheRef.current[outgoingTrackId]?.bins,
            stateRef.current.normalizationEnabled,
            stateRef.current.soundProfileId,
          );
          const inNorm = computeNormalizationGain(
            waveformCacheRef.current[trackId]?.bins,
            stateRef.current.normalizationEnabled,
            stateRef.current.soundProfileId,
          );
          try {
            if (fadingOutPlayerRef.current === outgoingPlayer) {
              outgoingPlayer.volume = clampVolume(gains.outgoing * outNorm);
            }
          } catch {
            // Outgoing player may already be torn down
          }
          try {
            if (playerRef.current === player && !stateRef.current.muted) {
              player.volume = clampVolume(gains.incoming * inNorm);
            }
          } catch {
            // Incoming player may have been replaced
          }
          if (progress >= 1) {
            clearCrossfadeTransition();
          }
        }, 45);
      }

      const alreadyLoadedSameSource =
        loadedTrackIdRef.current === trackId &&
        loadedSourceUriRef.current === resolved.uri &&
        player.isLoaded;

      if (alreadyLoadedSameSource) {
        clearLoadTimeout();
        if (typeof startPositionSec === 'number') {
          const curDur = player.duration || targetDuration;
          const clamped = clampSeekPosition(startPositionSec, curDur);
          const alreadyClose = Math.abs((player.currentTime ?? lastPositionRef.current) - clamped) < 1.5;
          if (!alreadyClose) {
            lastPositionRef.current = clamped;
            PlaybackProgressStore.update(clamped, curDur, true);
            try {
              await player.seekTo(clamped);
            } catch {
              // Ignore seek failure
            }
            if (generation !== loadGenerationRef.current || !stateRef.current.unlocked) {
              return;
            }
          }
        }
        if (autoplay) {
          intentToPlayRef.current = true;
          try {
            if (typeof startPositionSec !== 'number' && player.currentStatus.playbackState === 'ended') {
              lastPositionRef.current = 0;
              PlaybackProgressStore.update(0, player.duration || targetDuration, true);
              await player.seekTo(0).catch(() => undefined);
              if (generation !== loadGenerationRef.current || !stateRef.current.unlocked) {
                return;
              }
            }
            if (!player.playing) {
              player.play();
            }
            commitPlaybackStatus('playing');
            void syncLockScreen(player, trackId);
          } catch (err) {
            intentToPlayRef.current = false;
            commitPlaybackStatus('error');
            setErrorMessage(err instanceof Error ? err.message : 'Unable to start audio playback.');
          }
        } else {
          if (player.playing) {
            try {
              player.pause();
            } catch {
              // Ignore pause failure
            }
          }
          commitPlaybackStatus('paused');
        }
        persistCurrentState({ currentTrackId: trackId });
        return;
      }

      const initialSeek =
        typeof startPositionSec === 'number'
          ? clampSeekPosition(startPositionSec, targetDuration)
          : wasSameActiveTrack && loadedTrackIdRef.current === null
            ? clampSeekPosition(lastPositionRef.current, targetDuration)
            : 0;

      lastPositionRef.current = initialSeek;
      pendingSeekSecRef.current = initialSeek > 0 ? initialSeek : null;
      intentToPlayRef.current = autoplay;
      PlaybackProgressStore.update(initialSeek, targetDuration, true);
      commitPlaybackStatus('loading');

      clearLoadTimeout();
      loadTimeoutRef.current = setTimeout(() => {
        if (generation !== loadGenerationRef.current) return;
        const activePlayer = playerRef.current;
        if (activePlayer && isPlayerReadyStatus(activePlayer.currentStatus)) {
          return;
        }
        intentToPlayRef.current = false;
        commitPlaybackStatus('error');
        setErrorMessage(
          `Could not load "${track.title}". The audio file may be corrupted or an unsupported format.`,
        );
      }, LOAD_TIMEOUT_MS);

      const sourceUri = resolved.uri;
      const loadIntoPlayer = (targetPlayer: AudioPlayer) => {
        // Avoid calling pause() before replace() when transitioning immediately to play from 0:00,
        // so ExoPlayer keeps playWhenReady=true and audio focus across seamless track switches.
        if (!autoplay || initialSeek > 0) {
          try {
            if (targetPlayer.playing) {
              targetPlayer.pause();
            }
          } catch {
            // Ignore pause errors prior to source replacement
          }
        }
        loadedTrackIdRef.current = trackId;
        loadedSourceUriRef.current = sourceUri;
        ignoringEndedUntilResetRef.current = true;
        targetPlayer.replace({ uri: sourceUri });
        void syncLockScreen(targetPlayer, trackId);
        if (autoplay && initialSeek === 0) {
          try {
            targetPlayer.play();
          } catch {
            // Will retry inside playbackStatusUpdate once native preparation finishes
          }
        }
        return targetPlayer;
      };

      try {
        let activePlayer = player;
        try {
          activePlayer = loadIntoPlayer(player);
        } catch {
          // Recover cleanly if an underlying native player instance entered a stale error state.
          disposePlayer();
          if (generation !== loadGenerationRef.current || !stateRef.current.unlocked) {
            return;
          }
          intentToPlayRef.current = autoplay;
          pendingSeekSecRef.current = initialSeek > 0 ? initialSeek : null;
          const freshPlayer = ensurePlayer();
          freshPlayer.volume = outgoingFadeStarted ? 0 : getEffectiveTrackVolume(trackId);
          freshPlayer.muted = stateRef.current.muted;
          freshPlayer.loop = stateRef.current.repeatMode === 'one';
          try {
            freshPlayer.setPlaybackRate(stateRef.current.playbackRate, 'medium');
          } catch {
            // Ignore rate error
          }
          activePlayer = loadIntoPlayer(freshPlayer);
        }

        const immediateStatus = activePlayer.currentStatus;
        const readySynchronously = isPlayerReadyStatus(immediateStatus);

        if (readySynchronously) {
          clearLoadTimeout();
          if (pendingSeekSecRef.current !== null) {
            const seekTarget = pendingSeekSecRef.current;
            pendingSeekSecRef.current = null;
            await activePlayer.seekTo(seekTarget).catch(() => undefined);
            if (generation !== loadGenerationRef.current || !stateRef.current.unlocked) {
              return;
            }
          }
          if (autoplay) {
            activePlayer.play();
            commitPlaybackStatus('playing');
          } else {
            commitPlaybackStatus('paused');
          }
        } else if (autoplay) {
          commitPlaybackStatus('loading');
        }
      } catch (err) {
        clearLoadTimeout();
        intentToPlayRef.current = false;
        commitPlaybackStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : `Playback failed for "${track.title}". Please verify or re-import the audio file.`,
        );
      }

      persistCurrentState({ currentTrackId: trackId, positionSec: initialSeek });
    },
    [
      clearCrossfadeTransition,
      clearLoadTimeout,
      commitPlaybackStatus,
      commitTrackId,
      disposePlayer,
      ensureAndroidNotificationPermission,
      ensurePlayer,
      persistCurrentState,
      syncLockScreen,
    ],
  );
  loadAndOptionallyPlayRef.current = loadAndOptionallyPlay;

  // Listen to native Expo AudioPlayer status updates synchronously from the single player instance
  useEffect(() => {
    if (!unlocked) return;

    const handleStatus = (status: AudioStatus) => {
      const player = playerRef.current;
      if (!player || !stateRef.current.unlocked) return;
      const trackId = stateRef.current.currentTrackId;
      const fallbackDur =
        stateRef.current.trackSources[trackId]?.durationSec ?? getTrackById(trackId).expectedDurationSec;
      const duration = status.duration > 0 ? status.duration : fallbackDur;
      const currentTime = Math.max(0, status.currentTime ?? 0);

      const statusIsReady = isPlayerReadyStatus(status);

      let didInitiatePendingSeek = false;
      if (statusIsReady) {
        clearLoadTimeout();
        if (pendingSeekSecRef.current !== null) {
          const seekTarget = clampSeekPosition(pendingSeekSecRef.current, duration);
          pendingSeekSecRef.current = null;
          didInitiatePendingSeek = true;
          lastPositionRef.current = seekTarget;
          PlaybackProgressStore.update(seekTarget, duration, true);
          void player.seekTo(seekTarget).catch(() => undefined);
        }
        if (
          intentToPlayRef.current &&
          !status.playing &&
          (stateRef.current.backgroundPlaybackEnabled || AppState.currentState === 'active')
        ) {
          try {
            player.play();
          } catch {
            // Keep UI consistent below
          }
        }
      }

      lastDurationRef.current = duration;
      // Ignore stale poll ticks right after a seek or a track replacement, so the
      // progress bar never jumps backward to the old position.
      const seekGuard = lastSeekGuardRef.current;
      const seekGuardActive =
        seekGuard !== null &&
        Date.now() - seekGuard.atMs < 750 &&
        Math.abs(currentTime - seekGuard.targetSec) > 1.25;
      if (!didInitiatePendingSeek && !seekGuardActive && (statusIsReady || status.playing || status.didJustFinish)) {
        if (seekGuard && Math.abs(currentTime - seekGuard.targetSec) <= 1.25) {
          lastSeekGuardRef.current = null;
        }
        if (!status.didJustFinish) {
          ignoringEndedUntilResetRef.current = false;
          lastPositionRef.current = currentTime;
        }
        PlaybackProgressStore.update(status.didJustFinish ? duration : currentTime, duration);
      }

      if (status.playing) {
        // Once playback begins and any initial seek has been dispatched, clear pending-autoplay
        // so pausing from lock-screen controls or system focus loss is respected instead of undone.
        if (!didInitiatePendingSeek && pendingSeekSecRef.current === null) {
          intentToPlayRef.current = false;
        }
        pausedByBackgroundPolicyRef.current = false;
        ignoringEndedUntilResetRef.current = false;
        commitPlaybackStatus('playing');
        setErrorMessage(null);

        // Record actual playback in Recently Played & play stats once per active track start
        if (lastRecordedPlayedRef.current !== `${trackId}:${loadGenerationRef.current}`) {
          lastRecordedPlayedRef.current = `${trackId}:${loadGenerationRef.current}`;
          lastStatTickAtRef.current = Date.now();
          const nextRecent = recordRecentlyPlayedTrack(stateRef.current.recentlyPlayed, trackId);
          const nextStats = recordTrackStartCount(stateRef.current.listeningStats, trackId);
          stateRef.current.listeningStats = nextStats;
          setListeningStats(nextStats);
          if (nextRecent !== stateRef.current.recentlyPlayed) {
            stateRef.current.recentlyPlayed = nextRecent;
            setRecentlyPlayed(nextRecent);
          }
          persistCurrentState({
            recentlyPlayed: nextRecent,
            listeningStats: nextStats,
            positionSec: currentTime,
          });
        } else {
          const tickNow = Date.now();
          if (lastStatTickAtRef.current > 0) {
            const elapsedSec = Math.min(2, Math.max(0, (tickNow - lastStatTickAtRef.current) / 1000));
            if (elapsedSec >= 0.9) {
              lastStatTickAtRef.current = tickNow;
              const nextStats = recordListeningProgressSeconds(stateRef.current.listeningStats, elapsedSec);
              stateRef.current.listeningStats = nextStats;
              setListeningStats(nextStats);
            }
          } else {
            lastStatTickAtRef.current = tickNow;
          }
        }

        // Trigger seamless crossfade before track end when crossfade is active and multiple tracks repeat
        const xfSec = stateRef.current.crossfadeDurationSec;
        if (
          Platform.OS !== 'web' &&
          AppState.currentState === 'active' &&
          xfSec > 0 &&
          !stateRef.current.muted &&
          duration > xfSec + 2.5 &&
          currentTime >= duration - (xfSec + 0.35) &&
          stateRef.current.repeatMode !== 'one' &&
          autoCrossfadeTriggeredRef.current !== `${trackId}:${loadGenerationRef.current}`
        ) {
          let chosenNextId: TrackId | null = null;
          let shouldAutoAdvance = false;
          if (stateRef.current.upNextQueue.length > 0) {
            const popped = consumeNextFromQueue(stateRef.current.upNextQueue);
            if (popped.nextTrackId) {
              chosenNextId = popped.nextTrackId;
              shouldAutoAdvance = true;
              stateRef.current.upNextQueue = popped.remaining;
              setUpNextQueueState(popped.remaining);
              persistCurrentState({ upNextQueue: popped.remaining });
            }
          }
          if (!chosenNextId) {
            const playableTrackIds = new Set<TrackId>(
              TRACK_ORDER.filter((id) => {
                const src = stateRef.current.trackSources[id];
                return !src || Boolean(src.uri);
              }),
            );
            const resolvedNext = resolveAdjacentTrackId({
              currentTrackId: trackId,
              queueIds: TRACK_ORDER,
              playableTrackIds,
              shuffle: stateRef.current.shuffle,
              repeatMode: stateRef.current.repeatMode,
              direction: 'next',
              autoAdvance: true,
            });
            chosenNextId = resolvedNext.nextTrackId;
            shouldAutoAdvance = resolvedNext.shouldPlay;
          }
          if (shouldAutoAdvance && chosenNextId && chosenNextId !== trackId) {
            autoCrossfadeTriggeredRef.current = `${trackId}:${loadGenerationRef.current}`;
            void loadAndOptionallyPlayRef.current?.(chosenNextId, {
              autoplay: true,
              startPositionSec: 0,
              explicitUserChoice: false,
            });
            return;
          }
        }

        if (
          stateRef.current.backgroundPlaybackEnabled &&
          lockScreenAttachedPlayerRef.current !== player &&
          AppState.currentState === 'active'
        ) {
          void syncLockScreen(player, trackId);
        }
        const now = Date.now();
        if (now - lastPersistedAtRef.current >= PERSIST_POSITION_INTERVAL_MS) {
          persistCurrentState({ positionSec: currentTime });
        }
        return;
      }

      if (status.didJustFinish && stateRef.current.repeatMode !== 'one') {
        if (ignoringEndedUntilResetRef.current) return;
        const finishToken = `${trackId}:${Math.round(duration)}`;
        if (finishedGuardRef.current === finishToken) return;
        finishedGuardRef.current = finishToken;
        intentToPlayRef.current = false;

        let nextTrackId: TrackId;
        let shouldPlay: boolean;
        if (stateRef.current.upNextQueue.length > 0) {
          const popped = consumeNextFromQueue(stateRef.current.upNextQueue);
          if (popped.nextTrackId) {
            stateRef.current.upNextQueue = popped.remaining;
            setUpNextQueueState(popped.remaining);
            persistCurrentState({ upNextQueue: popped.remaining });
            nextTrackId = popped.nextTrackId;
            shouldPlay = true;
          } else {
            nextTrackId = trackId;
            shouldPlay = false;
          }
        } else {
          const playableTrackIds = new Set<TrackId>(
            TRACK_ORDER.filter((id) => {
              const src = stateRef.current.trackSources[id];
              return !src || Boolean(src.uri);
            }),
          );
          const resolvedNext = resolveAdjacentTrackId({
            currentTrackId: trackId,
            queueIds: TRACK_ORDER,
            playableTrackIds,
            shuffle: stateRef.current.shuffle,
            repeatMode: stateRef.current.repeatMode,
            direction: 'next',
            autoAdvance: true,
          });
          nextTrackId = resolvedNext.nextTrackId;
          shouldPlay = resolvedNext.shouldPlay;
        }

        if (shouldPlay) {
          void loadAndOptionallyPlayRef.current?.(nextTrackId, {
            autoplay: true,
            startPositionSec: 0,
            explicitUserChoice: false,
          });
        } else {
          lastPositionRef.current = 0;
          PlaybackProgressStore.update(0, duration, true);
          void player.seekTo(0).catch(() => undefined);
          commitPlaybackStatus('paused');
          persistCurrentState({ positionSec: 0 });
        }
        return;
      }

      if (statusIsReady) {
        if (!intentToPlayRef.current) {
          commitPlaybackStatus('paused');
        }
      } else if (status.isBuffering || status.playbackState === 'buffering' || intentToPlayRef.current) {
        if (stateRef.current.playbackStatus !== 'error' && stateRef.current.playbackStatus !== 'missing') {
          commitPlaybackStatus('loading');
        }
      }
    };

    handleStatusRef.current = handleStatus;
    ensurePlayer();
    return () => {
      handleStatusRef.current = null;
    };
  }, [clearLoadTimeout, commitPlaybackStatus, ensurePlayer, persistCurrentState, syncLockScreen, unlocked]);

  // Register single player with AudioCoordinator so CakeAnimation piano never collides
  useEffect(() => {
    if (!unlocked) return;
    return registerBackgroundMusic({
      isPlaying: () => Boolean(playerRef.current?.playing),
      pause: () => {
        intentToPlayRef.current = false;
        try {
          playerRef.current?.pause();
        } catch {
          // Ignore
        }
        if (stateRef.current.playbackStatus === 'playing') {
          commitPlaybackStatus('paused');
        }
        persistCurrentState();
      },
      resume: () => {
        if (!stateRef.current.unlocked) return;
        stopForegroundAudio();
        const player = playerRef.current;
        if (player && player.isLoaded) {
          intentToPlayRef.current = true;
          try {
            player.play();
            commitPlaybackStatus('playing');
          } catch {
            intentToPlayRef.current = false;
          }
        } else {
          void loadAndOptionallyPlayRef.current?.(stateRef.current.currentTrackId, {
            autoplay: true,
            startPositionSec: lastPositionRef.current,
          });
        }
      },
    });
  }, [commitPlaybackStatus, persistCurrentState, unlocked]);

  // Android headphone disconnect (AUDIO_BECOMING_NOISY) & phone-call audio-mode safety
  useEffect(() => {
    if (!unlocked) return;
    let cleanup: (() => void) | null = null;
    let mounted = true;

    void AaruAudioSystem.startMonitoring({
      onBecomingNoisy: () => {
        clearPendingBackgroundResume();
        if (playerRef.current?.playing) {
          intentToPlayRef.current = false;
          try {
            playerRef.current.pause();
          } catch {
            // Ignore
          }
          commitPlaybackStatus('paused');
          setInterruptionNotice('Paused automatically when headphones disconnected.');
          persistCurrentState();
        }
      },
      onCallInterruptionChange: (callActive) => {
        if (callActive) {
          if (playerRef.current?.playing) {
            pausedByCallRef.current = true;
            intentToPlayRef.current = false;
            try {
              playerRef.current.pause();
            } catch {
              // Ignore
            }
            commitPlaybackStatus('paused');
            setInterruptionNotice('Paused during phone call.');
            persistCurrentState();
          }
        } else if (pausedByCallRef.current) {
          pausedByCallRef.current = false;
          setInterruptionNotice(null);
          if (playerRef.current?.isLoaded && stateRef.current.unlocked) {
            intentToPlayRef.current = true;
            try {
              playerRef.current.play();
              commitPlaybackStatus('playing');
            } catch {
              intentToPlayRef.current = false;
            }
          }
        }
      },
    }).then((dispose) => {
      if (!mounted) {
        dispose();
      } else {
        cleanup = dispose;
      }
    });

    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [commitPlaybackStatus, persistCurrentState, unlocked]);

  // Graceful AppState background enforcement/persistence and foreground resync
  useEffect(() => {
    if (!unlocked) return;
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const action = evaluateBackgroundAppStateTransition({
        nextState,
        backgroundPlaybackEnabled: stateRef.current.backgroundPlaybackEnabled,
        pausedDueToBackgroundPolicy: pausedByBackgroundPolicyRef.current,
      });

      if (action === 'pause-on-background') {
        const player = playerRef.current;
        const wasPlayingOrLoading =
          Boolean(player && (player.playing || intentToPlayRef.current)) ||
          stateRef.current.playbackStatus === 'playing' ||
          stateRef.current.playbackStatus === 'loading';
        pausedByBackgroundPolicyRef.current = wasPlayingOrLoading;
        clearPendingBackgroundResume();
        intentToPlayRef.current = false;
        if (player) {
          try {
            if (player.playing) {
              player.pause();
            }
          } catch {
            // Ignore pause errors during background transition
          }
          if (Platform.OS !== 'web') {
            try {
              player.clearLockScreenControls();
            } catch {
              // Ignore MediaSession cleanup errors
            }
            lockScreenAttachedPlayerRef.current = null;
          }
        }
        if (wasPlayingOrLoading) {
          commitPlaybackStatus('paused');
          setInterruptionNotice('Paused automatically because Background Play is Off.');
        }
        persistCurrentState();
        return;
      }

      if (action === 'sync-foreground-lockscreen') {
        pausedByBackgroundPolicyRef.current = false;
        const player = playerRef.current;
        if (player && player.isLoaded && player.playing && lockScreenAttachedPlayerRef.current === player) {
          void syncLockScreen(player, stateRef.current.currentTrackId);
        }
        persistCurrentState();
        return;
      }

      if (action === 'persist-only') {
        persistCurrentState();
        return;
      }

      void setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: stateRef.current.backgroundPlaybackEnabled,
        interruptionMode: 'doNotMix',
      }).catch(() => undefined);

      const player = playerRef.current;
      if (action === 'enforce-paused-on-foreground') {
        pausedByBackgroundPolicyRef.current = false;
        intentToPlayRef.current = false;
        if (player) {
          // Neutralize native AudioModule.OnActivityEntersForeground auto-resume when Bg Play is Off
          try {
            if (player.playing) {
              player.pause();
            }
          } catch {
            // Ignore
          }
          if (Platform.OS !== 'web') {
            try {
              player.clearLockScreenControls();
            } catch {
              // Ignore
            }
            lockScreenAttachedPlayerRef.current = null;
          }
        }
        commitPlaybackStatus('paused');
        persistCurrentState();
        return;
      }

      if (!player) return;
      const status = player.currentStatus;
      const fallbackDur =
        stateRef.current.trackSources[stateRef.current.currentTrackId]?.durationSec ??
        lastDurationRef.current;
      const duration = status.duration > 0 ? status.duration : fallbackDur;
      const pos = Math.max(0, status.currentTime ?? lastPositionRef.current);
      lastPositionRef.current = pos;
      lastDurationRef.current = duration;
      PlaybackProgressStore.update(pos, duration, true);
      if (status.playing) {
        commitPlaybackStatus('playing');
        // Re-attach or refresh the media session after returning to foreground,
        // so lock-screen controls and the media notification never go missing.
        if (stateRef.current.backgroundPlaybackEnabled && Platform.OS !== 'web') {
          void syncLockScreen(player, stateRef.current.currentTrackId);
        }
      } else if (status.isLoaded && !status.didJustFinish && status.playbackState !== 'ended') {
        commitPlaybackStatus('paused');
      }
    });
    return () => subscription.remove();
  }, [commitPlaybackStatus, persistCurrentState, syncLockScreen, unlocked]);

  const selectTrack = useCallback(
    async (trackId: TrackId, options: TrackLoadOptions = {}) => {
      await loadAndOptionallyPlay(trackId, {
        explicitUserChoice: options.explicitUserChoice ?? true,
        autoplay: options.autoplay ?? false,
        startPositionSec: options.startPositionSec,
      });
    },
    [loadAndOptionallyPlay],
  );

  const playTrack = useCallback(
    async (trackId?: TrackId) => {
      const targetId = trackId ?? stateRef.current.currentTrackId;
      const switching = targetId !== stateRef.current.currentTrackId;
      await loadAndOptionallyPlay(targetId, {
        autoplay: true,
        explicitUserChoice: true,
        startPositionSec: switching ? 0 : undefined,
      });
    },
    [loadAndOptionallyPlay],
  );

  const pause = useCallback(
    (notice?: string) => {
      clearPendingBackgroundResume();
      clearCrossfadeTransition();
      intentToPlayRef.current = false;
      pausedByCallRef.current = false;
      pausedByBackgroundPolicyRef.current = false;
      try {
        playerRef.current?.pause();
      } catch {
        // Ignore
      }
      if (notice) setInterruptionNotice(notice);
      if (stateRef.current.playbackStatus !== 'missing' && stateRef.current.playbackStatus !== 'error') {
        commitPlaybackStatus('paused');
      }
      persistCurrentState();
    },
    [clearCrossfadeTransition, commitPlaybackStatus, persistCurrentState],
  );

  const resume = useCallback(async () => {
    await loadAndOptionallyPlay(stateRef.current.currentTrackId, {
      autoplay: true,
      explicitUserChoice: true,
    });
  }, [loadAndOptionallyPlay]);

  const togglePlayPause = useCallback(async () => {
    if (playerRef.current?.playing || stateRef.current.playbackStatus === 'playing') {
      pause();
      return;
    }
    await resume();
  }, [pause, resume]);

  const next = useCallback(async () => {
    if (stateRef.current.upNextQueue.length > 0) {
      const popped = consumeNextFromQueue(stateRef.current.upNextQueue);
      if (popped.nextTrackId) {
        stateRef.current.upNextQueue = popped.remaining;
        setUpNextQueueState(popped.remaining);
        persistCurrentState({ upNextQueue: popped.remaining });
        await loadAndOptionallyPlay(popped.nextTrackId, {
          autoplay: true,
          startPositionSec: 0,
          explicitUserChoice: true,
        });
        return;
      }
    }
    const playableTrackIds = new Set<TrackId>(
      TRACK_ORDER.filter((id) => {
        const src = stateRef.current.trackSources[id];
        return !src || Boolean(src.uri);
      }),
    );
    const { nextTrackId } = resolveAdjacentTrackId({
      currentTrackId: stateRef.current.currentTrackId,
      queueIds: TRACK_ORDER,
      playableTrackIds,
      shuffle: stateRef.current.shuffle,
      repeatMode: stateRef.current.repeatMode,
      direction: 'next',
      autoAdvance: false,
    });
    await loadAndOptionallyPlay(nextTrackId, {
      autoplay: true,
      startPositionSec: 0,
      explicitUserChoice: true,
    });
  }, [loadAndOptionallyPlay, persistCurrentState]);

  const previous = useCallback(async () => {
    // Restart track cleanly if past 3 seconds, matching native mobile music players
    if (lastPositionRef.current > 3 && playerRef.current?.isLoaded) {
      lastPositionRef.current = 0;
      PlaybackProgressStore.update(0, lastDurationRef.current, true);
      await playerRef.current.seekTo(0).catch(() => undefined);
      persistCurrentState({ positionSec: 0 });
      return;
    }

    const playableTrackIds = new Set<TrackId>(
      TRACK_ORDER.filter((id) => {
        const src = stateRef.current.trackSources[id];
        return !src || Boolean(src.uri);
      }),
    );
    const { nextTrackId } = resolveAdjacentTrackId({
      currentTrackId: stateRef.current.currentTrackId,
      queueIds: TRACK_ORDER,
      playableTrackIds,
      shuffle: stateRef.current.shuffle,
      repeatMode: stateRef.current.repeatMode,
      direction: 'previous',
      autoAdvance: false,
    });
    await loadAndOptionallyPlay(nextTrackId, {
      autoplay: true,
      startPositionSec: 0,
      explicitUserChoice: true,
    });
  }, [loadAndOptionallyPlay, persistCurrentState]);

  const seekTo = useCallback(
    async (seconds: number) => {
      const targetSource = stateRef.current.trackSources[stateRef.current.currentTrackId];
      if (!targetSource?.uri) return;
      const duration = Math.max(playerRef.current?.duration ?? 0, lastDurationRef.current);
      const clamped = clampSeekPosition(seconds, duration);
      lastPositionRef.current = clamped;
      lastSeekGuardRef.current = { atMs: Date.now(), targetSec: clamped };
      finishedGuardRef.current = null;
      PlaybackProgressStore.update(clamped, duration, true);

      if (playerRef.current?.isLoaded) {
        await playerRef.current.seekTo(clamped).catch(() => undefined);
      } else {
        pendingSeekSecRef.current = clamped;
      }
      setSeekRevision((prev) => prev + 1);
      persistCurrentState({ positionSec: clamped });
    },
    [persistCurrentState],
  );

  const stop = useCallback(async () => {
    clearPendingBackgroundResume();
    clearCrossfadeTransition();
    intentToPlayRef.current = false;
    pausedByCallRef.current = false;
    pausedByBackgroundPolicyRef.current = false;
    finishedGuardRef.current = null;
    const duration = Math.max(playerRef.current?.duration ?? 0, lastDurationRef.current);
    lastPositionRef.current = 0;
    lastSeekGuardRef.current = { atMs: Date.now(), targetSec: 0 };
    PlaybackProgressStore.update(0, duration, true);
    try {
      playerRef.current?.pause();
      if (playerRef.current?.isLoaded) {
        await playerRef.current.seekTo(0).catch(() => undefined);
      } else {
        pendingSeekSecRef.current = 0;
      }
    } catch {
      // Ignore stop failures on a torn-down player
    }
    if (stateRef.current.playbackStatus !== 'missing' && stateRef.current.playbackStatus !== 'error') {
      commitPlaybackStatus('paused');
    }
    setStopRevision((prev) => prev + 1);
    persistCurrentState({ positionSec: 0 });
  }, [clearCrossfadeTransition, commitPlaybackStatus, persistCurrentState]);

  const getLivePositionSec = useCallback(() => {
    const player = playerRef.current;
    if (player?.isLoaded) {
      const t = player.currentTime;
      if (Number.isFinite(t) && t >= 0) return t;
    }
    return Math.max(0, lastPositionRef.current);
  }, []);

  const setVolume = useCallback(
    (nextVolume: number, persist = true) => {
      const clamped = clampVolume(nextVolume);
      const nextMuted = clamped === 0;
      stateRef.current.volume = clamped;
      stateRef.current.muted = nextMuted;
      setVolumeState(clamped);
      setMuted(nextMuted);
      if (playerRef.current && !crossfadeIntervalRef.current) {
        playerRef.current.muted = nextMuted;
        playerRef.current.volume = getEffectiveTrackVolume(stateRef.current.currentTrackId, clamped);
      }
      if (persist) {
        persistCurrentState({ volume: clamped, muted: nextMuted });
      }
    },
    [getEffectiveTrackVolume, persistCurrentState],
  );

  // Extract genuine track waveform bins on Android via MediaExtractor + MediaCodec and cache by URI
  const activeTrackUri = trackSources[currentTrackId]?.uri ?? null;
  useEffect(() => {
    if (!unlocked || !activeTrackUri) {
      setCurrentTrackWaveform(null);
      setWaveformLoading(false);
      return;
    }

    const cached = waveformCacheRef.current[currentTrackId];
    if (cached && cached.uri === activeTrackUri) {
      setCurrentTrackWaveform(cached.bins);
      setWaveformLoading(false);
      return;
    }

    let cancelled = false;
    setWaveformLoading(true);
    void loadOrExtractTrackWaveform(currentTrackId, activeTrackUri, 48)
      .then((bins) => {
        if (cancelled) return;
        if (bins && bins.length > 0) {
          waveformCacheRef.current[currentTrackId] = { uri: activeTrackUri, bins };
          setCurrentTrackWaveform(bins);
        } else {
          setCurrentTrackWaveform(null);
        }
        setWaveformLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setCurrentTrackWaveform(null);
          setWaveformLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTrackUri, currentTrackId, unlocked]);

  // Probe native hardware Equalizer capabilities once on unlock; never fake unsupported DSP sliders
  useEffect(() => {
    if (!unlocked || Platform.OS !== 'android') return;
    let active = true;
    void AaruAudioSystem.probeNativeEqualizerSupport()
      .then((res) => {
        if (!active) return;
        setEqualizerCapabilities({
          nativeHardwareEqSupported: Boolean(res.supported),
          note: res.reason,
        });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [unlocked]);

  // Attach real audio sampling visualizer when Full Player / Melody UI is actively visible & playing
  useEffect(() => {
    const player = playerRef.current;
    if (!unlocked || !player || playbackStatus !== 'playing' || Platform.OS === 'web') {
      playerSampleSubRef.current?.remove();
      playerSampleSubRef.current = null;
      if (player) {
        try {
          player.setAudioSamplingEnabled(false);
        } catch {
          // Ignore visualizer disable errors
        }
      }
      setLiveSpectrumLevels([]);
      return;
    }

    const activeUiVisible = isFullPlayerOpen || (activeSectionRef.current as string) === 'melody';
    if (!activeUiVisible) {
      playerSampleSubRef.current?.remove();
      playerSampleSubRef.current = null;
      return;
    }

    try {
      player.setAudioSamplingEnabled(true);
      playerSampleSubRef.current?.remove();
      playerSampleSubRef.current = player.addListener('audioSampleUpdate', (sample) => {
        const frames = sample?.channels?.[0]?.frames;
        if (!Array.isArray(frames) || frames.length === 0) return;
        const bands = 16;
        const step = Math.max(1, Math.floor(frames.length / bands));
        const nextBands: number[] = [];
        for (let b = 0; b < bands; b++) {
          let peak = 0;
          const start = b * step;
          const end = Math.min(frames.length, start + step);
          for (let i = start; i < end; i++) {
            const abs = Math.abs(frames[i] ?? 0);
            if (abs > peak) peak = abs;
          }
          nextBands.push(Math.min(1, Math.max(0.08, peak)));
        }
        setLiveSpectrumLevels(nextBands);
      });
    } catch {
      // Permission RECORD_AUDIO not yet granted or Visualizer unavailable on OEM device
      setLiveSpectrumLevels([]);
    }

    return () => {
      playerSampleSubRef.current?.remove();
      playerSampleSubRef.current = null;
      try {
        player.setAudioSamplingEnabled(false);
      } catch {
        // Ignore teardown error
      }
    };
  }, [currentTrackId, isFullPlayerOpen, playbackStatus, unlocked]);

  const isFavoriteTrack = useCallback(
    (trackId: TrackId) => favoriteTrackIds.includes(trackId),
    [favoriteTrackIds],
  );

  const toggleFavoriteTrack = useCallback(
    (trackId: TrackId) => {
      const nextFavs = toggleFavoriteTrackInList(stateRef.current.favoriteTrackIds, trackId);
      stateRef.current.favoriteTrackIds = nextFavs;
      setFavoriteTrackIds(nextFavs);
      persistCurrentState({ favoriteTrackIds: nextFavs });
    },
    [persistCurrentState],
  );

  const setCrossfadeDuration = useCallback(
    (sec: CrossfadeDurationSec) => {
      const normalized = normalizeCrossfadeDuration(sec);
      stateRef.current.crossfadeDurationSec = normalized;
      setCrossfadeDurationState(normalized);
      persistCurrentState({ crossfadeDurationSec: normalized });
    },
    [persistCurrentState],
  );

  const cycleCrossfadeDuration = useCallback(() => {
    const nextSec = nextCrossfadeDuration(stateRef.current.crossfadeDurationSec);
    setCrossfadeDuration(nextSec);
  }, [setCrossfadeDuration]);

  const enqueueTrack = useCallback(
    (trackId: TrackId) => {
      const nextQueue = enqueueQueueTrack(
        stateRef.current.upNextQueue,
        trackId,
        stateRef.current.allowQueueDuplicates,
      );
      stateRef.current.upNextQueue = nextQueue;
      setUpNextQueueState(nextQueue);
      persistCurrentState({ upNextQueue: nextQueue });
    },
    [persistCurrentState],
  );

  const playNextTrack = useCallback(
    (trackId: TrackId) => {
      const nextQueue = playNextInQueue(
        stateRef.current.upNextQueue,
        trackId,
        stateRef.current.allowQueueDuplicates,
      );
      stateRef.current.upNextQueue = nextQueue;
      setUpNextQueueState(nextQueue);
      persistCurrentState({ upNextQueue: nextQueue });
    },
    [persistCurrentState],
  );

  const removeQueuedTrack = useCallback(
    (index: number) => {
      const nextQueue = removeQueueItem(stateRef.current.upNextQueue, index);
      stateRef.current.upNextQueue = nextQueue;
      setUpNextQueueState(nextQueue);
      persistCurrentState({ upNextQueue: nextQueue });
    },
    [persistCurrentState],
  );

  const reorderQueuedTrack = useCallback(
    (fromIndex: number, toIndex: number) => {
      const nextQueue = reorderQueueItem(stateRef.current.upNextQueue, fromIndex, toIndex);
      stateRef.current.upNextQueue = nextQueue;
      setUpNextQueueState(nextQueue);
      persistCurrentState({ upNextQueue: nextQueue });
    },
    [persistCurrentState],
  );

  const clearQueue = useCallback(() => {
    const cleared = clearUpNextQueue();
    stateRef.current.upNextQueue = cleared;
    setUpNextQueueState(cleared);
    persistCurrentState({ upNextQueue: cleared });
  }, [persistCurrentState]);

  const toggleAllowQueueDuplicates = useCallback(() => {
    const nextVal = !stateRef.current.allowQueueDuplicates;
    stateRef.current.allowQueueDuplicates = nextVal;
    setAllowQueueDuplicates(nextVal);
    persistCurrentState({ allowQueueDuplicates: nextVal });
  }, [persistCurrentState]);

  const setPlaybackRate = useCallback(
    (rate: PlaybackSpeedOption) => {
      const normalized = normalizePlaybackRate(rate);
      stateRef.current.playbackRate = normalized;
      setPlaybackRateState(normalized);
      if (playerRef.current) {
        try {
          playerRef.current.setPlaybackRate(normalized, 'medium');
        } catch {
          // Ignore rate update error
        }
      }
      persistCurrentState({ playbackRate: normalized });
    },
    [persistCurrentState],
  );

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate(nextPlaybackRate(stateRef.current.playbackRate));
  }, [setPlaybackRate]);

  const toggleNormalization = useCallback(() => {
    const nextNorm = !stateRef.current.normalizationEnabled;
    stateRef.current.normalizationEnabled = nextNorm;
    setNormalizationEnabled(nextNorm);
    if (playerRef.current && !crossfadeIntervalRef.current) {
      playerRef.current.volume = getEffectiveTrackVolume(stateRef.current.currentTrackId);
    }
    persistCurrentState({ normalizationEnabled: nextNorm });
  }, [getEffectiveTrackVolume, persistCurrentState]);

  const setSoundProfile = useCallback(
    (profile: SoundProfileId) => {
      stateRef.current.soundProfileId = profile;
      setSoundProfileId(profile);
      if (playerRef.current && !crossfadeIntervalRef.current) {
        playerRef.current.volume = getEffectiveTrackVolume(stateRef.current.currentTrackId);
      }
      persistCurrentState({ soundProfileId: profile });
    },
    [getEffectiveTrackVolume, persistCurrentState],
  );

  const setSongMemory = useCallback(
    (trackId: TrackId, note: string, dedicatedBy?: string) => {
      const trimmed = note.trim().slice(0, 280);
      const nextMemories = { ...stateRef.current.songMemories };
      if (!trimmed) {
        delete nextMemories[trackId];
      } else {
        nextMemories[trackId] = {
          memoryNote: trimmed,
          dedicatedBy: dedicatedBy?.trim() || undefined,
          updatedAt: Date.now(),
        };
      }
      stateRef.current.songMemories = nextMemories;
      setSongMemories(nextMemories);
      persistCurrentState({ songMemories: nextMemories });
    },
    [persistCurrentState],
  );

  const resetListeningStats = useCallback(() => {
    const cleared = { totalListeningSec: 0, playCountsByTrack: {} };
    stateRef.current.listeningStats = cleared;
    setListeningStats(cleared);
    persistCurrentState({ listeningStats: cleared });
  }, [persistCurrentState]);

  const toggleMute = useCallback(() => {
    const nextMuted = !stateRef.current.muted;
    const restoredVol = nextMuted
      ? stateRef.current.volume
      : stateRef.current.volume > 0
        ? stateRef.current.volume
        : 0.7;
    stateRef.current.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted && stateRef.current.volume === 0) {
      stateRef.current.volume = 0.7;
      setVolumeState(0.7);
    }
    if (playerRef.current) {
      playerRef.current.muted = nextMuted;
      if (!crossfadeIntervalRef.current) {
        playerRef.current.volume = nextMuted ? 0 : restoredVol;
      }
    }
    persistCurrentState({ muted: nextMuted, volume: restoredVol });
  }, [persistCurrentState]);

  const cycleRepeatMode = useCallback(() => {
    const nextMode = nextRepeatMode(stateRef.current.repeatMode);
    stateRef.current.repeatMode = nextMode;
    setRepeatMode(nextMode);
    if (playerRef.current) {
      playerRef.current.loop = nextMode === 'one';
    }
    persistCurrentState({ repeatMode: nextMode });
  }, [persistCurrentState]);

  const toggleShuffle = useCallback(() => {
    const nextShuffle = !stateRef.current.shuffle;
    stateRef.current.shuffle = nextShuffle;
    setShuffle(nextShuffle);
    persistCurrentState({ shuffle: nextShuffle });
  }, [persistCurrentState]);

  const setBackgroundPlaybackEnabled = useCallback(
    (enabled: boolean) => {
      stateRef.current.backgroundPlaybackEnabled = enabled;
      setBackgroundPlaybackEnabledState(enabled);
      pausedByBackgroundPolicyRef.current = false;
      if (!enabled) {
        pausedByCallRef.current = false;
      }
      persistCurrentState({ backgroundPlaybackEnabled: enabled });

      if (enabled) {
        setInterruptionNotice(null);
        void ensureAndroidNotificationPermission(true);
      }

      void setAudioModeAsync({
        playsInSilentMode: true,
        shouldPlayInBackground: enabled,
        interruptionMode: 'doNotMix',
      }).catch(() => undefined);

      const player = playerRef.current;
      if (Platform.OS !== 'web' && player) {
        if (!enabled) {
          try {
            player.clearLockScreenControls();
          } catch {
            // Ignore MediaSession cleanup errors
          }
          lockScreenAttachedPlayerRef.current = null;
        } else if (player.isLoaded && AppState.currentState === 'active') {
          void syncLockScreen(player, stateRef.current.currentTrackId);
        }
      }
    },
    [ensureAndroidNotificationPermission, persistCurrentState, syncLockScreen],
  );

  const setActiveSection = useCallback((section: SoundtrackSectionId) => {
    activeSectionRef.current = section;
    const decision = evaluateSectionChange({
      section,
      hasActivePlayback:
        Boolean(playerRef.current?.playing) || stateRef.current.playbackStatus === 'playing',
      userExplicitlySelectedTrack: userExplicitTrackRef.current,
    });
    // Never force playback or interrupt a currently playing song on section changes,
    // and avoid cross-tab re-renders when the selected track does not change.
    if (
      decision.shouldUpdateIdleSelection &&
      loadedTrackIdRef.current === null &&
      decision.recommendedTrackId !== stateRef.current.currentTrackId
    ) {
      commitTrackId(decision.recommendedTrackId);
      const track = getTrackById(decision.recommendedTrackId);
      const src = stateRef.current.trackSources[decision.recommendedTrackId];
      const dur = src?.durationSec ?? track.expectedDurationSec;
      lastPositionRef.current = 0;
      lastDurationRef.current = dur;
      PlaybackProgressStore.update(0, dur, true);
    }
  }, [commitTrackId]);

  const openFullPlayer = useCallback((options?: { showQueue?: boolean }) => {
    setFullPlayerShowQueue(Boolean(options?.showQueue));
    setIsFullPlayerOpen(true);
  }, []);

  const closeFullPlayer = useCallback(() => {
    setIsFullPlayerOpen(false);
    setFullPlayerShowQueue(false);
  }, []);

  const registerListenTogetherToggleHandler = useCallback(
    (handler: (() => Promise<void>) | null) => {
      listenTogetherToggleHandlerRef.current = handler;
    },
    [],
  );

  const toggleListeningTogether = useCallback(async () => {
    if (listenTogetherToggleHandlerRef.current) {
      await listenTogetherToggleHandlerRef.current();
    }
  }, []);

  const currentTrack = useMemo(() => getTrackById(currentTrackId), [currentTrackId]);

  const value = useMemo<MusicPlayerContextValue>(
    () => ({
      tracks: SOUNDTRACK_TRACKS,
      currentTrack,
      currentTrackId,
      playbackStatus,
      isPlaying: playbackStatus === 'playing',
      isLoading: playbackStatus === 'loading',
      volume,
      muted,
      repeatMode,
      shuffle,
      backgroundPlaybackEnabled,
      errorMessage,
      interruptionNotice,
      sandboxProtected,
      trackSources,
      importedTracks,
      favoriteTrackIds,
      recentlyPlayed,
      crossfadeDurationSec,
      upNextQueue,
      allowQueueDuplicates,
      playbackRate,
      normalizationEnabled,
      soundProfileId,
      listeningStats,
      songMemories,
      liveSpectrumLevels,
      equalizerCapabilities,
      currentTrackWaveform,
      waveformLoading,
      isFavoriteTrack,
      toggleFavoriteTrack,
      setCrossfadeDuration,
      cycleCrossfadeDuration,
      enqueueTrack,
      playNextTrack,
      removeQueuedTrack,
      reorderQueuedTrack,
      clearQueue,
      toggleAllowQueueDuplicates,
      setPlaybackRate,
      cyclePlaybackRate,
      toggleNormalization,
      setSoundProfile,
      setSongMemory,
      resetListeningStats,
      selectTrack,
      playTrack,
      togglePlayPause,
      pause,
      resume,
      next,
      previous,
      seekTo,
      stop,
      stopRevision,
      getLivePositionSec,
      setVolume,
      toggleMute,
      cycleRepeatMode,
      toggleShuffle,
      setBackgroundPlaybackEnabled,
      setActiveSection,
      isFullPlayerOpen,
      fullPlayerShowQueue,
      openFullPlayer,
      closeFullPlayer,
      seekRevision,
      listeningTogetherOn,
      setListeningTogetherOn,
      syncingTogether,
      setSyncingTogether,
      listenTogetherPartner,
      setListenTogetherPartner,
      registerListenTogetherToggleHandler,
      toggleListeningTogether,
    }),
    [
      currentTrack,
      currentTrackId,
      playbackStatus,
      volume,
      muted,
      repeatMode,
      shuffle,
      backgroundPlaybackEnabled,
      errorMessage,
      interruptionNotice,
      sandboxProtected,
      trackSources,
      importedTracks,
      favoriteTrackIds,
      recentlyPlayed,
      crossfadeDurationSec,
      upNextQueue,
      allowQueueDuplicates,
      playbackRate,
      normalizationEnabled,
      soundProfileId,
      listeningStats,
      songMemories,
      liveSpectrumLevels,
      equalizerCapabilities,
      currentTrackWaveform,
      waveformLoading,
      isFavoriteTrack,
      toggleFavoriteTrack,
      setCrossfadeDuration,
      cycleCrossfadeDuration,
      enqueueTrack,
      playNextTrack,
      removeQueuedTrack,
      reorderQueuedTrack,
      clearQueue,
      toggleAllowQueueDuplicates,
      setPlaybackRate,
      cyclePlaybackRate,
      toggleNormalization,
      setSoundProfile,
      setSongMemory,
      resetListeningStats,
      selectTrack,
      playTrack,
      togglePlayPause,
      pause,
      resume,
      next,
      previous,
      seekTo,
      stop,
      stopRevision,
      getLivePositionSec,
      setVolume,
      toggleMute,
      cycleRepeatMode,
      toggleShuffle,
      setBackgroundPlaybackEnabled,
      setActiveSection,
      isFullPlayerOpen,
      fullPlayerShowQueue,
      openFullPlayer,
      closeFullPlayer,
      seekRevision,
      listeningTogetherOn,
      syncingTogether,
      listenTogetherPartner,
      registerListenTogetherToggleHandler,
      toggleListeningTogether,
    ],
  );

  return <MusicPlayerContext.Provider value={value}>{children}</MusicPlayerContext.Provider>;
}

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) {
    throw new Error('useMusicPlayer must be used within MusicPlayerProvider');
  }
  return ctx;
}
