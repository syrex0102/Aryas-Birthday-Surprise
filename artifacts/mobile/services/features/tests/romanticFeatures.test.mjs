import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildJourneyTimeline,
  extractSharedFeatureCollections,
  removePhotoFromScrapbooks,
  resolveSurpriseStatus,
  sanitizeTwoPersonState,
} from '../twoPersonStore.ts';
import { mergeChatMessages } from '../../sync/privateSpaceModel.ts';
import {
  DEFAULT_EVENT_SOUND_ID,
  DEFAULT_MESSAGE_SOUND_ID,
  NOTIFICATION_SOUND_PRESETS,
  resolveNotificationSoundPreset,
} from '../../notifications/notificationSoundCatalog.ts';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(testDir, '..', '..', '..');

test('Surprise Box and Mystery Envelope preserve wrap/wax metadata and enforce trusted server time locks', () => {
  const futureUnlockIso = new Date(Date.UTC(2027, 1, 14, 18, 0, 0)).toISOString();
  const pastUnlockIso = new Date(Date.UTC(2026, 0, 1, 10, 0, 0)).toISOString();
  const earlyClientMs = Date.UTC(2027, 1, 14, 17, 55, 0);
  const lateTrustedMs = Date.UTC(2027, 1, 14, 18, 5, 0);

  const extracted = extractSharedFeatureCollections(
    [
      {
        id: 'sx-locked',
        recordType: 'open_when',
        ownerDeviceId: 'dev-a',
        ownerRole: 'primary',
        unlockAt: futureUnlockIso,
        timeLocked: true,
        data: {
          title: 'Secret Ring Note',
          description: 'Wait for midnight',
          secretBody: 'SHOULD BE STRIPPED WHEN TIME LOCKED',
          mediaPhotoId: 20,
          wrapStyle: 'starlight-gold',
          rev: 1,
          createdAt: pastUnlockIso,
        },
        deletedAt: null,
        createdAt: pastUnlockIso,
        updatedAt: pastUnlockIso,
      },
      {
        id: 'env-unlocked',
        recordType: 'open_when',
        ownerDeviceId: 'dev-a',
        ownerRole: 'primary',
        unlockAt: pastUnlockIso,
        timeLocked: false,
        data: {
          title: 'Sealed Cafe Memory',
          secretBody: 'Meet me at our table.',
          waxColor: 'plum',
          mediaPhotoId: 21,
          rev: 2,
          createdAt: pastUnlockIso,
        },
        deletedAt: null,
        createdAt: pastUnlockIso,
        updatedAt: pastUnlockIso,
      },
    ],
    [],
  );

  assert.equal(extracted.surprises.length, 1);
  assert.equal(extracted.surprises[0].wrapStyle, 'starlight-gold');
  assert.equal(extracted.surprises[0].secretBody, undefined);
  assert.equal(extracted.surprises[0].mediaPhotoId, null);
  assert.equal(resolveSurpriseStatus(extracted.surprises[0], 'paired', earlyClientMs), 'scheduled');

  assert.equal(extracted.mysteryEnvelopes.length, 1);
  assert.equal(extracted.mysteryEnvelopes[0].waxColor, 'plum');
  assert.equal(extracted.mysteryEnvelopes[0].secretBody, 'Meet me at our table.');
  assert.equal(resolveSurpriseStatus(extracted.mysteryEnvelopes[0], 'paired', lateTrustedMs), 'ready');

  // Clock manipulation check: client cannot open future unlockAt even if timeLocked wasn't set locally
  assert.equal(
    resolveSurpriseStatus(
      {
        toRole: 'paired',
        unlockAtIso: futureUnlockIso,
        openedAtIso: null,
        withdrawnAtIso: null,
        timeLocked: false,
      },
      'paired',
      earlyClientMs,
    ),
    'scheduled',
  );
});

