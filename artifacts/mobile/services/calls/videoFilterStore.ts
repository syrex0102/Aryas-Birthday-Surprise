import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_VIDEO_FILTER_PREFS,
  clamp01,
  normalizeVideoFilterPrefs,
  type VideoFilterPrefs,
} from './videoFilterModel';

const VIDEO_FILTER_PREFS_KEY = 'arya-video-beauty-prefs-v3';
const listeners = new Set<(prefs: VideoFilterPrefs) => void>();

export {
  DEFAULT_VIDEO_FILTER_PREFS,
  VIDEO_FILTERS,
  applyBeautyPreset,
  computeBeautyOverlay,
  computePreviewLayers,
  describeFilterIntensity,
  getVideoFilter,
  isLowPowerDevice,
  type BeautyOverlayPlan,
  type BeautyPresetId,
  type BeautyShaderParams,
  type PreviewLayer,
  type VideoFilterPrefs,
} from './videoFilterModel';

export async function loadVideoFilterPrefs(): Promise<VideoFilterPrefs> {
  try {
    const raw = await AsyncStorage.getItem(VIDEO_FILTER_PREFS_KEY);
    if (!raw) return DEFAULT_VIDEO_FILTER_PREFS;
    return normalizeVideoFilterPrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_VIDEO_FILTER_PREFS;
  }
}

export async function saveVideoFilterPrefs(prefs: VideoFilterPrefs): Promise<VideoFilterPrefs> {
  const next = normalizeVideoFilterPrefs(prefs);
  await AsyncStorage.setItem(VIDEO_FILTER_PREFS_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener(next));
  return next;
}

export function useVideoFilterPrefs(): {
  prefs: VideoFilterPrefs;
  updatePrefs: (patch: Partial<VideoFilterPrefs>) => void;
  resetPrefs: () => void;
} {
  const [prefs, setPrefs] = useState<VideoFilterPrefs>(DEFAULT_VIDEO_FILTER_PREFS);
  const prefsRef = useRef<VideoFilterPrefs>(DEFAULT_VIDEO_FILTER_PREFS);

  useEffect(() => {
    let active = true;
    void loadVideoFilterPrefs().then((loaded) => {
      if (!active) return;
      prefsRef.current = loaded;
      setPrefs(loaded);
    });
    const syncListener = (next: VideoFilterPrefs) => {
      prefsRef.current = next;
      setPrefs(next);
    };
    listeners.add(syncListener);
    return () => {
      active = false;
      listeners.delete(syncListener);
    };
  }, []);

  const updatePrefs = useCallback((patch: Partial<VideoFilterPrefs>) => {
    const next = normalizeVideoFilterPrefs({ ...prefsRef.current, ...patch });
    prefsRef.current = next;
    setPrefs(next);
    void AsyncStorage.setItem(VIDEO_FILTER_PREFS_KEY, JSON.stringify(next)).catch(() => undefined);
    listeners.forEach((listener) => listener(next));
  }, []);

  const resetPrefs = useCallback(() => {
    prefsRef.current = DEFAULT_VIDEO_FILTER_PREFS;
    setPrefs(DEFAULT_VIDEO_FILTER_PREFS);
    void AsyncStorage.setItem(VIDEO_FILTER_PREFS_KEY, JSON.stringify(DEFAULT_VIDEO_FILTER_PREFS)).catch(
      () => undefined,
    );
    listeners.forEach((listener) => listener(DEFAULT_VIDEO_FILTER_PREFS));
  }, []);

  return { prefs, updatePrefs, resetPrefs };
}

export function stepIntensity(current: number, delta: number): number {
  return clamp01(Math.round((clamp01(current) + delta) * 10) / 10);
}
