import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import { PrivateVault } from '@/modules/private-vault/src';
import { bytesToBase64 } from '@/services/sync/privateSpaceModel';

export interface VaultLockedItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  encryptedFilePath: string;
  sha256Hex: string;
  createdAt: string;
}

import {
  DEFAULT_SANCTUARY_PREFS,
  PERSONALIZATION_ACCENTS,
  PERSONALIZATION_AVATARS,
  PERSONALIZATION_BACKDROPS,
  type SanctuaryAppPrefs,
} from './sanctuaryPrefsModel';
import { setGameSfxMuted } from '@/services/games/gameSfx';

export type { SanctuaryAppPrefs };
export { DEFAULT_SANCTUARY_PREFS };

const LOCKER_INDEX_KEY = 'arya-private-locker-index-v1:';
const SANCTUARY_PREFS_KEY = 'arya-sanctuary-app-prefs-v1';
const sanctuaryPrefListeners = new Set<(prefs: SanctuaryAppPrefs) => void>();

export function subscribeSanctuaryPrefs(listener: (prefs: SanctuaryAppPrefs) => void): () => void {
  sanctuaryPrefListeners.add(listener);
  return () => {
    sanctuaryPrefListeners.delete(listener);
  };
}

const validAccents = new Set(PERSONALIZATION_ACCENTS.map((a) => a.id));
const validBackdrops = new Set(PERSONALIZATION_BACKDROPS.map((b) => b.id));
const validAvatars = new Set(PERSONALIZATION_AVATARS.map((a) => a.id));

export async function loadSanctuaryPrefs(): Promise<SanctuaryAppPrefs> {
  try {
    const raw = await AsyncStorage.getItem(SANCTUARY_PREFS_KEY);
    if (!raw) return DEFAULT_SANCTUARY_PREFS;
    const parsed = JSON.parse(raw) as Partial<SanctuaryAppPrefs>;
    const soundEffectsEnabled = parsed.soundEffectsEnabled !== false;
    void setGameSfxMuted(!soundEffectsEnabled);
    return {
      reduceMotion: Boolean(parsed.reduceMotion),
      highContrastBorders: Boolean(parsed.highContrastBorders),
      largeTouchTargets: Boolean(parsed.largeTouchTargets),
      hapticsEnabled: parsed.hapticsEnabled !== false,
      hasSeenFirstUseGuide: Boolean(parsed.hasSeenFirstUseGuide),
      avatarPresetId:
        parsed.avatarPresetId && validAvatars.has(parsed.avatarPresetId)
          ? parsed.avatarPresetId
          : DEFAULT_SANCTUARY_PREFS.avatarPresetId,
      accentColorId:
        parsed.accentColorId && validAccents.has(parsed.accentColorId)
          ? parsed.accentColorId
          : DEFAULT_SANCTUARY_PREFS.accentColorId,
      backdropStyle:
        parsed.backdropStyle && validBackdrops.has(parsed.backdropStyle)
          ? parsed.backdropStyle
          : DEFAULT_SANCTUARY_PREFS.backdropStyle,
      visualEffectsEnabled: parsed.visualEffectsEnabled !== false,
      soundEffectsEnabled,
    };
  } catch {
    return DEFAULT_SANCTUARY_PREFS;
  }
}

export async function saveSanctuaryPrefs(prefs: SanctuaryAppPrefs): Promise<void> {
  await AsyncStorage.setItem(SANCTUARY_PREFS_KEY, JSON.stringify(prefs));
  void setGameSfxMuted(!prefs.soundEffectsEnabled);
  for (const listener of sanctuaryPrefListeners) {
    listener(prefs);
  }
}

