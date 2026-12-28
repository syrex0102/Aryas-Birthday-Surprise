import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateBackgroundTransition } from '../callBiometricPolicy.ts';
import {
  evaluateSevenTapProgress,
  resolvePostUnlockTabRoute,
  sanitizeAppStackRoute,
  sanitizeTabRouteName,
  VALID_TAB_ROUTES,
} from '../../../services/navigation/lastSectionNavigation.ts';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(testDir, '..', '..', '..');

test('ordinary temporary background switching preserves unlocked navigation tree while locked state stays locked', () => {
  const tempSwitch = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: null,
    activeCall: null,
  });
  assert.deepEqual(tempSwitch, {
    preserveUnlockInMemory: true,
    shouldClearPrivateContent: false,
    shouldLockVault: false,
    restorePairingOnActive: false,
  });

  const lockedApp = evaluateBackgroundTransition({
    unlocked: false,
    provisioningVisible: false,
    pairingVisible: false,
    externalActivity: null,
    activeCall: null,
  });
  assert.deepEqual(lockedApp, {
    preserveUnlockInMemory: false,
    shouldClearPrivateContent: false,
    shouldLockVault: true,
    restorePairingOnActive: false,
  });

  const sensitivePairingIdle = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: true,
    externalActivity: null,
    activeCall: null,
  });
  assert.equal(sensitivePairingIdle.shouldLockVault, true);
  assert.equal(sensitivePairingIdle.preserveUnlockInMemory, false);

  const sharingPairingQr = evaluateBackgroundTransition({
    unlocked: true,
    provisioningVisible: false,
    pairingVisible: true,
    externalActivity: 'share',
    activeCall: null,
  });
  assert.equal(sharingPairingQr.preserveUnlockInMemory, true);
  assert.equal(sharingPairingQr.restorePairingOnActive, true);
});

test('last valid bottom tab sanitization and post-unlock resolution cover all 8 tabs safely', () => {
  for (const tab of VALID_TAB_ROUTES) {
    assert.equal(sanitizeTabRouteName(tab), tab);
    assert.equal(
      resolvePostUnlockTabRoute({ inMemoryTab: null, persistedTab: tab }),
      tab,
    );
  }

  assert.equal(sanitizeTabRouteName('unknown-route'), 'index');
  assert.equal(sanitizeTabRouteName(null), 'index');
  assert.equal(
    resolvePostUnlockTabRoute({ inMemoryTab: 'gallery', persistedTab: 'diary' }),
    'gallery',
  );
  assert.equal(
    resolvePostUnlockTabRoute({ inMemoryTab: 'index', persistedTab: 'melody' }),
    'index',
  );
  assert.equal(
    resolvePostUnlockTabRoute({ inMemoryTab: null, persistedTab: 'letters' }),
    'letters',
  );
});

test('7-tap Arya gesture triggers auth only on 7th timely tap and ignores duplicate concurrent taps', () => {
  let count = 0;
  let lastAt = 0;
  const start = 1_750_000_000_000;

  for (let i = 1; i <= 6; i += 1) {
    const step = evaluateSevenTapProgress({
      previousCount: count,
      previousTapAtMs: lastAt,
      nowMs: start + i * 180,
      authInFlight: false,
    });
    assert.equal(step.shouldTriggerAuth, false);
    assert.equal(step.nextCount, i);
    count = step.nextCount;
    lastAt = step.nextLastAtMs;
  }

  // 7th tap triggers auth and resets tap counter cleanly
  const seventh = evaluateSevenTapProgress({
    previousCount: count,
    previousTapAtMs: lastAt,
    nowMs: start + 7 * 180,
    authInFlight: false,
  });
  assert.equal(seventh.shouldTriggerAuth, true);
  assert.equal(seventh.nextCount, 0);

  // Additional tap while biometric prompt is still active must not stack another prompt
  const extraTapDuringAuth = evaluateSevenTapProgress({
    previousCount: 6,
    previousTapAtMs: start + 1500,
    nowMs: start + 1650,
    authInFlight: true,
  });
  assert.equal(extraTapDuringAuth.shouldTriggerAuth, false);

  // Slow gap > 1800ms restarts tap count from 1
  const timedOutGap = evaluateSevenTapProgress({
    previousCount: 5,
    previousTapAtMs: start,
    nowMs: start + 2500,
    authInFlight: false,
  });
  assert.equal(timedOutGap.nextCount, 1);
  assert.equal(timedOutGap.shouldTriggerAuth, false);
});

test('TabLayout uses post-unlock router.replace restoration and PrivateAccessContext guards background timeout and concurrent unlock', () => {
  const layoutSrc = fs.readFileSync(path.join(mobileRoot, 'app/(tabs)/_layout.tsx'), 'utf8');
  assert.ok(layoutSrc.includes('resolvePostUnlockTabRoute'));
  assert.ok(layoutSrc.includes('pendingRestoreTabRef'));
  assert.ok(layoutSrc.includes('router.replace(`/(tabs)/${target}`'));
  assert.ok(layoutSrc.includes('ActiveTabPersistence'));
  assert.ok(layoutSrc.includes('suppressPersist'));
  assert.ok(layoutSrc.includes('evaluateSevenTapProgress'));

  const ctxSrc = fs.readFileSync(
    path.join(mobileRoot, 'modules/private-vault/PrivateAccessContext.tsx'),
    'utf8',
  );
  assert.ok(ctxSrc.includes('activatingAccessRef.current'));
  assert.ok(ctxSrc.includes('Date.now() - quickAwayAt > INACTIVITY_TIMEOUT_MS'));

  const manifestPluginSrc = fs.readFileSync(
    path.join(mobileRoot, 'plugins/with-private-vault.js'),
    'utf8',
  );
  assert.ok(manifestPluginSrc.includes("android:alwaysRetainTaskState"));
  assert.ok(manifestPluginSrc.includes("android:launchMode"));

  assert.equal(sanitizeAppStackRoute('/messenger'), '/messenger');
  assert.equal(sanitizeAppStackRoute('/games?tab=all'), '/games');
  assert.equal(sanitizeAppStackRoute('/(tabs)/gallery'), null);
  assert.equal(sanitizeAppStackRoute('/unknown-route'), null);

  const navSrc = fs.readFileSync(
    path.join(mobileRoot, 'services/navigation/lastSectionNavigation.ts'),
    'utf8',
  );
  assert.ok(navSrc.includes('removeItem(LAST_SECTION_STORAGE_KEY)'));
  assert.ok(navSrc.includes('removeItem(LAST_APP_ROUTE_STORAGE_KEY)'));
  assert.ok(!navSrc.includes('AsyncStorage.setItem(LAST_SECTION_STORAGE_KEY'));
  assert.ok(!navSrc.includes('AsyncStorage.setItem(LAST_APP_ROUTE_STORAGE_KEY'));
});
