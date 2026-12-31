import test from 'node:test';
import assert from 'node:assert/strict';

import { findActiveSubtitleCue, parseSrtContent } from '../srtParser.ts';
import {
  acceptCinemaCommand,
  evaluateCinemaDrift,
  verifyCinemaMediaMatch,
} from '../cinemaSyncModel.ts';

test('SRT parser parses cues accurately and binary lookup finds active subtitle', () => {
  const sample = [
    '1',
    '00:00:01,500 --> 00:00:04,000',
    '<i>First romantic line</i>',
    '',
    '2',
    '00:01:02,000 --> 00:01:05,250',
    'Second line',
    'across two rows',
  ].join('\n');

  const cues = parseSrtContent(sample);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].text, 'First romantic line');
  assert.equal(findActiveSubtitleCue(cues, 2.2)?.index, 1);
  assert.equal(findActiveSubtitleCue(cues, 10), null);
  assert.equal(findActiveSubtitleCue(cues, 63)?.text, 'Second line\nacross two rows');
});

test('Cinema media match detects different files by SHA-256 even if filenames match', () => {
  const match = verifyCinemaMediaMatch(
    { sha256Hex: 'abc'.padEnd(64, '0'), byteSize: 5000 },
    { sha256Hex: 'abc'.padEnd(64, '0'), byteSize: 5000 },
  );
  assert.equal(match.matched, true);

  const mismatch = verifyCinemaMediaMatch(
    { sha256Hex: 'abc'.padEnd(64, '0'), byteSize: 5000 },
    { sha256Hex: 'def'.padEnd(64, '0'), byteSize: 5000 },
  );
  assert.equal(mismatch.matched, false);
});

test('Cinema command acceptance and drift evaluation enforce epoch/seq ordering and rate smoothing', () => {
  const baseSession = {
    sessionId: 'cinema:abc',
    epoch: 1,
    seq: 2,
    hostDeviceId: 'dev-a',
    mode: 'downloaded_sync',
    mediaSha256: 'a'.repeat(64),
    mediaByteSize: 1000,
    mediaTitle: 'Film',
    isPlaying: true,
    anchorMediaTimeSec: 120,
    anchorSharedTimeMs: 10000,
    playbackRate: 1,
    bufferingDeviceId: null,
    participantStatus: { 'dev-a': 'Ready', 'dev-b': 'Ready' },
    leaseExpiresAtMs: 999999,
    updatedAtMs: 10000,
  };
  const seen = new Set();

  // Stale seq must be rejected
  assert.equal(
    acceptCinemaCommand(
      baseSession,
      {
        commandId: 'cmd-old',
        sessionId: 'cinema:abc',
        epoch: 1,
        seq: 2,
        senderDeviceId: 'dev-b',
        type: 'PAUSE',
        targetMediaTimeSec: 110,
        effectiveSharedTimeMs: 10500,
        playbackRate: 1,
        mediaSha256: 'a'.repeat(64),
        createdAtMs: 10400,
        expiresAtMs: 25000,
      },
      10500,
      seen,
    ).accepted,
    false,
  );

  // Within 0.35s deadband -> no adjustment
  assert.equal(
    evaluateCinemaDrift({
      session: baseSession,
      localCurrentTimeSec: 124.8,
      sharedNowMs: 15000,
      lastCorrectionAtMs: 0,
      nowLocalMs: 5000,
    }).action,
    'none',
  );

  // Moderate 0.7s drift -> gentle rate adjustment
  assert.equal(
    evaluateCinemaDrift({
      session: baseSession,
      localCurrentTimeSec: 124.3,
      sharedNowMs: 15000,
      lastCorrectionAtMs: 0,
      nowLocalMs: 5000,
      rateAdjustmentSupported: true,
    }).action,
    'gentle_rate',
  );

  // Large 3s drift -> hard seek
  assert.equal(
    evaluateCinemaDrift({
      session: baseSession,
      localCurrentTimeSec: 122.0,
      sharedNowMs: 15000,
      lastCorrectionAtMs: 0,
      nowLocalMs: 5000,
    }).action,
    'hard_seek',
  );
});
