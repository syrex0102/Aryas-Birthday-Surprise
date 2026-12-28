import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset } from 'expo-asset';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { AaruAudioSystem } from '@/modules/aaru-audio-system';
import {
  DEFAULT_PERSISTED_PLAYBACK_STATE,
  parsePlaybackPersistenceState,
  serializePlaybackPersistenceState,
  validateAudioFileHeader,
  type ImportedTrackRecord,
  type PersistedPlaybackState,
} from './AudioValidation';
import { BUNDLED_SOUNDTRACK_ASSETS } from './soundtrackAssets';
import {
  TRACK_ORDER,
  getTrackById,
  type TrackAssetAvailability,
  type TrackId,
} from './soundtrackCatalog';

const STORAGE_KEY = '@arya_aaru_melody_state_v1';
const WAVEFORM_CACHE_KEY = '@arya_aaru_waveforms_v1';
const SANDBOX_DIR_NAME = 'aaru-melody-audio';

export interface ResolvedTrackSource {
  trackId: TrackId;
  availability: TrackAssetAvailability;
  uri: string | null;
  sourceOrigin: 'bundled' | 'private-sandbox' | 'none';
  fileName: string;
  durationSec?: number;
  errorMessage?: string;
}

export interface ImportTrackOutcome {
  canceled: boolean;
  success: boolean;
  record?: ImportedTrackRecord;
  message: string;
}

const resolvedBundledAudioCache = new Map<TrackId, string>();
const resolvedArtworkCache = new Map<TrackId, string>();

function isWebPlatform(): boolean {
  return Platform.OS === 'web';
}

function getSandboxDirectory(): Directory | null {
  if (isWebPlatform()) return null;
  try {
    return new Directory(Paths.document, SANDBOX_DIR_NAME);
  } catch {
    return null;
  }
}

export async function ensurePrivateAudioSandbox(): Promise<{
  directoryUri: string | null;
  noMediaProtected: boolean;
}> {
  if (isWebPlatform()) {
    return { directoryUri: null, noMediaProtected: false };
  }

  let directoryUri: string | null = null;
  let noMediaProtected = false;

  const nativeResult = await AaruAudioSystem.ensurePrivateAudioSandbox();
  if (nativeResult) {
    directoryUri = nativeResult.directoryUri;
    noMediaProtected = nativeResult.noMediaExists;
  }

  try {
    const dir = getSandboxDirectory();
    if (dir) {
      dir.create({ intermediates: true, idempotent: true });
      directoryUri = directoryUri ?? dir.uri;
      const noMedia = new File(dir, '.nomedia');
      if (!noMedia.exists) {
        noMedia.create({ intermediates: true, overwrite: false });
      }
      noMediaProtected = noMedia.exists || noMediaProtected;
    }
  } catch {
    // Native helper already created the private filesDir sandbox if possible
  }

  return { directoryUri, noMediaProtected };
}

function readFirst64Bytes(file: File): Uint8Array | null {
  let handle: ReturnType<File['open']> | null = null;
  try {
    handle = file.open();
    const size = handle.size ?? file.size ?? 0;
    const count = Math.min(64, Math.max(0, size));
    if (count === 0) return new Uint8Array(0);
    return handle.readBytesSync(count);
  } catch {
    return null;
  } finally {
    try {
      handle?.close();
    } catch {
      // Ignore handle close failures
    }
  }
}

