import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import {
  getNativeCallActionAuth,
  registerRemotePushToken,
  unregisterRemotePushToken,
  updateRemotePushPrefs,
  type PushNotificationPrefs,
} from '@/modules/private-vault/VaultSyncService';
import { AaruAudioSystem } from '@/modules/aaru-audio-system/src';
import { requestWithPremiumPrompt } from '@/services/permissions/premiumPermissionPrompt';

export type { PushNotificationPrefs };

const PUSH_TOKEN_STORAGE_KEY = 'arya-expo-push-token-v1';

export function getExpoPushProjectId(): string | null {
  const extra = Constants.expoConfig?.extra as
    | { eas?: { projectId?: unknown } }
    | undefined;
  const projectId = extra?.eas?.projectId;
  return typeof projectId === 'string' && projectId.trim().length > 0
    ? projectId.trim()
    : null;
}

export async function ensureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('private-messages', {
    name: 'Private Messages',
    importance: Notifications.AndroidImportance.HIGH,
    sound: 'default',
    vibrationPattern: [0, 250, 250, 250],
    lightColor: '#FF1493',
  }).catch(() => undefined);
  await Notifications.setNotificationChannelAsync('incoming-calls', {
    name: 'Incoming Calls',
    importance: Notifications.AndroidImportance.MAX,
    sound: 'default',
    vibrationPattern: [0, 700, 900, 700, 900],
    lightColor: '#FF1493',
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    bypassDnd: false,
  }).catch(() => undefined);
}

export async function getStoredPushToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function requestNotificationPermission(options?: {
  rememberDecline?: boolean;
}): Promise<boolean> {
  try {
    return await requestWithPremiumPrompt(
      'notifications',
      async () => (await Notifications.getPermissionsAsync()).granted,
      async () => (await Notifications.requestPermissionsAsync()).granted,
      options,
    );
  } catch {
    return false;
  }
}

export async function registerDevicePushToken(
  vaultId: string,
  deviceId: string,
  prefs: PushNotificationPrefs,
): Promise<{ token: string | null; registered: boolean; reason?: string }> {
  if (Platform.OS === 'web') {
    return { token: null, registered: false, reason: 'unsupported-platform' };
  }
  const projectId = getExpoPushProjectId();
  if (!projectId) {
    return { token: null, registered: false, reason: 'missing-expo-project-id' };
  }
  const granted = await requestNotificationPermission({ rememberDecline: true });
  if (!granted) {
    return { token: null, registered: false, reason: 'permission-not-granted' };
  }
  await ensureAndroidNotificationChannels();
  try {
    const result = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = result.data;
    if (!token) {
      return { token: null, registered: false, reason: 'empty-token' };
    }
    await registerRemotePushToken(vaultId, deviceId, {
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      appProjectId: projectId,
      prefs,
    });
    await SecureStore.setItemAsync(PUSH_TOKEN_STORAGE_KEY, token).catch(() => undefined);
    return { token, registered: true };
  } catch (error) {
    return {
      token: null,
      registered: false,
      reason: error instanceof Error ? error.message : 'push-registration-failed',
    };
  }
}

/**
 * Refresh the short-lived auth values the native Decline notification action
 * uses to reject a call without opening the app.
 */
export async function syncNativeCallActionAuth(vaultId: string, deviceId: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const auth = await getNativeCallActionAuth();
    if (!auth) return;
    await AaruAudioSystem.setCallActionAuth({
      supabaseUrl: auth.supabaseUrl,
      anonKey: auth.anonKey,
      accessToken: auth.accessToken,
      expiresAtMs: auth.expiresAtMs,
      vaultId,
      deviceId,
    });
  } catch {
    // Native decline falls back to local stop when auth is unavailable.
  }
}

export async function updateDevicePushPrefs(
  vaultId: string,
  deviceId: string,
  prefs: PushNotificationPrefs,
): Promise<void> {
  await updateRemotePushPrefs(vaultId, deviceId, prefs).catch(() => undefined);
}

export async function unregisterDevicePushToken(
  vaultId: string,
  deviceId: string,
): Promise<void> {
  if (Platform.OS === 'android') {
    await AaruAudioSystem.clearCallActionAuth().catch(() => undefined);
  }
  const token = await getStoredPushToken();
  if (!token) return;
  await unregisterRemotePushToken(vaultId, deviceId, token).catch(() => undefined);
  await SecureStore.deleteItemAsync(PUSH_TOKEN_STORAGE_KEY).catch(() => undefined);
}
