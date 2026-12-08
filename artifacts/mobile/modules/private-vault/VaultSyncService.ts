import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { DeviceIdentity } from './src';

export type VaultSyncRow = { device_id: string; ciphertext: string };

export type PairingInvitation = {
  version: 1;
  vaultId: string;
  invitationId: string;
  token: string;
  primaryDeviceId: string;
  primarySigningPublicKeyset: string;
  primaryFingerprint: string;
  expiresAt: string;
};

export type PairingRequest = {
  requestId: string;
  deviceId: string;
  hpkePublicKeyset: string;
  signingPublicKeyset: string;
  fingerprint: string;
  createdAt: string;
};

export type VaultDevice = {
  deviceId: string;
  fingerprint: string;
  createdAt: string;
  active: boolean;
};

export type PairingResult =
  | { status: 'pending' | 'rejected' | 'expired' }
  | { status: 'approved'; envelope: string; signature: string };

type FunctionEnvelope<T> = { result?: T; error?: string };

let client: SupabaseClient | null = null;
let sessionReady: Promise<void> | null = null;

export function isVaultSyncConfigured() {
  return Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
}

function getClient() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error('Secure pairing and sync are not configured for this build.');
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        storage: {
          getItem: (key) => SecureStore.getItemAsync(key),
          setItem: (key, value) => SecureStore.setItemAsync(key, value),
          removeItem: (key) => SecureStore.deleteItemAsync(key),
        },
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

async function ensureAnonymousSession(supabase: SupabaseClient) {
  if (!sessionReady) {
    sessionReady = (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw new Error(`Could not restore the device sync session: ${error.message}`);
      if (data.session) return;

      const result = await supabase.auth.signInAnonymously();
      if (result.error) {
        throw new Error(`A private device session could not be created: ${result.error.message}`);
      }
      if (!result.data.session) {
        throw new Error('The sync service did not return a device session.');
      }
    })().catch((error: unknown) => {
      sessionReady = null;
      throw error;
    });
  }
  await sessionReady;
}

async function extractInvokeErrorMessage(error: unknown): Promise<string> {
  const context = (
    error as {
      context?: { clone?: () => { json?: () => Promise<unknown> }; json?: () => Promise<unknown> };
    } | null
  )?.context;
  if (context && typeof context.json === 'function') {
    try {
      const target = typeof context.clone === 'function' ? context.clone() : context;
      if (target && typeof target.json === 'function') {
        const payload = (await target.json()) as { error?: unknown } | null;
        if (payload && typeof payload.error === 'string' && payload.error.trim().length > 0) {
          return payload.error;
        }
      }
    } catch {
      // Ignore non-JSON error responses and fall through to error.message.
    }
  }
  const message = error instanceof Error ? error.message : 'Unknown error';
  return `Private-vault service request failed: ${message}`;
}

async function invokeFunction<T>(action: string, values: Record<string, unknown> = {}): Promise<T> {
  const supabase = getClient();
  await ensureAnonymousSession(supabase);
  const { data, error } = await supabase.functions.invoke<FunctionEnvelope<T>>('private-vault', {
    body: { action, ...values },
  });
  if (error) throw new Error(await extractInvokeErrorMessage(error));
  if (!data) throw new Error('The private-vault service returned an invalid response.');
  if (typeof data.error === 'string') throw new Error(data.error);
  if (data.result === undefined) throw new Error('The private-vault service returned an invalid response.');
  return data.result;
}

function createInvitationToken() {
  return Array.from({ length: 4 }, () => Crypto.randomUUID().replace(/-/g, '')).join('');
}

export async function registerPrimaryDevice(
  identity: DeviceIdentity,
  vaultVerifier?: string | null,
) {
  return invokeFunction<{ registered: true }>('register-primary', {
    identity,
    ...(vaultVerifier ? { vaultVerifier } : {}),
  });
}

export async function createPairingInvitation(identity: DeviceIdentity): Promise<PairingInvitation> {
  if (identity.role !== 'primary') throw new Error('Only the primary device can invite another device.');
  const token = createInvitationToken();
  const result = await invokeFunction<{ invitationId: string; expiresAt: string }>('create-invitation', {
    vaultId: identity.vaultId,
    primaryDeviceId: identity.deviceId,
    token,
  });
  return {
    version: 1,
    vaultId: identity.vaultId,
    invitationId: result.invitationId,
    token,
    primaryDeviceId: identity.deviceId,
    primarySigningPublicKeyset: identity.signingPublicKeyset,
    primaryFingerprint: identity.fingerprint,
    expiresAt: result.expiresAt,
  };
}

