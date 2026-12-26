import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

import {
  DEFAULT_STUN_URLS,
  INCOMING_CALL_VIBRATION_PATTERN,
  buildCallEndedSignalPayload,
  buildCallSignalAad,
  buildCoturnTimeLimitedUsername,
  buildRtcConfiguration,
  buildVideoCaptureConstraints,
  classifyIceCandidateString,
  computeConnectedElapsedSec,
  constantTimeBase64Equal,
  formatCallDurationClock,
  formatCallTotalSummary,
  isTurnCredentialExpiringSoon,
  isTurnUsernameExpired,
  orderPreferredVideoCodecs,
  parseCallEndedSignalPayload,
  parseRtcStatsSummary,
  parseTurnCredentialUsername,
  resolveCallParticipantName,
  selectAdaptiveCallMediaProfile,
  shouldAttemptIceRestart,
  shouldIgnoreClosedCall,
  shouldPostJsIncomingCallNotification,
  shouldRingForCallPhase,
  summarizeIceCandidates,
} from '../callHelpers.ts';
import {
  evaluateBackgroundTransition,
  shouldLockImmediatelyWhenCallEnds,
  shouldLockOnInactivityTick,
} from '../../../modules/private-vault/callBiometricPolicy.ts';

function computeNodeCoturnHmacSha1Base64(secret, username) {
  return crypto.createHmac('sha1', secret).update(username, 'utf8').digest('base64');
}

test('incoming calls ring and vibrate only while ringing and stay silent in every other phase', () => {
  assert.equal(shouldRingForCallPhase('incoming_ringing'), true);
  for (const phase of [
    'idle',
    'initiating',
    'outgoing_ringing',
    'connecting',
    'connected',
    'reconnecting',
    'ended',
    'failed',
  ]) {
    assert.equal(shouldRingForCallPhase(phase), false, `Expected ${phase} to be silent`);
  }
  assert.equal(INCOMING_CALL_VIBRATION_PATTERN.length, 5);
  assert.equal(INCOMING_CALL_VIBRATION_PATTERN[0], 0);
  for (const value of INCOMING_CALL_VIBRATION_PATTERN) {
    assert.equal(Number.isInteger(value) && value >= 0, true);
  }

  // Native ring bridge replaces the JS fallback notification while in background.
  assert.equal(shouldPostJsIncomingCallNotification({ appActive: false, hasNativeRing: true }), false);
  assert.equal(shouldPostJsIncomingCallNotification({ appActive: true, hasNativeRing: true }), false);
  assert.equal(shouldPostJsIncomingCallNotification({ appActive: false, hasNativeRing: false }), true);
  assert.equal(shouldPostJsIncomingCallNotification({ appActive: true, hasNativeRing: false }), false);
});

test('background continuity preserves unlock across ordinary app switches and calls, while locking sensitive pairing or unauthenticated states', () => {
  const quickSwitchDecision = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: null,
    activeCall: null,
  });
  assert.equal(quickSwitchDecision.preserveUnlockInMemory, true);
  assert.equal(quickSwitchDecision.shouldClearPrivateContent, false);
  assert.equal(quickSwitchDecision.shouldLockVault, false);

  const pairingIdleDecision = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: true,
    externalActivity: null,
    activeCall: null,
  });
  assert.equal(pairingIdleDecision.preserveUnlockInMemory, false);
  assert.equal(pairingIdleDecision.shouldLockVault, true);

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

  const pickerWhileUnlocked = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: 'picker',
    activeCall: null,
  });
  assert.equal(pickerWhileUnlocked.preserveUnlockInMemory, true);
  assert.equal(pickerWhileUnlocked.shouldClearPrivateContent, false);
  assert.equal(pickerWhileUnlocked.shouldLockVault, false);

  const shareWhileUnlocked = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: 'share',
    activeCall: null,
  });
  assert.equal(shareWhileUnlocked.preserveUnlockInMemory, true);
  assert.equal(shareWhileUnlocked.shouldClearPrivateContent, false);
  assert.equal(shareWhileUnlocked.shouldLockVault, false);

  const pickerWhileLockedSpoof = evaluateBackgroundTransition({
    unlocked: false,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: 'picker',
    activeCall: null,
  });
  assert.equal(pickerWhileLockedSpoof.preserveUnlockInMemory, false);
  assert.equal(pickerWhileLockedSpoof.shouldLockVault, true);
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

