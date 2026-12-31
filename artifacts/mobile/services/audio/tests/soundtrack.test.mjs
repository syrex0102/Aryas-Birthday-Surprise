import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  OUR_SOUNDTRACK_TRACKS,
  SOUNDTRACK_TRACKS,
  SPECIAL_SONGS_TRACKS,
  TRACK_ORDER,
  clampSeekPosition,
  clampVolume,
  evaluateSectionChange,
  formatAudioTime,
  getHomeRecommendationTracks,
  getRecommendedTrackForSection,
  getRecommendedTrackIdForSection,
  getTrackById,
  nextRepeatMode,
  resolveAdjacentTrackId,
} from '../soundtrackCatalog.ts';
import {
  AUDIO_PHASE_CONFIG,
  DEFAULT_PERSISTED_PLAYBACK_STATE,
  buildMissingAudioGuidance,
  describeBackgroundPlaybackMode,
  evaluateBackgroundAppStateTransition,
  parsePlaybackPersistenceState,
  serializePlaybackPersistenceState,
  validateAudioFileHeader,
} from '../AudioValidation.ts';
import {
  beginForegroundAudio,
  clearPendingBackgroundResume,
  registerBackgroundMusic,
  registerForegroundAudioStopper,
  stopForegroundAudio,
} from '../../../context/AudioCoordinator.ts';
import {
  computeEqualPowerCrossfadeGains,
  computeNormalizationGain,
  consumeNextFromQueue,
  enqueueQueueTrack,
  MAX_RECENTLY_PLAYED_TRACKS,
  nextCrossfadeDuration,
  nextPlaybackRate,
  normalizePlaybackRate,
  playNextInQueue,
  recordListeningProgressSeconds,
  recordRecentlyPlayedTrack,
  recordTrackStartCount,
  removeQueueItem,
  reorderQueueItem,
  sampleWaveformEnergyAtProgress,
  shouldShowMiniPlayer,
  toggleFavoriteTrackInList,
} from '../AudioPlaybackFeatures.ts';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(testDir, '..', '..', '..');
const repoRoot = path.resolve(mobileRoot, '..', '..');

test('Sab Tere home audio asset is preserved intact alongside original attached sabtere audio', () => {
  const sabTereAsset = path.join(mobileRoot, 'assets', 'audio', 'music.m4a');
  const attachedOriginal = path.join(repoRoot, 'attached_assets', 'sabtere_1783450571711.m4a');
  const pianoCue = path.join(mobileRoot, 'assets', 'audio', 'happy-birthday-piano.wav');

  assert.equal(fs.existsSync(sabTereAsset), true);
  assert.equal(fs.existsSync(attachedOriginal), true);
  assert.equal(fs.existsSync(pianoCue), true);

  const hashAsset = crypto.createHash('sha256').update(fs.readFileSync(sabTereAsset)).digest('hex');
  const hashOriginal = crypto.createHash('sha256').update(fs.readFileSync(attachedOriginal)).digest('hex');
  assert.equal(hashAsset, hashOriginal);

  const pianoHeader = fs.readFileSync(pianoCue).subarray(0, 64);
  assert.deepEqual(validateAudioFileHeader(pianoHeader, 'happy-birthday-piano.wav'), {
    valid: true,
    detectedFormat: 'wav',
  });
});

