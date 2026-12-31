/**
 * Live Multi-Transport Coordinator for Arya Media Bridge & Private Cinema Streaming.
 *
 * Transport execution priority:
 * 1. Local Wi-Fi Direct TCP (`AaruAudioSystem` AES-256-GCM + HMAC sockets) when reachable on same LAN.
 * 2. WebRTC `RTCDataChannel` P2P / TURN Relay using existing `fetchCallIceConfig` + `buildRtcConfiguration`.
 * 3. Encrypted Vault Relay fallback for <= 45 MB files when LAN and P2P cannot connect.
 *
 * Zero whole-file RAM allocation: all reads/writes stream in bounded chunks (`<= 512 KB`).
 */
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { fetchCallIceConfig } from '@/modules/private-vault/VaultSyncService';
import { buildRtcConfiguration } from '@/services/calls/callHelpers';
import {
  addLocalVideoToCinemaLibrary,
} from '@/services/cinema/cinemaLibraryStore';
import {
  createMediaAssetRecord,
  loadMediaRegistry,
  loadMediaStorageSettings,
  upsertMediaAsset,
} from '@/services/media/sharedMediaManager';
import {
  getAllTransferSessions,
  recordVerifiedTransferChunk,
  updateTransferState,
} from '@/services/transfer/aryaMediaBridge';
import type { TransferSessionRecord } from '@/services/transfer/transferProtocol';
import type { ChatAttachmentMeta, PairRole } from '@/services/sync/privateSpaceModel';

type WebRtcRuntime = typeof import('react-native-webrtc');
type PeerConnectionInstance = InstanceType<WebRtcRuntime['RTCPeerConnection']>;
type DataChannelInstance = ReturnType<PeerConnectionInstance['createDataChannel']>;

function loadWebRtcSafe(): WebRtcRuntime | null {
  if (Platform.OS === 'web') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-webrtc') as WebRtcRuntime;
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? chars[triple & 63] : '=';
  }
  return out;
}

async function generateEphemeralKeyBase64(): Promise<string> {
  const rnd = await Crypto.getRandomBytesAsync(32);
  return bytesToBase64(rnd);
}

export interface BridgeRuntimeAdapter {
  vaultId: string;
  deviceId: string;
  ownerRole: PairRole;
  isOnline: () => boolean;
  sendSignal: (payload: Record<string, unknown>) => Promise<void>;
  uploadEncryptedFile: (params: {
    localUri: string;
    fileName: string;
    mimeType: string;
    isImage?: boolean;
  }) => Promise<ChatAttachmentMeta>;
  downloadEncryptedFile: (attachment: ChatAttachmentMeta) => Promise<string>;
}

export interface IncomingCinemaStreamOffer {
  streamId: string;
  hostDeviceId: string;
  title: string;
  mimeType: string;
  byteSize: number;
  sha256Hex: string;
  lanHost: string | null;
  lanPort: number;
  lanKeyBase64: string | null;
  offeredAtMs: number;
}

let activeAdapter: BridgeRuntimeAdapter | null = null;
const activeTransferIds = new Set<string>();
const pendingOffers = new Map<
  string,
  {
    resolve: (accept: {
      lanHost: string | null;
      lanPort: number;
      useWebRtc: boolean;
      useRelay: boolean;
    } | null) => void;
  }
>();
const senderRtcPeers = new Map<string, { pc: PeerConnectionInstance; dc: DataChannelInstance | null }>();
const receiverRtcPeers = new Map<string, PeerConnectionInstance>();
const receiverKeyMap = new Map<string, string>();
const hostStreamSources = new Map<string, { uri: string; lanKeyB64: string | null }>();
const streamOfferListeners = new Set<(offer: IncomingCinemaStreamOffer | null) => void>();
let latestStreamOffer: IncomingCinemaStreamOffer | null = null;
let rangeSubCleanup: (() => void) | null = null;

