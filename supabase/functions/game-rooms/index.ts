import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

type UserIdentity = { id: string };

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const VALID_GAME_TYPES = [
  'ludo',
  'carrom',
  'snakes',
  'rope',
  'dots',
  'connect4',
  'cardmatch',
  'tictactoe',
  'airhockey',
  'chess',
] as const;

const GAME_LABELS: Record<string, string> = {
  carrom: 'Carrom',
  ludo: 'Ludo',
  snakes: 'Snakes & Ladders',
  rope: 'Pull the Rope',
  dots: 'Dots & Boxes',
  connect4: 'Connect 4',
  cardmatch: 'Memory Cards',
  tictactoe: 'Tic-Tac-Toe',
  airhockey: 'Air Hockey',
  chess: 'Chess',
};

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const INVITE_TTL_MS = 90_000;
const ACTIVE_INVITE_STATUSES = [
  'INVITATION_SENT',
  'INVITATION_RECEIVED',
  'ACCEPTED',
  'MATCH_CREATED',
  'BOTH_PLAYERS_JOINED',
  'BOTH_PLAYERS_READY',
] as const;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function requireRecord(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, name: string, maximum = 16384): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maximum) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  return value;
}

function requireUuid(value: unknown, name: string): string {
  const uuid = requireString(value, name, 36);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(uuid)) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  return uuid.toLowerCase();
}

function sanitizeName(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim().slice(0, 40)
    : fallback;
}

function createRoomCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const rand = new Uint8Array(6);
  crypto.getRandomValues(rand);
  return Array.from(rand, (b) => alphabet[b % alphabet.length]).join('');
}

function createAdminClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) {
    throw new RequestError('The game-rooms service is not configured.', 503);
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function authenticatedUser(request: Request, admin: SupabaseClient): Promise<UserIdentity> {
  const authorization = request.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match) throw new RequestError('Authentication is required.', 401);
  const { data, error } = await admin.auth.getUser(match[1]);
  if (error || !data.user) throw new RequestError('Authentication is invalid.', 401);
  return { id: data.user.id };
}

function throwDatabaseError(
  error: { message: string; code?: string } | null,
  message: string,
): void {
  if (error) {
    console.error(message, error.code, error.message);
    throw new RequestError(message, 409);
  }
}

async function authorizeDevice(
  admin: SupabaseClient,
  user: UserIdentity,
  vaultId: string,
  deviceId: string,
) {
  const { data, error } = await admin
    .from('private_vault_devices')
    .select('vault_id,device_id,role,auth_user_id,authorized_at,revoked_at')
    .eq('vault_id', vaultId)
    .eq('device_id', deviceId)
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (error) throw new RequestError('The device could not be authorized.', 500);
  if (data && data.revoked_at !== null) throw new RequestError('device_revoked', 403);
  if (!data || data.authorized_at === null) {
    throw new RequestError('This device is not authorized for the vault.', 403);
  }
  return data;
}

async function enforceRateLimit(
  admin: SupabaseClient,
  bucketKey: string,
  windowSeconds: number,
  maxRequests: number,
  message: string,
) {
  const { data, error } = await admin.rpc('check_and_increment_rate_limit', {
    p_bucket_key: bucketKey,
    p_window_seconds: windowSeconds,
    p_max_requests: maxRequests,
  });
  if (error) {
    console.error('Rate-limit RPC failed.', error.message);
    return;
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (row && row.allowed === false) {
    const retryAfter = Number(row.retry_after_seconds ?? windowSeconds);
    throw new RequestError(`${message} Retry in ${Math.max(1, retryAfter)}s.`, 429);
  }
}

async function expireStaleInvites(admin: SupabaseClient, vaultId: string, nowIso: string) {
  await admin
    .from('game_invites')
    .update({ status: 'EXPIRED', updated_at: nowIso })
    .eq('vault_id', vaultId)
    .in('status', ['INVITATION_SENT', 'INVITATION_RECEIVED'])
    .lt('expires_at', nowIso);

  // Also clear any zombie ACCEPTED/MATCH_CREATED/BOTH_PLAYERS_* invites that never launched
  const staleHandshakeCutoff = new Date(Date.now() - 2 * 60_000).toISOString();
  await admin
    .from('game_invites')
    .update({ status: 'EXPIRED', updated_at: nowIso })
    .eq('vault_id', vaultId)
    .in('status', ['ACCEPTED', 'MATCH_CREATED', 'BOTH_PLAYERS_JOINED', 'BOTH_PLAYERS_READY'])
    .lt('updated_at', staleHandshakeCutoff);
}

async function sendGameInvitePush(
  admin: SupabaseClient,
  params: {
    vaultId: string;
    inviteId: string;
    senderDeviceId: string;
    senderName: string;
    gameType: string;
    mode: string;
    label: string;
  },
) {
  try {
    const eventId = `game_invite:${params.inviteId}`;
    const { error: ledErr } = await admin.from('private_push_events').insert({
      event_id: eventId,
      vault_id: params.vaultId,
      event_kind: 'game_invite',
    });
    if (ledErr && (ledErr as { code?: string }).code === '23505') return;

    const { data: devices } = await admin
      .from('private_vault_devices')
      .select('device_id')
      .eq('vault_id', params.vaultId)
      .is('revoked_at', null)
      .not('authorized_at', 'is', null)
      .neq('device_id', params.senderDeviceId);

    const recipientIds = (devices ?? []).map((d) => String(d.device_id));
    if (recipientIds.length === 0) return;

    const { data: tokens } = await admin
      .from('private_push_tokens')
      .select('token,notification_prefs')
      .eq('vault_id', params.vaultId)
      .eq('enabled', true)
      .in('device_id', recipientIds);

    const messages = (tokens ?? [])
      .filter((row) => typeof row.token === 'string' && row.token.length > 0)
      .map((row) => {
        const prefs = (row.notification_prefs && typeof row.notification_prefs === 'object')
          ? row.notification_prefs as Record<string, unknown>
          : {};
        return {
          to: String(row.token),
          title: `${params.senderName} invited you to play!`,
          body: `Tap to join ${params.label}.`,
          sound: prefs.sound === false ? undefined : 'default',
          priority: 'high',
          channelId: 'private_messages',
          ttl: 90,
          data: {
            type: 'game_invite',
            inviteId: params.inviteId,
            gameType: params.gameType,
            mode: params.mode,
          },
        };
      });
    if (messages.length === 0) return;

    const res = await fetch(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
    if (!res.ok) {
      console.warn('Game invite Expo push HTTP error:', res.status);
      return;
    }
    const json = await res.json().catch(() => null) as {
      data?: Array<{ status?: string; details?: { error?: string } }>;
    } | null;
    const staleTokens: string[] = [];
    (json?.data ?? []).forEach((ticket, i) => {
      if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
        const tok = messages[i]?.to;
        if (tok) staleTokens.push(tok);
      }
    });
    if (staleTokens.length > 0) {
      await admin.from('private_push_tokens').delete().in('token', staleTokens);
    }
  } catch (err) {
    console.warn('Game invite push failed:', err instanceof Error ? err.message : 'unknown');
  }
}

async function createUniqueGameRoom(
  admin: SupabaseClient,
  params: {
    vaultId: string;
    gameType: string;
    mode: string;
    hostDeviceId: string;
    hostName: string;
    guestDeviceId?: string | null;
    guestName?: string | null;
    hostReady: boolean;
    guestReady: boolean;
    status?: 'waiting' | 'playing';
    startedAt?: string | null;
    matchStage: string;
    inviteId?: string | null;
    rulesJson: Record<string, unknown>;
    initialState: Record<string, unknown>;
    nowIso: string;
  },
): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const roomCode = createRoomCode();
    const { data, error } = await admin
      .from('game_rooms')
      .insert({
        vault_id: params.vaultId,
        room_code: roomCode,
        game_type: params.gameType,
        mode: params.mode,
        status: params.status ?? 'waiting',
        match_stage: params.matchStage,
        invite_id: params.inviteId ?? null,
        host_device_id: params.hostDeviceId,
        host_name: params.hostName,
        host_ready: params.hostReady,
        host_last_seen_at: params.nowIso,
        guest_device_id: params.guestDeviceId ?? null,
        guest_name: params.guestName ?? null,
        guest_ready: params.guestReady,
        guest_last_seen_at: params.guestDeviceId ? params.nowIso : null,
        started_at: params.startedAt ?? null,
        turn_seat: 0,
        seq: params.status === 'playing' ? 1 : 0,
        state_json: params.initialState,
        rules_json: params.rulesJson,
        expires_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        updated_at: params.nowIso,
      })
      .select('*')
      .single();
    if (!error && data) {
      return data as Record<string, unknown>;
    }
    if (error && (error as { code?: string }).code !== '23505') {
      throwDatabaseError(error, 'Could not create multiplayer room.');
    }
  }
  throw new RequestError('Could not allocate a unique room code. Please retry.', 503);
}