test('all twenty-three canonical tracks have valid artwork and verified bundled audio assets', () => {
  assert.equal(SOUNDTRACK_TRACKS.length, 23);
  assert.equal(OUR_SOUNDTRACK_TRACKS.length, 7);
  assert.deepEqual(
    SPECIAL_SONGS_TRACKS.map((t) => t.id),
    ['heeriye', 'tera_ban_jaunga', 'aakhri_saans_ho'],
  );
  assert.deepEqual(TRACK_ORDER, [
    'sab-tere',
    'tum-se-hi',
    'hawayein',
    'apna-bana-le',
    'o-maahi',
    'raatan-lambiyan',
    'phir-aur-kya-chahiye',
    'heeriye',
    'tera_ban_jaunga',
    'aakhri_saans_ho',
    'alfaaz',
    'romantic_mashup',
    'duniya_bhula_de',
    'teri_aahatein',
    'jvke_her',
    'reflections',
    'khat',
    'perfect',
    'soch_na_sake',
    'tenu_sang_rakhna',
    'sweater_weather',
    'those_eyes_sped_up',
    'dandelions',
  ]);
  const alfaazMatches = SOUNDTRACK_TRACKS.filter((t) => t.title === 'Alfaaz');
  assert.equal(alfaazMatches.length, 1);
  assert.equal(alfaazMatches[0].id, 'alfaaz');
  assert.equal(alfaazMatches[0].bundledAudioFilename, 'alfaaz.m4a');

  const pngMagic = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  for (const track of SOUNDTRACK_TRACKS) {
    assert.ok(track.title.length > 0);
    assert.ok(track.artist.length > 0);
    assert.ok(track.expectedDurationSec > 30);

    const artworkPath = path.join(mobileRoot, 'assets', 'artwork', track.artworkFilename);
    assert.equal(fs.existsSync(artworkPath), true, `Missing artwork ${track.artworkFilename}`);
    const artBytes = fs.readFileSync(artworkPath);
    assert.equal(artBytes.subarray(0, 8).equals(pngMagic), true);
    assert.ok(artBytes.length < 80_000, `Artwork ${track.artworkFilename} should stay compact for 3GB RAM`);

    const audioPath = path.join(mobileRoot, 'assets', 'audio', track.bundledAudioFilename);
    assert.equal(fs.existsSync(audioPath), true, `Missing audio file ${track.bundledAudioFilename}`);
    const audioBytes = fs.readFileSync(audioPath);
    const headerCheck = validateAudioFileHeader(audioBytes.subarray(0, 64), track.bundledAudioFilename);
    assert.equal(headerCheck.valid, true, `Invalid header for ${track.bundledAudioFilename}`);
    assert.equal(
      ['m4a', 'ogg', 'mp3'].includes(headerCheck.detectedFormat ?? ''),
      true,
      `Unexpected format ${headerCheck.detectedFormat} for ${track.bundledAudioFilename}`,
    );
  }
});

test('section mappings preserve all 7 existing songs while wiring Liked, Bookmarks, and Special showcase', () => {
  const { existing, additional } = getHomeRecommendationTracks();
  assert.equal(existing.id, 'sab-tere');
  assert.equal(existing.title, 'Sab Tere');
  assert.equal(existing.isOriginalHomeSong, true);
  assert.equal(additional.id, 'tum-se-hi');
  assert.equal(additional.title, 'Tum Se Hi');
  assert.equal(additional.sectionLabel, 'Birthday Home');
  assert.equal(existing.sectionLabel, 'Birthday Home');

  assert.equal(getRecommendedTrackIdForSection('home'), 'sab-tere');
  assert.equal(getRecommendedTrackIdForSection('home_extra'), 'tum-se-hi');
  assert.equal(getRecommendedTrackForSection('gallery').title, 'Hawayein');
  assert.equal(getRecommendedTrackForSection('letters').title, 'Apna Bana Le');
  assert.equal(getRecommendedTrackForSection('shayari').title, 'O Maahi');
  assert.equal(getRecommendedTrackForSection('slideshow').title, 'Raatan Lambiyan');
  assert.equal(getRecommendedTrackForSection('ending').title, 'Phir Aur Kya Chahiye');
  assert.equal(getRecommendedTrackIdForSection('liked'), 'heeriye');
  assert.equal(getRecommendedTrackForSection('liked').artist, 'Jasleen Royal & Arijit Singh');
  assert.equal(getRecommendedTrackIdForSection('bookmarks'), 'tera_ban_jaunga');
  assert.equal(getRecommendedTrackForSection('bookmarks').artist, 'Akhil Sachdeva & Tulsi Kumar');
  assert.equal(getRecommendedTrackForSection('bookmarks').album, 'Kabir Singh');
  assert.equal(getRecommendedTrackIdForSection('special'), 'aakhri_saans_ho');
  assert.equal(getRecommendedTrackForSection('special').title, 'Aakhri Saans Ho');
  assert.equal(getRecommendedTrackForSection('special').artist, 'Iqlipse Nova & Aditya A');
  assert.equal(getTrackById('sab-tere').bundledAudioFilename, 'music.m4a');
});

