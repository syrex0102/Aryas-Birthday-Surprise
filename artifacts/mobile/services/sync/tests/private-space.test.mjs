import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildChatAad,
  buildDiaryAad,
  buildProfileAad,
  buildRetryBackoffMs,
  computeUnreadChatCount,
  createConflictCopyFromLocal,
  filterAndGroupDiaryEntries,
  isTransientSyncError,
  mergeChatMessages,
  mergeRemoteDiaryEntries,
  PRIMARY_PERMANENT_DISPLAY_NAME,
  resolveAuthorAttribution,
  resolveOutgoingChatStatus,
  selectIncomingChatNotifications,
  validatePermanentDisplayName,
} from '../privateSpaceModel.ts';

function makeDiary(overrides = {}) {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    authorDeviceId: 'dev-a',
    authorRole: 'primary',
    entryDate: '2026-12-08',
    title: 'Midnight Tea',
    body: 'Written quietly in our diary.',
    mood: 'warm',
    version: 1,
    deletedAt: null,
    createdAt: '2026-12-08T01:00:00.000Z',
    updatedAt: '2026-12-08T01:00:00.000Z',
    syncStatus: 'synced',
    ...overrides,
  };
}

function makeChat(overrides = {}) {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    seq: 10,
    senderDeviceId: 'dev-a',
    senderRole: 'primary',
    clientCreatedAt: '2026-12-08T01:00:00.000Z',
    text: 'Missing you tonight',
    replyToId: null,
    replyToExcerpt: null,
    deliveredTo: {},
    readBy: {},
    deletedAt: null,
    createdAt: '2026-12-08T01:00:00.000Z',
    updatedAt: '2026-12-08T01:00:00.000Z',
    localStatus: 'sent',
    ...overrides,
  };
}

test('diary conflict preservation keeps local queued draft and creates safe fork copy', () => {
  const localQueued = makeDiary({
    version: 1,
    title: 'Local Offline Edit',
    body: 'Kept offline without loss',
    syncStatus: 'pending',
  });
  const remoteNewer = makeDiary({
    version: 2,
    title: 'Partner Remote Edit',
    body: 'Partner wrote something too',
    syncStatus: 'synced',
  });

  const merged = mergeRemoteDiaryEntries([localQueued], [remoteNewer], new Set([localQueued.id]));
  assert.equal(merged.length, 1);
  assert.equal(merged[0].syncStatus, 'conflict');
  assert.equal(merged[0].title, 'Local Offline Edit');

  const fork = createConflictCopyFromLocal(
    localQueued,
    '33333333-3333-4333-8333-333333333333',
    '2026-12-08T02:00:00.000Z',
  );
  assert.equal(fork.version, 0);
  assert.equal(fork.syncStatus, 'pending');
  assert.match(fork.title, /\(Your Copy\)/);

  const visible = filterAndGroupDiaryEntries(
    [
      makeDiary({ id: 'a', entryDate: '2026-12-07', mood: 'warm' }),
      makeDiary({ id: 'b', entryDate: '2026-12-08', mood: 'joyful', deletedAt: '2026-12-08T03:00:00Z' }),
      makeDiary({ id: 'c', entryDate: '2026-12-08', mood: 'joyful', title: 'Cake Time' }),
    ],
    { selectedMonth: '2026-12', query: 'cake' },
  );
  assert.equal(visible.length, 1);
  assert.equal(visible[0].id, 'c');
});

test('chat merge deduplicates optimistic local bubbles, preserves ordering, and resolves truthful ticks', () => {
  const optimistic = makeChat({
    id: 'msg-1',
    seq: null,
    localStatus: 'sending',
  });
  const confirmed = makeChat({
    id: 'msg-1',
    seq: 4,
    deliveredTo: { 'dev-b': '2026-12-08T01:01:00.000Z' },
  });
  const partnerMsg = makeChat({
    id: 'msg-2',
    seq: 5,
    senderDeviceId: 'dev-b',
    senderRole: 'paired',
    clientCreatedAt: '2026-12-08T01:02:00.000Z',
    readBy: {},
  });

  const merged = mergeChatMessages([optimistic], [confirmed, partnerMsg], 'dev-a');
  assert.equal(merged.length, 2);
  assert.equal(merged[0].seq, 4);
  assert.equal(resolveOutgoingChatStatus(merged[0], 'dev-a'), 'delivered');
  assert.equal(computeUnreadChatCount(merged, 'dev-a'), 1);

  const readConfirmed = makeChat({
    ...confirmed,
    readBy: { 'dev-b': '2026-12-08T01:03:00.000Z' },
  });
  assert.equal(resolveOutgoingChatStatus(readConfirmed, 'dev-a'), 'read');
});

