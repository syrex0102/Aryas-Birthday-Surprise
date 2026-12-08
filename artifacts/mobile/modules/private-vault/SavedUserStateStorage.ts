import AsyncStorage from '@react-native-async-storage/async-storage';
import { PrivateVault } from './src';

export type SavedLikes = { letter: number[]; shayari: number[]; photo: number[] };
export type SavedBookmarks = { letter: number[]; shayari: number[] };
export type SavedUserState = { likes: SavedLikes; bookmarks: SavedBookmarks };

const ENCRYPTED_LIKES_KEY = 'arya-private-vault-liked-items-v1';
const ENCRYPTED_BOOKMARKS_KEY = 'arya-private-vault-bookmarked-items-v1';
const LEGACY_LIKES_KEY = 'arya-birthday-liked-items-v2';
const LEGACY_BOOKMARKS_KEY = 'arya-birthday-bookmarked-items-v1';
const LEGACY_SHARED_KEY = 'arya-birthday-liked-items-v1';
const LIKES_AAD = 'arya-private-vault-saved-likes-v1';
const BOOKMARKS_AAD = 'arya-private-vault-saved-bookmarks-v1';

let loadingState: Promise<SavedUserState> | null = null;
let likesWriteQueue: Promise<void> = Promise.resolve();
let bookmarksWriteQueue: Promise<void> = Promise.resolve();

function parseIds(value: unknown, name: string): number[] {
  if (
    !Array.isArray(value) ||
    !value.every((id) => Number.isSafeInteger(id) && id > 0)
  ) {
    throw new Error(`Saved ${name} are malformed.`);
  }
  return Array.from(new Set(value as number[]));
}

function parseObject(raw: string | null, name: string): Record<string, unknown> {
  if (raw === null) return {};
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(`Saved ${name} are malformed.`);
  }
  return parsed as Record<string, unknown>;
}

function parseLikes(value: Record<string, unknown>): SavedLikes {
  return {
    letter: parseIds(value.letter ?? [], 'likes'),
    shayari: parseIds(value.shayari ?? [], 'likes'),
    photo: parseIds(value.photo ?? [], 'likes'),
  };
}

function parseBookmarks(value: Record<string, unknown>): SavedBookmarks {
  return {
    letter: parseIds(value.letter ?? [], 'bookmarks'),
    shayari: parseIds(value.shayari ?? [], 'bookmarks'),
  };
}

async function loadState(): Promise<SavedUserState> {
  await Promise.all([likesWriteQueue, bookmarksWriteQueue]);
  const values = new Map(await AsyncStorage.multiGet([
    ENCRYPTED_LIKES_KEY,
    ENCRYPTED_BOOKMARKS_KEY,
    LEGACY_LIKES_KEY,
    LEGACY_BOOKMARKS_KEY,
    LEGACY_SHARED_KEY,
  ]));
  const encryptedLikes = values.get(ENCRYPTED_LIKES_KEY);
  const encryptedBookmarks = values.get(ENCRYPTED_BOOKMARKS_KEY);
  const currentLikes = encryptedLikes
    ? {}
    : parseObject(values.get(LEGACY_LIKES_KEY) ?? null, 'likes');
  const currentBookmarks = encryptedBookmarks
    ? {}
    : parseObject(values.get(LEGACY_BOOKMARKS_KEY) ?? null, 'bookmarks');
  const legacyShared = encryptedLikes && encryptedBookmarks
    ? {}
    : parseObject(values.get(LEGACY_SHARED_KEY) ?? null, 'saved items');

  const likes = encryptedLikes
    ? parseLikes(parseObject(await PrivateVault.decryptText(encryptedLikes, LIKES_AAD), 'likes'))
    : parseLikes(
        values.get(LEGACY_LIKES_KEY) !== null
          ? currentLikes
          : { photo: legacyShared.photo ?? [] },
      );
  const bookmarks = encryptedBookmarks
    ? parseBookmarks(parseObject(await PrivateVault.decryptText(encryptedBookmarks, BOOKMARKS_AAD), 'bookmarks'))
    : parseBookmarks(
        values.get(LEGACY_BOOKMARKS_KEY) !== null
          ? currentBookmarks
          : { letter: legacyShared.letter ?? [], shayari: legacyShared.shayari ?? [] },
      );

  if (!encryptedLikes) {
    const ciphertext = await PrivateVault.encryptText(JSON.stringify(likes), LIKES_AAD);
    await AsyncStorage.setItem(ENCRYPTED_LIKES_KEY, ciphertext);
  }
  if (!encryptedBookmarks) {
    const ciphertext = await PrivateVault.encryptText(JSON.stringify(bookmarks), BOOKMARKS_AAD);
    await AsyncStorage.setItem(ENCRYPTED_BOOKMARKS_KEY, ciphertext);
  }

  const plaintextKeys = [
    LEGACY_LIKES_KEY,
    LEGACY_BOOKMARKS_KEY,
    LEGACY_SHARED_KEY,
  ].filter((key) => values.get(key) !== null);
  if (plaintextKeys.length > 0) await AsyncStorage.multiRemove(plaintextKeys);

  return { likes, bookmarks };
}

export function loadSavedUserState(): Promise<SavedUserState> {
  if (!loadingState) {
    loadingState = loadState();
    const currentLoad = loadingState;
    void currentLoad.finally(() => {
      if (loadingState === currentLoad) loadingState = null;
    }).catch(() => undefined);
  }
  return loadingState;
}

function queueEncryptedWrite(
  queue: Promise<void>,
  setQueue: (next: Promise<void>) => void,
  storageKey: string,
  associatedData: string,
  value: object,
) {
  const write = queue.then(async () => {
    const ciphertext = await PrivateVault.encryptText(JSON.stringify(value), associatedData);
    await AsyncStorage.setItem(storageKey, ciphertext);
  });
  setQueue(write.catch(() => undefined));
  return write;
}

export function saveLikes(likes: SavedLikes) {
  return queueEncryptedWrite(
    likesWriteQueue,
    (next) => { likesWriteQueue = next; },
    ENCRYPTED_LIKES_KEY,
    LIKES_AAD,
    likes,
  );
}

export function saveBookmarks(bookmarks: SavedBookmarks) {
  return queueEncryptedWrite(
    bookmarksWriteQueue,
    (next) => { bookmarksWriteQueue = next; },
    ENCRYPTED_BOOKMARKS_KEY,
    BOOKMARKS_AAD,
    bookmarks,
  );
}
