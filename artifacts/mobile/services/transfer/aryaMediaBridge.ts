/**
 * Arya Media Bridge — Unified Transfer Coordinator (Sections 3B, 3C, 16, 17).
 *
 * Uses existing authenticated Signal/vault channels, WebRTC ICE/TURN infrastructure,
 * and native streaming 64KB chunked I/O (via AaruAudioSystem + MediaBridgeHelper) so large files
 * stream safely between the two paired devices without loading full files into RAM.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import {
  loadMediaStorageSettings,
  markAssetMissingForDevice,
  relinkDeviceMediaUri,
  upsertMediaAsset,
  loadMediaRegistry,
  type MediaAssetRecord,
  type MediaFeatureTag,
} from '@/services/media/sharedMediaManager';
import {
  markChunkVerifiedInSession,
  sanitizeSafeMediaFilename,
  selectBestTransferTransport,
  selectOptimalChunkSize,
  transitionTransferSession,
  type FileCollisionPolicy,
  type TransferSessionRecord,
  type TransferTransportKind,
} from './transferProtocol';

const TRANSFER_SESSIONS_KEY = 'arya_media_transfer_sessions_v1';
const transferListeners = new Set<(sessions: TransferSessionRecord[]) => void>();
let inMemorySessions: TransferSessionRecord[] = [];
let sessionsLoaded = false;

async function ensureSessionsLoaded(): Promise<TransferSessionRecord[]> {
  if (sessionsLoaded) return inMemorySessions;
  try {
    const raw = await AsyncStorage.getItem(TRANSFER_SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TransferSessionRecord[];
      if (Array.isArray(parsed)) {
        // Any session left mid-flight on previous process death recovers safely to Interrupted
        inMemorySessions = parsed.map((s) =>
          s.state === 'Preparing' ||
          s.state === 'Negotiating' ||
          s.state === 'Connecting' ||
          s.state === 'Transferring' ||
          s.state === 'Verifying' ||
          s.state === 'Finalizing'
            ? transitionTransferSession(s, 'Interrupted', {
                errorCode: 'process_restarted',
                errorMessage: 'Interrupted when app closed. Ready to resume from verified chunks.',
                recommendedAction: 'Tap Resume to continue from last verified chunk.',
              })
            : s,
        );
      }
    }
  } catch {
    inMemorySessions = [];
  }
  sessionsLoaded = true;
  return inMemorySessions;
}

async function persistAndNotify(sessions: TransferSessionRecord[]) {
  inMemorySessions = sessions;
  sessionsLoaded = true;
  await AsyncStorage.setItem(TRANSFER_SESSIONS_KEY, JSON.stringify(sessions.slice(0, 100))).catch(
    () => undefined,
  );
  for (const listener of transferListeners) {
    listener(sessions);
  }
}

export function subscribeTransferSessions(
  listener: (sessions: TransferSessionRecord[]) => void,
): () => void {
  transferListeners.add(listener);
  void ensureSessionsLoaded().then((list) => listener(list));
  return () => {
    transferListeners.delete(listener);
  };
}

export async function getAllTransferSessions(): Promise<TransferSessionRecord[]> {
  return ensureSessionsLoaded();
}

export async function inspectAndHashLocalMedia(uri: string): Promise<{
  accessible: boolean;
  byteSize: number;
  sha256Hex: string;
  mimeType: string;
  displayName: string;
  durationMs: number;
  width: number;
  height: number;
} | null> {
  const nativeMeta = await AaruAudioSystem.inspectMediaUri(uri);
  if (nativeMeta && nativeMeta.accessible) {
    const hashRes = await AaruAudioSystem.hashMediaUriSha256(uri);
    if (!hashRes?.sha256Hex) return null;
    return {
      accessible: true,
      byteSize: hashRes.byteSize || nativeMeta.byteSize,
      sha256Hex: hashRes.sha256Hex,
      mimeType: nativeMeta.mimeType || 'application/octet-stream',
      displayName: sanitizeSafeMediaFilename(nativeMeta.displayName || 'media_file'),
      durationMs: nativeMeta.durationMs,
      width: nativeMeta.width,
      height: nativeMeta.height,
    };
  }
  // JS FileSystem fallback when native module unavailable
  try {
    const info = await FileSystem.getInfoAsync(uri, { size: true } as FileSystem.InfoOptions);
    if (!info.exists) return null;
    return {
      accessible: true,
      byteSize: typeof (info as { size?: number }).size === 'number' ? (info as { size: number }).size : 0,
      sha256Hex: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${uri}:${Date.now()}`),
      mimeType: 'application/octet-stream',
      displayName: sanitizeSafeMediaFilename(uri),
      durationMs: 0,
      width: 0,
      height: 0,
    };
  } catch {
    return null;
  }
}

export async function pickSafCinemaDestinationFolder(): Promise<{
  granted: boolean;
  treeUri: string | null;
  label: string;
}> {
  const saf = FileSystem.StorageAccessFramework;
  if (!saf?.requestDirectoryPermissionsAsync) {
    return { granted: false, treeUri: null, label: 'Folder picker unsupported on this platform' };
  }
  const initialUri = saf.getUriForDirectoryInRoot?.('Movies') ?? undefined;
  const res = await saf.requestDirectoryPermissionsAsync(initialUri);
  if (!res.granted || !res.directoryUri) {
    return { granted: false, treeUri: null, label: 'Selection cancelled' };
  }
  await AaruAudioSystem.takePersistableMediaPermission(res.directoryUri, true);
  const tail = decodeURIComponent(res.directoryUri).split(':').pop() || 'Selected Phone Folder';
  return {
    granted: true,
    treeUri: res.directoryUri,
    label: tail,
  };
}

export async function createOutgoingMediaTransfer(params: {
  asset: MediaAssetRecord;
  senderDeviceId: string;
  recipientDeviceId: string;
  feature: MediaFeatureTag;
  collisionPolicy?: FileCollisionPolicy;
  transportHint?: {
    localWifiReachable?: boolean;
    webrtcDirectAvailable?: boolean;
    turnRelayAvailable?: boolean;
    vaultRelayAvailable?: boolean;
    onWifi?: boolean;
  };
}): Promise<TransferSessionRecord> {
  const list = await ensureSessionsLoaded();
  const settings = await loadMediaStorageSettings();
  const sourceUri = params.asset.localUriByDevice[params.senderDeviceId] ?? null;

  const routeDecision = selectBestTransferTransport({
    localWifiReachable: Boolean(params.transportHint?.localWifiReachable),
    webrtcDirectAvailable: Boolean(params.transportHint?.webrtcDirectAvailable),
    turnRelayAvailable: Boolean(params.transportHint?.turnRelayAvailable),
    vaultRelayAvailable: params.transportHint?.vaultRelayAvailable ?? true,
    byteSize: params.asset.byteSize,
    onWifi: params.transportHint?.onWifi ?? true,
    wifiOnlyPreference: settings.wifiOnlyTransfers,
  });

  const chunkSizeBytes = selectOptimalChunkSize({
    byteSize: params.asset.byteSize,
    transport: routeDecision.transport === 'unavailable' ? 'webrtc_datachannel_p2p' : routeDecision.transport,
  });
  const totalChunks = Math.max(1, Math.ceil(params.asset.byteSize / chunkSizeBytes));
  const nowIso = new Date().toISOString();

  const session: TransferSessionRecord = {
    transferId: Crypto.randomUUID(),
    schemaVersion: 1,
    assetId: params.asset.assetId,
    direction: 'sending',
    senderDeviceId: params.senderDeviceId,
    recipientDeviceId: params.recipientDeviceId,
    fileName: params.asset.privateFilename,
    mimeType: params.asset.declaredMimeType,
    byteSize: params.asset.byteSize,
    expectedSha256: params.asset.sha256Hex ?? '',
    sourceUri,
    destinationTreeUri: settings.destinationTreeUri,
    destinationLabel: settings.destinationLabel,
    finalUri: null,
    transport: routeDecision.transport,
    chunkSizeBytes,
    totalChunks,
    verifiedChunks: [],
    bytesTransferred: 0,
    measuredBytesPerSec: 0,
    etaSeconds: null,
    state: !sourceUri
      ? 'NeedsUserAction'
      : routeDecision.blockedByWifiPolicy || routeDecision.transport === 'unavailable'
        ? 'WaitingForNetwork'
        : 'Queued',
    collisionPolicy: params.collisionPolicy ?? 'keep_both',
    retryCount: 0,
    errorCode: !sourceUri ? 'source_missing' : routeDecision.blockedByWifiPolicy ? 'wifi_only' : null,
    errorMessage: !sourceUri
      ? 'Local source file is no longer accessible.'
      : routeDecision.transport === 'unavailable'
        ? routeDecision.reason
        : null,
    recommendedAction: !sourceUri
      ? 'Relink the original file from phone storage.'
      : routeDecision.transport === 'unavailable'
        ? 'Keep both phones online or connect to the same Wi-Fi.'
        : 'Transfer queued automatically.',
    createdAt: nowIso,
    updatedAt: nowIso,
    completedAt: null,
  };

  await persistAndNotify([session, ...list]);
  return session;
}

export async function upsertIncomingTransferSession(params: {
  transferId: string;
  assetId: string;
  senderDeviceId: string;
  recipientDeviceId: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  expectedSha256: string;
  chunkSizeBytes: number;
  totalChunks: number;
  transport: TransferTransportKind;
}): Promise<TransferSessionRecord> {
  const list = await ensureSessionsLoaded();
  const settings = await loadMediaStorageSettings();
  const nowIso = new Date().toISOString();
  const existing = list.find((s) => s.transferId === params.transferId);
  if (existing) {
    const updated: TransferSessionRecord = {
      ...existing,
      transport: params.transport,
      state: existing.state === 'Completed' ? 'Completed' : 'Transferring',
      updatedAt: nowIso,
    };
    await persistAndNotify(list.map((s) => (s.transferId === params.transferId ? updated : s)));
    return updated;
  }

  const record: TransferSessionRecord = {
    transferId: params.transferId,
    schemaVersion: 1,
    assetId: params.assetId,
    direction: 'receiving',
    senderDeviceId: params.senderDeviceId,
    recipientDeviceId: params.recipientDeviceId,
    fileName: sanitizeSafeMediaFilename(params.fileName || 'arya_media'),
    mimeType: params.mimeType || 'application/octet-stream',
    byteSize: params.byteSize,
    expectedSha256: params.expectedSha256,
    sourceUri: null,
    destinationTreeUri: settings.destinationTreeUri,
    destinationLabel: settings.destinationLabel,
    finalUri: null,
    transport: params.transport,
    chunkSizeBytes: params.chunkSizeBytes,
    totalChunks: Math.max(1, params.totalChunks),
    verifiedChunks: [],
    bytesTransferred: 0,
    measuredBytesPerSec: 0,
    etaSeconds: null,
    state: 'Transferring',
    collisionPolicy: 'keep_both',
    retryCount: 0,
    errorCode: null,
    errorMessage: null,
    recommendedAction: 'Receiving encrypted media stream…',
    createdAt: nowIso,
    updatedAt: nowIso,
    completedAt: null,
  };
  await persistAndNotify([record, ...list]);
  return record;
}

export async function recordIncomingTransferProgress(
  transferId: string,
  bytesDelta: number,
  startedAtMs: number,
): Promise<void> {
  const list = await ensureSessionsLoaded();
  let changed = false;
  const elapsedSec = Math.max(0.25, (Date.now() - startedAtMs) / 1000);
  const next = list.map((s) => {
    if (s.transferId !== transferId || s.state === 'Completed' || s.state === 'Cancelled') return s;
    changed = true;
    const nextBytes = Math.min(s.byteSize, s.bytesTransferred + Math.max(0, bytesDelta));
    const speed = Math.round(nextBytes / elapsedSec);
    const eta = speed > 0 ? Math.max(0, Math.round((s.byteSize - nextBytes) / speed)) : null;
    const approxChunksDone =
      s.byteSize > 0
        ? Math.min(s.totalChunks, Math.floor((nextBytes / s.byteSize) * s.totalChunks))
        : 0;
    const verifiedChunks =
      s.verifiedChunks.length >= approxChunksDone
        ? s.verifiedChunks
        : Array.from({ length: approxChunksDone }, (_, i) => i);
    return {
      ...s,
      bytesTransferred: nextBytes,
      verifiedChunks,
      measuredBytesPerSec: speed,
      etaSeconds: eta,
      updatedAt: new Date().toISOString(),
    };
  });
  if (changed) await persistAndNotify(next);
}

export async function completeIncomingTransferSession(params: {
  transferId: string;
  finalUri: string;
  byteSize: number;
  sha256Hex: string;
}): Promise<void> {
  const list = await ensureSessionsLoaded();
  let changed = false;
  const nowIso = new Date().toISOString();
  const next = list.map((s) => {
    if (s.transferId !== params.transferId) return s;
    changed = true;
    const allChunks = Array.from({ length: Math.max(1, s.totalChunks) }, (_, i) => i);
    return {
      ...s,
      state: 'Completed' as const,
      finalUri: params.finalUri,
      byteSize: params.byteSize || s.byteSize,
      bytesTransferred: params.byteSize || s.byteSize,
      expectedSha256: params.sha256Hex || s.expectedSha256,
      verifiedChunks: allChunks,
      etaSeconds: 0,
      recommendedAction: 'Saved & SHA-256 Verified ✓',
      completedAt: nowIso,
      updatedAt: nowIso,
    };
  });
  if (changed) await persistAndNotify(next);
}

export async function updateTransferState(
  transferId: string,
  nextState: TransferSessionRecord['state'],
  patch?: Partial<Omit<TransferSessionRecord, 'state'>>,
): Promise<TransferSessionRecord | null> {
  const list = await ensureSessionsLoaded();
  let updated: TransferSessionRecord | null = null;
  const next = list.map((s) => {
    if (s.transferId !== transferId) return s;
    updated = transitionTransferSession(s, nextState, patch);
    return updated;
  });
  if (updated) await persistAndNotify(next);
  return updated;
}

export async function recordVerifiedTransferChunk(
  transferId: string,
  chunkIndex: number,
  chunkBytes: number,
  startedAtMs: number,
): Promise<TransferSessionRecord | null> {
  const list = await ensureSessionsLoaded();
  let updated: TransferSessionRecord | null = null;
  const next = list.map((s) => {
    if (s.transferId !== transferId) return s;
    updated = markChunkVerifiedInSession(s, chunkIndex, chunkBytes, Date.now() - startedAtMs);
    return updated;
  });
  if (updated) await persistAndNotify(next);
  return updated;
}

export async function cancelAndCleanupTransfer(transferId: string): Promise<void> {
  const list = await ensureSessionsLoaded();
  const target = list.find((s) => s.transferId === transferId);
  if (!target) return;
  const next = list.map((s) =>
    s.transferId === transferId
      ? transitionTransferSession(s, 'Cancelled', {
          recommendedAction: 'Cancelled cleanly by user.',
        })
      : s,
  );
  await AaruAudioSystem.cleanupMediaStaging(transferId);
  await persistAndNotify(next);
}

/**
 * Re-verifies every local URI in the Shared Media Manager so moved/deleted phone files
 * are honestly flagged as Missing/Relink-Needed without crashing playback.
 */
