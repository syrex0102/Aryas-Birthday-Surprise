import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_MATCH_PALETTE_ID,
  normalizePuckPaletteId,
  resolveMatchPaletteState,
  type ResolvedMatchPalette,
  type TunedPuckPaletteId,
} from './gamePuckPalettes';

const STORAGE_KEY = '@arya_match_palette_v1';

export interface StoredMatchPalettePrefs {
  paletteId: TunedPuckPaletteId;
  swapped: boolean;
}

let cachedPrefs: StoredMatchPalettePrefs = {
  paletteId: DEFAULT_MATCH_PALETTE_ID,
  swapped: false,
};
let loaded = false;
const listeners = new Set<(prefs: StoredMatchPalettePrefs) => void>();

function readWebLocalStorage(): StoredMatchPalettePrefs | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (!ls) return null;
    const raw = ls.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredMatchPalettePrefs>;
    return {
      paletteId: normalizePuckPaletteId(parsed.paletteId),
      swapped: parsed.swapped === true,
    };
  } catch {
    return null;
  }
}

function writeWebLocalStorage(next: StoredMatchPalettePrefs): void {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    ls?.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or SSR absence
  }
}

const initialWeb = readWebLocalStorage();
if (initialWeb) {
  cachedPrefs = initialWeb;
}

export function getMatchPalettePrefsSync(): StoredMatchPalettePrefs {
  return cachedPrefs;
}

export async function loadMatchPalettePrefs(): Promise<StoredMatchPalettePrefs> {
  if (loaded) return cachedPrefs;
  loaded = true;
  const webFirst = readWebLocalStorage();
  if (webFirst) {
    cachedPrefs = webFirst;
    return cachedPrefs;
  }
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredMatchPalettePrefs>;
      cachedPrefs = {
        paletteId: normalizePuckPaletteId(parsed.paletteId),
        swapped: parsed.swapped === true,
      };
      listeners.forEach((fn) => fn(cachedPrefs));
    }
  } catch {
    // Ignore corrupt local preferences
  }
  return cachedPrefs;
}

export async function saveMatchPalettePrefs(
  next: Partial<StoredMatchPalettePrefs>,
): Promise<StoredMatchPalettePrefs> {
  loaded = true;
  const merged: StoredMatchPalettePrefs = {
    paletteId:
      next.paletteId !== undefined
        ? normalizePuckPaletteId(next.paletteId)
        : cachedPrefs.paletteId,
    swapped: next.swapped !== undefined ? Boolean(next.swapped) : cachedPrefs.swapped,
  };
  cachedPrefs = merged;
  writeWebLocalStorage(merged);
  listeners.forEach((fn) => fn(merged));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore non-critical storage write failure
  }
  return merged;
}

export function subscribeMatchPalettePrefs(
  listener: (prefs: StoredMatchPalettePrefs) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook keeping any game's board & HUD synchronized to the shared Puck/Piece Style. */
export function useMatchPalette(): {
  palette: ResolvedMatchPalette;
  paletteId: TunedPuckPaletteId;
  swapped: boolean;
  setPalette: (paletteId: TunedPuckPaletteId, swapped?: boolean) => void;
  toggleSwapColors: () => void;
} {
  const [prefs, setPrefs] = useState<StoredMatchPalettePrefs>(() => getMatchPalettePrefsSync());

  useEffect(() => {
    let alive = true;
    void loadMatchPalettePrefs().then((loadedPrefs) => {
      if (alive) setPrefs(loadedPrefs);
    });
    const unsub = subscribeMatchPalettePrefs((nextPrefs) => {
      if (alive) setPrefs(nextPrefs);
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const palette = resolveMatchPaletteState(prefs.paletteId, prefs.swapped);

  const setPalette = (paletteId: TunedPuckPaletteId, swapped?: boolean) => {
    void saveMatchPalettePrefs({
      paletteId,
      swapped: swapped !== undefined ? swapped : prefs.swapped,
    });
  };

  const toggleSwapColors = () => {
    void saveMatchPalettePrefs({ swapped: !prefs.swapped });
  };

  return {
    palette,
    paletteId: palette.paletteId,
    swapped: palette.swapped,
    setPalette,
    toggleSwapColors,
  };
}
