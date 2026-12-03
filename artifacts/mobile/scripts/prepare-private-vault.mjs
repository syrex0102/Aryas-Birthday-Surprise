import { randomBytes, createCipheriv } from 'node:crypto';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const mobileRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const typescript = require('typescript');
const QRCode = require('qrcode');
const keyDirectory = path.join(homedir(), '.arya-birthday-vault');
const keyPath = path.join(keyDirectory, 'content-key.bin');
const invitePath = path.join(keyDirectory, 'pairing-invite.svg');
const encryptedAssetsDirectory = path.join(mobileRoot, 'assets', 'private-vault');
const generatedModulePath = path.join(mobileRoot, 'modules', 'private-vault', 'generatedAssets.ts');

require.extensions['.ts'] = (module, filename) => {
  const source = require('node:fs').readFileSync(filename, 'utf8');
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

  const key = randomBytes(32);
  try {
    await writeFile(keyPath, key, { flag: 'wx', mode: 0o600 });
    return key;
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const existing = await readFile(keyPath);
    if (existing.length !== 32) throw new Error('Stored vault key is invalid; expected exactly 32 bytes.');
    return existing;
  }
}

function encrypt(key, associatedData, plaintext) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(associatedData, 'utf8'));
  return Buffer.concat([iv, cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
}

async function readGalleryImage(item) {
  if (typeof item.source === 'string') return readFile(item.source);
  if (typeof item.source?.uri !== 'string') {
    throw new Error(`Gallery image ${item.id} has no supported source.`);
  }

  const response = await fetch(item.source.uri, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) {
    throw new Error(`Gallery image ${item.id} could not be downloaded (HTTP ${response.status}).`);
  }
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > 30 * 1024 * 1024) {
    throw new Error(`Gallery image ${item.id} exceeds the 30 MB size limit.`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 30 * 1024 * 1024) {
    throw new Error(`Gallery image ${item.id} has an invalid size.`);
  }
  return bytes;
}

async function main() {
  const gallery = require(path.join(mobileRoot, 'data', 'gallery.ts')).galleryItems;
  const letters = require(path.join(mobileRoot, 'data', 'loveLetters.ts')).loveLetters;
  const shayari = require(path.join(mobileRoot, 'data', 'shayari.ts')).shayariList;
  if (!gallery.length || !letters.length || !shayari.length) {
    throw new Error('The private-content source data is incomplete.');
  }

  const imageData = await Promise.all(gallery.map(readGalleryImage));
  const key = await loadOrCreateKey();
  await mkdir(encryptedAssetsDirectory, { recursive: true });
  try {
    const generatedImageEntries = [];
    for (const [index, item] of gallery.entries()) {
      const encryptedImagePath = path.join(encryptedAssetsDirectory, `photo-${item.id}.enc`);
      const encryptedImage = encrypt(key, `image:${item.id}`, imageData[index]);
      await writeFile(encryptedImagePath, encryptedImage);
      generatedImageEntries.push(
        `  ${JSON.stringify(String(item.id))}: require('../../assets/private-vault/photo-${item.id}.enc') as number,`,
      );
    }

    const manifest = {
      version: 1,
      gallery: gallery.map(({ source, ...item }) => ({ ...item, assetId: String(item.id) })),
      letters,
      shayari,
    };
    await writeFile(
      path.join(encryptedAssetsDirectory, 'manifest.enc'),
      encrypt(key, 'manifest-v1', Buffer.from(JSON.stringify(manifest), 'utf8')),
    );
    const generatedModule = [
      'export const encryptedManifestModule = require(\'../../assets/private-vault/manifest.enc\') as number;',
      'export const encryptedImageModules: Record<string, number> = {',
      ...generatedImageEntries,
      '};',
      '',
    ].join('\n');
    await writeFile(generatedModulePath, generatedModule);

    const invitation = `arya-vault:v1:${key.toString('base64')}`;
    const svg = await QRCode.toString(invitation, {
      type: 'svg',
      errorCorrectionLevel: 'H',
      margin: 4,
      color: { dark: '#000000', light: '#FFFFFF' },
    });
    await writeFile(invitePath, svg, 'utf8');

    console.log(`Encrypted ${gallery.length} photos, ${letters.length} letters, and ${shayari.length} shayari entries.`);
    console.log(`Encrypted build assets: ${path.relative(mobileRoot, encryptedAssetsDirectory)}`);
    console.log(`Private pairing QR: ${invitePath}`);
    console.warn('The QR grants full vault access. Keep it private and share it only with the intended partner.');
  } finally {
    key.fill(0);
    for (const image of imageData) image.fill(0);
  }
}

main().catch((error) => {
  console.error(`Private vault preparation failed: ${error.message}`);
  process.exitCode = 1;
});
