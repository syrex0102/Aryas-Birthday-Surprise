// Pure model for online game invitations and shared match state (Section 7).

export const GAME_INVITE_RECORD_TYPE = 'game_invite' as const;
export const GAME_MATCH_RECORD_TYPE = 'game_match' as const;

export interface GameInvitePayload {
  inviteId: string;
  gameId: string;
  gameName: string;
  hostRole: 'primary' | 'paired';
  hostDeviceId: string;
  hostName: string;
  guestName: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'expert';
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  respondedAt?: string | null;
}

export interface GameInviteRecordLike {
  id: string;
  recordType: string;
  ownerDeviceId: string;
  ownerRole: 'primary' | 'paired';
  deletedAt?: string | null;
  updatedAt: string;
  data: Record<string, unknown> | null;
}

export interface GameMatchPayload {
  matchId: string;
  gameId: string;
  inviteId: string;
  seats: Array<{ id: string; name: string; isBot: boolean }>;
  hostRole: 'primary' | 'paired';
  guestRole: 'primary' | 'paired';
  seq: number;
  state: unknown;
  actorRole: 'primary' | 'paired';
  updatedAtIso: string;
  finished: boolean;
  winnerIds: string[];
  rematchSeq: number;
  acceptedBy: string | null;
  declined: boolean;
}

export function buildInviteId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `invite-${Date.now().toString(36)}-${rand}`;
}

export function matchIdFromInvite(inviteId: string): string {
  return `match-${inviteId}`;
}

export function buildGameInvitePayload(params: {
  inviteId: string;
  gameId: string;
  gameName: string;
  hostRole: 'primary' | 'paired';
  hostDeviceId: string;
  hostName: string;
  guestName: string;
  difficulty: GameInvitePayload['difficulty'];
  createdAt?: string;
}): GameInvitePayload {
  return {
    inviteId: params.inviteId,
    gameId: params.gameId,
    gameName: params.gameName,
    hostRole: params.hostRole,
    hostDeviceId: params.hostDeviceId,
    hostName: params.hostName,
    guestName: params.guestName,
    difficulty: params.difficulty,
    status: 'pending',
    createdAt: params.createdAt ?? new Date().toISOString(),
    respondedAt: null,
  };
}

export function respondToInvite(
  invite: GameInvitePayload,
  status: 'accepted' | 'declined',
  at: string = new Date().toISOString(),
): GameInvitePayload {
  return { ...invite, status, respondedAt: at };
}

export function parseGameInvitePayload(raw: unknown): GameInvitePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.inviteId !== 'string' || !v.inviteId) return null;
  if (typeof v.gameId !== 'string' || !v.gameId) return null;
  const hostRole = v.hostRole === 'paired' ? 'paired' : v.hostRole === 'primary' ? 'primary' : null;
  if (!hostRole) return null;
  const status =
    v.status === 'accepted' ? 'accepted' : v.status === 'declined' ? 'declined' : 'pending';
  return {
    inviteId: v.inviteId,
    gameId: v.gameId,
    gameName: typeof v.gameName === 'string' ? v.gameName : v.gameId,
    hostRole,
    hostDeviceId: typeof v.hostDeviceId === 'string' ? v.hostDeviceId : '',
    hostName: typeof v.hostName === 'string' ? v.hostName : 'Partner',
    guestName: typeof v.guestName === 'string' ? v.guestName : 'Partner',
    difficulty:
      v.difficulty === 'easy' ||
      v.difficulty === 'medium' ||
      v.difficulty === 'hard' ||
      v.difficulty === 'expert'
        ? v.difficulty
        : 'medium',
    status,
    createdAt: typeof v.createdAt === 'string' ? v.createdAt : new Date(0).toISOString(),
    respondedAt: typeof v.respondedAt === 'string' ? v.respondedAt : null,
  };
}

