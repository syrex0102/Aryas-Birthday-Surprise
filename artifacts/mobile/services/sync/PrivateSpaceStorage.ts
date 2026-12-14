import AsyncStorage from '@react-native-async-storage/async-storage';
import { PrivateVault } from '@/modules/private-vault/src';
import {
  createEmptyPrivateSpaceSnapshot,
  sanitizeDraftAttachments,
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
      version: 2,
      diaryEntries: Array.isArray(parsed.diaryEntries) ? parsed.diaryEntries : [],
      diaryOutboxIds: Array.isArray(parsed.diaryOutboxIds) ? parsed.diaryOutboxIds : [],
      diaryLastSyncAt: typeof parsed.diaryLastSyncAt === 'string' ? parsed.diaryLastSyncAt : null,
      diaryDraft: parsed.diaryDraft ?? null,
      chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
      chatOutboxIds: Array.isArray(parsed.chatOutboxIds) ? parsed.chatOutboxIds : [],
      chatLastSyncAt: typeof parsed.chatLastSyncAt === 'string' ? parsed.chatLastSyncAt : null,
      chatDraft: typeof parsed.chatDraft === 'string' ? parsed.chatDraft : '',
      chatDraftAttachments: sanitizeDraftAttachments(parsed.chatDraftAttachments),
      conversationMuted: Boolean(parsed.conversationMuted),
      conversationPinned: parsed.conversationPinned !== false,
      conversationArchived: Boolean(parsed.conversationArchived),
      notificationPrivacyMode:
        parsed.notificationPrivacyMode === 'sender_only' || parsed.notificationPrivacyMode === 'preview'
          ? parsed.notificationPrivacyMode
          : 'generic',
      hideHomePreview: Boolean(parsed.hideHomePreview),
      myDisplayName: typeof parsed.myDisplayName === 'string' ? parsed.myDisplayName : null,
      myPermanentNameLocked: Boolean(parsed.myPermanentNameLocked),
      savedMessageIds: Array.isArray(parsed.savedMessageIds)
        ? parsed.savedMessageIds.filter((item): item is string => typeof item === 'string')
        : [],
      chatWallpaperId:
        typeof parsed.chatWallpaperId === 'string' && parsed.chatWallpaperId.trim().length > 0
          ? parsed.chatWallpaperId
          : 'midnight-velvet',
      customWallpaperUri:
        typeof parsed.customWallpaperUri === 'string' ? parsed.customWallpaperUri : null,
      notificationSoundId:
        typeof parsed.notificationSoundId === 'string' && parsed.notificationSoundId.trim().length > 0
          ? parsed.notificationSoundId
          : 'chime-soft',
      sendConfirmationEnabled: Boolean(parsed.sendConfirmationEnabled),
      presenceVisible: parsed.presenceVisible !== false,
      readReceiptsEnabled: parsed.readReceiptsEnabled !== false,
      quietHours:
        parsed.quietHours &&
        typeof parsed.quietHours === 'object' &&
        typeof parsed.quietHours.startHour === 'number' &&
        typeof parsed.quietHours.endHour === 'number'
          ? {
              enabled: Boolean(parsed.quietHours.enabled),
              startHour: parsed.quietHours.startHour,
              endHour: parsed.quietHours.endHour,
            }
          : { enabled: false, startHour: 23, endHour: 7 },
      momentsHidden: Boolean(parsed.momentsHidden),
      personalStickers: Array.isArray(parsed.personalStickers)
        ? parsed.personalStickers.filter(
            (item): item is { id: string; uri: string; createdAt: string } =>
              Boolean(
                item &&
                  typeof item.id === 'string' &&
                  typeof item.uri === 'string' &&
                  typeof item.createdAt === 'string',
              ),
          )
        : [],
      verifiedSafetyNumbers:
        parsed.verifiedSafetyNumbers && typeof parsed.verifiedSafetyNumbers === 'object'
          ? parsed.verifiedSafetyNumbers
          : {},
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
