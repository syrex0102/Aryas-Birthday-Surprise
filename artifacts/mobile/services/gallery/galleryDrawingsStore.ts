import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type {
  CustomColorPalette,
  CustomStickerCollection,
  PaintDocumentData,
  StudioLayer,
  StudioVersionSnapshot,
} from '@/components/gallery/studio/studioTypes';
import { makeStudioId, normalizePaintDocument } from '@/components/gallery/studio/studioEngine';

const GALLERY_DRAWINGS_KEY = 'arya_gallery_drawings_v1';
const STUDIO_DRAFT_KEY = 'arya_gallery_studio_draft_v2';
const STUDIO_PALETTES_KEY = 'arya_gallery_studio_palettes_v1';
const STUDIO_STICKERS_KEY = 'arya_gallery_studio_stickers_v1';

export interface SavedGalleryDrawing {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  data: PaintDocumentData;
}

export interface StudioRecoveryDraft {
  drawingId?: string;
  title?: string;
  savedAtIso: string;
  data: PaintDocumentData;
}

export async function loadGalleryDrawings(): Promise<SavedGalleryDrawing[]> {
  try {
    const raw = await AsyncStorage.getItem(GALLERY_DRAWINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: SavedGalleryDrawing[] = [];
    for (const item of parsed) {
      if (!item || typeof item.id !== 'string' || !item.data) continue;
      // Preserve both legacy v1 strokes/shapes/stickers and v2 multi-layer documents safely
      const hasContentArray =
        Array.isArray(item.data.strokes) || Array.isArray(item.data.layers);
      if (!hasContentArray) continue;
      valid.push({
        id: item.id,
        title: typeof item.title === 'string' && item.title.trim() ? item.title : 'Untitled Artwork',
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : new Date().toISOString(),
        data: normalizePaintDocument(item.data as PaintDocumentData),
      });
    }
    return valid;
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
  const normalized = normalizePaintDocument(input.data);
  const checkpoint: StudioVersionSnapshot = {
    id: makeStudioId('ver'),
    label: `Saved · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
    savedAtIso: nowIso,
    canvasBg: normalized.canvasBg ?? '#120521',
    layers: normalized.layers ?? [],
  };
  const nextVersions = [checkpoint, ...(normalized.versions ?? prev?.data.versions ?? [])].slice(0, 8);
  const finalData: PaintDocumentData = {
    ...normalized,
    versions: nextVersions,
    // Keep timelapse bounded to protect local storage & 3GB RAM devices
    timelapse: (normalized.timelapse ?? []).slice(-350),
  };

  const entry: SavedGalleryDrawing = {
    id: prev?.id ?? `gdraw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: input.title?.trim() || prev?.title || `Artwork ${existing.length + 1}`,
    createdAt: prev?.createdAt ?? nowIso,
    updatedAt: nowIso,
    data: finalData,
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

export async function saveStudioRecoveryDraft(draft: StudioRecoveryDraft): Promise<void> {
  try {
    const compact: StudioRecoveryDraft = {
      ...draft,
      data: {
        ...normalizePaintDocument(draft.data),
        versions: (draft.data.versions ?? []).slice(0, 4),
        timelapse: (draft.data.timelapse ?? []).slice(-220),
      },
    };
    await AsyncStorage.setItem(STUDIO_DRAFT_KEY, JSON.stringify(compact));
  } catch {
    // Ignore storage quota warning for autosave
  }
}

export async function loadStudioRecoveryDraft(): Promise<StudioRecoveryDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(STUDIO_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudioRecoveryDraft;
    if (!parsed || !parsed.data) return null;
    return {
      ...parsed,
      data: normalizePaintDocument(parsed.data),
    };
  } catch {
    return null;
  }
}

export async function clearStudioRecoveryDraft(): Promise<void> {
  await AsyncStorage.removeItem(STUDIO_DRAFT_KEY).catch(() => undefined);
}

export async function loadStudioPalettes(): Promise<CustomColorPalette[]> {
  try {
    const raw = await AsyncStorage.getItem(STUDIO_PALETTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveStudioPalettes(palettes: CustomColorPalette[]): Promise<void> {
  await AsyncStorage.setItem(STUDIO_PALETTES_KEY, JSON.stringify(palettes.slice(0, 20))).catch(() => undefined);
}

export async function loadCustomStickerCollections(): Promise<CustomStickerCollection[]> {
  try {
    const raw = await AsyncStorage.getItem(STUDIO_STICKERS_KEY);
    if (!raw) {
      return [{ id: 'col-ours', name: 'Our Stickers', items: [] }];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : [{ id: 'col-ours', name: 'Our Stickers', items: [] }];
  } catch {
    return [{ id: 'col-ours', name: 'Our Stickers', items: [] }];
  }
}

export async function saveCustomStickerCollections(collections: CustomStickerCollection[]): Promise<void> {
  await AsyncStorage.setItem(STUDIO_STICKERS_KEY, JSON.stringify(collections.slice(0, 12))).catch(() => undefined);
}

export function buildCustomStickerPathsFromLayer(
  layer: StudioLayer | undefined,
): Array<{ d: string; color: string; width: number; opacity?: number }> {
  if (!layer) return [];
  const paths: Array<{ d: string; color: string; width: number; opacity?: number }> = [];
  for (const s of layer.strokes) {
    if (s.style === 'eraser' || !s.d) continue;
    paths.push({ d: s.d, color: s.color, width: s.width, opacity: s.opacity });
  }
  return paths.slice(0, 80);
}
