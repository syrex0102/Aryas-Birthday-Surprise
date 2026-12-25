import type { TrackId } from './soundtrackCatalog';

/**
 * Strict single-source playback lifecycle coordinator.
 * Enforces the invariant that at most ONE active audio source/generation exists
 * in the MusicPlayer session at any point in time, eliminating simultaneous
 * two-song playback, crossfade overlap, and async load race conditions.
 */

export interface PlaybackGenerationGuard {
  latestGeneration: number;
  unlocked: boolean;
}

export interface TrackLoadDecisionParams {
  loadedTrackId: TrackId | null;
  loadedSourceUri: string | null;
  targetTrackId: TrackId;
  targetSourceUri: string;
  isPlayerLoaded: boolean;
  forceReload?: boolean;
}

export type TrackLoadDecision = 'reuse-loaded' | 'teardown-then-load';

export interface ActivePlayerHandle {
  pause?: () => void;
  clearLockScreenControls?: () => void;
  setAudioSamplingEnabled?: (enabled: boolean) => void;
  remove?: () => void;
}

export interface ActiveSubscriptionHandle {
  remove?: () => void;
}

export function beginNextPlaybackGeneration(currentGeneration: number): number {
  if (!Number.isFinite(currentGeneration) || currentGeneration < 0) return 1;
  return Math.floor(currentGeneration) + 1;
}

export function isPlaybackGenerationCurrent(
  requestGeneration: number,
  state: PlaybackGenerationGuard,
): boolean {
  return state.unlocked && requestGeneration > 0 && requestGeneration === state.latestGeneration;
}

export function decideTrackLoadAction(params: TrackLoadDecisionParams): TrackLoadDecision {
  if (params.forceReload) return 'teardown-then-load';
  if (
    params.loadedTrackId === params.targetTrackId &&
    params.loadedSourceUri === params.targetSourceUri &&
    params.isPlayerLoaded
  ) {
    return 'reuse-loaded';
  }
  return 'teardown-then-load';
}

export function requiresPriorSourceTeardown(
  loadedTrackId: TrackId | null,
  loadedSourceUri: string | null,
  targetTrackId: TrackId,
): boolean {
  if (loadedTrackId === null && loadedSourceUri === null) return false;
  return loadedTrackId !== targetTrackId || loadedSourceUri === null;
}

/**
 * Synchronously detaches event listeners, pauses, clears Android MediaSession controls,
 * and releases the underlying native player resource BEFORE any new track loads or starts.
 */
export function releaseAudioPlayerSynchronously(params: {
  player: ActivePlayerHandle | null | undefined;
  subscriptions?: ReadonlyArray<ActiveSubscriptionHandle | null | undefined>;
  clearLockScreen?: boolean;
}): null {
  for (const sub of params.subscriptions ?? []) {
    try {
      sub?.remove?.();
    } catch {
      // Ignore listener removal errors during teardown
    }
  }
  const player = params.player;
  if (!player) return null;
  try {
    player.setAudioSamplingEnabled?.(false);
  } catch {
    // Ignore visualizer disable errors
  }
  try {
    player.pause?.();
  } catch {
    // Ignore native pause errors during teardown
  }
  if (params.clearLockScreen) {
    try {
      player.clearLockScreenControls?.();
    } catch {
      // Ignore MediaSession cleanup errors
    }
  }
  try {
    player.remove?.();
  } catch {
    // Ignore native resource release errors
  }
  return null;
}

/**
 * Determines whether a local MusicPlayer state change is merely a delayed settle/buffering
 * echo of a recently applied remote sync command and therefore must NOT be rebroadcast.
 */
export function shouldSuppressRemoteEcho(params: {
  pendingRemote: {
    trackId: string;
    isPlaying: boolean;
    expiresAtMs: number;
  } | null;
  currentTrackId: string;
  currentIsPlaying: boolean;
  nowMs: number;
}): boolean {
  const { pendingRemote, currentTrackId, currentIsPlaying, nowMs } = params;
  if (!pendingRemote) return false;
  if (nowMs > pendingRemote.expiresAtMs) return false;
  return (
    pendingRemote.trackId === currentTrackId ||
    pendingRemote.isPlaying === currentIsPlaying
  );
}
