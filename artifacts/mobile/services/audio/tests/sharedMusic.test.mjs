import test from 'node:test';
import assert from 'node:assert/strict';

import {
  LISTEN_DRIFT_SEEK_THRESHOLD_SEC,
  buildMusicPlaybackPayload,
  buildMusicPlaylistPayload,
  computeClockOffsetSample,
  computeDriftCorrectionAction,
  computeListenTargetPositionSec,
  computeLocalDelayUntilExecutionMs,
  computeScheduledExecuteAtMs,
  createOrUpdateCustomPlaylist,
  formatSyncHealthLabel,
  mergeCustomSharedPlaylists,
  mergeSharedPlaylists,
  moveTrackInPlaylist,
  parseMusicPlaybackPayload,
  parseMusicPlaylistPayload,
  pickPartnerPlayback,
  PLAYLIST_STUDIO_RECORD_TYPE,
  resolvePlaylistTrackAvailability,
  selectBestClockOffsetMs,
  shouldAcceptListenSync,
  shouldRemoteWinSimultaneousSync,
  shouldSeekForDrift,
} from '../sharedMusicModel.ts';
import { shouldShowMiniPlayer } from '../AudioPlaybackFeatures.ts';

test('listen sync ordering uses session and sequence, not phone wall clocks', () => {
  const base = { sessionId: 's1', seq: 1, sentAtMs: 9_999_999, origin: 'live' };
  // A live update with a much smaller clock value from the same session still counts if seq is newer.
  assert.equal(shouldAcceptListenSync({ previous: base, next: { ...base, seq: 2, sentAtMs: 10 } }), true);
  // Duplicate or older sequence in the same session is rejected.
  assert.equal(shouldAcceptListenSync({ previous: base, next: { ...base, seq: 1 } }), false);
  assert.equal(shouldAcceptListenSync({ previous: base, next: { ...base, seq: 0 } }), false);
  // A fresh app session (new sessionId) starts again at seq 1.
  assert.equal(
    shouldAcceptListenSync({ previous: { ...base, seq: 40 }, next: { ...base, sessionId: 's2', seq: 1 } }),
    true,
  );
  // A persisted snapshot from an older session is accepted by the ordering
  // helper only when it is not blocked by the receive layer's freshness check.
  assert.equal(
    shouldAcceptListenSync({ previous: base, next: { ...base, sessionId: 's2', seq: 1, origin: 'persisted' } }),
    true,
  );
});

test('listen target position uses receive time for live and elapsed time for stored state', () => {
  const live = computeListenTargetPositionSec({
    positionSec: 30,
    isPlaying: true,
    sentAtMs: 1_000_000,
    receivedAtMs: 1_000_000 + 9_999_999, // huge fake clock skew
    origin: 'live',
    durationSec: 120,
  });
  assert.ok(live > 30 && live < 31);
  const paused = computeListenTargetPositionSec({
    positionSec: 30,
    isPlaying: false,
    sentAtMs: 1_000_000,
    receivedAtMs: 1_060_000,
    origin: 'persisted',
    durationSec: 120,
  });
  assert.equal(paused, 30);
  const stored = computeListenTargetPositionSec({
    positionSec: 30,
    isPlaying: true,
    sentAtMs: 1_000_000,
    receivedAtMs: 1_005_000,
    origin: 'persisted',
    durationSec: 120,
  });
  assert.equal(stored, 35);
  assert.equal(
    computeListenTargetPositionSec({
      positionSec: 119.5,
      isPlaying: true,
      sentAtMs: 0,
      receivedAtMs: 20_000,
      origin: 'persisted',
      durationSec: 120,
    }),
    119.75,
  );
});

test('drift reconciliation seeks only past the threshold', () => {
  assert.equal(shouldSeekForDrift(10, 10.2), false);
  assert.equal(shouldSeekForDrift(10, 10 + LISTEN_DRIFT_SEEK_THRESHOLD_SEC + 0.1), true);
  assert.equal(shouldSeekForDrift(10, 10 - LISTEN_DRIFT_SEEK_THRESHOLD_SEC - 0.1), true);
});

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

