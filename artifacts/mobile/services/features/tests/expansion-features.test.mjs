import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildStudioExportFileName,
  clampStudioZoom,
  COUPLE_TEMPLATES,
  computeCollageSlotRects,
  nextRotationQuarterTurn,
} from '../../studio/photoStudioModel.ts';
import {
  applyBottleDeliveryAck,
  applyBottleOpenOnce,
  buildRelationshipMuseumHalls,
  clampBrightness,
  evaluateCapsuleUnlock,
  isLowMemoryMuseumFallbackRecommended,
  isValidMapCoordinate,
  MAP_REGIONS,
  MOOD_LIGHT_PRESETS,
  projectMapPinToCanvas,
  resolveBottleStatus,
  shouldAcceptMoodLightUpdate,
} from '../expansionFeaturesModel.ts';

test('Couple Photo Studio computes non-overlapping collage geometry, rotations, and non-destructive export names', () => {
  const quad = computeCollageSlotRects('quad-memories', 400, 500, 16, 10);
  assert.equal(quad.length, 4);
  assert.ok(quad[1].x >= quad[0].x + quad[0].width + 10);
  assert.ok(quad[2].y >= quad[0].y + quad[0].height + 10);

  const trio = computeCollageSlotRects('trio-editorial', 400, 500, 16, 10);
  assert.equal(trio.length, 3);
  assert.ok(trio[0].width > trio[1].width);

  assert.equal(nextRotationQuarterTurn(0), 90);
  assert.equal(nextRotationQuarterTurn(270), 0);
  assert.equal(clampStudioZoom(10), 2.4);
  assert.equal(COUPLE_TEMPLATES.length >= 4, true);

  const name = buildStudioExportFileName('Date Night Polaroid!', Date.UTC(2026, 11, 31, 14, 5, 9));
  assert.equal(name, 'date-night-polaroid-20261231-140509.jpg');
});

test('Message in a Bottle lifecycle transitions and idempotent delivery/open receipts', () => {
  const nowMs = Date.UTC(2026, 11, 31, 12, 0, 0);
  const base = {
    id: 'bot-1',
    title: 'Ocean Note',
    body: 'Thinking of you',
    bottleTheme: 'ocean-drift',
    fromRole: 'primary',
    toRole: 'paired',
    unlockAtIso: null,
    sentAtIso: '2026-12-31T10:00:00.000Z',
    deliveredAtIso: null,
    openedAtIso: null,
    rev: 1,
    createdAt: '2026-12-31T10:00:00.000Z',
    updatedAt: '2026-12-31T10:00:00.000Z',
  };

  assert.equal(resolveBottleStatus(base, 'primary', nowMs), 'sent');
  assert.equal(resolveBottleStatus(base, 'paired', nowMs), 'available');

  const acked = applyBottleDeliveryAck(base, '2026-12-31T10:01:00.000Z');
  assert.equal(resolveBottleStatus(acked, 'primary', nowMs), 'delivered');
  // Duplicate ack must not overwrite first deliveredAtIso
  assert.equal(applyBottleDeliveryAck(acked, '2026-12-31T12:00:00.000Z').deliveredAtIso, '2026-12-31T10:01:00.000Z');

  const opened = applyBottleOpenOnce(acked, '2026-12-31T10:05:00.000Z');
  assert.equal(opened.openedAtIso, '2026-12-31T10:05:00.000Z');
  assert.equal(opened.rev, 2);
  // Duplicate open must stay idempotent
  const openedTwice = applyBottleOpenOnce(opened, '2026-12-31T11:00:00.000Z');
  assert.equal(openedTwice.openedAtIso, '2026-12-31T10:05:00.000Z');
  assert.equal(openedTwice.rev, 2);
});

