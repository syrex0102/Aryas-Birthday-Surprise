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
let cachedByGame: Record<string, StoredMatchPalettePrefs> = {};
let loaded = false;
const listeners = new Set<(prefs: StoredMatchPalettePrefs) => void>();

interface PersistedPaletteEnvelope {
  paletteId?: unknown;
  swapped?: unknown;
  rev?: unknown;
  byGame?: Record<string, Partial<StoredMatchPalettePrefs>>;
}

function normalizeSinglePref(raw: Partial<StoredMatchPalettePrefs> | null | undefined): StoredMatchPalettePrefs {
  return {
    paletteId: normalizePuckPaletteId(raw?.paletteId),
    swapped: raw?.swapped === true,
    rev: typeof raw?.rev === 'number' && Number.isFinite(raw.rev) ? raw.rev : 0,
  };
}

function readWebLocalStorage(): { root: StoredMatchPalettePrefs; byGame: Record<string, StoredMatchPalettePrefs> } | null {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    if (!ls) return null;
    const raw = ls.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedPaletteEnvelope;
    const byGame: Record<string, StoredMatchPalettePrefs> = {};
    if (parsed.byGame && typeof parsed.byGame === 'object') {
      for (const [k, v] of Object.entries(parsed.byGame)) {
        if (v && typeof v === 'object') byGame[k] = normalizeSinglePref(v);
      }
    }
    return {
      root: normalizeSinglePref(parsed as Partial<StoredMatchPalettePrefs>),
      byGame,
    };
  } catch {
    return null;
  }
}

function writeWebLocalStorage(root: StoredMatchPalettePrefs, byGame: Record<string, StoredMatchPalettePrefs>): void {
  try {
    const ls = (globalThis as { localStorage?: Storage }).localStorage;
    ls?.setItem(STORAGE_KEY, JSON.stringify({ ...root, byGame }));
  } catch {
    // Ignore storage quota or SSR absence
  }
}

const initialWeb = readWebLocalStorage();
if (initialWeb) {
  cachedPrefs = initialWeb.root;
  cachedByGame = initialWeb.byGame;
}

export function getMatchPalettePrefsSync(gameType?: string): StoredMatchPalettePrefs {
  if (gameType && cachedByGame[gameType]) {
    return cachedByGame[gameType];
  }
  return cachedPrefs;
}

export async function loadMatchPalettePrefs(gameType?: string): Promise<StoredMatchPalettePrefs> {
  if (loaded) return getMatchPalettePrefsSync(gameType);
  loaded = true;
  const webFirst = readWebLocalStorage();
  if (webFirst) {
    cachedPrefs = webFirst.root;
    cachedByGame = webFirst.byGame;
    return getMatchPalettePrefsSync(gameType);
  }
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PersistedPaletteEnvelope;
      cachedPrefs = normalizeSinglePref(parsed as Partial<StoredMatchPalettePrefs>);
      if (parsed.byGame && typeof parsed.byGame === 'object') {
        const nextMap: Record<string, StoredMatchPalettePrefs> = {};
        for (const [k, v] of Object.entries(parsed.byGame)) {
          if (v && typeof v === 'object') nextMap[k] = normalizeSinglePref(v);
        }
        cachedByGame = nextMap;
      }
      listeners.forEach((fn) => fn(getMatchPalettePrefsSync(gameType)));
    }
  } catch {
    // Ignore corrupt local preferences
  }
  return getMatchPalettePrefsSync(gameType);
}

