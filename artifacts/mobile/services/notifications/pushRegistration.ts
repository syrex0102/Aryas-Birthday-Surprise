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
import { NOTIFICATION_SOUND_PRESETS } from '@/services/notifications/notificationSoundCatalog';

export type { PushNotificationPrefs };

const PUSH_TOKEN_STORAGE_KEY = 'arya-expo-push-token-v1';
const PUSH_META_STORAGE_KEY = 'arya-expo-push-meta-v1';
const MIN_REGISTER_INTERVAL_MS = 60_000;
const SAME_TOKEN_REFRESH_INTERVAL_MS = 15 * 60_000;
const BACKOFF_STEPS_MS = [60_000, 120_000, 300_000] as const;

let inFlightRegistration: Promise<{ token: string | null; registered: boolean; reason?: string }> | null = null;
let lastAttemptAtMs = 0;
let lastSuccessAtMs = 0;
let lastSuccessFingerprint: string | null = null;
let lastSuccessToken: string | null = null;
let consecutiveFailures = 0;
let backoffUntilMs = 0;

function makeRegistrationFingerprint(
  vaultId: string,
  deviceId: string,
  token: string,
  prefs: PushNotificationPrefs,
): string {
  return [
    vaultId.toLowerCase(),
    deviceId.toLowerCase(),
    token,
    prefs.messages ? '1' : '0',
    prefs.calls ? '1' : '0',
    prefs.preview,
    prefs.sound ? '1' : '0',
    prefs.vibrate ? '1' : '0',
    prefs.messageChannelId ?? 'private-messages',
    prefs.eventChannelId ?? 'romantic-events',
  ].join('|');
}

export function getLastRegisteredPushToken(): string | null {
  return lastSuccessToken;
}

export function isPushRegistrationInFlight(): boolean {
  return inFlightRegistration !== null;
}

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
  for (const preset of NOTIFICATION_SOUND_PRESETS) {
    await Notifications.setNotificationChannelAsync(preset.messageChannelId, {
      name: `Private Messages · ${preset.label}`,
      importance: Notifications.AndroidImportance.HIGH,
      sound: preset.androidRawSound ?? null,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF1493',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    }).catch(() => undefined);

    await Notifications.setNotificationChannelAsync(preset.eventChannelId, {
      name: `Special Moments · ${preset.label}`,
      importance: Notifications.AndroidImportance.HIGH,
      sound: preset.androidRawSound ?? null,
      vibrationPattern: [0, 220, 140, 220],
      lightColor: '#F5D28A',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    }).catch(() => undefined);
  }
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
  options?: { force?: boolean },
): Promise<{ token: string | null; registered: boolean; reason?: string }> {
  if (Platform.OS === 'web') {
    return { token: null, registered: false, reason: 'unsupported-platform' };
  }
  const projectId = getExpoPushProjectId();
  if (!projectId) {
    return { token: null, registered: false, reason: 'missing-expo-project-id' };
  }

  // Share any in-flight call so listeners/effects can never pile up requests.
  if (inFlightRegistration) {
    return inFlightRegistration;
  }

  const now = Date.now();
  if (!options?.force) {
    // Respect exponential backoff after errors (especially HTTP 429).
    if (now < backoffUntilMs) {
      return { token: lastSuccessToken, registered: false, reason: 'backoff-active' };
    }
    // Hard minimum cooldown between network calls across the entire JS runtime.
    if (lastAttemptAtMs > 0 && now - lastAttemptAtMs < MIN_REGISTER_INTERVAL_MS) {
      return { token: lastSuccessToken, registered: false, reason: 'cooldown-active' };
    }
  }

  inFlightRegistration = (async () => {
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

      const fingerprint = makeRegistrationFingerprint(vaultId, deviceId, token, prefs);
      const checkedAt = Date.now();
      // Hydrate persisted registration metadata once after cold launch so restarts
      // do not re-register the exact same token + prefs unnecessarily.
      if (!lastSuccessFingerprint) {
        try {
          const rawMeta = await SecureStore.getItemAsync(PUSH_META_STORAGE_KEY);
          if (rawMeta) {
            const parsed = JSON.parse(rawMeta) as { fp?: string; at?: number; tok?: string };
            if (typeof parsed.fp === 'string' && typeof parsed.at === 'number') {
              lastSuccessFingerprint = parsed.fp;
              lastSuccessAtMs = parsed.at;
              lastSuccessToken = typeof parsed.tok === 'string' ? parsed.tok : lastSuccessToken;
            }
          }
        } catch {
          // Ignore corrupted cache
        }
      }
      // Skip hitting the server again if the exact same token + prefs are fresh.
      if (
        !options?.force &&
        lastSuccessFingerprint === fingerprint &&
        checkedAt - lastSuccessAtMs < SAME_TOKEN_REFRESH_INTERVAL_MS
      ) {
        return { token, registered: true };
      }

      lastAttemptAtMs = checkedAt;
      await registerRemotePushToken(vaultId, deviceId, {
        token,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
        appProjectId: projectId,
        prefs,
      });
      const registeredAt = Date.now();
      await SecureStore.setItemAsync(PUSH_TOKEN_STORAGE_KEY, token).catch(() => undefined);
      await SecureStore.setItemAsync(
        PUSH_META_STORAGE_KEY,
        JSON.stringify({ fp: fingerprint, at: registeredAt, tok: token }),
      ).catch(() => undefined);
      lastSuccessToken = token;
      lastSuccessFingerprint = fingerprint;
      lastSuccessAtMs = registeredAt;
      consecutiveFailures = 0;
      backoffUntilMs = 0;
      return { token, registered: true };
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'push-registration-failed';
      const isRateLimited = /429|too many/i.test(msg);
      const isPermanentAuthError = /device_revoked|not authorized|401|403/i.test(msg);
      const retryMatch = /retry in\s+(\d+)\s*s/i.exec(msg);
      const parsedRetryMs = retryMatch ? Number(retryMatch[1]) * 1000 : 0;
      const stepIdx = Math.min(BACKOFF_STEPS_MS.length - 1, consecutiveFailures);
      consecutiveFailures += 1;
      const jitterMs = Math.floor(Math.random() * 15_000);
      const baseDelayMs = isPermanentAuthError
        ? 30 * 60_000 // Do not hammer backend on revoked/unauthorized devices
        : isRateLimited
          ? Math.max(parsedRetryMs + 5_000, BACKOFF_STEPS_MS[stepIdx], 90_000)
          : BACKOFF_STEPS_MS[stepIdx];
      backoffUntilMs = Date.now() + baseDelayMs + jitterMs;
      return {
        token: lastSuccessToken,
        registered: false,
        reason: msg,
      };
    } finally {
      inFlightRegistration = null;
    }
  })();

  return inFlightRegistration;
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
  await SecureStore.deleteItemAsync(PUSH_META_STORAGE_KEY).catch(() => undefined);
  lastSuccessToken = null;
  lastSuccessFingerprint = null;
  lastSuccessAtMs = 0;
  lastAttemptAtMs = 0;
  consecutiveFailures = 0;
  backoffUntilMs = 0;
}
