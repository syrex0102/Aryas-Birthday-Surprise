/**
 * Live Multi-Transport Coordinator for Arya Media Bridge & Private Cinema Streaming.
 *
 * Designed for BOTH same-Wi-Fi LAN and long-distance internet/mobile connections:
 * 1. Local Wi-Fi Direct TCP (`AaruAudioSystem` AES-256-GCM + HMAC) when reachable on same LAN.
 * 2. WebRTC `RTCDataChannel` P2P -> automatic TURN Relay fallback (`forceRelay: true`)
 *    with out-of-order ICE candidate buffering, bounded 48 KB SCTP slicing, SHA-256
 *    payload verification, and explicit receiver finalization acknowledgement.
 * 3. Encrypted Vault Relay fallback for <= 45 MB files when direct/TURN P2P fails.
 * 4. Cross-Device Private Cinema live range proxy using WebRTC DataChannel first
 *    and Signal range fallback (`<= 112 KB` chunks) + active stream probe discovery.
 *
 * Zero whole-file RAM allocation: all reads/writes stream in bounded chunks (`<= 512 KB`).
 */
import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { fetchCallIceConfig } from '@/modules/private-vault/VaultSyncService';
import { buildRtcConfiguration } from '@/services/calls/callHelpers';
import { addLocalVideoToCinemaLibrary } from '@/services/cinema/cinemaLibraryStore';
import {
  createMediaAssetRecord,
  loadMediaRegistry,
  loadMediaStorageSettings,
  upsertMediaAsset,
} from '@/services/media/sharedMediaManager';
import {
  completeIncomingTransferSession,
  getAllTransferSessions,
  recordIncomingTransferProgress,
  recordVerifiedTransferChunk,
  updateTransferState,
  upsertIncomingTransferSession,
} from '@/services/transfer/aryaMediaBridge';
import { sliceByteRanges, type TransferSessionRecord } from '@/services/transfer/transferProtocol';
import type { ChatAttachmentMeta, PairRole } from '@/services/sync/privateSpaceModel';

type WebRtcRuntime = typeof import('react-native-webrtc');
type PeerConnectionInstance = InstanceType<WebRtcRuntime['RTCPeerConnection']>;
type DataChannelInstance = ReturnType<PeerConnectionInstance['createDataChannel']>;

const WEBRTC_SLICE_BYTES = 48 * 1024;
const VAULT_RELAY_MAX_BYTES = 45 * 1024 * 1024;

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

interface HostStreamMeta {
  streamId: string;
  uri: string;
  title: string;
  mimeType: string;
  byteSize: number;
  sha256Hex: string;
  lanHost: string | null;
  lanPort: number;
  lanKeyBase64: string | null;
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
const pendingFinalizeAcks = new Map<string, (res: { ok: boolean; error?: string }) => void>();
const pendingIceCandidates = new Map<string, unknown[]>();
const senderRtcPeers = new Map<string, { pc: PeerConnectionInstance; dc: DataChannelInstance | null }>();
const receiverRtcPeers = new Map<string, PeerConnectionInstance>();
const receiverKeyMap = new Map<string, string>();
const receiveStartMs = new Map<string, number>();

const hostStreamSources = new Map<string, HostStreamMeta>();
const hostStreamPeers = new Map<string, { pc: PeerConnectionInstance; dc: DataChannelInstance | null }>();
let viewerStreamPeer: { streamId: string; pc: PeerConnectionInstance; dc: DataChannelInstance | null } | null = null;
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
    closeViewerStreamPeer();
  }
}

