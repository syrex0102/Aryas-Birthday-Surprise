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
let sessionRecoveryHandler: (() => Promise<boolean>) | null = null;
let activeRecoveryPromise: Promise<boolean> | null = null;

const SECURE_STORE_CHUNK_SIZE = 1600;
const CHUNK_COUNT_SUFFIX = '__chunks';
const CHUNK_ITEM_SUFFIX = '__chunk_';

function sanitizeSecureKey(key: string): string {
  const cleaned = key.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || 'vault_auth';
}

function createChunkedSecureStorage() {
  return {
    async getItem(key: string): Promise<string | null> {
      const safeKey = sanitizeSecureKey(key);
      const countRaw = await SecureStore.getItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`).catch(() => null);
      if (countRaw) {
        const count = Number.parseInt(countRaw, 10);
        if (Number.isFinite(count) && count > 0 && count <= 32) {
          const parts: string[] = [];
          for (let i = 0; i < count; i += 1) {
            const chunk = await SecureStore.getItemAsync(`${safeKey}${CHUNK_ITEM_SUFFIX}${i}`).catch(() => null);
            if (typeof chunk !== 'string') return null;
            parts.push(chunk);
          }
          return parts.join('');
        }
      }
      return SecureStore.getItemAsync(safeKey).catch(() => null);
    },
    async setItem(key: string, value: string): Promise<void> {
      const safeKey = sanitizeSecureKey(key);
      const prevCountRaw = await SecureStore.getItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`).catch(() => null);
      const prevCount = prevCountRaw ? Number.parseInt(prevCountRaw, 10) : 0;

      if (value.length <= SECURE_STORE_CHUNK_SIZE) {
        await SecureStore.setItemAsync(safeKey, value);
        if (prevCountRaw) {
          await SecureStore.deleteItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`).catch(() => undefined);
          for (let i = 0; i < (Number.isFinite(prevCount) ? prevCount : 0); i += 1) {
            await SecureStore.deleteItemAsync(`${safeKey}${CHUNK_ITEM_SUFFIX}${i}`).catch(() => undefined);
          }
        }
        return;
      }

      const chunks: string[] = [];
      for (let offset = 0; offset < value.length; offset += SECURE_STORE_CHUNK_SIZE) {
        chunks.push(value.slice(offset, offset + SECURE_STORE_CHUNK_SIZE));
      }
      for (let i = 0; i < chunks.length; i += 1) {
        await SecureStore.setItemAsync(`${safeKey}${CHUNK_ITEM_SUFFIX}${i}`, chunks[i]);
      }
      await SecureStore.setItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`, String(chunks.length));
      await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);
      if (Number.isFinite(prevCount) && prevCount > chunks.length) {
        for (let i = chunks.length; i < prevCount; i += 1) {
          await SecureStore.deleteItemAsync(`${safeKey}${CHUNK_ITEM_SUFFIX}${i}`).catch(() => undefined);
        }
      }
    },
    async removeItem(key: string): Promise<void> {
      const safeKey = sanitizeSecureKey(key);
      const countRaw = await SecureStore.getItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`).catch(() => null);
      const count = countRaw ? Number.parseInt(countRaw, 10) : 0;
      await SecureStore.deleteItemAsync(safeKey).catch(() => undefined);
      await SecureStore.deleteItemAsync(`${safeKey}${CHUNK_COUNT_SUFFIX}`).catch(() => undefined);
      for (let i = 0; i < (Number.isFinite(count) && count > 0 ? Math.min(count, 32) : 0); i += 1) {
        await SecureStore.deleteItemAsync(`${safeKey}${CHUNK_ITEM_SUFFIX}${i}`).catch(() => undefined);
      }
    },
  };
}

export function registerSessionRecoveryHandler(handler: (() => Promise<boolean>) | null) {
  sessionRecoveryHandler = handler;
}

export function createSessionRecoveryNonce(): string {
  return `${Crypto.randomUUID().replace(/-/g, '')}${Crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function resolveSupabaseConfig(): { url: string; anonKey: string } {
  // Read the build-time config from every place Expo may expose it in a
  // standalone APK, so sync and calls never falsely report "not configured".
  const constants = Constants as unknown as {
    expoConfig?: { extra?: Record<string, unknown> } | null;
    manifest2?: { extra?: Record<string, unknown> } | null;
    manifest?: { extra?: Record<string, unknown> } | null;
  };
  const extra = (constants?.expoConfig?.extra ??
    constants?.manifest2?.extra ??
    constants?.manifest?.extra ??
    {}) as Record<string, unknown>;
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

const EDGE_ACTION_TIMEOUT_MS = 28_000;

function extractSupabaseHost(): string {
  const { url } = resolveSupabaseConfig();
  try {
    return url ? new URL(url).host : 'zihqtkwwrehfuxoujzsb.supabase.co';
  } catch {
    return 'supabase.co';
  }
}

export function classifySyncConnectivityError(
  error: unknown,
): 'dns' | 'offline' | 'timeout' | 'auth' | 'revoked' | 'server' | 'unknown' {
  const msg = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();
  if (!msg) return 'unknown';
  if (msg.includes('device_revoked') || msg.includes('removed by the primary')) return 'revoked';
  if (
    msg.includes('unknownhostexception') ||
    msg.includes('unable to resolve host') ||
    msg.includes('eai_again') ||
    msg.includes('enotfound') ||
    msg.includes('dns')
  ) {
    return 'dns';
  }
  if (
    msg.includes('network request failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline') ||
    msg.includes('failed to send a request to the edge function')
  ) {
    return 'offline';
  }
  if (msg.includes('timed out') || msg.includes('timeout') || msg.includes('aborted')) {
    return 'timeout';
  }
  if (msg.includes('401') || msg.includes('authentication') || msg.includes('jwt')) {
    return 'auth';
  }
  if (msg.includes('502') || msg.includes('503') || msg.includes('504')) {
    return 'server';
  }
  return 'unknown';
}

function formatConnectivityError(rawMessage: string): string {
  const kind = classifySyncConnectivityError(rawMessage);
  if (kind === 'dns') {
    const host = extractSupabaseHost();
    return `Cannot resolve sync server (${host}). Check your internet, disable ad-blocking Private DNS/VPN, and retry. (${rawMessage})`;
  }
  return rawMessage;
}

function isRetryableNetworkFailure(error: unknown): boolean {
  const kind = classifySyncConnectivityError(error);
  return kind === 'dns' || kind === 'offline' || kind === 'timeout';
}

async function resilientSupabaseFetch(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): Promise<Response> {
  const maxAttempts = 3;
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const callerSignal = init?.signal;
    if (callerSignal?.aborted) {
      throw new Error('Request cancelled.');
    }
    const controller = new AbortController();
    const onCallerAbort = () => controller.abort();
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
    const timer = setTimeout(() => controller.abort(), EDGE_ACTION_TIMEOUT_MS);
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } catch (error) {
      lastError = error;
      if (attempt < maxAttempts - 1 && !callerSignal?.aborted && isRetryableNetworkFailure(error)) {
        const delayMs = attempt === 0 ? 350 : 850;
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed.');
}

function getClient() {
  const { url, anonKey } = resolveSupabaseConfig();
  if (!url || !anonKey) throw new Error('Secure pairing and sync are not configured for this build.');
  if (!client) {
    client = createClient(url, anonKey, {
      global: {
        fetch: resilientSupabaseFetch as typeof fetch,
      },
      auth: {
        storage: createChunkedSecureStorage(),
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

export async function resetVaultAuthSession(): Promise<void> {
  sessionReady = null;
  if (client) {
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
  }
}

async function ensureAnonymousSession(supabase: SupabaseClient) {
  if (!sessionReady) {
    sessionReady = (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!error && data.session) return;
      if (error) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      }

      let lastErrMessage = '';
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const result = await supabase.auth.signInAnonymously();
        if (!result.error && result.data.session) return;
        if (!result.error && !result.data.session) {
          throw new Error('The sync service did not return a device session.');
        }
        lastErrMessage = result.error?.message ?? 'Session error';
        if (attempt === 0 && isRetryableNetworkFailure(lastErrMessage)) {
          await new Promise((resolve) => setTimeout(resolve, 450));
          continue;
        }
        throw new Error(`A private device session could not be created: ${formatConnectivityError(lastErrMessage)}`);
      }
      throw new Error(`A private device session could not be created: ${formatConnectivityError(lastErrMessage)}`);
    })().catch((error: unknown) => {
      sessionReady = null;
      throw error;
    });
  }
  await sessionReady;
}

export async function getCurrentSyncAuthUserId(): Promise<string | null> {
  if (!isVaultSyncConfigured()) return null;
  const supabase = getClient();
  await ensureAnonymousSession(supabase);
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

/**
 * Short-lived auth snapshot for the native Decline notification action.
 * Returns null when sync is not configured or no session exists.
 */
export async function getNativeCallActionAuth(): Promise<{
  supabaseUrl: string;
  anonKey: string;
  accessToken: string;
  expiresAtMs: number;
} | null> {
  if (!isVaultSyncConfigured()) return null;
  const supabase = getClient();
  await ensureAnonymousSession(supabase);
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session?.access_token) return null;
  const { url, anonKey } = resolveSupabaseConfig();
  if (!url || !anonKey) return null;
  return {
    supabaseUrl: url,
    anonKey,
    accessToken: session.access_token,
    expiresAtMs: (session.expires_at ?? 0) * 1000,
  };
}

async function extractInvokeErrorInfo(error: unknown): Promise<{ message: string; status: number | null; isFetchError: boolean }> {
  const errObj = error as {
    name?: unknown;
    message?: unknown;
    context?: {
      status?: number;
      message?: unknown;
      clone?: () => { json?: () => Promise<unknown> };
      json?: () => Promise<unknown>;
    } | Error | null;
  } | null;
  const rawContext = errObj?.context;
  const status = rawContext && typeof (rawContext as { status?: unknown }).status === 'number'
    ? (rawContext as { status: number }).status
    : null;
  if (rawContext && typeof (rawContext as { json?: unknown }).json === 'function') {
    try {
      const target = typeof (rawContext as { clone?: unknown }).clone === 'function'
        ? (rawContext as { clone: () => { json?: () => Promise<unknown> } }).clone()
        : (rawContext as { json: () => Promise<unknown> });
      if (target && typeof target.json === 'function') {
        const payload = (await target.json()) as { error?: unknown } | null;
        if (payload && typeof payload.error === 'string' && payload.error.trim().length > 0) {
          return { message: payload.error, status, isFetchError: false };
        }
      }
    } catch {
      // Ignore non-JSON error responses and fall through to underlying context/message.
    }
  }
  const innerCtxMsg =
    rawContext instanceof Error
      ? rawContext.message
      : rawContext && typeof (rawContext as { message?: unknown }).message === 'string'
        ? String((rawContext as { message: string }).message)
        : '';
  const outerMsg = error instanceof Error ? error.message : 'Unknown error';
  const combined = innerCtxMsg && !outerMsg.includes(innerCtxMsg) ? `${outerMsg}: ${innerCtxMsg}` : outerMsg;
  const isFetchError =
    errObj?.name === 'FunctionsFetchError' ||
    isRetryableNetworkFailure(combined);
  return {
    message: `Private-vault service request failed: ${formatConnectivityError(combined)}`,
    status,
    isFetchError,
  };
}

function isRecoverableAuthFailure(action: string, message: string, status: number | null): boolean {
  const lower = message.toLowerCase();
  if (lower.includes('device_revoked')) return false;
  if (
    status === 401 ||
    lower.includes('authentication is required') ||
    lower.includes('authentication is invalid') ||
    lower.includes('invalid refresh token') ||
    lower.includes('jwt expired') ||
    lower.includes('invalid jwt')
  ) {
    return true;
  }
  return (
    action !== 'rebind-device-session' &&
    action !== 'register-primary' &&
    action !== 'request-pairing' &&
    (status === 403 || lower.includes('not authorized for the vault')) &&
    lower.includes('this device is not authorized for the vault')
  );
}

async function attemptSessionRecovery(supabase: SupabaseClient, forceNewAnonSession: boolean): Promise<boolean> {
  if (!activeRecoveryPromise) {
    activeRecoveryPromise = (async () => {
      try {
        sessionReady = null;
        if (forceNewAnonSession) {
          const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession().catch(() => ({
            data: { session: null },
            error: new Error('Session refresh failed.'),
          }));
          if (refreshErr || !refreshed?.session) {
            await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
            await ensureAnonymousSession(supabase);
          }
        } else {
          await ensureAnonymousSession(supabase);
        }
        const { data: activeSess } = await supabase.auth.getSession();
        if (activeSess.session?.access_token) {
          await supabase.realtime.setAuth(activeSess.session.access_token).catch(() => undefined);
        }
        if (sessionRecoveryHandler) {
          return await sessionRecoveryHandler();
        }
        return Boolean(activeSess.session);
      } catch {
        return false;
      } finally {
        activeRecoveryPromise = null;
      }
    })();
  }
  return activeRecoveryPromise;
}

async function callEdgeActionOnce<T>(
  supabase: SupabaseClient,
  action: string,
  values: Record<string, unknown>,
  functionName = 'private-vault',
) {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error('Sync request timed out. Check your network connection and retry.'));
    }, EDGE_ACTION_TIMEOUT_MS + 2000);
  });
  try {
    return await Promise.race([
      supabase.functions.invoke<FunctionEnvelope<T>>(functionName, {
        body: { action, ...values },
      }),
      timeoutPromise,
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

async function callEdgeAction<T>(
  supabase: SupabaseClient,
  action: string,
  values: Record<string, unknown>,
  functionName = 'private-vault',
) {
  // Retry transient DNS/network/timeout once so a temporary carrier hiccup recovers automatically.
  for (let attempt = 0; ; attempt += 1) {
    try {
      const res = await callEdgeActionOnce<T>(supabase, action, values, functionName);
      if (res.error && attempt === 0) {
        const info = await extractInvokeErrorInfo(res.error);
        if (info.isFetchError) {
          await new Promise((resolve) => setTimeout(resolve, 450));
          continue;
        }
      }
      return res;
    } catch (err) {
      if (attempt === 0 && isRetryableNetworkFailure(err)) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        continue;
      }
      throw err;
    }
  }
}

export async function invokeVaultEdgeAction<T>(
  action: string,
  values: Record<string, unknown> = {},
  functionName = 'private-vault',
): Promise<T> {
  return invokeFunction<T>(action, values, { functionName });
}

async function invokeFunction<T>(
  action: string,
  values: Record<string, unknown> = {},
  options: { allowSessionRecovery?: boolean; functionName?: string } = {},
): Promise<T> {
  const fnName = options.functionName ?? 'private-vault';
  const supabase = getClient();
  await ensureAnonymousSession(supabase);
  let { data, error } = await callEdgeAction<T>(supabase, action, values, fnName);

  if (error && options.allowSessionRecovery !== false) {
    const info = await extractInvokeErrorInfo(error);
    if (isRecoverableAuthFailure(action, info.message, info.status)) {
      const recovered = await attemptSessionRecovery(supabase, info.status === 401);
      if (recovered) {
        const retried = await callEdgeAction<T>(supabase, action, values, fnName);
        data = retried.data;
        error = retried.error;
      }
    }
  }

  if (error) {
    const finalInfo = await extractInvokeErrorInfo(error);
    throw new Error(finalInfo.message);
  }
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

export async function rebindDeviceSession(
  vaultId: string,
  deviceId: string,
  signature: string,
  nonce: string,
) {
  return invokeFunction<{ rebound: true; role: 'primary' | 'paired'; deviceId: string }>(
    'rebind-device-session',
    { vaultId, deviceId, signature, nonce },
    { allowSessionRecovery: false },
  );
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
  | 'messenger_reminder'
  | 'arya_snap'
  | 'profile_avatar'
  | 'music_playback'
  | 'music_playlist'
  | 'constellation_star'
  | 'scrapbook_page'
  | 'heartbeat_pulse'
  | 'date_night_session'
  | 'mystery_envelope'
  | 'voice_memory'
  | 'video_memory'
  | 'shared_canvas'
  | 'virtual_hug'
  | 'bottle_message'
  | 'capsule_entry'
  | 'calendar_event'
  | 'memory_map_pin'
  | 'mood_light_state'
  | 'playlist_studio'
  | 'media_asset_meta'
  | 'cinema_session'
  | 'read_receipt_mirror';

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

export async function uploadEncryptedChatAttachmentChunk(
  vaultId: string,
  deviceId: string,
  params: {
    attachmentId: string;
    chunkIndex: number;
    chunkCount: number;
    chunkPlainBytes: number;
    ciphertextBase64: string;
    chunkSha256: string;
  },
) {
  return invokeFunction<{ uploaded: true; chunkIndex: number }>('attachment-chunk-upload', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function uploadEncryptedChatAttachmentManifest(
  vaultId: string,
  deviceId: string,
  params: {
    attachmentId: string;
    chunkCount: number;
    chunkPlainBytes: number;
    ciphertextSha256: string;
    plaintextSha256: string;
    sizeBytes: number;
  },
) {
  return invokeFunction<{ uploaded: true; attachmentId: string; chunked: true; chunkCount: number }>(
    'attachment-manifest-upload',
    {
      vaultId,
      deviceId,
      ...params,
    },
  );
}

export async function downloadEncryptedChatAttachmentChunk(
  vaultId: string,
  deviceId: string,
  attachmentId: string,
  chunkIndex: number,
) {
  return invokeFunction<{
    ciphertextBase64: string;
    chunkSha256: string;
    sizeBytes: number;
  }>('attachment-chunk-download', {
    vaultId,
    deviceId,
    attachmentId,
    chunkIndex,
  });
}

export async function downloadEncryptedChatAttachment(
  vaultId: string,
  deviceId: string,
  attachmentId: string,
) {
  return invokeFunction<{
    ciphertextBase64?: string;
    ciphertextSha256: string;
    sizeBytes: number;
    chunked?: boolean;
    chunkCount?: number;
    chunkPlainBytes?: number;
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

export async function pingPresence(vaultId: string, deviceId: string): Promise<void> {
  try {
    await invokeFunction<{ ok: boolean; serverTime?: string }>('presence-ping', {
      vaultId,
      deviceId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    if (msg.includes('unknown private-vault action')) {
      // Backward compatibility before Edge Function redeploy: lightweight profile poll updates last_seen_at
      await fetchPairProfiles(vaultId, deviceId).catch(() => undefined);
      return;
    }
    throw err;
  }
}

export async function subscribePrivateSpaceChannel(
  vaultId: string,
  handlers: {
    onSpaceUpdate: (table: string) => void;
    onTyping?: (deviceId: string, typing: boolean) => void;
    onPresence?: (deviceId: string, online: boolean, lastSeenAt: string) => void;
    onListenSync?: (payloadCiphertext: string) => void;
    onCarromEvent?: (payloadCiphertext: string) => void;
    onCallEnded?: (payload: { callId: string; senderId: string; reason?: string; timestamp?: number }) => void;
    onHeartbeat?: (payload: { senderId: string; kind: 'heartbeat' | 'hug' | 'date_night'; timestamp?: number; note?: string }) => void;
    onCanvasStroke?: (payloadCiphertext: string) => void;
    onConnected?: () => void;
    onChannelStatus?: (status: string) => void;
  },
): Promise<{
  sendTyping: (deviceId: string, typing: boolean) => void;
  sendPresence: (deviceId: string, online: boolean) => void;
  sendListenSync: (payloadCiphertext: string) => void;
  sendCarromEvent: (payloadCiphertext: string) => void;
  sendCallEnded: (payload: { callId: string; senderId: string; reason?: string; timestamp?: number }) => void;
  sendHeartbeat: (payload: { senderId: string; kind: 'heartbeat' | 'hug' | 'date_night'; timestamp?: number; note?: string }) => void;
  sendCanvasStroke: (payloadCiphertext: string) => void;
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

  channel.on('broadcast', { event: 'presence' }, (msg) => {
    const senderDeviceId = typeof msg?.payload?.deviceId === 'string' ? msg.payload.deviceId : '';
    const online = Boolean(msg?.payload?.online);
    const lastSeenAt =
      typeof msg?.payload?.lastSeenAt === 'string' && msg.payload.lastSeenAt
        ? msg.payload.lastSeenAt
        : new Date().toISOString();
    if (senderDeviceId && handlers.onPresence) {
      handlers.onPresence(senderDeviceId, online, lastSeenAt);
    }
  });

  channel.on('broadcast', { event: 'listen_sync' }, (msg) => {
    const cipher = typeof msg?.payload?.c === 'string' ? msg.payload.c : '';
    if (cipher && handlers.onListenSync) {
      handlers.onListenSync(cipher);
    }
  });

  channel.on('broadcast', { event: 'carrom_event' }, (msg) => {
    const cipher = typeof msg?.payload?.c === 'string' ? msg.payload.c : '';
    if (cipher && handlers.onCarromEvent) {
      handlers.onCarromEvent(cipher);
    }
  });

  channel.on('broadcast', { event: 'call_ended' }, (msg) => {
    const payload = msg?.payload as Record<string, unknown> | undefined;
    const callId = typeof payload?.callId === 'string' ? payload.callId : '';
    const senderId = typeof payload?.senderId === 'string' ? payload.senderId : '';
    if (callId && handlers.onCallEnded) {
      handlers.onCallEnded({
        callId,
        senderId,
        reason: typeof payload?.reason === 'string' ? payload.reason : undefined,
        timestamp: typeof payload?.timestamp === 'number' ? payload.timestamp : undefined,
      });
    }
  });

  channel.on('broadcast', { event: 'heartbeat' }, (msg) => {
    const payload = msg?.payload as Record<string, unknown> | undefined;
    const senderId = typeof payload?.senderId === 'string' ? payload.senderId : '';
    const rawKind = payload?.kind;
    const kind =
      rawKind === 'hug' || rawKind === 'date_night' || rawKind === 'heartbeat'
        ? rawKind
        : 'heartbeat';
    if (senderId && handlers.onHeartbeat) {
      handlers.onHeartbeat({
        senderId,
        kind,
        timestamp: typeof payload?.timestamp === 'number' ? payload.timestamp : undefined,
        note: typeof payload?.note === 'string' ? payload.note : undefined,
      });
    }
  });

  channel.on('broadcast', { event: 'canvas_stroke' }, (msg) => {
    const cipher = typeof msg?.payload?.c === 'string' ? msg.payload.c : '';
    if (cipher && handlers.onCanvasStroke) {
      handlers.onCanvasStroke(cipher);
    }
  });

  let subscribedOnce = false;
  channel.subscribe((status) => {
    handlers.onChannelStatus?.(status);
    if (status === 'SUBSCRIBED') {
      handlers.onConnected?.();
      if (subscribedOnce) {
        handlers.onSpaceUpdate('private_chat_messages');
      }
      subscribedOnce = true;
    }
  });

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
    sendPresence: (deviceId: string, online: boolean) => {
      void channel
        .send({
          type: 'broadcast',
          event: 'presence',
          payload: { deviceId, online, lastSeenAt: new Date().toISOString() },
        })
        .catch(() => undefined);
    },
    sendListenSync: (payloadCiphertext: string) => {
      void channel
        .send({
          type: 'broadcast',
          event: 'listen_sync',
          payload: { c: payloadCiphertext },
        })
        .catch(() => undefined);
    },
    sendCarromEvent: (payloadCiphertext: string) => {
      void channel
        .send({
          type: 'broadcast',
          event: 'carrom_event',
          payload: { c: payloadCiphertext },
        })
        .catch(() => undefined);
    },
    sendCallEnded: (payload: { callId: string; senderId: string; reason?: string; timestamp?: number }) => {
      void channel
        .send({
          type: 'broadcast',
          event: 'call_ended',
          payload,
        })
        .catch(() => undefined);
    },
    sendHeartbeat: (payload: { senderId: string; kind: 'heartbeat' | 'hug' | 'date_night'; timestamp?: number; note?: string }) => {
      void channel
        .send({
          type: 'broadcast',
          event: 'heartbeat',
          payload,
        })
        .catch(() => undefined);
    },
    sendCanvasStroke: (payloadCiphertext: string) => {
      void channel
        .send({
          type: 'broadcast',
          event: 'canvas_stroke',
          payload: { c: payloadCiphertext },
        })
        .catch(() => undefined);
    },
    unsubscribe: () => {
      void supabase.removeChannel(channel).catch(() => undefined);
    },
  };
}

export async function notifyPartnerEvent(
  vaultId: string,
  deviceId: string,
  eventId: string,
  eventKind: 'surprise_unlocked' | 'heartbeat_hug' | 'date_night',
  route: string,
) {
  return invokeFunction<{ notified: boolean }>('notify-partner-event', {
    vaultId,
    deviceId,
    eventId,
    eventKind,
    route,
  });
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

export interface RemoteReadReceiptRow {
  content_type: 'letter' | 'shayari';
  content_item_id: number;
  viewer_user_id: string;
  viewer_role: 'primary' | 'paired';
  first_opened_at: string;
  last_opened_at: string;
  read_at: string | null;
  updated_at: string;
}

export async function recordReadingReceipts(
  vaultId: string,
  deviceId: string,
  receipts: Array<{
    contentType: 'letter' | 'shayari';
    contentItemId: number;
    firstOpenedAt: string;
    lastOpenedAt: string;
    readAt: string | null;
  }>,
) {
  return invokeFunction<{ receipts: RemoteReadReceiptRow[] }>('reading-receipt-record', {
    vaultId,
    deviceId,
    receipts,
  });
}

export async function fetchReadingReceipts(vaultId: string, deviceId: string) {
  return invokeFunction<{
    receipts: RemoteReadReceiptRow[];
    viewerRole: 'primary' | 'paired';
  }>('reading-receipts-list', { vaultId, deviceId });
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
    callerName?: string;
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

export type PushNotificationPrefs = {
  messages: boolean;
  calls: boolean;
  preview: 'generic' | 'sender_only' | 'preview';
  sound: boolean;
  vibrate: boolean;
  messageChannelId?: string;
  eventChannelId?: string;
};

export async function registerRemotePushToken(
  vaultId: string,
  deviceId: string,
  params: {
    token: string;
    platform: 'android' | 'ios';
    appProjectId?: string | null;
    prefs: PushNotificationPrefs;
  },
) {
  return invokeFunction<{ registered: true }>('push-register', {
    vaultId,
    deviceId,
    ...params,
  });
}

export async function unregisterRemotePushToken(
  vaultId: string,
  deviceId: string,
  token: string,
) {
  return invokeFunction<{ unregistered: true }>('push-unregister', {
    vaultId,
    deviceId,
    token,
  });
}

export async function updateRemotePushPrefs(
  vaultId: string,
  deviceId: string,
  prefs: PushNotificationPrefs,
) {
  return invokeFunction<{ updated: number }>('push-update-prefs', {
    vaultId,
    deviceId,
    prefs,
  });
}
