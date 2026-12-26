import type { PairAuthorInfo, PairRole } from '../sync/privateSpaceModel';

const PRIMARY_NAME = 'Anup';

export const DEFAULT_STUN_URLS = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
] as const;

export type CallPhase =
  | 'idle'
  | 'initiating'
  | 'outgoing_ringing'
  | 'incoming_ringing'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'ended'
  | 'failed';

export type CallAudioRoute = 'earpiece' | 'speaker' | 'bluetooth';

// Repeating vibration pattern used while an incoming call is ringing:
// wait 0 ms, vibrate 700 ms, pause 900 ms, vibrate 700 ms, pause 900 ms.
export const INCOMING_CALL_VIBRATION_PATTERN: number[] = [0, 700, 900, 700, 900];

/**
 * Incoming calls ring and vibrate only while the call screen is in the
 * ringing state. Every other phase (accepted, declined, connecting, ended,
 * failed, idle) must stay silent.
 */
export function shouldRingForCallPhase(phase: CallPhase): boolean {
  return phase === 'incoming_ringing';
}

/**
 * The JS local notification is only a fallback on platforms without the native
 * incoming-call ring bridge. On Android with the native bridge, the native
 * full-screen call notification covers background and locked-screen ringing.
 */
export function shouldPostJsIncomingCallNotification(params: {
  appActive: boolean;
  hasNativeRing: boolean;
}): boolean {
  return !params.appActive && !params.hasNativeRing;
}

export type IceCandidateKind = 'host' | 'srflx' | 'prflx' | 'relay' | 'unknown';

export type IcePathType = 'direct_host' | 'direct_stun' | 'turn_relay' | 'unknown';

