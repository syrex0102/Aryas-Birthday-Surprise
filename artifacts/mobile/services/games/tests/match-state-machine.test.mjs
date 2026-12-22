import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MATCH_STAGE_ORDER,
  buildInviteEventFingerprint,
  canTransitionMatchState,
  describeMatchStage,
  isActiveMatchHandshake,
  shouldEnterGameScreen,
} from '../matchStateMachine.ts';

test('match lifecycle supports full required authoritative progression', () => {
  for (let i = 0; i < MATCH_STAGE_ORDER.length - 1; i += 1) {
    assert.equal(
      canTransitionMatchState(MATCH_STAGE_ORDER[i], MATCH_STAGE_ORDER[i + 1]),
      true,
      `Expected ${MATCH_STAGE_ORDER[i]} -> ${MATCH_STAGE_ORDER[i + 1]} to be allowed`,
    );
  }
  assert.equal(canTransitionMatchState('GAME_STARTED', 'INVITATION_SENT'), false);
  assert.equal(canTransitionMatchState('DECLINED', 'GAME_STARTED'), false);
  assert.equal(canTransitionMatchState('CANCELLED', 'MATCH_CREATED'), false);
});

test('both players enter game ONLY after backend ready confirmation / GAME_STARTED', () => {
  // Player B accepted, but host has not confirmed ready yet -> DO NOT ENTER!
  assert.equal(
    shouldEnterGameScreen({
      roomStatus: 'waiting',
      matchStage: 'BOTH_PLAYERS_JOINED',
      hostDeviceId: 'h1',
      guestDeviceId: 'g1',
      hostReady: false,
      guestReady: true,
    }),
    false,
  );
  // Both confirmed ready -> ENTER!
  assert.equal(
    shouldEnterGameScreen({
      roomStatus: 'waiting',
      matchStage: 'BOTH_PLAYERS_READY',
      hostDeviceId: 'h1',
      guestDeviceId: 'g1',
      hostReady: true,
      guestReady: true,
    }),
    true,
  );
  // Backend transitioned to playing / GAME_STARTED -> ENTER!
  assert.equal(
    shouldEnterGameScreen({
      roomStatus: 'playing',
      matchStage: 'GAME_STARTED',
    }),
    true,
  );
  // Abandoned room -> NEVER ENTER!
  assert.equal(
    shouldEnterGameScreen({
      roomStatus: 'abandoned',
      matchStage: 'ABANDONED',
      hostDeviceId: 'h1',
      guestDeviceId: 'g1',
      hostReady: true,
      guestReady: true,
    }),
    false,
  );
});

test('handshake activity and duplicate event fingerprints behave deterministically', () => {
  assert.equal(isActiveMatchHandshake('IDLE'), false);
  assert.equal(isActiveMatchHandshake('INVITATION_SENT'), true);
  assert.equal(isActiveMatchHandshake('BOTH_PLAYERS_JOINED'), true);
  assert.equal(isActiveMatchHandshake('GAME_STARTED'), false);
  assert.equal(isActiveMatchHandshake('CANCELLED'), false);
  assert.ok(describeMatchStage('INVITATION_RECEIVED', true).includes('Delivered'));
  assert.equal(
    buildInviteEventFingerprint({ id: 'inv-1', status: 'ACCEPTED', updated_at: '2026-12-22T00:00:00Z' }),
    'inv-1:ACCEPTED:2026-12-22T00:00:00Z',
  );
});
