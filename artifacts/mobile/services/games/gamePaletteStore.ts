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
  rev?: number;
}

let cachedPrefs: StoredMatchPalettePrefs = {
  paletteId: DEFAULT_MATCH_PALETTE_ID,
  swapped: false,
  rev: 0,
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
      rev: typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) ? parsed.rev : 0,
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
        rev: typeof parsed.rev === 'number' && Number.isFinite(parsed.rev) ? parsed.rev : 0,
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
  const incomingRev =
    typeof next.rev === 'number' && Number.isFinite(next.rev) ? next.rev : Date.now();
  const merged: StoredMatchPalettePrefs = {
    paletteId:
      next.paletteId !== undefined
        ? normalizePuckPaletteId(next.paletteId)
        : cachedPrefs.paletteId,
    swapped: next.swapped !== undefined ? Boolean(next.swapped) : cachedPrefs.swapped,
    rev: Math.max(incomingRev, cachedPrefs.rev ?? 0),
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

/**
 * Applies a room-synced palette ONLY if it is newer (or has a different value
 * when no revision is attached yet), preventing stale heartbeats from reverting
 * a player's freshly selected palette.
 */
const roomPaletteRevByRoom = new Map<string, number>();

/**
 * Applies an incoming room/match palette if its revision is >= the last committed
 * revision for that room (or unconditionally when joining a room before any local
 * in-room revision has been sent, preventing stale standalone prefs from overriding
 * an active match's palette).
 */
export function applyRoomPaletteIfNewer(
  incoming: {
    paletteId: TunedPuckPaletteId;
    swapped: boolean;
    rev?: number;
  } | null | undefined,
  options?: { roomId?: string },
): void {
  if (!incoming) return;
  const incomingRev =
    typeof incoming.rev === 'number' && Number.isFinite(incoming.rev) ? incoming.rev : 0;
  if (options?.roomId) {
    const roomLastRev = roomPaletteRevByRoom.get(options.roomId) ?? -1;
    if (roomLastRev >= 0 && incomingRev < roomLastRev) return;
    roomPaletteRevByRoom.set(options.roomId, Math.max(0, incomingRev));
    if (
      cachedPrefs.paletteId === incoming.paletteId &&
      cachedPrefs.swapped === incoming.swapped &&
      incomingRev <= roomLastRev
    ) {
      return;
    }
    void saveMatchPalettePrefs({
      paletteId: incoming.paletteId,
      swapped: incoming.swapped,
      rev: incomingRev > 0 ? incomingRev : Date.now(),
    });
    return;
  }
  const localRev = cachedPrefs.rev ?? 0;
  if (incomingRev > 0 && localRev > 0 && incomingRev < localRev) return;
  if (
    cachedPrefs.paletteId === incoming.paletteId &&
    cachedPrefs.swapped === incoming.swapped &&
    incomingRev <= localRev
  ) {
    return;
  }
  void saveMatchPalettePrefs({
    paletteId: incoming.paletteId,
    swapped: incoming.swapped,
    rev: incomingRev > 0 ? incomingRev : localRev,
  });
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