test('call participant naming respects permanent identity and parses RTC stats + path type honestly', () => {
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
  assert.equal(emptyStats.pathType, 'unknown');

  const p2pStunStats = parseRtcStatsSummary([
    { id: 'rtp-1', type: 'inbound-rtp', packetsLost: 1, packetsReceived: 99, bytesReceived: 12500, jitter: 0.012 },
    { id: 'loc-1', type: 'local-candidate', candidateType: 'srflx', protocol: 'udp' },
    { id: 'rem-1', type: 'remote-candidate', candidateType: 'srflx', protocol: 'udp' },
    {
      id: 'pair-1',
      type: 'candidate-pair',
      state: 'succeeded',
      nominated: true,
      localCandidateId: 'loc-1',
      remoteCandidateId: 'rem-1',
      currentRoundTripTime: 0.048,
    },
  ]);
  assert.equal(p2pStunStats.available, true);
  assert.equal(p2pStunStats.packetLossPct, 1);
  assert.equal(p2pStunStats.jitterMs, 12);
  assert.equal(p2pStunStats.roundTripMs, 48);
  assert.equal(p2pStunStats.bitrateKbps, 100);
  assert.equal(p2pStunStats.pathType, 'direct_stun');
  assert.equal(p2pStunStats.localCandidateType, 'srflx');

  const relayedStats = parseRtcStatsSummary([
    { id: 'loc-rel', type: 'local-candidate', candidateType: 'relay', protocol: 'tcp', relayProtocol: 'tls' },
    { id: 'rem-host', type: 'remote-candidate', candidateType: 'srflx', protocol: 'udp' },
    { id: 'tp-1', type: 'transport', selectedCandidatePairId: 'pair-rel' },
    {
      id: 'pair-rel',
      type: 'candidate-pair',
      state: 'succeeded',
      localCandidateId: 'loc-rel',
      remoteCandidateId: 'rem-host',
      currentRoundTripTime: 0.092,
    },
  ]);
  assert.equal(relayedStats.pathType, 'turn_relay');
  assert.equal(relayedStats.localProtocol, 'tcp');
  assert.equal(relayedStats.relayProtocol, 'tls');
});

test('STUN + TURN RTCConfiguration always retains Google STUN and strips unsafe/unauthenticated TURN URLs', () => {
  const cfg = buildRtcConfiguration(
    [
      { urls: 'stun:stun.l.google.com:19302' },
      {
        urls: [
          'turn:turn.arya-vault.example:3478?transport=udp',
          'turns:turn.arya-vault.example:443?transport=tcp',
          'turn:evil-user:pass@turn.arya-vault.example:3478', // embedded creds must be dropped
          'http://not-turn.example:80', // invalid scheme must be dropped
        ],
        username: '1800000000:dev-1',
        credential: 'validHmacToken==',
      },
      {
        urls: 'turn:missing-auth.example:3478',
        // Missing username/credential -> must be dropped
      },
    ],
    { extraStunUrls: ['stun:stun.cloudflare.com:3478', 'javascript:alert(1)'] },
  );

  assert.equal(cfg.iceTransportPolicy, 'all');
  assert.equal(cfg.bundlePolicy, 'max-bundle');
  assert.equal(cfg.rtcpMuxPolicy, 'require');
  assert.equal(cfg.iceCandidatePoolSize, 2);

  const flatStuns = cfg.iceServers.filter((s) => typeof s.urls === 'string' && s.urls.startsWith('stun:')).map((s) => s.urls);
  assert.equal(flatStuns[0], DEFAULT_STUN_URLS[0]);
  assert.ok(flatStuns.includes('stun:stun1.l.google.com:19302'));
  assert.ok(flatStuns.includes('stun:stun.cloudflare.com:3478'));
  assert.ok(!flatStuns.includes('javascript:alert(1)'));

  const turnEntries = cfg.iceServers.filter((s) => Boolean(s.username));
  assert.equal(turnEntries.length, 1);
  assert.deepEqual(turnEntries[0].urls, [
    'turn:turn.arya-vault.example:3478?transport=udp',
    'turns:turn.arya-vault.example:443?transport=tcp',
  ]);

  const relayForcedCfg = buildRtcConfiguration(cfg.iceServers, { forceRelay: true });
  assert.equal(relayForcedCfg.iceTransportPolicy, 'relay');
});

