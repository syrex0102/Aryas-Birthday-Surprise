import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type {
  DeviceIdentity,
  SignalOneTimePreKey,
  SignalRemotePreKeyBundle,
} from './src';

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
  displayName?: string | null;
};

export type PairingResult =
  | { status: 'pending' | 'rejected' | 'expired' }
  | { status: 'approved'; envelope: string; signature: string };

type FunctionEnvelope<T> = { result?: T; error?: string };

let client: SupabaseClient | null = null;
let sessionReady: Promise<void> | null = null;

function resolveSupabaseConfig(): { url: string; anonKey: string } {
  const extra = (Constants?.expoConfig?.extra ?? {}) as Record<string, unknown>;
  const url =
    process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ||
    (typeof extra.supabaseUrl === 'string' ? extra.supabaseUrl.trim() : '');
  const anonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    (typeof extra.supabaseAnonKey === 'string' ? extra.supabaseAnonKey.trim() : '');
  return { url, anonKey };
}

export function isVaultSyncConfigured() {
  const { url, anonKey } = resolveSupabaseConfig();
  return Boolean(url && anonKey);
}

function getClient() {
  const { url, anonKey } = resolveSupabaseConfig();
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
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('Sync request timed out. Check your network connection and retry.'));
    }, 18_000);
  });
  let response: Awaited<ReturnType<typeof supabase.functions.invoke<FunctionEnvelope<T>>>>;
  try {
    response = await Promise.race([
      supabase.functions.invoke<FunctionEnvelope<T>>('private-vault', {
        body: { action, ...values },
      }),
      timeoutPromise,
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
  const { data, error } = response;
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
  permanent_name?: string | null;
  locked_at?: string | null;
  updated_at: string;
}

export interface RemoteSignalDevice {
  device_id: string;
  registration_id: number;
  identity_key: string;
  identity_fingerprint: string;
  device_name_ciphertext: string | null;
  last_seen_at: string;
  updated_at: string;
}

export interface RemoteDiaryEnvelope {
  sender_device_id: string;
  ciphertext_type: number;
  wrapped_key_ciphertext: string;
}

export interface RemoteDiaryEntryRow {
  id: string;
  author_device_id: string;
  author_role: 'primary' | 'paired';
  entry_date: string;
  ciphertext: string;
  key_version?: number;
  visibility?: 'private' | 'shared';
  envelope?: RemoteDiaryEnvelope | null;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RemotePairIdentitySummary {
  primaryPermanentName: string;
  pairedPermanentName: string | null;
  pairedNameLockedAt: string | null;
}

export interface RemoteCallSessionRow {
  id: string;
  vault_id: string;
  caller_device_id: string;
  caller_role: 'primary' | 'paired';
  callee_device_id: string | null;
  callee_role: 'primary' | 'paired' | null;
  call_type: 'voice' | 'video';
  status: 'ringing' | 'connecting' | 'connected' | 'ended' | 'missed' | 'rejected' | 'failed' | 'cancelled';
  end_reason: string | null;
  started_at: string;
  connected_at: string | null;
  ended_at: string | null;
  duration_seconds: number;
  duration_uncertain: boolean;
  updated_at: string;
}

export interface RemoteCallSignalRow {
  id: string;
  call_id: string;
  vault_id: string;
  sender_device_id: string;
  target_device_id: string | null;
  signal_kind: 'offer' | 'answer' | 'ice' | 'renegotiate' | 'hangup' | 'busy' | 'connected_ack';
  payload_ciphertext: string;
  created_at: string;
}

export interface RemoteCallStats {
  voiceTotalSec: number;
  voiceCount: number;
  videoTotalSec: number;
  videoCount: number;
  combinedTotalSec: number;
  mostRecentCall: RemoteCallSessionRow | null;
}

export type SharedRecordType =
  | 'milestone'
  | 'open_when'
  | 'mood_status'
  | 'scheduled_message'
  | 'memory_moment'
  | 'poll'
  | 'listening_state'
  | 'song_memory'
  | 'time_capsule'
  | 'diary_meta'
  | 'messenger_reaction'
  | 'messenger_reminder';

export interface RemoteSharedRecordRow {
  record_type: SharedRecordType;
  id: string;
  owner_device_id: string;
  owner_role: 'primary' | 'paired';
  ciphertext: string | null;
  timeLocked?: boolean;
  unlock_at: string | null;
  version: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RemoteChatEnvelope {
  sender_device_id: string;
  ciphertext_type: number;
  ciphertext: string;
}

export interface RemoteChatMessageRow {
  id: string;
  seq: number;
  sender_device_id: string;
  sender_role: 'primary' | 'paired';
  client_created_at: string;
  ciphertext: string;
  protocol_version?: number;
  message_kind?:
    | 'text'
    | 'media'
    | 'file'
    | 'system'
    | 'voice'
    | 'video'
    | 'poll'
    | 'contact'
    | 'postcard'
    | 'sticker'
    | 'capsule';
  pinned_at?: string | null;
  edited_at?: string | null;
  envelope?: RemoteChatEnvelope | null;
  delivered_to: Record<string, string>;
  read_by: Record<string, string>;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function fetchPairProfiles(vaultId: string, deviceId: string) {
  return invokeFunction<{
    devices: RemotePairDevice[];
    profiles: RemotePairProfile[];
    signalDevices: RemoteSignalDevice[];
    pairIdentity?: RemotePairIdentitySummary;
  }>('profile-list', { vaultId, deviceId });
}

export async function registerSignalDeviceKeys(
  vaultId: string,
  deviceId: string,
  params: {
    registrationId: number;
    identityKey: string;
    identityFingerprint: string;
    signedPreKeyId: number;
    signedPreKeyPublic: string;
    signedPreKeySignature: string;
    kyberPreKeyId: number;
    kyberPreKeyPublic: string;
    kyberPreKeySignature: string;
    oneTimePreKeys?: SignalOneTimePreKey[];
    deviceNameCiphertext?: string | null;
  },
) {
  return invokeFunction<{ registered: true; remainingPreKeys: number }>('signal-register', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function fetchSignalPreKeyBundle(
  vaultId: string,
  deviceId: string,
  targetDeviceId: string,
) {
  return invokeFunction<{ bundle: SignalRemotePreKeyBundle }>('signal-prekey-bundle', {
    vaultId,
    deviceId,
    targetDeviceId,
  });
}

export async function updatePairProfile(
  vaultId: string,
  deviceId: string,
  displayNameCiphertext: string,
  permanentName?: string,
) {
  return invokeFunction<{
    saved: true;
    permanentName?: string;
    alreadyLocked?: boolean;
    updatedAt: string;
  }>('profile-update', {
    vaultId,
    deviceId,
    displayNameCiphertext,
    ...(permanentName !== undefined ? { permanentName } : {}),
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
    keyVersion?: 1 | 2;
    visibility?: 'private' | 'shared';
    envelopes?: Array<{
      recipientDeviceId: string;
      ciphertextType: number;
      wrappedKeyCiphertext: string;
    }>;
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

export async function shareDiaryEntryEnvelopes(
  vaultId: string,
  deviceId: string,
  entryId: string,
  envelopes: Array<{
    recipientDeviceId: string;
    ciphertextType: number;
    wrappedKeyCiphertext: string;
  }>,
) {
  return invokeFunction<{ shared: number }>('diary-share-envelopes', {
    vaultId,
    deviceId,
    entryId,
    envelopes,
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
    protocolVersion: 2;
    messageKind:
      | 'text'
      | 'media'
      | 'file'
      | 'system'
      | 'voice'
      | 'video'
      | 'poll'
      | 'contact'
      | 'postcard'
      | 'sticker'
      | 'capsule';
    envelopes: Array<{
      recipientDeviceId: string;
      ciphertextType: number;
      ciphertext: string;
    }>;
  },
) {
  return invokeFunction<{ duplicate: boolean; message: RemoteChatMessageRow }>('chat-send', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function editEncryptedChatMessage(
  vaultId: string,
  deviceId: string,
  params: {
    messageId: string;
    envelopes: Array<{
      recipientDeviceId: string;
      ciphertextType: number;
      ciphertext: string;
    }>;
  },
) {
  return invokeFunction<{ edited: boolean; message: RemoteChatMessageRow }>('chat-edit', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function pinEncryptedChatMessage(
  vaultId: string,
  deviceId: string,
  messageId: string,
  pinned: boolean,
) {
  return invokeFunction<{ pinned: boolean; pinnedAt: string | null }>('chat-pin', {
    vaultId,
    deviceId,
    messageId,
    pinned,
  });
}

export async function uploadEncryptedChatAttachment(
  vaultId: string,
  deviceId: string,
  params: {
    attachmentId: string;
    ciphertextBase64: string;
    ciphertextSha256: string;
  },
) {
  return invokeFunction<{ uploaded: true; attachmentId: string; sizeBytes: number }>(
    'attachment-upload',
    {
      vaultId,
      deviceId,
      ...params,
    },
  );
}

export async function downloadEncryptedChatAttachment(
  vaultId: string,
  deviceId: string,
  attachmentId: string,
) {
  return invokeFunction<{
    ciphertextBase64: string;
    ciphertextSha256: string;
    sizeBytes: number;
  }>('attachment-download', {
    vaultId,
    deviceId,
    attachmentId,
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

export async function fetchReadingProgress(vaultId: string, deviceId: string) {
  return invokeFunction<{
    letterIds: number[];
    shayariIds: number[];
    counts: { letter: number; shayari: number };
  }>('progress-list', { vaultId, deviceId });
}

export async function markReadingProgress(
  vaultId: string,
  deviceId: string,
  category: 'letter' | 'shayari',
  itemIds: number[],
) {
  return invokeFunction<{
    category: 'letter' | 'shayari';
    itemIds: number[];
    count: number;
  }>('progress-mark', { vaultId, deviceId, category, itemIds });
}

export async function fetchCallIceConfig(vaultId: string, deviceId: string) {
  return invokeFunction<{
    iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
    iceTransportPolicy?: 'all' | 'relay';
    turnConfigured: boolean;
    ttlSeconds: number;
    expiresAtIso?: string | null;
    stunCount?: number;
    turnCount?: number;
    hasTlsOrPort443Fallback?: boolean;
    note: string;
  }>('call-ice-config', { vaultId, deviceId });
}

export async function initiateRemoteCall(
  vaultId: string,
  deviceId: string,
  params: {
    callId: string;
    callType: 'voice' | 'video';
    offerCiphertext?: string;
  },
) {
  return invokeFunction<{ duplicate: boolean; call: RemoteCallSessionRow }>('call-initiate', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function answerRemoteCall(
  vaultId: string,
  deviceId: string,
  params: {
    callId: string;
    decision: 'accept' | 'reject' | 'cancel' | 'missed';
    answerCiphertext?: string;
  },
) {
  return invokeFunction<{ call: RemoteCallSessionRow }>('call-answer', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function sendRemoteCallSignal(
  vaultId: string,
  deviceId: string,
  params: {
    callId: string;
    signalKind: 'offer' | 'answer' | 'ice' | 'renegotiate' | 'hangup' | 'busy' | 'connected_ack';
    payloadCiphertext: string;
    targetDeviceId?: string | null;
  },
) {
  return invokeFunction<{ signal: RemoteCallSignalRow }>('call-signal', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function listRemoteCallSignals(
  vaultId: string,
  deviceId: string,
  params: { callId?: string; since?: string } = {},
) {
  return invokeFunction<{
    call: RemoteCallSessionRow | null;
    signals: RemoteCallSignalRow[];
    activeCalls: RemoteCallSessionRow[];
    serverTime: string;
  }>('call-signals-list', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function updateRemoteCallState(
  vaultId: string,
  deviceId: string,
  params: {
    callId: string;
    status: 'connected' | 'ended' | 'failed';
    endReason?: string;
    durationUncertain?: boolean;
  },
) {
  return invokeFunction<{ call: RemoteCallSessionRow }>('call-update', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function fetchCallHistory(vaultId: string, deviceId: string) {
  return invokeFunction<{
    calls: RemoteCallSessionRow[];
    stats: RemoteCallStats;
  }>('call-list', { vaultId, deviceId });
}

export async function listSharedRecords(
  vaultId: string,
  deviceId: string,
  params: { recordType?: SharedRecordType; sinceUpdatedAt?: string } = {},
) {
  return invokeFunction<{
    records: RemoteSharedRecordRow[];
    serverTime: string;
  }>('shared-list', { vaultId, deviceId, ...params });
}

export async function upsertSharedRecord(
  vaultId: string,
  deviceId: string,
  params: {
    recordType: SharedRecordType;
    id: string;
    ciphertext: string;
    unlockAt?: string | null;
  },
) {
  return invokeFunction<{ record: RemoteSharedRecordRow }>('shared-upsert', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function deleteSharedRecord(
  vaultId: string,
  deviceId: string,
  recordType: SharedRecordType,
  id: string,
) {
  return invokeFunction<{ deleted: true; record: RemoteSharedRecordRow | null }>('shared-delete', {
    vaultId,
    deviceId,
    recordType,
    id,
  });
}
