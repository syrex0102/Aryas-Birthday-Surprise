import { randomBytes, randomUUID, createCipheriv, createDecipheriv } from 'node:crypto';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const typescript = require('typescript');
const QRCode = require('qrcode');
const keyDirectory = path.join(homedir(), '.arya-birthday-vault');
const keyPath = path.join(keyDirectory, 'content-key.bin');
const vaultIdPath = path.join(keyDirectory, 'vault-id.txt');
const bootstrapPath = path.join(keyDirectory, 'primary-bootstrap.svg');
const encryptedAssetsDirectory = path.join(mobileRoot, 'assets', 'private-vault');
const generatedModulePath = path.join(mobileRoot, 'modules', 'private-vault', 'generatedAssets.ts');

async function hasEncryptedAssets() {
  try {
    return (await readdir(encryptedAssetsDirectory)).some((name) => name.endsWith('.enc'));
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

require.extensions['.ts'] = (module, filename) => {
  const source = require('node:fs').readFileSync(filename, 'utf8');
  const sourceWithAssetPaths = source.replace(
    /require\((['"])([^'"]+\.(?:jpg|jpeg|png|webp))\1\)/g,
    (_match, _quote, assetPath) => JSON.stringify(path.resolve(path.dirname(filename), assetPath)),
  );
  const result = typescript.transpileModule(sourceWithAssetPaths, {
    compilerOptions: {
      module: typescript.ModuleKind.CommonJS,
      target: typescript.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  });
  module._compile(result.outputText, filename);
};

for (const extension of ['.jpg', '.jpeg', '.png', '.webp']) {
  require.extensions[extension] = (module, filename) => {
    module.exports = filename;
  };
}

async function loadOrCreateKey() {
  await mkdir(keyDirectory, { recursive: true, mode: 0o700 });
  try {
    const key = await readFile(keyPath);
    if (key.length !== 32) throw new Error('Stored vault key is invalid; expected exactly 32 bytes.');
    return key;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  if (await hasEncryptedAssets()) {
    throw new Error('Encrypted vault assets exist, but the local content key is missing. Restore the backed-up key before preparing the vault.');
  }

  const key = randomBytes(32);
  try {
    await writeFile(keyPath, key, { flag: 'wx', mode: 0o600 });
    return key;
  } catch (error) {
    key.fill(0);
    if (error.code !== 'EEXIST') throw error;
    const existing = await readFile(keyPath);
    if (existing.length !== 32) throw new Error('Stored vault key is invalid; expected exactly 32 bytes.');
    return existing;
  }
}

async function loadOrCreateVaultId() {
  await mkdir(keyDirectory, { recursive: true, mode: 0o700 });
  try {
    const vaultId = (await readFile(vaultIdPath, 'utf8')).trim();
    if (!/^[0-9a-f-]{36}$/i.test(vaultId)) throw new Error('Stored vault identity is invalid.');
    return vaultId;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  if (await hasEncryptedAssets()) {
    throw new Error('Encrypted vault assets exist, but the local vault ID is missing. Restore the backed-up vault ID before preparing the vault.');
  }

  const vaultId = randomUUID();
  await writeFile(vaultIdPath, `${vaultId}\n`, { flag: 'wx', mode: 0o600 });
  return vaultId;
}

function encrypt(key, associatedData, plaintext) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(associatedData, 'utf8'));
  return Buffer.concat([iv, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
}

function decrypt(key, associatedData, ciphertext) {
  if (ciphertext.length <= 12 + 16) throw new Error('Encrypted image is invalid.');
  const iv = ciphertext.subarray(0, 12);
  const tag = ciphertext.subarray(ciphertext.length - 16);
  const payload = ciphertext.subarray(12, ciphertext.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(associatedData, 'utf8'));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(payload), decipher.final()]);
}

async function readGalleryImage(item, key) {
  if (typeof item.source !== 'string') {
    throw new Error(`Gallery image ${item.id} must use a local source asset.`);
  }
  try {
    return await readFile(item.source);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const encryptedPath = path.join(encryptedAssetsDirectory, `photo-${item.id}.enc`);
    let ciphertext;
    try {
      ciphertext = await readFile(encryptedPath);
    } catch (encryptedError) {
      if (encryptedError.code === 'ENOENT') {
        throw new Error(`Gallery image ${item.id} has no local source or encrypted asset.`);
      }
      throw encryptedError;
    }
    const verified = decrypt(key, `image:${item.id}`, ciphertext);
    verified.fill(0);
    ciphertext.fill(0);
    return null;
  }
}

function assertImageSize(item, bytes) {
  if (bytes.length === 0 || bytes.length > 30 * 1024 * 1024) {
    throw new Error(`Gallery image ${item.id} has an invalid size.`);
  }
}

async function main() {
  const gallery = require(path.join(mobileRoot, 'data', 'gallery.ts')).galleryItems;
  const letters = require(path.join(mobileRoot, 'data', 'loveLetters.ts')).loveLetters;
  const shayari = require(path.join(mobileRoot, 'data', 'shayari.ts')).shayariList;
  if (!gallery.length || !letters.length || !shayari.length) {
    throw new Error('The private-content source data is incomplete.');
  }

  const key = await loadOrCreateKey();
  let imageData = [];
  try {
    const vaultId = await loadOrCreateVaultId();
    imageData = await Promise.all(gallery.map(async (item) => {
      const bytes = await readGalleryImage(item, key);
      if (bytes) assertImageSize(item, bytes);
      return bytes;
    }));
    await mkdir(encryptedAssetsDirectory, { recursive: true });

    const generatedImageEntries = [];
    for (const [index, item] of gallery.entries()) {
      const encryptedImagePath = path.join(encryptedAssetsDirectory, `photo-${item.id}.enc`);
      if (!imageData[index]) {
        generatedImageEntries.push(
          `  ${JSON.stringify(String(item.id))}: require('../../assets/private-vault/photo-${item.id}.enc') as number,`,
        );
        continue;
      }
      const sourceBytes = imageData[index];
      let existingCiphertext;
      try {
        existingCiphertext = await readFile(encryptedImagePath);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }

      let unchanged = false;
      if (existingCiphertext) {
        const existingPlaintext = decrypt(key, `image:${item.id}`, existingCiphertext);
        unchanged = existingPlaintext.equals(sourceBytes);
        existingPlaintext.fill(0);
      }
      if (!unchanged) {
        const encryptedImage = encrypt(key, `image:${item.id}`, sourceBytes);
        await writeFile(encryptedImagePath, encryptedImage);
      }
      generatedImageEntries.push(
        `  ${JSON.stringify(String(item.id))}: require('../../assets/private-vault/photo-${item.id}.enc') as number,`,
      );
    }

    const manifest = {
      version: 1,
      gallery: gallery.map(({ source, ...item }) => ({ ...item, assetId: String(item.id) })),
      letters,
      shayari,
      homeMessage: {
        title: 'To My Dearest Arya',
        body: 'I made you a little world of words, memories, music, and love — everything my heart wants to say to you, Arya.',
        signature: '— Forever Yours Anup',
      },
    };
    const manifestPath = path.join(encryptedAssetsDirectory, 'manifest.enc');
    const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8');
    try {
      let existingManifestCiphertext;
      try {
        existingManifestCiphertext = await readFile(manifestPath);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      let manifestUnchanged = false;
      if (existingManifestCiphertext) {
        const existingManifest = decrypt(key, 'manifest-v1', existingManifestCiphertext);
        manifestUnchanged = existingManifest.equals(manifestBytes);
        existingManifest.fill(0);
        existingManifestCiphertext.fill(0);
      }
      if (!manifestUnchanged) {
        const encryptedManifest = encrypt(key, 'manifest-v1', manifestBytes);
        await writeFile(manifestPath, encryptedManifest);
        encryptedManifest.fill(0);
      }
    } finally {
      manifestBytes.fill(0);
    }
    const generatedModule = [
      'export const encryptedManifestModule = require(\'../../assets/private-vault/manifest.enc\') as number;',
      'export const encryptedImageModules: Record<string, number> = {',
      ...generatedImageEntries,
      '};',
      '',
    ].join('\n');
    await writeFile(generatedModulePath, generatedModule);

    const bootstrap = `arya-vault-bootstrap:v2:${vaultId}:${key.toString('base64')}`;
    const svg = await QRCode.toString(bootstrap, {
      type: 'svg',
      errorCorrectionLevel: 'H',
      margin: 4,
      color: { dark: '#000000', light: '#FFFFFF' },
    });
    await writeFile(bootstrapPath, svg, { encoding: 'utf8', mode: 0o600 });

    console.log(`Encrypted ${gallery.length} photos, ${letters.length} letters, and ${shayari.length} shayari entries.`);
    console.log(`Encrypted build assets: ${path.relative(mobileRoot, encryptedAssetsDirectory)}`);
    console.log(`One-time primary-device bootstrap QR: ${bootstrapPath}`);
    console.warn('This QR contains the initial content key. Use it only on Device A, then store or delete it securely. Never send it to Device B.');
  } finally {
    key.fill(0);
    for (const image of imageData) image?.fill(0);
  }
}

main().catch((error) => {
  console.error(`Private vault preparation failed: ${error.message}`);
  process.exitCode = 1;
});
