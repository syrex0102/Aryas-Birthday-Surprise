/**
 * Server-authoritative multiplayer room & invitation client for ALL 8 games:
 * Ludo, Carrom, Snakes & Ladders, Pull the Rope, Dots & Boxes, Connect 4,
 * Memory Cards, and Tic-Tac-Toe.
 *
 * Also exposes reusable client helpers for the Couples Universe backend
 * (Together Mode activities, Couple Avatars, Interactive Love Story, Shared Mini-World)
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
  activity_type: 'idle' | 'game' | 'melody' | 'memories' | 'story' | 'world' | 'messenger';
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

export interface StoryProgressRow {
  id: string;
  vault_id: string;
  story_id: string;
  current_chapter_id: string;
  current_scene_id: string;
  unlocked_chapters: string[];
  unlocked_scenes: string[];
  affinity_score: number;
  ending_id: string | null;
  state_json: Record<string, unknown>;
  version: number;
  updated_at: string;
}

export interface StoryDecisionRow {
  id: string;
  vault_id: string;
  story_id: string;
  scene_id: string;
  choice_a_device_id: string | null;
  choice_a_role: string | null;
  choice_a_id: string | null;
  choice_a_at: string | null;
  choice_b_device_id: string | null;
  choice_b_role: string | null;
  choice_b_id: string | null;
  choice_b_at: string | null;
  resolution_status: 'waiting' | 'matched' | 'needs_consensus' | 'resolved';
  resolved_choice_id: string | null;
  resolution_rule: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorldSessionRow {
  id: string;
  vault_id: string;
  location_id: 'sunset' | 'garden' | 'music' | 'rooftop';
  time_of_day: 'dawn' | 'day' | 'golden' | 'twilight' | 'starlight';
  ambient_sound_enabled: boolean;
  shared_track_id: string | null;
  shared_interaction_json: Record<string, unknown>;
  player_a_device_id: string | null;
  player_a_x: number;
  player_a_y: number;
  player_a_pose: string;
  player_a_online_at: string | null;
  player_b_device_id: string | null;
  player_b_x: number;
  player_b_y: number;
  player_b_pose: string;
  player_b_online_at: string | null;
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

// ---------------------------------------------------------------------------
// Cooperative Interactive Love Story (M4)
// ---------------------------------------------------------------------------
export async function fetchStoryState(params: {
  vaultId: string;
  deviceId: string;
  storyId?: string;
}): Promise<{ progress: StoryProgressRow | null; decisions: StoryDecisionRow[] }> {
  return callRoomAction('story-get', params);
}

export async function submitStoryDecision(params: {
  vaultId: string;
  deviceId: string;
  storyId?: string;
  sceneId: string;
  choiceId: string;
}): Promise<{ decision: StoryDecisionRow }> {
  return callRoomAction('story-submit-decision', params);
}

export async function resolveStoryDecision(params: {
  vaultId: string;
  deviceId: string;
  storyId?: string;
  sceneId: string;
  resolvedChoiceId: string;
  resolutionRule?: string;
}): Promise<{ decision: StoryDecisionRow }> {
  return callRoomAction('story-resolve-decision', params);
}

export async function advanceStoryProgress(params: {
  vaultId: string;
  deviceId: string;
  storyId?: string;
  chapterId: string;
  sceneId: string;
  unlockedChapters: string[];
  unlockedScenes: string[];
  affinityScore: number;
  endingId?: string | null;
  state?: Record<string, unknown>;
}): Promise<{ progress: StoryProgressRow }> {
  return callRoomAction('story-advance', params);
}

// ---------------------------------------------------------------------------
// Shared Mini-World Sessions (M5)
// ---------------------------------------------------------------------------
export async function fetchWorldSession(params: {
  vaultId: string;
  deviceId: string;
}): Promise<{ session: WorldSessionRow }> {
  return callRoomAction('world-get', params);
}

export async function updateWorldSession(params: {
  vaultId: string;
  deviceId: string;
  locationId?: WorldSessionRow['location_id'];
  timeOfDay?: WorldSessionRow['time_of_day'];
  ambientSoundEnabled?: boolean;
  sharedTrackId?: string | null;
  interaction?: Record<string, unknown>;
  x?: number;
  y?: number;
  pose?: string;
}): Promise<{ session: WorldSessionRow }> {
  return callRoomAction('world-update', params);
}