/** Pending invites sent by the partner and not yet answered on this device. */
export function listIncomingInvites(
  records: GameInviteRecordLike[],
  myDeviceId: string | null,
  myRole: 'primary' | 'paired' | null,
): GameInvitePayload[] {
  if (!myDeviceId || !myRole) return [];
  return records
    .filter((rec) => rec.recordType === GAME_INVITE_RECORD_TYPE && !rec.deletedAt && rec.data)
    .filter(
      (rec) =>
        rec.ownerDeviceId.toLowerCase() !== myDeviceId.toLowerCase() &&
        rec.ownerRole !== myRole,
    )
    .map((rec) => parseGameInvitePayload(rec.data))
    .filter((p): p is GameInvitePayload => Boolean(p) && p!.status === 'pending')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Invites I sent that are still waiting for the partner. */
export function listOutgoingInvites(
  records: GameInviteRecordLike[],
  myDeviceId: string | null,
): GameInvitePayload[] {
  if (!myDeviceId) return [];
  return records
    .filter((rec) => rec.recordType === GAME_INVITE_RECORD_TYPE && !rec.deletedAt && rec.data)
    .filter((rec) => rec.ownerDeviceId.toLowerCase() === myDeviceId.toLowerCase())
    .map((rec) => parseGameInvitePayload(rec.data))
    .filter((p): p is GameInvitePayload => Boolean(p) && p!.status !== 'declined')
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function buildGameMatchPayload(params: {
  matchId: string;
  gameId: string;
  inviteId: string;
  seats: GameMatchPayload['seats'];
  hostRole: 'primary' | 'paired';
  guestRole: 'primary' | 'paired';
  state: unknown;
  actorRole: 'primary' | 'paired';
  finished: boolean;
  winnerIds: string[];
  updatedAtIso?: string;
}): GameMatchPayload {
  return {
    matchId: params.matchId,
    gameId: params.gameId,
    inviteId: params.inviteId,
    seats: params.seats,
    hostRole: params.hostRole,
    guestRole: params.guestRole,
    seq: 0,
    state: params.state,
    actorRole: params.actorRole,
    updatedAtIso: params.updatedAtIso ?? new Date().toISOString(),
    finished: params.finished,
    winnerIds: params.winnerIds,
    rematchSeq: 0,
    acceptedBy: null,
    declined: false,
  };
}

export function parseGameMatchPayload(raw: unknown): GameMatchPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.matchId !== 'string' || !v.matchId) return null;
  if (typeof v.gameId !== 'string' || !v.gameId) return null;
  if (!Array.isArray(v.seats)) return null;
  const seats = v.seats
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === 'object')
    .map((s) => ({
      id: typeof s.id === 'string' ? s.id : 'p0',
      name: typeof s.name === 'string' ? s.name : 'Player',
      isBot: Boolean(s.isBot),
    }));
  if (seats.length < 2) return null;
  const hostRole = v.hostRole === 'paired' ? 'paired' : v.hostRole === 'primary' ? 'primary' : null;
  const guestRole = v.guestRole === 'paired' ? 'paired' : v.guestRole === 'primary' ? 'primary' : null;
  if (!hostRole || !guestRole) return null;
  const actorRole = v.actorRole === 'paired' ? 'paired' : 'primary';
  if (v.state === undefined || v.state === null) return null;
  return {
    matchId: v.matchId,
    gameId: v.gameId,
    inviteId: typeof v.inviteId === 'string' ? v.inviteId : '',
    seats,
    hostRole,
    guestRole,
    seq: typeof v.seq === 'number' && Number.isFinite(v.seq) ? v.seq : 0,
    state: v.state,
    actorRole,
    updatedAtIso:
      typeof v.updatedAtIso === 'string' && !Number.isNaN(Date.parse(v.updatedAtIso))
        ? v.updatedAtIso
        : new Date(0).toISOString(),
    finished: Boolean(v.finished),
    winnerIds: Array.isArray(v.winnerIds)
      ? v.winnerIds.filter((w): w is string => typeof w === 'string')
      : [],
    rematchSeq: typeof v.rematchSeq === 'number' && Number.isFinite(v.rematchSeq) ? v.rematchSeq : 0,
    acceptedBy: typeof v.acceptedBy === 'string' ? v.acceptedBy : null,
    declined: Boolean(v.declined),
  };
}

export function markMatchAccepted(match: GameMatchPayload, deviceId: string): GameMatchPayload {
  return { ...match, acceptedBy: deviceId, declined: false, updatedAtIso: new Date().toISOString() };
}

export function markMatchDeclined(match: GameMatchPayload): GameMatchPayload {
  return { ...match, declined: true, updatedAtIso: new Date().toISOString() };
}

/** The seat id ("p0" or "p1") controlled by a role. */
export function seatIdForRole(role: 'primary' | 'paired', hostRole: 'primary' | 'paired'): 'p0' | 'p1' {
  return role === hostRole ? 'p0' : 'p1';
}

/** Apply a locally played action and return the next shared match payload. */
export function advanceMatch(
  current: GameMatchPayload,
  params: {
    actorRole: 'primary' | 'paired';
    nextState: unknown;
    finished: boolean;
    winnerIds: string[];
  },
): GameMatchPayload {
  return {
    ...current,
    seq: current.seq + 1,
    state: params.nextState,
    actorRole: params.actorRole,
    finished: params.finished,
    winnerIds: params.winnerIds,
    updatedAtIso: new Date().toISOString(),
  };
}

/** Accept a match update only if it is newer. */
export function shouldAdoptRemoteMatch(
  current: GameMatchPayload | null,
  remote: GameMatchPayload,
): boolean {
  if (!current) return true;
  if (remote.matchId !== current.matchId) return true;
  if (remote.rematchSeq !== current.rematchSeq) return remote.rematchSeq > current.rematchSeq;
  return remote.seq > current.seq;
}
