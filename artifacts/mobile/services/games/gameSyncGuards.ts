/**
 * Shared pure-TypeScript reliability, sequencing, watchdog, and palette-sync
 * guards used uniformly across ALL multiplayer games in Project Arya.
 *
 * Zero React Native imports so every guard is directly testable under Node.
 */

import {
  normalizePuckPaletteId,
  parseMatchPalettePayload,
  type TunedPuckPaletteId,
} from './gamePuckPalettes.ts';

export interface RoomMatchPaletteMeta {
  paletteId: TunedPuckPaletteId;
  swapped: boolean;
  rev: number;
}

/**
 * Extracts the authoritative matchPalette from a game room row, preferring
 * `state_json.matchPalette` when its revision is >= `rules_json.matchPalette`.
 */
export function extractRoomMatchPalette(room: {
  state_json?: Record<string, unknown> | null;
  rules_json?: Record<string, unknown> | null;
  updated_at?: string | null;
} | null | undefined): RoomMatchPaletteMeta | null {
  if (!room) return null;
  const fromState = parsePaletteWithRev(room.state_json?.matchPalette);
  const fromRules = parsePaletteWithRev(room.rules_json?.matchPalette);
  if (fromState && fromRules) {
    return fromState.rev >= fromRules.rev ? fromState : fromRules;
  }
  return fromState ?? fromRules;
}

export function parsePaletteWithRev(raw: unknown): RoomMatchPaletteMeta | null {
  const base = parseMatchPalettePayload(raw);
  if (!base) return null;
  const obj = raw as Record<string, unknown>;
  const rev = typeof obj.rev === 'number' && Number.isFinite(obj.rev) && obj.rev > 0
    ? obj.rev
    : 0;
  return {
    paletteId: normalizePuckPaletteId(base.paletteId),
    swapped: base.swapped,
    rev,
  };
}

/**
 * Attaches the authoritative `matchPalette` onto any outgoing game state snapshot
 * so `settle`, `move`, `roll`, `hockey`, and `pull` actions never strip room colors.
 */
export function attachMatchPalette<T extends Record<string, unknown>>(
  state: T,
  palette: { paletteId: TunedPuckPaletteId; swapped: boolean; rev?: number },
): T & { matchPalette: RoomMatchPaletteMeta } {
  return {
    ...state,
    matchPalette: {
      paletteId: normalizePuckPaletteId(palette.paletteId),
      swapped: Boolean(palette.swapped),
      rev: typeof palette.rev === 'number' && Number.isFinite(palette.rev) ? palette.rev : 0,
    },
  };
}

/**
 * Decides whether a room snapshot fetched by heartbeat/resync should replace
 * the local in-memory state.
 *
 * Key invariant: never let a stale intermediate `phase: 'shooting'` snapshot
 * revert a board that has already settled locally unless the server has a
 * strictly higher settled turn/shot sequence or `force === true`.
 */
export function shouldAcceptRoomSnapshot(params: {
  localSeq: number;
  remoteSeq: number;
  localPhase?: string | null;
  remotePhase?: string | null;
  localShotSeq?: number | null;
  remoteShotSeq?: number | null;
  isSimulating?: boolean;
  force?: boolean;
}): boolean {
  const {
    localSeq,
    remoteSeq,
    localPhase,
    remotePhase,
    localShotSeq,
    remoteShotSeq,
    isSimulating = false,
    force = false,
  } = params;

  if (force) return true;
  if (isSimulating) return false;
  if (remoteSeq <= localSeq) return false;

  // Guard against Carrom's shot -> settle race:
  // If we already settled locally (phase === 'aiming' or 'gameover'), reject
  // a server snapshot stuck in 'shooting' from the SAME shotSeq.
  if (
    remotePhase === 'shooting' &&
    (localPhase === 'aiming' || localPhase === 'gameover') &&
    typeof localShotSeq === 'number' &&
    typeof remoteShotSeq === 'number' &&
    remoteShotSeq <= localShotSeq
  ) {
    return false;
  }

  return true;
}

/**
 * Returns true if a local game has been stuck in an active transient phase
 * (e.g. Carrom `shooting` / `Rolling...`, dice rolling, etc.) past `maxMs`.
 */
export function isTransientPhaseStalled(params: {
  phaseStartedAtMs: number;
  nowMs?: number;
  maxDurationMs: number;
}): boolean {
  if (params.phaseStartedAtMs <= 0) return false;
  const now = params.nowMs ?? Date.now();
  return now - params.phaseStartedAtMs >= params.maxDurationMs;
}

/**
 * Reusable action/settlement watchdog controller.
 * Calling `arm()` cancels any prior timer; `disarm()` guarantees clean teardown.
 */
export interface ActionWatchdog {
  arm: (ms: number, onTimeout: () => void) => void;
  disarm: () => void;
  isArmed: () => boolean;
}

export function createActionWatchdog(): ActionWatchdog {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    arm(ms, onTimeout) {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      timer = setTimeout(() => {
        timer = null;
        onTimeout();
      }, ms);
    },
    disarm() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
    isArmed() {
      return timer !== null;
    },
  };
}

/**
 * Normalizes a 6-character room code for join validation and gives
 * user-friendly error copy.
 */
export function validateRoomCodeInput(raw: string): {
  valid: boolean;
  code: string;
  error: string | null;
} {
  const code = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length === 0) {
    return { valid: false, code, error: 'Enter the 6-character room code from your partner.' };
  }
  if (code.length !== 6) {
    return { valid: false, code, error: 'Room code must be exactly 6 characters.' };
  }
  if (!/^[A-Z2-9]{6}$/.test(code)) {
    return { valid: false, code, error: 'Room codes only use letters and digits 2–9 (no 0, 1, O, or I).' };
  }
  return { valid: true, code, error: null };
}

/**
 * Maps raw Edge Function/network errors from joining a room into crisp,
 * actionable UI messages.
 */
export function formatRoomJoinError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('not found')) {
    return 'Room not found. Double-check the 6-character code and try again.';
  }
  if (lower.includes('expired') || lower.includes('ended')) {
    return 'This room has expired or ended. Ask your partner to create a new room.';
  }
  if (lower.includes('full')) {
    return 'This room already has both players inside.';
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('timeout')) {
    return 'Connection issue. Check your mobile data or Wi-Fi and try again.';
  }
  return msg || 'Could not join room. Please try again.';
}

/**
 * Simple throttle helper returning true at most once per `intervalMs`.
 */
export function createThrottleGate(intervalMs: number): {
  allow: (force?: boolean, nowMs?: number) => boolean;
  reset: () => void;
} {
  let lastAllowed = 0;
  return {
    allow(force = false, nowMs = Date.now()) {
      if (force || nowMs - lastAllowed >= intervalMs) {
        lastAllowed = nowMs;
        return true;
      }
      return false;
    },
    reset() {
      lastAllowed = 0;
    },
  };
}