test('Future Time Capsule blocks local-clock spoofing offline and respects server lock & UTC boundaries', () => {
  const unlockAtIso = '2027-02-14T00:00:00.000Z';
  const beforeMs = Date.UTC(2027, 1, 13, 23, 59, 0);
  const afterMs = Date.UTC(2027, 1, 14, 0, 1, 0);

  // Server timeLocked always blocks recipient
  assert.equal(
    evaluateCapsuleUnlock({
      capsule: { unlockAtIso, timeLocked: true, openedAtIso: null, fromRole: 'primary' },
      viewerRole: 'paired',
      trustedNowMs: afterMs,
      hasTrustedServerTime: true,
      isOnline: true,
    }).reason,
    'server_locked',
  );

  // Offline without trusted server timestamp blocks recipient unlock even if phone clock is bumped
  assert.equal(
    evaluateCapsuleUnlock({
      capsule: { unlockAtIso, timeLocked: false, openedAtIso: null, fromRole: 'primary' },
      viewerRole: 'paired',
      trustedNowMs: afterMs,
      hasTrustedServerTime: false,
      isOnline: false,
    }).reason,
    'offline_verification_required',
  );

  // Before unlock instant blocks cleanly
  const beforeEval = evaluateCapsuleUnlock({
    capsule: { unlockAtIso, timeLocked: false, openedAtIso: null, fromRole: 'primary' },
    viewerRole: 'paired',
    trustedNowMs: beforeMs,
    hasTrustedServerTime: true,
    isOnline: true,
  });
  assert.equal(beforeEval.unlocked, false);
  assert.equal(beforeEval.remainingMs, 60_000);

  // After trusted unlock instant reveals cleanly
  const afterEval = evaluateCapsuleUnlock({
    capsule: { unlockAtIso, timeLocked: false, openedAtIso: null, fromRole: 'primary' },
    viewerRole: 'paired',
    trustedNowMs: afterMs,
    hasTrustedServerTime: true,
    isOnline: true,
  });
  assert.equal(afterEval.unlocked, true);
  assert.equal(afterEval.reason, 'ready');
});

test('Memory Map coordinate validation, projection bounds, Mood Lights ordering, and Museum halls stay safe', () => {
  assert.equal(isValidMapCoordinate(19.076, 72.8777), true);
  assert.equal(isValidMapCoordinate(91, 0), false);
  const pt = projectMapPinToCanvas(19.076, 72.8777, MAP_REGIONS[1], 320, 260, 20);
  assert.ok(pt.x >= 20 && pt.x <= 300);
  assert.ok(pt.y >= 20 && pt.y <= 240);

  assert.equal(MOOD_LIGHT_PRESETS.length >= 6, true);
  assert.equal(clampBrightness(0.01), 0.15);
  assert.equal(clampBrightness(2.5), 1.0);

  const curLight = {
    id: 'mood-room',
    presetId: 'romantic-violet',
    primaryHex: '#8B5CF6',
    secondaryHex: '#EC4899',
    brightness: 0.85,
    ambientPulse: true,
    seq: 5,
    updatedByRole: 'primary',
    updatedAtIso: '2026-12-31T10:00:00.000Z',
  };
  assert.equal(shouldAcceptMoodLightUpdate(curLight, { ...curLight, seq: 4 }), false);
  assert.equal(shouldAcceptMoodLightUpdate(curLight, { ...curLight, seq: 6 }), true);

  assert.equal(isLowMemoryMuseumFallbackRecommended('low'), true);
  assert.equal(isLowMemoryMuseumFallbackRecommended('medium'), false);

  const halls = buildRelationshipMuseumHalls({
    lettersCount: 1550,
    lettersReadCount: 120,
    shayariCount: 1550,
    shayariReadCount: 95,
    galleryPhotos: [{ id: 1, assetId: 'img-1', title: 'Pink Room' }],
    milestones: [{ id: 'jm-1', title: 'First Meet', caption: 'Sweet', dateYmd: '2026-10-01', photoId: 1 }],
    scrapbooks: [],
    stars: [],
    tracksCount: 23,
    savedBouquetsCount: 2,
    voiceCount: 1,
  });
  assert.equal(halls.length, 5);
  assert.ok(halls[0].description.includes('1550'));
  // Wing III preserves original gallery photo assetId references unchanged
  const wing3 = halls.find((h) => h.id === 'gallery');
  assert.equal(wing3?.exhibits[0]?.assetId, 'img-1');
  // Wing IV separates Aaru's Melody Jukebox and Private Voice Vault exhibits cleanly
  const wing4 = halls.find((h) => h.id === 'voices-melody');
  assert.equal(wing4?.exhibits[0]?.id, 'ex-melody-hall');
  assert.equal(wing4?.exhibits[1]?.id, 'ex-voice-hall');
});