export function useSanctuaryPrefs(): SanctuaryAppPrefs {
  const [prefs, setPrefs] = useState<SanctuaryAppPrefs>(DEFAULT_SANCTUARY_PREFS);
  useEffect(() => {
    let active = true;
    void loadSanctuaryPrefs().then((loaded) => {
      if (active) setPrefs(loaded);
    });
    const unsub = subscribeSanctuaryPrefs((next) => {
      if (active) setPrefs(next);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);
  return prefs;
}

export async function loadVaultLockerItems(vaultId: string): Promise<VaultLockedItem[]> {
  try {
    const ciphertext = await AsyncStorage.getItem(`${LOCKER_INDEX_KEY}${vaultId.toLowerCase()}`);
    if (!ciphertext) return [];
    const json = await PrivateVault.decryptText(ciphertext, `arya-vault-locker:${vaultId.toLowerCase()}`);
    const list = JSON.parse(json);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveVaultLockerItems(vaultId: string, items: VaultLockedItem[]): Promise<void> {
  const ciphertext = await PrivateVault.encryptText(
    JSON.stringify(items),
    `arya-vault-locker:${vaultId.toLowerCase()}`,
  );
  await AsyncStorage.setItem(`${LOCKER_INDEX_KEY}${vaultId.toLowerCase()}`, ciphertext);
}

export async function lockFileIntoSanctuaryVault(
  vaultId: string,
  sourceUri: string,
  fileName: string,
  mimeType: string,
): Promise<VaultLockedItem> {
  const dir = `${FileSystem.documentDirectory ?? ''}sanctuary-vault/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const base64Data = await FileSystem.readAsStringAsync(sourceUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const ciphertext = await PrivateVault.encryptData(base64Data, `sanctuary-file:${vaultId}:${id}`);
  const sha256Hex = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, ciphertext);
  const encryptedFilePath = `${dir}${id}.enc`;
  await FileSystem.writeAsStringAsync(encryptedFilePath, ciphertext);
  const info = await FileSystem.getInfoAsync(sourceUri);
  const item: VaultLockedItem = {
    id,
    fileName,
    mimeType,
    sizeBytes: info.exists && 'size' in info && typeof info.size === 'number' ? info.size : ciphertext.length,
    encryptedFilePath,
    sha256Hex,
    createdAt: new Date().toISOString(),
  };
  const existing = await loadVaultLockerItems(vaultId);
  await saveVaultLockerItems(vaultId, [item, ...existing]);
  return item;
}

export async function decryptVaultLockerFileToCache(
  vaultId: string,
  item: VaultLockedItem,
): Promise<string> {
  const ciphertext = await FileSystem.readAsStringAsync(item.encryptedFilePath);
  const actualSha = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, ciphertext);
  if (actualSha !== item.sha256Hex) {
    throw new Error('Encrypted vault file failed integrity check.');
  }
  const base64Plain = await PrivateVault.decryptData(ciphertext, `sanctuary-file:${vaultId}:${item.id}`);
  const cacheDir = `${FileSystem.cacheDirectory ?? ''}sanctuary-locker-view/`;
  await FileSystem.makeDirectoryAsync(cacheDir, { intermediates: true });
  const outPath = `${cacheDir}${item.id}-${item.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  await FileSystem.writeAsStringAsync(outPath, base64Plain, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return outPath;
}

export async function removeVaultLockerItem(vaultId: string, item: VaultLockedItem): Promise<void> {
  await FileSystem.deleteAsync(item.encryptedFilePath, { idempotent: true }).catch(() => undefined);
  const existing = await loadVaultLockerItems(vaultId);
  await saveVaultLockerItems(
    vaultId,
    existing.filter((x) => x.id !== item.id),
  );
}

export async function measureSanctuaryStorage(): Promise<{
  privateCacheBytes: number;
  lockerBytes: number;
  diaryMediaBytes: number;
}> {
  const sumDir = async (rel: string, base = FileSystem.documentDirectory ?? '') => {
    const dir = `${base}${rel}`;
    try {
      const info = await FileSystem.getInfoAsync(dir);
      if (!info.exists) return 0;
      const names = await FileSystem.readDirectoryAsync(dir);
      let total = 0;
      for (const n of names) {
        const fInfo = await FileSystem.getInfoAsync(`${dir}${n}`);
        if (fInfo.exists && 'size' in fInfo && typeof fInfo.size === 'number') {
          total += fInfo.size;
        }
      }
      return total;
    } catch {
      return 0;
    }
  };
  const [privateCacheBytes, lockerBytes, diaryMediaBytes, diarySketchBytes] = await Promise.all([
    sumDir('private-vault/', FileSystem.cacheDirectory ?? ''),
    sumDir('sanctuary-vault/'),
    sumDir('diary-media/'),
    sumDir('diary-sketches/'),
  ]);
  return {
    privateCacheBytes,
    lockerBytes,
    diaryMediaBytes: diaryMediaBytes + diarySketchBytes,
  };
}

export async function deriveSanctuaryArchiveKey(
  passphrase: string,
  salt: string,
  version: 1 | 2 = 2,
): Promise<string> {
  if (version === 2) {
    return PrivateVault.derivePassphraseBackupKey(passphrase, salt, 120_000);
  }
  let digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `${salt}:${passphrase}`,
  );
  for (let i = 0; i < 64; i += 1) {
    digest = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      `${digest}:${salt}:${i}`,
    );
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(digest.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return bytesToBase64(bytes);
}
