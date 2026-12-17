import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import {
  DEFAULT_CALL_RINGTONE_PREFS,
  normalizeCallRingtonePrefs,
  removeCustomRingtonePrefs,
  renameCustomRingtonePrefs,
  resolveRingtoneTarget,
  validateCustomRingtoneFile,
  type CallRingtonePrefs,
  type CustomRingtone,
  type RingtoneTarget,
} from './ringtoneModel';

export {
  BUILT_IN_RINGTONES,
  DEFAULT_CALL_RINGTONE_PREFS,
  getRingtoneDisplayInfo,
  resolveRingtoneTarget,
  type BuiltInRingtone,
  type CallRingtonePrefs,
  type CustomRingtone,
  type RingtoneTarget,
} from './ringtoneModel';

const CALL_RINGTONE_PREFS_KEY = 'arya-call-ringtone-prefs-v1';
const CUSTOM_RINGTONE_DIR_NAME = 'call-ringtones';
const ringtonePrefListeners = new Set<(prefs: CallRingtonePrefs) => void>();

// Bundled original ringtones. The same files are also in the Android module
// res/raw folder so the native incoming-call ring can play them.
const RINGTONE_ASSETS: Record<string, number> = {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  gentleChime: require('../../assets/audio/ringtone-gentle-chime.wav'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  classicBell: require('../../assets/audio/ringtones/classic-bell.wav'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  softRomantic: require('../../assets/audio/ringtones/soft-romantic.wav'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  digitalTone: require('../../assets/audio/ringtones/digital-tone.wav'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  elegantBell: require('../../assets/audio/ringtones/elegant-bell.wav'),
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  minimalPulse: require('../../assets/audio/ringtones/minimal-pulse.wav'),
};

export function subscribeCallRingtonePrefs(
  listener: (prefs: CallRingtonePrefs) => void,
): () => void {
  ringtonePrefListeners.add(listener);
  return () => {
    ringtonePrefListeners.delete(listener);
  };
}

export async function loadCallRingtonePrefs(): Promise<CallRingtonePrefs> {
  try {
    const raw = await AsyncStorage.getItem(CALL_RINGTONE_PREFS_KEY);
    if (!raw) return DEFAULT_CALL_RINGTONE_PREFS;
    return normalizeCallRingtonePrefs(JSON.parse(raw));
  } catch {
    return DEFAULT_CALL_RINGTONE_PREFS;
  }
}

export async function saveCallRingtonePrefs(prefs: CallRingtonePrefs): Promise<void> {
  const normalized = normalizeCallRingtonePrefs(prefs);
  await AsyncStorage.setItem(CALL_RINGTONE_PREFS_KEY, JSON.stringify(normalized));
  for (const listener of ringtonePrefListeners) {
    listener(normalized);
  }
}

export function useCallRingtonePrefs(): CallRingtonePrefs {
  const [prefs, setPrefs] = useState<CallRingtonePrefs>(DEFAULT_CALL_RINGTONE_PREFS);
  useEffect(() => {
    let active = true;
    void loadCallRingtonePrefs().then((loaded) => {
      if (active) setPrefs(loaded);
    });
    const unsub = subscribeCallRingtonePrefs((next) => {
      if (active) setPrefs(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);
  return prefs;
}

export async function selectCallRingtone(id: string): Promise<CallRingtonePrefs> {
  const current = await loadCallRingtonePrefs();
  const next = normalizeCallRingtonePrefs({ ...current, selectedRingtoneId: id });
  await saveCallRingtonePrefs(next);
  return next;
}

export async function setCallVibrationEnabled(enabled: boolean): Promise<CallRingtonePrefs> {
  const current = await loadCallRingtonePrefs();
  const next: CallRingtonePrefs = { ...current, vibrationEnabled: Boolean(enabled) };
  await saveCallRingtonePrefs(next);
  return next;
}

/** Audio source for preview and the JS fallback ringer. */
export function resolveRingtonePreviewSource(target: RingtoneTarget): number | { uri: string } {
  if (target.kind === 'custom') {
    return { uri: target.uri };
  }
  return RINGTONE_ASSETS[target.assetKey] ?? RINGTONE_ASSETS.gentleChime;
}

/** Ringtone reference string passed to the native Android incoming-call ringer. */
export function toNativeRingtoneRef(target: RingtoneTarget): string {
  if (target.kind === 'custom') return target.uri;
  return `raw:${target.nativeRawName}`;
}

export type ImportCustomRingtoneResult =
  | { canceled: true }
  | { canceled: false; ringtone: CustomRingtone };

export async function importCustomRingtone(): Promise<ImportCustomRingtoneResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['audio/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || !picked.assets?.[0]?.uri) {
    return { canceled: true };
  }
  const asset = picked.assets[0];
  const fileName = asset.name || 'ringtone';
  let sizeBytes = 0;
  try {
    const info = await FileSystem.getInfoAsync(asset.uri);
    sizeBytes =
      info.exists && typeof info.size === 'number'
        ? info.size
        : typeof asset.size === 'number'
          ? asset.size
          : 0;
  } catch {
    sizeBytes = typeof asset.size === 'number' ? asset.size : 0;
  }
  const validation = validateCustomRingtoneFile({ fileName, sizeBytes });
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  if (!FileSystem.documentDirectory) {
    throw new Error('App storage is not available on this device.');
  }

  const dir = `${FileSystem.documentDirectory}${CUSTOM_RINGTONE_DIR_NAME}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const id = `custom-${Crypto.randomUUID()}`;
  const cleanName = fileName.trim().toLowerCase();
  const ext = cleanName.slice(cleanName.lastIndexOf('.') + 1);
  const destUri = `${dir}${id}.${ext}`;
  await FileSystem.copyAsync({ from: asset.uri, to: destUri });

  const displayName =
    fileName
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim()
      .slice(0, 40) || 'Custom ringtone';

  const ringtone: CustomRingtone = {
    id,
    name: displayName,
    fileName,
    uri: destUri,
    mimeType: typeof asset.mimeType === 'string' ? asset.mimeType : 'audio/*',
    sizeBytes,
    addedAt: new Date().toISOString(),
  };
  const current = await loadCallRingtonePrefs();
  await saveCallRingtonePrefs({
    ...current,
    customRingtones: [...current.customRingtones, ringtone],
    selectedRingtoneId: ringtone.id,
  });
  return { canceled: false, ringtone };
}

export async function renameCustomRingtone(
  customId: string,
  newName: string,
): Promise<CallRingtonePrefs> {
  const current = await loadCallRingtonePrefs();
  const next = renameCustomRingtonePrefs(current, customId, newName);
  await saveCallRingtonePrefs(next);
  return next;
}

export async function deleteCustomRingtone(customId: string): Promise<CallRingtonePrefs> {
  const current = await loadCallRingtonePrefs();
  const target = current.customRingtones.find((r) => r.id === customId);
  const next = removeCustomRingtonePrefs(current, customId);
  await saveCallRingtonePrefs(next);
  if (target?.uri) {
    await FileSystem.deleteAsync(target.uri, { idempotent: true }).catch(() => undefined);
  }
  return next;
}

/** Convenience: current selected ringtone target from prefs. */
export function resolveSelectedRingtoneTarget(prefs: CallRingtonePrefs): RingtoneTarget {
  return resolveRingtoneTarget(prefs, prefs.selectedRingtoneId);
}