export async function requestPairing(invitation: PairingInvitation, identity: DeviceIdentity) {
  if (new Date(invitation.expiresAt).getTime() <= Date.now()) {
    throw new Error('This pairing invitation has expired.');
  }
  return invokeFunction<{ requestId: string }>('request-pairing', {
    invitationId: invitation.invitationId,
    token: invitation.token,
    vaultId: invitation.vaultId,
    identity,
  });
}

export async function listPairingRequests(vaultId: string, primaryDeviceId: string) {
  return invokeFunction<PairingRequest[]>('list-pairing-requests', { vaultId, primaryDeviceId });
}

export async function listVaultDevices(vaultId: string, primaryDeviceId: string) {
  return invokeFunction<VaultDevice[]>('list-devices', { vaultId, primaryDeviceId });
}

export async function approvePairingRequest(
  requestId: string,
  envelope: string,
  signature: string,
) {
  return invokeFunction<{ approved: true }>('approve-pairing', { requestId, envelope, signature });
}

export async function confirmPairing(requestId: string, vaultId: string, deviceId: string, signature: string) {
  return invokeFunction<{ confirmed: true }>('confirm-pairing', {
    requestId,
    vaultId,
    deviceId,
    signature,
  });
}

export async function rejectPairingRequest(requestId: string) {
  return invokeFunction<{ rejected: true }>('reject-pairing', { requestId });
}

export async function getPairingResult(requestId: string) {
  return invokeFunction<PairingResult>('pairing-status', { requestId });
}

export async function checkDeviceAccessStatus(vaultId: string, deviceId: string) {
  return invokeFunction<{ status: 'authorized' | 'revoked' | 'unknown' }>('device-status', {
    vaultId,
    deviceId,
  });
}

export async function revokeVaultDevice(vaultId: string, primaryDeviceId: string, deviceId: string) {
  return invokeFunction<{ revoked: true }>('revoke-device', { vaultId, primaryDeviceId, deviceId });
}

export async function downloadEncryptedVaultStates(vaultId: string, deviceId: string): Promise<VaultSyncRow[]> {
  return invokeFunction<VaultSyncRow[]>('sync-download', { vaultId, deviceId });
}

export async function uploadEncryptedVaultState(
  vaultId: string,
  deviceId: string,
  ciphertext: string,
) {
  return invokeFunction<{ saved: true }>('sync-upload', { vaultId, deviceId, ciphertext });
}

export interface RemotePairDevice {
  device_id: string;
  role: 'primary' | 'paired';
  fingerprint: string;
  created_at: string;
  authorized_at: string | null;
}

export interface RemotePairProfile {
  device_id: string;
  role: 'primary' | 'paired';
  display_name_ciphertext: string;
  updated_at: string;
}

