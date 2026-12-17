import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import {
  normalizeProfilePhoto,
  profilePhotoExtension,
  validateProfilePhotoFile,
  type ProfilePhoto,
} from './profilePhotoModel';

export {
  MAX_PROFILE_PHOTO_BYTES,
  SUPPORTED_PROFILE_PHOTO_EXTENSIONS,
  formatPhotoSize,
  validateProfilePhotoFile,
  type ProfilePhoto,
} from './profilePhotoModel';

const PROFILE_PHOTO_KEY = 'arya-profile-photo-v1';
const PROFILE_PHOTO_DIR_NAME = 'profile-photo';
const listeners = new Set<(photo: ProfilePhoto | null) => void>();

export async function loadProfilePhoto(): Promise<ProfilePhoto | null> {
  try {
    const raw = await AsyncStorage.getItem(PROFILE_PHOTO_KEY);
    if (!raw) return null;
    const photo = normalizeProfilePhoto(JSON.parse(raw));
    if (!photo) return null;
    const info = await FileSystem.getInfoAsync(photo.uri).catch(() => ({ exists: false }) as { exists: boolean });
    if (!info.exists) {
      await AsyncStorage.removeItem(PROFILE_PHOTO_KEY);
      return null;
    }
    return photo;
  } catch {
    return null;
  }
}

async function saveProfilePhoto(photo: ProfilePhoto | null): Promise<void> {
  if (photo) {
    await AsyncStorage.setItem(PROFILE_PHOTO_KEY, JSON.stringify(photo));
  } else {
    await AsyncStorage.removeItem(PROFILE_PHOTO_KEY);
  }
  for (const listener of listeners) {
    listener(photo);
  }
}

export function useProfilePhoto(): ProfilePhoto | null {
  const [photo, setPhoto] = useState<ProfilePhoto | null>(null);
  useEffect(() => {
    let active = true;
    void loadProfilePhoto().then((loaded) => {
      if (active) setPhoto(loaded);
    });
    listeners.add(setPhoto);
    return () => {
      active = false;
      listeners.delete(setPhoto);
    };
  }, []);
  return photo;
}

export type PickProfilePhotoResult =
  | { canceled: true }
  | { canceled: false; photo: ProfilePhoto };

/** Pick an image from the phone, enforce the 20 MB limit, and store an app-private copy. */
export async function pickProfilePhoto(): Promise<PickProfilePhotoResult> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['image/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || !picked.assets?.[0]?.uri) {
    return { canceled: true };
  }
  const asset = picked.assets[0];
  const fileName = asset.name || 'profile-photo.jpg';
  const mimeType = typeof asset.mimeType === 'string' ? asset.mimeType : '';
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
  const validation = validateProfilePhotoFile({ fileName, sizeBytes, mimeType });
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  if (!FileSystem.documentDirectory) {
    throw new Error('App storage is not available on this device.');
  }

  const previous = await loadProfilePhoto();
  const dir = `${FileSystem.documentDirectory}${PROFILE_PHOTO_DIR_NAME}/`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  const ext = profilePhotoExtension(fileName, mimeType);
  const destUri = `${dir}avatar-${Date.now()}.${ext}`;
  await FileSystem.copyAsync({ from: asset.uri, to: destUri });

  const photo: ProfilePhoto = {
    uri: destUri,
    fileName,
    mimeType: mimeType || 'image/jpeg',
    sizeBytes,
    updatedAt: new Date().toISOString(),
  };
  await saveProfilePhoto(photo);
  if (previous?.uri && previous.uri !== destUri) {
    await FileSystem.deleteAsync(previous.uri, { idempotent: true }).catch(() => undefined);
  }
  return { canceled: false, photo };
}

export async function removeProfilePhoto(): Promise<void> {
  const previous = await loadProfilePhoto();
  await saveProfilePhoto(null);
  if (previous?.uri) {
    await FileSystem.deleteAsync(previous.uri, { idempotent: true }).catch(() => undefined);
  }
}