test('switching sections updates recommendation without interrupting active or user-selected playback', () => {
  const playingSwitch = evaluateSectionChange({
    section: 'gallery',
    hasActivePlayback: true,
    userExplicitlySelectedTrack: false,
  });
  assert.equal(playingSwitch.recommendedTrackId, 'hawayein');
  assert.equal(playingSwitch.shouldInterruptPlayback, false);
  assert.equal(playingSwitch.shouldUpdateIdleSelection, false);

  const explicitPauseSwitch = evaluateSectionChange({
    section: 'letters',
    hasActivePlayback: false,
    userExplicitlySelectedTrack: true,
  });
  assert.equal(explicitPauseSwitch.recommendedTrackId, 'apna-bana-le');
  assert.equal(explicitPauseSwitch.shouldInterruptPlayback, false);
  assert.equal(explicitPauseSwitch.shouldUpdateIdleSelection, false);

  const idleSwitch = evaluateSectionChange({
    section: 'slideshow',
    hasActivePlayback: false,
    userExplicitlySelectedTrack: false,
  });
  assert.equal(idleSwitch.recommendedTrackId, 'raatan-lambiyan');
  assert.equal(idleSwitch.shouldUpdateIdleSelection, true);
});

test('previous, next, shuffle, and repeat modes resolve accurately', () => {
  assert.deepEqual(
    resolveAdjacentTrackId({
      currentTrackId: 'dandelions',
      shuffle: false,
      repeatMode: 'off',
      direction: 'next',
      autoAdvance: true,
    }),
    { nextTrackId: 'dandelions', shouldPlay: false },
  );

  // When a track (e.g. unbundled Heeriye) is absent from playableTrackIds, queue resolution skips directly over it
  const playableWithoutHeeriye = new Set(TRACK_ORDER.filter((id) => id !== 'heeriye'));
  assert.deepEqual(
    resolveAdjacentTrackId({
      currentTrackId: 'phir-aur-kya-chahiye',
      playableTrackIds: playableWithoutHeeriye,
      shuffle: false,
      repeatMode: 'all',
      direction: 'next',
      autoAdvance: true,
    }),
    { nextTrackId: 'tera_ban_jaunga', shouldPlay: true },
  );
  assert.deepEqual(
    resolveAdjacentTrackId({
      currentTrackId: 'tera_ban_jaunga',
      playableTrackIds: playableWithoutHeeriye,
      shuffle: false,
      repeatMode: 'all',
      direction: 'previous',
      autoAdvance: false,
    }),
    { nextTrackId: 'phir-aur-kya-chahiye', shouldPlay: true },
  );

  assert.deepEqual(
    resolveAdjacentTrackId({
      currentTrackId: 'sweater_weather',
      shuffle: false,
      repeatMode: 'all',
      direction: 'next',
      autoAdvance: true,
    }),
    { nextTrackId: 'those_eyes_sped_up', shouldPlay: true },
  );

  assert.deepEqual(
    resolveAdjacentTrackId({
      currentTrackId: 'apna-bana-le',
      shuffle: false,
      repeatMode: 'one',
      direction: 'next',
      autoAdvance: true,
    }),
    { nextTrackId: 'apna-bana-le', shouldPlay: true },
  );

  assert.deepEqual(
    resolveAdjacentTrackId({
      currentTrackId: 'sab-tere',
      shuffle: false,
      repeatMode: 'off',
      direction: 'previous',
    }),
    { nextTrackId: 'dandelions', shouldPlay: true },
  );

  const restoredAlfaaz = parsePlaybackPersistenceState(
    serializePlaybackPersistenceState({
      ...DEFAULT_PERSISTED_PLAYBACK_STATE,
      currentTrackId: 'alfaaz',
      positionSec: 42.5,
      userExplicitlySelectedTrack: true,
    }),
  );
  assert.equal(restoredAlfaaz.currentTrackId, 'alfaaz');
  assert.equal(restoredAlfaaz.positionSec, 42.5);

  const shuffled = resolveAdjacentTrackId({
    currentTrackId: 'sab-tere',
    shuffle: true,
    repeatMode: 'all',
    direction: 'next',
    randomFn: () => 0.0,
  });
  assert.notEqual(shuffled.nextTrackId, 'sab-tere');
  assert.equal(shuffled.shouldPlay, true);

  assert.equal(nextRepeatMode('off'), 'all');
  assert.equal(nextRepeatMode('all'), 'one');
  assert.equal(nextRepeatMode('one'), 'off');
});

