import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildCallSignalAad,
  computeConnectedElapsedSec,
  formatCallDurationClock,
  formatCallTotalSummary,
  parseRtcStatsSummary,
  resolveCallParticipantName,
} from '../callHelpers.ts';
import {
  evaluateBackgroundTransition,
  shouldLockImmediatelyWhenCallEnds,
  shouldLockOnInactivityTick,
} from '../../../modules/private-vault/callBiometricPolicy.ts';

test('call biometric continuity preserves unlock only during verified active calls', () => {
  const noCallDecision = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: null,
    activeCall: null,
  });
  assert.equal(noCallDecision.preserveUnlockInMemory, false);
  assert.equal(noCallDecision.shouldClearPrivateContent, true);

  const activeCallDecision = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: null,
    activeCall: {
      callId: 'c-1',
      vaultId: 'v-1',
      deviceId: 'd-1',
      callType: 'video',
      status: 'connected',
      activatedAtMs: Date.now(),
    },
  });
  assert.equal(activeCallDecision.preserveUnlockInMemory, true);
  assert.equal(activeCallDecision.shouldClearPrivateContent, false);
  assert.equal(activeCallDecision.shouldLockVault, false);

  // Unauthenticated bypass must NEVER happen even if claim is forged while locked
  const lockedSpoof = evaluateBackgroundTransition({
    unlocked: false,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: null,
    activeCall: {
      callId: 'c-2',
      vaultId: 'v-1',
      deviceId: 'd-1',
      callType: 'voice',
      status: 'connected',
      activatedAtMs: Date.now(),
    },
  });
  assert.equal(lockedSpoof.preserveUnlockInMemory, false);

  assert.equal(
    shouldLockOnInactivityTick({
      callId: 'c-1',
      vaultId: 'v-1',
      deviceId: 'd-1',
      callType: 'voice',
      status: 'connected',
      activatedAtMs: Date.now(),
    }),
    false,
  );
  assert.equal(shouldLockOnInactivityTick(null), true);
  assert.equal(shouldLockImmediatelyWhenCallEnds('background'), true);
  assert.equal(shouldLockImmediatelyWhenCallEnds('active'), false);
});

test('connected-only call timer never includes pre-answer ringing time', () => {
  assert.equal(computeConnectedElapsedSec(null, 500_000), 0);
  assert.equal(computeConnectedElapsedSec('not-a-date', 500_000), 0);
  const startIso = new Date(1_000_000).toISOString();
  assert.equal(computeConnectedElapsedSec(startIso, 1_065_000), 65);
  assert.equal(formatCallDurationClock(65), '01:05');
  assert.equal(formatCallDurationClock(3661), '01:01:01');
  assert.equal(formatCallTotalSummary(0), '0s');
  assert.equal(formatCallTotalSummary(125), '2m 5s');
  assert.equal(formatCallTotalSummary(3900), '1h 5m');
});

test('call participant naming respects permanent identity and parses RTC stats honestly', () => {
  assert.equal(
    resolveCallParticipantName(
      'primary',
      { primaryPermanentName: 'Anup', pairedPermanentName: 'Arya' },
      {},
      'dev-1',
    ),
    'Anup',
  );
  assert.equal(
    resolveCallParticipantName(
      'paired',
      { primaryPermanentName: 'Anup', pairedPermanentName: 'Arya' },
      { 'dev-2': { deviceId: 'dev-2', role: 'paired', fingerprint: 'ABCD', displayName: 'AnUp' } },
      'dev-2',
    ),
    'Arya',
  );

  assert.equal(
    buildCallSignalAad('V1', 'C1', 'OFFER'),
    'arya-private-call-sig-v1:v1:c1:offer',
  );

  const emptyStats = parseRtcStatsSummary(null);
  assert.equal(emptyStats.available, false);
  assert.equal(emptyStats.roundTripMs, null);

  const populatedStats = parseRtcStatsSummary([
    { type: 'inbound-rtp', packetsLost: 1, packetsReceived: 99, bytesReceived: 12500, jitter: 0.012 },
    { type: 'candidate-pair', state: 'succeeded', currentRoundTripTime: 0.048 },
  ]);
  assert.equal(populatedStats.available, true);
  assert.equal(populatedStats.packetLossPct, 1);
  assert.equal(populatedStats.jitterMs, 12);
  assert.equal(populatedStats.roundTripMs, 48);
  assert.equal(populatedStats.bitrateKbps, 100);
});