async function handleAction(
  admin: SupabaseClient,
  user: UserIdentity,
  action: string,
  body: Record<string, unknown>,
) {
  switch (action) {
    // -----------------------------------------------------------------------
    // Authoritative Game Invites (M1)
    // -----------------------------------------------------------------------
    case 'game-invite-create': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const gameType = typeof body.gameType === 'string' && (VALID_GAME_TYPES as readonly string[]).includes(body.gameType)
        ? body.gameType
        : '';
      if (!gameType) throw new RequestError('Invalid game type.', 400);
      const mode = requireString(body.mode, 'Game mode', 48);
      const hostName = sanitizeName(body.hostName, 'Player 1');
      const label = typeof body.label === 'string' && body.label.trim().length > 0
        ? body.label.trim().slice(0, 64)
        : (GAME_LABELS[gameType] ?? gameType);
      const idempotencyKey = typeof body.idempotencyKey === 'string' && body.idempotencyKey.length > 0
        ? body.idempotencyKey.slice(0, 128)
        : `inv-${deviceId}-${Date.now()}`;
      const rulesJson = body.rules && typeof body.rules === 'object' ? body.rules as Record<string, unknown> : {};
      const targetDeviceId = typeof body.targetDeviceId === 'string' && body.targetDeviceId.length > 0
        ? requireUuid(body.targetDeviceId, 'Target device ID')
        : null;

      await authorizeDevice(admin, user, vaultId, deviceId);
      await enforceRateLimit(admin, `game_invite:${deviceId}`, 60, 20, 'Too many game invites sent.');

      const nowIso = new Date().toISOString();
      await expireStaleInvites(admin, vaultId, nowIso);

      // Idempotency return
      const { data: existingIdem } = await admin
        .from('game_invites')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (existingIdem) return { invite: existingIdem, duplicate: true };

      // Cancel any older active outgoing invites from this host device so only one stays live
      await admin
        .from('game_invites')
        .update({ status: 'CANCELLED', updated_at: nowIso })
        .eq('vault_id', vaultId)
        .eq('host_device_id', deviceId)
        .in('status', ['INVITATION_SENT', 'INVITATION_RECEIVED']);

      const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
      const { data: invite, error } = await admin
        .from('game_invites')
        .insert({
          vault_id: vaultId,
          game_type: gameType,
          mode,
          label,
          status: 'INVITATION_SENT',
          host_device_id: deviceId,
          host_name: hostName,
          target_device_id: targetDeviceId,
          rules_json: rulesJson,
          idempotency_key: idempotencyKey,
          expires_at: expiresAt,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      throwDatabaseError(error, 'Could not create game invitation.');

      // Fire Expo push fallback (deduplicated via private_push_events)
      await sendGameInvitePush(admin, {
        vaultId,
        inviteId: String(invite.id),
        senderDeviceId: deviceId,
        senderName: hostName,
        gameType,
        mode,
        label,
      });

      return { invite };
    }

    case 'game-invite-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);
      const nowIso = new Date().toISOString();
      await expireStaleInvites(admin, vaultId, nowIso);

      const recentStartedCutoff = new Date(Date.now() - 300_000).toISOString();
      const { data: invites, error } = await admin
        .from('game_invites')
        .select('*')
        .eq('vault_id', vaultId)
        .or(`status.in.(${ACTIVE_INVITE_STATUSES.join(',')}),and(status.eq.GAME_STARTED,started_at.gte.${recentStartedCutoff})`)
        .order('updated_at', { ascending: false })
        .limit(12);
      throwDatabaseError(error, 'Could not list game invitations.');

      // Also include any recently updated rooms referenced by those invites
      const matchIds = (invites ?? [])
        .map((inv) => inv.match_id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
      let rooms: Record<string, unknown>[] = [];
      if (matchIds.length > 0) {
        const { data: roomRows } = await admin
          .from('game_rooms')
          .select('*')
          .in('id', matchIds);
        rooms = (roomRows ?? []) as Record<string, unknown>[];
      }
      return { invites: invites ?? [], rooms };
    }

    case 'game-invite-ack': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const inviteId = requireUuid(body.inviteId, 'Invite ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: invite, error } = await admin
        .from('game_invites')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', inviteId)
        .maybeSingle();
      throwDatabaseError(error, 'Invite lookup failed.');
      if (!invite) throw new RequestError('Invitation not found.', 404);
      if (invite.host_device_id === deviceId) return { invite };

      if (invite.status === 'INVITATION_SENT') {
        const nowIso = new Date().toISOString();
        const { data: updated } = await admin
          .from('game_invites')
          .update({
            status: 'INVITATION_RECEIVED',
            delivered_at: invite.delivered_at ?? nowIso,
            updated_at: nowIso,
          })
          .eq('id', inviteId)
          .eq('status', 'INVITATION_SENT')
          .select('*')
          .maybeSingle();
        return { invite: updated ?? invite };
      }
      return { invite };
    }

    case 'game-invite-cancel': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const inviteId = requireUuid(body.inviteId, 'Invite ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: invite } = await admin
        .from('game_invites')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', inviteId)
        .maybeSingle();
      if (!invite) return { cancelled: true };
      if (invite.host_device_id !== deviceId) {
        throw new RequestError('Only the sender can cancel this invitation.', 403);
      }
      const nowIso = new Date().toISOString();
      const { data: updated } = await admin
        .from('game_invites')
        .update({ status: 'CANCELLED', updated_at: nowIso })
        .eq('id', inviteId)
        .in('status', ['INVITATION_SENT', 'INVITATION_RECEIVED'])
        .select('*')
        .maybeSingle();
      return { cancelled: true, invite: updated ?? invite };
    }

    case 'game-invite-decline': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const inviteId = requireUuid(body.inviteId, 'Invite ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: invite } = await admin
        .from('game_invites')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', inviteId)
        .maybeSingle();
      if (!invite) return { declined: true };
      if (invite.host_device_id === deviceId) {
        throw new RequestError('Use cancel for your own outgoing invitation.', 400);
      }
      const nowIso = new Date().toISOString();
      const { data: updated } = await admin
        .from('game_invites')
        .update({
          status: 'DECLINED',
          accepted_by_device_id: deviceId,
          updated_at: nowIso,
        })
        .eq('id', inviteId)
        .in('status', ['INVITATION_SENT', 'INVITATION_RECEIVED'])
        .select('*')
        .maybeSingle();
      return { declined: true, invite: updated ?? invite };
    }

    case 'game-invite-accept': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const inviteId = requireUuid(body.inviteId, 'Invite ID');
      const guestName = sanitizeName(body.guestName, 'Player 2');
      const initialState = body.initialState && typeof body.initialState === 'object'
        ? body.initialState as Record<string, unknown>
        : {};
      await authorizeDevice(admin, user, vaultId, deviceId);

      const nowIso = new Date().toISOString();
      await expireStaleInvites(admin, vaultId, nowIso);

      const { data: invite, error } = await admin
        .from('game_invites')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', inviteId)
        .maybeSingle();
      throwDatabaseError(error, 'Invite lookup failed.');
      if (!invite) throw new RequestError('Invitation not found.', 404);
      if (invite.host_device_id === deviceId) {
        throw new RequestError('You cannot accept your own invitation.', 400);
      }

      // Idempotent accept: if a match was already created for this invite, return the exact same match!
      if (invite.match_id) {
        const { data: existingRoom } = await admin
          .from('game_rooms')
          .select('*')
          .eq('id', invite.match_id)
          .maybeSingle();
        if (existingRoom) {
          return { invite, room: existingRoom, seat: 1, duplicate: true };
        }
      }

      if (invite.status === 'EXPIRED' || new Date(invite.expires_at).getTime() < Date.now()) {
        await admin.from('game_invites').update({ status: 'EXPIRED', updated_at: nowIso }).eq('id', inviteId);
        throw new RequestError('This invitation has expired.', 410);
      }
      if (invite.status === 'CANCELLED') throw new RequestError('The host cancelled this invitation.', 410);
      if (invite.status === 'DECLINED') throw new RequestError('This invitation was already declined.', 410);

      // Step 1: Atomically claim acceptance (also recover stuck ACCEPTED invites with null match_id)
      const { data: claimed, error: claimErr } = await admin
        .from('game_invites')
        .update({
          status: 'ACCEPTED',
          accepted_by_device_id: deviceId,
          accepted_by_name: guestName,
          accepted_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', inviteId)
        .is('match_id', null)
        .in('status', ['INVITATION_SENT', 'INVITATION_RECEIVED', 'ACCEPTED'])
        .select('*')
        .maybeSingle();
      throwDatabaseError(claimErr, 'Could not accept invitation.');

      if (!claimed) {
        // Race loser: re-read invite and return the single match created by winner
        const { data: reread } = await admin.from('game_invites').select('*').eq('id', inviteId).single();
        if (reread?.match_id) {
          const { data: existingRoom } = await admin.from('game_rooms').select('*').eq('id', reread.match_id).single();
          if (existingRoom) return { invite: reread, room: existingRoom, seat: 1, duplicate: true };
        }
        throw new RequestError('Invitation is no longer available.', 409);
      }

      // Step 2: Create EXACTLY ONE authoritative game_rooms match with BOTH players
      // marked ready & GAME_STARTED immediately so both phones launch in ONE round-trip!
      let room: Record<string, unknown>;
      try {
        room = await createUniqueGameRoom(admin, {
          vaultId,
          gameType: String(invite.game_type),
          mode: String(invite.mode),
          hostDeviceId: String(invite.host_device_id),
          hostName: String(invite.host_name),
          guestDeviceId: deviceId,
          guestName,
          hostReady: true,
          guestReady: true,
          status: 'playing',
          startedAt: nowIso,
          matchStage: 'GAME_STARTED',
          inviteId: String(invite.id),
          rulesJson: (invite.rules_json && typeof invite.rules_json === 'object') ? invite.rules_json as Record<string, unknown> : {},
          initialState,
          nowIso,
        });
      } catch (roomErr) {
        // Roll back invite so it never gets stuck permanently in ACCEPTED with match_id = null
        await admin
          .from('game_invites')
          .update({
            status: 'INVITATION_RECEIVED',
            updated_at: new Date().toISOString(),
          })
          .eq('id', inviteId)
          .is('match_id', null);
        throw roomErr;
      }

      const matchId = String(room.id);

      // Step 3: Link match_id onto invite and immediately transition -> GAME_STARTED
      const { data: linkedInvite } = await admin
        .from('game_invites')
        .update({
          match_id: matchId,
          status: 'GAME_STARTED',
          started_at: nowIso,
          updated_at: nowIso,
        })
        .eq('id', inviteId)
        .select('*')
        .single();

      return {
        invite: linkedInvite ?? { ...claimed, match_id: matchId, status: 'GAME_STARTED', started_at: nowIso },
        room,
        seat: 1,
      };
    }

    case 'game-room-ready': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      throwDatabaseError(error, 'Room lookup failed.');
      if (!room) throw new RequestError('Match room not found.', 404);

      const seat: 0 | 1 | -1 = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (seat === -1) throw new RequestError('You are not a member of this match.', 403);
      if (room.status === 'abandoned' || room.status === 'finished') {
        return { room, seat, started: false };
      }

      const nowIso = new Date().toISOString();
      const nextHostReady = seat === 0 ? true : Boolean(room.host_ready);
      const nextGuestReady = seat === 1 ? true : Boolean(room.guest_ready);
      const bothReady = Boolean(room.host_device_id && room.guest_device_id && nextHostReady && nextGuestReady);

      const hasInitialState = body.initialState && typeof body.initialState === 'object' && Object.keys(body.initialState as Record<string, unknown>).length > 0;
      const roomHasState = room.state_json && typeof room.state_json === 'object' && Object.keys(room.state_json as Record<string, unknown>).length > 0;
      const nextState = (!roomHasState && hasInitialState)
        ? body.initialState as Record<string, unknown>
        : (room.state_json as Record<string, unknown>);

      const patch: Record<string, unknown> = {
        host_ready: nextHostReady,
        guest_ready: nextGuestReady,
        state_json: nextState,
        updated_at: nowIso,
        ...(seat === 0 ? { host_last_seen_at: nowIso } : { guest_last_seen_at: nowIso }),
      };

      if (bothReady && room.status === 'waiting') {
        patch.status = 'playing';
        patch.match_stage = 'GAME_STARTED';
        patch.started_at = nowIso;
        patch.seq = Number(room.seq ?? 0) + 1;
        patch.turn_seat = 0;
        patch.expires_at = new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();
      } else if (room.status === 'waiting') {
        patch.match_stage = room.guest_device_id ? 'BOTH_PLAYERS_JOINED' : 'MATCH_CREATED';
      }

      const { data: updated, error: updErr } = await admin
        .from('game_rooms')
        .update(patch)
        .eq('id', roomId)
        .select('*')
        .single();
      throwDatabaseError(updErr, 'Could not confirm MATCH_READY.');

      if (updated?.invite_id && (bothReady || updated.status === 'playing')) {
        await admin
          .from('game_invites')
          .update({
            status: 'GAME_STARTED',
            started_at: updated.started_at ?? nowIso,
            updated_at: nowIso,
          })
          .eq('id', updated.invite_id)
          .neq('status', 'GAME_STARTED');
      }

      return {
        room: updated ?? room,
        seat,
        started: (updated?.status ?? room.status) === 'playing',
      };
    }

    // -----------------------------------------------------------------------
    // Existing Room Actions (preserved & upgraded with match_stage)
    // -----------------------------------------------------------------------
    case 'game-room-create': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const gameType = typeof body.gameType === 'string' && (VALID_GAME_TYPES as readonly string[]).includes(body.gameType)
        ? body.gameType
        : '';
      if (!gameType) throw new RequestError('Invalid game type.', 400);
      const mode = requireString(body.mode, 'Game mode', 48);
      const hostName = sanitizeName(body.hostName, 'Player 1');
      const rulesJson = body.rules && typeof body.rules === 'object' ? body.rules as Record<string, unknown> : {};
      const initialState = body.initialState && typeof body.initialState === 'object'
        ? body.initialState as Record<string, unknown>
        : {};
      await authorizeDevice(admin, user, vaultId, deviceId);
      await enforceRateLimit(admin, `game_create:${deviceId}`, 120, 20, 'Too many game rooms created.');

      const nowIso = new Date().toISOString();
      await admin
        .from('game_rooms')
        .update({ status: 'abandoned', match_stage: 'ABANDONED', end_reason: 'expired', updated_at: nowIso })
        .eq('vault_id', vaultId)
        .in('status', ['waiting', 'playing'])
        .lt('expires_at', nowIso);

      const createdRoom = await createUniqueGameRoom(admin, {
        vaultId,
        gameType,
        mode,
        hostDeviceId: deviceId,
        hostName,
        hostReady: true,
        guestReady: false,
        matchStage: 'MATCH_CREATED',
        rulesJson,
        initialState,
        nowIso,
      });
      return { room: createdRoom, seat: 0 };
    }

    case 'game-room-join': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const rawCode = requireString(body.roomCode, 'Room code', 12).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const guestName = sanitizeName(body.guestName, 'Player 2');
      await authorizeDevice(admin, user, vaultId, deviceId);
      await enforceRateLimit(admin, `game_join:${deviceId}`, 60, 25, 'Too many room join attempts.');

      if (!/^[A-Z2-9]{6}$/.test(rawCode)) {
        throw new RequestError('Room code must be 6 letters/digits (no 0, 1, O, or I).', 400);
      }

      const nowIso = new Date().toISOString();
      const { data: room, error: findErr } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('room_code', rawCode)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (findErr) throwDatabaseError(findErr, 'Room lookup failed.');
      if (!room) throw new RequestError('Room code not found in your private space.', 404);
      if (room.status === 'abandoned' || room.status === 'finished') {
        throw new RequestError('This room has already ended.', 410);
      }
      if (new Date(room.expires_at).getTime() < Date.now()) {
        await admin.from('game_rooms').update({ status: 'abandoned', match_stage: 'ABANDONED', end_reason: 'expired', updated_at: nowIso }).eq('id', room.id);
        throw new RequestError('This room code has expired.', 410);
      }
      if (room.host_device_id === deviceId) {
        const { data: updated } = await admin
          .from('game_rooms')
          .update({ host_last_seen_at: nowIso, updated_at: nowIso })
          .eq('id', room.id)
          .select('*')
          .single();
        return { room: updated ?? room, seat: 0, reconnected: true };
      }
      if (room.guest_device_id === deviceId) {
        const { data: updated } = await admin
          .from('game_rooms')
          .update({ guest_last_seen_at: nowIso, updated_at: nowIso })
          .eq('id', room.id)
          .select('*')
          .single();
        return { room: updated ?? room, seat: 1, reconnected: true };
      }
      if (room.guest_device_id && room.guest_device_id !== deviceId) {
        throw new RequestError('This room is already full.', 409);
      }

      const { data: joined, error: joinErr } = await admin
        .from('game_rooms')
        .update({
          guest_device_id: deviceId,
          guest_name: guestName,
          guest_ready: true,
          guest_last_seen_at: nowIso,
          match_stage: 'BOTH_PLAYERS_JOINED',
          updated_at: nowIso,
        })
        .eq('id', room.id)
        .is('guest_device_id', null)
        .select('*')
        .maybeSingle();
      if (joinErr) throwDatabaseError(joinErr, 'Could not join room.');
      if (!joined) throw new RequestError('This room is already full.', 409);
      return { room: joined, seat: 1, reconnected: false };
    }

    case 'game-room-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);
      const nowIso = new Date().toISOString();
      await admin
        .from('game_rooms')
        .update({ status: 'abandoned', match_stage: 'ABANDONED', end_reason: 'expired', updated_at: nowIso })
        .eq('vault_id', vaultId)
        .in('status', ['waiting', 'playing'])
        .lt('expires_at', nowIso);

      const { data: rooms, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .in('status', ['waiting', 'playing'])
        .order('updated_at', { ascending: false })
        .limit(20);
      if (error) throwDatabaseError(error, 'Could not list game rooms.');
      return { rooms: rooms ?? [] };
    }

    case 'game-room-sync': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);
      const roomId = typeof body.roomId === 'string' && body.roomId.length > 0 ? requireUuid(body.roomId, 'Room ID') : null;
      const roomCode = typeof body.roomCode === 'string' && body.roomCode.trim().length > 0
        ? body.roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
        : null;
      if (!roomId && !roomCode) throw new RequestError('Room ID or room code is required.', 400);

      let q = admin.from('game_rooms').select('*').eq('vault_id', vaultId);
      if (roomId) q = q.eq('id', roomId);
      else q = q.eq('room_code', roomCode!).order('created_at', { ascending: false }).limit(1);
      const { data: room, error } = await q.maybeSingle();
      if (error) throwDatabaseError(error, 'Room sync failed.');
      if (!room) throw new RequestError('Room not found.', 404);
      const seat = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (seat === -1) throw new RequestError('You are not a member of this room.', 403);
      return { room, seat };
    }

    case 'game-room-start': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Room lookup failed.');
      if (!room) throw new RequestError('Room not found.', 404);
      if (room.host_device_id !== deviceId) throw new RequestError('Only the room host can start the match.', 403);
      if (!room.guest_device_id) throw new RequestError('Wait for your partner to join before starting.', 409);
      if (room.status === 'playing') return { room, alreadyStarted: true };
      if (room.status !== 'waiting') throw new RequestError('Room cannot be started in its current state.', 409);

      const nowIso = new Date().toISOString();
      const initialState = body.initialState && typeof body.initialState === 'object'
        ? body.initialState as Record<string, unknown>
        : (room.state_json as Record<string, unknown>);
      const { data: started, error: updErr } = await admin
        .from('game_rooms')
        .update({
          status: 'playing',
          match_stage: 'GAME_STARTED',
          started_at: nowIso,
          host_ready: true,
          guest_ready: true,
          state_json: initialState,
          seq: room.seq + 1,
          turn_seat: 0,
          host_last_seen_at: nowIso,
          updated_at: nowIso,
          expires_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
        })
        .eq('id', room.id)
        .eq('status', 'waiting')
        .select('*')
        .single();
      if (updErr) throwDatabaseError(updErr, 'Could not start match.');
      return { room: started };
    }

    case 'game-room-action': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      const idempotencyKey = requireString(body.idempotencyKey, 'Idempotency key', 128);
      const actionType = requireString(body.actionType, 'Action type', 24);
      const expectedSeq = typeof body.expectedSeq === 'number' && Number.isInteger(body.expectedSeq) ? body.expectedSeq : null;
      const payload = body.payload && typeof body.payload === 'object' ? body.payload as Record<string, unknown> : {};
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error: findErr } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      if (findErr) throwDatabaseError(findErr, 'Room lookup failed.');
      if (!room) throw new RequestError('Room not found.', 404);

      const actorSeat: 0 | 1 | -1 = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (actorSeat === -1) throw new RequestError('You are not a member of this room.', 403);

      const { data: dup } = await admin
        .from('game_room_actions')
        .select('seq,payload_json')
        .eq('room_id', roomId)
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle();
      if (dup) return { duplicate: true, room, action: dup };

      if (room.status !== 'playing') throw new RequestError('Match is not currently active.', 409);
      // Allow Carrom `settle`, simultaneous `pull`/`hockey`, and `palette` to avoid false
      // conflicts when an async `shot` or parallel tap just bumped `room.seq` by 1.
      const bypassStrictSeq =
        actionType === 'pull' ||
        actionType === 'hockey' ||
        actionType === 'settle' ||
        actionType === 'palette';
      if (expectedSeq !== null && expectedSeq !== room.seq && !bypassStrictSeq) {
        return { conflict: true, room };
      }
      // Real-time simultaneous games ('pull' for rope, 'hockey' for air hockey), Carrom settle,
      // and shared palette updates bypass strict alternating turns.
      if (
        actionType !== 'settle' &&
        actionType !== 'pull' &&
        actionType !== 'hockey' &&
        actionType !== 'palette' &&
        actorSeat !== room.turn_seat
      ) {
        throw new RequestError('It is not your turn.', 403);
      }

      const nowIso = new Date().toISOString();
      const nextSeq = (room.seq as number) + 1;
      const existingState = (room.state_json && typeof room.state_json === 'object')
        ? (room.state_json as Record<string, unknown>)
        : {};
      const existingRules = (room.rules_json && typeof room.rules_json === 'object')
        ? (room.rules_json as Record<string, unknown>)
        : {};
      const existingPalette =
        (existingState.matchPalette && typeof existingState.matchPalette === 'object'
          ? existingState.matchPalette
          : existingRules.matchPalette && typeof existingRules.matchPalette === 'object'
            ? existingRules.matchPalette
            : null) as Record<string, unknown> | null;
      let nextState: Record<string, unknown> = { ...existingState };
      let nextTurnSeat: 0 | 1 = room.turn_seat as 0 | 1;
      let nextStatus: 'playing' | 'finished' = 'playing';
      let nextMatchStage: 'GAME_STARTED' | 'FINISHED' = 'GAME_STARTED';
      let winnerSeat: number | null = null;
      let winnerLabel: string | null = null;
      let endReason: string | null = null;
      let serverPayload: Record<string, unknown> = { ...payload };

      const mergeRoomPalette = (target: Record<string, unknown>): Record<string, unknown> => {
        const incomingPal = target.matchPalette as Record<string, unknown> | undefined;
        if (incomingPal && typeof incomingPal === 'object') {
          const incRev = Number(incomingPal.rev ?? 0);
          const curRev = Number(existingPalette?.rev ?? 0);
          if (existingPalette && curRev > 0 && incRev < curRev) {
            return { ...target, matchPalette: existingPalette };
          }
          return target;
        }
        return existingPalette ? { ...target, matchPalette: existingPalette } : target;
      };

      if (actionType === 'roll') {
        const arr = new Uint32Array(1);
        crypto.getRandomValues(arr);
        const diceValue = (arr[0] % 6) + 1;
        serverPayload = { ...serverPayload, diceValue };
        if (payload.nextState && typeof payload.nextState === 'object') {
          nextState = payload.nextState as Record<string, unknown>;
        }
        nextState = { ...nextState, serverDiceValue: diceValue, lastActionSeq: nextSeq, lastActorSeat: actorSeat };
        if (typeof payload.nextTurnSeat === 'number' && (payload.nextTurnSeat === 0 || payload.nextTurnSeat === 1)) {
          nextTurnSeat = payload.nextTurnSeat;
        }
        if (payload.finished === true) {
          nextStatus = 'finished';
          nextMatchStage = 'FINISHED';
          winnerSeat = typeof payload.winnerSeat === 'number' ? payload.winnerSeat : actorSeat;
          winnerLabel = typeof payload.winnerLabel === 'string' ? payload.winnerLabel.slice(0, 60) : null;
          endReason = typeof payload.endReason === 'string' ? payload.endReason.slice(0, 120) : 'win';
        }
      } else if (actionType === 'move') {
        if (!payload.nextState || typeof payload.nextState !== 'object') {
          throw new RequestError('Move payload is missing nextState.', 400);
        }
        const candMove = payload.nextState as Record<string, unknown>;
        if (room.game_type === 'chess') {
          const board = candMove.board;
          if (!Array.isArray(board) || board.length !== 8 || board.some((row) => !Array.isArray(row) || row.length !== 8)) {
            throw new RequestError('Invalid Chess board dimensions.', 400);
          }
          if (candMove.turn !== 'w' && candMove.turn !== 'b') {
            throw new RequestError('Invalid Chess turn indicator.', 400);
          }
        }
        nextState = { ...candMove, lastActionSeq: nextSeq, lastActorSeat: actorSeat };
        if (typeof payload.nextTurnSeat === 'number' && (payload.nextTurnSeat === 0 || payload.nextTurnSeat === 1)) {
          nextTurnSeat = payload.nextTurnSeat;
        }
        if (payload.finished === true) {
          nextStatus = 'finished';
          nextMatchStage = 'FINISHED';
          winnerSeat = typeof payload.winnerSeat === 'number' ? payload.winnerSeat : actorSeat;
          winnerLabel = typeof payload.winnerLabel === 'string' ? payload.winnerLabel.slice(0, 60) : null;
          endReason = typeof payload.endReason === 'string' ? payload.endReason.slice(0, 120) : 'win';
        }
      } else if (actionType === 'shot') {
        const strikerX = Number(payload.strikerX);
        const vx = Number(payload.vx);
        const vy = Number(payload.vy);
        if (!Number.isFinite(strikerX) || strikerX < 180 || strikerX > 820) {
          throw new RequestError('Invalid striker position.', 400);
        }
        const speed = Math.hypot(vx, vy);
        // Fast Miniclip-speed Carrom shot range (including upgraded Force multiplier)
        if (!Number.isFinite(speed) || speed < 10 || speed > 3900) {
          throw new RequestError('Invalid shot velocity.', 400);
        }
        serverPayload = { strikerX, vx, vy, seat: actorSeat };
        nextState = mergeRoomPalette({
          ...nextState,
          phase: 'shooting',
          pendingShot: { strikerX, vx, vy, seat: actorSeat, seq: nextSeq },
          lastActionSeq: nextSeq,
        });
      } else if (actionType === 'settle') {
        const candidate = payload.nextState as Record<string, unknown> | undefined;
        if (!candidate || typeof candidate !== 'object') {
          throw new RequestError('Missing settled Carrom state.', 400);
        }
        const seatColor = candidate.seatColor;
        if (!Array.isArray(seatColor) || seatColor[0] !== 'white' || seatColor[1] !== 'black') {
          throw new RequestError('Invalid Carrom player colour ownership.', 400);
        }
        const scores = candidate.scores;
        if (!Array.isArray(scores) || scores.length !== 2 || scores.some((s) => typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s > 450)) {
          throw new RequestError('Invalid Carrom score values.', 400);
        }
        const pieces = candidate.pieces;
        if (!Array.isArray(pieces) || pieces.length < 18 || pieces.length > 22) {
          throw new RequestError('Invalid Carrom piece count.', 400);
        }
        const candidateTurn = candidate.turn;
        if (candidateTurn !== 0 && candidateTurn !== 1) {
          throw new RequestError('Invalid Carrom turn owner.', 400);
        }
        const prevShotSeq = typeof existingState.shotSeq === 'number' ? existingState.shotSeq : -1;
        const candShotSeq = typeof candidate.shotSeq === 'number' ? candidate.shotSeq : 0;
        if (candShotSeq < prevShotSeq) {
          return { duplicate: true, conflict: true, room };
        }
        nextTurnSeat = candidateTurn;
        nextState = mergeRoomPalette({ ...candidate, pendingShot: null, lastActionSeq: nextSeq });
        if (candidate.phase === 'gameover') {
          nextStatus = 'finished';
          nextMatchStage = 'FINISHED';
          winnerSeat = candidate.winner === 0 || candidate.winner === 1 ? candidate.winner : null;
          winnerLabel = typeof payload.winnerLabel === 'string' ? payload.winnerLabel.slice(0, 60) : null;
          endReason = typeof candidate.winReason === 'string' ? candidate.winReason.slice(0, 120) : 'win';
        }
      } else if (actionType === 'hockey') {
        if (room.game_type !== 'airhockey') {
          throw new RequestError('Hockey action is only valid for Air Hockey.', 400);
        }
        if (!payload.nextState || typeof payload.nextState !== 'object') {
          throw new RequestError('Hockey payload is missing nextState.', 400);
        }
        const cand = payload.nextState as Record<string, unknown>;
        const scores = cand.scores;
        if (!Array.isArray(scores) || scores.length !== 2 || scores.some((s) => typeof s !== 'number' || !Number.isFinite(s) || s < 0 || s > 20)) {
          throw new RequestError('Invalid Air Hockey score values.', 400);
        }
        const prevScores = Array.isArray((room.state_json as Record<string, unknown>)?.scores)
          ? ((room.state_json as Record<string, unknown>).scores as number[])
          : [0, 0];
        if (scores[0] < (prevScores[0] ?? 0) || scores[1] < (prevScores[1] ?? 0)) {
          return { duplicate: true, conflict: true, room };
        }
        if ((scores[0] - (prevScores[0] ?? 0)) + (scores[1] - (prevScores[1] ?? 0)) > 2) {
          throw new RequestError('Invalid Air Hockey score progression.', 400);
        }
        nextState = mergeRoomPalette({ ...cand, lastActionSeq: nextSeq, lastActorSeat: actorSeat });
        if (payload.finished === true) {
          nextStatus = 'finished';
          nextMatchStage = 'FINISHED';
          winnerSeat = typeof payload.winnerSeat === 'number' && (payload.winnerSeat === 0 || payload.winnerSeat === 1)
            ? payload.winnerSeat
            : (scores[0] > scores[1] ? 0 : 1);
          winnerLabel = typeof payload.winnerLabel === 'string' ? payload.winnerLabel.slice(0, 60) : null;
          endReason = typeof payload.endReason === 'string' ? payload.endReason.slice(0, 120) : 'goal_limit';
        }
      } else if (actionType === 'pull') {
        if (room.game_type !== 'rope') {
          throw new RequestError('Pull action is only valid for Pull the Rope.', 400);
        }
        if (!payload.nextState || typeof payload.nextState !== 'object') {
          throw new RequestError('Pull payload is missing nextState.', 400);
        }
        const candPull = payload.nextState as Record<string, unknown>;
        const tapDeltaRaw = Number(payload.tapDelta ?? 0);
        const canMergeDelta =
          Number.isFinite(tapDeltaRaw) &&
          tapDeltaRaw > 0 &&
          tapDeltaRaw <= 36 &&
          existingState.phase === 'playing' &&
          Number(candPull.round ?? 1) === Number(existingState.round ?? 1);

        if (canMergeDelta) {
          const curPos = Number(existingState.ropePos ?? 0);
          const signedDelta = actorSeat === 0 ? tapDeltaRaw : -tapDeltaRaw;
          const mergedPos = Math.max(-100, Math.min(100, Math.round((curPos + signedDelta) * 100) / 100));
          const curPlayers = Array.isArray(existingState.players)
            ? (existingState.players as Array<{ name?: string; roundsWon?: number }>)
            : [{ name: 'Anup', roundsWon: 0 }, { name: 'Arya', roundsWon: 0 }];
          const playersCopy = [
            { name: String(curPlayers[0]?.name ?? 'Anup'), roundsWon: Number(curPlayers[0]?.roundsWon ?? 0) },
            { name: String(curPlayers[1]?.name ?? 'Arya'), roundsWon: Number(curPlayers[1]?.roundsWon ?? 0) },
          ];
          const winsRequired = Number(existingState.winsRequired ?? candPull.winsRequired ?? 3) === 1 ? 1 : 3;
          let nextPhase = 'playing';
          let roundWinner: number | null = null;
          let matchWinner: number | null = null;
          if (Math.abs(mergedPos) >= 100) {
            roundWinner = mergedPos >= 100 ? 0 : 1;
            playersCopy[roundWinner].roundsWon += 1;
            if (playersCopy[roundWinner].roundsWon >= winsRequired) {
              nextPhase = 'gameover';
              matchWinner = roundWinner;
            } else {
              nextPhase = 'round_over';
            }
          }
          nextState = mergeRoomPalette({
            ...existingState,
            ropePos: mergedPos,
            players: playersCopy,
            phase: nextPhase,
            roundWinner,
            matchWinner,
            lastActionSeq: nextSeq,
            lastActorSeat: actorSeat,
          });
          if (nextPhase === 'gameover' && matchWinner !== null) {
            nextStatus = 'finished';
            nextMatchStage = 'FINISHED';
            winnerSeat = matchWinner;
            winnerLabel = playersCopy[matchWinner]?.name?.slice(0, 60) ?? null;
            endReason = 'win';
          }
        } else {
          nextState = mergeRoomPalette({ ...candPull, lastActionSeq: nextSeq, lastActorSeat: actorSeat });
          if (payload.finished === true) {
            nextStatus = 'finished';
            nextMatchStage = 'FINISHED';
            winnerSeat = typeof payload.winnerSeat === 'number' && (payload.winnerSeat === 0 || payload.winnerSeat === 1)
              ? payload.winnerSeat
              : actorSeat;
            winnerLabel = typeof payload.winnerLabel === 'string' ? payload.winnerLabel.slice(0, 60) : null;
            endReason = typeof payload.endReason === 'string' ? payload.endReason.slice(0, 120) : 'win';
          }
        }
      } else if (actionType === 'palette') {
        const paletteId = requireString(payload.paletteId, 'Palette ID', 64);
        const swapped = payload.swapped === true;
        const rev = typeof payload.rev === 'number' && Number.isFinite(payload.rev) ? payload.rev : Date.now();
        const nextPalette = { paletteId, swapped, rev };
        nextState = { ...existingState, matchPalette: nextPalette, lastActionSeq: nextSeq };
        serverPayload = nextPalette;
      } else {
        throw new RequestError('Unsupported action type.', 400);
      }
      if (actionType !== 'palette') {
        nextState = mergeRoomPalette(nextState);
      }

      const { error: actErr } = await admin.from('game_room_actions').insert({
        room_id: roomId,
        vault_id: vaultId,
        seq: nextSeq,
        actor_device_id: deviceId,
        actor_seat: actorSeat,
        action_type: actionType,
        payload_json: serverPayload,
        idempotency_key: idempotencyKey,
      });
      if (actErr) {
        if ((actErr as { code?: string }).code === '23505') {
          const { data: fresh } = await admin.from('game_rooms').select('*').eq('id', roomId).single();
          return { conflict: true, room: fresh ?? room };
        }
        throwDatabaseError(actErr, 'Could not record game action.');
      }

      const seenPatch = actorSeat === 0 ? { host_last_seen_at: nowIso } : { guest_last_seen_at: nowIso };
      let updQuery = admin
        .from('game_rooms')
        .update({
          seq: nextSeq,
          turn_seat: nextTurnSeat,
          state_json: nextState,
          status: nextStatus,
          match_stage: nextMatchStage,
          winner_seat: winnerSeat,
          winner_label: winnerLabel,
          end_reason: endReason,
          updated_at: nowIso,
          ...seenPatch,
        })
        .eq('id', roomId)
        .eq('status', 'playing');
      if (!bypassStrictSeq) {
        updQuery = updQuery.eq('seq', room.seq);
      }
      const { data: updated, error: updErr } = await updQuery.select('*').maybeSingle();
      if (updErr) throwDatabaseError(updErr, 'Could not update room state.');
      if (!updated) {
        const { data: fresh } = await admin.from('game_rooms').select('*').eq('id', roomId).single();
        return { duplicate: false, conflict: true, room: fresh ?? room };
      }
      return { duplicate: false, conflict: false, room: updated, action: serverPayload };
    }

    case 'game-room-palette': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      const paletteId = requireString(body.paletteId, 'Palette ID', 64);
      const swapped = body.swapped === true;
      const rev = typeof body.rev === 'number' && Number.isFinite(body.rev) ? body.rev : Date.now();
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Room lookup failed.');
      if (!room) throw new RequestError('Room not found.', 404);
      const seat = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (seat === -1) throw new RequestError('Not a room member.', 403);

      const nowIso = new Date().toISOString();
      const nextPalette = { paletteId, swapped, rev };
      const nextRules = {
        ...((room.rules_json && typeof room.rules_json === 'object') ? room.rules_json as Record<string, unknown> : {}),
        matchPalette: nextPalette,
      };
      const nextState = {
        ...((room.state_json && typeof room.state_json === 'object') ? room.state_json as Record<string, unknown> : {}),
        matchPalette: nextPalette,
      };
      const seenPatch = seat === 0 ? { host_last_seen_at: nowIso } : { guest_last_seen_at: nowIso };
      const { data: updated, error: updErr } = await admin
        .from('game_rooms')
        .update({
          rules_json: nextRules,
          state_json: nextState,
          updated_at: nowIso,
          ...seenPatch,
        })
        .eq('id', roomId)
        .select('*')
        .single();
      if (updErr) throwDatabaseError(updErr, 'Could not update room style.');
      return { room: updated ?? room };
    }

    case 'game-room-heartbeat': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Heartbeat lookup failed.');
      if (!room) throw new RequestError('Room not found.', 404);
      const seat = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (seat === -1) throw new RequestError('Not a room member.', 403);

      const nowIso = new Date().toISOString();
      if (room.status === 'waiting' || room.status === 'playing') {
        if (new Date(room.expires_at).getTime() < Date.now()) {
          const { data: exp } = await admin
            .from('game_rooms')
            .update({ status: 'abandoned', match_stage: 'ABANDONED', end_reason: 'expired', updated_at: nowIso })
            .eq('id', roomId)
            .select('*')
            .single();
          return { room: exp ?? room, opponentOfflineSec: null };
        }
      }
      const patch = seat === 0 ? { host_last_seen_at: nowIso } : { guest_last_seen_at: nowIso };
      const { data: updated } = await admin.from('game_rooms').update(patch).eq('id', roomId).select('*').single();
      const oppLast = seat === 0 ? room.guest_last_seen_at : room.host_last_seen_at;
      const oppOfflineSec = oppLast ? Math.max(0, Math.floor((Date.now() - new Date(oppLast).getTime()) / 1000)) : null;
      return { room: updated ?? room, opponentOfflineSec: oppOfflineSec };
    }

    case 'game-room-leave': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Room lookup failed.');
      if (!room) return { left: true };
      const seat = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (seat === -1) throw new RequestError('Not a room member.', 403);

      const nowIso = new Date().toISOString();
      const otherSeat = seat === 0 ? 1 : 0;
      const otherName = seat === 0 ? room.guest_name : room.host_name;
      const patch = room.status === 'playing' && room.guest_device_id
        ? {
            status: 'finished',
            match_stage: 'FINISHED',
            winner_seat: otherSeat,
            winner_label: otherName ?? `Player ${otherSeat + 1}`,
            end_reason: `${seat === 0 ? room.host_name : room.guest_name} left the match`,
            updated_at: nowIso,
          }
        : {
            status: 'abandoned',
            match_stage: 'ABANDONED',
            end_reason: 'cancelled_by_player',
            updated_at: nowIso,
          };
      const { data: updated } = await admin.from('game_rooms').update(patch).eq('id', roomId).select('*').single();
      return { left: true, room: updated ?? room };
    }

    case 'game-room-forfeit': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Room lookup failed.');
      if (!room) throw new RequestError('Room not found.', 404);
      const seat = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (seat === -1) throw new RequestError('Not a room member.', 403);
      if (room.status !== 'playing') return { room };

      const oppLast = seat === 0 ? room.guest_last_seen_at : room.host_last_seen_at;
      const oppOfflineSec = oppLast ? Math.floor((Date.now() - new Date(oppLast).getTime()) / 1000) : 0;
      if (oppOfflineSec < 45) {
        throw new RequestError(`Opponent still has ${45 - oppOfflineSec}s to reconnect.`, 409);
      }

      const nowIso = new Date().toISOString();
      const myName = seat === 0 ? room.host_name : room.guest_name;
      const { data: updated } = await admin
        .from('game_rooms')
        .update({
          status: 'finished',
          match_stage: 'FINISHED',
          winner_seat: seat,
          winner_label: myName ?? `Player ${seat + 1}`,
          end_reason: 'Opponent disconnected past grace period',
          updated_at: nowIso,
        })
        .eq('id', roomId)
        .select('*')
        .single();
      return { room: updated ?? room };
    }

    case 'game-room-rematch': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const roomId = requireUuid(body.roomId, 'Room ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: room, error } = await admin
        .from('game_rooms')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', roomId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Room lookup failed.');
      if (!room) throw new RequestError('Room not found.', 404);
      const seat = room.host_device_id === deviceId ? 0 : room.guest_device_id === deviceId ? 1 : -1;
      if (seat === -1) throw new RequestError('Not a room member.', 403);

      const existingVotes = Array.isArray(room.rematch_votes) ? room.rematch_votes.filter((x) => typeof x === 'string') : [];
      const votes = Array.from(new Set([...existingVotes, deviceId]));
      const nowIso = new Date().toISOString();

      if (votes.length >= 2 && body.initialState && typeof body.initialState === 'object') {
        const { data: restarted } = await admin
          .from('game_rooms')
          .update({
            status: 'playing',
            match_stage: 'GAME_STARTED',
            seq: (room.seq as number) + 1,
            turn_seat: 0,
            state_json: body.initialState,
            winner_seat: null,
            winner_label: null,
            end_reason: null,
            rematch_votes: [],
            updated_at: nowIso,
            expires_at: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
          })
          .eq('id', roomId)
          .select('*')
          .single();
        return { restarted: true, room: restarted ?? room };
      }

      const { data: updated } = await admin
        .from('game_rooms')
        .update({ rematch_votes: votes, updated_at: nowIso })
        .eq('id', roomId)
        .select('*')
        .single();
      return { restarted: false, room: updated ?? room };
    }

    case 'tournament-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: rows, error } = await admin
        .from('game_tournaments')
        .select('*')
        .eq('vault_id', vaultId)
        .order('updated_at', { ascending: false })
        .limit(40);
      if (error) throwDatabaseError(error, 'Could not load tournaments.');
      return { tournaments: rows ?? [] };
    }

    case 'tournament-create': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const gameType = requireString(body.gameType, 'Game type', 24);
      if (!(VALID_GAME_TYPES as readonly string[]).includes(gameType)) {
        throw new RequestError('Unsupported tournament game type.', 400);
      }
      const format = requireString(body.format, 'Format', 8);
      if (format !== 'bo3' && format !== 'bo5') {
        throw new RequestError('Format must be bo3 or bo5.', 400);
      }
      const cadence = requireString(body.cadence, 'Cadence', 16);
      if (cadence !== 'custom' && cadence !== 'daily' && cadence !== 'weekly') {
        throw new RequestError('Cadence must be daily, weekly, or custom.', 400);
      }
      const periodKey = requireString(body.periodKey, 'Period key', 64);
      const title = requireString(body.title, 'Title', 120);
      const targetWins = format === 'bo5' ? 3 : 2;
      const nowIso = new Date().toISOString();

      const { data: inserted, error } = await admin
        .from('game_tournaments')
        .insert({
          vault_id: vaultId,
          game_type: gameType,
          title,
          format,
          cadence,
          period_key: periodKey,
          status: 'active',
          target_wins: targetWins,
          anup_wins: 0,
          arya_wins: 0,
          draws: 0,
          matches_json: [],
          created_by_device_id: deviceId,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (error) {
        if ((error as { code?: string }).code === '23505') {
          throw new RequestError('An active tournament for this game and period already exists.', 409);
        }
        throwDatabaseError(error, 'Could not create tournament.');
      }
      return { tournament: inserted };
    }

    case 'tournament-record': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const tournamentId = requireUuid(body.tournamentId, 'Tournament ID');
      const matchId = requireString(body.matchId, 'Match ID', 120);
      let outcome = requireString(body.outcome, 'Outcome', 16);
      if (outcome !== 'anup' && outcome !== 'arya' && outcome !== 'draw') {
        throw new RequestError('Outcome must be anup, arya, or draw.', 400);
      }
      const auth = await authorizeDevice(admin, user, vaultId, deviceId);
      const recordedBy = auth.role === 'paired' ? 'arya' : 'anup';

      const { data: row, error } = await admin
        .from('game_tournaments')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', tournamentId)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Tournament lookup failed.');
      if (!row) throw new RequestError('Tournament not found.', 404);

      // Optional server verification: when linked to a real game_rooms match, derive outcome from winner_seat
      let verifiedRoomId: string | null = null;
      if (typeof body.roomId === 'string' && /^[0-9a-f-]{36}$/i.test(body.roomId)) {
        const { data: roomRow } = await admin
          .from('game_rooms')
          .select('id,game_type,status,winner_seat,host_device_id')
          .eq('vault_id', vaultId)
          .eq('id', body.roomId)
          .maybeSingle();
        if (!roomRow) throw new RequestError('Linked match room not found.', 404);
        if (roomRow.game_type !== row.game_type) {
          throw new RequestError('Linked match game type does not match tournament.', 400);
        }
        if (roomRow.status !== 'finished') {
          throw new RequestError('Linked match is not finished yet.', 409);
        }
        verifiedRoomId = String(roomRow.id);
        if (roomRow.winner_seat === 0 || roomRow.winner_seat === 1) {
          const { data: hostDev } = await admin
            .from('private_vault_devices')
            .select('role')
            .eq('device_id', roomRow.host_device_id)
            .maybeSingle();
          const hostIsArya = hostDev?.role === 'paired';
          outcome = roomRow.winner_seat === 0
            ? (hostIsArya ? 'arya' : 'anup')
            : (hostIsArya ? 'anup' : 'arya');
        } else {
          outcome = 'draw';
        }
      }

      const matches = Array.isArray(row.matches_json) ? row.matches_json : [];
      if (matches.some((m: { matchId?: string }) => m?.matchId === matchId)) {
        return { duplicate: true, tournament: row };
      }
      if (row.status !== 'active') {
        throw new RequestError('Tournament is no longer active.', 409);
      }

      const nowIso = new Date().toISOString();
      const nextMatches = [
        ...matches,
        {
          matchId,
          gameNumber: matches.length + 1,
          outcome,
          reason: typeof body.reason === 'string' ? body.reason.slice(0, 32) : 'normal',
          roomId: verifiedRoomId,
          recordedAt: nowIso,
          recordedBy,
        },
      ];
      const anupWins = Number(row.anup_wins ?? 0) + (outcome === 'anup' ? 1 : 0);
      const aryaWins = Number(row.arya_wins ?? 0) + (outcome === 'arya' ? 1 : 0);
      const draws = Number(row.draws ?? 0) + (outcome === 'draw' ? 1 : 0);
      const targetWins = Number(row.target_wins ?? 2);

      let nextStatus = 'active';
      let winnerRole: string | null = null;
      let completedAt: string | null = null;
      if (anupWins >= targetWins) {
        nextStatus = 'completed';
        winnerRole = 'anup';
        completedAt = nowIso;
      } else if (aryaWins >= targetWins) {
        nextStatus = 'completed';
        winnerRole = 'arya';
        completedAt = nowIso;
      }

      const { data: updated, error: upErr } = await admin
        .from('game_tournaments')
        .update({
          anup_wins: anupWins,
          arya_wins: aryaWins,
          draws,
          status: nextStatus,
          winner_role: winnerRole,
          completed_at: completedAt,
          matches_json: nextMatches,
          updated_at: nowIso,
        })
        .eq('id', tournamentId)
        .eq('vault_id', vaultId)
        .select('*')
        .single();
      if (upErr) throwDatabaseError(upErr, 'Could not record tournament result.');
      return { duplicate: false, tournament: updated };
    }

    case 'tournament-cancel': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const tournamentId = requireUuid(body.tournamentId, 'Tournament ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: updated, error } = await admin
        .from('game_tournaments')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('vault_id', vaultId)
        .eq('id', tournamentId)
        .eq('status', 'active')
        .select('*')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Could not cancel tournament.');
      return { tournament: updated };
    }

    default:
      throw new RequestError('Unknown game-rooms action.', 400);
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405);

  try {
    const bodyText = await request.text();
    if (new TextEncoder().encode(bodyText).length > 1000000) {
      return response({ error: 'Request is too large.' }, 413);
    }
    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(bodyText);
    } catch {
      throw new RequestError('Request body is malformed.', 400);
    }
    const body = requireRecord(parsedBody, 'Request body');
    const action = requireString(body.action, 'Action', 64);
    const admin = createAdminClient();
    const user = await authenticatedUser(request, admin);
    const result = await handleAction(admin, user, action, body);
    return response({ result });
  } catch (error) {
    if (error instanceof RequestError) {
      console.warn(`Game-rooms ${error.status}:`, error.message);
      return response({ error: error.message }, error.status);
    }
    console.error('Game-rooms request failed.', error);
    return response({ error: 'The game-rooms request could not be completed.' }, 500);
  }
});
