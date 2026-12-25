/**
 * Optional manual metadata overrides for Melody tracks (Title, Artist, Album, Note).
 * Used only when the user edits or fills in missing metadata — never invents values.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import type { SoundtrackTrackMetadata, TrackId } from './soundtrackCatalog';

export interface TrackMetadataOverride {
  title?: string;
  artist?: string;
  album?: string;
  dedicatedNote?: string;
  updatedAt: number;
}

export type TrackMetadataOverrideMap = Partial<Record<TrackId, TrackMetadataOverride>>;

const STORAGE_KEY = 'arya_track_metadata_overrides_v1';
const listeners = new Set<(map: TrackMetadataOverrideMap) => void>();
let cachedMap: TrackMetadataOverrideMap | null = null;

function sanitizeMap(raw: unknown): TrackMetadataOverrideMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: TrackMetadataOverrideMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const item = v as Record<string, unknown>;
    const clean: TrackMetadataOverride = {
      updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : Date.now(),
    };
    if (typeof item.title === 'string' && item.title.trim()) clean.title = item.title.trim().slice(0, 100);
    if (typeof item.artist === 'string' && item.artist.trim()) clean.artist = item.artist.trim().slice(0, 100);
    if (typeof item.album === 'string' && item.album.trim()) clean.album = item.album.trim().slice(0, 100);
    if (typeof item.dedicatedNote === 'string' && item.dedicatedNote.trim()) {
      clean.dedicatedNote = item.dedicatedNote.trim().slice(0, 160);
    }
    if (clean.title || clean.artist || clean.album || clean.dedicatedNote) {
      out[k as TrackId] = clean;
    }
  }
  return out;
}

export async function loadTrackMetadataOverrides(): Promise<TrackMetadataOverrideMap> {
  if (cachedMap) return cachedMap;
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    cachedMap = raw ? sanitizeMap(JSON.parse(raw)) : {};
  } catch {
    cachedMap = {};
  }
  return cachedMap;
}

export async function saveTrackMetadataOverride(
  trackId: TrackId,
  patch: Omit<TrackMetadataOverride, 'updatedAt'> | null,
): Promise<TrackMetadataOverrideMap> {
  const cur = await loadTrackMetadataOverrides();
  const next = { ...cur };
  if (!patch) {
    delete next[trackId];
  } else {
    const cleaned = sanitizeMap({ [trackId]: { ...patch, updatedAt: Date.now() } })[trackId];
    if (cleaned) next[trackId] = cleaned;
    else delete next[trackId];
  }
  cachedMap = next;
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  for (const l of listeners) l(next);
  return next;
}

export function resolveTrackWithOverrides(
  track: SoundtrackTrackMetadata,
  overrides: TrackMetadataOverrideMap,
): SoundtrackTrackMetadata {
  const ov = overrides[track.id];
  if (!ov) return track;
  return {
    ...track,
    title: ov.title ?? track.title,
    artist: ov.artist ?? track.artist,
    album: ov.album ?? track.album,
    dedicatedNote: ov.dedicatedNote ?? track.dedicatedNote,
  };
}

export function useTrackMetadataOverrides(): TrackMetadataOverrideMap {
  const [map, setMap] = useState<TrackMetadataOverrideMap>(() => cachedMap ?? {});
  useEffect(() => {
    let active = true;
    listeners.add(setMap);
    void loadTrackMetadataOverrides().then((loaded) => {
      if (active) setMap(loaded);
    });
    return () => {
      active = false;
      listeners.delete(setMap);
    };
  }, []);
  return map;
}
