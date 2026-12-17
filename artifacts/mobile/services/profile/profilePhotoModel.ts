// Pure profile-photo model. No React Native imports so node tests can use it.

export const MAX_PROFILE_PHOTO_BYTES = 20 * 1024 * 1024;

export const SUPPORTED_PROFILE_PHOTO_EXTENSIONS = [
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
] as const;

export interface ProfilePhoto {
  uri: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
}

export function isSupportedProfilePhotoFileName(fileName: string): boolean {
  const clean = fileName.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot < 0) return false;
  const ext = clean.slice(dot + 1);
  return (SUPPORTED_PROFILE_PHOTO_EXTENSIONS as readonly string[]).includes(ext);
}

export function isSupportedProfilePhotoMimeType(mimeType?: string | null): boolean {
  if (!mimeType) return false;
  const clean = mimeType.trim().toLowerCase();
  return clean === 'image/jpg' || clean === 'image/jpeg' || clean === 'image/png' ||
    clean === 'image/webp' || clean === 'image/heic' || clean === 'image/heif';
}

/** Validate the picked image file: an image type and no more than 20 MB. */
export function validateProfilePhotoFile(params: {
  fileName: string;
  sizeBytes: number;
  mimeType?: string | null;
}): { ok: true } | { ok: false; error: string } {
  const nameOk = isSupportedProfilePhotoFileName(params.fileName);
  const mimeOk = isSupportedProfilePhotoMimeType(params.mimeType);
  if (!nameOk && !mimeOk) {
    return {
      ok: false,
      error: 'Unsupported file type. Choose a JPG, PNG, WEBP or HEIC image.',
    };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, error: 'The selected photo is empty or unreadable.' };
  }
  if (params.sizeBytes > MAX_PROFILE_PHOTO_BYTES) {
    return { ok: false, error: 'Photo is too large. Choose an image under 20 MB.' };
  }
  return { ok: true };
}

export function formatPhotoSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) return '';
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(0)} KB`;
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function normalizeProfilePhoto(raw: unknown): ProfilePhoto | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec.uri !== 'string' || !rec.uri.trim()) return null;
  return {
    uri: rec.uri,
    fileName: typeof rec.fileName === 'string' && rec.fileName ? rec.fileName : 'profile-photo',
    mimeType: typeof rec.mimeType === 'string' && rec.mimeType ? rec.mimeType : 'image/jpeg',
    sizeBytes:
      typeof rec.sizeBytes === 'number' && Number.isFinite(rec.sizeBytes) && rec.sizeBytes >= 0
        ? rec.sizeBytes
        : 0,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : new Date(0).toISOString(),
  };
}

/** Pick the stored file extension from the file name or MIME type. */
export function profilePhotoExtension(fileName: string, mimeType?: string | null): string {
  const clean = fileName.trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  if (dot >= 0) {
    const ext = clean.slice(dot + 1);
    if ((SUPPORTED_PROFILE_PHOTO_EXTENSIONS as readonly string[]).includes(ext)) return ext;
  }
  const mime = (mimeType ?? '').toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/heic') return 'heic';
  if (mime === 'image/heif') return 'heif';
  return 'jpg';
}
