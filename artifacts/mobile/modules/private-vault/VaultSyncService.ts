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
