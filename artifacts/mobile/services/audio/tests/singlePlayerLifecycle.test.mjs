import test from 'node:test';
import assert from 'node:assert/strict';

import {
  beginNextPlaybackGeneration,
  decideTrackLoadAction,
  isPlaybackGenerationCurrent,
  releaseAudioPlayerSynchronously,
  requiresPriorSourceTeardown,
  shouldSuppressRemoteEcho,
} from '../singlePlayerLifecycle.ts';

test('generation tokens invalidate earlier async loads during rapid A -> B -> C track switches', () => {
  let latest = 0;
  const genA = beginNextPlaybackGeneration(latest);
  latest = genA;
  assert.equal(isPlaybackGenerationCurrent(genA, { latestGeneration: latest, unlocked: true }), true);

  // Immediately select Song B while Song A is loading asynchronously
  const genB = beginNextPlaybackGeneration(latest);
  latest = genB;
  assert.equal(isPlaybackGenerationCurrent(genA, { latestGeneration: latest, unlocked: true }), false);
  assert.equal(isPlaybackGenerationCurrent(genB, { latestGeneration: latest, unlocked: true }), true);

  // Immediately select Song C quickly
  const genC = beginNextPlaybackGeneration(latest);
  latest = genC;
  assert.equal(isPlaybackGenerationCurrent(genA, { latestGeneration: latest, unlocked: true }), false);
  assert.equal(isPlaybackGenerationCurrent(genB, { latestGeneration: latest, unlocked: true }), false);
  assert.equal(isPlaybackGenerationCurrent(genC, { latestGeneration: latest, unlocked: true }), true);

  // Vault locking invalidates all active generations
  assert.equal(isPlaybackGenerationCurrent(genC, { latestGeneration: latest, unlocked: false }), false);
});

test('track switching forces prior audio source teardown before next source loads', () => {
  assert.equal(requiresPriorSourceTeardown(null, null, 'sab-tere'), false);
  assert.equal(requiresPriorSourceTeardown('sab-tere', 'file:///a.m4a', 'tum-se-hi'), true);
  assert.equal(requiresPriorSourceTeardown('sab-tere', null, 'sab-tere'), true);
  assert.equal(requiresPriorSourceTeardown('sab-tere', 'file:///a.m4a', 'sab-tere'), false);

  assert.equal(
    decideTrackLoadAction({
      loadedTrackId: 'sab-tere',
      loadedSourceUri: 'file:///a.m4a',
      targetTrackId: 'sab-tere',
      targetSourceUri: 'file:///a.m4a',
      isPlayerLoaded: true,
    }),
    'reuse-loaded',
  );

  assert.equal(
    decideTrackLoadAction({
      loadedTrackId: 'sab-tere',
      loadedSourceUri: 'file:///a.m4a',
      targetTrackId: 'tum-se-hi',
      targetSourceUri: 'file:///b.m4a',
      isPlayerLoaded: true,
    }),
    'teardown-then-load',
  );
});

test('synchronous release detaches listeners, pauses, clears lock screen, and removes player', () => {
  const events = [];
  const fakePlayer = {
    setAudioSamplingEnabled(enabled) {
      events.push(`sampling:${enabled}`);
    },
    pause() {
      events.push('pause');
    },
    clearLockScreenControls() {
      events.push('clearLock');
    },
    remove() {
      events.push('remove');
    },
  };
  const statusSub = {
    remove() {
      events.push('unsubStatus');
    },
  };
  const sampleSub = {
    remove() {
      events.push('unsubSample');
    },
  };

  const result = releaseAudioPlayerSynchronously({
    player: fakePlayer,
    subscriptions: [statusSub, sampleSub],
    clearLockScreen: true,
  });

  assert.equal(result, null);
  assert.deepEqual(events, [
    'unsubStatus',
    'unsubSample',
    'sampling:false',
    'pause',
    'clearLock',
    'remove',
  ]);
});

test('slow-buffering remote echo suppression prevents partner bounce-back loops', () => {
  const pendingRemote = {
    trackId: 'hawayein',
    isPlaying: true,
    expiresAtMs: 5000,
  };

  assert.equal(
    shouldSuppressRemoteEcho({
      pendingRemote,
      currentTrackId: 'hawayein',
      currentIsPlaying: false,
      nowMs: 2500,
    }),
    true,
  );

  assert.equal(
    shouldSuppressRemoteEcho({
      pendingRemote,
      currentTrackId: 'hawayein',
      currentIsPlaying: true,
      nowMs: 4999,
    }),
    true,
  );

  // Expired window allows normal local actions again
  assert.equal(
    shouldSuppressRemoteEcho({
      pendingRemote,
      currentTrackId: 'hawayein',
      currentIsPlaying: true,
      nowMs: 5001,
    }),
    false,
  );
});
