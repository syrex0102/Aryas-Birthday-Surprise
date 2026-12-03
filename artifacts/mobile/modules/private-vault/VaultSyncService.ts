import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { PrivateVault } from './src';

export type VaultSyncPayload = {
  version: 1;
  likes: {
    letter: number[];
    shayari: number[];
    photo: number[];
  };
  bookmarks: {
    letter: number[];
    shayari: number[];
  };
};

export type VaultSyncRow = { device_id: string; ciphertext: string };

let client: SupabaseClient | null = null;

export function isVaultSyncConfigured() {
  return Boolean(process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY);
}

function getClient() {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error('Supabase sync is not configured for this build.');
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

async function ensureAuthenticated(supabase: SupabaseClient) {
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  if (sessionError) throw new Error(`Could not restore the encrypted sync session: ${sessionError.message}`);
  if (session) return session.user.id;

  const credentials = await PrivateVault.deriveSyncCredentials();
  const signIn = await supabase.auth.signInWithPassword(credentials);
  if (!signIn.error) return signIn.data.user.id;
  if (signIn.error.status !== 400) {
    throw new Error(`Encrypted sync sign-in failed: ${signIn.error.message}`);
  }

  const signUp = await supabase.auth.signUp(credentials);
  if (signUp.error) {
    if (/already registered|already exists/i.test(signUp.error.message)) {
      const retry = await supabase.auth.signInWithPassword(credentials);
      if (!retry.error) return retry.data.user.id;
      throw new Error(`Encrypted sync sign-in failed: ${retry.error.message}`);
    }
    throw new Error(`Encrypted sync account could not be created: ${signUp.error.message}`);
  }
  if (!signUp.data.session) {
    throw new Error('Disable email confirmation for the Supabase project to enable private-vault pairing.');
  }
  return signUp.data.session.user.id;
}

export async function downloadEncryptedVaultStates(): Promise<VaultSyncRow[]> {
  const supabase = getClient();
  const userId = await ensureAuthenticated(supabase);
  const { data, error } = await supabase
    .from('vault_sync_state')
    .select('device_id,ciphertext')
    .eq('user_id', userId);
  if (error) throw new Error(`Encrypted sync download failed: ${error.message}`);
  return (data as VaultSyncRow[] | null) ?? [];
}

export async function uploadEncryptedVaultState(deviceId: string, ciphertext: string) {
  const supabase = getClient();
  const userId = await ensureAuthenticated(supabase);
  const { error } = await supabase
    .from('vault_sync_state')
    .upsert(
      { user_id: userId, device_id: deviceId, ciphertext, updated_at: new Date().toISOString() },
      { onConflict: 'user_id,device_id' },
    );
  if (error) throw new Error(`Encrypted sync upload failed: ${error.message}`);
}
