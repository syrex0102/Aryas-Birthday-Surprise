import test from 'node:test';
import assert from 'node:assert/strict';

import {
  extractDistinctMessageDates,
  filterMessagesLocally,
  isCapsuleUnlockedForViewer,
  parseFormattedSegments,
} from '../MessengerHelpers.ts';
import { sanitizeDraftAttachments } from '../../../services/sync/privateSpaceModel.ts';

test('rich formatter parses bold, italic, strike, code, and https links safely', () => {
  const segs = parseFormattedSegments('Hi **Arya**, _miss you_ ~~soon~~ `code` https://example.com');
  const types = segs.filter((s) => s.type !== 'text').map((s) => `${s.type}:${s.value}`);
  assert.deepEqual(types, [
    'bold:Arya',
    'italic:miss you',
    'strike:soon',
    'code:code',
    'link:https://example.com',
  ]);
});

test('time capsule remains locked for recipient until unlockAt timestamp passes', () => {
  const unlockIso = '2027-01-01T00:00:00.000Z';
  const before = Date.parse('2026-12-31T23:59:59.000Z');
  const after = Date.parse('2027-01-01T00:00:00.000Z');
  assert.equal(isCapsuleUnlockedForViewer(unlockIso, false, before), false);
  assert.equal(isCapsuleUnlockedForViewer(unlockIso, false, after), true);
  assert.equal(isCapsuleUnlockedForViewer(unlockIso, true, before), true);
});

test('local search filters support media, voice, files, links, pinned, saved, and dates without cloud index', () => {
  const msgs = [
    {
      id: '1',
      seq: 1,
      senderDeviceId: 'd1',
      senderRole: 'primary',
      clientCreatedAt: '2026-12-08T10:00:00.000Z',
      text: 'See https://arya.love',
      replyToId: null,
      replyToExcerpt: null,
      pinnedAt: '2026-12-08T10:05:00.000Z',
      deliveredTo: {},
      readBy: {},
      deletedAt: null,
      createdAt: '2026-12-08T10:00:00.000Z',
      updatedAt: '2026-12-08T10:00:00.000Z',
      localStatus: 'sent',
    },
    {
      id: '2',
      seq: 2,
      senderDeviceId: 'd2',
      senderRole: 'paired',
      clientCreatedAt: '2026-12-09T11:00:00.000Z',
      messageKind: 'voice',
      text: '',
      attachment: {
        attachmentId: 'a2',
        fileName: 'voice-note.m4a',
        mimeType: 'audio/m4a',
        fileExtension: 'm4a',
        sizeBytes: 1000,
        attachmentKeyBase64: 'k',
        ciphertextSha256: 'c',
        plaintextSha256: 'p',
      },
      replyToId: null,
      replyToExcerpt: null,
      deliveredTo: {},
      readBy: {},
      deletedAt: null,
      createdAt: '2026-12-09T11:00:00.000Z',
      updatedAt: '2026-12-09T11:00:00.000Z',
      localStatus: 'sent',
    },
  ];

  assert.equal(filterMessagesLocally(msgs, { filterKind: 'links' }).length, 1);
  assert.equal(filterMessagesLocally(msgs, { filterKind: 'voice' }).length, 1);
  assert.equal(filterMessagesLocally(msgs, { filterKind: 'pinned' }).length, 1);
  assert.equal(filterMessagesLocally(msgs, { filterKind: 'saved', savedIds: new Set(['2']) }).length, 1);
  assert.equal(filterMessagesLocally(msgs, { dateYmd: '2026-12-09' }).length, 1);
  assert.deepEqual(extractDistinctMessageDates(msgs), ['2026-12-09', '2026-12-08']);
});

test('sanitizeDraftAttachments filters corrupt draft items and preserves valid staged files', () => {
  const valid = {
    id: 'att-1',
    uri: 'file:///cache/photo.jpg',
    fileName: 'photo.jpg',
    mimeType: 'image/jpeg',
    isImage: true,
    messageKind: 'media',
  };
  const result = sanitizeDraftAttachments([
    valid,
    null,
    { id: 'broken-only' },
    { id: 'no-uri', fileName: 'x.txt', mimeType: 'text/plain' },
  ]);
  assert.deepEqual(result, [valid]);
  assert.deepEqual(sanitizeDraftAttachments('not-an-array'), []);
});