test('simultaneous Sync ON race converges deterministically on the same song', () => {
  // Two phones start different songs 500ms apart -> smaller deviceId wins on both sides
  const fromB = shouldRemoteWinSimultaneousSync({
    localDeviceId: 'bbb-phone',
    incomingDeviceId: 'aaa-phone',
    localTrackId: 'tera_ban_jaunga',
    incomingTrackId: 'sab-tere',
    localStartedAtMs: 10_000,
    receivedAtMs: 10_500,
  });
  const fromA = shouldRemoteWinSimultaneousSync({
    localDeviceId: 'aaa-phone',
    incomingDeviceId: 'bbb-phone',
    localTrackId: 'sab-tere',
    incomingTrackId: 'tera_ban_jaunga',
    localStartedAtMs: 10_000,
    receivedAtMs: 10_500,
  });
  assert.equal(fromB, true);
  assert.equal(fromA, false);

  // Outside the race window -> normal ordering applies
  assert.equal(
    shouldRemoteWinSimultaneousSync({
      localDeviceId: 'bbb-phone',
      incomingDeviceId: 'aaa-phone',
      localTrackId: 'tera_ban_jaunga',
      incomingTrackId: 'sab-tere',
      localStartedAtMs: 10_000,
      receivedAtMs: 25_000,
    }),
    false,
  );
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

test('shared Lamport epoch blocks stale drift pulses and echoes from reverting rapid A->B->C switches', () => {
  const trackC = {
    sessionId: 'phone-a-s1',
    seq: 12,
    epoch: 10,
    senderDeviceId: 'dev-a',
    sentAtMs: 5000,
    origin: 'live',
  };
  // Stale drift pulse from phone B carrying old track A with a fresh seq MUST be rejected!
  const staleDriftFromB = {
    sessionId: 'phone-b-s9',
    seq: 99,
    epoch: 9,
    senderDeviceId: 'dev-b',
    sentAtMs: 6000,
    origin: 'live',
  };
  assert.equal(shouldAcceptListenSync({ previous: trackC, next: staleDriftFromB }), false);

  // Higher epoch from phone B immediately wins even with a smaller seq/clock!
  const newerSwitchFromB = {
    sessionId: 'phone-b-s9',
    seq: 2,
    epoch: 11,
    senderDeviceId: 'dev-b',
    sentAtMs: 100,
    origin: 'live',
  };
  assert.equal(shouldAcceptListenSync({ previous: trackC, next: newerSwitchFromB }), true);

  // Equal epoch tie-breaks deterministically by lower deviceId
  assert.equal(
    shouldAcceptListenSync({
      previous: { ...trackC, epoch: 10, senderDeviceId: 'dev-b' },
      next: { ...staleDriftFromB, epoch: 10, senderDeviceId: 'dev-a' },
    }),
    true,
  );
  assert.equal(
    shouldAcceptListenSync({
      previous: { ...trackC, epoch: 10, senderDeviceId: 'dev-a' },
      next: { ...staleDriftFromB, epoch: 10, senderDeviceId: 'dev-b' },
    }),
    false,
  );
});

test('NTP clock calibration, scheduled playback delay, drift rate-nudge, and Finale mini-player hiding work cleanly', () => {
  // Remote clock ahead by +5000ms, RTT = 60ms -> midpoint = 1030, offset = 6030 - 1030 = +5000ms
  const s1 = computeClockOffsetSample({ t0LocalMs: 1000, t1RemoteMs: 6030, t2LocalMs: 1060 });
  const s2 = computeClockOffsetSample({ t0LocalMs: 2000, t1RemoteMs: 7020, t2LocalMs: 2040 });
  assert.ok(s1 && s2);
  assert.equal(s1.offsetMs, 5000);
  const best = selectBestClockOffsetMs([s1, s2]);
  assert.equal(best.offsetMs, 5000);
  assert.equal(best.rttMs, 40);

  const execAt = computeScheduledExecuteAtMs({ nowLocalMs: 10_000, clockOffsetMs: 0, rttMs: 40 });
  assert.ok(execAt >= 10_250 && execAt <= 10_500);
  const waitMs = computeLocalDelayUntilExecutionMs({
    executeAtMs: execAt + 5000,
    nowLocalMs: 10_020,
    clockOffsetMs: best.offsetMs,
  });
  assert.ok(waitMs >= 200 && waitMs <= 350);

  // Drift <= 25ms -> none; 25..150ms -> smooth 0.97..1.03 rate nudge; >150ms -> hard_seek
  assert.equal(
    computeDriftCorrectionAction({ currentPosSec: 10.0, targetPosSec: 10.015, isPlaying: true }).kind,
    'none',
  );
  const nudge = computeDriftCorrectionAction({ currentPosSec: 10.0, targetPosSec: 10.09, isPlaying: true });
  assert.equal(nudge.kind, 'rate_nudge');
  assert.ok(nudge.targetRate > 1.0 && nudge.targetRate <= 1.03);
  const hard = computeDriftCorrectionAction({
    currentPosSec: 10.0,
    targetPosSec: 10.45,
    isPlaying: true,
    lastSeekAtMs: 0,
    nowMs: 5000,
  });
  assert.equal(hard.kind, 'hard_seek');

  assert.equal(
    formatSyncHealthLabel({ isSyncOn: true, isSyncing: false, hasPartner: true, driftMs: 18 }),
    'In sync',
  );
  assert.equal(
    formatSyncHealthLabel({ isSyncOn: true, isSyncing: false, hasPartner: false, driftMs: null }),
    'Waiting for partner',
  );

  // PersistentMiniPlayer hides only when Finale player is visibly active or on Melody tab
  assert.equal(
    shouldShowMiniPlayer({
      activeRouteName: 'index',
      hasCurrentTrack: true,
      playbackStatus: 'playing',
      isPlaying: true,
      finalePlayerVisible: true,
    }),
    false,
  );
  assert.equal(
    shouldShowMiniPlayer({
      activeRouteName: 'index',
      hasCurrentTrack: true,
      playbackStatus: 'playing',
      isPlaying: true,
      finalePlayerVisible: false,
    }),
    true,
  );
});

test('Playlist Studio creates, reorders, merges local file refs, and honestly marks partner-only audio', () => {
  const { playlists, saved } = createOrUpdateCustomPlaylist([], {
    name: 'Monsoon Drive',
    trackIds: ['sab-tere', 'dandelions', 'local-dev-a-1'],
    localRefs: [
      {
        id: 'local-dev-a-1',
        title: 'Voice Guitar Clip',
        artist: 'Anup',
        durationSec: 45,
        localUriByDeviceId: { 'dev-a': 'file:///audio/clip.m4a' },
      },
    ],
    authorRole: 'primary',
  });
  assert.equal(playlists.length, 1);
  assert.deepEqual(moveTrackInPlaylist(saved.trackIds, 0, 2), ['dandelions', 'local-dev-a-1', 'sab-tere']);

  const merged = mergeCustomSharedPlaylists(playlists, [
    {
      id: saved.id,
      recordType: PLAYLIST_STUDIO_RECORD_TYPE,
      ownerDeviceId: 'dev-b',
      ownerRole: 'paired',
      deletedAt: null,
      updatedAt: '2026-12-31T15:00:00.000Z',
      data: {
        ...saved,
        rev: 2,
        updatedAtIso: '2026-12-31T15:00:00.000Z',
        localRefs: [
          {
            id: 'local-dev-b-2',
            title: 'Arya Piano Note',
            artist: 'Arya',
            durationSec: 32,
            localUriByDeviceId: { 'dev-b': 'file:///audio/piano.m4a' },
          },
        ],
      },
    },
  ]);

  assert.equal(merged[0].localRefs.length, 2);
  const catalogSet = new Set(['sab-tere', 'dandelions']);
  assert.equal(
    resolvePlaylistTrackAvailability({
      trackId: 'dandelions',
      catalogTrackIds: catalogSet,
      localRefs: merged[0].localRefs,
      currentDeviceId: 'dev-a',
    }).status,
    'available',
  );
  assert.equal(
    resolvePlaylistTrackAvailability({
      trackId: 'local-dev-b-2',
      catalogTrackIds: catalogSet,
      localRefs: merged[0].localRefs,
      currentDeviceId: 'dev-a',
    }).status,
    'partner_local_only',
  );
});
