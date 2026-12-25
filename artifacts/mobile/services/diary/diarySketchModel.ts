/**
 * Pure Diary Sketch & Legacy Gallery Drawing migration helpers (zero native imports).
 */
import type { PaintDocumentData } from '../../components/gallery/studio/studioTypes.ts';
import { normalizePaintDocument } from '../../components/gallery/studio/studioEngine.ts';

export interface SavedSketchRecord {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  fileUri?: string;
  linkedEntryId?: string;
  migratedFromGallery?: boolean;
  data: PaintDocumentData;
}

export function sanitizeDiarySketchList(raw: unknown): SavedSketchRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedSketchRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<SavedSketchRecord>;
    if (typeof r.id !== 'string' || !r.data) continue;
    const hasContent =
      Array.isArray((r.data as PaintDocumentData).strokes) ||
      Array.isArray((r.data as PaintDocumentData).layers);
    if (!hasContent) continue;
    out.push({
      id: r.id,
      title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : 'Diary Sketch',
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
      updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : new Date().toISOString(),
      ...(typeof r.fileUri === 'string' ? { fileUri: r.fileUri } : {}),
      ...(typeof r.linkedEntryId === 'string' ? { linkedEntryId: r.linkedEntryId } : {}),
      ...(r.migratedFromGallery ? { migratedFromGallery: true } : {}),
      data: normalizePaintDocument(r.data as PaintDocumentData),
    });
  }
  return out;
}

export function mergeDiaryAndLegacySketches<T extends { id: string; title: string; createdAt: string; updatedAt: string; data: PaintDocumentData }>(
  diaryList: SavedSketchRecord[],
  legacyGalleryList: T[],
): SavedSketchRecord[] {
  const byId = new Map<string, SavedSketchRecord>();
  for (const item of diaryList) {
    byId.set(item.id, item);
  }
  for (const leg of legacyGalleryList) {
    const existing = byId.get(leg.id);
    if (!existing || Date.parse(leg.updatedAt) > Date.parse(existing.updatedAt)) {
      byId.set(leg.id, {
        ...leg,
        data: normalizePaintDocument(leg.data),
        migratedFromGallery: true,
        ...(existing?.fileUri ? { fileUri: existing.fileUri } : {}),
        ...(existing?.linkedEntryId ? { linkedEntryId: existing.linkedEntryId } : {}),
      });
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );
}
