import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildJourneyTimeline,
  createEmptyTwoPersonState,
  extractSharedFeatureCollections,
  mergeByRev,
  resolveSurpriseStatus,
} from '../twoPersonStore.ts';
import { getTracksForMood, MOOD_CATEGORIES } from '../../audio/moodMusic.ts';
import { replayChessHistoryAtPly } from '../../chess/chessHistoryStore.ts';
import {
  evaluateAchievements,
  getDailyChallengeForDate,
} from '../../games/achievementsAndChallenges.ts';
import { createEmptyArcadeStats } from '../../games/gameStatsStore.ts';

test('Journey Timeline merges approved records and NEVER leaks private Diary entries', () => {
  const diaryEntries = [
    {
      id: 'd-priv',
      authorDeviceId: 'dev-a',
      authorRole: 'primary',
      entryDate: '2026-12-20',
      title: 'TOP SECRET PRIVATE',
      body: 'Should never appear on shared timeline',
      mood: 'warm',
      visibility: 'private',
      tags: [],
      voiceNotes: [],
      mediaAttachments: [],
      locationTag: null,
      bookmarked: false,
      comments: [],
      partnerAdditions: [],
      versionHistory: [],
      version: 1,
      syncStatus: 'synced',
      createdAt: '2026-12-20T10:00:00.000Z',
      updatedAt: '2026-12-20T10:00:00.000Z',
    },
    {
      id: 'd-shared',
      authorDeviceId: 'dev-a',
      authorRole: 'primary',
      entryDate: '2026-12-21',
      title: 'Shared Evening Walk',
      body: 'Visible to both partners',
      mood: 'grateful',
      visibility: 'shared',
      tags: [],
      voiceNotes: [],
      mediaAttachments: [],
      locationTag: null,
      bookmarked: false,
      comments: [],
      partnerAdditions: [],
      versionHistory: [],
      version: 1,
      syncStatus: 'synced',
      createdAt: '2026-12-21T10:00:00.000Z',
      updatedAt: '2026-12-21T10:00:00.000Z',
    },
  ];
  const timeline = buildJourneyTimeline({
    milestones: [
      {
        id: 'jm-1',
        title: 'First Coffee',
        caption: 'Met at 5pm',
        dateYmd: '2026-12-18',
        kind: 'milestone',
        authorRole: 'primary',
        rev: 1,
        createdAt: '2026-12-18T12:00:00.000Z',
        updatedAt: '2026-12-18T12:00:00.000Z',
      },
    ],
    diaryEntries,
    scrapbooks: [],
    bucketItems: [],
    galleryMemories: [],
  });
  assert.equal(timeline.some((t) => t.title === 'TOP SECRET PRIVATE'), false);
  assert.equal(timeline.some((t) => t.title === 'Shared Evening Walk'), true);
  assert.equal(timeline[0].dateYmd, '2026-12-21');
});

test('Surprise Box redacts locked payloads and checks trusted timestamp before opening', () => {
  const extracted = extractSharedFeatureCollections(
    [
      {
        recordType: 'open_when',
        id: 'sx-1',
        ownerDeviceId: 'dev-a',
        ownerRole: 'primary',
        timeLocked: true,
        unlockAt: '2027-01-01T00:00:00.000Z',
        updatedAt: '2026-12-25T10:00:00.000Z',
        deletedAt: null,
        data: {
          title: 'New Year Surprise',
          secretBody: 'Hidden secret should be stripped when timeLocked',
          mediaPhotoId: 42,
        },
      },
    ],
    [],
  );
  assert.equal(extracted.surprises[0].secretBody, undefined);
  assert.equal(extracted.surprises[0].mediaPhotoId, null);
  assert.equal(
    resolveSurpriseStatus(extracted.surprises[0], 'paired', Date.parse('2026-12-26T00:00:00Z')),
    'scheduled',
  );
  assert.equal(
    resolveSurpriseStatus(
      { ...extracted.surprises[0], timeLocked: false },
      'paired',
      Date.parse('2027-01-02T00:00:00Z'),
    ),
    'ready',
  );
});

test('Bucket List rev conflict resolution & non-destructive Journey Timeline omission of removed Scrapbook', () => {
  const merged = mergeByRev(
    [{ id: 'bl-1', rev: 1, updatedAt: '2026-12-20T00:00:00Z', val: 'old' }],
    [{ id: 'bl-1', rev: 2, updatedAt: '2026-12-20T00:01:00Z', val: 'new' }],
    new Set(),
  );
  assert.equal(merged[0].val, 'new');
  const timeline = buildJourneyTimeline({
    milestones: [],
    diaryEntries: [],
    scrapbooks: [
      {
        id: 'sb-1',
        title: 'Legacy Page',
        caption: '',
        dateYmd: '2026-12-20',
        coverPhotoId: 7,
        photoIds: [7, 8],
        layout: 'polaroid',
        stickers: [],
        authorRole: 'primary',
        rev: 1,
        createdAt: '2026-12-20T00:00:00Z',
        updatedAt: '2026-12-20T00:00:00Z',
      },
    ],
    bucketItems: [],
    galleryMemories: [],
  });
  assert.equal(timeline.some((t) => t.kind === 'scrapbook'), false);
  assert.equal(createEmptyTwoPersonState().bucketItems.length, 0);
});

test('Mood Music filters real catalog tracks and Chess history replays exact board plies', () => {
  assert.ok(MOOD_CATEGORIES.length >= 4);
  const lateNight = getTracksForMood('late_night');
  assert.ok(lateNight.some((t) => t.id === 'romantic_mashup'));

  const afterTwoPlies = replayChessHistoryAtPly(['e2-e4', 'e7-e5'], 2, 'rapid10');
  assert.equal(afterTwoPlies.turn, 'w');
  assert.equal(afterTwoPlies.board[4][4]?.type, 'p');
  assert.equal(afterTwoPlies.board[3][4]?.type, 'p');
});

test('Achievements compute deterministic unlocks from real stats and Daily Challenge rotates cleanly by UTC day', () => {
  const stats = createEmptyArcadeStats();
  stats.carrom.anup = 5;
  stats.carrom.totalMatches = 5;
  stats.chess.arya = 3;
  stats.chess.totalMatches = 3;
  const res = evaluateAchievements({
    stats,
    tournaments: [],
    milestones: [],
    scrapbooks: [],
    bucketItems: [],
  });
  assert.equal(res.find((a) => a.id === 'carrom_striker')?.unlocked, true);
  assert.equal(res.find((a) => a.id === 'chess_tactician')?.unlocked, true);
  assert.equal(res.find((a) => a.id === 'series_champion')?.unlocked, false);

  const c1 = getDailyChallengeForDate(new Date('2026-12-25T10:00:00Z'));
  const c2 = getDailyChallengeForDate(new Date('2026-12-25T23:59:00Z'));
  assert.equal(c1.id, c2.id);
  assert.equal(c1.dayKey, '2026-12-25');
});
