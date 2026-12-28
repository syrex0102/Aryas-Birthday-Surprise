import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLOWER_SPECIES_CATALOG,
  FLOWER_THEME_CATALOG,
  RIBBON_CATALOG,
  getFlowerColorVariant,
  getFlowerSpecies,
  getFlowerTheme,
} from '../flowerCatalog.ts';
import {
  MAX_BOUQUET_STEMS,
  MAX_MESSAGE_CHARS,
  buildBouquetScenePlan,
  clampGraphemeString,
  countGraphemeChars,
  createDefaultBouquetConfig,
  extractSyncedFlowerGifts,
  filterGalleryFlowerGifts,
  getTotalStemCount,
  mergeFlowerGiftLists,
  parseSyncedFlowerGiftRecord,
  resolveSakuraParticleBudget,
  sanitizeBouquetConfig,
  serializeFlowerGiftRecord,
  summarizeBouquetLabel,
  toSharedFlowerRecordId,
} from '../flowerBouquetModel.ts';

test('All 11 botanical flower varieties, 8 themes, and 6 ribbons are distinct and properly configured', () => {
  assert.equal(FLOWER_SPECIES_CATALOG.length, 11);
  const ids = new Set(FLOWER_SPECIES_CATALOG.map((f) => f.id));
  for (const required of [
    'rose',
    'tulip',
    'sakura',
    'lily',
    'daisy',
    'sunflower',
    'lavender',
    'orchid',
    'hydrangea',
    'peony',
    'chafa',
  ]) {
    assert.ok(ids.has(required), `Missing required flower species ${required}`);
  }

  const chafa = getFlowerSpecies('chafa');
  assert.equal(chafa.supportsCluster, true);
  assert.equal(chafa.colors.length, 4);
  for (const colorId of ['white-gold', 'soft-pink', 'yellow', 'cream-ivory']) {
    assert.ok(chafa.colors.some((c) => c.id === colorId), `Chafa missing color ${colorId}`);
  }
  assert.equal(getFlowerColorVariant('chafa', 'white-gold').centerPrimary, '#FFB800');

  assert.equal(FLOWER_THEME_CATALOG.length, 8);
  assert.equal(getFlowerTheme('cherry-blossom-garden').defaultSakuraPetalFall, true);

  assert.equal(RIBBON_CATALOG.length, 6);
});

test('Bouquet scene solver clamps bounds safely across empty, single, and max bouquets', () => {
  const empty = sanitizeBouquetConfig({ ...createDefaultBouquetConfig(), flowers: [] });
  const emptyPlan = buildBouquetScenePlan(empty, { width: 320, height: 340 });
  assert.equal(emptyPlan.nodes.length, 0);
  assert.ok(emptyPlan.totalRevealDurationMs > 0);
  assert.equal(summarizeBouquetLabel(empty), 'Empty Bouquet');

  const overstuffed = sanitizeBouquetConfig({
    ...createDefaultBouquetConfig(),
    arrangement: 'wild-garden',
    size: 'large',
    flowers: [
      { speciesId: 'chafa', colorId: 'soft-pink', quantity: 10, clusterMode: true },
      { speciesId: 'rose', colorId: 'deep-red', quantity: 10 },
      { speciesId: 'sunflower', colorId: 'golden', quantity: 10 },
    ],
  });
  assert.equal(getTotalStemCount(overstuffed), MAX_BOUQUET_STEMS);

  const plan = buildBouquetScenePlan(overstuffed, { width: 320, height: 350 });
  assert.equal(plan.nodes.length, MAX_BOUQUET_STEMS);
  for (const n of plan.nodes) {
    assert.ok(n.headX >= 38 && n.headX <= 320 - 38, `headX out of bounds: ${n.headX}`);
    assert.ok(n.headY >= 46 && n.headY < plan.bindingPoint.y, `headY invalid: ${n.headY}`);
    assert.ok(n.stemDelayMs < n.leafDelayMs && n.leafDelayMs < n.budDelayMs && n.budDelayMs < n.bloomDelayMs);
  }
});

test('Sakura petal fall particle budget scales cleanly across tiers, low effects, and reduced motion', () => {
  const high = resolveSakuraParticleBudget({
    enabled: true,
    tier: 'high',
    reducedMotion: false,
    lowEffectsMode: false,
  });
  const lowEff = resolveSakuraParticleBudget({
    enabled: true,
    tier: 'high',
    reducedMotion: false,
    lowEffectsMode: true,
  });
  const reduced = resolveSakuraParticleBudget({
    enabled: true,
    tier: 'high',
    reducedMotion: true,
    lowEffectsMode: false,
  });

  assert.equal(high.active, true);
  assert.ok(high.petalCount > lowEff.petalCount && lowEff.petalCount > 0);
  assert.equal(reduced.active, false);
  assert.equal(reduced.petalCount, 0);
});

test('Unicode emojis and long message inputs clamp safely and E2EE bouquet sync deduplicates cleanly', () => {
  const emojis = '🌸✨💐'.repeat(150);
  const clamped = clampGraphemeString(emojis + '\u0000\u0007', MAX_MESSAGE_CHARS);
  assert.equal(countGraphemeChars(clamped), MAX_MESSAGE_CHARS);
  assert.ok(!clamped.includes('\u0000'));

  const def = createDefaultBouquetConfig();
  const gift = {
    id: 'gift-abc123',
    bouquet: def,
    senderRole: 'primary',
    recipientRole: 'paired',
    createdAtIso: '2026-12-28T10:00:00.000Z',
    updatedAtIso: '2026-12-28T10:01:00.000Z',
    rev: 2,
    deliveryStatus: 'sent',
    savedInGalleryAtIso: '2026-12-28T10:02:00.000Z',
    deletedAtIso: null,
  };

  const wire = serializeFlowerGiftRecord(gift);
  const parsed = parseSyncedFlowerGiftRecord({
    id: toSharedFlowerRecordId(gift.id),
    ownerRole: 'primary',
    updatedAt: gift.updatedAtIso,
    deletedAt: null,
    data: wire,
  });
  assert.ok(parsed);
  assert.equal(parsed.id, gift.id);
  assert.equal(parsed.bouquet.flowers[0].speciesId, 'chafa');

  // Deduplication and Created/Received Gallery filters
  const receivedGift = {
    ...gift,
    id: 'gift-rx-999',
    senderRole: 'paired',
    recipientRole: 'primary',
    savedInGalleryAtIso: '2026-12-28T11:00:00.000Z',
  };
  const syncedExtracted = extractSyncedFlowerGifts([
    {
      id: toSharedFlowerRecordId(gift.id),
      recordType: 'memory_moment',
      ownerDeviceId: 'dev-1',
      ownerRole: 'primary',
      unlockAt: null,
      timeLocked: false,
      data: wire,
      deletedAt: null,
      createdAt: gift.createdAtIso,
      updatedAt: gift.updatedAtIso,
    },
  ]);
  const merged = mergeFlowerGiftLists([gift, receivedGift], syncedExtracted);
  assert.equal(merged.length, 2);
  assert.equal(filterGalleryFlowerGifts(merged, 'primary', 'all').length, 2);
  assert.equal(filterGalleryFlowerGifts(merged, 'primary', 'created').length, 1);
  assert.equal(filterGalleryFlowerGifts(merged, 'primary', 'received').length, 1);
  assert.equal(filterGalleryFlowerGifts(merged, 'primary', 'received')[0].id, 'gift-rx-999');
});
