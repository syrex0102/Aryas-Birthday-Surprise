import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

const MAX_PAIRED_DEVICES = 4;

const KNOWN_RPC_ERRORS = [
  'paired_device_limit_reached',
  'device_already_registered',
  'invitation_invalid_expired_or_used',
  'pairing_request_invalid_expired_or_resolved',
  'primary_device_not_authorized',
  'approved_pairing_request_not_found',
  'paired_device_not_found',
  'primary_name_reserved_for_primary',
  'paired_permanent_name_immutable',
  'primary_permanent_name_immutable',
  'invalid_permanent_display_name',
] as const;

const ALLOWED_CHAT_KINDS = new Set([
  'text',
  'media',
  'file',
  'system',
  'voice',
  'video',
  'poll',
  'contact',
  'postcard',
  'sticker',
  'capsule',
]);

const ALLOWED_SHARED_RECORD_TYPES = new Set([
  'milestone',
  'open_when',
  'mood_status',
  'scheduled_message',
  'memory_moment',
  'poll',
  'listening_state',
  'song_memory',
  'time_capsule',
  'diary_meta',
  'messenger_reaction',
  'messenger_reminder',
  'arya_snap',
  'profile_avatar',
  'music_playback',
  'music_playlist',
  'constellation_star',
  'scrapbook_page',
  'heartbeat_pulse',
  'date_night_session',
  'mystery_envelope',
  'voice_memory',
  'video_memory',
  'shared_canvas',
  'virtual_hug',
  'bottle_message',
  'capsule_entry',
  'calendar_event',
  'memory_map_pin',
  'mood_light_state',
  'playlist_studio',
  'media_asset_meta',
  'cinema_session',
  'read_receipt_mirror',
]);

type DeviceIdentity = {
  vaultId: string;
  deviceId: string;
  role: 'primary' | 'paired' | 'pending';
  hpkePublicKeyset: string;
  signingPublicKeyset: string;
  fingerprint: string;
};

type UserIdentity = { id: string };

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function decodeBase64(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function readVarint(bytes: Uint8Array, start: number) {
  let value = 0;
  let shift = 0;
  let offset = start;
  while (offset < bytes.length && shift < 35) {
    const byte = bytes[offset++];
    value |= (byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { value, offset };
    shift += 7;
  }
  throw new RequestError('The signing key is invalid.', 400);
}

function ed25519PublicKeyBytes(serializedKeyset: string) {
  let keyset: Record<string, unknown>;
  try {
    keyset = requireRecord(JSON.parse(serializedKeyset), 'Signing public key');
  } catch {
    throw new RequestError('The signing key is invalid.', 400);
  }
  const keys = keyset.key;
  if (!Array.isArray(keys) || keys.length !== 1) {
    throw new RequestError('The signing key is invalid.', 400);
  }
  const key = requireRecord(keys[0], 'Signing public key');
  const keyData = requireRecord(key.keyData, 'Signing public key');
  if (
    key.status !== 'ENABLED' ||
    key.outputPrefixType !== 'RAW' ||
    keyData.typeUrl !== 'type.googleapis.com/google.crypto.tink.Ed25519PublicKey' ||
    keyData.keyMaterialType !== 'ASYMMETRIC_PUBLIC' ||
    typeof keyData.value !== 'string'
  ) {
    throw new RequestError('The signing key is invalid.', 400);
  }

  const proto = decodeBase64(keyData.value);
  let offset = 0;
  while (offset < proto.length) {
    const tag = readVarint(proto, offset);
    offset = tag.offset;
    const field = tag.value >>> 3;
    const wireType = tag.value & 7;
    if (wireType === 2) {
      const length = readVarint(proto, offset);
      offset = length.offset;
      const end = offset + length.value;
      if (end > proto.length) throw new RequestError('The signing key is invalid.', 400);
      if (field === 2) {
        const publicKey = proto.slice(offset, end);
        if (publicKey.length !== 32) throw new RequestError('The signing key is invalid.', 400);
        return publicKey;
      }
      offset = end;
      continue;
    }
    if (wireType === 0) {
      offset = readVarint(proto, offset).offset;
    } else if (wireType === 1) {
      offset += 8;
    } else if (wireType === 5) {
      offset += 4;
    } else {
      throw new RequestError('The signing key is invalid.', 400);
    }
  }
  throw new RequestError('The signing key is invalid.', 400);
}

async function verifyEd25519Signature(
  serializedKeyset: string,
  payloadString: string,
  encodedSignature: string,
  formatInvalidMessage: string,
  verifyFailedMessage: string,
) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encodedSignature)) {
    throw new RequestError(formatInvalidMessage, 400);
  }
  const signature = decodeBase64(encodedSignature);
  if (signature.length !== 64) throw new RequestError(formatInvalidMessage, 400);
  const key = await crypto.subtle.importKey(
    'raw',
    ed25519PublicKeyBytes(serializedKeyset),
    { name: 'Ed25519' },
    false,
    ['verify'],
  );
  const payload = new TextEncoder().encode(payloadString);
  const valid = await crypto.subtle.verify('Ed25519', key, signature, payload);
  if (!valid) throw new RequestError(verifyFailedMessage, 403);
}

async function verifyPairingCompletion(
  serializedKeyset: string,
  requestId: string,
  vaultId: string,
  deviceId: string,
  encodedSignature: string,
) {
  return verifyEd25519Signature(
    serializedKeyset,
    `arya-vault-pairing-complete-v1:${requestId}:${vaultId}:${deviceId}`,
    encodedSignature,
    'The pairing confirmation signature is invalid.',
    'The pairing confirmation could not be verified.',
  );
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
};

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function requireDateString(value: unknown, name: string): string {
  const dateStr = requireString(value, name, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  const parsed = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed)) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  return dateStr;
}

function requireIsoTimestamp(value: unknown, name: string): string {
  const iso = requireString(value, name, 64);
  if (Number.isNaN(Date.parse(iso))) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  return new Date(Date.parse(iso)).toISOString();
}

function isValidBase64String(value: string): boolean {
  return value.length > 0 && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function requireBase64Ciphertext(value: unknown, name: string, maxBytes: number): string {
  const ciphertext = requireString(value, name, maxBytes);
  if (
    !isValidBase64String(ciphertext) ||
    new TextEncoder().encode(ciphertext).length > maxBytes
  ) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  return ciphertext;
}

function requireEncryptedEnvelopePayload(value: unknown, name: string, maxBytes: number): string {
  const raw = requireString(value, name, maxBytes);
  if (new TextEncoder().encode(raw).length > maxBytes) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  if (isValidBase64String(raw)) {
    return raw;
  }
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = requireRecord(JSON.parse(raw), name);
      if (parsed.v === 2 && typeof parsed.senderDeviceId === 'string' && Array.isArray(parsed.envelopes)) {
        requireUuid(parsed.senderDeviceId, `${name} sender`);
        if (parsed.ct !== undefined && parsed.ct !== null) {
          requireBase64Ciphertext(parsed.ct, `${name} ciphertext`, maxBytes);
        }
        if (parsed.envelopes.length === 0 || parsed.envelopes.length > 5) {
          throw new RequestError(`${name} is invalid.`, 400);
        }
        for (const item of parsed.envelopes) {
          const env = requireRecord(item, `${name} envelope`);
          requireUuid(env.recipientDeviceId, `${name} recipient`);
          const cType = Number(env.ciphertextType);
          if (cType !== 2 && cType !== 3 && cType !== 10) {
            throw new RequestError(`${name} is invalid.`, 400);
          }
          requireBase64Ciphertext(env.ciphertext, `${name} key envelope`, 16384);
        }
        return raw;
      }
    } catch (err) {
      if (err instanceof RequestError) throw err;
    }
  }
  throw new RequestError(`${name} is invalid.`, 400);
}

async function touchDeviceLastSeen(
  admin: SupabaseClient,
  vaultId: string,
  deviceId: string,
  nowIso = new Date().toISOString(),
) {
  await admin
    .from('private_signal_devices')
    .update({ last_seen_at: nowIso })
    .eq('vault_id', vaultId)
    .eq('device_id', deviceId);
}

function requireUuidArray(value: unknown, name: string, maxItems = 100): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  const deduped = new Set<string>();
  for (const item of value) {
    deduped.add(requireUuid(item, name));
  }
  return Array.from(deduped);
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

