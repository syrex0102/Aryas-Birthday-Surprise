import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_PROFILE_PHOTO_BYTES,
  formatPhotoSize,
  normalizeProfilePhoto,
  profilePhotoExtension,
  validateProfilePhotoFile,
} from '../profilePhotoModel.ts';
import {
  buildProfileAvatarPayload,
  parseProfileAvatarPayload,
  pickPartnerAvatarRecord,
  profileAvatarRecordId,
  shouldUploadMyAvatar,
} from '../profileAvatarModel.ts';

const sampleAttachment = {
  attachmentId: 'att-avatar-1',
  fileName: 'avatar.jpg',
  mimeType: 'image/jpeg',
  fileExtension: 'jpg',
  sizeBytes: 2048,
  attachmentKeyBase64: 'a2V5',
  ciphertextSha256: 'aaa',
  plaintextSha256: 'bbb',
};

function avatarRecord(deviceId, role, updatedAt, attachmentId = 'att-avatar-1') {
  return {
    id: profileAvatarRecordId(deviceId),
    recordType: 'profile_avatar',
    ownerDeviceId: deviceId,
    ownerRole: role,
    deletedAt: null,
    updatedAt,
    data: buildProfileAvatarPayload({
      attachment: { ...sampleAttachment, attachmentId },
      fileName: 'avatar.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 2048,
      updatedAt,
      ownerDeviceId: deviceId,
      ownerRole: role,
    }),
  };
}

test('profile photo limit is 20 MB', () => {
  assert.equal(MAX_PROFILE_PHOTO_BYTES, 20 * 1024 * 1024);
});

test('profile photo validation accepts images up to 20 MB and rejects larger or non-image files', () => {
  assert.deepEqual(
    validateProfilePhotoFile({ fileName: 'me.jpg', sizeBytes: 2 * 1024 * 1024, mimeType: 'image/jpeg' }),
    { ok: true },
  );
  // Exactly 20 MB is allowed.
  assert.deepEqual(
    validateProfilePhotoFile({ fileName: 'me.png', sizeBytes: 20 * 1024 * 1024, mimeType: 'image/png' }),
    { ok: true },
  );
  // 20 MB + 1 byte is rejected.
  const over = validateProfilePhotoFile({
    fileName: 'me.jpg',
    sizeBytes: 20 * 1024 * 1024 + 1,
    mimeType: 'image/jpeg',
  });
  assert.equal(over.ok, false);
  assert.match(over.error, /20 MB/);

  // Supported formats.
  for (const name of ['a.jpeg', 'a.webp', 'a.heic', 'a.heif']) {
    assert.equal(validateProfilePhotoFile({ fileName: name, sizeBytes: 100 }).ok, true, name);
  }
  // Wrong type and empty files.
  assert.equal(
    validateProfilePhotoFile({ fileName: 'doc.pdf', sizeBytes: 100, mimeType: 'application/pdf' }).ok,
    false,
  );
  assert.equal(
    validateProfilePhotoFile({ fileName: 'me.jpg', sizeBytes: 0, mimeType: 'image/jpeg' }).ok,
    false,
  );
});

test('profile photo helpers normalize data and pick file extensions', () => {
  assert.equal(profilePhotoExtension('me.PNG', 'image/png'), 'png');
  assert.equal(profilePhotoExtension('noext', 'image/webp'), 'webp');
  assert.equal(profilePhotoExtension('noext', ''), 'jpg');
  assert.equal(normalizeProfilePhoto(null), null);
  assert.equal(normalizeProfilePhoto({ fileName: 'x.jpg' }), null);

  const photo = normalizeProfilePhoto({
    uri: 'file:///data/profile-photo/avatar-1.jpg',
    fileName: 'me.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1234,
    updatedAt: '2026-12-17T00:00:00.000Z',
  });
  assert.equal(photo?.uri, 'file:///data/profile-photo/avatar-1.jpg');
  assert.equal(formatPhotoSize(1234), '1 KB');
  assert.equal(formatPhotoSize(2 * 1024 * 1024), '2.0 MB');
});

test('profile avatar model picks the newest partner avatar and ignores my own record', () => {
  const mine = avatarRecord('dev-me', 'primary', '2026-12-17T10:00:00.000Z', 'att-mine');
  const oldPartner = avatarRecord('dev-p', 'paired', '2026-12-16T10:00:00.000Z', 'att-old');
  const newPartner = avatarRecord('dev-p', 'paired', '2026-12-17T11:00:00.000Z', 'att-new');
  const picked = pickPartnerAvatarRecord([mine, oldPartner, newPartner], 'dev-me');
  assert.equal(picked?.payload.attachment.attachmentId, 'att-new');
  assert.equal(pickPartnerAvatarRecord([mine], 'dev-me'), null);
  assert.equal(pickPartnerAvatarRecord([oldPartner], null), null);
});

test('profile avatar model validates payloads and detects stale own records', () => {
  assert.equal(parseProfileAvatarPayload(null), null);
  assert.equal(parseProfileAvatarPayload({ attachment: {}, updatedAt: 'x' }), null);
  const payload = parseProfileAvatarPayload({
    attachment: sampleAttachment,
    updatedAt: '2026-12-17T10:00:00.000Z',
    ownerDeviceId: 'dev-me',
    ownerRole: 'primary',
  });
  assert.equal(payload?.attachment.attachmentId, 'att-avatar-1');

  const rec = avatarRecord('dev-me', 'primary', '2026-12-17T10:00:00.000Z');
  assert.equal(
    shouldUploadMyAvatar({ myDeviceId: 'dev-me', photoUpdatedAt: '2026-12-17T10:00:00.000Z', records: [rec] }),
    false,
  );
  assert.equal(
    shouldUploadMyAvatar({ myDeviceId: 'dev-me', photoUpdatedAt: '2026-12-17T12:00:00.000Z', records: [rec] }),
    true,
  );
  assert.equal(shouldUploadMyAvatar({ myDeviceId: 'dev-me', photoUpdatedAt: null, records: [rec] }), true);
  assert.equal(
    shouldUploadMyAvatar({ myDeviceId: 'dev-me', photoUpdatedAt: null, records: [] }),
    false,
  );
});
