import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  extractQrDataFromScanResults,
  formatPrivateVaultError,
  hasReachedDeviceLimit,
  MAX_PAIRED_DEVICES,
  PAIRING_PREFIX,
  parseBootstrapCode,
  parsePairingCode,
  parseProvisioningOrPairingCode,
} from '../pairingProtocol.ts';

const VALID_UUID_1 = '11111111-2222-4333-8444-555555555555';
const VALID_UUID_2 = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const VALID_UUID_3 = '99999999-8888-4777-8666-555555555555';
const VALID_CONTENT_KEY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopQ='; // 44 chars
const VALID_FINGERPRINT = '0123456789ABCDEF0123';

function makeValidInvitation(overrides = {}) {
  return {
    version: 1,
    vaultId: VALID_UUID_1,
    invitationId: VALID_UUID_2,
    token: 'abcd1234efgh5678ijkl',
    primaryDeviceId: VALID_UUID_3,
    primarySigningPublicKeyset: '{"primaryKeyId":1,"key":[]}',
    primaryFingerprint: VALID_FINGERPRINT,
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    ...overrides,
  };
}

function encodePairingCode(invitation) {
  return `${PAIRING_PREFIX}${encodeURIComponent(JSON.stringify(invitation))}`;
}

test('parseBootstrapCode parses valid bootstrap v2 QR payloads and rejects invalid ones', () => {
  const valid = `arya-vault-bootstrap:v2:${VALID_UUID_1}:${VALID_CONTENT_KEY}`;
  assert.deepEqual(parseBootstrapCode(valid), {
    vaultId: VALID_UUID_1,
    contentKeyBase64: VALID_CONTENT_KEY,
  });

  assert.equal(parseBootstrapCode(`  ${valid}  `)?.vaultId, VALID_UUID_1);
  assert.equal(parseBootstrapCode(`arya-vault-bootstrap:v2:not-a-uuid:${VALID_CONTENT_KEY}`), null);
  assert.equal(parseBootstrapCode(`arya-vault-bootstrap:v1:${VALID_UUID_1}:${VALID_CONTENT_KEY}`), null);
  assert.equal(parseBootstrapCode(`arya-vault-bootstrap:v2:${VALID_UUID_1}:short`), null);
});

test('Primary Bootstrap QR remains valid for a lifetime while shared invitations expire after 5 minutes', () => {
  const validBootstrap = `arya-vault-bootstrap:v2:${VALID_UUID_1}:${VALID_CONTENT_KEY}`;
  assert.deepEqual(parseProvisioningOrPairingCode(validBootstrap, Date.parse('2035-01-01T00:00:00Z')), {
    kind: 'bootstrap',
    data: validBootstrap,
    vaultId: VALID_UUID_1,
    contentKeyBase64: VALID_CONTENT_KEY,
  });

  const fiveMinLater = 1_750_000_000_000 + 5 * 60_000;
  const expiredInvite = encodePairingCode(
    makeValidInvitation({ expiresAt: new Date(fiveMinLater - 1).toISOString() }),
  );
  assert.throws(
    () => parseProvisioningOrPairingCode(expiredInvite, fiveMinLater),
    /expired/,
  );
});

test('parsePairingCode accepts valid invitations and rejects malformed or expired QRs with clear errors', () => {
  const now = 1_750_000_000_000;
  const invitation = makeValidInvitation({
    expiresAt: new Date(now + 120_000).toISOString(),
  });
  const parsed = parsePairingCode(encodePairingCode(invitation), now);
  assert.equal(parsed.vaultId, VALID_UUID_1);
  assert.equal(parsed.primaryFingerprint, VALID_FINGERPRINT);

  assert.throws(
    () => parsePairingCode('https://example.com/qr', now),
    /not a private-vault pairing invitation/,
  );

  assert.throws(
    () => parsePairingCode(`${PAIRING_PREFIX}%ZZ_not_uri`, now),
    /malformed/,
  );

  assert.throws(
    () => parsePairingCode(encodePairingCode(makeValidInvitation({ primaryFingerprint: 'lowercase-bad' })), now),
    /malformed/,
  );

  assert.throws(
    () =>
      parsePairingCode(
        encodePairingCode(makeValidInvitation({ expiresAt: new Date(now - 1_000).toISOString() })),
        now,
      ),
    /expired/,
  );
});