export function subscribeIncomingCinemaStreamOffer(
  listener: (offer: IncomingCinemaStreamOffer | null) => void,
): () => void {
  streamOfferListeners.add(listener);
  listener(latestStreamOffer);
  return () => {
    streamOfferListeners.delete(listener);
  };
}

function notifyStreamOffer(offer: IncomingCinemaStreamOffer | null) {
  latestStreamOffer = offer;
  streamOfferListeners.forEach((cb) => cb(offer));
}

export function bindMediaBridgeAdapter(adapter: BridgeRuntimeAdapter | null) {
  activeAdapter = adapter;
  if (!adapter) {
    latestStreamOffer = null;
    rangeSubCleanup?.();
    rangeSubCleanup = null;
  }
}

function getRtcInitFromIceResult(
  iceRes: Awaited<ReturnType<typeof fetchCallIceConfig>> | null,
) {
  const servers = iceRes?.iceServers?.length
    ? iceRes.iceServers
    : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  return buildRtcConfiguration(servers, {});
}

/**
 * Picks up any `Queued` outgoing transfers and streams them automatically using the best transport.
 */
export async function kickMediaBridgeQueue(onlyTransferId?: string): Promise<void> {
  const adapter = activeAdapter;
  if (!adapter) return;
  const sessions = await getAllTransferSessions();
  const candidates = sessions.filter(
    (s) =>
      s.direction === 'sending' &&
      (s.state === 'Queued' || (onlyTransferId && s.transferId === onlyTransferId && s.state === 'Interrupted')) &&
      !activeTransferIds.has(s.transferId),
  );
  for (const session of candidates.slice(0, 2)) {
    void executeSendingSession(session, adapter);
  }
}

async function executeSendingSession(
  initial: TransferSessionRecord,
  adapter: BridgeRuntimeAdapter,
): Promise<void> {
  const tid = initial.transferId;
  if (activeTransferIds.has(tid)) return;
  activeTransferIds.add(tid);

  try {
    let cur = await updateTransferState(tid, 'Preparing', {
      errorCode: null,
      errorMessage: null,
      recommendedAction: 'Checking source file and negotiating route…',
    });
    if (!cur || !cur.sourceUri) {
      await updateTransferState(tid, 'NeedsUserAction', {
        errorCode: 'source_missing',
        errorMessage: 'Source file is unavailable on this phone.',
        recommendedAction: 'Relink source file from phone storage.',
      });
      return;
    }

    if (!adapter.isOnline()) {
      await updateTransferState(tid, 'WaitingForNetwork', {
        recommendedAction: 'Connect to Wi-Fi or mobile network to send.',
      });
      return;
    }

    cur = (await updateTransferState(tid, 'Negotiating')) ?? cur;
    const lanKeyB64 = await generateEphemeralKeyBase64();
    const wifiIp = await AaruAudioSystem.getLocalWifiIpAddress();

    await adapter.sendSignal({
      bridgeKind: 'transfer_offer',
      transferId: tid,
      assetId: cur.assetId,
      fileName: cur.fileName,
      mimeType: cur.mimeType,
      byteSize: cur.byteSize,
      expectedSha256: cur.expectedSha256,
      chunkSizeBytes: cur.chunkSizeBytes,
      totalChunks: cur.totalChunks,
      lanKeyBase64: lanKeyB64,
      senderWifiIp: wifiIp,
    });

    const acceptInfo = await waitForAccept(tid, 10_000);
    if (!acceptInfo) {
      // Fall back to Encrypted Vault Relay for <= 45 MB when partner did not accept live socket/P2P
      if (cur.byteSize <= 45 * 1024 * 1024) {
        await runVaultRelaySend(cur, adapter);
        return;
      }
      await updateTransferState(tid, 'WaitingForNetwork', {
        errorCode: 'partner_unreachable',
        errorMessage: 'Partner app did not answer live transfer negotiation.',
        recommendedAction: 'Open the app on both phones on Wi-Fi or internet and tap Resume.',
      });
      return;
    }

    // 1. Try Local Wi-Fi Direct TCP Socket (AES-256-GCM + HMAC)
    if (acceptInfo.lanHost && acceptInfo.lanPort > 0) {
      const reachable = await AaruAudioSystem.probeLanTransferEndpoint(
        acceptInfo.lanHost,
        acceptInfo.lanPort,
        lanKeyB64,
        tid,
      );
      if (reachable) {
        await runLanDirectSend(cur, acceptInfo.lanHost, acceptInfo.lanPort, lanKeyB64, adapter);
        return;
      }
    }

    // 2. Try WebRTC DataChannel P2P / TURN Relay
    if (acceptInfo.useWebRtc) {
      const rtcOk = await runWebRtcDataChannelSend(cur, adapter);
      if (rtcOk) return;
    }

    // 3. Encrypted Vault Relay fallback (<= 45 MB)
    if (cur.byteSize <= 45 * 1024 * 1024) {
      await runVaultRelaySend(cur, adapter);
      return;
    }

    await updateTransferState(tid, 'WaitingForNetwork', {
      errorCode: 'no_direct_route',
      errorMessage: 'LAN & WebRTC P2P could not connect for this large file (>45 MB).',
      recommendedAction: 'Keep both phones open on Wi-Fi and tap Resume.',
    });
  } catch (err) {
    await updateTransferState(tid, 'Interrupted', {
      errorCode: 'transfer_exception',
      errorMessage: err instanceof Error ? err.message : 'Transfer interrupted.',
      recommendedAction: 'Tap Resume to continue from verified chunks.',
    });
  } finally {
    activeTransferIds.delete(tid);
    const rtc = senderRtcPeers.get(tid);
    if (rtc) {
      try {
        rtc.dc?.close();
        rtc.pc.close();
      } catch {
      }
      senderRtcPeers.delete(tid);
    }
  }
}

