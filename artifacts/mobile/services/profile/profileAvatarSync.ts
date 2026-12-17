import { useEffect, useSyncExternalStore } from 'react';
import { usePrivateSpace } from '@/context/PrivateSpaceContext';
import { useProfilePhoto } from '@/services/profile/profilePhotoStore';
import {
  PROFILE_AVATAR_RECORD_TYPE,
  buildProfileAvatarPayload,
  pickPartnerAvatarRecord,
  shouldUploadMyAvatar,
} from './profileAvatarModel';
import type { ChatAttachmentMeta } from '@/services/sync/privateSpaceModel';

let partnerAvatarUri: string | null = null;
const listeners = new Set<() => void>();

function setPartnerAvatarUri(uri: string | null) {
  if (uri === partnerAvatarUri) return;
  partnerAvatarUri = uri;
  for (const cb of listeners) cb();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function usePartnerAvatar(): string | null {
  return useSyncExternalStore(subscribe, () => partnerAvatarUri, () => partnerAvatarUri);
}

/**
 * Keeps my encrypted profile photo synced as a profile_avatar shared record
 * and downloads the partner photo for display. Mount once inside the providers.
 */
export function ProfileAvatarSyncCoordinator() {
  const photo = useProfilePhoto();
  const {
    isLoaded,
    identity,
    sharedRecords,
    upsertSharedFeature,
    deleteSharedFeature,
    uploadEncryptedAttachmentFile,
    downloadEncryptedAttachmentFile,
  } = usePrivateSpace();

  const myDeviceId = identity?.deviceId ?? null;
  const myRole = identity?.role === 'primary' || identity?.role === 'paired' ? identity.role : null;

  // Upload my avatar when it changed or when the shared record is missing/stale.
  useEffect(() => {
    if (!isLoaded || !myDeviceId || !myRole) return;
    const photoUpdatedAt = photo?.updatedAt ?? null;
    const needsUpload = shouldUploadMyAvatar({
      myDeviceId,
      photoUpdatedAt,
      records: sharedRecords,
    });
    if (!needsUpload) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!photo) {
          await deleteSharedFeature(PROFILE_AVATAR_RECORD_TYPE, `avatar-${myDeviceId.toLowerCase()}`);
          return;
        }
        const attachment = await uploadEncryptedAttachmentFile({
          localUri: photo.uri,
          fileName: photo.fileName,
          mimeType: photo.mimeType,
          isImage: true,
        });
        if (cancelled) return;
        const payload = buildProfileAvatarPayload({
          attachment: {
            attachmentId: attachment.attachmentId,
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            fileExtension: attachment.fileExtension,
            sizeBytes: attachment.sizeBytes,
            attachmentKeyBase64: attachment.attachmentKeyBase64,
            ciphertextSha256: attachment.ciphertextSha256,
            plaintextSha256: attachment.plaintextSha256,
          },
          fileName: photo.fileName,
          mimeType: photo.mimeType,
          sizeBytes: photo.sizeBytes,
          updatedAt: photo.updatedAt,
          ownerDeviceId: myDeviceId,
          ownerRole: myRole,
        });
        await upsertSharedFeature(
          PROFILE_AVATAR_RECORD_TYPE,
          `avatar-${myDeviceId.toLowerCase()}`,
          payload as unknown as Record<string, unknown>,
        );
      } catch {
        // Keep the local photo; the next sync will try again.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    deleteSharedFeature,
    isLoaded,
    myDeviceId,
    myRole,
    photo,
    sharedRecords,
    uploadEncryptedAttachmentFile,
    upsertSharedFeature,
  ]);

  // Download and decrypt the partner avatar when its record changes.
  const partnerRecord = pickPartnerAvatarRecord(sharedRecords, myDeviceId);
  const partnerAttachmentId = partnerRecord?.payload.attachment.attachmentId ?? null;

  useEffect(() => {
    if (!partnerRecord || !partnerAttachmentId) {
      setPartnerAvatarUri(null);
      return;
    }
    let cancelled = false;
    const att = partnerRecord.payload.attachment;
    const meta: ChatAttachmentMeta = {
      attachmentId: att.attachmentId,
      fileName: att.fileName,
      mimeType: att.mimeType,
      fileExtension: att.fileExtension,
      sizeBytes: att.sizeBytes,
      attachmentKeyBase64: att.attachmentKeyBase64,
      ciphertextSha256: att.ciphertextSha256,
      plaintextSha256: att.plaintextSha256 ?? '',
    };
    void downloadEncryptedAttachmentFile(meta)
      .then((uri) => {
        if (!cancelled) setPartnerAvatarUri(uri);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // The attachment id identifies the encrypted photo content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerAttachmentId, downloadEncryptedAttachmentFile]);

  useEffect(() => {
    if (!identity) setPartnerAvatarUri(null);
  }, [identity]);

  return null;
}