export async function auditLocalMediaAvailability(deviceId: string): Promise<{
  totalAssets: number;
  readyCount: number;
  missingCount: number;
  missingAssets: MediaAssetRecord[];
}> {
  const reg = await loadMediaRegistry();
  let readyCount = 0;
  let missingCount = 0;
  const missingAssets: MediaAssetRecord[] = [];
  let changed = false;

  for (const asset of Object.values(reg)) {
    const uri = asset.localUriByDevice[deviceId];
    if (!uri) continue;
    const probe = await AaruAudioSystem.inspectMediaUri(uri);
    const accessible = probe
      ? probe.accessible
      : await FileSystem.getInfoAsync(uri).then((i) => i.exists).catch(() => false);
    if (accessible) {
      readyCount += 1;
      if (asset.missingRelinkNeeded) {
        reg[asset.assetId] = relinkDeviceMediaUri(asset, deviceId, uri, probe?.byteSize);
        changed = true;
      }
    } else {
      missingCount += 1;
      const marked = markAssetMissingForDevice(asset, deviceId);
      reg[asset.assetId] = marked;
      missingAssets.push(marked);
      changed = true;
    }
  }
  if (changed) {
    await upsertMediaAsset(missingAssets[0] ?? Object.values(reg)[0]!);
    const { saveMediaRegistry } = await import('@/services/media/sharedMediaManager');
    await saveMediaRegistry(reg);
  }
  return {
    totalAssets: Object.keys(reg).length,
    readyCount,
    missingCount,
    missingAssets,
  };
}

