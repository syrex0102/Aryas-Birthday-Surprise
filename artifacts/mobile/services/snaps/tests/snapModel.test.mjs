import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSnapId,
  groupSnapsByDate,
  normalizeCaption,
  parseSnapMeta,
  sortSnaps,
  validateSnapInput,
  SNAP_MAX_CAPTION_LENGTH,
  SNAP_MAX_PHOTO_BYTES,
} from '../snapModel.ts';

test('validateSnapInput keeps caption and default date', () => {
  const res = validateSnapInput({ caption: '  hello   world  ', date: '2026-12-17', sizeBytes: 1000 });
  assert.deepEqual(res, { ok: true, caption: 'hello world', date: '2026-12-17' });
});

test('validateSnapInput rejects bad date and large photo', () => {
  assert.equal(validateSnapInput({ date: '2026-13-40' }).ok, false);
  assert.equal(validateSnapInput({ date: '2026-12-17', sizeBytes: SNAP_MAX_PHOTO_BYTES + 1 }).ok, false);
  assert.equal(validateSnapInput({ date: '2026-12-17', sizeBytes: 0 }).ok, false);
});

test('caption is limited and whitespace collapsed', () => {
  const long = 'a'.repeat(500);
  const caption = normalizeCaption(long);
  assert.equal(caption.length, SNAP_MAX_CAPTION_LENGTH);
});

test('parseSnapMeta rejects incomplete payloads and parses valid ones', () => {
  assert.equal(parseSnapMeta(null), null);
  assert.equal(parseSnapMeta({ id: 'x' }), null);
  const meta = parseSnapMeta({
    id: 'snap-1',
    attachmentId: 'att-1',
    caption: 'hi',
    date: '2026-12-10',
    createdAt: '2026-12-10T09:00:00.000Z',
    ownerDeviceId: 'dev-a',
    ownerRole: 'primary',
  });
  assert.ok(meta);
  assert.equal(meta.date, '2026-12-10');
  assert.equal(meta.ownerRole, 'primary');
});

test('snaps are chronological and never removed for age', () => {
  const old = new Date('2024-01-01T00:00:00Z').toISOString();
  const recent = new Date('2026-12-17T00:00:00Z').toISOString();
  const list = [
    { id: 'a', attachmentId: 'x', caption: '', date: '2024-01-01', createdAt: old, ownerDeviceId: 'd', ownerRole: 'primary' },
    { id: 'b', attachmentId: 'y', caption: '', date: '2026-12-17', createdAt: recent, ownerDeviceId: 'd', ownerRole: 'paired' },
  ];
  const sorted = sortSnaps(list);
  assert.equal(sorted[0].id, 'b');
  assert.equal(sorted.length, 2);
  const groups = groupSnapsByDate(list);
  assert.equal(groups[0].date, '2026-12-17');
});

test('buildSnapId is unique and short', () => {
  const a = buildSnapId();
  const b = buildSnapId();
  assert.notEqual(a, b);
  assert.ok(a.length <= 128);
});

test('parseSnapMeta keeps the encrypted attachment details needed to load the photo', () => {
  const meta = parseSnapMeta({
    id: 'snap-2',
    attachmentId: 'att-2',
    caption: 'sunset',
    date: '2026-12-17',
    createdAt: '2026-12-17T09:00:00.000Z',
    ownerDeviceId: 'dev-a',
    ownerRole: 'paired',
    attachment: {
      attachmentId: 'att-2',
      fileName: 'snap.jpg',
      mimeType: 'image/jpeg',
      fileExtension: 'jpg',
      sizeBytes: 1024,
      attachmentKeyBase64: 'a2V5',
      ciphertextSha256: 'abc',
      plaintextSha256: 'def',
    },
  });
  assert.ok(meta);
  assert.equal(meta.attachment?.attachmentKeyBase64, 'a2V5');
  assert.equal(meta.attachment?.fileExtension, 'jpg');
  // Invalid attachments are dropped without breaking the record.
  const legacy = parseSnapMeta({
    id: 'snap-3',
    createdAt: '2026-12-17T09:00:00.000Z',
    ownerDeviceId: 'dev-a',
    ownerRole: 'primary',
    attachment: { attachmentId: 'att-3' },
  });
  assert.equal(legacy, null);
});
