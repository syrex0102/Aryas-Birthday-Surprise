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
] as const;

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

async function verifyPairingCompletion(
  serializedKeyset: string,
  requestId: string,
  vaultId: string,
  deviceId: string,
  encodedSignature: string,
) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encodedSignature)) {
    throw new RequestError('The pairing confirmation signature is invalid.', 400);
  }
  const signature = decodeBase64(encodedSignature);
  if (signature.length !== 64) throw new RequestError('The pairing confirmation signature is invalid.', 400);
  const key = await crypto.subtle.importKey(
    'raw',
    ed25519PublicKeyBytes(serializedKeyset),
    { name: 'Ed25519' },
    false,
    ['verify'],
  );
  const payload = new TextEncoder().encode(
    `arya-vault-pairing-complete-v1:${requestId}:${vaultId}:${deviceId}`,
  );
  const valid = await crypto.subtle.verify('Ed25519', key, signature, payload);
  if (!valid) throw new RequestError('The pairing confirmation could not be verified.', 403);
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

function throwDatabaseError(error: { message: string } | null, message: string): void {
  if (error) {
    console.error(message, error.message);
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
      const { data: existing, error: existingError } = await admin
        .from('private_vault_devices')
        .select('vault_id,device_id,role,auth_user_id,hpke_public_keyset,signing_public_keyset,fingerprint,revoked_at')
        .eq('auth_user_id', user.id)
        .maybeSingle();
      if (existingError) throwDatabaseError(existingError, 'Primary-device registration failed.');
      if (existing) {
        const sameIdentity =
          existing.vault_id === identity.vaultId &&
          existing.device_id === identity.deviceId &&
          existing.role === 'primary' &&
          existing.hpke_public_keyset === identity.hpkePublicKeyset &&
          existing.signing_public_keyset === identity.signingPublicKeyset &&
          existing.fingerprint === identity.fingerprint &&
          existing.revoked_at === null;
        if (!sameIdentity) throw new RequestError('This account is already registered to another device.', 409);
        return { registered: true };
      }

      const { error } = await admin.from('private_vault_devices').insert({
        vault_id: identity.vaultId,
        device_id: identity.deviceId,
        auth_user_id: user.id,
        role: 'primary',
        hpke_public_keyset: identity.hpkePublicKeyset,
        signing_public_keyset: identity.signingPublicKeyset,
        fingerprint: identity.fingerprint,
        authorized_at: new Date().toISOString(),
      });
      throwDatabaseError(error, 'Primary-device registration failed.');
      return { registered: true };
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
      const { data, error } = await admin
        .from('private_vault_devices')
        .select('device_id,fingerprint,created_at,authorized_at')
        .eq('vault_id', vaultId)
        .eq('role', 'paired')
        .is('revoked_at', null)
        .order('created_at', { ascending: true });
      if (error) throwDatabaseError(error, 'Authorized devices could not be loaded.');
      return (data ?? []).map((device) => ({
        deviceId: device.device_id,
        fingerprint: device.fingerprint,
        createdAt: device.created_at,
        active: device.authorized_at !== null,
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

    default:
      throw new RequestError('Unknown private-vault action.', 400);
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed.' }, 405);

  try {
    const bodyText = await request.text();
    if (new TextEncoder().encode(bodyText).length > 1200000) {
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
    if (error instanceof RequestError) return response({ error: error.message }, error.status);
    console.error('Private-vault request failed.', error);
    return response({ error: 'The private-vault request could not be completed.' }, 500);
  }
});
