import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type { PaintDocumentData } from '@/components/common/RealPaintStudio';

const GALLERY_DRAWINGS_KEY = 'arya_gallery_drawings_v1';

export interface SavedGalleryDrawing {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  data: PaintDocumentData;
}

export async function loadGalleryDrawings(): Promise<SavedGalleryDrawing[]> {
  try {
    const raw = await AsyncStorage.getItem(GALLERY_DRAWINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedGalleryDrawing =>
        Boolean(item && typeof item.id === 'string' && item.data && Array.isArray(item.data.strokes)),
    );
  } catch {
    return [];
  }
}

export async function saveGalleryDrawing(input: {
  id?: string;
  title?: string;
  data: PaintDocumentData;
}): Promise<SavedGalleryDrawing[]> {
  const existing = await loadGalleryDrawings();
  const nowIso = new Date().toISOString();
  const prev = input.id ? existing.find((d) => d.id === input.id) : undefined;
  const entry: SavedGalleryDrawing = {
    id: prev?.id ?? `gdraw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title?.trim() || prev?.title || `Artwork ${existing.length + 1}`,
    createdAt: prev?.createdAt ?? nowIso,
    updatedAt: nowIso,
    data: input.data,
  };
  const next = [entry, ...existing.filter((d) => d.id !== entry.id)].slice(0, 60);
  await AsyncStorage.setItem(GALLERY_DRAWINGS_KEY, JSON.stringify(next)).catch(() => undefined);

  // Also persist portable JSON snapshot in documentDirectory alongside diary sketches.
  try {
    const dir = `${FileSystem.documentDirectory ?? ''}gallery-drawings/`;
    if (FileSystem.documentDirectory) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      await FileSystem.writeAsStringAsync(`${dir}${entry.id}.json`, JSON.stringify(entry));
    }
  } catch {
    // Non-fatal: AsyncStorage remains authoritative on devices without file dir.
  }

  return next;
}

export async function deleteGalleryDrawing(id: string): Promise<SavedGalleryDrawing[]> {
  const existing = await loadGalleryDrawings();
  const next = existing.filter((d) => d.id !== id);
  await AsyncStorage.setItem(GALLERY_DRAWINGS_KEY, JSON.stringify(next)).catch(() => undefined);
  return next;
}