export async function resolveTrackAudioSource(
  trackId: TrackId,
  importedRecord?: ImportedTrackRecord,
): Promise<ResolvedTrackSource> {
  const track = getTrackById(trackId);

  // 1. Prefer verified custom imported audio inside the app's private sandbox when explicitly supplied
  if (importedRecord && importedRecord.uri) {
    if (!isWebPlatform()) {
      try {
        const file = new File(importedRecord.uri);
        if (!file.exists) {
          return {
            trackId,
            availability: 'missing',
            uri: null,
            sourceOrigin: 'private-sandbox',
            fileName: importedRecord.fileName,
            errorMessage: `Imported audio file "${importedRecord.fileName}" is missing from private app storage.`,
          };
        }
        const headerBytes = readFirst64Bytes(file);
        if (!headerBytes) {
          return {
            trackId,
            availability: 'corrupt',
            uri: null,
            sourceOrigin: 'private-sandbox',
            fileName: importedRecord.fileName,
            errorMessage: `Could not read "${importedRecord.fileName}" from private app storage.`,
          };
        }
        const headerCheck = validateAudioFileHeader(headerBytes, importedRecord.fileName);
        if (!headerCheck.valid) {
          return {
            trackId,
            availability: 'corrupt',
            uri: null,
            sourceOrigin: 'private-sandbox',
            fileName: importedRecord.fileName,
            errorMessage: headerCheck.reason ?? `"${importedRecord.fileName}" appears corrupted.`,
          };
        }
        const probe = await AaruAudioSystem.probeAudioFile(importedRecord.uri);
        if (probe && !probe.valid) {
          return {
            trackId,
            availability: 'corrupt',
            uri: null,
            sourceOrigin: 'private-sandbox',
            fileName: importedRecord.fileName,
            errorMessage: probe.reason ?? `"${importedRecord.fileName}" could not be decoded as valid audio.`,
          };
        }
        return {
          trackId,
          availability: 'ready-imported',
          uri: importedRecord.uri,
          sourceOrigin: 'private-sandbox',
          fileName: importedRecord.fileName,
          durationSec: probe?.durationSec ?? importedRecord.durationSec ?? track.expectedDurationSec,
        };
      } catch (err) {
        return {
          trackId,
          availability: 'corrupt',
          uri: null,
          sourceOrigin: 'private-sandbox',
          fileName: importedRecord.fileName,
          errorMessage: err instanceof Error ? err.message : 'Unable to validate imported audio file.',
        };
      }
    }

    return {
      trackId,
      availability: 'ready-imported',
      uri: importedRecord.uri,
      sourceOrigin: 'private-sandbox',
      fileName: importedRecord.fileName,
      durationSec: importedRecord.durationSec ?? track.expectedDurationSec,
    };
  }

  // 2. Otherwise use the bundled authorized asset directly without creating duplicate copies on flash
  const bundled = BUNDLED_SOUNDTRACK_ASSETS[trackId];
  if (!bundled || !bundled.audioAsset) {
    return {
      trackId,
      availability: 'missing',
      uri: null,
      sourceOrigin: 'none',
      fileName: track.bundledAudioFilename,
      errorMessage: `"${track.title}" requires the authorized local audio file ${track.bundledAudioFilename}.`,
    };
  }

  const cachedUri = resolvedBundledAudioCache.get(trackId);
  if (cachedUri) {
    return {
      trackId,
      availability: 'ready-bundled',
      uri: cachedUri,
      sourceOrigin: 'bundled',
      fileName: track.bundledAudioFilename,
      durationSec: track.expectedDurationSec,
    };
  }

  try {
    const asset = Asset.fromModule(bundled.audioAsset);
    await asset.downloadAsync();
    const resolvedUri = asset.localUri ?? asset.uri ?? null;
    if (!resolvedUri) {
      return {
        trackId,
        availability: 'missing',
        uri: null,
        sourceOrigin: 'none',
        fileName: track.bundledAudioFilename,
        errorMessage: `Offline audio asset ${track.bundledAudioFilename} could not be prepared.`,
      };
    }

    if (!isWebPlatform() && resolvedUri.startsWith('file://')) {
      const file = new File(resolvedUri);
      if (file.exists) {
        const headerBytes = readFirst64Bytes(file);
        if (headerBytes) {
          const check = validateAudioFileHeader(headerBytes, track.bundledAudioFilename);
          if (!check.valid) {
            return {
              trackId,
              availability: 'corrupt',
              uri: null,
              sourceOrigin: 'bundled',
              fileName: track.bundledAudioFilename,
              errorMessage: check.reason ?? `Bundled file ${track.bundledAudioFilename} failed integrity check.`,
            };
          }
        }
      }
    }

    resolvedBundledAudioCache.set(trackId, resolvedUri);
    return {
      trackId,
      availability: 'ready-bundled',
      uri: resolvedUri,
      sourceOrigin: 'bundled',
      fileName: track.bundledAudioFilename,
      durationSec: track.expectedDurationSec,
    };
  } catch (err) {
    return {
      trackId,
      availability: 'missing',
      uri: null,
      sourceOrigin: 'none',
      fileName: track.bundledAudioFilename,
      errorMessage:
        err instanceof Error
          ? err.message
          : `Failed to locate offline asset ${track.bundledAudioFilename}.`,
    };
  }
}

