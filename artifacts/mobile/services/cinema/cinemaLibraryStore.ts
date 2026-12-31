import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import {
  createMediaAssetRecord,
  relinkDeviceMediaUri,
  upsertMediaAsset,
} from '@/services/media/sharedMediaManager';
import { inspectAndHashLocalMedia } from '@/services/transfer/aryaMediaBridge';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';

export interface CinemaLibraryItem {
  id: string;
  assetId: string;
  title: string;
  localUri: string;
  subtitleUri: string | null;
  subtitleFileName: string | null;
  mimeType: string;
  byteSize: number;
  sha256Hex: string;
  durationSec: number;
  width: number;
  height: number;
  resumePositionSec: number;
  accessible: boolean;
  addedAt: string;
  updatedAt: string;
}

const CINEMA_LIBRARY_KEY = 'arya_private_cinema_library_v1';

export async function loadCinemaLibrary(): Promise<CinemaLibraryItem[]> {
  try {
    const raw = await AsyncStorage.getItem(CINEMA_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CinemaLibraryItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCinemaLibrary(items: CinemaLibraryItem[]): Promise<void> {
  await AsyncStorage.setItem(CINEMA_LIBRARY_KEY, JSON.stringify(items)).catch(() => undefined);
}

export async function addLocalVideoToCinemaLibrary(params: {
  uri: string;
  fileName: string;
  mimeType?: string;
  deviceId: string;
  ownerRole: 'primary' | 'paired';
}): Promise<CinemaLibraryItem> {
  await AaruAudioSystem.takePersistableMediaPermission(params.uri, false);
  const inspected = await inspectAndHashLocalMedia(params.uri);
  if (!inspected || !inspected.accessible) {
    throw new Error('Could not access the selected video file in phone storage.');
  }

  const assetId = Crypto.randomUUID();
  const asset = createMediaAssetRecord({
    assetId,
    ownerRole: params.ownerRole,
    deviceId: params.deviceId,
    localUri: params.uri,
    fileName: params.fileName || inspected.displayName,
    mimeType: params.mimeType || inspected.mimeType || 'video/mp4',
    detectedMimeType: inspected.mimeType,
    byteSize: inspected.byteSize,
    sha256Hex: inspected.sha256Hex,
    durationMs: inspected.durationMs,
    dimensions:
      inspected.width > 0 && inspected.height > 0
        ? { width: inspected.width, height: inspected.height }
        : null,
    storageDescriptor: params.uri.startsWith('content://') ? 'external_saf' : 'app_sandbox',
    feature: 'cinema',
  });
  await upsertMediaAsset(asset);

  const cleanTitle = (params.fileName || inspected.displayName)
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .trim();

  const nowIso = new Date().toISOString();
  const item: CinemaLibraryItem = {
    id: Crypto.randomUUID(),
    assetId,
    title: cleanTitle || 'Private Video',
    localUri: params.uri,
    subtitleUri: null,
    subtitleFileName: null,
    mimeType: params.mimeType || inspected.mimeType || 'video/mp4',
    byteSize: inspected.byteSize,
    sha256Hex: inspected.sha256Hex,
    durationSec: Math.round(inspected.durationMs / 1000),
    width: inspected.width,
    height: inspected.height,
    resumePositionSec: 0,
    accessible: true,
    addedAt: nowIso,
    updatedAt: nowIso,
  };

  const list = await loadCinemaLibrary();
  const next = [item, ...list.filter((x) => x.sha256Hex !== item.sha256Hex)];
  await saveCinemaLibrary(next);
  return item;
}

export async function verifyAndRelinkCinemaLibrary(
  deviceId: string,
): Promise<CinemaLibraryItem[]> {
  const list = await loadCinemaLibrary();
  const next = await Promise.all(
    list.map(async (item) => {
      const nativeProbe = await AaruAudioSystem.inspectMediaUri(item.localUri);
      const exists = nativeProbe
        ? nativeProbe.accessible
        : await FileSystem.getInfoAsync(item.localUri).then((r) => r.exists).catch(() => false);
      return {
        ...item,
        accessible: Boolean(exists),
      };
    }),
  );
  await saveCinemaLibrary(next);
  void deviceId;
  return next;
}

export async function relinkCinemaLibraryItem(
  itemId: string,
  newUri: string,
  deviceId: string,
  fileName?: string,
): Promise<CinemaLibraryItem[]> {
  await AaruAudioSystem.takePersistableMediaPermission(newUri, false);
  const inspected = await inspectAndHashLocalMedia(newUri);
  if (!inspected || !inspected.accessible) {
    throw new Error('Selected replacement file is not readable.');
  }
  const list = await loadCinemaLibrary();
  const nowIso = new Date().toISOString();
  const next = list.map((item) => {
    if (item.id !== itemId) return item;
    const updated: CinemaLibraryItem = {
      ...item,
      localUri: newUri,
      sha256Hex: inspected.sha256Hex,
      byteSize: inspected.byteSize,
      durationSec: inspected.durationMs > 0 ? Math.round(inspected.durationMs / 1000) : item.durationSec,
      accessible: true,
      updatedAt: nowIso,
      title: fileName ? fileName.replace(/\.[a-z0-9]{2,5}$/i, '') : item.title,
    };
    void relinkDeviceMediaUri(
      {
        assetId: item.assetId,
        schemaVersion: 1,
        ownerRole: 'primary',
        kind: 'video',
        declaredMimeType: item.mimeType,
        detectedMimeType: inspected.mimeType,
        privateFilename: fileName || item.title,
        byteSize: item.byteSize,
        sha256Hex: item.sha256Hex,
        durationMs: item.durationSec * 1000,
        dimensions: null,
        localUriByDevice: {},
        storageDescriptor: 'external_saf',
        availabilityByDevice: {},
        sharingState: 'local_only',
        transferState: 'none',
        sourceFeatures: ['cinema'],
        thumbnailUri: null,
        missingRelinkNeeded: false,
        createdAt: item.addedAt,
        updatedAt: nowIso,
      },
      deviceId,
      newUri,
      inspected.byteSize,
    );
    return updated;
  });
  await saveCinemaLibrary(next);
  return next;
}