export interface IceServerEntry {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface NormalizedRtcConfiguration {
  iceServers: IceServerEntry[];
  iceTransportPolicy: 'all' | 'relay';
  bundlePolicy: 'max-bundle';
  rtcpMuxPolicy: 'require';
  iceCandidatePoolSize: number;
}

export interface RtcConfigurationBuildOptions {
  extraStunUrls?: unknown;
  forceRelay?: boolean;
  iceCandidatePoolSize?: number;
}

export interface CallNetworkDiagnostics {
  available: boolean;
  bitrateKbps: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  roundTripMs: number | null;
  pathType?: IcePathType;
  localCandidateType?: IceCandidateKind | null;
  remoteCandidateType?: IceCandidateKind | null;
  localProtocol?: string | null;
  relayProtocol?: string | null;
}

export interface ParsedIceCandidateInfo {
  kind: IceCandidateKind;
  protocol: string | null;
  addressType: 'ipv4' | 'ipv6' | 'unknown';
  relayProtocol: string | null;
}

export interface CallMediaProfile {
  ramTier: '3gb' | '4gb' | '6gb' | '8gb';
  width: number;
  height: number;
  frameRate: number;
  idealFrameRate: number;
  minFrameRate: number;
  degradationPreference: 'maintain-framerate' | 'balanced';
  maxVideoBitrateBps: number;
  maxAudioBitrateBps: number;
  statsIntervalMs: number;
}

export interface CallEndedSignalPayload {
  type: 'call_ended';
  callId: string;
  senderId: string;
  reason: string;
  timestamp: number;
}

export function buildCallEndedSignalPayload(params: {
  callId: string;
  senderId: string;
  reason?: string;
  timestamp?: number;
}): CallEndedSignalPayload {
  return {
    type: 'call_ended',
    callId: params.callId.trim(),
    senderId: params.senderId.trim(),
    reason: (params.reason ?? 'hangup').trim() || 'hangup',
    timestamp:
      typeof params.timestamp === 'number' && Number.isFinite(params.timestamp)
        ? params.timestamp
        : Date.now(),
  };
}

export function parseCallEndedSignalPayload(raw: unknown): CallEndedSignalPayload | null {
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object') return null;
  const rec = obj as Record<string, unknown>;
  if (rec.type !== 'call_ended') return null;
  const callId = typeof rec.callId === 'string' ? rec.callId.trim() : '';
  const senderId = typeof rec.senderId === 'string' ? rec.senderId.trim() : '';
  if (!callId) return null;
  return {
    type: 'call_ended',
    callId,
    senderId,
    reason: typeof rec.reason === 'string' && rec.reason.trim() ? rec.reason.trim() : 'hangup',
    timestamp:
      typeof rec.timestamp === 'number' && Number.isFinite(rec.timestamp)
        ? rec.timestamp
        : Date.now(),
  };
}

export function shouldIgnoreClosedCall(
  callId: string | null | undefined,
  closedCallIds: ReadonlySet<string> | ReadonlyArray<string>,
): boolean {
  const normalized = typeof callId === 'string' ? callId.trim() : '';
  if (!normalized) return false;
  if (Array.isArray(closedCallIds)) {
    return closedCallIds.includes(normalized);
  }
  return (closedCallIds as ReadonlySet<string>).has(normalized);
}

export function buildVideoCaptureConstraints(profile: CallMediaProfile) {
  return {
    facingMode: 'user' as const,
    width: { ideal: profile.width },
    height: { ideal: profile.height },
    frameRate: { ideal: profile.idealFrameRate, min: profile.minFrameRate },
  };
}

export function orderPreferredVideoCodecs<T extends { mimeType?: string }>(codecs: readonly T[]): T[] {
  if (!Array.isArray(codecs) || codecs.length === 0) return [];
  const score = (codec: T): number => {
    const mime = (codec.mimeType ?? '').toLowerCase();
    if (mime === 'video/h264') return 0;
    if (mime === 'video/vp8') return 1;
    if (mime === 'video/vp9') return 2;
    if (mime === 'video/av1') return 3;
    return 4;
  };
  return [...codecs].sort((a, b) => score(a) - score(b));
}

export function buildCallSignalAad(
  vaultId: string,
  callId: string,
  signalKind: string,
): string {
  return `arya-private-call-sig-v1:${vaultId.toLowerCase()}:${callId.toLowerCase()}:${signalKind.toLowerCase()}`;
}

export function computeConnectedElapsedSec(
  connectedAtIso: string | null | undefined,
  nowMs = Date.now(),
): number {
  if (!connectedAtIso) return 0;
  const started = Date.parse(connectedAtIso);
  if (!Number.isFinite(started)) return 0;
  return Math.max(0, Math.floor((nowMs - started) / 1000));
}

export function formatCallDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return hrs > 0 ? `${String(hrs).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatCallTotalSummary(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  if (safe === 0) return '0s';
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function resolveCallParticipantName(
  role: PairRole | 'pending' | null | undefined,
  pairIdentity: { primaryPermanentName: string; pairedPermanentName: string | null },
  authorsByDeviceId: Record<string, PairAuthorInfo>,
  deviceId?: string | null,
): string {
  if (role === 'primary') return PRIMARY_NAME;
  if (deviceId && authorsByDeviceId[deviceId]?.displayName?.trim()) {
    const custom = authorsByDeviceId[deviceId].displayName!.trim();
    if (custom.toLowerCase() !== 'anup') return custom;
  }
  if (pairIdentity.pairedPermanentName?.trim()) {
    return pairIdentity.pairedPermanentName.trim();
  }
  return 'Paired Partner';
}

export function normalizeStunUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^stun:[a-z0-9.\[\]:-]+$/i.test(trimmed)) return null;
  return trimmed;
}

export function normalizeTurnUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.includes('@')) return null;
  if (!/^(turn|turns):[a-z0-9.\[\]:-]+(\?transport=(udp|tcp))?$/i.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function buildRtcConfiguration(
  serverIceServers: IceServerEntry[] | null | undefined,
  options?: RtcConfigurationBuildOptions,
): NormalizedRtcConfiguration {
  const stunSet = new Set<string>(DEFAULT_STUN_URLS);
  const turnEntries: IceServerEntry[] = [];

  const appendExtraStun = (candidate: unknown) => {
    const valid = normalizeStunUrl(candidate);
    if (valid) stunSet.add(valid);
  };

  if (Array.isArray(options?.extraStunUrls)) {
    for (const item of options.extraStunUrls) appendExtraStun(item);
  } else if (typeof options?.extraStunUrls === 'string') {
    for (const item of options.extraStunUrls.split(',')) appendExtraStun(item);
  }

  for (const entry of serverIceServers ?? []) {
    if (!entry || !entry.urls) continue;
    const rawUrls = Array.isArray(entry.urls) ? entry.urls : [entry.urls];
    const validTurns: string[] = [];
    for (const url of rawUrls) {
      const stun = normalizeStunUrl(url);
      if (stun) {
        stunSet.add(stun);
        continue;
      }
      const turn = normalizeTurnUrl(url);
      if (turn) validTurns.push(turn);
    }

    if (
      validTurns.length > 0 &&
      typeof entry.username === 'string' &&
      entry.username.length > 0 &&
      typeof entry.credential === 'string' &&
      entry.credential.length > 0
    ) {
      turnEntries.push({
        urls: validTurns.length === 1 ? validTurns[0] : validTurns,
        username: entry.username,
        credential: entry.credential,
      });
    }
  }

  const iceServers: IceServerEntry[] = [
    ...Array.from(stunSet).map((url) => ({ urls: url })),
    ...turnEntries,
  ];

  const poolSize =
    typeof options?.iceCandidatePoolSize === 'number' && Number.isFinite(options.iceCandidatePoolSize)
      ? Math.min(8, Math.max(0, Math.floor(options.iceCandidatePoolSize)))
      : 2;

  return {
    iceServers,
    iceTransportPolicy: options?.forceRelay ? 'relay' : 'all',
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
    iceCandidatePoolSize: poolSize,
  };
}

export function buildCoturnTimeLimitedUsername(expiryEpochSec: number, deviceId: string): string {
  const safeEpoch = Math.max(0, Math.floor(expiryEpochSec));
  return `${safeEpoch}:${deviceId.trim()}`;
}

export function parseTurnCredentialUsername(
  username: string | null | undefined,
): { expiryEpoch: number; deviceId: string } | null {
  if (typeof username !== 'string') return null;
  const idx = username.indexOf(':');
  if (idx <= 0 || idx === username.length - 1) return null;
  const epochStr = username.slice(0, idx);
  if (!/^\d+$/.test(epochStr)) return null;
  const expiryEpoch = Number(epochStr);
  const deviceId = username.slice(idx + 1).trim();
  if (!Number.isSafeInteger(expiryEpoch) || deviceId.length === 0) return null;
  return { expiryEpoch, deviceId };
}

export function isTurnUsernameExpired(
  username: string | null | undefined,
  nowEpochSec = Math.floor(Date.now() / 1000),
): boolean {
  const parsed = parseTurnCredentialUsername(username);
  if (!parsed) return true;
  return parsed.expiryEpoch <= nowEpochSec;
}

export function constantTimeBase64Equal(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isTurnCredentialExpiringSoon(
  expiresAtIso: string | null | undefined,
  nowMs = Date.now(),
  bufferMs = 120_000,
): boolean {
  if (!expiresAtIso) return false;
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return true;
  return expMs - nowMs <= bufferMs;
}

export function classifyIceCandidateString(
  candidateStr: string | null | undefined,
): ParsedIceCandidateInfo {
  if (typeof candidateStr !== 'string' || !candidateStr.trim()) {
    return { kind: 'unknown', protocol: null, addressType: 'unknown', relayProtocol: null };
  }
  const typeMatch = /\btyp\s+(host|srflx|prflx|relay)\b/i.exec(candidateStr);
  const kind = (typeMatch?.[1]?.toLowerCase() as IceCandidateKind | undefined) ?? 'unknown';

  const parts = candidateStr.replace(/^candidate:/i, '').trim().split(/\s+/);
  const protocol = parts[2] ? parts[2].toLowerCase() : null;
  const ip = parts[4] ?? '';
  const addressType: 'ipv4' | 'ipv6' | 'unknown' = ip.includes(':')
    ? 'ipv6'
    : /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)
      ? 'ipv4'
      : 'unknown';

  const relayMatch = /\brelayproto\s+(udp|tcp|tls|dtls)\b/i.exec(candidateStr);
  const relayProtocol = relayMatch ? relayMatch[1].toLowerCase() : null;

  return { kind, protocol, addressType, relayProtocol };
}

export function summarizeIceCandidates(
  candidates: Array<{ kind: IceCandidateKind; protocol?: string | null; relayProtocol?: string | null }>,
): {
  hostCount: number;
  srflxCount: number;
  prflxCount: number;
  relayCount: number;
  relayProtocols: string[];
} {
  let hostCount = 0;
  let srflxCount = 0;
  let prflxCount = 0;
  let relayCount = 0;
  const relayProtos = new Set<string>();

  for (const item of candidates) {
    if (item.kind === 'host') hostCount += 1;
    else if (item.kind === 'srflx') srflxCount += 1;
    else if (item.kind === 'prflx') prflxCount += 1;
    else if (item.kind === 'relay') {
      relayCount += 1;
      const proto = item.relayProtocol ?? item.protocol;
      if (proto) relayProtos.add(proto.toLowerCase());
    }
  }

  return {
    hostCount,
    srflxCount,
    prflxCount,
    relayCount,
    relayProtocols: Array.from(relayProtos),
  };
}

function normalizeCandidateKind(value: unknown): IceCandidateKind {
  const s = typeof value === 'string' ? value.toLowerCase() : '';
  if (s === 'host' || s === 'srflx' || s === 'prflx' || s === 'relay') return s;
  return 'unknown';
}

export function resolvePathTypeFromCandidates(
  localKind: IceCandidateKind | null,
  remoteKind: IceCandidateKind | null,
): IcePathType {
  if (localKind === 'relay' || remoteKind === 'relay') return 'turn_relay';
  if (localKind === 'srflx' || remoteKind === 'srflx' || localKind === 'prflx' || remoteKind === 'prflx') {
    return 'direct_stun';
  }
  if (localKind === 'host' && (remoteKind === 'host' || remoteKind === null)) {
    return 'direct_host';
  }
  return 'unknown';
}

export function shouldAttemptIceRestart(params: {
  phase: CallPhase;
  attemptCount: number;
  lastRestartAtMs: number;
  nowMs?: number;
  turnConfigured: boolean;
  isCaller: boolean;
}): {
  allow: boolean;
  waitMs: number;
  sendOffer: boolean;
  preferRelayFallback: boolean;
} {
  const nowMs = params.nowMs ?? Date.now();
  const activePhase =
    params.phase === 'connecting' ||
    params.phase === 'connected' ||
    params.phase === 'reconnecting';
  if (!activePhase || params.attemptCount >= 3) {
    return { allow: false, waitMs: 0, sendOffer: false, preferRelayFallback: false };
  }
  const cooldownMs = 5000;
  const elapsed = nowMs - params.lastRestartAtMs;
  if (params.lastRestartAtMs > 0 && elapsed < cooldownMs) {
    return {
      allow: false,
      waitMs: cooldownMs - elapsed,
      sendOffer: false,
      preferRelayFallback: false,
    };
  }
  return {
    allow: true,
    waitMs: 0,
    sendOffer: params.isCaller || params.attemptCount >= 1,
    preferRelayFallback: params.turnConfigured && params.attemptCount >= 1,
  };
}

export function selectAdaptiveCallMediaProfile(params: {
  totalRamMb: number | null | undefined;
  thermalStatus?: string | null;
  usingRelay?: boolean;
}): CallMediaProfile {
  const ram = typeof params.totalRamMb === 'number' && Number.isFinite(params.totalRamMb)
    ? params.totalRamMb
    : 4096;

  let base: CallMediaProfile;
  if (ram <= 3500) {
    base = {
      ramTier: '3gb',
      width: 480,
      height: 360,
      frameRate: 24,
      idealFrameRate: 30,
      minFrameRate: 20,
      degradationPreference: 'maintain-framerate',
      maxVideoBitrateBps: 420_000,
      maxAudioBitrateBps: 24_000,
      statsIntervalMs: 3500,
    };
  } else if (ram <= 4600) {
    base = {
      ramTier: '4gb',
      width: 640,
      height: 480,
      frameRate: 30,
      idealFrameRate: 60,
      minFrameRate: 30,
      degradationPreference: 'maintain-framerate',
      maxVideoBitrateBps: 750_000,
      maxAudioBitrateBps: 32_000,
      statsIntervalMs: 2800,
    };
  } else if (ram <= 6600) {
    base = {
      ramTier: '6gb',
      width: 960,
      height: 540,
      frameRate: 60,
      idealFrameRate: 60,
      minFrameRate: 30,
      degradationPreference: 'maintain-framerate',
      maxVideoBitrateBps: 1_450_000,
      maxAudioBitrateBps: 40_000,
      statsIntervalMs: 2400,
    };
  } else {
    base = {
      ramTier: '8gb',
      width: 1280,
      height: 720,
      frameRate: 60,
      idealFrameRate: 60,
      minFrameRate: 30,
      degradationPreference: 'maintain-framerate',
      maxVideoBitrateBps: 2_200_000,
      maxAudioBitrateBps: 48_000,
      statsIntervalMs: 2200,
    };
  }

  const thermal = (params.thermalStatus ?? '').toLowerCase();
  if (thermal === 'severe' || thermal === 'critical' || thermal === 'emergency' || thermal === 'shutdown') {
    return {
      ...base,
      width: Math.min(base.width, 480),
      height: Math.min(base.height, 360),
      frameRate: Math.min(base.frameRate, 24),
      idealFrameRate: Math.min(base.idealFrameRate, 24),
      minFrameRate: Math.min(base.minFrameRate, 15),
      maxVideoBitrateBps: Math.min(base.maxVideoBitrateBps, 380_000),
      statsIntervalMs: Math.max(base.statsIntervalMs, 3500),
    };
  }

  if (thermal === 'moderate' || params.usingRelay) {
    return {
      ...base,
      width: Math.min(base.width, 640),
      height: Math.min(base.height, 480),
      frameRate: Math.min(base.frameRate, 30),
      idealFrameRate: Math.min(base.idealFrameRate, 30),
      minFrameRate: Math.min(base.minFrameRate, 24),
      maxVideoBitrateBps: Math.min(base.maxVideoBitrateBps, 800_000),
    };
  }

  return base;
}

export function parseRtcStatsSummary(statsReport: unknown): CallNetworkDiagnostics {
  if (!statsReport || typeof statsReport !== 'object') {
    return {
      available: false,
      bitrateKbps: null,
      jitterMs: null,
      packetLossPct: null,
      roundTripMs: null,
      pathType: 'unknown',
      localCandidateType: null,
      remoteCandidateType: null,
      localProtocol: null,
      relayProtocol: null,
    };
  }
  let packetsLost = 0;
  let packetsReceived = 0;
  let jitterMs: number | null = null;
  let roundTripMs: number | null = null;
  let totalBytesReceived = 0;
  let foundRtp = false;

  const entries: unknown[] =
    typeof (statsReport as { values?: () => Iterable<unknown> }).values === 'function'
      ? Array.from((statsReport as { values: () => Iterable<unknown> }).values())
      : Array.isArray(statsReport)
        ? statsReport
        : [];

  const byId = new Map<string, Record<string, unknown>>();
  let transportSelectedPairId: string | null = null;
  const candidatePairs: Array<Record<string, unknown>> = [];

  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.id === 'string') {
      byId.set(rec.id, rec);
    }
    if (rec.type === 'transport' && typeof rec.selectedCandidatePairId === 'string') {
      transportSelectedPairId = rec.selectedCandidatePairId;
    } else if (rec.type === 'candidate-pair') {
      candidatePairs.push(rec);
    } else if (rec.type === 'inbound-rtp') {
      foundRtp = true;
      if (typeof rec.packetsLost === 'number' && Number.isFinite(rec.packetsLost)) {
        packetsLost += Math.max(0, rec.packetsLost);
      }
      if (typeof rec.packetsReceived === 'number' && Number.isFinite(rec.packetsReceived)) {
        packetsReceived += Math.max(0, rec.packetsReceived);
      }
      if (typeof rec.bytesReceived === 'number' && Number.isFinite(rec.bytesReceived)) {
        totalBytesReceived += Math.max(0, rec.bytesReceived);
      }
      if (typeof rec.jitter === 'number' && Number.isFinite(rec.jitter)) {
        jitterMs = Math.round(rec.jitter * 1000 * 10) / 10;
      }
    }
  }

  const activePair =
    (transportSelectedPairId ? byId.get(transportSelectedPairId) : undefined) ??
    candidatePairs.find((p) => p.nominated === true && p.state === 'succeeded') ??
    candidatePairs.find((p) => p.state === 'succeeded') ??
    null;

  let localCandidateType: IceCandidateKind | null = null;
  let remoteCandidateType: IceCandidateKind | null = null;
  let localProtocol: string | null = null;
  let relayProtocol: string | null = null;

  if (activePair) {
    if (
      typeof activePair.currentRoundTripTime === 'number' &&
      Number.isFinite(activePair.currentRoundTripTime)
    ) {
      roundTripMs = Math.round(activePair.currentRoundTripTime * 1000);
    }
    const localRec =
      typeof activePair.localCandidateId === 'string'
        ? byId.get(activePair.localCandidateId)
        : undefined;
    const remoteRec =
      typeof activePair.remoteCandidateId === 'string'
        ? byId.get(activePair.remoteCandidateId)
        : undefined;
    if (localRec) {
      localCandidateType = normalizeCandidateKind(localRec.candidateType);
      localProtocol = typeof localRec.protocol === 'string' ? localRec.protocol.toLowerCase() : null;
      relayProtocol =
        typeof localRec.relayProtocol === 'string' ? localRec.relayProtocol.toLowerCase() : null;
    }
    if (remoteRec) {
      remoteCandidateType = normalizeCandidateKind(remoteRec.candidateType);
    }
  }

  const pathType = resolvePathTypeFromCandidates(localCandidateType, remoteCandidateType);
  const totalPkts = packetsLost + packetsReceived;
  const packetLossPct =
    foundRtp && totalPkts > 0 ? Math.round((packetsLost / totalPkts) * 1000) / 10 : null;
  const bitrateKbps =
    foundRtp && totalBytesReceived > 0 ? Math.round((totalBytesReceived * 8) / 1000) : null;

  return {
    available: foundRtp || roundTripMs !== null || pathType !== 'unknown',
    bitrateKbps,
    jitterMs,
    packetLossPct,
    roundTripMs,
    pathType,
    localCandidateType,
    remoteCandidateType,
    localProtocol,
    relayProtocol,
  };
}

export function createCallUuid(): string {
  const bytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
