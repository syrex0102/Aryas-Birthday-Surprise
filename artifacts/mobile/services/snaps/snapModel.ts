// Pure model helpers for Arya Snaps (Section 11).
// Snaps are encrypted shared records (recordType "arya_snap") plus one encrypted
// attachment (the photo). Snap records never expire on their own.

export const SNAP_RECORD_TYPE = 'arya_snap' as const;
export const SNAP_MAX_CAPTION_LENGTH = 200;
// Single attachment upload accepts 5 MB of ciphertext. Keep the plain photo
// under 4 MB so encryption overhead always fits.
export const SNAP_MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export interface SnapAttachment {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  fileExtension: string;
  sizeBytes: number;
  attachmentKeyBase64: string;
  ciphertextSha256: string;
  plaintextSha256?: string;
  width?: number;
  height?: number;
}

export interface SnapMeta {
  id: string;
  attachmentId: string;
  caption: string;
  /** Local calendar date chosen for the snap: YYYY-MM-DD */
  date: string;
  /** ISO timestamp of when the snap was taken/saved */
  createdAt: string;
  ownerDeviceId: string;
  ownerRole: 'primary' | 'paired';
  width?: number;
  height?: number;
  mimeType?: string;
  /** Full encrypted attachment descriptor needed to download and decrypt the photo. */
  attachment?: SnapAttachment | null;
  deletedAt?: string | null;
}

export interface SnapRecord {
  id: string;
  meta: SnapMeta;
  updatedAt: string;
}

export function buildSnapId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `snap-${Date.now().toString(36)}-${rand}`;
}

export function normalizeCaption(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, SNAP_MAX_CAPTION_LENGTH);
}

export function isValidSnapDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export function localDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export type SnapValidationResult =
  | { ok: true; caption: string; date: string }
  | { ok: false; error: string };

export function validateSnapInput(params: {
  caption?: string | null;
  date?: string | null;
  sizeBytes?: number | null;
}): SnapValidationResult {
  const caption = normalizeCaption(params.caption);
  const date = (params.date ?? '').trim() || localDateKey();
  if (!isValidSnapDate(date)) {
    return { ok: false, error: 'Choose a valid date for the snap.' };
  }
  if (typeof params.sizeBytes === 'number') {
    if (params.sizeBytes <= 0) {
      return { ok: false, error: 'The photo is empty.' };
    }
    if (params.sizeBytes > SNAP_MAX_PHOTO_BYTES) {
      return { ok: false, error: 'Photo is too large. Pick a photo under 4 MB.' };
    }
  }
  return { ok: true, caption, date };
}

export function parseSnapAttachment(raw: unknown): SnapAttachment | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.attachmentId !== 'string' || !v.attachmentId) return null;
  if (typeof v.attachmentKeyBase64 !== 'string' || !v.attachmentKeyBase64) return null;
  if (typeof v.ciphertextSha256 !== 'string' || !v.ciphertextSha256) return null;
  if (typeof v.fileName !== 'string' || !v.fileName) return null;
  return {
    attachmentId: v.attachmentId,
    fileName: v.fileName,
    mimeType: typeof v.mimeType === 'string' && v.mimeType ? v.mimeType : 'image/jpeg',
    fileExtension:
      typeof v.fileExtension === 'string' && v.fileExtension ? v.fileExtension : 'jpg',
    sizeBytes: typeof v.sizeBytes === 'number' && v.sizeBytes >= 0 ? v.sizeBytes : 0,
    attachmentKeyBase64: v.attachmentKeyBase64,
    ciphertextSha256: v.ciphertextSha256,
    plaintextSha256: typeof v.plaintextSha256 === 'string' ? v.plaintextSha256 : undefined,
    width: typeof v.width === 'number' ? v.width : undefined,
    height: typeof v.height === 'number' ? v.height : undefined,
  };
}

/** Parse an untrusted decrypted payload into SnapMeta, or null when invalid. */
export function parseSnapMeta(raw: unknown): SnapMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.id !== 'string' || !v.id) return null;
  const attachment = parseSnapAttachment(v.attachment);
  const attachmentId =
    typeof v.attachmentId === 'string' && v.attachmentId
      ? v.attachmentId
      : attachment?.attachmentId ?? '';
  if (!attachmentId) return null;
  if (typeof v.createdAt !== 'string' || Number.isNaN(Date.parse(v.createdAt))) return null;
  if (typeof v.ownerDeviceId !== 'string' || !v.ownerDeviceId) return null;
  const ownerRole = v.ownerRole === 'paired' ? 'paired' : v.ownerRole === 'primary' ? 'primary' : null;
  if (!ownerRole) return null;
  const date =
    typeof v.date === 'string' && isValidSnapDate(v.date)
      ? v.date
      : (() => {
          const d = new Date(v.createdAt);
          return Number.isNaN(d.getTime()) ? null : localDateKey(d);
        })();
  if (!date) return null;
  return {
    id: v.id,
    attachmentId,
    caption: normalizeCaption(typeof v.caption === 'string' ? v.caption : ''),
    date,
    createdAt: v.createdAt,
    ownerDeviceId: v.ownerDeviceId,
    ownerRole,
    width: typeof v.width === 'number' ? v.width : attachment?.width,
    height: typeof v.height === 'number' ? v.height : attachment?.height,
    mimeType:
      typeof v.mimeType === 'string' ? v.mimeType : attachment?.mimeType,
    attachment,
    deletedAt: typeof v.deletedAt === 'string' ? v.deletedAt : null,
  };
}

/**
 * Sort snaps in chronological order: newest first by taken time, then by date.
 * Expired snaps are never removed here; only explicit deletes hide a snap.
 */
export function sortSnaps(records: SnapMeta[]): SnapMeta[] {
  return [...records].sort((a, b) => {
    const ta = Date.parse(a.createdAt) || 0;
    const tb = Date.parse(b.createdAt) || 0;
    if (tb !== ta) return tb - ta;
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
  });
}

export function groupSnapsByDate(records: SnapMeta[]): Array<{ date: string; snaps: SnapMeta[] }> {
  const map = new Map<string, SnapMeta[]>();
  for (const snap of sortSnaps(records)) {
    const list = map.get(snap.date) ?? [];
    list.push(snap);
    map.set(snap.date, list);
  }
  return [...map.entries()]
    .sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : 0))
    .map(([date, snaps]) => ({ date, snaps }));
}
