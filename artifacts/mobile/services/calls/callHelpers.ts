import type { PairAuthorInfo, PairRole } from '../sync/privateSpaceModel';

const PRIMARY_NAME = 'Anup';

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

export interface CallNetworkDiagnostics {
  available: boolean;
  bitrateKbps: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  roundTripMs: number | null;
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

export function parseRtcStatsSummary(statsReport: unknown): CallNetworkDiagnostics {
  if (!statsReport || typeof statsReport !== 'object') {
    return {
      available: false,
      bitrateKbps: null,
      jitterMs: null,
      packetLossPct: null,
      roundTripMs: null,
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

  for (const item of entries) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (rec.type === 'inbound-rtp') {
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
    } else if (
      rec.type === 'candidate-pair' &&
      rec.state === 'succeeded' &&
      typeof rec.currentRoundTripTime === 'number' &&
      Number.isFinite(rec.currentRoundTripTime)
    ) {
      roundTripMs = Math.round(rec.currentRoundTripTime * 1000);
    }
  }

  const totalPkts = packetsLost + packetsReceived;
  const packetLossPct =
    foundRtp && totalPkts > 0 ? Math.round((packetsLost / totalPkts) * 1000) / 10 : null;
  const bitrateKbps =
    foundRtp && totalBytesReceived > 0 ? Math.round((totalBytesReceived * 8) / 1000) : null;

  return {
    available: foundRtp || roundTripMs !== null,
    bitrateKbps,
    jitterMs,
    packetLossPct,
    roundTripMs,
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