function getRtcInitFromIceResult(
  iceRes: Awaited<ReturnType<typeof fetchCallIceConfig>> | null,
  forceRelay = false,
) {
  const servers = iceRes?.iceServers?.length
    ? iceRes.iceServers
    : [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  return buildRtcConfiguration(servers, { forceRelay });
}

async function addOrBufferIceCandidate(
  iceKey: string,
  pc: PeerConnectionInstance | undefined,
  candidate: unknown,
  rtc: WebRtcRuntime,
): Promise<void> {
  if (!candidate) return;
  if (!pc || !pc.remoteDescription) {
    const queue = pendingIceCandidates.get(iceKey) ?? [];
    queue.push(candidate);
    pendingIceCandidates.set(iceKey, queue);
    return;
  }
  await pc.addIceCandidate(new rtc.RTCIceCandidate(candidate as never)).catch(() => undefined);
}

async function flushBufferedIceCandidates(
  iceKey: string,
  pc: PeerConnectionInstance,
  rtc: WebRtcRuntime,
): Promise<void> {
  const queue = pendingIceCandidates.get(iceKey);
  if (!queue || queue.length === 0) return;
  pendingIceCandidates.delete(iceKey);
  for (const cand of queue) {
    await pc.addIceCandidate(new rtc.RTCIceCandidate(cand as never)).catch(() => undefined);
  }
}

function closeViewerStreamPeer() {
  if (!viewerStreamPeer) return;
  try {
    viewerStreamPeer.dc?.close();
    viewerStreamPeer.pc.close();
  } catch {
  }
  pendingIceCandidates.delete(`stream:${viewerStreamPeer.streamId}:viewer`);
  viewerStreamPeer = null;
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

    const settings = await loadMediaStorageSettings();
    const wifiIp = await AaruAudioSystem.getLocalWifiIpAddress();
    if (settings.wifiOnlyTransfers && !wifiIp) {
      await updateTransferState(tid, 'WaitingForNetwork', {
        errorCode: 'wifi_only',
        errorMessage: 'Wi-Fi Only Transfers is turned on.',
        recommendedAction: 'Connect to Wi-Fi or switch off "Wi-Fi Only Transfers" in Media Bridge.',
      });
      return;
    }

    cur = (await updateTransferState(tid, 'Negotiating')) ?? cur;
    const lanKeyB64 = await generateEphemeralKeyBase64();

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

    const acceptInfo = await waitForAccept(tid, 20_000);
    if (!acceptInfo) {
      if (cur.byteSize <= VAULT_RELAY_MAX_BYTES) {
        await runVaultRelaySend(cur, adapter);
        return;
      }
      await updateTransferState(tid, 'WaitingForNetwork', {
        errorCode: 'partner_unreachable',
        errorMessage: 'Partner app did not answer live transfer negotiation.',
        recommendedAction: 'Ask partner to open the app on either Wi-Fi or mobile data, then tap Resume.',
      });
      return;
    }

    // 1. Try Local Wi-Fi Direct TCP Socket (AES-256-GCM + HMAC) when both phones are on same Wi-Fi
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

    // 2. Try Long-Distance WebRTC DataChannel (direct P2P -> automatic TURN relay retry)
    if (acceptInfo.useWebRtc) {
      const rtcRes = await runWebRtcDataChannelSend(cur, adapter);
      if (rtcRes.completed) return;
      if (rtcRes.fatalError) {
        await updateTransferState(tid, 'Interrupted', {
          errorCode: 'webrtc_transfer_interrupted',
          errorMessage: rtcRes.fatalError,
          recommendedAction: 'Tap Resume to continue from last verified chunk.',
        });
        return;
      }
    }

    // 3. Encrypted Vault Relay fallback (<= 45 MB)
    if (cur.byteSize <= VAULT_RELAY_MAX_BYTES) {
      await runVaultRelaySend(cur, adapter);
      return;
    }

    await updateTransferState(tid, 'WaitingForNetwork', {
      errorCode: 'no_direct_route',
      errorMessage:
        'Long-distance WebRTC P2P could not punch through both mobile networks (TURN relay required for restrictive carrier NAT).',
      recommendedAction: 'Try with one phone on home Wi-Fi or configure TURN relay secrets, then tap Resume.',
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
    pendingIceCandidates.delete(`tx:${tid}:sender`);
    pendingFinalizeAcks.delete(tid);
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

function waitForFinalizeAck(
  transferId: string,
  timeoutMs: number,
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingFinalizeAcks.delete(transferId);
      resolve({ ok: false, error: 'Timed out waiting for partner SHA-256 verification.' });
    }, timeoutMs);
    pendingFinalizeAcks.set(transferId, (res) => {
      clearTimeout(timer);
      pendingFinalizeAcks.delete(transferId);
      resolve(res);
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
  const ackPromise = waitForFinalizeAck(state.transferId, 30_000);
  await adapter.sendSignal({
    bridgeKind: 'transfer_finalize',
    transferId: state.transferId,
    expectedSha256: state.expectedSha256,
    expectedSize: state.byteSize,
    fileName: state.fileName,
    mimeType: state.mimeType,
  });
  const ack = await ackPromise;
  if (!ack.ok) {
    await updateTransferState(state.transferId, 'Interrupted', {
      errorCode: 'finalize_unconfirmed',
      errorMessage: ack.error || 'Partner could not confirm final file verification.',
      recommendedAction: 'Tap Resume to re-verify.',
    });
    return;
  }
  await updateTransferState(state.transferId, 'Completed', {
    recommendedAction: 'Delivered via Encrypted Wi-Fi Direct & verified ✓',
  });
}

async function openSenderWebRtcChannel(params: {
  transferId: string;
  iceRes: Awaited<ReturnType<typeof fetchCallIceConfig>> | null;
  forceRelay: boolean;
  adapter: BridgeRuntimeAdapter;
  rtc: WebRtcRuntime;
}): Promise<{ pc: PeerConnectionInstance; dc: DataChannelInstance } | null> {
  const { transferId, iceRes, forceRelay, adapter, rtc } = params;
  pendingIceCandidates.delete(`tx:${transferId}:sender`);
  const prev = senderRtcPeers.get(transferId);
  if (prev) {
    try {
      prev.dc?.close();
      prev.pc.close();
    } catch {
    }
    senderRtcPeers.delete(transferId);
  }

  const pc = new rtc.RTCPeerConnection(getRtcInitFromIceResult(iceRes, forceRelay) as never);
  const dc = pc.createDataChannel('arya-media-bridge', { ordered: true });
  senderRtcPeers.set(transferId, { pc, dc });

  pc.addEventListener('icecandidate', (ev) => {
    if (ev.candidate) {
      void adapter.sendSignal({
        bridgeKind: 'transfer_rtc_ice',
        transferId,
        targetSide: 'receiver',
        candidate: ev.candidate.toJSON(),
      });
    }
  });

  dc.addEventListener('message', (msgEv) => {
    if (typeof msgEv.data !== 'string') return;
    try {
      const parsed = JSON.parse(msgEv.data) as Record<string, unknown>;
      if (parsed.kind === 'finalize_ack' && typeof parsed.transferId === 'string') {
        const cb = pendingFinalizeAcks.get(parsed.transferId);
        if (cb) {
          cb({
            ok: Boolean(parsed.ok),
            error: typeof parsed.error === 'string' ? parsed.error : undefined,
          });
        }
      }
    } catch {
    }
  });

  const offer = await pc.createOffer({});
  await pc.setLocalDescription(offer);
  await adapter.sendSignal({
    bridgeKind: 'transfer_rtc_offer',
    transferId,
    sdp: offer.sdp,
    type: offer.type,
    forceRelay,
  });

  const opened = await new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), 14_000);
    dc.addEventListener('open', () => {
      clearTimeout(timer);
      resolve(true);
    });
    dc.addEventListener('error', () => {
      clearTimeout(timer);
      resolve(false);
    });
  });

  if (!opened) {
    try {
      dc.close();
      pc.close();
    } catch {
    }
    senderRtcPeers.delete(transferId);
    return null;
  }
  return { pc, dc };
}