test('extractQrDataFromScanResults handles Android integer barcode type 256 and iOS/live string qr', () => {
  assert.equal(
    extractQrDataFromScanResults([{ type: 256, data: 'arya-vault-pair:v1:abc' }]),
    'arya-vault-pair:v1:abc',
  );
  assert.equal(
    extractQrDataFromScanResults([{ type: 'qr', data: 'arya-vault-pair:v1:def' }]),
    'arya-vault-pair:v1:def',
  );
  assert.equal(
    extractQrDataFromScanResults([{ type: '256', data: '', raw: 'arya-vault-pair:v1:raw' }]),
    'arya-vault-pair:v1:raw',
  );
  assert.equal(
    extractQrDataFromScanResults([{ type: 'org.iso.QRCode', data: 'arya-vault-pair:v1:ios' }]),
    'arya-vault-pair:v1:ios',
  );
  assert.equal(
    extractQrDataFromScanResults([{ type: 32, data: '1234567890' }]),
    null,
  );
  assert.equal(
    extractQrDataFromScanResults([{ type: 'unknown', data: `arya-vault-bootstrap:v2:${VALID_UUID_1}:${VALID_CONTENT_KEY}` }]),
    `arya-vault-bootstrap:v2:${VALID_UUID_1}:${VALID_CONTENT_KEY}`,
  );
});

test('parseProvisioningOrPairingCode accepts both setup bootstrap QRs and pairing invitation QRs', () => {
  const now = 1_750_000_000_000;
  const bootstrapQr = `  arya-vault-bootstrap:v2:${VALID_UUID_1}:${VALID_CONTENT_KEY}  `;
  const parsedBootstrap = parseProvisioningOrPairingCode(bootstrapQr, now);
  assert.equal(parsedBootstrap.kind, 'bootstrap');
  if (parsedBootstrap.kind === 'bootstrap') {
    assert.equal(parsedBootstrap.vaultId, VALID_UUID_1);
    assert.equal(parsedBootstrap.contentKeyBase64, VALID_CONTENT_KEY);
  }

  const invitation = makeValidInvitation({
    expiresAt: new Date(now + 120_000).toISOString(),
  });
  const pairingQr = encodePairingCode(invitation);
  const parsedPairing = parseProvisioningOrPairingCode(pairingQr, now);
  assert.equal(parsedPairing.kind, 'pairing');
  if (parsedPairing.kind === 'pairing') {
    assert.equal(parsedPairing.invitation.invitationId, VALID_UUID_2);
  }

  assert.throws(
    () => parseProvisioningOrPairingCode('https://example.com', now),
    /not a valid private-vault setup or pairing invitation/,
  );
  assert.throws(
    () => parseProvisioningOrPairingCode(encodePairingCode(makeValidInvitation({ expiresAt: new Date(now - 1000).toISOString() })), now),
    /expired/,
  );
});

test('hasReachedDeviceLimit enforces five-device pairing slot awareness (1 primary + 4 paired)', () => {
  assert.equal(MAX_PAIRED_DEVICES, 4);
  assert.equal(hasReachedDeviceLimit([]), false);
  assert.equal(
    hasReachedDeviceLimit([{ deviceId: VALID_UUID_2, active: true }]),
    false,
  );
  assert.equal(
    hasReachedDeviceLimit([
      { deviceId: VALID_UUID_1, active: true },
      { deviceId: VALID_UUID_2, active: true },
      { deviceId: VALID_UUID_3, active: false },
    ]),
    false,
  );
  assert.equal(
    hasReachedDeviceLimit([
      { deviceId: VALID_UUID_1, active: true },
      { deviceId: VALID_UUID_2, active: true },
      { deviceId: VALID_UUID_3, active: true },
      { deviceId: '44444444-4444-4444-8444-444444444444', active: false },
    ]),
    true,
  );
});

