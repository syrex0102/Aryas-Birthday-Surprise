import { useSyncExternalStore } from 'react';

export interface PlaybackProgressSnapshot {
  currentTime: number;
  duration: number;
  revision: number;
}

const INITIAL_PROGRESS: PlaybackProgressSnapshot = {
  currentTime: 0,
  duration: 0,
  revision: 0,
};

let snapshot: PlaybackProgressSnapshot = INITIAL_PROGRESS;
const listeners = new Set<() => void>();

export const PlaybackProgressStore = {
  getSnapshot(): PlaybackProgressSnapshot {
    return snapshot;
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  update(currentTime: number, duration: number, force = false): void {
    const safeCurrent = Number.isFinite(currentTime) && currentTime >= 0 ? currentTime : 0;
    const safeDuration = Number.isFinite(duration) && duration >= 0 ? duration : 0;

    if (
      !force &&
      Math.abs(safeCurrent - snapshot.currentTime) < 0.25 &&
      Math.abs(safeDuration - snapshot.duration) < 0.25
    ) {
      return;
    }

    snapshot = {
      currentTime: safeCurrent,
      duration: safeDuration,
      revision: snapshot.revision + 1,
    };
    listeners.forEach((listener) => listener());
  },

  reset(): void {
    if (snapshot.currentTime === 0 && snapshot.duration === 0) return;
    snapshot = { currentTime: 0, duration: 0, revision: snapshot.revision + 1 };
    listeners.forEach((listener) => listener());
  },
};

export function usePlaybackProgress(): PlaybackProgressSnapshot {
  return useSyncExternalStore(
    PlaybackProgressStore.subscribe,
    PlaybackProgressStore.getSnapshot,
    PlaybackProgressStore.getSnapshot,
  );
}