function assertPublicKeyset(value: unknown, typeName: 'HpkePublicKey' | 'Ed25519PublicKey', name: string) {
  const serialized = requireString(value, name);
  let keyset: Record<string, unknown>;
  try {
    keyset = requireRecord(JSON.parse(serialized), name);
  } catch {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  const keys = keyset.key;
  if (!Array.isArray(keys) || keys.length !== 1) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  const key = requireRecord(keys[0], name);
  const keyData = requireRecord(key.keyData, name);
  if (
    key.status !== 'ENABLED' ||
    key.outputPrefixType !== 'RAW' ||
    keyData.typeUrl !== `type.googleapis.com/google.crypto.tink.${typeName}` ||
    keyData.keyMaterialType !== 'ASYMMETRIC_PUBLIC' ||
    typeof keyData.value !== 'string'
  ) {
    throw new RequestError(`${name} is invalid.`, 400);
  }
  return serialized;
}

async function expectedFingerprint(hpkePublicKeyset: string, signingPublicKeyset: string) {
  const payload = new TextEncoder().encode(`${hpkePublicKeyset}\n${signingPublicKeyset}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
  return Array.from(digest.subarray(0, 10), (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

async function parseDeviceIdentity(value: unknown): Promise<DeviceIdentity> {
  const record = requireRecord(value, 'Device identity');
  const role = record.role;
  if (role !== 'primary' && role !== 'paired' && role !== 'pending') {
    throw new RequestError('Device role is invalid.', 400);
  }
  const hpkePublicKeyset = assertPublicKeyset(record.hpkePublicKeyset, 'HpkePublicKey', 'HPKE public key');
  const signingPublicKeyset = assertPublicKeyset(
    record.signingPublicKeyset,
    'Ed25519PublicKey',
    'Signing public key',
  );
  const fingerprint = requireString(record.fingerprint, 'Device fingerprint', 20).toUpperCase();
  if (
    !/^[A-F0-9]{20}$/.test(fingerprint) ||
    fingerprint !== await expectedFingerprint(hpkePublicKeyset, signingPublicKeyset)
  ) {
    throw new RequestError('Device fingerprint is invalid.', 400);
  }

  return {
    vaultId: role === 'pending' ? '' : requireUuid(record.vaultId, 'Vault ID'),
    deviceId: requireUuid(record.deviceId, 'Device ID'),
    role,
    hpkePublicKeyset,
    signingPublicKeyset,
    fingerprint,
  };
}

function createClients() {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceRoleKey) {
    throw new RequestError('The private-vault service is not configured.', 503);
  }
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function authenticatedUser(
  request: Request,
  admin: SupabaseClient,
): Promise<UserIdentity> {
  const authorization = request.headers.get('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match) throw new RequestError('Authentication is required.', 401);
  const { data, error } = await admin.auth.getUser(match[1]);
  if (error || !data.user) throw new RequestError('Authentication is invalid.', 401);
  return { id: data.user.id };
}

function throwDatabaseError(
  error: { message: string; code?: string; details?: string; hint?: string } | null,
  message: string,
): void {
  if (error) {
    console.error(message, error.code, error.message, error.details, error.hint);
    const normalized = error.message.toLowerCase();
    for (const code of KNOWN_RPC_ERRORS) {
      if (normalized.includes(code)) {
        throw new RequestError(code, 409);
      }
    }
    throw new RequestError(message, 409);
  }
}

async function authorizeDevice(
  admin: SupabaseClient,
  user: UserIdentity,
  vaultId: string,
  deviceId: string,
  role?: 'primary' | 'paired',
) {
  const { data, error } = await admin
    .from('private_vault_devices')
    .select('vault_id,device_id,role,auth_user_id,authorized_at,revoked_at')
    .eq('vault_id', vaultId)
    .eq('device_id', deviceId)
    .eq('auth_user_id', user.id)
    .maybeSingle();
  if (error) {
    console.error('Device authorization lookup failed.', error.message);
    throw new RequestError('The device could not be authorized.', 500);
  }
  if (data && data.revoked_at !== null) {
    throw new RequestError('device_revoked', 403);
  }
  if (!data || data.authorized_at === null || (role && data.role !== role)) {
    throw new RequestError('This device is not authorized for the vault.', 403);
  }
  return data;
}

async function requirePrimary(
  admin: SupabaseClient,
  user: UserIdentity,
  vaultId: string,
  deviceId: string,
) {
  return authorizeDevice(admin, user, vaultId, deviceId, 'primary');
}

async function sha256Hex(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function hmacSha1Base64(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  const bytes = new Uint8Array(sig);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function validateStunUrls(): string[] {
  const defaults = ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'];
  const raw = Deno.env.get('STUN_URLS') ?? '';
  const extra = raw
    .split(',')
    .map((u) => u.trim())
    .filter((u) => /^stun:[a-z0-9.\[\]:-]+$/i.test(u));
  return Array.from(new Set([...defaults, ...extra]));
}

function validateTurnUrls(): string[] {
  const raw = Deno.env.get('TURN_URLS') ?? '';
  return Array.from(
    new Set(
      raw
        .split(',')
        .map((u) => u.trim())
        .filter((u) => {
          if (!/^(turn|turns):[a-z0-9.\[\]:-]+(\?transport=(udp|tcp))?$/i.test(u)) return false;
          if (u.includes('@')) return false; // Never accept embedded credentials in URLs
          return true;
        }),
    ),
  );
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
    throw new RequestError('Rate-limit verification is temporarily unavailable.', 503);
  }
  const row = Array.isArray(data) ? data[0] : data;
  if (row && row.allowed === false) {
    const retryAfter = Number(row.retry_after_seconds ?? windowSeconds);
    throw new RequestError(`${message} Retry in ${Math.max(1, retryAfter)}s.`, 429);
  }
}

type PushNotificationPrefs = {
  messages: boolean;
  calls: boolean;
  preview: 'generic' | 'sender_only' | 'preview';
  sound: boolean;
  vibrate: boolean;
  messageChannelId?: string;
  eventChannelId?: string;
};

type PushTokenRow = {
  token: string;
  device_id: string;
  notification_prefs: PushNotificationPrefs | null;
};

const DEFAULT_PUSH_PREFS: PushNotificationPrefs = {
  messages: true,
  calls: true,
  preview: 'generic',
  sound: true,
  vibrate: true,
};

const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';

function sanitizeChannelId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim();
  return /^[a-z0-9_-]{3,64}$/.test(cleaned) ? cleaned : undefined;
}

function sanitizePushPrefs(value: unknown): PushNotificationPrefs {
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const preview = record.preview;
  return {
    messages: record.messages !== false,
    calls: record.calls !== false,
    preview:
      preview === 'sender_only' || preview === 'preview' ? preview : 'generic',
    sound: record.sound !== false,
    vibrate: record.vibrate !== false,
    messageChannelId: sanitizeChannelId(record.messageChannelId),
    eventChannelId: sanitizeChannelId(record.eventChannelId),
  };
}

function normalizePushPrefs(value: unknown): PushNotificationPrefs {
  if (!value || typeof value !== 'object') return { ...DEFAULT_PUSH_PREFS };
  return sanitizePushPrefs(value);
}

async function recordPushEvent(
  admin: SupabaseClient,
  eventId: string,
  vaultId: string,
  eventKind: 'message' | 'incoming_call' | 'call_dismiss' | 'surprise_unlocked' | 'heartbeat_hug' | 'date_night',
): Promise<boolean> {
  try {
    await admin
      .from('private_push_events')
      .delete()
      .lt('created_at', new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString());
    const { error } = await admin.from('private_push_events').insert({
      event_id: eventId,
      vault_id: vaultId,
      event_kind: eventKind,
    });
    if (!error) return true;
    if (error.code === '23505') return false;
    console.error('Push event ledger insert failed.', error.code, error.message);
    // Fail open so a ledger outage does not drop alerts.
    return true;
  } catch (error) {
    console.error('Push event ledger failed.', error instanceof Error ? error.message : 'unknown');
    return true;
  }
}

async function loadActivePushTokens(
  admin: SupabaseClient,
  vaultId: string,
  excludeDeviceId: string,
): Promise<PushTokenRow[]> {
  const { data: devices, error: deviceError } = await admin
    .from('private_vault_devices')
    .select('device_id')
    .eq('vault_id', vaultId)
    .not('authorized_at', 'is', null)
    .is('revoked_at', null)
    .neq('device_id', excludeDeviceId);
  if (deviceError) {
    console.error('Push recipient lookup failed.', deviceError.message);
    return [];
  }
  const deviceIds = (devices ?? []).map((row) => String(row.device_id));
  if (deviceIds.length === 0) return [];
  const { data: tokens, error: tokenError } = await admin
    .from('private_push_tokens')
    .select('token,device_id,notification_prefs')
    .eq('vault_id', vaultId)
    .eq('enabled', true)
    .in('device_id', deviceIds)
    .limit(100);
  if (tokenError) {
    console.error('Push token lookup failed.', tokenError.message);
    return [];
  }
  return (tokens ?? []).map((row) => ({
    token: String(row.token),
    device_id: String(row.device_id),
    notification_prefs: row.notification_prefs
      ? normalizePushPrefs(row.notification_prefs)
      : { ...DEFAULT_PUSH_PREFS },
  }));
}

async function sendExpoPushBatch(
  admin: SupabaseClient,
  messages: Array<Record<string, unknown>>,
): Promise<void> {
  if (messages.length === 0) return;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const failedTokens: string[] = [];
  for (let start = 0; start < messages.length; start += 100) {
    const chunk = messages.slice(start, start + 100);
    try {
      const res = await fetch(EXPO_PUSH_ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify(chunk),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        console.error('Expo push request failed.', res.status);
        continue;
      }
      const payload = (await res.json().catch(() => null)) as {
        data?: Array<{ status?: string; details?: { error?: string } }>;
      } | null;
      const tickets = Array.isArray(payload?.data) ? payload.data : [];
      tickets.forEach((ticket, index) => {
        if (ticket?.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
          const original = chunk[index]?.to;
          if (typeof original === 'string') failedTokens.push(original);
        }
      });
    } catch (error) {
      console.error('Expo push transport failed.', error instanceof Error ? error.message : 'unknown');
    }
  }
  if (failedTokens.length > 0) {
    await admin.from('private_push_tokens').delete().in('token', failedTokens);
  }
}

async function sendMessagePush(
  admin: SupabaseClient,
  params: {
    vaultId: string;
    messageId: string;
    senderDeviceId: string;
  },
): Promise<void> {
  const eventId = `message:${params.messageId}`;
  const first = await recordPushEvent(admin, eventId, params.vaultId, 'message');
  if (!first) return;
  const tokens = await loadActivePushTokens(admin, params.vaultId, params.senderDeviceId);
  const messages: Array<Record<string, unknown>> = [];
  for (const row of tokens) {
    const prefs = row.notification_prefs ?? DEFAULT_PUSH_PREFS;
    if (!prefs.messages) continue;
    const channelId = prefs.messageChannelId || 'private-messages';
    messages.push({
      to: row.token,
      title: 'Private Message',
      body: 'You have a new private message',
      sound: prefs.sound ? 'default' : null,
      priority: 'high',
      channelId,
      ttl: 86400,
      data: {
        type: 'chat_message',
        vaultId: params.vaultId,
        messageId: params.messageId,
        eventId,
      },
    });
  }
  await sendExpoPushBatch(admin, messages);
}

async function sendPartnerActivityPush(
  admin: SupabaseClient,
  params: {
    vaultId: string;
    senderDeviceId: string;
    eventId: string;
    eventKind: 'surprise_unlocked' | 'heartbeat_hug' | 'date_night';
    route: string;
  },
): Promise<boolean> {
  const first = await recordPushEvent(admin, params.eventId, params.vaultId, params.eventKind);
  if (!first) return false;
  const tokens = await loadActivePushTokens(admin, params.vaultId, params.senderDeviceId);
  const copy =
    params.eventKind === 'surprise_unlocked'
      ? { title: 'Private Surprise Ready', body: 'A special surprise was prepared for you.' }
      : params.eventKind === 'date_night'
        ? { title: 'Virtual Date Night', body: 'Your partner started a shared moment together.' }
        : { title: 'Thinking of You', body: 'Your partner sent a warm pulse from afar.' };
  const messages: Array<Record<string, unknown>> = [];
  for (const row of tokens) {
    const prefs = row.notification_prefs ?? DEFAULT_PUSH_PREFS;
    if (!prefs.messages) continue;
    messages.push({
      to: row.token,
      title: copy.title,
      body: copy.body,
      sound: prefs.sound ? 'default' : null,
      priority: 'high',
      channelId: prefs.eventChannelId || prefs.messageChannelId || 'private-messages',
      ttl: 3600,
      data: {
        type: params.eventKind,
        route: params.route,
        vaultId: params.vaultId,
        eventId: params.eventId,
      },
    });
  }
  await sendExpoPushBatch(admin, messages);
  return true;
}

async function sendIncomingCallPush(
  admin: SupabaseClient,
  params: {
    vaultId: string;
    callId: string;
    callType: 'voice' | 'video';
    callerDeviceId: string;
    callerRole: string;
    callerName?: string;
  },
): Promise<void> {
  const eventId = `call:${params.callId}:ring`;
  const first = await recordPushEvent(admin, eventId, params.vaultId, 'incoming_call');
  if (!first) return;
  const tokens = await loadActivePushTokens(admin, params.vaultId, params.callerDeviceId);
  // Privacy: the lock-screen / closed-app alert must never show the caller's
  // name. The app shows the real name only after it is opened and unlocked.
  const messages: Array<Record<string, unknown>> = [];
  for (const row of tokens) {
    const prefs = row.notification_prefs ?? DEFAULT_PUSH_PREFS;
    if (!prefs.calls) continue;
    // Data-only message so the Android app's native FCM service can ring and
    // show Answer/Decline controls even when the app is killed.
    messages.push({
      to: row.token,
      priority: 'high',
      ttl: 75,
      data: {
        type: 'incoming_call',
        vaultId: params.vaultId,
        callId: params.callId,
        callType: params.callType,
        callerDeviceId: params.callerDeviceId,
        callerRole: params.callerRole,
        vibrate: prefs.vibrate ? '1' : '0',
        eventId,
      },
    });
  }
  await sendExpoPushBatch(admin, messages);
}

function sanitizeCallerName(value: unknown): string {
  if (typeof value !== 'string') return '';
  // Strip control characters and keep the display name short.
  let cleaned = '';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 32 && code !== 127) cleaned += ch;
    if (cleaned.length >= 60) break;
  }
  return cleaned.trim();
}

async function sendCallDismissPush(
  admin: SupabaseClient,
  params: { vaultId: string; callId: string; excludeDeviceId: string },
): Promise<void> {
  const eventId = `call:${params.callId}:dismiss`;
  const first = await recordPushEvent(admin, eventId, params.vaultId, 'call_dismiss');
  if (!first) return;
  const tokens = await loadActivePushTokens(admin, params.vaultId, params.excludeDeviceId);
  // Data-only message so the native FCM service stops the ring even when killed.
  const messages: Array<Record<string, unknown>> = tokens.map((row) => ({
    to: row.token,
    priority: 'high',
    ttl: 60,
    data: {
      type: 'call_dismiss',
      vaultId: params.vaultId,
      callId: params.callId,
      eventId,
    },
  }));
  await sendExpoPushBatch(admin, messages);
}

async function handleAction(
  admin: SupabaseClient,
  user: UserIdentity,
  action: string,
  body: Record<string, unknown>,
) {
  switch (action) {
    case 'register-primary': {
      const identity = await parseDeviceIdentity(body.identity);
      if (identity.role !== 'primary') throw new RequestError('Only a primary identity can register.', 400);
      let vaultVerifier: string | null = null;
      if (body.vaultVerifier !== undefined && body.vaultVerifier !== null) {
        const rawVerifier = requireString(body.vaultVerifier, 'Primary verifier', 64).toLowerCase();
        if (!/^[a-f0-9]{64}$/.test(rawVerifier)) {
          throw new RequestError('The primary verifier is invalid.', 400);
        }
        vaultVerifier = rawVerifier;
      }

      const { error } = await admin.rpc('register_primary_vault_device', {
        p_vault_id: identity.vaultId,
        p_device_id: identity.deviceId,
        p_auth_user_id: user.id,
        p_hpke_public_keyset: identity.hpkePublicKeyset,
        p_signing_public_keyset: identity.signingPublicKeyset,
        p_fingerprint: identity.fingerprint,
        p_vault_verifier: vaultVerifier,
      });
      throwDatabaseError(error, 'Primary-device registration failed.');
      return { registered: true };
    }

    case 'push-register': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const token = requireString(body.token, 'Push token', 512).trim();
      if (!/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,}\]$/.test(token)) {
        throw new RequestError('Push token is invalid.', 400);
      }
      const platform = body.platform === 'ios' ? 'ios' : 'android';
      const appProjectId =
        typeof body.appProjectId === 'string' && body.appProjectId.trim()
          ? body.appProjectId.trim().slice(0, 128)
          : null;
      const prefs = sanitizePushPrefs(body.prefs);
      await authorizeDevice(admin, user, vaultId, deviceId);
      await enforceRateLimit(
        admin,
        `push_reg:dev:${deviceId}`,
        60,
        30,
        'Too many push registration attempts.',
      );

      const { data: existing, error: existingError } = await admin
        .from('private_push_tokens')
        .select('auth_user_id,vault_id,device_id')
        .eq('token', token)
        .maybeSingle();
      if (existingError) throwDatabaseError(existingError, 'Push token ownership could not be checked.');
      if (existing && existing.auth_user_id !== user.id) {
        // If the previous owner device row was already revoked or deleted, release the stale
        // push token row so a cleanly re-paired or reinstalled phone can register push alerts.
        const { data: oldDevice } = await admin
          .from('private_vault_devices')
          .select('revoked_at')
          .eq('vault_id', existing.vault_id)
          .eq('device_id', existing.device_id)
          .maybeSingle();
        if (oldDevice && oldDevice.revoked_at === null) {
          throw new RequestError('Push token is already registered to another account.', 409);
        }
        await admin.from('private_push_tokens').delete().eq('token', token);
      } else if (
        existing &&
        (existing.vault_id !== vaultId || existing.device_id !== deviceId)
      ) {
        // The same token moved to another authorized device of this account.
        await admin.from('private_push_tokens').delete().eq('token', token);
      }

      const nowIso = new Date().toISOString();
      const { error: upsertError } = await admin.from('private_push_tokens').upsert(
        {
          vault_id: vaultId,
          device_id: deviceId,
          auth_user_id: user.id,
          token,
          platform,
          app_project_id: appProjectId,
          enabled: true,
          notification_prefs: prefs,
          updated_at: nowIso,
          last_seen_at: nowIso,
        },
        { onConflict: 'vault_id,device_id' },
      );
      if (upsertError) throwDatabaseError(upsertError, 'Push token could not be saved.');
      return { registered: true };
    }

    case 'push-unregister': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const token = requireString(body.token, 'Push token', 512).trim();
      await authorizeDevice(admin, user, vaultId, deviceId);
      const { error } = await admin
        .from('private_push_tokens')
        .delete()
        .eq('vault_id', vaultId)
        .eq('device_id', deviceId)
        .eq('auth_user_id', user.id)
        .eq('token', token);
      if (error) throwDatabaseError(error, 'Push token could not be removed.');
      return { unregistered: true };
    }

    case 'push-update-prefs': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const prefs = sanitizePushPrefs(body.prefs);
      await authorizeDevice(admin, user, vaultId, deviceId);
      const { data, error } = await admin
        .from('private_push_tokens')
        .update({ notification_prefs: prefs, updated_at: new Date().toISOString() })
        .eq('vault_id', vaultId)
        .eq('device_id', deviceId)
        .eq('auth_user_id', user.id)
        .select('device_id');
      if (error) throwDatabaseError(error, 'Push notification preferences could not be saved.');
      return { updated: Array.isArray(data) ? data.length : 0 };
    }

    case 'create-invitation': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const primaryDeviceId = requireUuid(body.primaryDeviceId, 'Primary device ID');
      const token = requireString(body.token, 'Invitation token', 128);
      if (!/^[a-f0-9]{128}$/i.test(token)) throw new RequestError('Invitation token is invalid.', 400);
      await requirePrimary(admin, user, vaultId, primaryDeviceId);
      const { count: activePairedCount, error: countError } = await admin
        .from('private_vault_devices')
        .select('device_id', { count: 'exact', head: true })
        .eq('vault_id', vaultId)
        .eq('role', 'paired')
        .is('revoked_at', null);
      if (countError) throwDatabaseError(countError, 'Pairing invitation could not be created.');
      if ((activePairedCount ?? 0) >= MAX_PAIRED_DEVICES) {
        throw new RequestError('paired_device_limit_reached', 409);
      }

      const invitationId = crypto.randomUUID();
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      const { error } = await admin.from('private_vault_invitations').insert({
        id: invitationId,
        vault_id: vaultId,
        primary_device_id: primaryDeviceId,
        token_hash: await sha256Hex(token),
        expires_at: expiresAt,
      });
      throwDatabaseError(error, 'Pairing invitation could not be created.');
      return { invitationId, expiresAt };
    }

    case 'request-pairing': {
      const invitationId = requireUuid(body.invitationId, 'Invitation ID');
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const token = requireString(body.token, 'Invitation token', 128);
      if (!/^[a-f0-9]{128}$/i.test(token)) throw new RequestError('Invitation token is invalid.', 400);
      const identity = await parseDeviceIdentity(body.identity);
      if (identity.role !== 'pending') throw new RequestError('A pending device identity is required.', 400);

      const { data: existingDevice, error: existingError } = await admin
        .from('private_vault_devices')
        .select('device_id')
        .eq('auth_user_id', user.id)
        .is('revoked_at', null)
        .maybeSingle();
      if (existingError) throwDatabaseError(existingError, 'Pairing request could not be created.');
      if (existingDevice) throw new RequestError('device_already_registered', 409);

      const { data: requestId, error } = await admin.rpc('consume_private_vault_invitation', {
        p_invitation_id: invitationId,
        p_vault_id: vaultId,
        p_token_hash: await sha256Hex(token),
        p_auth_user_id: user.id,
        p_device_id: identity.deviceId,
        p_hpke_public_keyset: identity.hpkePublicKeyset,
        p_signing_public_keyset: identity.signingPublicKeyset,
        p_fingerprint: identity.fingerprint,
      });
      throwDatabaseError(error, 'The invitation is expired, invalid, or already used.');
      if (typeof requestId !== 'string') {
        throw new RequestError('The pairing service returned an invalid response.', 500);
      }
      return { requestId };
    }

    case 'list-pairing-requests': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const primaryDeviceId = requireUuid(body.primaryDeviceId, 'Primary device ID');
      await requirePrimary(admin, user, vaultId, primaryDeviceId);
      const { data, error } = await admin
        .from('private_vault_pairing_requests')
        .select('id,device_id,hpke_public_keyset,signing_public_keyset,fingerprint,created_at')
        .eq('vault_id', vaultId)
        .eq('primary_device_id', primaryDeviceId)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: true });
      if (error) throwDatabaseError(error, 'Pairing requests could not be loaded.');
      return (data ?? []).map((request) => ({
        requestId: request.id,
        deviceId: request.device_id,
        hpkePublicKeyset: request.hpke_public_keyset,
        signingPublicKeyset: request.signing_public_keyset,
        fingerprint: request.fingerprint,
        createdAt: request.created_at,
      }));
    }

    case 'list-devices': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const primaryDeviceId = requireUuid(body.primaryDeviceId, 'Primary device ID');
      await requirePrimary(admin, user, vaultId, primaryDeviceId);
      const [
        { data, error },
        { data: profiles },
        { data: identityRow },
      ] = await Promise.all([
        admin
          .from('private_vault_devices')
          .select('device_id,fingerprint,created_at,authorized_at')
          .eq('vault_id', vaultId)
          .eq('role', 'paired')
          .is('revoked_at', null)
          .order('created_at', { ascending: true }),
        admin
          .from('private_pair_profiles')
          .select('device_id,permanent_name')
          .eq('vault_id', vaultId),
        admin
          .from('private_vault_identities')
          .select('paired_permanent_name')
          .eq('vault_id', vaultId)
          .maybeSingle(),
      ]);
      if (error) throwDatabaseError(error, 'Authorized devices could not be loaded.');
      const nameByDeviceId = new Map<string, string>();
      for (const row of profiles ?? []) {
        if (typeof row.permanent_name === 'string' && row.permanent_name.trim()) {
          nameByDeviceId.set(row.device_id, row.permanent_name.trim());
        }
      }
      const fallbackPairedName =
        (data ?? []).length <= 1 &&
        typeof identityRow?.paired_permanent_name === 'string' &&
        identityRow.paired_permanent_name.trim()
          ? identityRow.paired_permanent_name.trim()
          : null;
      return (data ?? []).map((device) => ({
        deviceId: device.device_id,
        fingerprint: device.fingerprint,
        createdAt: device.created_at,
        active: device.authorized_at !== null,
        displayName: nameByDeviceId.get(device.device_id) ?? fallbackPairedName,
      }));
    }

    case 'approve-pairing': {
      const requestId = requireUuid(body.requestId, 'Pairing request ID');
      const envelope = requireString(body.envelope, 'Encrypted key envelope', 16384);
      const signature = requireString(body.signature, 'Pairing signature', 256);
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(envelope) || !/^[A-Za-z0-9+/]+={0,2}$/.test(signature)) {
        throw new RequestError('The pairing approval is invalid.', 400);
      }
      const { error } = await admin.rpc('approve_private_vault_pairing', {
        p_request_id: requestId,
        p_primary_auth_user_id: user.id,
        p_envelope: envelope,
        p_signature: signature,
      });
      throwDatabaseError(error, 'The pairing request could not be approved.');
      return { approved: true };
    }

    case 'confirm-pairing': {
      const requestId = requireUuid(body.requestId, 'Pairing request ID');
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const signature = requireString(body.signature, 'Pairing confirmation signature', 128);
      const { data: pairing, error: pairingError } = await admin
        .from('private_vault_pairing_requests')
        .select('signing_public_keyset')
        .eq('id', requestId)
        .eq('vault_id', vaultId)
        .eq('device_id', deviceId)
        .eq('auth_user_id', user.id)
        .eq('status', 'approved')
        .maybeSingle();
      if (pairingError) throwDatabaseError(pairingError, 'Pairing confirmation could not be checked.');
      if (!pairing) throw new RequestError('The approved pairing request was not found.', 403);
      await verifyPairingCompletion(pairing.signing_public_keyset, requestId, vaultId, deviceId, signature);
      const { error } = await admin.rpc('confirm_private_vault_pairing', {
        p_request_id: requestId,
        p_auth_user_id: user.id,
        p_vault_id: vaultId,
        p_device_id: deviceId,
      });
      throwDatabaseError(error, 'Pairing confirmation could not be completed.');
      return { confirmed: true };
    }

    case 'reject-pairing': {
      const requestId = requireUuid(body.requestId, 'Pairing request ID');
      const { error } = await admin.rpc('reject_private_vault_pairing', {
        p_request_id: requestId,
        p_primary_auth_user_id: user.id,
      });
      throwDatabaseError(error, 'The pairing request could not be declined.');
      return { rejected: true };
    }

    case 'pairing-status': {
      const requestId = requireUuid(body.requestId, 'Pairing request ID');
      const { data, error } = await admin
        .from('private_vault_pairing_requests')
        .select('status,envelope,signature,expires_at,vault_id,device_id')
        .eq('id', requestId)
        .eq('auth_user_id', user.id)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Pairing status could not be loaded.');
      if (!data) throw new RequestError('The pairing request was not found.', 404);
      if (
        (data.status === 'pending' || data.status === 'approved') &&
        Date.parse(data.expires_at) <= Date.now()
      ) {
        return { status: 'expired' };
      }
      if (data.status === 'approved' && data.envelope && data.signature) {
        const { data: device, error: deviceError } = await admin
          .from('private_vault_devices')
          .select('revoked_at')
          .eq('vault_id', data.vault_id)
          .eq('device_id', data.device_id)
          .eq('auth_user_id', user.id)
          .maybeSingle();
        if (deviceError) throwDatabaseError(deviceError, 'Pairing status could not be loaded.');
        if (!device || device.revoked_at !== null) return { status: 'rejected' };
        return { status: 'approved', envelope: data.envelope, signature: data.signature };
      }
      return { status: data.status };
    }

    case 'device-status': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const { data, error } = await admin
        .from('private_vault_devices')
        .select('role,authorized_at,revoked_at')
        .eq('vault_id', vaultId)
        .eq('device_id', deviceId)
        .eq('auth_user_id', user.id)
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Device status could not be checked.');
      if (data && data.revoked_at !== null) return { status: 'revoked' };
      if (data && data.authorized_at !== null) return { status: 'authorized' };
      return { status: 'unknown' };
    }

    case 'rebind-device-session': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const nonce = requireString(body.nonce, 'Session recovery nonce', 128).trim();
      if (!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
        throw new RequestError('Session recovery nonce is invalid.', 400);
      }
      const signature = requireString(body.signature, 'Session recovery signature', 128);

      await enforceRateLimit(
        admin,
        `rebind:dev:${vaultId}:${deviceId}`,
        300,
        12,
        'Too many session recovery attempts for this device.',
      );
      await enforceRateLimit(
        admin,
        `rebind:usr:${user.id}`,
        300,
        12,
        'Too many session recovery attempts from this session.',
      );

      const { data: device, error: deviceError } = await admin
        .from('private_vault_devices')
        .select('vault_id,device_id,role,auth_user_id,authorized_at,revoked_at,signing_public_keyset')
        .eq('vault_id', vaultId)
        .eq('device_id', deviceId)
        .maybeSingle();
      if (deviceError) throwDatabaseError(deviceError, 'Device registration could not be loaded.');
      if (device && device.revoked_at !== null) {
        throw new RequestError('device_revoked', 403);
      }
      if (!device || device.authorized_at === null) {
        throw new RequestError('This device is not authorized for the vault.', 403);
      }

      await verifyEd25519Signature(
        device.signing_public_keyset,
        `arya-vault-rebind-v1:${vaultId}:${deviceId}:${user.id}:${nonce}`,
        signature,
        'The session recovery signature is invalid.',
        'The session recovery proof could not be verified.',
      );

      const nonceHash = await sha256Hex(nonce);
      await enforceRateLimit(
        admin,
        `rebind_nonce:${vaultId}:${deviceId}:${nonceHash}`,
        3600,
        1,
        'This session recovery proof was already used.',
      );

      if (device.auth_user_id !== user.id) {
        const { data: conflicting, error: conflictError } = await admin
          .from('private_vault_devices')
          .select('vault_id,device_id,role,revoked_at')
          .eq('auth_user_id', user.id)
          .maybeSingle();
        if (conflictError) throwDatabaseError(conflictError, 'Session ownership could not be verified.');
        if (
          conflicting &&
          conflicting.revoked_at === null &&
          (conflicting.vault_id !== vaultId || conflicting.device_id !== deviceId)
        ) {
          throw new RequestError('This authentication session is already linked to another device.', 409);
        }
        if (
          conflicting &&
          conflicting.revoked_at !== null &&
          (conflicting.vault_id !== vaultId || conflicting.device_id !== deviceId)
        ) {
          if (conflicting.role === 'primary') {
            throw new RequestError('device_revoked', 403);
          }
          // Release auth_user_id on the dead revoked paired row while keeping its message/diary history intact.
          await admin
            .from('private_vault_devices')
            .update({ auth_user_id: crypto.randomUUID() })
            .eq('vault_id', conflicting.vault_id)
            .eq('device_id', conflicting.device_id)
            .not('revoked_at', 'is', null);
        }

        const { error: updateError } = await admin
          .from('private_vault_devices')
          .update({ auth_user_id: user.id })
          .eq('vault_id', vaultId)
          .eq('device_id', deviceId)
          .is('revoked_at', null);
        if (updateError) throwDatabaseError(updateError, 'The device session could not be rebound.');
      }

      return {
        rebound: true,
        role: device.role,
        deviceId,
      };
    }

    case 'revoke-device': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const primaryDeviceId = requireUuid(body.primaryDeviceId, 'Primary device ID');
      await requirePrimary(admin, user, vaultId, primaryDeviceId);
      const { error } = await admin.rpc('revoke_private_vault_device', {
        p_vault_id: vaultId,
        p_device_id: deviceId,
        p_primary_auth_user_id: user.id,
      });
      throwDatabaseError(error, 'The paired device could not be revoked.');
      return { revoked: true };
    }

    case 'sync-download': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);
      const { data: devices, error: devicesError } = await admin
        .from('private_vault_devices')
        .select('device_id')
        .eq('vault_id', vaultId)
        .not('authorized_at', 'is', null)
        .is('revoked_at', null);
      if (devicesError) throwDatabaseError(devicesError, 'Encrypted sync data could not be loaded.');
      const authorizedIds = (devices ?? []).map((device) => device.device_id);
      if (authorizedIds.length === 0) return [];
      const { data, error } = await admin
        .from('private_vault_device_sync_state')
        .select('device_id,ciphertext')
        .eq('vault_id', vaultId)
        .in('device_id', authorizedIds);
      if (error) throwDatabaseError(error, 'Encrypted sync data could not be loaded.');
      return data ?? [];
    }

    case 'sync-upload': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const ciphertext = requireString(body.ciphertext, 'Encrypted sync state', 1048576);
      if (
        ciphertext.length % 4 !== 0 ||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext) ||
        new TextEncoder().encode(ciphertext).length > 1048576
      ) {
        throw new RequestError('Encrypted sync state is invalid.', 400);
      }
      await authorizeDevice(admin, user, vaultId, deviceId);
      const { error } = await admin.from('private_vault_device_sync_state').upsert({
        vault_id: vaultId,
        device_id: deviceId,
        ciphertext,
        updated_at: new Date().toISOString(),
      });
      throwDatabaseError(error, 'Encrypted sync state could not be saved.');
      return { saved: true };
    }

    case 'presence-ping': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);
      const nowIso = new Date().toISOString();
      await touchDeviceLastSeen(admin, vaultId, deviceId, nowIso);
      return { ok: true, serverTime: nowIso };
    }

    case 'profile-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      // Update authenticated device heartbeat before reading signal devices for genuine online/last-seen presence
      const touchDevice = body.touchPresence !== false;
      if (touchDevice) {
        await touchDeviceLastSeen(admin, vaultId, deviceId);
      }

      const [
        { data: devices, error: devicesError },
        { data: profiles, error: profilesError },
        { data: signalDevices, error: signalError },
        { data: identityRow, error: identityError },
      ] = await Promise.all([
        admin
          .from('private_vault_devices')
          .select('device_id,role,fingerprint,created_at,authorized_at')
          .eq('vault_id', vaultId)
          .not('authorized_at', 'is', null)
          .is('revoked_at', null)
          .order('created_at', { ascending: true }),
        admin
          .from('private_pair_profiles')
          .select('device_id,role,display_name_ciphertext,permanent_name,locked_at,updated_at')
          .eq('vault_id', vaultId),
        admin
          .from('private_signal_devices')
          .select('device_id,registration_id,identity_key,identity_fingerprint,device_name_ciphertext,last_seen_at,updated_at')
          .eq('vault_id', vaultId),
        admin
          .from('private_vault_identities')
          .select('primary_permanent_name,paired_permanent_name,paired_name_locked_at,updated_at')
          .eq('vault_id', vaultId)
          .maybeSingle(),
      ]);

      if (devicesError) throwDatabaseError(devicesError, 'Pair devices could not be loaded.');
      if (profilesError) throwDatabaseError(profilesError, 'Pair profiles could not be loaded.');
      if (signalError) throwDatabaseError(signalError, 'Signal device keys could not be loaded.');
      if (identityError) throwDatabaseError(identityError, 'Pair permanent identities could not be loaded.');
      return {
        devices: devices ?? [],
        profiles: profiles ?? [],
        signalDevices: signalDevices ?? [],
        pairIdentity: {
          primaryPermanentName: identityRow?.primary_permanent_name ?? 'Anup',
          pairedPermanentName: identityRow?.paired_permanent_name ?? null,
          pairedNameLockedAt: identityRow?.paired_name_locked_at ?? null,
        },
      };
    }

    case 'profile-update': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const displayNameCiphertext = requireBase64Ciphertext(
        body.displayNameCiphertext,
        'Encrypted author profile',
        4096,
      );
      const rawRequestedName = typeof body.permanentName === 'string' ? body.permanentName.trim() : '';
      const device = await authorizeDevice(admin, user, vaultId, deviceId);
      const requestedName = device.role === 'primary' ? (rawRequestedName || 'Anup') : rawRequestedName;

      if (device.role === 'primary' && requestedName.toLowerCase() !== 'anup') {
        throw new RequestError('Primary device identity is permanently assigned as Anup.', 409);
      }
      if (device.role === 'paired' && requestedName.toLowerCase() === 'anup') {
        throw new RequestError('The display name "Anup" is reserved for the primary device.', 409);
      }

      const { data: rpcRows, error } = await admin.rpc('register_permanent_display_name', {
        p_vault_id: vaultId,
        p_device_id: deviceId,
        p_role: device.role,
        p_requested_name: requestedName,
        p_ciphertext: displayNameCiphertext,
      });
      throwDatabaseError(error, 'Permanent author identity could not be saved.');
      const resolved = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      return {
        saved: true,
        permanentName: resolved?.canonical_name ?? (device.role === 'primary' ? 'Anup' : requestedName),
        alreadyLocked: Boolean(resolved?.already_locked),
        updatedAt: new Date().toISOString(),
      };
    }

    case 'diary-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      // Trusted-primary policy: the primary device (Anup) can read every diary page in the
      // paired vault, including private pages written on the secondary device. Other devices
      // only receive shared pages plus their own role's pages.
      let query = admin
        .from('private_diary_entries')
        .select('id,author_device_id,author_role,entry_date,ciphertext,key_version,version,visibility,deleted_at,created_at,updated_at')
        .eq('vault_id', vaultId);

      if (device.role !== 'primary') {
        query = query.or(`visibility.eq.shared,author_role.eq.${device.role}`);
      }

      query = query
        .order('updated_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(500);

      if (typeof body.sinceUpdatedAt === 'string' && body.sinceUpdatedAt.trim().length > 0) {
        query = query.gte('updated_at', requireIsoTimestamp(body.sinceUpdatedAt, 'Sync cursor'));
      }

      const { data, error } = await query;
      if (error) throwDatabaseError(error, 'Paired diary entries could not be loaded.');
      const entries = data ?? [];
      const v2EntryIds = entries.filter((e) => Number(e.key_version) === 2).map((e) => e.id);
      let envelopeByEntry: Record<string, { ciphertext_type: number; wrapped_key_ciphertext: string; sender_device_id: string }> = {};
      if (v2EntryIds.length > 0) {
        const { data: envRows, error: envError } = await admin
          .from('private_diary_envelopes')
          .select('entry_id,sender_device_id,ciphertext_type,wrapped_key_ciphertext')
          .eq('vault_id', vaultId)
          .eq('recipient_device_id', deviceId)
          .in('entry_id', v2EntryIds);
        if (envError) throwDatabaseError(envError, 'Diary encryption envelopes could not be loaded.');
        envelopeByEntry = Object.fromEntries(
          (envRows ?? []).map((row) => [
            row.entry_id,
            {
              sender_device_id: row.sender_device_id,
              ciphertext_type: row.ciphertext_type,
              wrapped_key_ciphertext: row.wrapped_key_ciphertext,
            },
          ]),
        );
      }

      return {
        entries: entries.map((entry) => ({
          ...entry,
          envelope: envelopeByEntry[entry.id] ?? null,
        })),
        serverTime: new Date().toISOString(),
      };
    }

    case 'diary-upsert': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const entryId = requireUuid(body.entryId, 'Diary entry ID');
      const entryDate = requireDateString(body.entryDate, 'Diary entry date');
      const ciphertext = requireBase64Ciphertext(body.ciphertext, 'Encrypted diary entry', 131072);
      const rawKeyVersion = body.keyVersion;
      const keyVersion = rawKeyVersion === 2 ? 2 : 1;
      const rawExpectedVersion = body.expectedVersion;
      const expectedVersion =
        typeof rawExpectedVersion === 'number' &&
        Number.isSafeInteger(rawExpectedVersion) &&
        rawExpectedVersion >= 0
          ? rawExpectedVersion
          : 0;

      const visibility = body.visibility === 'shared' ? 'shared' : 'private';
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      let validatedEnvelopes: Array<{
        recipientDeviceId: string;
        ciphertextType: number;
        wrappedKeyCiphertext: string;
      }> = [];

      if (keyVersion === 2) {
        if (!Array.isArray(body.envelopes) || body.envelopes.length === 0 || body.envelopes.length > 5) {
          throw new RequestError('Diary key envelopes are required.', 400);
        }
        const { data: activeDevices, error: activeErr } = await admin
          .from('private_vault_devices')
          .select('device_id,role')
          .eq('vault_id', vaultId)
          .not('authorized_at', 'is', null)
          .is('revoked_at', null);
        if (activeErr) throwDatabaseError(activeErr, 'Authorized devices could not be verified.');
        const activeById = new Map((activeDevices ?? []).map((d) => [d.device_id, d.role]));

        for (const item of body.envelopes) {
          const rec = requireRecord(item, 'Diary envelope');
          const recipientDeviceId = requireUuid(rec.recipientDeviceId, 'Recipient device ID');
          const targetRole = activeById.get(recipientDeviceId);
          if (!targetRole) {
            throw new RequestError('Diary envelope targets an unauthorized or revoked device.', 403);
          }
          // Private pages written on the paired device also get a key envelope for the
          // trusted primary device. No other cross-role private envelope is allowed.
          const isTrustedPrimaryEnvelope =
            device.role === 'paired' && targetRole === 'primary';
          if (visibility === 'private' && targetRole !== device.role && !isTrustedPrimaryEnvelope) {
            throw new RequestError(
              'Private diary entries are only visible to their author and the trusted primary device.',
              403,
            );
          }
          const ciphertextType = Number(rec.ciphertextType);
          if (ciphertextType !== 2 && ciphertextType !== 3 && ciphertextType !== 10) {
            throw new RequestError('Diary envelope ciphertext type is invalid.', 400);
          }
          const wrappedKeyCiphertext = requireBase64Ciphertext(
            rec.wrappedKeyCiphertext,
            'Wrapped diary key',
            16384,
          );
          validatedEnvelopes.push({ recipientDeviceId, ciphertextType, wrappedKeyCiphertext });
        }
      }

      const { data: existing, error: lookupError } = await admin
        .from('private_diary_entries')
        .select('id,author_device_id,author_role,entry_date,ciphertext,key_version,version,visibility,deleted_at,created_at,updated_at')
        .eq('vault_id', vaultId)
        .eq('id', entryId)
        .maybeSingle();

      if (lookupError) throwDatabaseError(lookupError, 'Diary entry lookup failed.');
      if (existing && existing.visibility === 'private' && existing.author_role !== device.role) {
        throw new RequestError('Private diary entries belong strictly to their author.', 403);
      }

      const saveEnvelopes = async () => {
        if (keyVersion !== 2 || validatedEnvelopes.length === 0) return;
        const nowEnvIso = new Date().toISOString();
        const { error: envUpsertError } = await admin.from('private_diary_envelopes').upsert(
          validatedEnvelopes.map((env) => ({
            entry_id: entryId,
            vault_id: vaultId,
            recipient_device_id: env.recipientDeviceId,
            sender_device_id: deviceId,
            ciphertext_type: env.ciphertextType,
            wrapped_key_ciphertext: env.wrappedKeyCiphertext,
            updated_at: nowEnvIso,
          })),
        );
        if (envUpsertError) throwDatabaseError(envUpsertError, 'Diary key envelopes could not be saved.');
      };

      if (!existing) {
        const nowIso = new Date().toISOString();
        const { data: inserted, error: insertError } = await admin
          .from('private_diary_entries')
          .insert({
            id: entryId,
            vault_id: vaultId,
            author_device_id: deviceId,
            author_role: device.role,
            entry_date: entryDate,
            ciphertext,
            key_version: keyVersion,
            visibility,
            version: 1,
            created_at: nowIso,
            updated_at: nowIso,
          })
          .select('id,author_device_id,author_role,entry_date,ciphertext,key_version,version,visibility,deleted_at,created_at,updated_at')
          .single();

        if (insertError) throwDatabaseError(insertError, 'Diary entry could not be created.');
        await saveEnvelopes();
        const ownEnv = validatedEnvelopes.find((e) => e.recipientDeviceId === deviceId);
        return {
          conflict: false,
          entry: {
            ...inserted,
            envelope: ownEnv
              ? {
                  sender_device_id: deviceId,
                  ciphertext_type: ownEnv.ciphertextType,
                  wrapped_key_ciphertext: ownEnv.wrappedKeyCiphertext,
                }
              : null,
          },
        };
      }

      if (expectedVersion !== Number(existing.version)) {
        return { conflict: true, serverEntry: existing };
      }

      const nowIso = new Date().toISOString();
      const { data: updated, error: updateError } = await admin
        .from('private_diary_entries')
        .update({
          entry_date: entryDate,
          ciphertext,
          key_version: keyVersion,
          visibility,
          deleted_at: null,
          version: Number(existing.version) + 1,
          updated_at: nowIso,
        })
        .eq('vault_id', vaultId)
        .eq('id', entryId)
        .eq('version', existing.version)
        .select('id,author_device_id,author_role,entry_date,ciphertext,key_version,version,visibility,deleted_at,created_at,updated_at')
        .maybeSingle();

      if (updateError) throwDatabaseError(updateError, 'Diary entry could not be updated.');
      if (!updated) {
        const { data: latest } = await admin
          .from('private_diary_entries')
          .select('id,author_device_id,author_role,entry_date,ciphertext,key_version,version,visibility,deleted_at,created_at,updated_at')
          .eq('vault_id', vaultId)
          .eq('id', entryId)
          .maybeSingle();
        return { conflict: true, serverEntry: latest ?? existing };
      }
      await saveEnvelopes();
      const ownEnv = validatedEnvelopes.find((e) => e.recipientDeviceId === deviceId);
      return {
        conflict: false,
        entry: {
          ...updated,
          envelope: ownEnv
            ? {
                sender_device_id: deviceId,
                ciphertext_type: ownEnv.ciphertextType,
                wrapped_key_ciphertext: ownEnv.wrappedKeyCiphertext,
              }
            : null,
        },
      };
    }

    case 'diary-delete': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const entryId = requireUuid(body.entryId, 'Diary entry ID');
      const rawExpectedVersion = body.expectedVersion;
      const expectedVersion =
        typeof rawExpectedVersion === 'number' &&
        Number.isSafeInteger(rawExpectedVersion) &&
        rawExpectedVersion >= 1
          ? rawExpectedVersion
          : null;

      const device = await authorizeDevice(admin, user, vaultId, deviceId);
      const { data: existing, error: lookupError } = await admin
        .from('private_diary_entries')
        .select('id,author_device_id,author_role,entry_date,ciphertext,key_version,version,visibility,deleted_at,created_at,updated_at')
        .eq('vault_id', vaultId)
        .eq('id', entryId)
        .maybeSingle();

      if (lookupError) throwDatabaseError(lookupError, 'Diary entry lookup failed.');
      if (!existing) return { deleted: true, missing: true };
      if (existing.visibility === 'private' && existing.author_role !== device.role) {
        throw new RequestError('Private diary entries belong strictly to their author.', 403);
      }
      if (expectedVersion !== null && Number(existing.version) !== expectedVersion) {
        return { deleted: false, conflict: true, serverEntry: existing };
      }

      const nowIso = new Date().toISOString();
      const { data: tombstoned, error: deleteError } = await admin
        .from('private_diary_entries')
        .update({
          deleted_at: nowIso,
          version: Number(existing.version) + 1,
          updated_at: nowIso,
        })
        .eq('vault_id', vaultId)
        .eq('id', entryId)
        .eq('version', existing.version)
        .select('id,author_device_id,author_role,entry_date,ciphertext,key_version,version,deleted_at,created_at,updated_at')
        .maybeSingle();

      if (deleteError) throwDatabaseError(deleteError, 'Diary entry could not be deleted.');
      if (!tombstoned) {
        return { deleted: false, conflict: true, serverEntry: existing };
      }
      return { deleted: true, entry: tombstoned };
    }

    case 'diary-share-envelopes': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const entryId = requireUuid(body.entryId, 'Diary entry ID');
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: entry, error: entryError } = await admin
        .from('private_diary_entries')
        .select('id,key_version,author_device_id,author_role,visibility')
        .eq('vault_id', vaultId)
        .eq('id', entryId)
        .maybeSingle();
      if (entryError) throwDatabaseError(entryError, 'Diary entry lookup failed.');
      if (!entry || Number(entry.key_version) !== 2) {
        throw new RequestError('Diary entry does not use per-device key wrapping.', 400);
      }
      if (entry.visibility === 'private' && entry.author_role !== device.role) {
        throw new RequestError(
          'Private diary entries are only visible to their author and the trusted primary device.',
          403,
        );
      }
      if (!Array.isArray(body.envelopes) || body.envelopes.length === 0 || body.envelopes.length > 5) {
        throw new RequestError('Diary key envelopes are required.', 400);
      }
      const { data: activeDevices } = await admin
        .from('private_vault_devices')
        .select('device_id,role')
        .eq('vault_id', vaultId)
        .not('authorized_at', 'is', null)
        .is('revoked_at', null);
      // Shared pages may be wrapped for any authorized device. Private pages written on
      // the paired device may only be wrapped for the paired author devices and the
      // trusted primary device. Private pages written on the primary device stay private.
      const activeIds = new Set(
        (activeDevices ?? [])
          .filter((d) => {
            if (entry.visibility === 'shared') return true;
            if (d.role === entry.author_role) return true;
            return entry.author_role === 'paired' && d.role === 'primary';
          })
          .map((d) => d.device_id),
      );

      const rows = [];
      const nowIso = new Date().toISOString();
      for (const item of body.envelopes) {
        const rec = requireRecord(item, 'Diary envelope');
        const recipientDeviceId = requireUuid(rec.recipientDeviceId, 'Recipient device ID');
        if (!activeIds.has(recipientDeviceId)) continue;
        const ciphertextType = Number(rec.ciphertextType);
        if (ciphertextType !== 2 && ciphertextType !== 3 && ciphertextType !== 10) {
          throw new RequestError('Diary envelope ciphertext type is invalid.', 400);
        }
        const wrappedKeyCiphertext = requireBase64Ciphertext(
          rec.wrappedKeyCiphertext,
          'Wrapped diary key',
          16384,
        );
        rows.push({
          entry_id: entryId,
          vault_id: vaultId,
          recipient_device_id: recipientDeviceId,
          sender_device_id: deviceId,
          ciphertext_type: ciphertextType,
          wrapped_key_ciphertext: wrappedKeyCiphertext,
          updated_at: nowIso,
        });
      }
      if (rows.length > 0) {
        const { error: upsertErr } = await admin.from('private_diary_envelopes').upsert(rows);
        if (upsertErr) throwDatabaseError(upsertErr, 'Diary envelopes could not be shared.');
      }
      return { shared: rows.length };
    }

    case 'signal-register': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const registrationId = Number(body.registrationId);
      if (!Number.isSafeInteger(registrationId) || registrationId <= 0 || registrationId > 16380) {
        throw new RequestError('Signal registration ID is invalid.', 400);
      }
      const identityKey = requireBase64Ciphertext(body.identityKey, 'Signal identity key', 256);
      const identityFingerprint = requireString(body.identityFingerprint, 'Signal identity fingerprint', 128);
      const signedPreKeyId = Number(body.signedPreKeyId);
      if (!Number.isSafeInteger(signedPreKeyId) || signedPreKeyId < 0) {
        throw new RequestError('Signed prekey ID is invalid.', 400);
      }
      const signedPreKeyPublic = requireBase64Ciphertext(body.signedPreKeyPublic, 'Signed prekey public', 256);
      const signedPreKeySignature = requireBase64Ciphertext(body.signedPreKeySignature, 'Signed prekey signature', 512);
      const kyberPreKeyId = Number(body.kyberPreKeyId);
      if (!Number.isSafeInteger(kyberPreKeyId) || kyberPreKeyId < 0) {
        throw new RequestError('Kyber prekey ID is invalid.', 400);
      }
      const kyberPreKeyPublic = requireBase64Ciphertext(body.kyberPreKeyPublic, 'Kyber prekey public', 8192);
      const kyberPreKeySignature = requireBase64Ciphertext(body.kyberPreKeySignature, 'Kyber prekey signature', 512);
      const deviceNameCiphertext =
        typeof body.deviceNameCiphertext === 'string' && body.deviceNameCiphertext.length > 0
          ? requireBase64Ciphertext(body.deviceNameCiphertext, 'Encrypted device label', 4096)
          : null;

      const nowIso = new Date().toISOString();
      const { error: upsertError } = await admin.from('private_signal_devices').upsert({
        vault_id: vaultId,
        device_id: deviceId,
        registration_id: registrationId,
        identity_key: identityKey,
        identity_fingerprint: identityFingerprint,
        signed_prekey_id: signedPreKeyId,
        signed_prekey_public: signedPreKeyPublic,
        signed_prekey_signature: signedPreKeySignature,
        kyber_prekey_id: kyberPreKeyId,
        kyber_prekey_public: kyberPreKeyPublic,
        kyber_prekey_signature: kyberPreKeySignature,
        ...(deviceNameCiphertext ? { device_name_ciphertext: deviceNameCiphertext } : {}),
        last_seen_at: nowIso,
        updated_at: nowIso,
      });
      if (upsertError) throwDatabaseError(upsertError, 'Signal device registration failed.');

      if (Array.isArray(body.oneTimePreKeys) && body.oneTimePreKeys.length > 0) {
        if (body.oneTimePreKeys.length > 100) {
          throw new RequestError('Too many one-time prekeys in a single batch.', 400);
        }
        const prekeyRows = body.oneTimePreKeys.map((item) => {
          const rec = requireRecord(item, 'One-time prekey');
          const prekeyId = Number(rec.preKeyId);
          if (!Number.isSafeInteger(prekeyId) || prekeyId < 0) {
            throw new RequestError('One-time prekey ID is invalid.', 400);
          }
          const publicKey = requireBase64Ciphertext(rec.publicKey, 'One-time prekey public', 256);
          return {
            vault_id: vaultId,
            device_id: deviceId,
            prekey_id: prekeyId,
            public_key: publicKey,
          };
        });
        const { error: otpkError } = await admin
          .from('private_signal_one_time_prekeys')
          .upsert(prekeyRows, { onConflict: 'vault_id,device_id,prekey_id' });
        if (otpkError) throwDatabaseError(otpkError, 'One-time prekeys could not be stored.');
      }

      const { count, error: countError } = await admin
        .from('private_signal_one_time_prekeys')
        .select('prekey_id', { count: 'exact', head: true })
        .eq('vault_id', vaultId)
        .eq('device_id', deviceId);
      if (countError) throwDatabaseError(countError, 'Could not count one-time prekeys.');

      return { registered: true, remainingPreKeys: count ?? 0 };
    }

    case 'signal-prekey-bundle': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const targetDeviceId = requireUuid(body.targetDeviceId, 'Target device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data, error } = await admin.rpc('consume_signal_prekey_bundle', {
        p_vault_id: vaultId,
        p_requester_device_id: deviceId,
        p_target_device_id: targetDeviceId,
      });
      throwDatabaseError(error, 'Prekey bundle could not be loaded.');
      if (!data) {
        throw new RequestError('Target device has not published Signal encryption keys yet.', 404);
      }
      return { bundle: data };
    }

    case 'chat-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const rawLimit = body.limit;
      const limit =
        typeof rawLimit === 'number' && Number.isSafeInteger(rawLimit)
          ? Math.min(100, Math.max(1, rawLimit))
          : 50;

      const selectCols =
        'id,seq,sender_device_id,sender_role,client_created_at,ciphertext,protocol_version,message_kind,pinned_at,edited_at,delivered_to,read_by,deleted_at,created_at,updated_at';

      const attachEnvelopes = async (rows: Array<Record<string, unknown>>) => {
        const v2Ids = rows
          .filter((r) => Number(r.protocol_version) === 2)
          .map((r) => String(r.id));
        if (v2Ids.length === 0) {
          return rows.map((r) => ({ ...r, envelope: null }));
        }
        const { data: envRows, error: envError } = await admin
          .from('private_chat_envelopes')
          .select('message_id,sender_device_id,ciphertext_type,ciphertext')
          .eq('vault_id', vaultId)
          .eq('recipient_device_id', deviceId)
          .in('message_id', v2Ids);
        if (envError) throwDatabaseError(envError, 'Encrypted message envelopes could not be loaded.');
        const envMap = new Map(
          (envRows ?? []).map((e) => [
            e.message_id,
            {
              sender_device_id: e.sender_device_id,
              ciphertext_type: e.ciphertext_type,
              ciphertext: e.ciphertext,
            },
          ]),
        );
        return rows.map((r) => ({
          ...r,
          envelope: envMap.get(String(r.id)) ?? null,
        }));
      };

      if (typeof body.updatedSince === 'string' && body.updatedSince.trim().length > 0) {
        const sinceIso = requireIsoTimestamp(body.updatedSince, 'Chat sync cursor');
        const { data, error } = await admin
          .from('private_chat_messages')
          .select(selectCols)
          .eq('vault_id', vaultId)
          .gte('updated_at', sinceIso)
          .order('seq', { ascending: true })
          .limit(limit);
        if (error) throwDatabaseError(error, 'Messages could not be synchronized.');
        return {
          messages: await attachEnvelopes((data ?? []) as Array<Record<string, unknown>>),
          hasMoreOlder: false,
          serverTime: new Date().toISOString(),
        };
      }

      if (typeof body.afterSeq === 'number' && Number.isSafeInteger(body.afterSeq) && body.afterSeq >= 0) {
        const { data, error } = await admin
          .from('private_chat_messages')
          .select(selectCols)
          .eq('vault_id', vaultId)
          .gt('seq', body.afterSeq)
          .order('seq', { ascending: true })
          .limit(limit);
        if (error) throwDatabaseError(error, 'New messages could not be loaded.');
        return {
          messages: await attachEnvelopes((data ?? []) as Array<Record<string, unknown>>),
          hasMoreOlder: false,
          serverTime: new Date().toISOString(),
        };
      }

      let query = admin
        .from('private_chat_messages')
        .select(selectCols)
        .eq('vault_id', vaultId)
        .order('seq', { ascending: false })
        .limit(limit + 1);

      if (typeof body.beforeSeq === 'number' && Number.isSafeInteger(body.beforeSeq) && body.beforeSeq > 0) {
        query = query.lt('seq', body.beforeSeq);
      }

      const { data, error } = await query;
      if (error) throwDatabaseError(error, 'Messages could not be loaded.');
      const rows = data ?? [];
      const hasMoreOlder = rows.length > limit;
      const trimmed = hasMoreOlder ? rows.slice(0, limit) : rows;
      trimmed.reverse();
      return {
        messages: await attachEnvelopes(trimmed as Array<Record<string, unknown>>),
        hasMoreOlder,
        serverTime: new Date().toISOString(),
      };
    }

    case 'chat-send': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const messageId = requireUuid(body.messageId, 'Message ID');
      const clientCreatedAt = requireIsoTimestamp(body.clientCreatedAt, 'Message timestamp');
      const protocolVersion = body.protocolVersion === 2 ? 2 : 1;
      const rawKind = typeof body.messageKind === 'string' ? body.messageKind : 'text';
      const messageKind = ALLOWED_CHAT_KINDS.has(rawKind) ? rawKind : 'text';

      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      // Idempotent duplicate check prevents duplicate bubbles on retries or spotty mobile networks
      const selectCols =
        'id,seq,sender_device_id,sender_role,client_created_at,ciphertext,protocol_version,message_kind,pinned_at,edited_at,delivered_to,read_by,deleted_at,created_at,updated_at';
      const { data: existing, error: existingError } = await admin
        .from('private_chat_messages')
        .select(selectCols)
        .eq('vault_id', vaultId)
        .eq('id', messageId)
        .maybeSingle();

      if (existingError) throwDatabaseError(existingError, 'Message delivery check failed.');
      if (existing) {
        let ownEnv = null;
        if (Number(existing.protocol_version) === 2) {
          const { data: envRow } = await admin
            .from('private_chat_envelopes')
            .select('sender_device_id,ciphertext_type,ciphertext')
            .eq('message_id', messageId)
            .eq('recipient_device_id', deviceId)
            .maybeSingle();
          ownEnv = envRow ?? null;
        }
        return { duplicate: true, message: { ...existing, envelope: ownEnv } };
      }

      if (protocolVersion !== 2) {
        throw new RequestError('Signal Protocol v2 envelopes are required for new messages.', 400);
      }

      if (!Array.isArray(body.envelopes) || body.envelopes.length === 0 || body.envelopes.length > 5) {
        throw new RequestError('At least one encrypted recipient envelope is required.', 400);
      }

      const { data: activeDevices, error: activeDevicesError } = await admin
        .from('private_vault_devices')
        .select('device_id')
        .eq('vault_id', vaultId)
        .not('authorized_at', 'is', null)
        .is('revoked_at', null);
      if (activeDevicesError) throwDatabaseError(activeDevicesError, 'Authorized devices could not be verified.');
      const activeIds = new Set((activeDevices ?? []).map((d) => d.device_id));

      const validatedEnvelopes: Array<{
        recipientDeviceId: string;
        ciphertextType: number;
        ciphertext: string;
      }> = [];
      for (const item of body.envelopes) {
        const rec = requireRecord(item, 'Signal envelope');
        const recipientDeviceId = requireUuid(rec.recipientDeviceId, 'Recipient device ID');
        if (!activeIds.has(recipientDeviceId)) {
          throw new RequestError('Message targets an unauthorized or revoked device.', 403);
        }
        const ciphertextType = Number(rec.ciphertextType);
        if (ciphertextType !== 2 && ciphertextType !== 3 && ciphertextType !== 10) {
          throw new RequestError('Signal envelope ciphertext type is invalid.', 400);
        }
        if (recipientDeviceId !== deviceId && ciphertextType === 10) {
          throw new RequestError('Recipient devices must receive Signal Protocol ciphertexts.', 400);
        }
        const ciphertext = requireBase64Ciphertext(rec.ciphertext, 'Encrypted Signal payload', 131072);
        validatedEnvelopes.push({ recipientDeviceId, ciphertextType, ciphertext });
      }

      const nowIso = new Date().toISOString();
      const { data: inserted, error: insertError } = await admin
        .from('private_chat_messages')
        .insert({
          id: messageId,
          vault_id: vaultId,
          sender_device_id: deviceId,
          sender_role: device.role,
          client_created_at: clientCreatedAt,
          ciphertext: 'SIGNAL_V2_ENVELOPE',
          protocol_version: 2,
          message_kind: messageKind,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select(selectCols)
        .single();

      if (insertError) throwDatabaseError(insertError, 'Encrypted message could not be sent.');

      await Promise.all([
        admin.from('private_chat_envelopes').insert(
          validatedEnvelopes.map((env) => ({
            message_id: messageId,
            vault_id: vaultId,
            recipient_device_id: env.recipientDeviceId,
            sender_device_id: deviceId,
            ciphertext_type: env.ciphertextType,
            ciphertext: env.ciphertext,
            created_at: nowIso,
          })),
        ).then(({ error: envInsertError }) => {
          if (envInsertError) {
            return admin.from('private_chat_messages').delete().eq('id', messageId).then(() => {
              throwDatabaseError(envInsertError, 'Encrypted message envelopes could not be stored.');
            });
          }
        }),
        touchDeviceLastSeen(admin, vaultId, deviceId, nowIso),
      ]);

      await sendMessagePush(admin, {
        vaultId,
        messageId,
        senderDeviceId: deviceId,
      }).catch((error) => {
        console.error('Message push failed.', error instanceof Error ? error.message : 'unknown');
      });

      const ownEnv = validatedEnvelopes.find((e) => e.recipientDeviceId === deviceId);
      return {
        duplicate: false,
        message: {
          ...inserted,
          envelope: ownEnv
            ? {
                sender_device_id: deviceId,
                ciphertext_type: ownEnv.ciphertextType,
                ciphertext: ownEnv.ciphertext,
              }
            : null,
        },
      };
    }

    case 'chat-edit': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const messageId = requireUuid(body.messageId, 'Message ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: existing, error: lookupError } = await admin
        .from('private_chat_messages')
        .select('id,sender_device_id,protocol_version,deleted_at')
        .eq('vault_id', vaultId)
        .eq('id', messageId)
        .maybeSingle();
      if (lookupError) throwDatabaseError(lookupError, 'Message lookup failed.');
      if (!existing || existing.deleted_at) {
        throw new RequestError('Message is unavailable to edit.', 404);
      }
      if (existing.sender_device_id !== deviceId) {
        throw new RequestError('Only the sender device can edit this message.', 403);
      }
      if (!Array.isArray(body.envelopes) || body.envelopes.length === 0 || body.envelopes.length > 5) {
        throw new RequestError('Encrypted update envelopes are required.', 400);
      }

      const { data: activeDevices } = await admin
        .from('private_vault_devices')
        .select('device_id')
        .eq('vault_id', vaultId)
        .not('authorized_at', 'is', null)
        .is('revoked_at', null);
      const activeIds = new Set((activeDevices ?? []).map((d) => d.device_id));

      const validatedEnvelopes: Array<{
        recipientDeviceId: string;
        ciphertextType: number;
        ciphertext: string;
      }> = [];
      for (const item of body.envelopes) {
        const rec = requireRecord(item, 'Signal envelope');
        const recipientDeviceId = requireUuid(rec.recipientDeviceId, 'Recipient device ID');
        if (!activeIds.has(recipientDeviceId)) {
          throw new RequestError('Message update targets an unauthorized device.', 403);
        }
        const ciphertextType = Number(rec.ciphertextType);
        if (ciphertextType !== 2 && ciphertextType !== 3 && ciphertextType !== 10) {
          throw new RequestError('Signal envelope ciphertext type is invalid.', 400);
        }
        const ciphertext = requireBase64Ciphertext(rec.ciphertext, 'Encrypted Signal payload', 131072);
        validatedEnvelopes.push({ recipientDeviceId, ciphertextType, ciphertext });
      }

      const nowIso = new Date().toISOString();
      const { error: envUpsertError } = await admin.from('private_chat_envelopes').upsert(
        validatedEnvelopes.map((env) => ({
          message_id: messageId,
          vault_id: vaultId,
          recipient_device_id: env.recipientDeviceId,
          sender_device_id: deviceId,
          ciphertext_type: env.ciphertextType,
          ciphertext: env.ciphertext,
          created_at: nowIso,
        })),
      );
      if (envUpsertError) throwDatabaseError(envUpsertError, 'Message edit envelopes could not be saved.');

      const { data: updated, error: updateError } = await admin
        .from('private_chat_messages')
        .update({
          protocol_version: 2,
          ciphertext: 'SIGNAL_V2_ENVELOPE',
          edited_at: nowIso,
          updated_at: nowIso,
        })
        .eq('vault_id', vaultId)
        .eq('id', messageId)
        .select('id,seq,sender_device_id,sender_role,client_created_at,ciphertext,protocol_version,message_kind,pinned_at,edited_at,delivered_to,read_by,deleted_at,created_at,updated_at')
        .single();
      if (updateError) throwDatabaseError(updateError, 'Message edit could not be persisted.');
      return { edited: true, message: updated };
    }

    case 'chat-pin': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const messageId = requireUuid(body.messageId, 'Message ID');
      const pinned = Boolean(body.pinned);
      await authorizeDevice(admin, user, vaultId, deviceId);

      const nowIso = new Date().toISOString();
      const { data: updated, error } = await admin
        .from('private_chat_messages')
        .update({
          pinned_at: pinned ? nowIso : null,
          updated_at: nowIso,
        })
        .eq('vault_id', vaultId)
        .eq('id', messageId)
        .is('deleted_at', null)
        .select('id,pinned_at,updated_at')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Pin state could not be updated.');
      return { pinned: Boolean(updated?.pinned_at), pinnedAt: updated?.pinned_at ?? null };
    }

    case 'attachment-upload': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const attachmentId = requireUuid(body.attachmentId, 'Attachment ID');
      const ciphertextBase64 = requireBase64Ciphertext(body.ciphertextBase64, 'Encrypted attachment', 7000000);
      const ciphertextSha256 = requireString(body.ciphertextSha256, 'Attachment checksum', 64).toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(ciphertextSha256)) {
        throw new RequestError('Attachment checksum is invalid.', 400);
      }

      await authorizeDevice(admin, user, vaultId, deviceId);
      const bytes = decodeBase64(ciphertextBase64);
      if (bytes.length === 0 || bytes.length > 5242880) {
        throw new RequestError('Encrypted attachment exceeds 5 MB limit.', 413);
      }

      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const actualHex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
      if (actualHex !== ciphertextSha256) {
        throw new RequestError('Attachment integrity checksum mismatch.', 400);
      }

      const storagePath = `${vaultId}/${attachmentId}.enc`;
      const { error: uploadError } = await admin.storage
        .from('private-chat-media')
        .upload(storagePath, bytes, {
          contentType: 'application/octet-stream',
          upsert: true,
        });
      if (uploadError) {
        console.error('Encrypted attachment storage upload failed:', uploadError.message);
        throw new RequestError('Encrypted attachment could not be uploaded.', 500);
      }

      const { error: metaError } = await admin.from('private_chat_attachments').upsert({
        id: attachmentId,
        vault_id: vaultId,
        uploader_device_id: deviceId,
        storage_path: storagePath,
        ciphertext_sha256: ciphertextSha256,
        size_bytes: bytes.length,
      });
      if (metaError) throwDatabaseError(metaError, 'Attachment metadata could not be saved.');

      return { uploaded: true, attachmentId, sizeBytes: bytes.length };
    }

    case 'attachment-chunk-upload': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const attachmentId = requireUuid(body.attachmentId, 'Attachment ID');
      const chunkIndex = Number(body.chunkIndex);
      const chunkCount = Number(body.chunkCount);
      const chunkPlainBytes = Number(body.chunkPlainBytes);
      if (
        !Number.isSafeInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= 4096 ||
        !Number.isSafeInteger(chunkCount) || chunkCount < 1 || chunkCount > 4096 ||
        chunkIndex >= chunkCount ||
        !Number.isSafeInteger(chunkPlainBytes) || chunkPlainBytes < 1024 || chunkPlainBytes > 8 * 1024 * 1024
      ) {
        throw new RequestError('Attachment chunk layout is invalid.', 400);
      }
      const ciphertextBase64 = requireBase64Ciphertext(body.ciphertextBase64, 'Encrypted attachment chunk', 12000000);
      const chunkSha256 = requireString(body.chunkSha256, 'Chunk checksum', 64).toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(chunkSha256)) {
        throw new RequestError('Chunk checksum is invalid.', 400);
      }

      await authorizeDevice(admin, user, vaultId, deviceId);
      const bytes = decodeBase64(ciphertextBase64);
      const maxChunkCipher = chunkPlainBytes + 1024;
      if (bytes.length === 0 || bytes.length > maxChunkCipher) {
        throw new RequestError('Encrypted attachment chunk size is invalid.', 413);
      }
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const actualHex = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
      if (actualHex !== chunkSha256) {
        throw new RequestError('Attachment chunk integrity checksum mismatch.', 400);
      }

      const chunkName = String(chunkIndex).padStart(6, '0');
      const { error: uploadError } = await admin.storage
        .from('private-chat-media')
        .upload(`${vaultId}/${attachmentId}/chunk-${chunkName}.enc`, bytes, {
          contentType: 'application/octet-stream',
          upsert: true,
        });
      if (uploadError) {
        console.error('Encrypted attachment chunk upload failed:', uploadError.message);
        throw new RequestError('Encrypted attachment chunk could not be uploaded.', 500);
      }
      return { uploaded: true, chunkIndex };
    }

    case 'attachment-manifest-upload': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const attachmentId = requireUuid(body.attachmentId, 'Attachment ID');
      const chunkCount = Number(body.chunkCount);
      const chunkPlainBytes = Number(body.chunkPlainBytes);
      const sizeBytes = Number(body.sizeBytes);
      if (
        !Number.isSafeInteger(chunkCount) || chunkCount < 1 || chunkCount > 4096 ||
        !Number.isSafeInteger(chunkPlainBytes) || chunkPlainBytes < 1024 || chunkPlainBytes > 8 * 1024 * 1024 ||
        !Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > 5 * 1024 * 1024 * 1024
      ) {
        throw new RequestError('Attachment manifest is invalid.', 400);
      }
      const ciphertextSha256 = requireString(body.ciphertextSha256, 'Attachment checksum', 64).toLowerCase();
      const plaintextSha256 = requireString(body.plaintextSha256, 'Attachment plaintext checksum', 64).toLowerCase();
      if (!/^[a-f0-9]{64}$/.test(ciphertextSha256) || !/^[a-f0-9]{64}$/.test(plaintextSha256)) {
        throw new RequestError('Attachment checksum is invalid.', 400);
      }

      await authorizeDevice(admin, user, vaultId, deviceId);
      const { error: metaError } = await admin.from('private_chat_attachments').upsert({
        id: attachmentId,
        vault_id: vaultId,
        uploader_device_id: deviceId,
        storage_path: `${vaultId}/${attachmentId}/`,
        ciphertext_sha256: ciphertextSha256,
        size_bytes: sizeBytes,
        chunked: true,
        chunk_count: chunkCount,
        chunk_plain_bytes: chunkPlainBytes,
      });
      if (metaError) throwDatabaseError(metaError, 'Attachment metadata could not be saved.');
      void plaintextSha256;
      return { uploaded: true, attachmentId, chunked: true, chunkCount };
    }

    case 'attachment-chunk-download': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const attachmentId = requireUuid(body.attachmentId, 'Attachment ID');
      const chunkIndex = Number(body.chunkIndex);
      if (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= 4096) {
        throw new RequestError('Attachment chunk index is invalid.', 400);
      }
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: meta, error: metaError } = await admin
        .from('private_chat_attachments')
        .select('chunked,chunk_count')
        .eq('vault_id', vaultId)
        .eq('id', attachmentId)
        .maybeSingle();
      if (metaError) throwDatabaseError(metaError, 'Attachment metadata lookup failed.');
      if (!meta || meta.chunked !== true) throw new RequestError('Encrypted attachment not found.', 404);
      if (chunkIndex >= Number(meta.chunk_count)) {
        throw new RequestError('Attachment chunk index is out of range.', 400);
      }

      const chunkName = String(chunkIndex).padStart(6, '0');
      const { data: blob, error: downloadError } = await admin.storage
        .from('private-chat-media')
        .download(`${vaultId}/${attachmentId}/chunk-${chunkName}.enc`);
      if (downloadError || !blob) {
        throw new RequestError('Encrypted attachment chunk could not be downloaded.', 500);
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      const step = 0x8000;
      for (let i = 0; i < bytes.length; i += step) {
        binary += String.fromCharCode(...bytes.subarray(i, i + step));
      }
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
      const chunkSha256 = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
      return { ciphertextBase64: btoa(binary), chunkSha256, sizeBytes: bytes.length };
    }

    case 'attachment-download': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const attachmentId = requireUuid(body.attachmentId, 'Attachment ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: meta, error: metaError } = await admin
        .from('private_chat_attachments')
        .select('storage_path,ciphertext_sha256,size_bytes,chunked,chunk_count,chunk_plain_bytes')
        .eq('vault_id', vaultId)
        .eq('id', attachmentId)
        .maybeSingle();
      if (metaError) throwDatabaseError(metaError, 'Attachment metadata lookup failed.');
      if (!meta) throw new RequestError('Encrypted attachment not found.', 404);

      if (meta.chunked === true) {
        return {
          chunked: true,
          chunkCount: Number(meta.chunk_count),
          chunkPlainBytes: Number(meta.chunk_plain_bytes),
          ciphertextSha256: meta.ciphertext_sha256,
          sizeBytes: meta.size_bytes,
        };
      }

      const { data: blob, error: downloadError } = await admin.storage
        .from('private-chat-media')
        .download(meta.storage_path);
      if (downloadError || !blob) {
        throw new RequestError('Encrypted attachment could not be downloaded.', 500);
      }
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return {
        ciphertextBase64: btoa(binary),
        ciphertextSha256: meta.ciphertext_sha256,
        sizeBytes: meta.size_bytes,
      };
    }

    case 'chat-ack': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const deliveredIds = requireUuidArray(body.deliveredIds, 'Delivered message IDs', 100);
      const readIds = requireUuidArray(body.readIds, 'Read message IDs', 100);

      await authorizeDevice(admin, user, vaultId, deviceId);
      if (deliveredIds.length === 0 && readIds.length === 0) {
        return { updated: 0 };
      }
      const { data: updatedCount, error } = await admin.rpc('private_vault_ack_chat_messages', {
        p_vault_id: vaultId,
        p_device_id: deviceId,
        p_delivered_ids: deliveredIds,
        p_read_ids: readIds,
      });
      throwDatabaseError(error, 'Message receipts could not be updated.');
      return { updated: Number(updatedCount ?? 0) };
    }

    case 'chat-delete': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const messageId = requireUuid(body.messageId, 'Message ID');

      await authorizeDevice(admin, user, vaultId, deviceId);
      const { data: existing, error: lookupError } = await admin
        .from('private_chat_messages')
        .select('id,sender_device_id')
        .eq('vault_id', vaultId)
        .eq('id', messageId)
        .maybeSingle();

      if (lookupError) throwDatabaseError(lookupError, 'Message lookup failed.');
      if (!existing) return { deleted: true };
      if (existing.sender_device_id !== deviceId) {
        throw new RequestError('Only the sender device can unsend this message.', 403);
      }

      const nowIso = new Date().toISOString();
      const { data: updated, error: updateError } = await admin
        .from('private_chat_messages')
        .update({
          deleted_at: nowIso,
          updated_at: nowIso,
        })
        .eq('vault_id', vaultId)
        .eq('id', messageId)
        .select('id,seq,sender_device_id,sender_role,client_created_at,ciphertext,protocol_version,message_kind,pinned_at,edited_at,delivered_to,read_by,deleted_at,created_at,updated_at')
        .single();
      if (updateError) throwDatabaseError(updateError, 'Message could not be removed.');
      return { deleted: true, message: updated };
    }

    case 'progress-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data, error } = await admin
        .from('private_reading_progress')
        .select('category,item_id,opened_at')
        .eq('vault_id', vaultId)
        .limit(3200);
      if (error) throwDatabaseError(error, 'Reading progress could not be loaded.');
      const letterIds: number[] = [];
      const shayariIds: number[] = [];
      for (const row of data ?? []) {
        if (row.category === 'letter') letterIds.push(Number(row.item_id));
        else if (row.category === 'shayari') shayariIds.push(Number(row.item_id));
      }
      return {
        letterIds,
        shayariIds,
        counts: {
          letter: Math.min(1550, letterIds.length),
          shayari: Math.min(1550, shayariIds.length),
        },
      };
    }

    case 'progress-mark': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const category = body.category === 'shayari' ? 'shayari' : 'letter';
      await authorizeDevice(admin, user, vaultId, deviceId);

      if (!Array.isArray(body.itemIds) || body.itemIds.length > 200) {
        throw new RequestError('Reading progress item list is invalid.', 400);
      }
      const uniqueIds = Array.from(
        new Set(
          body.itemIds
            .map((v) => Number(v))
            .filter((n) => Number.isSafeInteger(n) && n >= 1 && n <= 1550),
        ),
      );
      if (uniqueIds.length > 0) {
        const nowIso = new Date().toISOString();
        const { error: upsertErr } = await admin.from('private_reading_progress').upsert(
          uniqueIds.map((itemId) => ({
            vault_id: vaultId,
            category,
            item_id: itemId,
            first_opened_by_device_id: deviceId,
            opened_at: nowIso,
          })),
          { onConflict: 'vault_id,category,item_id', ignoreDuplicates: true },
        );
        if (upsertErr) throwDatabaseError(upsertErr, 'Reading progress could not be saved.');
      }

      const { data: allRows, error: fetchErr } = await admin
        .from('private_reading_progress')
        .select('item_id')
        .eq('vault_id', vaultId)
        .eq('category', category)
        .limit(1600);
      if (fetchErr) throwDatabaseError(fetchErr, 'Reading progress verification failed.');
      const syncedIds = (allRows ?? []).map((r) => Number(r.item_id));
      return {
        category,
        itemIds: syncedIds,
        count: Math.min(1550, syncedIds.length),
      };
    }

    case 'reading-receipt-record': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      const rawItems = Array.isArray(body.receipts) ? body.receipts : [];
      if (rawItems.length === 0 || rawItems.length > 200) {
        throw new RequestError('Reading receipt payload must contain 1 to 200 entries.', 400);
      }

      const nowIso = new Date().toISOString();
      const normalized = new Map<string, {
        contentType: 'letter' | 'shayari';
        contentItemId: number;
        firstOpenedAt: string;
        lastOpenedAt: string;
        readAt: string | null;
      }>();

      for (const item of rawItems) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const contentType = rec.contentType === 'shayari' ? 'shayari' : rec.contentType === 'letter' ? 'letter' : null;
        const contentItemId = Number(rec.contentItemId);
        if (!contentType || !Number.isSafeInteger(contentItemId) || contentItemId < 1 || contentItemId > 1550) {
          continue;
        }
        const firstOpenedAt = typeof rec.firstOpenedAt === 'string' && !Number.isNaN(Date.parse(rec.firstOpenedAt))
          ? new Date(Date.parse(rec.firstOpenedAt)).toISOString()
          : nowIso;
        const lastOpenedAt = typeof rec.lastOpenedAt === 'string' && !Number.isNaN(Date.parse(rec.lastOpenedAt))
          ? new Date(Date.parse(rec.lastOpenedAt)).toISOString()
          : firstOpenedAt;
        const readAt = typeof rec.readAt === 'string' && !Number.isNaN(Date.parse(rec.readAt))
          ? new Date(Date.parse(rec.readAt)).toISOString()
          : null;
        const key = `${contentType}:${contentItemId}`;
        const prev = normalized.get(key);
        if (!prev) {
          normalized.set(key, { contentType, contentItemId, firstOpenedAt, lastOpenedAt, readAt });
        } else {
          normalized.set(key, {
            contentType,
            contentItemId,
            firstOpenedAt: Date.parse(prev.firstOpenedAt) <= Date.parse(firstOpenedAt) ? prev.firstOpenedAt : firstOpenedAt,
            lastOpenedAt: Date.parse(prev.lastOpenedAt) >= Date.parse(lastOpenedAt) ? prev.lastOpenedAt : lastOpenedAt,
            readAt: prev.readAt && readAt
              ? (Date.parse(prev.readAt) <= Date.parse(readAt) ? prev.readAt : readAt)
              : (prev.readAt ?? readAt),
          });
        }
      }

      if (normalized.size === 0) {
        throw new RequestError('No valid reading receipts were supplied.', 400);
      }

      const viewerRole = device.role === 'paired' ? 'paired' : 'primary';
      const itemIdsList = Array.from(normalized.values()).map((r) => r.contentItemId);
      const { data: existingRows, error: exErr } = await admin
        .from('content_read_receipts')
        .select('content_type,content_item_id,first_opened_at,last_opened_at,read_at')
        .eq('viewer_user_id', user.id)
        .in('content_item_id', itemIdsList)
        .limit(400);
      if (exErr) throwDatabaseError(exErr, 'Existing reading receipts could not be queried.');

      const existingMap = new Map<string, { first_opened_at: string; last_opened_at: string; read_at: string | null }>();
      for (const row of existingRows ?? []) {
        existingMap.set(`${row.content_type}:${row.content_item_id}`, {
          first_opened_at: String(row.first_opened_at),
          last_opened_at: String(row.last_opened_at),
          read_at: row.read_at ? String(row.read_at) : null,
        });
      }

      const upsertRows = Array.from(normalized.values()).map((entry) => {
        const cur = existingMap.get(`${entry.contentType}:${entry.contentItemId}`);
        const mergedFirst = cur && Date.parse(cur.first_opened_at) <= Date.parse(entry.firstOpenedAt)
          ? cur.first_opened_at
          : entry.firstOpenedAt;
        const mergedLast = cur && Date.parse(cur.last_opened_at) >= Date.parse(entry.lastOpenedAt)
          ? cur.last_opened_at
          : entry.lastOpenedAt;
        const mergedRead = cur?.read_at
          ? (entry.readAt && Date.parse(entry.readAt) < Date.parse(cur.read_at) ? entry.readAt : cur.read_at)
          : entry.readAt;
        return {
          vault_id: vaultId,
          viewer_user_id: user.id,
          viewer_device_id: deviceId,
          viewer_role: viewerRole,
          content_type: entry.contentType,
          content_item_id: entry.contentItemId,
          first_opened_at: mergedFirst,
          last_opened_at: mergedLast,
          read_at: mergedRead,
          updated_at: nowIso,
        };
      });

      const { data: savedRows, error: upsertErr } = await admin
        .from('content_read_receipts')
        .upsert(upsertRows, { onConflict: 'viewer_user_id,content_type,content_item_id' })
        .select('content_type,content_item_id,viewer_user_id,viewer_role,first_opened_at,last_opened_at,read_at,updated_at');
      if (upsertErr) throwDatabaseError(upsertErr, 'Reading receipts could not be recorded.');

      // Preserve compatibility with legacy `private_reading_progress` open ledger
      for (const cat of ['letter', 'shayari'] as const) {
        const catIds = Array.from(normalized.values())
          .filter((r) => r.contentType === cat)
          .map((r) => r.contentItemId);
        if (catIds.length > 0) {
          await admin.from('private_reading_progress').upsert(
            catIds.map((itemId) => ({
              vault_id: vaultId,
              category: cat,
              item_id: itemId,
              first_opened_by_device_id: deviceId,
              opened_at: nowIso,
            })),
            { onConflict: 'vault_id,category,item_id', ignoreDuplicates: true },
          );
        }
      }

      return { receipts: savedRows ?? [] };
    }

    case 'reading-receipts-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      // Privacy boundary: primary user (Anup) may view partner & own activity in this vault;
      // paired user (Arya) only queries her own viewer_user_id receipts without interfering UI.
      let q = admin
        .from('content_read_receipts')
        .select('content_type,content_item_id,viewer_user_id,viewer_role,first_opened_at,last_opened_at,read_at,updated_at')
        .eq('vault_id', vaultId)
        .order('content_item_id', { ascending: true })
        .limit(3200);
      if (device.role !== 'primary') {
        q = q.eq('viewer_user_id', user.id);
      }
      const { data, error } = await q;
      if (error) throwDatabaseError(error, 'Reading receipts could not be loaded.');
      return {
        receipts: data ?? [],
        viewerRole: device.role === 'paired' ? 'paired' : 'primary',
      };
    }

    case 'call-ice-config': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);
      await enforceRateLimit(
        admin,
        `turn_cfg:dev:${deviceId}`,
        300,
        24,
        'Too many TURN configuration requests from this device.',
      );
      await enforceRateLimit(
        admin,
        `turn_cfg:vault:${vaultId}`,
        300,
        48,
        'Too many TURN configuration requests in this private space.',
      );

      const stunUrls = validateStunUrls();
      const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = stunUrls.map(
        (url) => ({ urls: url }),
      );
      const turnUrls = validateTurnUrls();
      const turnSecret = Deno.env.get('TURN_SHARED_SECRET')?.trim() ?? '';
      const staticTurnUser = Deno.env.get('TURN_STATIC_USERNAME')?.trim() ?? '';
      const staticTurnPass = Deno.env.get('TURN_STATIC_CREDENTIAL')?.trim() ?? '';
      const ttlRaw = Number(Deno.env.get('TURN_USERNAME_TTL_SEC') ?? '1800');
      const ttl = Number.isFinite(ttlRaw) && ttlRaw >= 120 ? Math.min(7200, Math.floor(ttlRaw)) : 1800;
      let turnConfigured = false;
      let expiresAtIso: string | null = null;
      const hasTlsOrPort443Fallback = turnUrls.some(
        (u) => /^turns:/i.test(u) || /:443(\?|$)/i.test(u),
      );
      if (turnUrls.length > 0 && staticTurnUser.length > 0 && staticTurnPass.length > 0) {
        // Static-credential TURN (e.g. free relay services or simple coturn
        // setups without the REST-secret module).
        iceServers.push({ urls: turnUrls, username: staticTurnUser, credential: staticTurnPass });
        turnConfigured = true;
        expiresAtIso = null;
      } else if (turnUrls.length > 0 && turnSecret.length >= 16) {
        const expiryEpoch = Math.floor(Date.now() / 1000) + ttl;
        const username = `${expiryEpoch}:${deviceId}`;
        const credential = await hmacSha1Base64(turnSecret, username);
        iceServers.push({ urls: turnUrls, username, credential });
        turnConfigured = true;
        expiresAtIso = new Date(expiryEpoch * 1000).toISOString();
      }
      return {
        iceServers,
        iceTransportPolicy: 'all',
        turnConfigured,
        ttlSeconds: turnConfigured ? ttl : 0,
        expiresAtIso,
        stunCount: stunUrls.length,
        turnCount: turnConfigured ? turnUrls.length : 0,
        hasTlsOrPort443Fallback,
        note: turnConfigured
          ? `${staticTurnUser ? 'TURN relay' : `Short-lived HMAC TURN relay (${Math.round(ttl / 60)}m TTL)`} active alongside Google STUN (direct P2P preferred, automatic TURN fallback).`
          : 'STUN-only mode active (TURN_URLS and TURN credentials are not configured in Supabase secrets; restrictive NAT/carrier networks require TURN).',
      };
    }

    case 'call-initiate': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const callId = requireUuid(body.callId, 'Call ID');
      const callType = body.callType === 'video' ? 'video' : 'voice';
      const callerName = sanitizeCallerName(body.callerName);
      const device = await authorizeDevice(admin, user, vaultId, deviceId);
      await enforceRateLimit(
        admin,
        `call_init:dev:${deviceId}`,
        300,
        15,
        'Too many call initiation attempts.',
      );

      const { data: existingCall } = await admin
        .from('private_call_sessions')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', callId)
        .maybeSingle();
      if (existingCall) {
        return { duplicate: true, call: existingCall };
      }

      // Expire any stale unanswered ringing sessions older than 75s before conflict check
      const staleRingIso = new Date(Date.now() - 75 * 1000).toISOString();
      await admin
        .from('private_call_sessions')
        .update({
          status: 'missed',
          end_reason: 'timeout',
          ended_at: new Date().toISOString(),
          duration_seconds: 0,
          updated_at: new Date().toISOString(),
        })
        .eq('vault_id', vaultId)
        .eq('status', 'ringing')
        .lt('started_at', staleRingIso);

      const { data: concurrent } = await admin
        .from('private_call_sessions')
        .select('id,status,caller_device_id')
        .eq('vault_id', vaultId)
        .in('status', ['ringing', 'connecting', 'connected'])
        .limit(1);
      if (concurrent && concurrent.length > 0) {
        throw new RequestError('Another call is already active or ringing in this private space.', 409);
      }

      const { data: peers, error: peersErr } = await admin
        .from('private_vault_devices')
        .select('device_id')
        .eq('vault_id', vaultId)
        .neq('device_id', deviceId)
        .not('authorized_at', 'is', null)
        .is('revoked_at', null);
      if (peersErr) throwDatabaseError(peersErr, 'Authorized call recipient lookup failed.');
      if (!peers || peers.length === 0) {
        throw new RequestError('No paired authorized device is available to receive this call.', 409);
      }

      const nowIso = new Date().toISOString();
      const { data: insertedCall, error: callErr } = await admin
        .from('private_call_sessions')
        .insert({
          id: callId,
          vault_id: vaultId,
          caller_device_id: deviceId,
          caller_role: device.role,
          call_type: callType,
          status: 'ringing',
          started_at: nowIso,
          duration_seconds: 0,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (callErr) throwDatabaseError(callErr, 'Call session could not be started.');

      if (typeof body.offerCiphertext === 'string') {
        const offerCipher = requireEncryptedEnvelopePayload(body.offerCiphertext, 'Call offer payload', 65536);
        const { error: sigErr } = await admin.from('private_call_signals').insert({
          call_id: callId,
          vault_id: vaultId,
          sender_device_id: deviceId,
          signal_kind: 'offer',
          payload_ciphertext: offerCipher,
          created_at: nowIso,
        });
        if (sigErr) throwDatabaseError(sigErr, 'Call offer signal could not be saved.');
      }

      await sendIncomingCallPush(admin, {
        vaultId,
        callId,
        callType,
        callerDeviceId: deviceId,
        callerRole: device.role,
        callerName,
      }).catch((error) => {
        console.error('Incoming call push failed.', error instanceof Error ? error.message : 'unknown');
      });

      return { duplicate: false, call: insertedCall };
    }

    case 'call-answer': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const callId = requireUuid(body.callId, 'Call ID');
      const decision =
        body.decision === 'accept'
          ? 'accept'
          : body.decision === 'cancel'
            ? 'cancel'
            : body.decision === 'missed'
              ? 'missed'
              : 'reject';
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: existingCall, error: fetchErr } = await admin
        .from('private_call_sessions')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', callId)
        .maybeSingle();
      if (fetchErr) throwDatabaseError(fetchErr, 'Call lookup failed.');
      if (!existingCall) throw new RequestError('Call session was not found.', 404);
      if (
        existingCall.caller_device_id !== deviceId &&
        existingCall.callee_device_id &&
        existingCall.callee_device_id !== deviceId
      ) {
        throw new RequestError('Only call participants can update this call.', 403);
      }

      if (decision === 'accept' && existingCall.caller_device_id === deviceId) {
        throw new RequestError('Caller device cannot accept its own outgoing call.', 403);
      }
      if (decision === 'cancel' && existingCall.caller_device_id !== deviceId) {
        throw new RequestError('Only the caller can cancel an unanswered call.', 403);
      }

      const terminalSet = new Set(['ended', 'missed', 'rejected', 'failed', 'cancelled']);
      if (terminalSet.has(existingCall.status)) {
        return { call: existingCall };
      }

      const nowIso = new Date().toISOString();
      const nextStatus =
        decision === 'accept'
          ? 'connecting'
          : decision === 'cancel'
            ? 'cancelled'
            : decision === 'missed'
              ? 'missed'
              : 'rejected';
      const patch: Record<string, unknown> = {
        status: nextStatus,
        updated_at: nowIso,
      };
      if (decision === 'accept') {
        patch.callee_device_id = deviceId;
        patch.callee_role = device.role;
      } else {
        patch.ended_at = existingCall.ended_at ?? nowIso;
        patch.duration_seconds = 0;
        patch.end_reason = nextStatus;
        if (!existingCall.callee_device_id && existingCall.caller_device_id !== deviceId) {
          patch.callee_device_id = deviceId;
          patch.callee_role = device.role;
        }
      }

      const { data: updated, error: updErr } = await admin
        .from('private_call_sessions')
        .update(patch)
        .eq('vault_id', vaultId)
        .eq('id', callId)
        .select('*')
        .single();
      if (updErr) throwDatabaseError(updErr, 'Call answer state could not be saved.');

      if (decision === 'accept' && typeof body.answerCiphertext === 'string') {
        const ansCipher = requireEncryptedEnvelopePayload(body.answerCiphertext, 'Call answer payload', 65536);
        await admin.from('private_call_signals').insert({
          call_id: callId,
          vault_id: vaultId,
          sender_device_id: deviceId,
          target_device_id: existingCall.caller_device_id,
          signal_kind: 'answer',
          payload_ciphertext: ansCipher,
          created_at: nowIso,
        });
      }

      await sendCallDismissPush(admin, {
        vaultId,
        callId,
        excludeDeviceId: deviceId,
      }).catch((error) => {
        console.error('Call dismiss push failed.', error instanceof Error ? error.message : 'unknown');
      });

      return { call: updated };
    }

    case 'call-signal': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const callId = requireUuid(body.callId, 'Call ID');
      const allowedSignals = new Set(['offer', 'answer', 'ice', 'renegotiate', 'hangup', 'busy', 'connected_ack']);
      const signalKind = typeof body.signalKind === 'string' && allowedSignals.has(body.signalKind)
        ? body.signalKind
        : '';
      if (!signalKind) throw new RequestError('Call signal type is invalid.', 400);
      const payloadCiphertext = requireEncryptedEnvelopePayload(body.payloadCiphertext, 'Encrypted call signal', 65536);
      const targetDeviceId = body.targetDeviceId ? requireUuid(body.targetDeviceId, 'Target device ID') : null;

      await authorizeDevice(admin, user, vaultId, deviceId);
      await enforceRateLimit(
        admin,
        `call_sig:dev:${deviceId}`,
        60,
        180,
        'Call signaling rate limit exceeded.',
      );
      const { data: callRow, error: callErr } = await admin
        .from('private_call_sessions')
        .select('id,status,caller_device_id,callee_device_id')
        .eq('vault_id', vaultId)
        .eq('id', callId)
        .maybeSingle();
      if (callErr || !callRow) throw new RequestError('Call session was not found.', 404);
      // Only the two call participants may send signals for a call. Once the
      // callee device is known, other linked devices are rejected.
      const isCallParticipant =
        callRow.caller_device_id === deviceId ||
        (callRow.callee_device_id ? callRow.callee_device_id === deviceId : true);
      if (!isCallParticipant) {
        throw new RequestError('Only call participants can send call signals.', 403);
      }
      const terminalSignals = new Set(['ended', 'missed', 'rejected', 'failed', 'cancelled']);
      if (terminalSignals.has(callRow.status) && signalKind !== 'hangup') {
        throw new RequestError('Call session has already ended.', 409);
      }

      const { data: inserted, error: sigErr } = await admin
        .from('private_call_signals')
        .insert({
          call_id: callId,
          vault_id: vaultId,
          sender_device_id: deviceId,
          target_device_id: targetDeviceId,
          signal_kind: signalKind,
          payload_ciphertext: payloadCiphertext,
        })
        .select('*')
        .single();
      if (sigErr) throwDatabaseError(sigErr, 'Call signal could not be queued.');
      return { signal: inserted };
    }

    case 'call-signals-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      // Expire stale unaccepted calls older than 75s without adding talk time
      const staleCutoffIso = new Date(Date.now() - 75 * 1000).toISOString();
      await admin
        .from('private_call_sessions')
        .update({
          status: 'missed',
          end_reason: 'timeout',
          ended_at: new Date().toISOString(),
          duration_seconds: 0,
          updated_at: new Date().toISOString(),
        })
        .eq('vault_id', vaultId)
        .eq('status', 'ringing')
        .lt('started_at', staleCutoffIso);

      const callId = body.callId ? requireUuid(body.callId, 'Call ID') : null;
      let signals: Array<Record<string, unknown>> = [];
      if (callId) {
        let sigQ = admin
          .from('private_call_signals')
          .select('*')
          .eq('vault_id', vaultId)
          .eq('call_id', callId)
          .neq('sender_device_id', deviceId)
          .order('created_at', { ascending: true })
          .limit(200);
        if (typeof body.since === 'string' && body.since.trim()) {
          sigQ = sigQ.gte('created_at', requireIsoTimestamp(body.since, 'Signal cursor'));
        }
        const { data: sigData, error: sigErr } = await sigQ;
        if (sigErr) throwDatabaseError(sigErr, 'Call signals could not be loaded.');
        signals = sigData ?? [];
      }

      const { data: activeCalls, error: activeErr } = await admin
        .from('private_call_sessions')
        .select('*')
        .eq('vault_id', vaultId)
        .in('status', ['ringing', 'connecting', 'connected'])
        .order('started_at', { ascending: false })
        .limit(5);
      if (activeErr) throwDatabaseError(activeErr, 'Active calls could not be inspected.');

      let singleCall = null;
      if (callId) {
        const { data: cRow } = await admin
          .from('private_call_sessions')
          .select('*')
          .eq('vault_id', vaultId)
          .eq('id', callId)
          .maybeSingle();
        singleCall = cRow ?? null;
      }

      return {
        call: singleCall,
        signals,
        activeCalls: activeCalls ?? [],
        serverTime: new Date().toISOString(),
      };
    }

    case 'call-update': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const callId = requireUuid(body.callId, 'Call ID');
      const nextStatus =
        body.status === 'connected'
          ? 'connected'
          : body.status === 'failed'
            ? 'failed'
            : body.status === 'ended'
              ? 'ended'
              : '';
      if (!nextStatus) throw new RequestError('Call status transition is invalid.', 400);
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: existingCall, error: fetchErr } = await admin
        .from('private_call_sessions')
        .select('*')
        .eq('vault_id', vaultId)
        .eq('id', callId)
        .maybeSingle();
      if (fetchErr) throwDatabaseError(fetchErr, 'Call lookup failed.');
      if (!existingCall) throw new RequestError('Call session was not found.', 404);
      if (
        existingCall.caller_device_id !== deviceId &&
        existingCall.callee_device_id &&
        existingCall.callee_device_id !== deviceId
      ) {
        throw new RequestError('Only call participants can update this call.', 403);
      }

      const nowIso = new Date().toISOString();
      if (nextStatus === 'connected') {
        if (existingCall.status === 'ended' || existingCall.status === 'failed' || existingCall.status === 'rejected' || existingCall.status === 'cancelled') {
          return { call: existingCall };
        }
        const connectedAt = existingCall.connected_at ?? nowIso;
        const { data: updated, error: updErr } = await admin
          .from('private_call_sessions')
          .update({
            status: 'connected',
            connected_at: connectedAt,
            updated_at: nowIso,
          })
          .eq('vault_id', vaultId)
          .eq('id', callId)
          .select('*')
          .single();
        if (updErr) throwDatabaseError(updErr, 'Call connected state could not be saved.');
        return { call: updated };
      }

      // Ending or failing a call: compute authoritative duration strictly from connected_at..ended_at (never ringing time)
      if (existingCall.ended_at) {
        return { call: existingCall };
      }
      const endedAt = existingCall.ended_at ?? nowIso;
      let durationSec = 0;
      if (existingCall.connected_at) {
        const connectedMs = Date.parse(existingCall.connected_at);
        const endedMs = Date.parse(endedAt);
        if (Number.isFinite(connectedMs) && Number.isFinite(endedMs)) {
          durationSec = Math.max(0, Math.round((endedMs - connectedMs) / 1000));
        }
      }
      const { data: finalized, error: finErr } = await admin
        .from('private_call_sessions')
        .update({
          status: existingCall.connected_at ? 'ended' : nextStatus,
          end_reason: typeof body.endReason === 'string' ? body.endReason.slice(0, 64) : nextStatus,
          ended_at: endedAt,
          duration_seconds: durationSec,
          duration_uncertain: Boolean(body.durationUncertain && existingCall.connected_at),
          updated_at: nowIso,
        })
        .eq('vault_id', vaultId)
        .eq('id', callId)
        .select('*')
        .single();
      if (finErr) throwDatabaseError(finErr, 'Call completion could not be recorded.');
      await sendCallDismissPush(admin, {
        vaultId,
        callId,
        excludeDeviceId: deviceId,
      }).catch((error) => {
        console.error('Call dismiss push failed.', error instanceof Error ? error.message : 'unknown');
      });

      return { call: finalized };
    }

    case 'call-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      await authorizeDevice(admin, user, vaultId, deviceId);

      const { data: calls, error } = await admin
        .from('private_call_sessions')
        .select('*')
        .eq('vault_id', vaultId)
        .order('started_at', { ascending: false })
        .limit(200);
      if (error) throwDatabaseError(error, 'Call history could not be loaded.');

      let voiceTotalSec = 0;
      let voiceCount = 0;
      let videoTotalSec = 0;
      let videoCount = 0;
      for (const row of calls ?? []) {
        const dur = Number(row.duration_seconds ?? 0);
        const completed = Boolean(row.connected_at) && (row.status === 'ended' || row.status === 'connected');
        if (row.call_type === 'video') {
          if (completed) {
            videoCount += 1;
            videoTotalSec += dur;
          }
        } else if (completed) {
          voiceCount += 1;
          voiceTotalSec += dur;
        }
      }

      return {
        calls: calls ?? [],
        stats: {
          voiceTotalSec,
          voiceCount,
          videoTotalSec,
          videoCount,
          combinedTotalSec: voiceTotalSec + videoTotalSec,
          mostRecentCall: (calls ?? [])[0] ?? null,
        },
      };
    }

    case 'shared-list': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      let query = admin
        .from('private_shared_records')
        .select('record_type,id,owner_device_id,owner_role,ciphertext,unlock_at,version,deleted_at,created_at,updated_at')
        .eq('vault_id', vaultId)
        .order('updated_at', { ascending: true })
        .limit(500);

      if (typeof body.recordType === 'string' && body.recordType.trim()) {
        if (!ALLOWED_SHARED_RECORD_TYPES.has(body.recordType)) {
          throw new RequestError('Shared record type is invalid.', 400);
        }
        query = query.eq('record_type', body.recordType);
      }
      if (typeof body.sinceUpdatedAt === 'string' && body.sinceUpdatedAt.trim()) {
        query = query.gte('updated_at', requireIsoTimestamp(body.sinceUpdatedAt, 'Sync cursor'));
      }

      const { data, error } = await query;
      if (error) throwDatabaseError(error, 'Shared pair records could not be loaded.');
      const nowMs = Date.now();
      return {
        records: (data ?? []).map((row) => {
          const lockedForRecipient =
            row.unlock_at !== null &&
            Date.parse(row.unlock_at) > nowMs &&
            row.owner_role !== device.role;
          return {
            ...row,
            timeLocked: lockedForRecipient,
            ciphertext: lockedForRecipient ? null : row.ciphertext,
          };
        }),
        serverTime: new Date().toISOString(),
      };
    }

    case 'shared-upsert': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const recordType = typeof body.recordType === 'string' && ALLOWED_SHARED_RECORD_TYPES.has(body.recordType)
        ? body.recordType
        : '';
      if (!recordType) throw new RequestError('Shared record type is invalid.', 400);
      const id = requireString(body.id, 'Shared record ID', 128);
      const ciphertext = requireEncryptedEnvelopePayload(body.ciphertext, 'Encrypted shared record', 131072);
      const unlockAt = body.unlockAt ? requireIsoTimestamp(body.unlockAt, 'Unlock timestamp') : null;
      const device = await authorizeDevice(admin, user, vaultId, deviceId);

      const nowIso = new Date().toISOString();
      const [{ data: upserted, error }] = await Promise.all([
        admin
          .from('private_shared_records')
          .upsert({
            vault_id: vaultId,
            record_type: recordType,
            id,
            owner_device_id: deviceId,
            owner_role: device.role,
            ciphertext,
            unlock_at: unlockAt,
            deleted_at: null,
            updated_at: nowIso,
          })
          .select('record_type,id,owner_device_id,owner_role,ciphertext,unlock_at,version,deleted_at,created_at,updated_at')
          .single(),
        touchDeviceLastSeen(admin, vaultId, deviceId, nowIso),
      ]);
      if (error) throwDatabaseError(error, 'Shared record could not be saved.');
      return { record: upserted };
    }

    case 'notify-partner-event': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const eventId = requireString(body.eventId, 'Event ID', 128);
      const eventKind =
        body.eventKind === 'surprise_unlocked' ||
        body.eventKind === 'heartbeat_hug' ||
        body.eventKind === 'date_night'
          ? body.eventKind
          : null;
      if (!eventKind) throw new RequestError('Notification event kind is invalid.', 400);
      const rawRoute = typeof body.route === 'string' ? body.route.trim() : '/(tabs)';
      const safeRoute = /^\/[a-z0-9/_()-]{0,96}$/i.test(rawRoute) ? rawRoute : '/(tabs)';
      await authorizeDevice(admin, user, vaultId, deviceId);
      const sent = await sendPartnerActivityPush(admin, {
        vaultId,
        senderDeviceId: deviceId,
        eventId: `${eventKind}:${eventId}`,
        eventKind,
        route: safeRoute,
      });
      return { notified: sent };
    }

    case 'shared-delete': {
      const vaultId = requireUuid(body.vaultId, 'Vault ID');
      const deviceId = requireUuid(body.deviceId, 'Device ID');
      const recordType = typeof body.recordType === 'string' && ALLOWED_SHARED_RECORD_TYPES.has(body.recordType)
        ? body.recordType
        : '';
      if (!recordType) throw new RequestError('Shared record type is invalid.', 400);
      const id = requireString(body.id, 'Shared record ID', 128);
      await authorizeDevice(admin, user, vaultId, deviceId);

      const nowIso = new Date().toISOString();
      const { data, error } = await admin
        .from('private_shared_records')
        .update({
          deleted_at: nowIso,
          updated_at: nowIso,
        })
        .eq('vault_id', vaultId)
        .eq('record_type', recordType)
        .eq('id', id)
        .select('record_type,id,deleted_at,updated_at')
        .maybeSingle();
      if (error) throwDatabaseError(error, 'Shared record could not be deleted.');
      return { deleted: true, record: data ?? null };
    }

    default:
      throw new RequestError('Unknown private-vault action.', 400);
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405);

  try {
    const bodyText = await request.text();
    if (new TextEncoder().encode(bodyText).length > 8000000) {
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
    const admin = createClients();
    const user = await authenticatedUser(request, admin);
    const result = await handleAction(admin, user, action, body);
    return response({ result });
  } catch (error) {
    if (error instanceof RequestError) {
      console.warn(`Private-vault ${error.status}:`, error.message);
      return response({ error: error.message }, error.status);
    }
    console.error('Private-vault request failed.', error);
    return response({ error: 'The private-vault request could not be completed.' }, 500);
  }
});