async function runWebRtcDataChannelSend(
  cur: TransferSessionRecord,
  adapter: BridgeRuntimeAdapter,
): Promise<{ completed: boolean; fatalError?: string }> {
  const rtc = loadWebRtcSafe();
  if (!rtc?.RTCPeerConnection) return { completed: false };

  const iceRes = await fetchCallIceConfig(adapter.vaultId, adapter.deviceId).catch(() => null);
  let forceRelayUsed = iceRes?.iceTransportPolicy === 'relay';
  let conn = await openSenderWebRtcChannel({
    transferId: cur.transferId,
    iceRes,
    forceRelay: forceRelayUsed,
    adapter,
    rtc,
  });

  // If direct ICE failed across cellular/carrier NAT and TURN is configured, retry forced TURN relay
  if (!conn && !forceRelayUsed && iceRes?.turnConfigured) {
    forceRelayUsed = true;
    conn = await openSenderWebRtcChannel({
      transferId: cur.transferId,
      iceRes,
      forceRelay: true,
      adapter,
      rtc,
    });
  }

  if (!conn) return { completed: false };
  const { dc } = conn;

  let state = (await updateTransferState(cur.transferId, 'Transferring', {
    transport: forceRelayUsed ? 'webrtc_turn_relay' : 'webrtc_datachannel_p2p',
    recommendedAction: forceRelayUsed
      ? 'Streaming encrypted chunks via TURN Relay…'
      : 'Streaming encrypted chunks directly over Internet P2P…',
  })) ?? cur;

  const verified = new Set(state.verifiedChunks);
  const startedAtMs = Date.now();

  for (let idx = 0; idx < state.totalChunks; idx += 1) {
    const latest = (await getAllTransferSessions()).find((s) => s.transferId === state.transferId);
    if (!latest || latest.state === 'Cancelled' || latest.state === 'Paused') {
      return { completed: true };
    }
    if (verified.has(idx)) continue;

    if (dc.readyState !== 'open') {
      return { completed: false, fatalError: 'Peer connection closed during WebRTC transfer.' };
    }

    const chunkOffset = idx * state.chunkSizeBytes;
    const totalLen = Math.min(state.chunkSizeBytes, Math.max(1, state.byteSize - chunkOffset));
    const slices = sliceByteRanges(chunkOffset, totalLen, WEBRTC_SLICE_BYTES);
    let bytesWrittenThisChunk = 0;

    for (const s of slices) {
      let waitLoops = 0;
      while ((dc.bufferedAmount ?? 0) > 384 * 1024) {
        if (dc.readyState !== 'open' || waitLoops++ > 300) {
          return { completed: false, fatalError: 'WebRTC backpressure stalled during upload.' };
        }
        await new Promise((r) => setTimeout(r, 30));
      }
      const readRes = await AaruAudioSystem.readMediaChunkBase64(state.sourceUri!, s.offset, s.length);
      if (!readRes || readRes.bytesRead <= 0) {
        return { completed: false, fatalError: `Failed reading source bytes at offset ${s.offset}.` };
      }
      const hashHex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, readRes.base64);
      dc.send(
        JSON.stringify({
          kind: 'chunk',
          transferId: state.transferId,
          offset: s.offset,
          base64: readRes.base64,
          b64Hash: hashHex,
        }),
      );
      bytesWrittenThisChunk += readRes.bytesRead;
    }

    verified.add(idx);
    state = (await recordVerifiedTransferChunk(state.transferId, idx, bytesWrittenThisChunk, startedAtMs)) ?? state;
  }

  let flushLoops = 0;
  while ((dc.bufferedAmount ?? 0) > 0 && flushLoops++ < 400 && dc.readyState === 'open') {
    await new Promise((r) => setTimeout(r, 35));
  }

  await updateTransferState(state.transferId, 'Verifying');
  const ackPromise = waitForFinalizeAck(state.transferId, 30_000);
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

  const ack = await ackPromise;
  if (!ack.ok) {
    return {
      completed: false,
      fatalError: ack.error || 'Partner could not verify final SHA-256 checksum.',
    };
  }

  await updateTransferState(state.transferId, 'Completed', {
    recommendedAction: forceRelayUsed
      ? 'Delivered via TURN Relay & SHA-256 Verified ✓'
      : 'Delivered via Internet P2P (WebRTC) & SHA-256 Verified ✓',
  });
  return { completed: true };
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

    receiveStartMs.set(tid, Date.now());
    await upsertIncomingTransferSession({
      transferId: tid,
      assetId: String(payload.assetId ?? tid),
      senderDeviceId: String(payload.senderDeviceId ?? 'partner'),
      recipientDeviceId: adapter.deviceId,
      fileName: String(payload.fileName ?? 'arya_media'),
      mimeType: String(payload.mimeType ?? 'application/octet-stream'),
      byteSize: neededBytes,
      expectedSha256: String(payload.expectedSha256 ?? ''),
      chunkSizeBytes: Number(payload.chunkSizeBytes ?? 256 * 1024),
      totalChunks: Number(payload.totalChunks ?? 1),
      transport: payload.senderWifiIp ? 'local_wifi_direct' : 'webrtc_datachannel_p2p',
    });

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

    const stalePc = receiverRtcPeers.get(tid);
    if (stalePc) {
      try {
        stalePc.close();
      } catch {
      }
      receiverRtcPeers.delete(tid);
    }

    const iceRes = await fetchCallIceConfig(adapter.vaultId, adapter.deviceId).catch(() => null);
    const forceRelay = Boolean(payload.forceRelay) || iceRes?.iceTransportPolicy === 'relay';
    const pc = new rtc.RTCPeerConnection(getRtcInitFromIceResult(iceRes, forceRelay) as never);
    receiverRtcPeers.set(tid, pc);

    await upsertIncomingTransferSession({
      transferId: tid,
      assetId: tid,
      senderDeviceId: String(payload.senderDeviceId ?? 'partner'),
      recipientDeviceId: adapter.deviceId,
      fileName: 'Receiving Media',
      mimeType: 'application/octet-stream',
      byteSize: 0,
      expectedSha256: '',
      chunkSizeBytes: 256 * 1024,
      totalChunks: 1,
      transport: forceRelay ? 'webrtc_turn_relay' : 'webrtc_datachannel_p2p',
    });

    pc.addEventListener('icecandidate', (ev) => {
      if (ev.candidate) {
        void adapter.sendSignal({
          bridgeKind: 'transfer_rtc_ice',
          transferId: tid,
          targetSide: 'sender',
          candidate: ev.candidate.toJSON(),
        });
      }
    });

    pc.addEventListener('datachannel', (ev) => {
      const ch = ev.channel;
      let writeChain: Promise<void> = Promise.resolve();
      ch.addEventListener('message', (msgEv) => {
        if (typeof msgEv.data !== 'string') return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(msgEv.data) as Record<string, unknown>;
        } catch {
          return;
        }
        writeChain = writeChain.then(async () => {
          if (parsed.kind === 'chunk' && typeof parsed.base64 === 'string') {
            if (typeof parsed.b64Hash === 'string' && parsed.b64Hash.length === 64) {
              const actual = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, parsed.base64);
              if (actual.toLowerCase() !== parsed.b64Hash.toLowerCase()) {
                return;
              }
            }
            const writeRes = await AaruAudioSystem.writeStagingMediaChunk(
              String(parsed.transferId),
              Number(parsed.offset ?? 0),
              parsed.base64,
              null,
            );
            const written = Number(writeRes?.bytesWritten ?? 0);
            if (written > 0) {
              await recordIncomingTransferProgress(
                String(parsed.transferId),
                written,
                receiveStartMs.get(String(parsed.transferId)) ?? Date.now(),
              );
            }
          } else if (parsed.kind === 'finalize') {
            const fin = await finalizeReceivedFile(
              String(parsed.transferId),
              String(parsed.fileName ?? 'arya_file'),
              String(parsed.mimeType ?? 'application/octet-stream'),
              String(parsed.expectedSha256 ?? ''),
              Number(parsed.expectedSize ?? 0),
              adapter.deviceId,
              adapter.ownerRole,
            );
            const ackMsg = {
              kind: 'finalize_ack',
              transferId: String(parsed.transferId),
              ok: fin.ok,
              error: fin.error,
            };
            try {
              if (ch.readyState === 'open') ch.send(JSON.stringify(ackMsg));
            } catch {
            }
            await adapter.sendSignal({ bridgeKind: 'transfer_finalize_ack', ...ackMsg }).catch(() => undefined);
            setTimeout(() => {
              try {
                pc.close();
              } catch {
              }
              receiverRtcPeers.delete(tid);
            }, 600);
          }
        });
      });
    });

    await pc.setRemoteDescription(new rtc.RTCSessionDescription({ type: 'offer', sdp: payload.sdp }));
    await flushBufferedIceCandidates(`tx:${tid}:receiver`, pc, rtc);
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
      await flushBufferedIceCandidates(`tx:${payload.transferId}:sender`, entry.pc, rtc);
    }
    return;
  }

  if (kind === 'transfer_rtc_ice' && typeof payload.transferId === 'string' && payload.candidate) {
    const rtc = loadWebRtcSafe();
    if (!rtc) return;
    const isSenderTarget = payload.targetSide === 'sender';
    const pc = isSenderTarget
      ? senderRtcPeers.get(payload.transferId)?.pc
      : receiverRtcPeers.get(payload.transferId) ?? senderRtcPeers.get(payload.transferId)?.pc;
    const key = isSenderTarget ? `tx:${payload.transferId}:sender` : `tx:${payload.transferId}:receiver`;
    await addOrBufferIceCandidate(key, pc, payload.candidate, rtc);
    return;
  }

  if (kind === 'transfer_finalize' && typeof payload.transferId === 'string') {
    const fin = await finalizeReceivedFile(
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
    await adapter.sendSignal({
      bridgeKind: 'transfer_finalize_ack',
      transferId: payload.transferId,
      ok: fin.ok,
      error: fin.error,
    });
    return;
  }

  if (kind === 'transfer_finalize_ack' && typeof payload.transferId === 'string') {
    const cb = pendingFinalizeAcks.get(payload.transferId);
    if (cb) {
      cb({ ok: Boolean(payload.ok), error: typeof payload.error === 'string' ? payload.error : undefined });
    }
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
    await completeIncomingTransferSession({
      transferId: payload.transferId,
      finalUri,
      byteSize: Number(payload.byteSize ?? 0),
      sha256Hex: String(payload.expectedSha256 ?? ''),
    });
    return;
  }

  /* ---------------- Cross-Device Long-Distance Cinema Streaming ---------------- */
  if (kind === 'cinema_stream_probe') {
    for (const meta of hostStreamSources.values()) {
      await adapter.sendSignal({
        bridgeKind: 'cinema_stream_offer',
        streamId: meta.streamId,
        title: meta.title,
        mimeType: meta.mimeType,
        byteSize: meta.byteSize,
        sha256Hex: meta.sha256Hex,
        lanHost: meta.lanHost,
        lanPort: meta.lanPort,
        lanKeyBase64: meta.lanKeyBase64,
      });
    }
    return;
  }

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
    closeViewerStreamPeer();
    return;
  }

  if (kind === 'cinema_stream_rtc_offer' && typeof payload.streamId === 'string' && typeof payload.sdp === 'string') {
    const sid = payload.streamId;
    const src = hostStreamSources.get(sid);
    const rtc = loadWebRtcSafe();
    if (!src || !rtc?.RTCPeerConnection) return;

    const prev = hostStreamPeers.get(sid);
    if (prev) {
      try {
        prev.dc?.close();
        prev.pc.close();
      } catch {
      }
      hostStreamPeers.delete(sid);
    }

    const iceRes = await fetchCallIceConfig(adapter.vaultId, adapter.deviceId).catch(() => null);
    const forceRelay = Boolean(payload.forceRelay) || iceRes?.iceTransportPolicy === 'relay';
    const pc = new rtc.RTCPeerConnection(getRtcInitFromIceResult(iceRes, forceRelay) as never);
    hostStreamPeers.set(sid, { pc, dc: null });

    pc.addEventListener('icecandidate', (ev) => {
      if (ev.candidate) {
        void adapter.sendSignal({
          bridgeKind: 'cinema_stream_rtc_ice',
          streamId: sid,
          targetSide: 'viewer',
          candidate: ev.candidate.toJSON(),
        });
      }
    });

    pc.addEventListener('datachannel', (ev) => {
      const ch = ev.channel;
      hostStreamPeers.set(sid, { pc, dc: ch });
      ch.addEventListener('message', (msgEv) => {
        if (typeof msgEv.data !== 'string') return;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(msgEv.data) as Record<string, unknown>;
        } catch {
          return;
        }
        if (parsed.kind !== 'range_req' || typeof parsed.requestId !== 'string') return;
        const reqOffset = Number(parsed.offset ?? 0);
        const reqLen = Math.min(112 * 1024, Math.max(1, Number(parsed.length ?? 65536)));
        void (async () => {
          const read = await AaruAudioSystem.readMediaChunkBase64(src.uri, reqOffset, reqLen);
          const payloadStr = JSON.stringify({
            kind: 'range_res',
            requestId: parsed.requestId,
            base64: read?.base64 ?? '',
            error: read ? null : 'Host failed reading range chunk.',
          });
          if (ch.readyState === 'open') {
            ch.send(payloadStr);
          }
        })();
      });
    });

    await pc.setRemoteDescription(new rtc.RTCSessionDescription({ type: 'offer', sdp: payload.sdp }));
    await flushBufferedIceCandidates(`stream:${sid}:host`, pc, rtc);
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    await adapter.sendSignal({
      bridgeKind: 'cinema_stream_rtc_answer',
      streamId: sid,
      sdp: ans.sdp,
      type: ans.type,
    });
    return;
  }

  if (kind === 'cinema_stream_rtc_answer' && typeof payload.streamId === 'string' && typeof payload.sdp === 'string') {
    const rtc = loadWebRtcSafe();
    if (rtc && viewerStreamPeer && viewerStreamPeer.streamId === payload.streamId) {
      await viewerStreamPeer.pc.setRemoteDescription(
        new rtc.RTCSessionDescription({ type: 'answer', sdp: payload.sdp }),
      );
      await flushBufferedIceCandidates(`stream:${payload.streamId}:viewer`, viewerStreamPeer.pc, rtc);
    }
    return;
  }

  if (kind === 'cinema_stream_rtc_ice' && typeof payload.streamId === 'string' && payload.candidate) {
    const rtc = loadWebRtcSafe();
    if (!rtc) return;
    const isViewerTarget = payload.targetSide === 'viewer';
    const pc = isViewerTarget ? viewerStreamPeer?.pc : hostStreamPeers.get(payload.streamId)?.pc;
    const key = isViewerTarget ? `stream:${payload.streamId}:viewer` : `stream:${payload.streamId}:host`;
    await addOrBufferIceCandidate(key, pc, payload.candidate, rtc);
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
      Math.min(112 * 1024, Math.max(1, Number(payload.length ?? 65536))),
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
): Promise<{ ok: boolean; error?: string }> {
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
  if (!res?.ok || !res.destinationUri) {
    const err = res?.error || 'SHA-256 verification or file write failed on receiver.';
    await updateTransferState(transferId, 'Interrupted', {
      errorCode: 'finalize_failed',
      errorMessage: err,
      recommendedAction: 'Tap Resume on sender to recover.',
    });
    return { ok: false, error: err };
  }
  const resolvedSize = Number(res.byteSize ?? expectedSize);
  const resolvedSha = res.sha256Hex || expectedSha256;
  await registerReceivedMediaInLibrary({
    uri: res.destinationUri,
    fileName,
    mimeType,
    byteSize: resolvedSize,
    sha256: resolvedSha,
    deviceId,
    ownerRole,
  });
  await completeIncomingTransferSession({
    transferId,
    finalUri: res.destinationUri,
    byteSize: resolvedSize,
    sha256Hex: resolvedSha,
  });
  return { ok: true };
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

export async function requestActiveCinemaStreamOffer(): Promise<void> {
  if (!activeAdapter) return;
  await activeAdapter.sendSignal({ bridgeKind: 'cinema_stream_probe' }).catch(() => undefined);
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
  await AaruAudioSystem.registerHostStreamSource(params.streamId, params.uri);
  const srv = await AaruAudioSystem.startLanTransferServer(lanKey, params.streamId);
  const meta: HostStreamMeta = {
    streamId: params.streamId,
    uri: params.uri,
    title: params.title,
    mimeType: params.mimeType,
    byteSize: params.byteSize,
    sha256Hex: params.sha256Hex,
    lanHost: srv?.host ?? null,
    lanPort: srv?.port ?? 0,
    lanKeyBase64: lanKey,
  };
  hostStreamSources.set(params.streamId, meta);
  await adapter.sendSignal({
    bridgeKind: 'cinema_stream_offer',
    streamId: meta.streamId,
    title: meta.title,
    mimeType: meta.mimeType,
    byteSize: meta.byteSize,
    sha256Hex: meta.sha256Hex,
    lanHost: meta.lanHost,
    lanPort: meta.lanPort,
    lanKeyBase64: meta.lanKeyBase64,
  });
  return true;
}

export async function stopHostingCinemaStream(streamId: string): Promise<void> {
  hostStreamSources.delete(streamId);
  const hp = hostStreamPeers.get(streamId);
  if (hp) {
    try {
      hp.dc?.close();
      hp.pc.close();
    } catch {
    }
    hostStreamPeers.delete(streamId);
  }
  await AaruAudioSystem.unregisterHostStreamSource(streamId).catch(() => false);
  await AaruAudioSystem.stopLanTransferServer().catch(() => false);
  if (activeAdapter) {
    await activeAdapter.sendSignal({ bridgeKind: 'cinema_stream_stop', streamId }).catch(() => undefined);
  }
}

async function startViewerStreamWebRtc(offer: IncomingCinemaStreamOffer, adapter: BridgeRuntimeAdapter) {
  const rtc = loadWebRtcSafe();
  if (!rtc?.RTCPeerConnection) return;
  closeViewerStreamPeer();

  const iceRes = await fetchCallIceConfig(adapter.vaultId, adapter.deviceId).catch(() => null);
  const forceRelay = iceRes?.iceTransportPolicy === 'relay';
  const pc = new rtc.RTCPeerConnection(getRtcInitFromIceResult(iceRes, forceRelay) as never);
  const dc = pc.createDataChannel(`cinema-stream-${offer.streamId}`, { ordered: true });
  viewerStreamPeer = { streamId: offer.streamId, pc, dc };

  pc.addEventListener('icecandidate', (ev) => {
    if (ev.candidate) {
      void adapter.sendSignal({
        bridgeKind: 'cinema_stream_rtc_ice',
        streamId: offer.streamId,
        targetSide: 'host',
        candidate: ev.candidate.toJSON(),
      });
    }
  });

  dc.addEventListener('message', (msgEv) => {
    if (typeof msgEv.data !== 'string') return;
    try {
      const parsed = JSON.parse(msgEv.data) as Record<string, unknown>;
      if (parsed.kind === 'range_res' && typeof parsed.requestId === 'string') {
        if (typeof parsed.error === 'string' && parsed.error) {
          void AaruAudioSystem.failRemoteRangeRequest(parsed.requestId, parsed.error);
        } else {
          void AaruAudioSystem.fulfillRemoteRangeRequest(
            parsed.requestId,
            typeof parsed.base64 === 'string' ? parsed.base64 : '',
          );
        }
      }
    } catch {
    }
  });

  const sdpOffer = await pc.createOffer({});
  await pc.setLocalDescription(sdpOffer);
  await adapter.sendSignal({
    bridgeKind: 'cinema_stream_rtc_offer',
    streamId: offer.streamId,
    sdp: sdpOffer.sdp,
    type: sdpOffer.type,
    forceRelay,
  });
}

export async function connectToCinemaRemoteStream(
  offer: IncomingCinemaStreamOffer,
): Promise<string | null> {
  const adapter = activeAdapter;
  if (!adapter) return null;

  void startViewerStreamWebRtc(offer, adapter).catch(() => undefined);

  rangeSubCleanup?.();
  rangeSubCleanup = AaruAudioSystem.subscribeRemoteRangeRequests((req) => {
    if (req.streamId !== offer.streamId) return;
    const activeDc = viewerStreamPeer?.streamId === offer.streamId ? viewerStreamPeer.dc : null;
    if (activeDc && activeDc.readyState === 'open') {
      try {
        activeDc.send(
          JSON.stringify({
            kind: 'range_req',
            streamId: offer.streamId,
            requestId: req.requestId,
            offset: req.offset,
            length: Math.min(112 * 1024, req.length),
          }),
        );
        return;
      } catch {
      }
    }
    void adapter.sendSignal({
      bridgeKind: 'cinema_stream_range',
      streamId: offer.streamId,
      requestId: req.requestId,
      offset: req.offset,
      length: Math.min(112 * 1024, req.length),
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