test('coturn HMAC-SHA1 time-limited credentials validate expiry and detect tampering', () => {
  const sharedSecret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const wrongSecret = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff';
  const nowSec = 1_797_000_000;
  const validUsername = buildCoturnTimeLimitedUsername(nowSec + 1800, 'device-abc');
  const credential = computeNodeCoturnHmacSha1Base64(sharedSecret, validUsername);

  // Authorized check passes
  assert.deepEqual(parseTurnCredentialUsername(validUsername), {
    expiryEpoch: nowSec + 1800,
    deviceId: 'device-abc',
  });
  assert.equal(isTurnUsernameExpired(validUsername, nowSec), false);
  assert.equal(
    constantTimeBase64Equal(credential, computeNodeCoturnHmacSha1Base64(sharedSecret, validUsername)),
    true,
  );

  // Tampered secret fails verification
  const badSecretCred = computeNodeCoturnHmacSha1Base64(wrongSecret, validUsername);
  assert.equal(constantTimeBase64Equal(credential, badSecretCred), false);

  // Tampered expiry timestamp fails HMAC match
  const forgedUsername = buildCoturnTimeLimitedUsername(nowSec + 999999, 'device-abc');
  assert.equal(
    constantTimeBase64Equal(credential, computeNodeCoturnHmacSha1Base64(sharedSecret, forgedUsername)),
    false,
  );

  // Expired timestamp is rejected
  const expiredUsername = buildCoturnTimeLimitedUsername(nowSec - 10, 'device-abc');
  assert.equal(isTurnUsernameExpired(expiredUsername, nowSec), true);
  assert.equal(parseTurnCredentialUsername('malformed-no-colon'), null);

  // Expiry refresh trigger fires within 120s buffer
  const soonIso = new Date(nowSec * 1000 + 90_000).toISOString();
  const farIso = new Date(nowSec * 1000 + 600_000).toISOString();
  assert.equal(isTurnCredentialExpiringSoon(soonIso, nowSec * 1000), true);
  assert.equal(isTurnCredentialExpiringSoon(farIso, nowSec * 1000), false);
});

test('ICE candidate classifier and summary accurately distinguish host, srflx, and TURN relay + protocols', () => {
  const host = classifyIceCandidateString('candidate:1 1 udp 2122260223 192.168.1.24 54122 typ host generation 0');
  const srflx = classifyIceCandidateString('candidate:2 1 udp 1686052607 203.0.113.45 54122 typ srflx raddr 192.168.1.24 rport 54122');
  const relayUdp = classifyIceCandidateString('candidate:3 1 udp 41885439 198.51.100.10 51000 typ relay raddr 203.0.113.45 rport 54122 relayproto udp');
  const relayTls = classifyIceCandidateString('candidate:4 1 tcp 41885439 198.51.100.10 443 typ relay raddr 203.0.113.45 rport 54122 relayproto tls');

  assert.equal(host.kind, 'host');
  assert.equal(host.addressType, 'ipv4');
  assert.equal(srflx.kind, 'srflx');
  assert.equal(relayUdp.relayProtocol, 'udp');
  assert.equal(relayTls.relayProtocol, 'tls');

  const summary = summarizeIceCandidates([host, srflx, relayUdp, relayTls]);
  assert.equal(summary.hostCount, 1);
  assert.equal(summary.srflxCount, 1);
  assert.equal(summary.relayCount, 2);
  assert.deepEqual(summary.relayProtocols, ['udp', 'tls']);
});

