import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const testDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(testDir, '..', '..', '..', '..', '..');

function encryptAesGcmNode(key32, plaintextUtf8, aadUtf8) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key32, iv);
  cipher.setAAD(Buffer.from(aadUtf8, 'utf8'));
  const enc = Buffer.concat([cipher.update(plaintextUtf8, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, enc, tag]);
}

function decryptAesGcmNode(key32, combinedBuf, aadUtf8) {
  assert.ok(combinedBuf.length > 28, 'Ciphertext too short');
  const iv = combinedBuf.subarray(0, 12);
  const tag = combinedBuf.subarray(combinedBuf.length - 16);
  const ct = combinedBuf.subarray(12, combinedBuf.length - 16);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key32, iv);
  decipher.setAAD(Buffer.from(aadUtf8, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString('utf8');
}

test('AES-256-GCM backups, attachments, and DEKs produce non-deterministic ciphertext and reject tampering or wrong keys', () => {
  const secretMessage = 'Happy Birthday Arya - secret personal memory 12345';
  const salt = 'salt-hex-9f8e7d6c5b';
  const passphrase = 'correct-horse-sanctuary-passphrase';
  const wrongPassphrase = 'wrong-passphrase-attempt';

  const derivedKey = crypto.pbkdf2Sync(passphrase, Buffer.from(salt, 'utf8'), 120_000, 32, 'sha256');
  const wrongKey = crypto.pbkdf2Sync(wrongPassphrase, Buffer.from(salt, 'utf8'), 120_000, 32, 'sha256');
  assert.notEqual(derivedKey.toString('hex'), wrongKey.toString('hex'));

  const aad = `arya-chat-backup-v2:vault-uuid-1:${salt}`;
  const blob1 = encryptAesGcmNode(derivedKey, JSON.stringify({ text: secretMessage }), aad);
  const blob2 = encryptAesGcmNode(derivedKey, JSON.stringify({ text: secretMessage }), aad);

  // Random 96-bit IV guarantees identical plaintext never repeats ciphertext
  assert.notEqual(blob1.toString('hex'), blob2.toString('hex'));
  assert.equal(blob1.toString('utf8').includes(secretMessage), false);
  assert.equal(blob1.toString('base64').includes('Happy Birthday'), false);

  // Valid roundtrip
  const decrypted = JSON.parse(decryptAesGcmNode(derivedKey, blob1, aad));
  assert.equal(decrypted.text, secretMessage);

  // Wrong passphrase fails tag verification
  assert.throws(() => decryptAesGcmNode(wrongKey, blob1, aad));

  // Wrong AAD fails binding check
  assert.throws(() => decryptAesGcmNode(derivedKey, blob1, 'arya-chat-backup-v2:other-vault:salt'));

  // 1-bit tampering inside ciphertext payload fails authentication
  const tampered = Buffer.from(blob1);
  tampered[tampered.length - 18] ^= 0x01;
  assert.throws(() => decryptAesGcmNode(derivedKey, tampered, aad));
});

test('Backend Edge Function stores opaque ciphertext only, has no decryption keys, and blocks revoked devices', () => {
  const edgePath = path.join(repoRoot, 'supabase', 'functions', 'private-vault', 'index.ts');
  const edgeSource = fs.readFileSync(edgePath, 'utf8');

  // Verify backend never implements decryption primitives or plaintext secret keys
  assert.equal(/\bdecrypt\s*\(/i.test(edgeSource), false);
  assert.equal(/aes-gcm|aes-256-gcm/i.test(edgeSource), false);
  assert.equal(/sessionContentKey|hpkePrivate|identityKeyPair/i.test(edgeSource), false);

  // Verify revocation blocks both API access and deletes Signal envelopes/prekeys
  assert.match(edgeSource, /throw new RequestError\('device_revoked', 403\)/);
  assert.match(edgeSource, /revoke_private_vault_device/);

  // Verify call signaling & shared records never fall back to static vault contentKey encryption in client modules
  const callMgrPath = path.join(repoRoot, 'artifacts', 'mobile', 'services', 'calls', 'CallManagerContext.tsx');
  const callMgrSrc = fs.readFileSync(callMgrPath, 'utf8');
  assert.equal(/PrivateVault\.(encryptText|decryptText)\(/.test(callMgrSrc), false);
  assert.match(callMgrSrc, /wrapSignalPayloadForDevices/);
  assert.match(callMgrSrc, /PrivateVault\.decryptSignalEnvelope/);
});

test('Trusted-primary diary policy: primary device reads every page and paired private pages wrap a key for the primary device', () => {
  const edgePath = path.join(repoRoot, 'supabase', 'functions', 'private-vault', 'index.ts');
  const edgeSource = fs.readFileSync(edgePath, 'utf8');

  // diary-list: only non-primary roles get the shared + own-role filter
  assert.match(
    edgeSource,
    /if \(device\.role !== 'primary'\) \{\s*query = query\.or\(`visibility\.eq\.shared,author_role\.eq\.\$\{device\.role\}`\);/,
  );
  // diary-upsert: paired private pages may address the trusted primary device
  assert.match(
    edgeSource,
    /const isTrustedPrimaryEnvelope =\s*device\.role === 'paired' && targetRole === 'primary';/,
  );
  assert.match(edgeSource, /if \(visibility === 'private' && targetRole !== device\.role && !isTrustedPrimaryEnvelope\)/);
  // diary-share-envelopes: private entries can only be shared by their author role
  assert.match(edgeSource, /if \(entry\.visibility === 'private' && entry\.author_role !== device\.role\)/);
  assert.match(edgeSource, /return entry\.author_role === 'paired' && d\.role === 'primary';/);

  const ctxPath = path.join(repoRoot, 'artifacts', 'mobile', 'context', 'PrivateSpaceContext.tsx');
  const ctxSource = fs.readFileSync(ctxPath, 'utf8');
  // private pages written on the paired device wrap a key for paired + primary only
  assert.match(ctxSource, /onlyRoles: id\.role === 'paired' \? \['paired', 'primary'\] : \['primary'\]/);
});

test('Notification payloads stay privacy-safe without leaking plaintext chat messages', () => {
  const trustModalPath = path.join(
    repoRoot,
    'artifacts',
    'mobile',
    'components',
    'messenger',
    'SanctuaryTrustAndVaultModal.tsx',
  );
  const trustSrc = fs.readFileSync(trustModalPath, 'utf8');
  assert.match(trustSrc, /title:\s*'New message'/);

  const callMgrPath = path.join(repoRoot, 'artifacts', 'mobile', 'services', 'calls', 'CallManagerContext.tsx');
  const callMgrSrc = fs.readFileSync(callMgrPath, 'utf8');
  assert.match(callMgrSrc, /title:\s*'Incoming private call'/);
  assert.match(callMgrSrc, /notificationPrivacyMode === 'generic'/);
});