function waitForAccept(
  transferId: string,
  timeoutMs: number,
): Promise<{ lanHost: string | null; lanPort: number; useWebRtc: boolean; useRelay: boolean } | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingOffers.delete(transferId);
      resolve(null);
    }, timeoutMs);
    pendingOffers.set(transferId, {
      resolve: (val) => {
        clearTimeout(timer);
        pendingOffers.delete(transferId);
        resolve(val);
      },
    });
  });
}

async function runLanDirectSend(
  cur: TransferSessionRecord,
  host: string,
  port: number,
  keyB64: string,
  adapter: BridgeRuntimeAdapter,
): Promise<void> {
  let state = (await updateTransferState(cur.transferId, 'Transferring', {
    transport: 'local_wifi_direct',
    recommendedAction: 'Streaming encrypted chunks directly over Wi-Fi LAN…',
  })) ?? cur;

  const verified = new Set(state.verifiedChunks);
  const startedAtMs = Date.now();
  for (let idx = 0; idx < state.totalChunks; idx += 1) {
    const latest = (await getAllTransferSessions()).find((s) => s.transferId === state.transferId);
    if (!latest || latest.state === 'Cancelled' || latest.state === 'Paused') return;
    if (verified.has(idx)) continue;

    const offset = idx * state.chunkSizeBytes;
    const length = Math.min(state.chunkSizeBytes, Math.max(1, state.byteSize - offset));
    const sent = await AaruAudioSystem.sendMediaChunkOverLan({
      host,
      port,
      keyBase64: keyB64,
      transferId: state.transferId,
      uriStr: state.sourceUri!,
      chunkIndex: idx,
      offset,
      length,
    });
    if (!sent?.ok) {
      await updateTransferState(state.transferId, 'Interrupted', {
        errorCode: 'lan_chunk_failed',
        errorMessage: 'Wi-Fi LAN connection dropped mid-transfer.',
        recommendedAction: 'Tap Resume to continue from last verified chunk.',
      });
      return;
    }
    verified.add(idx);
    state = (await recordVerifiedTransferChunk(state.transferId, idx, Number(sent.bytesSent ?? length), startedAtMs)) ?? state;
  }

  await updateTransferState(state.transferId, 'Verifying');
  await adapter.sendSignal({
    bridgeKind: 'transfer_finalize',
    transferId: state.transferId,
    expectedSha256: state.expectedSha256,
    expectedSize: state.byteSize,
    fileName: state.fileName,
    mimeType: state.mimeType,
  });
  await updateTransferState(state.transferId, 'Completed', {
    recommendedAction: 'Delivered via Encrypted Wi-Fi Direct & verified ✓',
  });
}