test('adaptive RAM profiles and ICE restart fallback policy respect 3GB-8GB constraints and cooldowns', () => {
  const ram3 = selectAdaptiveCallMediaProfile({ totalRamMb: 3072 });
  const ram4 = selectAdaptiveCallMediaProfile({ totalRamMb: 4096 });
  const ram6 = selectAdaptiveCallMediaProfile({ totalRamMb: 6144 });
  const ram8 = selectAdaptiveCallMediaProfile({ totalRamMb: 8192 });
  const severe8 = selectAdaptiveCallMediaProfile({ totalRamMb: 8192, thermalStatus: 'severe' });
  const relay8 = selectAdaptiveCallMediaProfile({ totalRamMb: 8192, usingRelay: true });

  assert.equal(ram3.ramTier, '3gb');
  assert.equal(ram3.width, 480);
  assert.equal(ram4.ramTier, '4gb');
  assert.equal(ram4.width, 640);
  assert.equal(ram6.ramTier, '6gb');
  assert.equal(ram6.width, 960);
  assert.equal(ram8.ramTier, '8gb');
  assert.equal(ram8.width, 1280);
  assert.ok(ram3.maxVideoBitrateBps < ram4.maxVideoBitrateBps);
  assert.ok(ram4.maxVideoBitrateBps < ram6.maxVideoBitrateBps);
  assert.ok(ram6.maxVideoBitrateBps < ram8.maxVideoBitrateBps);
  assert.ok(severe8.maxVideoBitrateBps <= 380_000);
  assert.ok(relay8.maxVideoBitrateBps <= 800_000);

  const firstRestart = shouldAttemptIceRestart({
    phase: 'reconnecting',
    attemptCount: 0,
    lastRestartAtMs: 0,
    nowMs: 100_000,
    turnConfigured: true,
    isCaller: true,
  });
  assert.equal(firstRestart.allow, true);
  assert.equal(firstRestart.preferRelayFallback, false);

  const throttled = shouldAttemptIceRestart({
    phase: 'reconnecting',
    attemptCount: 1,
    lastRestartAtMs: 98_000,
    nowMs: 100_000,
    turnConfigured: true,
    isCaller: false,
  });
  assert.equal(throttled.allow, false);
  assert.equal(throttled.waitMs, 3000);

  const secondRestart = shouldAttemptIceRestart({
    phase: 'reconnecting',
    attemptCount: 1,
    lastRestartAtMs: 90_000,
    nowMs: 100_000,
    turnConfigured: true,
    isCaller: false,
  });
  assert.equal(secondRestart.allow, true);
  assert.equal(secondRestart.sendOffer, true);
  assert.equal(secondRestart.preferRelayFallback, true);
});

test('instant call_ended payload building, parsing, and stale callId guard are idempotent', () => {
  const payload = buildCallEndedSignalPayload({
    callId: 'call-999',
    senderId: 'dev-anup',
    reason: 'hangup',
    timestamp: 1700000000,
  });
  assert.equal(payload.type, 'call_ended');
  const parsed = parseCallEndedSignalPayload(JSON.stringify(payload));
  assert.deepEqual(parsed, payload);
  assert.equal(parseCallEndedSignalPayload(JSON.stringify({ type: 'video_filter' })), null);

  const closed = new Set(['call-999']);
  assert.equal(shouldIgnoreClosedCall('call-999', closed), true);
  assert.equal(shouldIgnoreClosedCall('call-1000', closed), false);
});

test('60fps video capture constraints, maintain-framerate profile, and codec preference ordering', () => {
  const ram8 = selectAdaptiveCallMediaProfile({ totalRamMb: 8192 });
  assert.equal(ram8.frameRate, 60);
  assert.equal(ram8.idealFrameRate, 60);
  assert.equal(ram8.minFrameRate, 30);
  assert.equal(ram8.degradationPreference, 'maintain-framerate');

  const constraints = buildVideoCaptureConstraints(ram8);
  assert.deepEqual(constraints.frameRate, { ideal: 60, min: 30 });
  assert.deepEqual(constraints.width, { ideal: 1280 });
  assert.deepEqual(constraints.height, { ideal: 720 });

  const ordered = orderPreferredVideoCodecs([
    { mimeType: 'video/AV1' },
    { mimeType: 'video/VP9' },
    { mimeType: 'video/H264' },
    { mimeType: 'video/VP8' },
  ]);
  assert.deepEqual(
    ordered.map((c) => c.mimeType),
    ['video/H264', 'video/VP8', 'video/VP9', 'video/AV1'],
  );
});