test('seek bounds, volume bounds, and time formatting handle edge values safely', () => {
  assert.equal(formatAudioTime(0), '0:00');
  assert.equal(formatAudioTime(65.8), '1:05');
  assert.equal(formatAudioTime(-5), '0:00');
  assert.equal(formatAudioTime(Number.NaN), '0:00');

  assert.equal(clampSeekPosition(-10, 145), 0);
  assert.equal(clampSeekPosition(500, 145), 144.9);
  assert.equal(clampSeekPosition(42, 145), 42);

  assert.equal(clampVolume(-0.2), 0);
  assert.equal(clampVolume(1.8), 1);
  assert.equal(clampVolume(0.556), 0.56);
});

test('corrupted, truncated, and non-audio files are rejected with clear guidance', () => {
  assert.equal(validateAudioFileHeader(new Uint8Array(12), 'empty.m4a').valid, false);

  const htmlPayload = new TextEncoder().encode('<!DOCTYPE html><html><body>Not an MP3 file at all</body></html>................................');
  const htmlRes = validateAudioFileHeader(htmlPayload, 'fake.mp3');
  assert.equal(htmlRes.valid, false);
  assert.match(htmlRes.reason ?? '', /plain text or HTML/i);

  const id3Sample = new Uint8Array(128);
  id3Sample.set([0x49, 0x44, 0x33], 0);
  assert.deepEqual(validateAudioFileHeader(id3Sample, 'custom.mp3'), {
    valid: true,
    detectedFormat: 'mp3',
  });

  const guidance = buildMissingAudioGuidance(getTrackById('tum-se-hi'));
  assert.match(guidance, /Tum Se Hi/);
  assert.match(guidance, /tum-se-hi\.m4a/);
});

test('persistence round-trip recovers safely from malformed inputs and keeps offline-only phase config', () => {
  assert.equal(AUDIO_PHASE_CONFIG.phase, 'offline-only');
  assert.equal(AUDIO_PHASE_CONFIG.allowRemoteStreaming, false);

  assert.deepEqual(parsePlaybackPersistenceState('{broken-json'), DEFAULT_PERSISTED_PLAYBACK_STATE);

  const serialized = serializePlaybackPersistenceState({
    version: 1,
    currentTrackId: 'o-maahi',
    positionSec: 84.5,
    volume: 0.72,
    muted: false,
    repeatMode: 'one',
    shuffle: true,
    backgroundPlaybackEnabled: true,
    userExplicitlySelectedTrack: true,
    importedTracks: {
      'o-maahi': {
        trackId: 'o-maahi',
        uri: 'file:///data/user/0/app/files/aaru-melody-audio/o-maahi.m4a',
        fileName: 'o-maahi-custom.m4a',
        sizeBytes: 3809649,
        durationSec: 233.5,
        importedAt: '2026-12-04T12:00:00.000Z',
      },
    },
  });

  const parsed = parsePlaybackPersistenceState(serialized);
  assert.equal(parsed.currentTrackId, 'o-maahi');
  assert.equal(parsed.positionSec, 84.5);
  assert.equal(parsed.volume, 0.72);
  assert.equal(parsed.repeatMode, 'one');
  assert.equal(parsed.shuffle, true);
  assert.equal(parsed.importedTracks['o-maahi']?.fileName, 'o-maahi-custom.m4a');
});