test('Constellation stars and Scrapbook pages isolate private items and include shared chapters in Journey Timeline', () => {
  const extracted = extractSharedFeatureCollections(
    [
      {
        id: 'cs-shared',
        recordType: 'constellation_star',
        ownerDeviceId: 'dev-a',
        ownerRole: 'primary',
        unlockAt: null,
        timeLocked: false,
        data: {
          id: 'cs-shared',
          title: 'First Coffee Date',
          note: 'Window table in the rain',
          dateYmd: '2026-12-20',
          xPct: 0.42,
          yPct: 0.62,
          brightness: 'north',
          tint: '#F5D28A',
          visibility: 'shared',
          connectedToIds: [],
          authorRole: 'primary',
          rev: 1,
          createdAt: '2026-12-20T10:00:00.000Z',
          updatedAt: '2026-12-20T10:00:00.000Z',
        },
        deletedAt: null,
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-20T10:00:00.000Z',
      },
      {
        id: 'cs-private-leak-guard',
        recordType: 'constellation_star',
        ownerDeviceId: 'dev-a',
        ownerRole: 'primary',
        unlockAt: null,
        timeLocked: false,
        data: {
          id: 'cs-private-leak-guard',
          title: 'Private Surprise Plan',
          visibility: 'private',
        },
        deletedAt: null,
        createdAt: '2026-12-21T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
      },
    ],
    [],
  );

  assert.equal(extracted.constellationStars.length, 1);
  assert.equal(extracted.constellationStars[0].title, 'First Coffee Date');

  const timeline = buildJourneyTimeline({
    milestones: [],
    diaryEntries: [],
    bucketItems: [],
    galleryMemories: [],
    scrapbooks: [
      {
        id: 'sb-1',
        title: 'Polaroid Afternoon',
        caption: 'Smiling together',
        dateYmd: '2026-12-24',
        coverPhotoId: 20,
        photoIds: [20, 21],
        layout: 'polaroid',
        stickers: ['♡'],
        visibility: 'shared',
        authorRole: 'primary',
        rev: 1,
        createdAt: '2026-12-24T12:00:00.000Z',
        updatedAt: '2026-12-24T12:00:00.000Z',
      },
      {
        id: 'sb-secret',
        title: 'Secret Personal Note',
        caption: 'Do not show partner',
        dateYmd: '2026-12-25',
        coverPhotoId: 22,
        photoIds: [22],
        layout: 'editorial',
        stickers: [],
        visibility: 'private',
        authorRole: 'primary',
        rev: 1,
        createdAt: '2026-12-25T12:00:00.000Z',
        updatedAt: '2026-12-25T12:00:00.000Z',
      },
    ],
    filter: 'all',
  });

  assert.equal(timeline.length, 1);
  assert.equal(timeline[0].kind, 'scrapbook');
  assert.equal(timeline[0].title, 'Polaroid Afternoon');

  const sanitized = sanitizeTwoPersonState({ scrapbooks: [] });
  assert.deepEqual(sanitized.constellationStars, []);
  assert.deepEqual(sanitized.mysteryEnvelopes, []);

  const cleaned = removePhotoFromScrapbooks(
    [
      {
        id: 'sb-keep',
        title: 'Keep Page',
        caption: '',
        dateYmd: '2026-12-24',
        coverPhotoId: 20,
        photoIds: [20, 21],
        layout: 'grid',
        stickers: [],
        authorRole: 'primary',
        rev: 1,
        createdAt: '2026-12-24T12:00:00.000Z',
        updatedAt: '2026-12-24T12:00:00.000Z',
      },
    ],
    20,
  );
  assert.deepEqual(cleaned[0].photoIds, [21]);
  assert.equal(cleaned[0].coverPhotoId, null);
});

test('Messenger love reactions enforce single active emoji per user across sync retries and keep effects untouched', () => {
  const baseMsg = {
    id: 'm1',
    seq: 1,
    senderDeviceId: 'dev-a',
    senderRole: 'primary',
    clientCreatedAt: '2026-12-31T10:00:00.000Z',
    text: 'I love you forever',
    effect: 'anniversary',
    replyToId: null,
    replyToExcerpt: null,
    deliveredTo: {},
    readBy: {},
    deletedAt: null,
    createdAt: '2026-12-31T10:00:00.000Z',
    updatedAt: '2026-12-31T10:00:00.000Z',
    localStatus: 'sent',
  };

  const react1 = {
    ...baseMsg,
    id: 'r1',
    seq: 2,
    senderDeviceId: 'dev-b',
    senderRole: 'paired',
    messageKind: 'system',
    text: '',
    systemEvent: { systemType: 'reaction', targetMessageId: 'm1', emoji: '❤️', action: 'add' },
  };
  const reactChange = {
    ...baseMsg,
    id: 'r2',
    seq: 3,
    senderDeviceId: 'dev-b',
    senderRole: 'paired',
    messageKind: 'system',
    text: '',
    systemEvent: { systemType: 'reaction', targetMessageId: 'm1', emoji: '🥰', action: 'add' },
  };
  const duplicateRetry = { ...reactChange };

  const folded = mergeChatMessages([], [baseMsg, react1, reactChange, duplicateRetry], 'dev-a');
  const m1 = folded.find((m) => m.id === 'm1');
  assert.equal(m1.text, 'I love you forever');
  assert.equal(m1.effect, 'anniversary');
  assert.deepEqual(m1.reactions, { '🥰': ['dev-b'] });
});

test('Notification sound catalog uses unique immutable Android channels backed by bundled res/raw assets', () => {
  const resRawDir = path.join(mobileRoot, 'modules', 'aaru-audio-system', 'android', 'src', 'main', 'res', 'raw');
  const msgChannels = new Set();
  const evtChannels = new Set();

  for (const preset of NOTIFICATION_SOUND_PRESETS) {
    assert.equal(msgChannels.has(preset.messageChannelId), false, `Duplicate message channel ${preset.messageChannelId}`);
    assert.equal(evtChannels.has(preset.eventChannelId), false, `Duplicate event channel ${preset.eventChannelId}`);
    msgChannels.add(preset.messageChannelId);
    evtChannels.add(preset.eventChannelId);
    if (preset.androidRawSound && preset.androidRawSound !== 'default') {
      const wavPath = path.join(resRawDir, `${preset.androidRawSound}.wav`);
      assert.equal(fs.existsSync(wavPath), true, `Missing Android res/raw file ${wavPath}`);
    }
  }

  assert.equal(resolveNotificationSoundPreset(undefined).id, DEFAULT_MESSAGE_SOUND_ID);
  assert.equal(resolveNotificationSoundPreset('unknown-sound').id, DEFAULT_MESSAGE_SOUND_ID);
  assert.equal(resolveNotificationSoundPreset(DEFAULT_EVENT_SOUND_ID).id, DEFAULT_EVENT_SOUND_ID);
});