export async function resolveAllTrackSources(
  importedTracks: Partial<Record<TrackId, ImportedTrackRecord>>,
): Promise<Record<TrackId, ResolvedTrackSource>> {
  const entries = await Promise.all(
    TRACK_ORDER.map(async (trackId) => [
      trackId,
      await resolveTrackAudioSource(trackId, importedTracks[trackId]),
    ] as const),
  );
  return Object.fromEntries(entries) as Record<TrackId, ResolvedTrackSource>;
}

export async function resolveTrackArtworkUri(trackId: TrackId): Promise<string | undefined> {
  const cached = resolvedArtworkCache.get(trackId);
  if (cached) return cached;

  const bundled = BUNDLED_SOUNDTRACK_ASSETS[trackId];
  if (!bundled) return undefined;

  try {
    const asset = Asset.fromModule(bundled.artworkAsset as number);
    await asset.downloadAsync();
    const resolved = asset.localUri ?? asset.uri ?? undefined;
    if (resolved) {
      resolvedArtworkCache.set(trackId, resolved);
    }
    return resolved;
  } catch {
    return undefined;
  }
}

function removeExistingSandboxFilesForTrack(dir: Directory, trackId: TrackId, keepUri?: string): void {
  try {
    for (const item of dir.list()) {
      if (item instanceof File && item.name.startsWith(`${trackId}.`) && item.uri !== keepUri) {
        item.delete();
      }
    }
  } catch {
    // Ignore cleanup errors if directory is empty
  }
}

export async function importAuthorizedTrackIntoSandbox(trackId: TrackId): Promise<ImportTrackOutcome> {
  const track = getTrackById(trackId);
  if (isWebPlatform()) {
    return {
      canceled: false,
      success: false,
      message: 'Private device audio import is designed for Android mobile builds.',
    };
  }

  await ensurePrivateAudioSandbox();

  // Preferred Android path: native ACTION_OPEN_DOCUMENT + stream copy + MediaMetadataRetriever check (0 storage permissions)
  if (AaruAudioSystem.isNativeAvailable()) {
    const nativePick = await AaruAudioSystem.pickAndImportAuthorizedAudio(trackId);
    if (!nativePick || nativePick.canceled) {
      return { canceled: true, success: false, message: 'No audio file selected.' };
    }
    if (!nativePick.valid || !nativePick.uri) {
      return {
        canceled: false,
        success: false,
        message: nativePick.reason || 'Selected file could not be verified as valid offline audio.',
      };
    }
    const record: ImportedTrackRecord = {
      trackId,
      uri: nativePick.uri,
      fileName: nativePick.fileName ?? `${trackId}.m4a`,
      sizeBytes: nativePick.sizeBytes,
      durationSec: nativePick.durationSec ?? track.expectedDurationSec,
      importedAt: new Date().toISOString(),
    };
    return {
      canceled: false,
      success: true,
      record,
      message: `Saved "${record.fileName}" privately inside app storage for "${track.title}".`,
    };
  }

  // Fallback path using built-in expo-file-system picker (works without rebuilding native modules)
  try {
    const picked = await File.pickFileAsync(undefined, 'audio/*');
    const pickedItem = Array.isArray(picked) ? picked[0] : picked;
    if (!pickedItem?.uri) {
      return { canceled: true, success: false, message: 'No audio file selected.' };
    }
    const selectedFile = new File(pickedItem.uri);

    const bytes = readFirst64Bytes(selectedFile);
    if (!bytes) {
      return {
        canceled: false,
        success: false,
        message: 'Could not read the selected audio file.',
      };
    }

    const headerCheck = validateAudioFileHeader(bytes, selectedFile.name);
    if (!headerCheck.valid) {
      return {
        canceled: false,
        success: false,
        message: headerCheck.reason ?? 'Selected file is not a supported or healthy audio file.',
      };
    }

    const sandboxDir = getSandboxDirectory();
    if (!sandboxDir) {
      return {
        canceled: false,
        success: false,
        message: 'Private sandbox storage is unavailable on this platform.',
      };
    }

    sandboxDir.create({ intermediates: true, idempotent: true });
    const rawExt = selectedFile.extension.replace('.', '').toLowerCase();
    const ext = ['m4a', 'mp3', 'aac', 'wav', 'ogg', 'flac', 'mp4'].includes(rawExt) ? rawExt : 'm4a';
    const targetFile = new File(sandboxDir, `${trackId}.${ext}`);
    if (targetFile.exists) {
      targetFile.delete();
    }
    selectedFile.copy(targetFile);
    removeExistingSandboxFilesForTrack(sandboxDir, trackId, targetFile.uri);

    const record: ImportedTrackRecord = {
      trackId,
      uri: targetFile.uri,
      fileName: selectedFile.name || `${trackId}.${ext}`,
      sizeBytes: targetFile.size,
      durationSec: track.expectedDurationSec,
      importedAt: new Date().toISOString(),
    };

    return {
      canceled: false,
      success: true,
      record,
      message: `Imported "${record.fileName}" securely into private storage for "${track.title}".`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/cancel/i.test(message)) {
      return { canceled: true, success: false, message: 'Import canceled.' };
    }
    return {
      canceled: false,
      success: false,
      message: message || 'Unable to import selected audio file.',
    };
  }
}