export async function saveMatchPalettePrefs(
  next: Partial<StoredMatchPalettePrefs>,
  gameType?: string,
): Promise<StoredMatchPalettePrefs> {
  loaded = true;
  const current = getMatchPalettePrefsSync(gameType);
  const incomingRev =
    typeof next.rev === 'number' && Number.isFinite(next.rev) ? next.rev : Date.now();
  const merged: StoredMatchPalettePrefs = {
    paletteId:
      next.paletteId !== undefined
        ? normalizePuckPaletteId(next.paletteId)
        : current.paletteId,
    swapped: next.swapped !== undefined ? Boolean(next.swapped) : current.swapped,
    rev: Math.max(incomingRev, current.rev ?? 0),
  };
  if (gameType) {
    cachedByGame = { ...cachedByGame, [gameType]: merged };
  } else {
    cachedPrefs = merged;
  }
  writeWebLocalStorage(cachedPrefs, cachedByGame);
  listeners.forEach((fn) => fn(merged));
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...cachedPrefs, byGame: cachedByGame }));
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
  options?: { roomId?: string; gameType?: string },
): void {
  if (!incoming) return;
  const targetGame = options?.gameType;
  const cur = getMatchPalettePrefsSync(targetGame);
  const incomingRev =
    typeof incoming.rev === 'number' && Number.isFinite(incoming.rev) ? incoming.rev : 0;
  if (options?.roomId) {
    const roomLastRev = roomPaletteRevByRoom.get(options.roomId) ?? -1;
    if (roomLastRev >= 0 && incomingRev < roomLastRev) return;
    roomPaletteRevByRoom.set(options.roomId, Math.max(0, incomingRev));
    if (
      cur.paletteId === incoming.paletteId &&
      cur.swapped === incoming.swapped &&
      incomingRev <= roomLastRev
    ) {
      return;
    }
    void saveMatchPalettePrefs(
      {
        paletteId: incoming.paletteId,
        swapped: incoming.swapped,
        rev: incomingRev > 0 ? incomingRev : Date.now(),
      },
      targetGame,
    );
    return;
  }
  const localRev = cur.rev ?? 0;
  if (incomingRev > 0 && localRev > 0 && incomingRev < localRev) return;
  if (
    cur.paletteId === incoming.paletteId &&
    cur.swapped === incoming.swapped &&
    incomingRev <= localRev
  ) {
    return;
  }
  void saveMatchPalettePrefs(
    {
      paletteId: incoming.paletteId,
      swapped: incoming.swapped,
      rev: incomingRev > 0 ? incomingRev : localRev,
    },
    targetGame,
  );
}

export function subscribeMatchPalettePrefs(
  listener: (prefs: StoredMatchPalettePrefs) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** React hook keeping a game's board & HUD synchronized to that game's own Style selection. */
export function useMatchPalette(gameType?: string): {
  palette: ResolvedMatchPalette;
  paletteId: TunedPuckPaletteId;
  swapped: boolean;
  setPalette: (paletteId: TunedPuckPaletteId, swapped?: boolean) => void;
  toggleSwapColors: () => void;
} {
  const [prefs, setPrefs] = useState<StoredMatchPalettePrefs>(() => getMatchPalettePrefsSync(gameType));

  useEffect(() => {
    let alive = true;
    setPrefs(getMatchPalettePrefsSync(gameType));
    void loadMatchPalettePrefs(gameType).then((loadedPrefs) => {
      if (alive) setPrefs(loadedPrefs);
    });
    const unsub = subscribeMatchPalettePrefs(() => {
      if (alive) setPrefs(getMatchPalettePrefsSync(gameType));
    });
    return () => {
      alive = false;
      unsub();
    };
  }, [gameType]);

  const palette = resolveMatchPaletteState(prefs.paletteId, prefs.swapped);

  const setPalette = (paletteId: TunedPuckPaletteId, swapped?: boolean) => {
    void saveMatchPalettePrefs(
      {
        paletteId,
        swapped: swapped !== undefined ? swapped : prefs.swapped,
      },
      gameType,
    );
  };

  const toggleSwapColors = () => {
    void saveMatchPalettePrefs({ swapped: !prefs.swapped }, gameType);
  };

  return {
    palette,
    paletteId: palette.paletteId,
    swapped: palette.swapped,
    setPalette,
    toggleSwapColors,
  };
}
