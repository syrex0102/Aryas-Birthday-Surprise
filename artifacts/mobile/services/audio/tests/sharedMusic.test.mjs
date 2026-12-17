import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildMusicPlaybackPayload,
  buildMusicPlaylistPayload,
  mergeSharedPlaylists,
  parseMusicPlaybackPayload,
  parseMusicPlaylistPayload,
  pickPartnerPlayback,
} from '../sharedMusicModel.ts';

test('shared playback payload round-trips and picks the newest partner record', () => {
  const mine = {
    id: 'now-playing',
    recordType: 'music_playback',
    ownerDeviceId: 'dev-me',
    ownerRole: 'primary',
    deletedAt: null,
    updatedAt: '2026-12-17T10:00:00.000Z',
    data: buildMusicPlaybackPayload({
      trackId: 'sab-tere',
      trackTitle: 'Sab Tere',
      isPlaying: true,
      positionSec: 10,
      senderName: 'Anup',
      senderRole: 'primary',
      senderDeviceId: 'dev-me',
      updatedAtIso: '2026-12-17T10:00:00.000Z',
    }),
  };
  const partnerOld = {
    id: 'now-playing',
    recordType: 'music_playback',
    ownerDeviceId: 'dev-p',
    ownerRole: 'paired',
    deletedAt: null,
    updatedAt: '2026-12-17T09:00:00.000Z',
    data: buildMusicPlaybackPayload({
      trackId: 'sab-tere',
      trackTitle: 'Sab Tere',
      isPlaying: false,
      positionSec: 0,
      senderName: 'Arya',
      senderRole: 'paired',
      senderDeviceId: 'dev-p',
      updatedAtIso: '2026-12-17T09:00:00.000Z',
    }),
  };
  const partnerNew = {
    ...partnerOld,
    updatedAt: '2026-12-17T11:00:00.000Z',
    data: {
      ...partnerOld.data,
      trackId: 'aakhri_saans_ho',
      isPlaying: true,
      positionSec: 42,
      updatedAtIso: '2026-12-17T11:00:00.000Z',
    },
  };
  const picked = pickPartnerPlayback([mine, partnerOld, partnerNew], 'dev-me');
  assert.equal(picked?.trackId, 'aakhri_saans_ho');
  assert.equal(picked?.positionSec, 42);
  assert.equal(picked?.isPlaying, true);
  assert.equal(pickPartnerPlayback([mine], 'dev-me'), null);
  assert.equal(pickPartnerPlayback([partnerNew], null), null);
});

test('playback parser rejects incomplete payloads', () => {
  assert.equal(parseMusicPlaybackPayload(null), null);
  assert.equal(parseMusicPlaybackPayload({ trackId: 'x' }), null);
  assert.equal(parseMusicPlaybackPayload({ trackId: 'x', senderDeviceId: 'd', senderRole: 'other' }), null);
  const parsed = parseMusicPlaybackPayload({ trackId: 'x', senderDeviceId: 'd', senderRole: 'paired' });
  assert.equal(parsed?.trackId, 'x');
  assert.equal(parsed?.positionSec, 0);
});

test('shared playlist records merge from both partners without duplicates', () => {
  const payload = buildMusicPlaylistPayload({ trackIds: ['a', 'b', 'a'], authorName: 'Anup' });
  assert.deepEqual(payload.trackIds, ['a', 'b']);
  assert.deepEqual(parseMusicPlaylistPayload(payload)?.trackIds, ['a', 'b']);
  assert.equal(parseMusicPlaylistPayload({ trackIds: 'nope' }), null);

  const records = [
    {
      id: 'our-playlist',
      recordType: 'music_playlist',
      ownerDeviceId: 'dev-a',
      ownerRole: 'primary',
      deletedAt: null,
      updatedAt: '2026-12-17T09:00:00.000Z',
      data: buildMusicPlaylistPayload({ trackIds: ['a', 'b'], authorName: 'Anup' }),
    },
    {
      id: 'our-playlist',
      recordType: 'music_playlist',
      ownerDeviceId: 'dev-b',
      ownerRole: 'paired',
      deletedAt: null,
      updatedAt: '2026-12-17T10:00:00.000Z',
      data: buildMusicPlaylistPayload({ trackIds: ['b', 'c'], authorName: 'Arya' }),
    },
    {
      id: 'deleted',
      recordType: 'music_playlist',
      ownerDeviceId: 'dev-b',
      ownerRole: 'paired',
      deletedAt: '2026-12-17T10:05:00.000Z',
      updatedAt: '2026-12-17T10:05:00.000Z',
      data: buildMusicPlaylistPayload({ trackIds: ['z'], authorName: 'Arya' }),
    },
  ];
  assert.deepEqual(mergeSharedPlaylists(records), ['a', 'b', 'c']);
});
