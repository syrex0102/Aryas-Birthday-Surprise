/**
 * Persistent storage wrappers for Animated Flower Studio:
 * - Current draft persistence across screen exits/app switches
 * - Gallery saved bouquets (created & received), persisted in AsyncStorage
 *   and backed up in FileSystem.documentDirectory (outside volatile cache)
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import {
  createDefaultBouquetConfig,
  extractSyncedFlowerGifts,
  filterGalleryFlowerGifts,
  mergeFlowerGiftLists,
  sanitizeBouquetConfig,
  sanitizeFlowerGiftRecord,
  type BouquetConfig,
  type FlowerGiftRecord,
  type GalleryBouquetFilter,
} from './flowerBouquetModel.ts';

export {
  extractSyncedFlowerGifts,
  filterGalleryFlowerGifts,
  mergeFlowerGiftLists,
  sanitizeFlowerGiftRecord,
  type GalleryBouquetFilter,
};

export const FLOWER_DRAFT_STORAGE_KEY = 'arya_flower_studio_draft_v1';
export const FLOWER_GALLERY_STORAGE_KEY = 'arya_gallery_flower_gifts_v1';
const MAX_SAVED_BOUQUETS = 80;

export interface FlowerStudioDraft {
  v: 1;
  savedAtIso: string;
  bouquet: BouquetConfig;
}

export async function loadFlowerDraft(): Promise<FlowerStudioDraft> {
  try {
    const raw = await AsyncStorage.getItem(FLOWER_DRAFT_STORAGE_KEY);
    if (!raw) {
      return { v: 1, savedAtIso: new Date().toISOString(), bouquet: createDefaultBouquetConfig() };
    }
    const parsed = JSON.parse(raw) as Partial<FlowerStudioDraft>;
    return {
      v: 1,
      savedAtIso: typeof parsed.savedAtIso === 'string' ? parsed.savedAtIso : new Date().toISOString(),
      bouquet: sanitizeBouquetConfig(parsed.bouquet),
    };
  } catch {
    return { v: 1, savedAtIso: new Date().toISOString(), bouquet: createDefaultBouquetConfig() };
  }
}

export async function saveFlowerDraft(bouquet: BouquetConfig): Promise<void> {
  const draft: FlowerStudioDraft = {
    v: 1,
    savedAtIso: new Date().toISOString(),
    bouquet: sanitizeBouquetConfig(bouquet),
  };
  await AsyncStorage.setItem(FLOWER_DRAFT_STORAGE_KEY, JSON.stringify(draft)).catch(() => undefined);
}

export async function loadLocalFlowerGifts(): Promise<FlowerGiftRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(FLOWER_GALLERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(sanitizeFlowerGiftRecord)
      .filter((x): x is FlowerGiftRecord => x !== null)
      .slice(0, MAX_SAVED_BOUQUETS);
  } catch {
    return [];
  }
}

export async function saveLocalFlowerGifts(list: FlowerGiftRecord[]): Promise<void> {
  const trimmed = list
    .map(sanitizeFlowerGiftRecord)
    .filter((x): x is FlowerGiftRecord => x !== null)
    .slice(0, MAX_SAVED_BOUQUETS);
  await AsyncStorage.setItem(FLOWER_GALLERY_STORAGE_KEY, JSON.stringify(trimmed)).catch(
    () => undefined,
  );
  // Mirror portable snapshot inside persistent documentDirectory outside cache
  try {
    if (FileSystem.documentDirectory) {
      const dir = `${FileSystem.documentDirectory}flower-gifts/`;
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      await FileSystem.writeAsStringAsync(`${dir}bouquets.json`, JSON.stringify(trimmed));
    }
  } catch {
    // Non-fatal fallback: AsyncStorage remains authoritative on device
  }
}
