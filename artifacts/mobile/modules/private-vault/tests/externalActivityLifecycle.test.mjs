import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateBackgroundTransition } from '../callBiometricPolicy.ts';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(testDir, '..', '..', '..');

test('share, document picker, and permission flows preserve unlocked session without locking or clearing', () => {
  for (const activity of ['share', 'picker', 'permission']) {
    const decision = evaluateBackgroundTransition({
      unlocked: true,
      provisioningVisible: false,
      pairingVisible: false,
      externalActivity: activity,
      activeCall: null,
    });
    assert.deepEqual(decision, {
      preserveUnlockInMemory: true,
      shouldClearPrivateContent: false,
      shouldLockVault: false,
      restorePairingOnActive: false,
    });
  }
});

test('all Export, Import, Share, and DocumentPicker call sites guard external Android activity transitions', () => {
  const mustGuard = [
    'components/backup/DataBackupModal.tsx',
    'components/diary/DiaryStoryBookModal.tsx',
    'components/common/RealPaintStudio.tsx',
    'components/messenger/MessengerExtraPanelModal.tsx',
    'components/messenger/SanctuaryTrustAndVaultModal.tsx',
    'app/profile-photo.tsx',
    'app/call-settings.tsx',
  ];
  for (const rel of mustGuard) {
    const src = fs.readFileSync(path.join(mobileRoot, rel), 'utf8');
    assert.ok(
      src.includes('runWithExternalActivity'),
      `${rel} must wrap external Android pickers/shares in runWithExternalActivity`,
    );
  }
});

test('PrivateContentGate never forces a router redirect back to Home while inside (tabs)', () => {
  const gateSrc = fs.readFileSync(
    path.join(mobileRoot, 'modules/private-vault/PrivateContentGate.tsx'),
    'utf8',
  );
  assert.ok(gateSrc.includes("useSegments"), 'PrivateContentGate must check active route segments');
  assert.ok(gateSrc.includes("segments[0] === '(tabs)'"), 'Tab routes must not fire <Redirect href="/(tabs)" />');
});