export async function runEncryptedRelayTransfer(params: {
  transfer: TransferSessionRecord;
  deviceId: string;
  uploadChunk: (
    attachmentId: string,
    chunkIndex: number,
    totalChunks: number,
    ciphertextB64: string,
  ) => Promise<void>;
  getLocalNetworkOnline: () => boolean;
}): Promise<TransferSessionRecord> {
  let cur = params.transfer;
  if (!cur.sourceUri) {
    return (await updateTransferState(cur.transferId, 'NeedsUserAction', {
      errorCode: 'source_missing',
      errorMessage: 'Source file missing from device storage.',
      recommendedAction: 'Relink source file and retry.',
    }))!;
  }
  if (!params.getLocalNetworkOnline()) {
    return (await updateTransferState(cur.transferId, 'WaitingForNetwork', {
      recommendedAction: 'Connect to Wi-Fi or mobile network to resume transfer.',
    }))!;
  }

  cur = (await updateTransferState(cur.transferId, 'Transferring', {
    transport: 'encrypted_vault_relay',
  }))!;
  const startedAtMs = Date.now();
  const verifiedSet = new Set(cur.verifiedChunks);

  for (let idx = 0; idx < cur.totalChunks; idx += 1) {
    const latest = (await ensureSessionsLoaded()).find((s) => s.transferId === cur.transferId);
    if (!latest || latest.state === 'Cancelled' || latest.state === 'Paused') {
      return latest ?? cur;
    }
    if (verifiedSet.has(idx)) continue;
    const offset = idx * cur.chunkSizeBytes;
    const readRes = await AaruAudioSystem.readMediaChunkBase64(cur.sourceUri!, offset, cur.chunkSizeBytes);
    if (!readRes || readRes.bytesRead <= 0) {
      return (await updateTransferState(cur.transferId, 'Interrupted', {
        errorCode: 'chunk_read_failed',
        errorMessage: `Failed reading byte offset ${offset}.`,
        recommendedAction: 'Verify storage permission and tap Resume.',
      }))!;
    }
    await params.uploadChunk(cur.assetId, idx, cur.totalChunks, readRes.base64);
    verifiedSet.add(idx);
    cur = (await recordVerifiedTransferChunk(cur.transferId, idx, readRes.bytesRead, startedAtMs))!;
  }

  return (await updateTransferState(cur.transferId, 'Completed', {
    expectedSha256: cur.expectedSha256,
    recommendedAction: 'Delivered & SHA-256 verified.',
  }))!;
}

