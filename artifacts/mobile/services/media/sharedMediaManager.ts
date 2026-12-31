/**
 * Central Shared Media Manager (Section 3A / 15A).
 *
 * Tracks media metadata separately from actual bytes on phone storage:
 * - Never stores device-local `file://` or `content://` URIs as shared partner URIs.
 * - Keeps thumbnail/cache paths completely separate from original user media.
 * - Supports safe file relinking, duplicate detection by SHA-256 + byteSize,
 *   and cross-feature references (Cinema, Voice Memories, Photo Studio, Gifts, Constellation, Museum).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PairRole } from '../sync/privateSpaceModel.ts';

export type MediaAssetKind = 'photo' | 'video' | 'audio' | 'artwork' | 'attachment';
export type MediaAvailability = 'ready' | 'missing' | 'transferring' | 'unavailable';
export type MediaSharingScope = 'local_only' | 'shared' | 'received';
export type MediaFeatureTag =
  | 'cinema'
  | 'voice_memories'
  | 'photo_studio'
  | 'constellation'
  | 'surprise_gift'
  | 'time_capsule'
  | 'bottle'
  | 'scrapbook'
  | 'playlist'
  | 'memory_map'
  | 'museum';

export interface MediaAssetRecord {
  assetId: string;
  schemaVersion: 1;
  ownerRole: PairRole;
  kind: MediaAssetKind;
  declaredMimeType: string;
  detectedMimeType: string | null;
  privateFilename: string;
  byteSize: number;
  sha256Hex: string | null;
  durationMs: number;
  dimensions: { width: number; height: number } | null;
  /** Strictly per-device URI mapping; never assume a sender's local URI resolves on partner device. */
  localUriByDevice: Record<string, string>;
  storageDescriptor: 'external_saf' | 'app_sandbox' | 'shared_reference';
  availabilityByDevice: Record<string, MediaAvailability>;
  sharingState: MediaSharingScope;
  transferState: 'none' | 'queued' | 'transferring' | 'completed' | 'failed';
  sourceFeatures: MediaFeatureTag[];
  thumbnailUri: string | null;
  missingRelinkNeeded: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MediaPrivacyAndStorageSettings {
  destinationTreeUri: string | null;
  destinationLabel: string;
  wifiOnlyTransfers: boolean;
  allowMobileDataOverMb: number;
  retainMetadataOnRemove: boolean;
  autoShareVoiceNotes: boolean;
  hideNotificationPreviews: boolean;
}

export const DEFAULT_MEDIA_STORAGE_SETTINGS: MediaPrivacyAndStorageSettings = {
  destinationTreeUri: null,
  destinationLabel: 'Movies/Arya Cinema (Choose or Default App Sandbox)',
  wifiOnlyTransfers: false,
  allowMobileDataOverMb: 100,
  retainMetadataOnRemove: true,
  autoShareVoiceNotes: false,
  hideNotificationPreviews: true,
};

const MEDIA_REGISTRY_KEY = 'arya_shared_media_registry_v1';
const MEDIA_SETTINGS_KEY = 'arya_media_storage_settings_v1';

export function inferMediaKindFromMime(mime: string, filename = ''): MediaAssetKind {
  const m = mime.toLowerCase();
  const f = filename.toLowerCase();
  if (m.startsWith('video/') || /\.(mp4|mkv|webm|mov|m4v|3gp|avi)$/.test(f)) return 'video';
  if (m.startsWith('audio/') || /\.(m4a|mp3|wav|ogg|flac|aac)$/.test(f)) return 'audio';
  if (m.startsWith('image/') || /\.(jpg|jpeg|png|webp|heic|gif)$/.test(f)) return 'photo';
  return 'attachment';
}

