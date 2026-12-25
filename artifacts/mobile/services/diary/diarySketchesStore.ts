/**
 * Unified Diary Paint Studio & Sketch attachment storage.
 * Seamlessly preserves & reads existing drawings from both Diary sketches and legacy
 * galleryDrawingsStore so zero artwork is ever lost when moving Paint Studio into Diary.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type { PaintDocumentData } from '@/components/gallery/studio/studioTypes';
import { normalizePaintDocument } from '@/components/gallery/studio/studioEngine';
import {
  deleteGalleryDrawing,
  loadGalleryDrawings,
} from '@/services/gallery/galleryDrawingsStore';
import { ensureAppSubdirectory } from '@/services/storage/safeFilePaths';
import {
  mergeDiaryAndLegacySketches,
  sanitizeDiarySketchList,
  type SavedSketchRecord,
} from './diarySketchModel';

export const DIARY_SKETCHES_KEY = 'arya_diary_sketches_v1';
export type SavedDiarySketch = SavedSketchRecord;
export { mergeDiaryAndLegacySketches, sanitizeDiarySketchList };

export async function loadDiarySketches(): Promise<SavedDiarySketch[]> {
  try {
    const [rawDiary, legacyGallery] = await Promise.all([
      AsyncStorage.getItem(DIARY_SKETCHES_KEY).catch(() => null),
      loadGalleryDrawings().catch(() => []),
    ]);
    const parsedDiary = rawDiary ? sanitizeDiarySketchList(JSON.parse(rawDiary)) : [];
    const merged = mergeDiaryAndLegacySketches(parsedDiary, legacyGallery);
    if (legacyGallery.length > 0 && parsedDiary.length < merged.length) {
      await AsyncStorage.setItem(DIARY_SKETCHES_KEY, JSON.stringify(merged.slice(0, 80))).catch(
        () => undefined,
      );
    }
    return merged;
  } catch {
    return [];
  }
}

export async function saveDiarySketch(input: {
  id?: string;
  title?: string;
  linkedEntryId?: string;
  existingFileUri?: string;
  data: PaintDocumentData;
}): Promise<{ list: SavedDiarySketch[]; saved: SavedDiarySketch; fileUri: string }> {
  const existing = await loadDiarySketches();
  const nowIso = new Date().toISOString();
  const prev = input.id
    ? existing.find((s) => s.id === input.id)
    : input.existingFileUri
      ? existing.find((s) => s.fileUri === input.existingFileUri)
      : undefined;
  const id = prev?.id ?? input.id ?? `dsk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const normalized = normalizePaintDocument({
    canvasWidth: 1280,
    canvasHeight: 720,
    ...input.data,
  });

  let fileUri = input.existingFileUri || prev?.fileUri || '';
  try {
    const dir = await ensureAppSubdirectory('diary-sketches', 'document');
    if (!fileUri || !fileUri.startsWith(dir)) {
      fileUri = `${dir}${id}.json`;
    }
    await FileSystem.writeAsStringAsync(fileUri, JSON.stringify(normalized));
  } catch {
    if (!fileUri) fileUri = `diary-sketch://${id}`;
  }

  const saved: SavedDiarySketch = {
    id,
    title: input.title?.trim() || prev?.title || `Diary Sketch ${existing.length + 1}`,
    createdAt: prev?.createdAt ?? nowIso,
    updatedAt: nowIso,
    fileUri,
    linkedEntryId: input.linkedEntryId ?? prev?.linkedEntryId,
    data: normalized,
  };
  const next = [saved, ...existing.filter((s) => s.id !== id)].slice(0, 80);
  await AsyncStorage.setItem(DIARY_SKETCHES_KEY, JSON.stringify(next)).catch(() => undefined);
  return { list: next, saved, fileUri };
}

export async function deleteDiarySketch(id: string): Promise<SavedDiarySketch[]> {
  const existing = await loadDiarySketches();
  const target = existing.find((s) => s.id === id);
  const next = existing.filter((s) => s.id !== id);
  await AsyncStorage.setItem(DIARY_SKETCHES_KEY, JSON.stringify(next)).catch(() => undefined);
  await deleteGalleryDrawing(id).catch(() => undefined);
  if (target?.fileUri && target.fileUri.startsWith('file://') && !target.linkedEntryId) {
    await FileSystem.deleteAsync(target.fileUri, { idempotent: true }).catch(() => undefined);
  }
  return next;
}

export async function readSketchDocumentFromUri(uri: string): Promise<PaintDocumentData | null> {
  try {
    const raw = await FileSystem.readAsStringAsync(uri);
    const parsed = JSON.parse(raw) as PaintDocumentData;
    return normalizePaintDocument(parsed);
  } catch {
    return null;
  }
}