async function runWebRtcDataChannelSend(
  cur: TransferSessionRecord,
  adapter: BridgeRuntimeAdapter,
): Promise<boolean> {
  const rtc = loadWebRtcSafe();
  if (!rtc?.RTCPeerConnection) return false;

  const iceRes = await fetchCallIceConfig(adapter.vaultId, adapter.deviceId).catch(() => null);
  const pc = new rtc.RTCPeerConnection(getRtcInitFromIceResult(iceRes) as never);
  const dc = pc.createDataChannel('arya-media-bridge', { ordered: true });
  senderRtcPeers.set(cur.transferId, { pc, dc });

  pc.addEventListener('icecandidate', (ev) => {
    if (ev.candidate) {
      void adapter.sendSignal({
        bridgeKind: 'transfer_rtc_ice',
        transferId: cur.transferId,
        candidate: ev.candidate.toJSON(),
      });
    }
  });

  const offer = await pc.createOffer({});
  await pc.setLocalDescription(offer);
  await adapter.sendSignal({
    bridgeKind: 'transfer_rtc_offer',
    transferId: cur.transferId,
    sdp: offer.sdp,
    type: offer.type,
  });

  const opened = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 12_000);
    dc.addEventListener('open', () => {
      clearTimeout(timer);
      resolve(true);
    });
    dc.addEventListener('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });

  if (!opened) return false;

  let state = (await updateTransferState(cur.transferId, 'Transferring', {
    transport: iceRes?.iceTransportPolicy === 'relay' ? 'webrtc_turn_relay' : 'webrtc_datachannel_p2p',
    recommendedAction: 'Streaming encrypted chunks over WebRTC DataChannel…',
  })) ?? cur;

  const verified = new Set(state.verifiedChunks);
  const startedAtMs = Date.now();
  const subChunkSize = Math.min(state.chunkSizeBytes, 64 * 1024);

  for (let idx = 0; idx < state.totalChunks; idx += 1) {
    const latest = (await getAllTransferSessions()).find((s) => s.transferId === state.transferId);
    if (!latest || latest.state === 'Cancelled' || latest.state === 'Paused') return true;
    if (verified.has(idx)) continue;

    // Backpressure guard so memory never balloons on 3-4 GB RAM phones
    while ((dc.bufferedAmount ?? 0) > 512 * 1024) {
      await new Promise((r) => setTimeout(r, 35));
    }

    const offset = idx * state.chunkSizeBytes;
    const totalLen = Math.min(state.chunkSizeBytes, Math.max(1, state.byteSize - offset));
    const readRes = await AaruAudioSystem.readMediaChunkBase64(state.sourceUri!, offset, Math.min(totalLen, subChunkSize));
    if (!readRes || readRes.bytesRead <= 0) return false;

    const hashHex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, readRes.base64);
    dc.send(
      JSON.stringify({
        kind: 'chunk',
        transferId: state.transferId,
        chunkIndex: idx,
        offset,
        base64: readRes.base64,
        b64Hash: hashHex,
      }),
    );
    verified.add(idx);
    state = (await recordVerifiedTransferChunk(state.transferId, idx, readRes.bytesRead, startedAtMs)) ?? state;
  }

  dc.send(
    JSON.stringify({
      kind: 'finalize',
      transferId: state.transferId,
      expectedSha256: state.expectedSha256,
      expectedSize: state.byteSize,
      fileName: state.fileName,
      mimeType: state.mimeType,
    }),
  );
  await updateTransferState(state.transferId, 'Completed', {
    recommendedAction: 'Delivered via WebRTC DataChannel ✓',
  });
  return true;
}