test('AudioCoordinator pauses background playback during celebration cue and respects manual pause', () => {
  let playing = true;
  let pauseCalls = 0;
  let resumeCalls = 0;

  const unregister = registerBackgroundMusic({
    isPlaying: () => playing,
    pause: () => {
      pauseCalls += 1;
      playing = false;
    },
    resume: () => {
      resumeCalls += 1;
      playing = true;
    },
  });

  const endCue = beginForegroundAudio();
  assert.equal(pauseCalls, 1);
  assert.equal(playing, false);
  endCue();
  assert.equal(resumeCalls, 1);
  assert.equal(playing, true);

  // If user clears/pauses manually during foreground cue, it must not resume automatically
  const endCue2 = beginForegroundAudio();
  clearPendingBackgroundResume();
  endCue2();
  assert.equal(resumeCalls, 1);

  // Starting background music stops any playing foreground celebration cue cleanly
  let foregroundStopped = 0;
  const unregisterStopper = registerForegroundAudioStopper(() => {
    foregroundStopped += 1;
  });
  const endCue3 = beginForegroundAudio();
  stopForegroundAudio();
  assert.equal(foregroundStopped, 1);
  endCue3();
  assert.equal(resumeCalls, 1);

  unregisterStopper();
  unregister();
});

test('background playback policy helper resolves clear UI copy and deterministic AppState transitions', () => {
  const onCopy = describeBackgroundPlaybackMode(true);
  const offCopy = describeBackgroundPlaybackMode(false);
  assert.equal(onCopy.pillLabel, 'Background: On');
  assert.equal(offCopy.pillLabel, 'Background: Off');
  assert.notEqual(onCopy.summary, offCopy.summary);

  assert.equal(
    evaluateBackgroundAppStateTransition({
      nextState: 'background',
      backgroundPlaybackEnabled: true,
      pausedDueToBackgroundPolicy: false,
    }),
    'sync-foreground-lockscreen',
  );
  assert.equal(
    evaluateBackgroundAppStateTransition({
      nextState: 'background',
      backgroundPlaybackEnabled: false,
      pausedDueToBackgroundPolicy: false,
    }),
    'pause-on-background',
  );
  assert.equal(
    evaluateBackgroundAppStateTransition({
      nextState: 'active',
      backgroundPlaybackEnabled: false,
      pausedDueToBackgroundPolicy: true,
    }),
    'enforce-paused-on-foreground',
  );
  assert.equal(
    evaluateBackgroundAppStateTransition({
      nextState: 'active',
      backgroundPlaybackEnabled: true,
      pausedDueToBackgroundPolicy: false,
    }),
    'resync-foreground',
  );
  assert.equal(
    evaluateBackgroundAppStateTransition({
      nextState: 'inactive',
      backgroundPlaybackEnabled: false,
      pausedDueToBackgroundPolicy: false,
    }),
    'persist-only',
  );
});

test('equal-power crossfade gains smoothly transition outgoing and incoming players', () => {
  const start = computeEqualPowerCrossfadeGains(0, 0.8);
  const mid = computeEqualPowerCrossfadeGains(0.5, 0.8);
  const end = computeEqualPowerCrossfadeGains(1, 0.8);

  assert.equal(start.outgoing, 0.8);
  assert.equal(start.incoming, 0);
  assert.ok(mid.outgoing > 0.5 && mid.outgoing < 0.65);
  assert.ok(mid.incoming > 0.5 && mid.incoming < 0.65);
  assert.equal(end.outgoing, 0);
  assert.equal(end.incoming, 0.8);

  assert.equal(nextCrossfadeDuration(0), 3);
  assert.equal(nextCrossfadeDuration(3), 5);
  assert.equal(nextCrossfadeDuration(5), 8);
  assert.equal(nextCrossfadeDuration(8), 0);
});