test('E2EE AAD builders, author attribution, and backoff stay scoped and honest', () => {
  const aadDiary = buildDiaryAad('V1', 'E1');
  const aadChat = buildChatAad('V1', 'M1');
  const aadProfile = buildProfileAad('V1', 'D1');
  assert.notEqual(aadDiary, aadChat);
  assert.notEqual(aadChat, aadProfile);

  const selfAttr = resolveAuthorAttribution('dev-a', 'primary', {}, 'dev-a');
  assert.equal(selfAttr.isMe, true);
  assert.equal(selfAttr.label, PRIMARY_PERMANENT_DISPLAY_NAME);
  assert.equal(selfAttr.badge, 'You');

  const namedPartner = resolveAuthorAttribution(
    'dev-b',
    'paired',
    { 'dev-b': { deviceId: 'dev-b', role: 'paired', fingerprint: 'ABCD', displayName: 'Arya' } },
    'dev-a',
  );
  assert.equal(namedPartner.label, 'Arya');
  assert.equal(namedPartner.isMe, false);

  assert.equal(buildRetryBackoffMs(0), 1000);
  assert.equal(buildRetryBackoffMs(2), 4000);
  assert.equal(buildRetryBackoffMs(10), 30000);
});

test('chat notifications and unread counts ignore own-phone messages, read rows, system events, and the open conversation', () => {
  const fromPartner = makeChat({ id: 'n1', senderDeviceId: 'dev-b', senderRole: 'paired' });
  const fromOwnPhone = makeChat({ id: 'n2', senderDeviceId: 'dev-c', senderRole: 'primary' });
  const alreadyRead = makeChat({
    id: 'n3',
    senderDeviceId: 'dev-b',
    senderRole: 'paired',
    readBy: { 'dev-a': '2026-12-08T01:05:00.000Z' },
  });
  const systemEvent = makeChat({
    id: 'n4',
    senderDeviceId: 'dev-b',
    senderRole: 'paired',
    messageKind: 'system',
    systemEvent: { systemType: 'reaction', targetMessageId: 'x', emoji: 'ok', action: 'add' },
  });

  const picked = selectIncomingChatNotifications(
    [fromPartner, fromOwnPhone, alreadyRead, systemEvent],
    {
      myDeviceId: 'dev-a',
      myRole: 'primary',
      alreadyNotified: new Set(['n5']),
      conversationOpen: false,
    },
  );
  assert.deepEqual(
    picked.map((m) => m.id),
    ['n1'],
  );

  assert.deepEqual(
    selectIncomingChatNotifications([fromPartner], {
      myDeviceId: 'dev-a',
      myRole: 'primary',
      alreadyNotified: new Set(),
      conversationOpen: true,
    }),
    [],
  );
  assert.deepEqual(
    selectIncomingChatNotifications([fromPartner], {
      myDeviceId: 'dev-a',
      myRole: 'primary',
      alreadyNotified: new Set(['n1']),
      conversationOpen: false,
    }),
    [],
  );

  assert.equal(computeUnreadChatCount([fromPartner, fromOwnPhone], 'dev-a', 'primary'), 1);
  assert.equal(computeUnreadChatCount([fromPartner, fromOwnPhone], 'dev-b', 'paired'), 1);
});

test('permanent display name rules reserve Anup for primary and block paired impersonation', () => {
  const primaryDefault = validatePermanentDisplayName('primary', '');
  assert.deepEqual(primaryDefault, { valid: true, normalized: 'Anup' });

  const primaryRejectOther = validatePermanentDisplayName('primary', 'Arya');
  assert.equal(primaryRejectOther.valid, false);

  const pairedValid = validatePermanentDisplayName('paired', '  Arya  ');
  assert.deepEqual(pairedValid, { valid: true, normalized: 'Arya' });

  for (const reservedAttempt of ['Anup', 'ANUP', 'anup', ' AnUp ', '  anup\t']) {
    const res = validatePermanentDisplayName('paired', reservedAttempt);
    assert.equal(res.valid, false, `Expected paired attempt "${reservedAttempt}" to be rejected`);
  }

  const emptyAttempt = validatePermanentDisplayName('paired', '   ');
  assert.equal(emptyAttempt.valid, false);

  const spoofedPartner = resolveAuthorAttribution(
    'dev-b',
    'paired',
    { 'dev-b': { deviceId: 'dev-b', role: 'paired', fingerprint: 'FFFF', displayName: ' AnUp ' } },
    'dev-a',
  );
  assert.notEqual(spoofedPartner.label.toLowerCase(), 'anup');
});

test('transient sync errors and live author presence helpers classify cleanly', () => {
  assert.equal(isTransientSyncError(new Error('Network request failed')), true);
  assert.equal(isTransientSyncError('Request timed out after 18s'), true);
  assert.equal(isTransientSyncError('Service unavailable (503)'), true);
  assert.equal(isTransientSyncError(new Error('[encryptSignalPayloadForDevices] Invalid key')), false);
  assert.equal(isTransientSyncError(new Error('401 Unauthorized')), false);
  assert.equal(isTransientSyncError(''), false);

  const onlineAttr = resolveAuthorAttribution(
    'dev-b',
    'paired',
    {
      'dev-b': {
        deviceId: 'dev-b',
        role: 'paired',
        fingerprint: 'ABCD',
        displayName: 'Arya',
        isOnline: true,
        liveLastSeenAt: '2026-12-15T09:00:00.000Z',
      },
    },
    'dev-a',
  );
  assert.equal(onlineAttr.label, 'Arya');
  assert.equal(onlineAttr.isMe, false);
});