export interface RemoteDiaryEntryRow {
  id: string;
  author_device_id: string;
  author_role: 'primary' | 'paired';
  entry_date: string;
  ciphertext: string;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RemoteChatMessageRow {
  id: string;
  seq: number;
  sender_device_id: string;
  sender_role: 'primary' | 'paired';
  client_created_at: string;
  ciphertext: string;
  delivered_to: Record<string, string>;
  read_by: Record<string, string>;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function fetchPairProfiles(vaultId: string, deviceId: string) {
  return invokeFunction<{ devices: RemotePairDevice[]; profiles: RemotePairProfile[] }>(
    'profile-list',
    { vaultId, deviceId },
  );
}

export async function updatePairProfile(
  vaultId: string,
  deviceId: string,
  displayNameCiphertext: string,
) {
  return invokeFunction<{ saved: true; updatedAt: string }>('profile-update', {
    vaultId,
    deviceId,
    displayNameCiphertext,
  });
}

export async function fetchDiaryEntries(
  vaultId: string,
  deviceId: string,
  sinceUpdatedAt?: string | null,
) {
  return invokeFunction<{ entries: RemoteDiaryEntryRow[]; serverTime: string }>('diary-list', {
    vaultId,
    deviceId,
    ...(sinceUpdatedAt ? { sinceUpdatedAt } : {}),
  });
}

export async function upsertDiaryEntry(
  vaultId: string,
  deviceId: string,
  params: {
    entryId: string;
    entryDate: string;
    ciphertext: string;
    expectedVersion: number;
  },
) {
  return invokeFunction<
    | { conflict: false; entry: RemoteDiaryEntryRow }
    | { conflict: true; serverEntry: RemoteDiaryEntryRow }
  >('diary-upsert', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function deleteDiaryEntry(
  vaultId: string,
  deviceId: string,
  entryId: string,
  expectedVersion?: number,
) {
  return invokeFunction<
    | { deleted: true; entry?: RemoteDiaryEntryRow; missing?: boolean }
    | { deleted: false; conflict: true; serverEntry: RemoteDiaryEntryRow }
  >('diary-delete', {
    vaultId,
    deviceId,
    entryId,
    ...(typeof expectedVersion === 'number' && expectedVersion >= 1
      ? { expectedVersion }
      : {}),
  });
}

export async function fetchChatMessages(
  vaultId: string,
  deviceId: string,
  options: {
    afterSeq?: number;
    beforeSeq?: number;
    updatedSince?: string;
    limit?: number;
  } = {},
) {
  return invokeFunction<{
    messages: RemoteChatMessageRow[];
    hasMoreOlder: boolean;
    serverTime: string;
  }>('chat-list', {
    vaultId,
    deviceId,
    ...options,
  });
}

export async function sendEncryptedChatMessage(
  vaultId: string,
  deviceId: string,
  params: {
    messageId: string;
    clientCreatedAt: string;
    ciphertext: string;
  },
) {
  return invokeFunction<{ duplicate: boolean; message: RemoteChatMessageRow }>('chat-send', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function acknowledgeChatMessages(
  vaultId: string,
  deviceId: string,
  deliveredIds: string[],
  readIds: string[],
) {
  return invokeFunction<{ updated: number }>('chat-ack', {
    vaultId,
    deviceId,
    deliveredIds,
    readIds,
  });
}

export async function deleteEncryptedChatMessage(
  vaultId: string,
  deviceId: string,
  messageId: string,
) {
  return invokeFunction<{ deleted: boolean; message?: RemoteChatMessageRow }>('chat-delete', {
    vaultId,
    deviceId,
    messageId,
  });
}

export async function subscribePrivateSpaceChannel(
  vaultId: string,
  handlers: {
    onSpaceUpdate: (table: string) => void;
    onTyping?: (deviceId: string, typing: boolean) => void;
  },
): Promise<{
  sendTyping: (deviceId: string, typing: boolean) => void;
  unsubscribe: () => void;
} | null> {
  if (!isVaultSyncConfigured()) return null;
  const supabase = getClient();
  await ensureAnonymousSession(supabase);
  const { data } = await supabase.auth.getSession();
  if (data.session?.access_token) {
    await supabase.realtime.setAuth(data.session.access_token);
  }
  const topic = `vault-space:${vaultId.toLowerCase()}`;
  const channel = supabase.channel(topic, {
    config: {
      private: true,
      broadcast: { self: false },
    },
  });

  channel.on('broadcast', { event: 'space-update' }, (msg) => {
    const table = typeof msg?.payload?.table === 'string' ? msg.payload.table : '';
    handlers.onSpaceUpdate(table);
  });

  channel.on('broadcast', { event: 'typing' }, (msg) => {
    const senderDeviceId = typeof msg?.payload?.deviceId === 'string' ? msg.payload.deviceId : '';
    const isTyping = Boolean(msg?.payload?.typing);
    if (senderDeviceId && handlers.onTyping) {
      handlers.onTyping(senderDeviceId, isTyping);
    }
  });

  channel.subscribe();

  return {
    sendTyping: (deviceId: string, typing: boolean) => {
      void channel
        .send({
          type: 'broadcast',
          event: 'typing',
          payload: { deviceId, typing },
        })
        .catch(() => undefined);
    },
    unsubscribe: () => {
      void supabase.removeChannel(channel).catch(() => undefined);
    },
  };
}
