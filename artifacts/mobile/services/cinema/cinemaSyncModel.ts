/**
 * Private Cinema Synchronized Playback & Streaming Coordination Model (Sections 4 & 18).
 * Pure TypeScript for deterministic testing without Android native runtime.
 */

export type CinemaMode = 'downloaded_sync' | 'streaming_sync' | 'watch_alone';
export type CinemaParticipantStatus =
  | 'Ready'
  | 'Downloading'
  | 'Buffering'
  | 'Missing'
  | 'Unsupported'
  | 'Offline';

export type CinemaCommandType = 'PLAY' | 'PAUSE' | 'SEEK' | 'SET_RATE' | 'SELECT_TRACK';

export interface CinemaPlaybackCommand {
  commandId: string;
  sessionId: string;
  epoch: number;
  seq: number;
  senderDeviceId: string;
  type: CinemaCommandType;
  targetMediaTimeSec: number;
  effectiveSharedTimeMs: number;
  playbackRate: number;
  mediaSha256: string;
  subtitleTrackLabel?: string | null;
  audioTrackLabel?: string | null;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface CinemaSessionState {
  sessionId: string;
  epoch: number;
  seq: number;
  hostDeviceId: string;
  mode: CinemaMode;
  mediaSha256: string;
  mediaByteSize: number;
  mediaTitle: string;
  isPlaying: boolean;
  anchorMediaTimeSec: number;
  anchorSharedTimeMs: number;
  playbackRate: number;
  bufferingDeviceId: string | null;
  participantStatus: Record<string, CinemaParticipantStatus>;
  leaseExpiresAtMs: number;
  updatedAtMs: number;
}

export const CINEMA_DRIFT_DEADBAND_SEC = 0.35;
export const CINEMA_DRIFT_HARD_SEEK_SEC = 1.25;
export const CINEMA_MIN_CORRECTION_INTERVAL_MS = 3200;

export interface CinemaDriftDecision {
  action: 'none' | 'gentle_rate' | 'hard_seek';
  driftSec: number;
  targetMediaTimeSec: number;
  suggestedRate: number;
}

export function estimateAuthoritativeMediaTimeSec(
  session: Pick<CinemaSessionState, 'isPlaying' | 'anchorMediaTimeSec' | 'anchorSharedTimeMs' | 'playbackRate'>,
  sharedNowMs: number,
  durationSec = Number.POSITIVE_INFINITY,
): number {
  if (!session.isPlaying) {
    return Math.max(0, Math.min(durationSec, session.anchorMediaTimeSec));
  }
  const elapsedSec = Math.max(0, (sharedNowMs - session.anchorSharedTimeMs) / 1000);
  const raw = session.anchorMediaTimeSec + elapsedSec * (session.playbackRate || 1);
  return Math.max(0, Math.min(durationSec, raw));
}

export function evaluateCinemaDrift(params: {
  session: CinemaSessionState;
  localCurrentTimeSec: number;
  sharedNowMs: number;
  lastCorrectionAtMs: number;
  nowLocalMs: number;
  rateAdjustmentSupported?: boolean;
}): CinemaDriftDecision {
  const expected = estimateAuthoritativeMediaTimeSec(params.session, params.sharedNowMs);
  const driftSec = expected - params.localCurrentTimeSec; // + means local is behind
  const absDrift = Math.abs(driftSec);
  const baseRate = params.session.playbackRate || 1;

  if (!params.session.isPlaying || absDrift <= CINEMA_DRIFT_DEADBAND_SEC) {
    return {
      action: 'none',
      driftSec,
      targetMediaTimeSec: expected,
      suggestedRate: baseRate,
    };
  }

  if (params.nowLocalMs - params.lastCorrectionAtMs < CINEMA_MIN_CORRECTION_INTERVAL_MS) {
    return {
      action: 'none',
      driftSec,
      targetMediaTimeSec: expected,
      suggestedRate: baseRate,
    };
  }

  if (absDrift >= CINEMA_DRIFT_HARD_SEEK_SEC || params.rateAdjustmentSupported === false) {
    return {
      action: 'hard_seek',
      driftSec,
      targetMediaTimeSec: expected,
      suggestedRate: baseRate,
    };
  }

  const nudge = driftSec > 0 ? 0.03 : -0.03;
  return {
    action: 'gentle_rate',
    driftSec,
    targetMediaTimeSec: expected,
    suggestedRate: Number(Math.max(0.95, Math.min(1.05, baseRate + nudge)).toFixed(2)),
  };
}

export function acceptCinemaCommand(
  session: CinemaSessionState,
  cmd: CinemaPlaybackCommand,
  nowSharedMs: number,
  seenCommandIds: Set<string>,
): { accepted: boolean; reason: string | null; nextSession: CinemaSessionState } {
  if (seenCommandIds.has(cmd.commandId)) {
    return { accepted: false, reason: 'duplicate_command', nextSession: session };
  }
  if (cmd.sessionId !== session.sessionId) {
    return { accepted: false, reason: 'wrong_session', nextSession: session };
  }
  if (cmd.mediaSha256 && session.mediaSha256 && cmd.mediaSha256 !== session.mediaSha256) {
    return { accepted: false, reason: 'media_identity_mismatch', nextSession: session };
  }
  if (cmd.expiresAtMs > 0 && nowSharedMs > cmd.expiresAtMs) {
    return { accepted: false, reason: 'command_expired', nextSession: session };
  }
  if (cmd.epoch < session.epoch || (cmd.epoch === session.epoch && cmd.seq <= session.seq)) {
    return { accepted: false, reason: 'stale_epoch_or_seq', nextSession: session };
  }

  seenCommandIds.add(cmd.commandId);
  let isPlaying = session.isPlaying;
  let rate = session.playbackRate;
  if (cmd.type === 'PLAY') isPlaying = true;
  if (cmd.type === 'PAUSE') isPlaying = false;
  if (cmd.type === 'SET_RATE') rate = Math.max(0.5, Math.min(2.0, cmd.playbackRate));

  return {
    accepted: true,
    reason: null,
    nextSession: {
      ...session,
      epoch: cmd.epoch,
      seq: cmd.seq,
      isPlaying,
      playbackRate: rate,
      anchorMediaTimeSec: Math.max(0, cmd.targetMediaTimeSec),
      anchorSharedTimeMs: cmd.effectiveSharedTimeMs,
      updatedAtMs: nowSharedMs,
    },
  };
}

export function verifyCinemaMediaMatch(
  local: { sha256Hex: string | null; byteSize: number },
  partner: { sha256Hex: string | null; byteSize: number },
): { matched: boolean; reason: string } {
  if (!local.sha256Hex || !partner.sha256Hex) {
    return { matched: false, reason: 'SHA-256 fingerprint missing for one device.' };
  }
  if (local.sha256Hex.toLowerCase() !== partner.sha256Hex.toLowerCase()) {
    return { matched: false, reason: 'Different video file content (even if filenames match).' };
  }
  if (local.byteSize > 0 && partner.byteSize > 0 && local.byteSize !== partner.byteSize) {
    return { matched: false, reason: 'File byte size mismatch detected.' };
  }
  return { matched: true, reason: 'Verified identical video via SHA-256.' };
}