test('formatPrivateVaultError maps native and backend error codes without leaking Keystore paths', () => {
  const leaked = Object.assign(
    new Error(
      'The protected device identity could not be saved (KeyStoreException: Key user not authenticated (-26) system/security/keystore2/src/operation.rs:900 KeystoreOperation::updateAAD)',
    ),
    { code: 'VAULT_KEY_AUTH_FAILED' },
  );
  const formatted = formatPrivateVaultError(leaked, 'Fallback error');
  assert.equal(formatted.includes('operation.rs'), false);
  assert.equal(formatted.includes('KeyStoreException'), false);
  assert.match(formatted, /Android Keystore did not authorize/i);

  const sanitizedWithoutCode = formatPrivateVaultError(
    new Error('KeystoreOperation::updateAAD failed at system/security/keystore2/src/operation.rs:900'),
    'Fallback error',
  );
  assert.equal(sanitizedWithoutCode.includes('operation.rs'), false);

  assert.match(
    formatPrivateVaultError(new Error('paired_device_limit_reached'), 'Fallback'),
    /Five devices are already linked/i,
  );
  assert.match(
    formatPrivateVaultError(new Error('paired_device_not_found'), 'Fallback'),
    /missing or was already revoked/i,
  );
  assert.match(
    formatPrivateVaultError(new Error('primary_device_not_authorized'), 'Fallback'),
    /Only the primary device/i,
  );
  assert.match(
    formatPrivateVaultError(new Error('device_revoked'), 'Fallback'),
    /revoked by the primary phone/i,
  );
  assert.match(
    formatPrivateVaultError(Object.assign(new Error('lockout'), { code: 'BIOMETRIC_LOCKOUT' }), 'Fallback'),
    /Too many failed fingerprint attempts/i,
  );
});

test('galleryItems has unique ids, non-empty unique titles and captions, and matching vault assets', () => {
  const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const require = createRequire(import.meta.url);
  const typescript = require('typescript');
  require.extensions['.ts'] = (module, filename) => {
    const source = fs.readFileSync(filename, 'utf8').replace(
      /require\((['"])([^'"]+\.(?:jpg|jpeg|png|webp))\1\)/g,
      (_match, _quote, assetPath) => JSON.stringify(path.resolve(path.dirname(filename), assetPath)),
    );
    const result = typescript.transpileModule(source, {
      compilerOptions: {
        module: typescript.ModuleKind.CommonJS,
        target: typescript.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: filename,
    });
    module._compile(result.outputText, filename);
  };
  const { galleryItems } = require(path.join(mobileRoot, 'data', 'gallery.ts'));
  const vaultAssetsDir = path.join(mobileRoot, 'assets', 'private-vault');
  const generatedAssetsSource = fs.readFileSync(
    path.join(mobileRoot, 'modules', 'private-vault', 'generatedAssets.ts'),
    'utf8',
  );

  assert.equal(galleryItems.length, 19);

  const ids = new Set();
  const titles = new Set();
  const captions = new Set();

  for (const item of galleryItems) {
    assert.ok(Number.isInteger(item.id) && item.id > 0, `Invalid id: ${item.id}`);
    assert.equal(ids.has(item.id), false, `Duplicate gallery id: ${item.id}`);
    ids.add(item.id);

    const normalizedTitle = item.title.trim().toLowerCase();
    assert.ok(normalizedTitle.length > 0, `Empty title for item ${item.id}`);
    assert.equal(titles.has(normalizedTitle), false, `Duplicate gallery title: ${item.title}`);
    titles.add(normalizedTitle);

    const normalizedCaption = item.caption.trim().replace(/\s+/g, ' ').toLowerCase();
    assert.ok(normalizedCaption.length > 0, `Empty caption for item ${item.id}`);
    assert.equal(captions.has(normalizedCaption), false, `Duplicate gallery caption: ${item.caption}`);
    captions.add(normalizedCaption);

    assert.ok(item.aspect > 0 && Number.isFinite(item.aspect), `Invalid aspect for item ${item.id}`);
    assert.ok(
      ['Portraits', 'Together', 'Keepsakes'].includes(item.category),
      `Unexpected category ${item.category}`,
    );

    const encPath = path.join(vaultAssetsDir, `photo-${item.id}.enc`);
    assert.equal(fs.existsSync(encPath), true, `Missing encrypted vault asset photo-${item.id}.enc`);
    assert.equal(
      generatedAssetsSource.includes(`"${item.id}": require('../../assets/private-vault/photo-${item.id}.enc')`),
      true,
      `Missing generatedAssets mapping for photo-${item.id}.enc`,
    );
  }
});