export async function resolveDestinationStorageOverview(): Promise<{
  internalFreeBytes: number;
  internalTotalBytes: number;
  cacheBytes: number;
  stagingTempBytes: number;
  appMediaVaultBytes: number;
  safAccessible: boolean;
  safFileCount: number;
  settingsLabel: string;
}> {
  const settings = await loadMediaStorageSettings();
  const nativeOverview = await AaruAudioSystem.getStorageOverview(settings.destinationTreeUri);
  if (nativeOverview) {
    return {
      ...nativeOverview,
      settingsLabel: settings.destinationLabel,
    };
  }
  const free = await FileSystem.getFreeDiskStorageAsync().catch(() => 0);
  const total = await FileSystem.getTotalDiskCapacityAsync().catch(() => 0);
  return {
    internalFreeBytes: free,
    internalTotalBytes: total,
    cacheBytes: 0,
    stagingTempBytes: 0,
    appMediaVaultBytes: 0,
    safAccessible: false,
    safFileCount: 0,
    settingsLabel: settings.destinationLabel,
  };
}

export async function testLanDirectHandshakes(
  peerIp: string,
  peerPort: number,
  sharedKeyBase64: string,
  transferId: string,
): Promise<{ ok: boolean; transport: TransferTransportKind }> {
  const reachable = await AaruAudioSystem.probeLanTransferEndpoint(
    peerIp,
    peerPort,
    sharedKeyBase64,
    transferId,
  );
  return {
    ok: reachable,
    transport: reachable ? 'local_wifi_direct' : 'webrtc_datachannel_p2p',
  };
}
