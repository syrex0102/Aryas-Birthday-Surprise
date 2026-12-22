/**
 * Pure, deterministic state machine model for Project Arya's single authoritative
 * multiplayer invitation & match lifecycle across ALL 8 games.
 *
 * Required progression:
 *   IDLE → INVITATION_SENT → INVITATION_RECEIVED → ACCEPTED → MATCH_CREATED
 *        → BOTH_PLAYERS_JOINED → BOTH_PLAYERS_READY → GAME_STARTED
 */

export type MatchLifecycleState =
  | 'IDLE'
  | 'INVITATION_SENT'
  | 'INVITATION_RECEIVED'
  | 'ACCEPTED'
  | 'MATCH_CREATED'
  | 'BOTH_PLAYERS_JOINED'
  | 'BOTH_PLAYERS_READY'
  | 'GAME_STARTED'
  | 'DECLINED'
  | 'CANCELLED'
  | 'EXPIRED';

export const MATCH_STAGE_ORDER: ReadonlyArray<MatchLifecycleState> = [
  'IDLE',
  'INVITATION_SENT',
  'INVITATION_RECEIVED',
  'ACCEPTED',
  'MATCH_CREATED',
  'BOTH_PLAYERS_JOINED',
  'BOTH_PLAYERS_READY',
  'GAME_STARTED',
] as const;

const TERMINAL_STATES = new Set<MatchLifecycleState>(['DECLINED', 'CANCELLED', 'EXPIRED']);

const ALLOWED_TRANSITIONS: Record<MatchLifecycleState, ReadonlyArray<MatchLifecycleState>> = {
  IDLE: ['INVITATION_SENT', 'INVITATION_RECEIVED'],
  INVITATION_SENT: ['INVITATION_RECEIVED', 'ACCEPTED', 'MATCH_CREATED', 'BOTH_PLAYERS_JOINED', 'DECLINED', 'CANCELLED', 'EXPIRED'],
  INVITATION_RECEIVED: ['ACCEPTED', 'MATCH_CREATED', 'BOTH_PLAYERS_JOINED', 'DECLINED', 'CANCELLED', 'EXPIRED'],
  ACCEPTED: ['MATCH_CREATED', 'BOTH_PLAYERS_JOINED', 'CANCELLED', 'EXPIRED'],
  MATCH_CREATED: ['BOTH_PLAYERS_JOINED', 'BOTH_PLAYERS_READY', 'GAME_STARTED', 'CANCELLED'],
  BOTH_PLAYERS_JOINED: ['BOTH_PLAYERS_READY', 'GAME_STARTED', 'CANCELLED'],
  BOTH_PLAYERS_READY: ['GAME_STARTED', 'CANCELLED'],
  GAME_STARTED: [],
  DECLINED: ['IDLE'],
  CANCELLED: ['IDLE'],
  EXPIRED: ['IDLE'],
};

export function canTransitionMatchState(
  from: MatchLifecycleState,
  to: MatchLifecycleState,
): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isActiveMatchHandshake(state: MatchLifecycleState): boolean {
  return !TERMINAL_STATES.has(state) && state !== 'IDLE' && state !== 'GAME_STARTED';
}

export function shouldEnterGameScreen(params: {
  roomStatus?: string | null;
  matchStage?: string | null;
  hostReady?: boolean;
  guestReady?: boolean;
  hostDeviceId?: string | null;
  guestDeviceId?: string | null;
}): boolean {
  if (params.roomStatus === 'playing') return true;
  if (params.matchStage === 'GAME_STARTED') return true;
  return Boolean(
    params.hostDeviceId &&
    params.guestDeviceId &&
    params.hostReady &&
    params.guestReady &&
    params.roomStatus !== 'abandoned' &&
    params.roomStatus !== 'finished',
  );
}

export function describeMatchStage(state: MatchLifecycleState, isHost: boolean): string {
  switch (state) {
    case 'INVITATION_SENT':
      return isHost ? 'Sending invitation…' : 'New game invitation';
    case 'INVITATION_RECEIVED':
      return isHost ? 'Delivered! Waiting for partner to accept…' : 'Tap Accept & Play to join';
    case 'ACCEPTED':
      return 'Accepted! Creating shared match…';
    case 'MATCH_CREATED':
      return 'Match created · Syncing both devices…';
    case 'BOTH_PLAYERS_JOINED':
      return 'Both players joined · Confirming ready…';
    case 'BOTH_PLAYERS_READY':
      return 'Both ready! Starting match…';
    case 'GAME_STARTED':
      return 'Match started!';
    case 'DECLINED':
      return 'Invitation declined.';
    case 'CANCELLED':
      return 'Invitation cancelled.';
    case 'EXPIRED':
      return 'Invitation expired.';
    default:
      return '';
  }
}

/** Deduplicate incoming invite events by ID + status + updated_at timestamp. */
export function buildInviteEventFingerprint(invite: {
  id: string;
  status: string;
  updated_at?: string;
}): string {
  return `${invite.id}:${invite.status}:${invite.updated_at ?? ''}`;
}