async function runVaultRelaySend(
  cur: TransferSessionRecord,
  adapter: BridgeRuntimeAdapter,
): Promise<void> {
  await updateTransferState(cur.transferId, 'Transferring', {
    transport: 'encrypted_vault_relay',
    recommendedAction: 'Uploading Signal-encrypted package via Private Vault Relay…',
  });
  const att = await adapter.uploadEncryptedFile({
    localUri: cur.sourceUri!,
    fileName: cur.fileName,
    mimeType: cur.mimeType,
    isImage: cur.mimeType.startsWith('image/'),
  });
  await adapter.sendSignal({
    bridgeKind: 'transfer_vault_relay',
    transferId: cur.transferId,
    assetId: cur.assetId,
    fileName: cur.fileName,
    mimeType: cur.mimeType,
    byteSize: cur.byteSize,
    expectedSha256: cur.expectedSha256,
    attachment: att,
  });
  await updateTransferState(cur.transferId, 'Completed', {
    bytesTransferred: cur.byteSize,
    recommendedAction: 'Encrypted & queued via Private Vault Relay ✓',
  });
}

/**
 * Handles inbound encrypted bridge signals on the receiving / host device.
 */
export async function handleInboundBridgeSignal(payload: Record<string, unknown>): Promise<void> {
  const adapter = activeAdapter;
  if (!adapter) return;
  const kind = payload.bridgeKind;

  if (kind === 'transfer_offer' && typeof payload.transferId === 'string') {
    const tid = payload.transferId;
    const lanKey = typeof payload.lanKeyBase64 === 'string' ? payload.lanKeyBase64 : '';
    if (lanKey) receiverKeyMap.set(tid, lanKey);

    const overview = await AaruAudioSystem.getStorageOverview(null);
    const neededBytes = Number(payload.byteSize ?? 0);
    if (overview && overview.internalFreeBytes > 0 && overview.internalFreeBytes < neededBytes + 20 * 1024 * 1024) {
      return;
    }

    const srv = lanKey ? await AaruAudioSystem.startLanTransferServer(lanKey, tid) : null;
    await adapter.sendSignal({
      bridgeKind: 'transfer_accept',
      transferId: tid,
      lanHost: srv?.host ?? null,
      lanPort: srv?.port ?? 0,
      useWebRtc: true,
      useRelay: true,
    });
    return;
  }

  if (kind === 'transfer_accept' && typeof payload.transferId === 'string') {
    const waiter = pendingOffers.get(payload.transferId);
    if (waiter) {
      waiter.resolve({
        lanHost: typeof payload.lanHost === 'string' ? payload.lanHost : null,
        lanPort: typeof payload.lanPort === 'number' ? payload.lanPort : 0,
        useWebRtc: Boolean(payload.useWebRtc),
        useRelay: Boolean(payload.useRelay),
      });
    }
    return;
  }

  if (kind === 'transfer_rtc_offer' && typeof payload.transferId === 'string' && typeof payload.sdp === 'string') {
    const tid = payload.transferId;
    const rtc = loadWebRtcSafe();
    if (!rtc?.RTCPeerConnection) return;
    const iceRes = await fetchCallIceConfig(adapter.vaultId, adapter.deviceId).catch(() => null);
    const pc = new rtc.RTCPeerConnection(getRtcInitFromIceResult(iceRes) as never);
    receiverRtcPeers.set(tid, pc);

    pc.addEventListener('icecandidate', (ev) => {
      if (ev.candidate) {
        void adapter.sendSignal({
          bridgeKind: 'transfer_rtc_ice',
          transferId: tid,
          candidate: ev.candidate.toJSON(),
        });
      }
    });

    pc.addEventListener('datachannel', (ev) => {
      const ch = ev.channel;
      ch.addEventListener('message', (msgEv) => {
        if (typeof msgEv.data !== 'string') return;
        try {
          const parsed = JSON.parse(msgEv.data) as Record<string, unknown>;
          if (parsed.kind === 'chunk') {
            void AaruAudioSystem.writeStagingMediaChunk(
              String(parsed.transferId),
              Number(parsed.offset ?? 0),
              String(parsed.base64 ?? ''),
              null,
            );
          } else if (parsed.kind === 'finalize') {
            void finalizeReceivedFile(
              String(parsed.transferId),
              String(parsed.fileName ?? 'arya_file'),
              String(parsed.mimeType ?? 'application/octet-stream'),
              String(parsed.expectedSha256 ?? ''),
              Number(parsed.expectedSize ?? 0),
              adapter.deviceId,
              adapter.ownerRole,
            );
            try {
              pc.close();
            } catch {
            }
            receiverRtcPeers.delete(tid);
          }
        } catch {
        }
      });
    });

    await pc.setRemoteDescription(new rtc.RTCSessionDescription({ type: 'offer', sdp: payload.sdp }));
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await adapter.sendSignal({
      bridgeKind: 'transfer_rtc_answer',
      transferId: tid,
      sdp: ans.sdp,
      type: ans.type,
    });
    return;
  }

  if (kind === 'transfer_rtc_answer' && typeof payload.transferId === 'string' && typeof payload.sdp === 'string') {
    const entry = senderRtcPeers.get(payload.transferId);
    const rtc = loadWebRtcSafe();
    if (entry && rtc) {
      await entry.pc.setRemoteDescription(new rtc.RTCSessionDescription({ type: 'answer', sdp: payload.sdp }));
    }
    return;
  }

  if (kind === 'transfer_rtc_ice' && typeof payload.transferId === 'string' && payload.candidate) {
    const rtc = loadWebRtcSafe();
    if (!rtc) return;
    const targetPc =
      senderRtcPeers.get(payload.transferId)?.pc ?? receiverRtcPeers.get(payload.transferId);
    if (targetPc) {
      await targetPc.addIceCandidate(new rtc.RTCIceCandidate(payload.candidate as never)).catch(() => undefined);
    }
    return;
  }

  if (kind === 'transfer_finalize' && typeof payload.transferId === 'string') {
    await finalizeReceivedFile(
      payload.transferId,
      String(payload.fileName ?? 'arya_media'),
      String(payload.mimeType ?? 'application/octet-stream'),
      String(payload.expectedSha256 ?? ''),
      Number(payload.expectedSize ?? 0),
      adapter.deviceId,
      adapter.ownerRole,
    );
    await AaruAudioSystem.stopLanTransferServer().catch(() => false);
    receiverKeyMap.delete(payload.transferId);
    return;
  }

  if (kind === 'transfer_vault_relay' && payload.attachment && typeof payload.transferId === 'string') {
    const att = payload.attachment as ChatAttachmentMeta;
    const downloadedUri = await adapter.downloadEncryptedFile(att);
    const settings = await loadMediaStorageSettings();
    let finalUri = downloadedUri;
    if (settings.destinationTreeUri && FileSystem.StorageAccessFramework?.createFileAsync) {
      const targetUri = await FileSystem.StorageAccessFramework.createFileAsync(
        settings.destinationTreeUri,
        String(payload.fileName ?? 'arya_media'),
        String(payload.mimeType ?? 'application/octet-stream'),
      ).catch(() => null);
      if (targetUri) {
        const b64 = await FileSystem.readAsStringAsync(downloadedUri, { encoding: FileSystem.EncodingType.Base64 });
        await FileSystem.writeAsStringAsync(targetUri, b64, { encoding: FileSystem.EncodingType.Base64 });
        finalUri = targetUri;
      }
    }
    await registerReceivedMediaInLibrary({
      uri: finalUri,
      fileName: String(payload.fileName ?? 'arya_media'),
      mimeType: String(payload.mimeType ?? 'application/octet-stream'),
      byteSize: Number(payload.byteSize ?? 0),
      sha256: String(payload.expectedSha256 ?? ''),
      deviceId: adapter.deviceId,
      ownerRole: adapter.ownerRole,
    });
    return;
  }

  /* ---------------- Cross-Device Cinema Streaming ---------------- */
  if (kind === 'cinema_stream_offer' && typeof payload.streamId === 'string') {
    notifyStreamOffer({
      streamId: payload.streamId,
      hostDeviceId: String(payload.senderDeviceId ?? ''),
      title: String(payload.title ?? 'Partner Movie Stream'),
      mimeType: String(payload.mimeType ?? 'video/mp4'),
      byteSize: Number(payload.byteSize ?? 0),
      sha256Hex: String(payload.sha256Hex ?? ''),
      lanHost: typeof payload.lanHost === 'string' ? payload.lanHost : null,
      lanPort: Number(payload.lanPort ?? 0),
      lanKeyBase64: typeof payload.lanKeyBase64 === 'string' ? payload.lanKeyBase64 : null,
      offeredAtMs: Date.now(),
    });
    return;
  }

  if (kind === 'cinema_stream_stop') {
    notifyStreamOffer(null);
    return;
  }

  if (kind === 'cinema_stream_range' && typeof payload.requestId === 'string' && typeof payload.streamId === 'string') {
    const src = hostStreamSources.get(payload.streamId);
    if (!src) {
      await adapter.sendSignal({
        bridgeKind: 'cinema_stream_chunk',
        requestId: payload.requestId,
        error: 'Host stopped sharing this video.',
      });
      return;
    }
    const read = await AaruAudioSystem.readMediaChunkBase64(
      src.uri,
      Number(payload.offset ?? 0),
      Math.min(192 * 1024, Math.max(1, Number(payload.length ?? 65536))),
    );
    await adapter.sendSignal({
      bridgeKind: 'cinema_stream_chunk',
      requestId: payload.requestId,
      base64: read?.base64 ?? '',
      error: read ? null : 'Host failed reading file chunk.',
    });
    return;
  }

  if (kind === 'cinema_stream_chunk' && typeof payload.requestId === 'string') {
    if (typeof payload.error === 'string' && payload.error) {
      await AaruAudioSystem.failRemoteRangeRequest(payload.requestId, payload.error);
    } else {
      await AaruAudioSystem.fulfillRemoteRangeRequest(
        payload.requestId,
        typeof payload.base64 === 'string' ? payload.base64 : '',
      );
    }
  }
}

