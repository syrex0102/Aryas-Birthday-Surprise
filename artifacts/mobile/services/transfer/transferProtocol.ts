/**
 * Arya Media Bridge Protocol, State Machine, Route Negotiator, and Chunk Integrity Model.
 * Pure TypeScript (no native imports) for deterministic verification on Node test runner.
 */

export type TransferState =
  | 'Queued'
  | 'Preparing'
  | 'Negotiating'
  | 'Connecting'
  | 'Transferring'
  | 'Verifying'
  | 'Finalizing'
  | 'Completed'
  | 'Paused'
  | 'WaitingForNetwork'
  | 'Retrying'
  | 'Interrupted'
  | 'NeedsPermission'
  | 'NeedsStorage'
  | 'NeedsUserAction'
  | 'Failed'
  | 'Cancelled';

export type TransferTransportKind =
  | 'local_wifi_direct'
  | 'webrtc_datachannel_p2p'
  | 'webrtc_turn_relay'
  | 'encrypted_vault_relay'
  | 'unavailable';

export type TransferDirection = 'sending' | 'receiving';
export type FileCollisionPolicy = 'skip' | 'keep_both' | 'overwrite';

export interface TransferSessionRecord {
  transferId: string;
  schemaVersion: 1;
  assetId: string;
  direction: TransferDirection;
  senderDeviceId: string;
  recipientDeviceId: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  expectedSha256: string;
  sourceUri: string | null;
  destinationTreeUri: string | null;
  destinationLabel: string;
  finalUri: string | null;
  transport: TransferTransportKind;
  chunkSizeBytes: number;
  totalChunks: number;
  /** Deduplicated sorted chunk indices verified with per-chunk SHA-256. */
  verifiedChunks: number[];
  bytesTransferred: number;
  measuredBytesPerSec: number;
  etaSeconds: number | null;
  state: TransferState;
  collisionPolicy: FileCollisionPolicy;
  retryCount: number;
  errorCode: string | null;
  errorMessage: string | null;
  recommendedAction: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

const TERMINAL_STATES = new Set<TransferState>(['Completed', 'Cancelled', 'Failed']);

const ALLOWED_TRANSITIONS: Record<TransferState, ReadonlySet<TransferState>> = {
  Queued: new Set(['Preparing', 'Paused', 'WaitingForNetwork', 'NeedsPermission', 'NeedsStorage', 'NeedsUserAction', 'Cancelled', 'Failed']),
  Preparing: new Set(['Negotiating', 'Paused', 'WaitingForNetwork', 'NeedsPermission', 'NeedsStorage', 'NeedsUserAction', 'Failed', 'Cancelled']),
  Negotiating: new Set(['Connecting', 'Transferring', 'WaitingForNetwork', 'Retrying', 'Paused', 'NeedsUserAction', 'Failed', 'Cancelled']),
  Connecting: new Set(['Transferring', 'WaitingForNetwork', 'Retrying', 'Interrupted', 'Paused', 'Failed', 'Cancelled']),
  Transferring: new Set(['Verifying', 'Paused', 'WaitingForNetwork', 'Retrying', 'Interrupted', 'NeedsStorage', 'Failed', 'Cancelled']),
  Verifying: new Set(['Finalizing', 'Failed', 'Cancelled']),
  Finalizing: new Set(['Completed', 'NeedsPermission', 'NeedsStorage', 'NeedsUserAction', 'Failed', 'Cancelled']),
  Paused: new Set(['Queued', 'Preparing', 'Negotiating', 'Cancelled']),
  WaitingForNetwork: new Set(['Negotiating', 'Connecting', 'Paused', 'Cancelled', 'Failed']),
  Retrying: new Set(['Negotiating', 'Connecting', 'Transferring', 'WaitingForNetwork', 'Failed', 'Cancelled']),
  Interrupted: new Set(['Preparing', 'Negotiating', 'Transferring', 'Paused', 'Failed', 'Cancelled']),
  NeedsPermission: new Set(['Queued', 'Preparing', 'Finalizing', 'Cancelled', 'Failed']),
  NeedsStorage: new Set(['Queued', 'Preparing', 'Finalizing', 'Cancelled', 'Failed']),
  NeedsUserAction: new Set(['Queued', 'Preparing', 'Finalizing', 'Cancelled', 'Failed']),
  Completed: new Set([]),
  Failed: new Set(['Queued', 'Preparing']),
  Cancelled: new Set([]),
};

export function isTerminalTransferState(state: TransferState): boolean {
  return TERMINAL_STATES.has(state);
}

export function canTransitionTransferState(from: TransferState, to: TransferState): boolean {
  if (from === to) return true;
  if (from === 'Cancelled' || from === 'Completed') return false;
  return ALLOWED_TRANSITIONS[from]?.has(to) ?? false;
}

export function transitionTransferSession(
  session: TransferSessionRecord,
  nextState: TransferState,
  patch?: Partial<Omit<TransferSessionRecord, 'state'>>,
  nowIso = new Date().toISOString(),
): TransferSessionRecord {
  // Rule: A cancelled or completed transfer can NEVER transition via stale delayed events.
  if (!canTransitionTransferState(session.state, nextState)) {
    return session;
  }
  // Rule: Cannot enter Completed without all chunks verified & non-empty SHA-256.
  if (nextState === 'Completed') {
    const allChunksVerified =
      session.totalChunks > 0 && session.verifiedChunks.length >= session.totalChunks;
    const hashOk = Boolean((patch?.expectedSha256 ?? session.expectedSha256)?.length === 64);
    if (!allChunksVerified || !hashOk) {
      return {
        ...session,
        ...patch,
        state: 'Failed',
        errorCode: 'verification_incomplete',
        errorMessage: 'Transfer could not be marked complete before full SHA-256 chunk verification.',
        updatedAt: nowIso,
      };
    }
  }
  return {
    ...session,
    ...patch,
    state: nextState,
    updatedAt: nowIso,
    completedAt: nextState === 'Completed' ? nowIso : session.completedAt,
  };
}

export function selectOptimalChunkSize(params: {
  byteSize: number;
  transport: TransferTransportKind;
  isLowEndDevice?: boolean;
}): number {
  if (params.transport === 'encrypted_vault_relay') {
    return 256 * 1024;
  }
  if (params.isLowEndDevice) {
    return 256 * 1024;
  }
  if (params.transport === 'local_wifi_direct' && params.byteSize >= 10 * 1024 * 1024) {
    return 512 * 1024;
  }
  return 256 * 1024;
}

export function selectBestTransferTransport(input: {
  localWifiReachable: boolean;
  webrtcDirectAvailable: boolean;
  turnRelayAvailable: boolean;
  vaultRelayAvailable: boolean;
  byteSize: number;
  onWifi: boolean;
  wifiOnlyPreference: boolean;
}): {
  transport: TransferTransportKind;
  blockedByWifiPolicy: boolean;
  reason: string;
} {
  if (input.wifiOnlyPreference && !input.onWifi) {
    return {
      transport: 'unavailable',
      blockedByWifiPolicy: true,
      reason: 'Wi-Fi-only transfers enabled; waiting for a Wi-Fi connection.',
    };
  }
  if (input.localWifiReachable) {
    return {
      transport: 'local_wifi_direct',
      blockedByWifiPolicy: false,
      reason: 'Direct encrypted Wi-Fi LAN route verified.',
    };
  }
  if (input.webrtcDirectAvailable) {
    return {
      transport: 'webrtc_datachannel_p2p',
      blockedByWifiPolicy: false,
      reason: 'Peer-to-peer WebRTC DataChannel route selected.',
    };
  }
  if (input.turnRelayAvailable) {
    return {
      transport: 'webrtc_turn_relay',
      blockedByWifiPolicy: false,
      reason: 'TURN relay DataChannel route selected.',
    };
  }
  if (input.vaultRelayAvailable && input.byteSize <= 45 * 1024 * 1024) {
    return {
      transport: 'encrypted_vault_relay',
      blockedByWifiPolicy: false,
      reason: 'Encrypted E2EE relay fallback selected for file under 45 MB.',
    };
  }
  return {
    transport: 'unavailable',
    blockedByWifiPolicy: false,
    reason: 'No reachable route between paired devices yet.',
  };
}

export function markChunkVerifiedInSession(
  session: TransferSessionRecord,
  chunkIndex: number,
  chunkBytes: number,
  elapsedMsSinceStart: number,
  nowIso = new Date().toISOString(),
): TransferSessionRecord {
  if (isTerminalTransferState(session.state)) return session;
  if (chunkIndex < 0 || chunkIndex >= session.totalChunks) return session;
  const set = new Set(session.verifiedChunks);
  set.add(chunkIndex);
  const verifiedChunks = Array.from(set).sort((a, b) => a - b);
  const approxTransferred = Math.min(
    session.byteSize,
    verifiedChunks.length * session.chunkSizeBytes -
      (set.has(session.totalChunks - 1)
        ? Math.max(0, session.chunkSizeBytes - (session.byteSize % session.chunkSizeBytes || session.chunkSizeBytes))
        : 0),
  );
  const safeBytesTransferred = Math.max(session.bytesTransferred, Math.min(session.byteSize, chunkBytes > 0 ? approxTransferred : session.bytesTransferred));
  const elapsedSec = Math.max(0.25, elapsedMsSinceStart / 1000);
  const measuredBps = Math.round(safeBytesTransferred / elapsedSec);
  const remaining = Math.max(0, session.byteSize - safeBytesTransferred);
  const etaSeconds = measuredBps > 512 ? Math.ceil(remaining / measuredBps) : null;

  return {
    ...session,
    verifiedChunks,
    bytesTransferred: safeBytesTransferred,
    measuredBytesPerSec: measuredBps,
    etaSeconds,
    updatedAt: nowIso,
  };
}

export function sanitizeSafeMediaFilename(raw: string): string {
  const leaf = raw.replace(/^.*[/\\]/, '').trim();
  const safe = leaf.replace(/[^a-zA-Z0-9._ -]/g, '_').replace(/^\.+/, '');
  return (safe || 'arya_file.bin').slice(0, 120);
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export interface ByteSliceRange {
  offset: number;
  length: number;
}

/**
 * Splits a `[baseOffset, baseOffset + totalLen)` chunk cleanly into bounded sub-slices
 * safe for WebRTC SCTP DataChannel frame limits without skipping trailing bytes.
 */
export function sliceByteRanges(
  baseOffset: number,
  totalLen: number,
  maxSliceBytes = 48 * 1024,
): ByteSliceRange[] {
  const safeBase = Math.max(0, Math.floor(baseOffset));
  const safeTotal = Math.max(0, Math.floor(totalLen));
  const safeMax = Math.max(1024, Math.floor(maxSliceBytes));
  if (safeTotal <= 0) return [];
  const out: ByteSliceRange[] = [];
  let cursor = 0;
  while (cursor < safeTotal) {
    const len = Math.min(safeMax, safeTotal - cursor);
    out.push({ offset: safeBase + cursor, length: len });
    cursor += len;
  }
  return out;
}
