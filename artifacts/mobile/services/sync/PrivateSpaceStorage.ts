import AsyncStorage from '@react-native-async-storage/async-storage';
import { PrivateVault } from '@/modules/private-vault/src';
import {
  createEmptyPrivateSpaceSnapshot,
  type PrivateSpaceLocalSnapshot,
} from './privateSpaceModel';

const STORAGE_KEY_PREFIX = 'arya-private-space-snapshot-v1:';
const SNAPSHOT_AAD_PREFIX = 'arya-private-space-local-aad-v1:';

let writeQueue: Promise<void> = Promise.resolve();

function buildStorageKey(vaultId: string): string {
  return `${STORAGE_KEY_PREFIX}${vaultId.toLowerCase()}`;
}

function buildSnapshotAad(vaultId: string): string {
  return `${SNAPSHOT_AAD_PREFIX}${vaultId.toLowerCase()}`;
}

export async function loadPrivateSpaceSnapshot(
  vaultId: string,
): Promise<PrivateSpaceLocalSnapshot> {
  await writeQueue.catch(() => undefined);
  const ciphertext = await AsyncStorage.getItem(buildStorageKey(vaultId));
  if (!ciphertext) {
    return createEmptyPrivateSpaceSnapshot();
  }
  try {
    const plaintext = await PrivateVault.decryptText(ciphertext, buildSnapshotAad(vaultId));
    const parsed = JSON.parse(plaintext) as Partial<PrivateSpaceLocalSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyPrivateSpaceSnapshot();
    }
    return {
      version: 1,
      diaryEntries: Array.isArray(parsed.diaryEntries) ? parsed.diaryEntries : [],
      diaryOutboxIds: Array.isArray(parsed.diaryOutboxIds) ? parsed.diaryOutboxIds : [],
      diaryLastSyncAt: typeof parsed.diaryLastSyncAt === 'string' ? parsed.diaryLastSyncAt : null,
      diaryDraft: parsed.diaryDraft ?? null,
      chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
      chatOutboxIds: Array.isArray(parsed.chatOutboxIds) ? parsed.chatOutboxIds : [],
      chatLastSyncAt: typeof parsed.chatLastSyncAt === 'string' ? parsed.chatLastSyncAt : null,
      hideHomePreview: Boolean(parsed.hideHomePreview),
      myDisplayName: typeof parsed.myDisplayName === 'string' ? parsed.myDisplayName : null,
    };
  } catch (error) {
    console.warn('Could not decrypt cached private space snapshot:', error);
    return createEmptyPrivateSpaceSnapshot();
  }
}

export function savePrivateSpaceSnapshot(
  vaultId: string,
  snapshot: PrivateSpaceLocalSnapshot,
): Promise<void> {
  const task = writeQueue
    .catch(() => undefined)
    .then(async () => {
      const plaintext = JSON.stringify(snapshot);
      const ciphertext = await PrivateVault.encryptText(plaintext, buildSnapshotAad(vaultId));
      await AsyncStorage.setItem(buildStorageKey(vaultId), ciphertext);
    });
  writeQueue = task;
  return task;
}

export async function clearPrivateSpaceSnapshot(vaultId: string): Promise<void> {
  await writeQueue.catch(() => undefined);
  await AsyncStorage.removeItem(buildStorageKey(vaultId));
}