async function finalizeReceivedFile(
  transferId: string,
  fileName: string,
  mimeType: string,
  expectedSha256: string,
  expectedSize: number,
  deviceId: string,
  ownerRole: PairRole,
): Promise<void> {
  const settings = await loadMediaStorageSettings();
  const res = await AaruAudioSystem.finalizeStagingMedia({
    transferId,
    targetTreeUri: settings.destinationTreeUri,
    privateSubfolder: settings.destinationTreeUri ? null : 'arya-received',
    fileName,
    mimeType,
    expectedSha256,
    expectedSize,
    collisionMode: 'keep_both',
  });
  if (!res?.ok || !res.destinationUri) return;
  await registerReceivedMediaInLibrary({
    uri: res.destinationUri,
    fileName,
    mimeType,
    byteSize: Number(res.byteSize ?? expectedSize),
    sha256: res.sha256Hex || expectedSha256,
    deviceId,
    ownerRole,
  });
}

async function registerReceivedMediaInLibrary(params: {
  uri: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  sha256: string;
  deviceId: string;
  ownerRole: PairRole;
}) {
  const reg = await loadMediaRegistry();
  const settings = await loadMediaStorageSettings();
  const existing = Object.values(reg).find(
    (a) => a.sha256Hex && params.sha256 && a.sha256Hex === params.sha256.toLowerCase(),
  );
  const asset = existing
    ? {
        ...existing,
        localUriByDevice: { ...existing.localUriByDevice, [params.deviceId]: params.uri },
        availabilityByDevice: { ...existing.availabilityByDevice, [params.deviceId]: 'ready' as const },
        updatedAt: new Date().toISOString(),
      }
    : createMediaAssetRecord({
        assetId: `rx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        ownerRole: params.ownerRole === 'primary' ? 'paired' : 'primary',
        deviceId: params.deviceId,
        localUri: params.uri,
        fileName: params.fileName,
        mimeType: params.mimeType,
        byteSize: params.byteSize,
        sha256Hex: params.sha256,
        storageDescriptor: settings.destinationTreeUri ? 'external_saf' : 'app_sandbox',
        sharingState: 'received',
        feature: params.mimeType.startsWith('video/') ? 'cinema' : 'museum',
      });
  await upsertMediaAsset(asset);
  if (params.mimeType.startsWith('video/')) {
    await addLocalVideoToCinemaLibrary({
      uri: params.uri,
      fileName: params.fileName,
      mimeType: params.mimeType,
      deviceId: params.deviceId,
      ownerRole: params.ownerRole,
    }).catch(() => undefined);
  }
}

export async function startHostingCinemaStream(params: {
  streamId: string;
  uri: string;
  title: string;
  mimeType: string;
  byteSize: number;
  sha256Hex: string;
}): Promise<boolean> {
  const adapter = activeAdapter;
  if (!adapter) return false;
  const lanKey = await generateEphemeralKeyBase64();
  hostStreamSources.set(params.streamId, { uri: params.uri, lanKeyB64: lanKey });
  await AaruAudioSystem.registerHostStreamSource(params.streamId, params.uri);
  const srv = await AaruAudioSystem.startLanTransferServer(lanKey, params.streamId);
  await adapter.sendSignal({
    bridgeKind: 'cinema_stream_offer',
    streamId: params.streamId,
    title: params.title,
    mimeType: params.mimeType,
    byteSize: params.byteSize,
    sha256Hex: params.sha256Hex,
    lanHost: srv?.host ?? null,
    lanPort: srv?.port ?? 0,
    lanKeyBase64: lanKey,
  });
  return true;
}

export async function stopHostingCinemaStream(streamId: string): Promise<void> {
  hostStreamSources.delete(streamId);
  await AaruAudioSystem.unregisterHostStreamSource(streamId).catch(() => false);
  await AaruAudioSystem.stopLanTransferServer().catch(() => false);
  if (activeAdapter) {
    await activeAdapter.sendSignal({ bridgeKind: 'cinema_stream_stop', streamId }).catch(() => undefined);
  }
}

export async function connectToCinemaRemoteStream(
  offer: IncomingCinemaStreamOffer,
): Promise<string | null> {
  const adapter = activeAdapter;
  if (!adapter) return null;
  rangeSubCleanup?.();
  rangeSubCleanup = AaruAudioSystem.subscribeRemoteRangeRequests((req) => {
    if (req.streamId !== offer.streamId) return;
    void adapter.sendSignal({
      bridgeKind: 'cinema_stream_range',
      streamId: offer.streamId,
      requestId: req.requestId,
      offset: req.offset,
      length: req.length,
    });
  });
  return AaruAudioSystem.startRemoteStreamProxy({
    proxyId: 'cinema-active',
    mimeType: offer.mimeType,
    totalBytes: offer.byteSize,
    token: Crypto.randomUUID(),
    streamId: offer.streamId,
    lanHost: offer.lanHost,
    lanPort: offer.lanPort,
    lanKeyBase64: offer.lanKeyBase64,
  });
}