export async function removeCustomImportedTrack(trackId: TrackId): Promise<void> {
  if (isWebPlatform()) return;
  const dir = getSandboxDirectory();
  if (!dir || !dir.exists) return;
  removeExistingSandboxFilesForTrack(dir, trackId);
}

export async function loadPersistedPlaybackState(): Promise<PersistedPlaybackState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    return parsePlaybackPersistenceState(raw);
  } catch {
    return { ...DEFAULT_PERSISTED_PLAYBACK_STATE, importedTracks: {} };
  }
}

export async function savePersistedPlaybackState(state: PersistedPlaybackState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, serializePlaybackPersistenceState(state));
  } catch {
    // Non-fatal persistence failure on restricted storage
  }
}

const memoryWaveformCache = new Map<TrackId, { uri: string; bins: number[] }>();
let persistedWaveformMapPromise: Promise<Record<string, { uri: string; bins: number[] }>> | null = null;

async function getPersistedWaveforms(): Promise<Record<string, { uri: string; bins: number[] }>> {
  if (!persistedWaveformMapPromise) {
    persistedWaveformMapPromise = AsyncStorage.getItem(WAVEFORM_CACHE_KEY)
      .then((raw) => {
        if (!raw) return {};
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        return parsed as Record<string, { uri: string; bins: number[] }>;
      })
      .catch(() => ({}));
  }
  return persistedWaveformMapPromise;
}

export async function loadOrExtractTrackWaveform(
  trackId: TrackId,
  uri: string | null | undefined,
  bins = 48,
): Promise<number[] | null> {
  if (!uri) return null;
  const cachedMem = memoryWaveformCache.get(trackId);
  if (cachedMem && cachedMem.uri === uri && cachedMem.bins.length > 0) {
    return cachedMem.bins;
  }

  const persistedMap = await getPersistedWaveforms();
  const cachedDisk = persistedMap[trackId];
  if (
    cachedDisk &&
    cachedDisk.uri === uri &&
    Array.isArray(cachedDisk.bins) &&
    cachedDisk.bins.length >= 16
  ) {
    memoryWaveformCache.set(trackId, cachedDisk);
    return cachedDisk.bins;
  }

  const nativeResult = await AaruAudioSystem.extractAudioWaveform(uri, bins);
  if (!nativeResult || !nativeResult.supported || !Array.isArray(nativeResult.bins) || nativeResult.bins.length === 0) {
    return null;
  }

  const entry = { uri, bins: nativeResult.bins };
  memoryWaveformCache.set(trackId, entry);
  const nextMap = { ...persistedMap, [trackId]: entry };
  persistedWaveformMapPromise = Promise.resolve(nextMap);
  void AsyncStorage.setItem(WAVEFORM_CACHE_KEY, JSON.stringify(nextMap)).catch(() => undefined);
  return nativeResult.bins;
}
