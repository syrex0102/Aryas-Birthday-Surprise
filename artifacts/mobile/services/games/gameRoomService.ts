/**
 * Server-authoritative multiplayer room & invitation client for ALL 8 games:
 * Ludo, Carrom, Snakes & Ladders, Pull the Rope, Dots & Boxes, Connect 4,
 * Memory Cards, and Tic-Tac-Toe.
 *
 * Also exposes reusable client helpers for the Couples Universe backend
 * (Together Mode activities and Couple Avatars)
 * routed through the single authenticated `game-rooms` Supabase Edge Function.
 */
import { invokeVaultEdgeAction, isVaultSyncConfigured } from '@/modules/private-vault/VaultSyncService';
import type { MatchLifecycleState } from './matchStateMachine';

export type MultiplayerGameType =
  | 'ludo'
  | 'carrom'
  | 'snakes'
  | 'rope'
  | 'dots'
  | 'connect4'
  | 'cardmatch'
  | 'tictactoe';

export interface GameRoomRow {
  id: string;
  vault_id: string;
  room_code: string;
  game_type: MultiplayerGameType;
  mode: string;
  status: 'waiting' | 'playing' | 'finished' | 'abandoned';
  match_stage?: 'MATCH_CREATED' | 'BOTH_PLAYERS_JOINED' | 'BOTH_PLAYERS_READY' | 'GAME_STARTED' | 'FINISHED' | 'ABANDONED';
  invite_id?: string | null;
  host_device_id: string;
  host_name: string;
  guest_device_id: string | null;
  guest_name: string | null;
  host_ready: boolean;
  guest_ready: boolean;
  host_last_seen_at: string;
  guest_last_seen_at: string | null;
  turn_seat: 0 | 1;
  seq: number;
  state_json: Record<string, unknown>;
  rules_json: Record<string, unknown>;
  winner_seat: 0 | 1 | null;
  winner_label: string | null;
  end_reason: string | null;
  rematch_votes: string[];
  started_at?: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface GameInviteRow {
  id: string;
  vault_id: string;
  game_type: MultiplayerGameType;
  mode: string;
  label: string | null;
  status: Exclude<MatchLifecycleState, 'IDLE'>;
  host_device_id: string;
  host_name: string;
  target_device_id: string | null;
  accepted_by_device_id: string | null;
  accepted_by_name: string | null;
  match_id: string | null;
  rules_json: Record<string, unknown>;
  idempotency_key: string;
  delivered_at: string | null;
  accepted_at: string | null;
  started_at: string | null;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface SharedActivityRow {
  id: string;
  vault_id: string;
  device_id: string;
  role: 'primary' | 'paired';
  actor_name: string;
  activity_type: 'idle' | 'game' | 'melody' | 'memories' | 'messenger';
  activity_ref: string | null;
  activity_title: string;
  status: 'active' | 'ended';
  metadata_json: Record<string, unknown>;
  started_at: string;
  updated_at: string;
}

export interface CoupleAvatarRow {
  id: string;
  vault_id: string;
  device_id: string;
  avatar_slot: 'anup' | 'arya';
  owner_name: string;
  config_json: Record<string, unknown>;
  pose: string;
  expression: string;
  version: number;
  updated_at: string;
}

export interface RoomActionResult {
  duplicate?: boolean;
  conflict?: boolean;
  room: GameRoomRow;
  action?: Record<string, unknown>;
}

async function callRoomAction<T>(
  action: string,
  payload: Record<string, unknown>,
): Promise<T> {
  if (!isVaultSyncConfigured()) {
    throw new Error('Online multiplayer requires an active Supabase connection.');
  }
  return invokeVaultEdgeAction<T>(action, payload, 'game-rooms');
}

export function makeIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

// ---------------------------------------------------------------------------
// Authoritative Game Invitations (M1)
// ---------------------------------------------------------------------------
export async function createGameInvite(params: {
  vaultId: string;
  deviceId: string;
  gameType: MultiplayerGameType;
  mode: string;
  label: string;
  hostName: string;
  idempotencyKey?: string;
  rules?: Record<string, unknown>;
  targetDeviceId?: string;
}): Promise<{ invite: GameInviteRow; duplicate?: boolean }> {
  return callRoomAction('game-invite-create', {
    ...params,
    idempotencyKey: params.idempotencyKey ?? makeIdempotencyKey('invite'),
  });
}

export async function listGameInvites(params: {
  vaultId: string;
  deviceId: string;
}): Promise<{ invites: GameInviteRow[]; rooms: GameRoomRow[] }> {
  return callRoomAction('game-invite-list', params);
}

export async function ackGameInvite(params: {
  vaultId: string;
  deviceId: string;
  inviteId: string;
}): Promise<{ invite: GameInviteRow }> {
  return callRoomAction('game-invite-ack', params);
}

export async function cancelGameInvite(params: {
  vaultId: string;
  deviceId: string;
  inviteId: string;
}): Promise<{ cancelled: boolean; invite?: GameInviteRow }> {
  return callRoomAction('game-invite-cancel', params);
}

export async function declineGameInvite(params: {
  vaultId: string;
  deviceId: string;
  inviteId: string;
}): Promise<{ declined: boolean; invite?: GameInviteRow }> {
  return callRoomAction('game-invite-decline', params);
}

export async function acceptGameInvite(params: {
  vaultId: string;
  deviceId: string;
  inviteId: string;
  guestName: string;
  initialState?: Record<string, unknown>;
}): Promise<{ invite: GameInviteRow; room: GameRoomRow; seat: 1; duplicate?: boolean }> {
  return callRoomAction('game-invite-accept', params);
}

export async function confirmGameRoomReady(params: {
  vaultId: string;
  deviceId: string;
  roomId: string;
  initialState?: Record<string, unknown>;
}): Promise<{ room: GameRoomRow; seat: 0 | 1; started: boolean }> {
  return callRoomAction('game-room-ready', params);
}

// ---------------------------------------------------------------------------
// Authoritative Game Rooms
// ---------------------------------------------------------------------------
export async function createGameRoom(params: {
  vaultId: string;
  deviceId: string;
  gameType: MultiplayerGameType;
  mode: string;
  hostName: string;
  rules?: Record<string, unknown>;
  initialState?: Record<string, unknown>;
}): Promise<{ room: GameRoomRow; seat: 0 }> {
  return callRoomAction('game-room-create', params);
}

export async function joinGameRoom(params: {
  vaultId: string;
  deviceId: string;
  roomCode: string;
  guestName: string;
}): Promise<{ room: GameRoomRow; seat: 0 | 1; reconnected: boolean }> {
  return callRoomAction('game-room-join', params);
}

export async function listActiveGameRooms(params: {
  vaultId: string;
  deviceId: string;
}): Promise<{ rooms: GameRoomRow[] }> {
  return callRoomAction('game-room-list', params);
}

export async function syncGameRoom(params: {
  vaultId: string;
  deviceId: string;
  roomId?: string;
  roomCode?: string;
}): Promise<{ room: GameRoomRow; seat: 0 | 1 }> {
  return callRoomAction('game-room-sync', params);
}

export async function startGameRoom(params: {
  vaultId: string;
  deviceId: string;
  roomId: string;
  initialState?: Record<string, unknown>;
}): Promise<{ room: GameRoomRow; alreadyStarted?: boolean }> {
  return callRoomAction('game-room-start', params);
}

export async function sendGameRoomAction(params: {
  vaultId: string;
  deviceId: string;
  roomId: string;
  actionType: 'roll' | 'move' | 'shot' | 'settle' | 'pull';
  expectedSeq: number;
  idempotencyKey: string;
  payload: Record<string, unknown>;
}): Promise<RoomActionResult> {
  return callRoomAction('game-room-action', params);
}

export async function sendGameRoomHeartbeat(params: {
  vaultId: string;
  deviceId: string;
  roomId: string;
}): Promise<{ room: GameRoomRow; opponentOfflineSec: number | null }> {
  return callRoomAction('game-room-heartbeat', params);
}

export async function leaveGameRoom(params: {
  vaultId: string;
  deviceId: string;
  roomId: string;
}): Promise<{ left: boolean; room?: GameRoomRow }> {
  return callRoomAction('game-room-leave', params);
}

export async function claimDisconnectForfeit(params: {
  vaultId: string;
  deviceId: string;
  roomId: string;
}): Promise<{ room: GameRoomRow }> {
  return callRoomAction('game-room-forfeit', params);
}

export async function voteGameRoomRematch(params: {
  vaultId: string;
  deviceId: string;
  roomId: string;
  initialState?: Record<string, unknown>;
}): Promise<{ restarted: boolean; room: GameRoomRow }> {
  return callRoomAction('game-room-rematch', params);
}

// ---------------------------------------------------------------------------
// Together Mode: Shared Activities (M2)
// ---------------------------------------------------------------------------
export async function setSharedActivity(params: {
  vaultId: string;
  deviceId: string;
  actorName: string;
  activityType: SharedActivityRow['activity_type'];
  activityTitle: string;
  activityRef?: string;
  metadata?: Record<string, unknown>;
}): Promise<{ activity: SharedActivityRow }> {
  return callRoomAction('activity-set', params);
}

export async function listSharedActivities(params: {
  vaultId: string;
  deviceId: string;
}): Promise<{ activities: SharedActivityRow[] }> {
  return callRoomAction('activity-list', params);
}

// ---------------------------------------------------------------------------
// Couple Avatars (M3)
// ---------------------------------------------------------------------------
export async function fetchCoupleAvatars(params: {
  vaultId: string;
  deviceId: string;
}): Promise<{ avatars: CoupleAvatarRow[] }> {
  return callRoomAction('avatar-get', params);
}

export async function saveCoupleAvatar(params: {
  vaultId: string;
  deviceId: string;
  avatarSlot: 'anup' | 'arya';
  ownerName: string;
  config: Record<string, unknown>;
  pose?: string;
  expression?: string;
}): Promise<{ avatar: CoupleAvatarRow }> {
  return callRoomAction('avatar-save', params);
}
