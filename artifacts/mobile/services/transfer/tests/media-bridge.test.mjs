import test from 'node:test';
import assert from 'node:assert/strict';

import {
  attachFeatureTag,
  createMediaAssetRecord,
  findDuplicateMediaAssets,
  relinkDeviceMediaUri,
} from '../../media/sharedMediaManager.ts';
import {
  markChunkVerifiedInSession,
  sanitizeSafeMediaFilename,
  selectBestTransferTransport,
  sliceByteRanges,
  transitionTransferSession,
} from '../transferProtocol.ts';
import {
  BoundedIdempotencySet,
  DOMAIN_CONFLICT_POLICIES,
  UNIVERSAL_SYNC_SCHEMA_VERSION,
  checkPeerSchemaCompatibility,
  validateSyncEnvelope,
} from '../../sync/universalSyncEngine.ts';

test('Shared Media Manager tracks per-device URIs, relinks safely, and finds SHA-256 duplicates', () => {
  let asset = createMediaAssetRecord({
    assetId: 'asset-movie-1',
    ownerRole: 'primary',
    deviceId: 'dev-a',
    localUri: 'content://movies/kimi_no_na_wa.mkv',
    fileName: 'Your Name.mkv',
    mimeType: 'video/x-matroska',
    byteSize: 1_500_000_000,
    sha256Hex: 'a'.repeat(64),
    storageDescriptor: 'external_saf',
    feature: 'cinema',
  });
  assert.equal(asset.kind, 'video');
  assert.equal(asset.localUriByDevice['dev-b'], undefined);

  asset = attachFeatureTag(asset, 'museum');
  assert.deepEqual(asset.sourceFeatures, ['cinema', 'museum']);

  const dups = findDuplicateMediaAssets([asset], 'A'.repeat(64), 1_500_000_000);
  assert.equal(dups.length, 1);

  asset = relinkDeviceMediaUri(asset, 'dev-a', 'content://movies/moved/YourName.mkv', 1_500_000_000);
  assert.equal(asset.missingRelinkNeeded, false);
  assert.equal(asset.availabilityByDevice['dev-a'], 'ready');
});

test('Transfer state machine prevents Cancelled -> Completed and enforces full SHA-256 chunk verification', () => {
  const base = {
    transferId: 'tx-1',
    schemaVersion: 1,
    assetId: 'asset-1',
    direction: 'sending',
    senderDeviceId: 'dev-a',
    recipientDeviceId: 'dev-b',
    fileName: 'clip.mp4',
    mimeType: 'video/mp4',
    byteSize: 600_000,
    expectedSha256: 'b'.repeat(64),
    sourceUri: 'file:///clip.mp4',
    destinationTreeUri: null,
    destinationLabel: 'Movies/Arya Cinema',
    finalUri: null,
    transport: 'local_wifi_direct',
    chunkSizeBytes: 256 * 1024,
    totalChunks: 3,
    verifiedChunks: [],
    bytesTransferred: 0,
    measuredBytesPerSec: 0,
    etaSeconds: null,
    state: 'Queued',
    collisionPolicy: 'keep_both',
    retryCount: 0,
    errorCode: null,
    errorMessage: null,
    recommendedAction: null,
    createdAt: '2026-12-31T10:00:00.000Z',
    updatedAt: '2026-12-31T10:00:00.000Z',
    completedAt: null,
  };

  let cancelled = transitionTransferSession(base, 'Cancelled');
  cancelled = transitionTransferSession(cancelled, 'Completed');
  assert.equal(cancelled.state, 'Cancelled');

  let active = transitionTransferSession(base, 'Preparing');
  active = transitionTransferSession(active, 'Negotiating');
  active = transitionTransferSession(active, 'Connecting');
  active = transitionTransferSession(active, 'Transferring');
  active = markChunkVerifiedInSession(active, 0, 256 * 1024, 1000);
  active = markChunkVerifiedInSession(active, 1, 256 * 1024, 2000);
  active = transitionTransferSession(active, 'Verifying');
  active = transitionTransferSession(active, 'Finalizing');
  // Trying to complete before chunk #2 finishes fails cleanly
  const premature = transitionTransferSession(active, 'Completed');
  assert.equal(premature.state, 'Failed');

  active = transitionTransferSession(active, 'Preparing');
  active = transitionTransferSession(active, 'Negotiating');
  active = transitionTransferSession(active, 'Connecting');
  active = transitionTransferSession(active, 'Transferring');
  active = markChunkVerifiedInSession(active, 2, 600_000 - 512 * 1024, 2500);
  active = transitionTransferSession(active, 'Verifying');
  active = transitionTransferSession(active, 'Finalizing');
  active = transitionTransferSession(active, 'Completed');
  assert.equal(active.state, 'Completed');
});

