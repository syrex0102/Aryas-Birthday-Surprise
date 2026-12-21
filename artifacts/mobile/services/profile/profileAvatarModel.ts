// Pure model for synced profile photos (Section 12). No React Native imports.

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

export const PROFILE_AVATAR_RECORD_TYPE = 'profile_avatar' as const;

export interface ProfileAvatarPayload {
  attachment: SnapAttachment;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
  ownerRole: 'primary' | 'paired';
  ownerDeviceId: string;
}

export interface ProfileAvatarRecordLike {
  id: string;
  recordType: string;
  ownerDeviceId: string;
  ownerRole: 'primary' | 'paired';
  deletedAt?: string | null;
  updatedAt: string;
  data: Record<string, unknown> | null;
}

export function profileAvatarRecordId(deviceId: string): string {
  return `avatar-${deviceId.toLowerCase()}`;
}

export function buildProfileAvatarPayload(params: {
  attachment: SnapAttachment;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
  ownerDeviceId: string;
  ownerRole: 'primary' | 'paired';
}): ProfileAvatarPayload {
  return {
    attachment: params.attachment,
    fileName: params.fileName,
    mimeType: params.mimeType,
    sizeBytes: params.sizeBytes,
    updatedAt: params.updatedAt,
    ownerDeviceId: params.ownerDeviceId,
    ownerRole: params.ownerRole,
  };
}

function parseAttachment(raw: unknown): SnapAttachment | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.attachmentId !== 'string' || !v.attachmentId) return null;
  if (typeof v.attachmentKeyBase64 !== 'string' || !v.attachmentKeyBase64) return null;
  if (typeof v.ciphertextSha256 !== 'string' || !v.ciphertextSha256) return null;
  return {
    attachmentId: v.attachmentId,
    fileName: typeof v.fileName === 'string' && v.fileName ? v.fileName : 'avatar.jpg',
    mimeType: typeof v.mimeType === 'string' && v.mimeType ? v.mimeType : 'image/jpeg',
    fileExtension:
      typeof v.fileExtension === 'string' && v.fileExtension ? v.fileExtension : 'jpg',
    sizeBytes: typeof v.sizeBytes === 'number' && v.sizeBytes >= 0 ? v.sizeBytes : 0,
    attachmentKeyBase64: v.attachmentKeyBase64,
    ciphertextSha256: v.ciphertextSha256,
    plaintextSha256: typeof v.plaintextSha256 === 'string' ? v.plaintextSha256 : undefined,
  };
}

export function parseProfileAvatarPayload(raw: unknown): ProfileAvatarPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = raw as Record<string, unknown>;
  const attachment = parseAttachment(v.attachment);
  if (!attachment) return null;
  if (typeof v.updatedAt !== 'string' || Number.isNaN(Date.parse(v.updatedAt))) return null;
  if (typeof v.ownerDeviceId !== 'string' || !v.ownerDeviceId) return null;
  const ownerRole = v.ownerRole === 'paired' ? 'paired' : v.ownerRole === 'primary' ? 'primary' : null;
  if (!ownerRole) return null;
  return {
    attachment,
    fileName: typeof v.fileName === 'string' && v.fileName ? v.fileName : attachment.fileName,
    mimeType: typeof v.mimeType === 'string' && v.mimeType ? v.mimeType : attachment.mimeType,
    sizeBytes: typeof v.sizeBytes === 'number' && v.sizeBytes >= 0 ? v.sizeBytes : attachment.sizeBytes,
    updatedAt: v.updatedAt,
    ownerRole,
    ownerDeviceId: v.ownerDeviceId,
  };
}

/** Pick the newest avatar record owned by another linked device. */
export function pickPartnerAvatarRecord(
  records: ProfileAvatarRecordLike[],
  myDeviceId: string | null,
): { recordId: string; ownerDeviceId: string; payload: ProfileAvatarPayload } | null {
  if (!myDeviceId) return null;
  let best: { recordId: string; ownerDeviceId: string; payload: ProfileAvatarPayload } | null = null;
  for (const rec of records) {
    if (rec.recordType !== PROFILE_AVATAR_RECORD_TYPE || rec.deletedAt || !rec.data) continue;
    if (rec.ownerDeviceId.toLowerCase() === myDeviceId.toLowerCase()) continue;
    const payload = parseProfileAvatarPayload(rec.data);
    if (!payload) continue;
    if (!best || Date.parse(payload.updatedAt) > Date.parse(best.payload.updatedAt)) {
      best = { recordId: rec.id, ownerDeviceId: rec.ownerDeviceId, payload };
    }
  }
  return best;
}

/** True when my avatar record is out of date and must be uploaded again. */
export function shouldUploadMyAvatar(params: {
  myDeviceId: string;
  photoUpdatedAt: string | null;
  records: ProfileAvatarRecordLike[];
}): boolean {
  const rec = params.records.find(
    (r) =>
      r.recordType === PROFILE_AVATAR_RECORD_TYPE &&
      r.ownerDeviceId.toLowerCase() === params.myDeviceId.toLowerCase() &&
      !r.deletedAt,
  );
  if (!params.photoUpdatedAt) return Boolean(rec);
  if (!rec || !rec.data) return true;
  const payload = parseProfileAvatarPayload(rec.data);
  return !payload || payload.updatedAt !== params.photoUpdatedAt;
}