test('smart queue, playback rate, normalization, and mini-player visibility work reliably without sleep mode', () => {
  let queue = enqueueQueueTrack([], 'heeriye', false);
  queue = enqueueQueueTrack(queue, 'heeriye', false);
  assert.deepEqual(queue, ['heeriye']);

  queue = enqueueQueueTrack(queue, 'hawayein', true);
  queue = playNextInQueue(queue, 'sab-tere', false);
  assert.deepEqual(queue, ['sab-tere', 'heeriye', 'hawayein']);

  queue = reorderQueueItem(queue, 2, 0);
  assert.deepEqual(queue, ['hawayein', 'sab-tere', 'heeriye']);

  const first = consumeNextFromQueue(queue);
  assert.equal(first.nextTrackId, 'hawayein');
  assert.deepEqual(first.remaining, ['sab-tere', 'heeriye']);

  assert.deepEqual(removeQueueItem(first.remaining, 0), ['heeriye']);

  assert.equal(normalizePlaybackRate(1.5), 1.5);
  assert.equal(normalizePlaybackRate(99), 1);
  assert.equal(nextPlaybackRate(1), 1.25);
  assert.equal(nextPlaybackRate(2), 0.75);

  const normLoud = computeNormalizationGain([0.9, 0.85, 0.88], true, 'natural');
  const normQuiet = computeNormalizationGain([0.2, 0.25, 0.22], true, 'natural');
  assert.ok(normLoud < normQuiet);
  assert.equal(computeNormalizationGain([0.9], false, 'natural'), 1);

  assert.equal(
    shouldShowMiniPlayer({
      activeRouteName: 'letters',
      hasCurrentTrack: true,
      playbackStatus: 'paused',
      isPlaying: false,
    }),
    false,
  );
  assert.equal(
    shouldShowMiniPlayer({
      activeRouteName: 'letters',
      hasCurrentTrack: true,
      playbackStatus: 'playing',
      isPlaying: true,
    }),
    true,
  );
  assert.equal(
    shouldShowMiniPlayer({
      activeRouteName: 'melody',
      hasCurrentTrack: true,
      playbackStatus: 'playing',
      isPlaying: true,
    }),
    false,
  );
});

test('music favorites, recently played history, stats, and waveform sampling stay consistent', () => {
  let favorites = toggleFavoriteTrackInList([], 'heeriye');
  assert.deepEqual(favorites, ['heeriye']);
  favorites = toggleFavoriteTrackInList(favorites, 'sab-tere');
  assert.deepEqual(favorites, ['sab-tere', 'heeriye']);
  favorites = toggleFavoriteTrackInList(favorites, 'heeriye');
  assert.deepEqual(favorites, ['sab-tere']);

  let recent = [];
  for (let i = 0; i < TRACK_ORDER.length; i += 1) {
    recent = recordRecentlyPlayedTrack(recent, TRACK_ORDER[i], 10_000 + i * 10_000);
  }
  assert.equal(recent.length, MAX_RECENTLY_PLAYED_TRACKS);
  recent = recordRecentlyPlayedTrack(recent, 'heeriye', 500_000);
  assert.equal(recent[0].trackId, 'heeriye');
  assert.equal(recent.filter((entry) => entry.trackId === 'heeriye').length, 1);

  let stats = recordTrackStartCount({ totalListeningSec: 0, playCountsByTrack: {} }, 'heeriye');
  stats = recordListeningProgressSeconds(stats, 1.5);
  assert.equal(stats.playCountsByTrack.heeriye, 1);
  assert.equal(stats.totalListeningSec, 1.5);

  assert.equal(sampleWaveformEnergyAtProgress([0.2, 0.9, 0.4], 15, 30), 0.9);

  const raw = serializePlaybackPersistenceState({
    ...DEFAULT_PERSISTED_PLAYBACK_STATE,
    favoriteTrackIds: ['heeriye', 'aakhri_saans_ho'],
    recentlyPlayed: [{ trackId: 'heeriye', playedAt: 123456 }],
    crossfadeDurationSec: 5,
    upNextQueue: ['heeriye', 'hawayein'],
    playbackRate: 1.25,
    normalizationEnabled: true,
  });
  const parsed = parsePlaybackPersistenceState(raw);
  assert.deepEqual(parsed.favoriteTrackIds, ['heeriye', 'aakhri_saans_ho']);
  assert.equal(parsed.crossfadeDurationSec, 5);
  assert.deepEqual(parsed.upNextQueue, ['heeriye', 'hawayein']);
  assert.equal(parsed.playbackRate, 1.25);
  assert.equal(parsed.normalizationEnabled, true);
});