export function createMediaAssetRecord(input: {
  assetId: string;
  ownerRole: PairRole;
  deviceId: string;
  localUri: string;
  fileName: string;
  mimeType: string;
  detectedMimeType?: string | null;
  byteSize: number;
  sha256Hex?: string | null;
  durationMs?: number;
  dimensions?: { width: number; height: number } | null;
  storageDescriptor: MediaAssetRecord['storageDescriptor'];
  sharingState?: MediaSharingScope;
  feature: MediaFeatureTag;
  thumbnailUri?: string | null;
  nowIso?: string;
}): MediaAssetRecord {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const safeName = input.fileName.replace(/[\r\n\\/:*?"<>|]/g, '_').slice(0, 140) || 'media_file';
  return {
    assetId: input.assetId,
    schemaVersion: 1,
    ownerRole: input.ownerRole,
    kind: inferMediaKindFromMime(input.mimeType, safeName),
    declaredMimeType: input.mimeType || 'application/octet-stream',
    detectedMimeType: input.detectedMimeType ?? null,
    privateFilename: safeName,
    byteSize: Math.max(0, Math.round(input.byteSize)),
    sha256Hex: input.sha256Hex ? input.sha256Hex.toLowerCase() : null,
    durationMs: Math.max(0, Math.round(input.durationMs ?? 0)),
    dimensions: input.dimensions ?? null,
    localUriByDevice: input.localUri ? { [input.deviceId]: input.localUri } : {},
    storageDescriptor: input.storageDescriptor,
    availabilityByDevice: { [input.deviceId]: input.localUri ? 'ready' : 'unavailable' },
    sharingState: input.sharingState ?? 'local_only',
    transferState: 'none',
    sourceFeatures: [input.feature],
    thumbnailUri: input.thumbnailUri ?? null,
    missingRelinkNeeded: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function attachFeatureTag(
  asset: MediaAssetRecord,
  feature: MediaFeatureTag,
  nowIso = new Date().toISOString(),
): MediaAssetRecord {
  if (asset.sourceFeatures.includes(feature)) return asset;
  return {
    ...asset,
    sourceFeatures: [...asset.sourceFeatures, feature],
    updatedAt: nowIso,
  };
}

export function relinkDeviceMediaUri(
  asset: MediaAssetRecord,
  deviceId: string,
  newUri: string,
  newByteSize?: number,
  nowIso = new Date().toISOString(),
): MediaAssetRecord {
  return {
    ...asset,
    byteSize: typeof newByteSize === 'number' && newByteSize > 0 ? newByteSize : asset.byteSize,
    localUriByDevice: {
      ...asset.localUriByDevice,
      [deviceId]: newUri,
    },
    availabilityByDevice: {
      ...asset.availabilityByDevice,
      [deviceId]: 'ready',
    },
    missingRelinkNeeded: false,
    updatedAt: nowIso,
  };
}

export function markAssetMissingForDevice(
  asset: MediaAssetRecord,
  deviceId: string,
  nowIso = new Date().toISOString(),
): MediaAssetRecord {
  return {
    ...asset,
    availabilityByDevice: {
      ...asset.availabilityByDevice,
      [deviceId]: 'missing',
    },
    missingRelinkNeeded: true,
    updatedAt: nowIso,
  };
}

export function findDuplicateMediaAssets(
  assets: readonly MediaAssetRecord[],
  sha256Hex: string | null,
  byteSize: number,
): MediaAssetRecord[] {
  if (!sha256Hex && byteSize <= 0) return [];
  const lower = sha256Hex ? sha256Hex.toLowerCase() : null;
  return assets.filter((a) => {
    if (lower && a.sha256Hex && a.sha256Hex === lower && a.byteSize === byteSize) return true;
    return false;
  });
}

export async function loadMediaRegistry(): Promise<Record<string, MediaAssetRecord>> {
  try {
    const raw = await AsyncStorage.getItem(MEDIA_REGISTRY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, MediaAssetRecord>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function saveMediaRegistry(map: Record<string, MediaAssetRecord>): Promise<void> {
  await AsyncStorage.setItem(MEDIA_REGISTRY_KEY, JSON.stringify(map)).catch(() => undefined);
}

export async function upsertMediaAsset(asset: MediaAssetRecord): Promise<Record<string, MediaAssetRecord>> {
  const reg = await loadMediaRegistry();
  const next = { ...reg, [asset.assetId]: asset };
  await saveMediaRegistry(next);
  return next;
}

export async function removeMediaAssetEntry(assetId: string): Promise<Record<string, MediaAssetRecord>> {
  const reg = await loadMediaRegistry();
  const next = { ...reg };
  delete next[assetId];
  await saveMediaRegistry(next);
  return next;
}

export async function loadMediaStorageSettings(): Promise<MediaPrivacyAndStorageSettings> {
  try {
    const raw = await AsyncStorage.getItem(MEDIA_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_MEDIA_STORAGE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<MediaPrivacyAndStorageSettings>;
    return {
      ...DEFAULT_MEDIA_STORAGE_SETTINGS,
      ...parsed,
      allowMobileDataOverMb:
        typeof parsed.allowMobileDataOverMb === 'number' && Number.isFinite(parsed.allowMobileDataOverMb)
          ? Math.max(10, Math.min(2048, parsed.allowMobileDataOverMb))
          : DEFAULT_MEDIA_STORAGE_SETTINGS.allowMobileDataOverMb,
    };
  } catch {
    return { ...DEFAULT_MEDIA_STORAGE_SETTINGS };
  }
}

export async function saveMediaStorageSettings(
  patch: Partial<MediaPrivacyAndStorageSettings>,
): Promise<MediaPrivacyAndStorageSettings> {
  const current = await loadMediaStorageSettings();
  const next = { ...current, ...patch };
  await AsyncStorage.setItem(MEDIA_SETTINGS_KEY, JSON.stringify(next)).catch(() => undefined);
  return next;
}

export async function registerSharedMediaAsset(input: {
  kind: MediaAssetKind;
  title?: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256?: string | null;
  deviceId: string;
  localUri: string;
  folderUri?: string | null;
  storageMode?: 'user_saf_folder' | 'app_private_vault';
  feature?: MediaFeatureTag;
  ownerRole?: PairRole;
}): Promise<MediaAssetRecord> {
  const assetId = `sma-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const record = createMediaAssetRecord({
    assetId,
    ownerRole: input.ownerRole ?? 'primary',
    deviceId: input.deviceId,
    localUri: input.localUri,
    fileName: input.fileName || input.title || 'media_file',
    mimeType: input.mimeType,
    byteSize: input.byteSize,
    sha256Hex: input.sha256 ?? null,
    storageDescriptor: input.storageMode === 'user_saf_folder' ? 'external_saf' : 'app_sandbox',
    feature: input.feature ?? 'museum',
  });
  await upsertMediaAsset(record);
  return record;
}