test('Automatic route selection prioritizes LAN -> WebRTC P2P -> TURN -> Vault Relay -> Unavailable and respects Wi-Fi only', () => {
  assert.equal(
    selectBestTransferTransport({
      localWifiReachable: true,
      webrtcDirectAvailable: true,
      turnRelayAvailable: true,
      vaultRelayAvailable: true,
      byteSize: 2_000_000_000,
      onWifi: true,
      wifiOnlyPreference: true,
    }).transport,
    'local_wifi_direct',
  );
  assert.equal(
    selectBestTransferTransport({
      localWifiReachable: false,
      webrtcDirectAvailable: true,
      turnRelayAvailable: true,
      vaultRelayAvailable: true,
      byteSize: 2_000_000_000,
      onWifi: false,
      wifiOnlyPreference: true,
    }).blockedByWifiPolicy,
    true,
  );
  assert.equal(
    selectBestTransferTransport({
      localWifiReachable: false,
      webrtcDirectAvailable: false,
      turnRelayAvailable: false,
      vaultRelayAvailable: true,
      byteSize: 2_000_000_000,
      onWifi: false,
      wifiOnlyPreference: false,
    }).transport,
    'unavailable',
  );
});

test('Universal sync engine validates schemas, deduplicates eventIds, and sanitizes filenames', () => {
  const dedup = new BoundedIdempotencySet(64);
  assert.equal(dedup.mark('ev-1'), true);
  assert.equal(dedup.mark('ev-1'), false);
  assert.equal(dedup.has('ev-1'), true);

  assert.equal(
    validateSyncEnvelope({
      eventId: 'ev-1234',
      schemaVersion: UNIVERSAL_SYNC_SCHEMA_VERSION,
      domain: 'cinema',
      sessionId: 'sess-1',
      senderDeviceId: 'dev-a',
      seq: 3,
      createdAt: '2026-12-31T10:00:00.000Z',
      payload: { type: 'PLAY' },
    }),
    true,
  );
  assert.equal(DOMAIN_CONFLICT_POLICIES.read_receipts, 'monotonic_non_downgrade');
  assert.equal(checkPeerSchemaCompatibility(99).requiresUpgrade, true);
  assert.equal(sanitizeSafeMediaFilename('../../etc/passwd'), 'passwd');
});

test('sliceByteRanges partitions multi-hundred-KB movie chunks into 48 KB WebRTC slices without gaps', () => {
  const chunkLen = 512 * 1024;
  const baseOffset = 1024 * 1024;
  const slices = sliceByteRanges(baseOffset, chunkLen, 48 * 1024);
  assert.equal(slices.length, 11);
  assert.equal(slices[0].offset, baseOffset);
  assert.equal(slices[0].length, 48 * 1024);
  const covered = slices.reduce((sum, s) => sum + s.length, 0);
  assert.equal(covered, chunkLen);
  for (let i = 1; i < slices.length; i += 1) {
    assert.equal(slices[i].offset, slices[i - 1].offset + slices[i - 1].length);
  }
});
