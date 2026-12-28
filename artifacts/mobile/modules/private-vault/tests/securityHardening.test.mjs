import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const mobileRoot = path.resolve(__dirname, '../../..');
const repoRoot = path.resolve(mobileRoot, '../..');

function walkFiles(dir, extFilter) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, extFilter));
    else if (entry.isFile() && full.endsWith(extFilter)) out.push(full);
  }
  return out;
}

test('Every protected Expo Router route enforces PrivateContentGate against deep-link bypass', () => {
  const appDir = path.join(mobileRoot, 'app');
  const allowPublicOrShell = new Set([
    path.join(appDir, '_layout.tsx'),
    path.join(appDir, '+not-found.tsx'),
    path.join(appDir, '(tabs)', '_layout.tsx'),
    path.join(appDir, '(tabs)', 'index.tsx'),
  ]);

  const routeFiles = walkFiles(appDir, '.tsx');
  assert.ok(routeFiles.length >= 20, `Expected route files in ${appDir}`);
  for (const filePath of routeFiles) {
    if (allowPublicOrShell.has(filePath)) continue;
    const src = fs.readFileSync(filePath, 'utf8');
    assert.ok(
      src.includes('PrivateContentGate'),
      `Route bypass risk: ${path.relative(appDir, filePath)} does not render PrivateContentGate`,
    );
  }
});

test('Android privacy config plugin enforces fullBackupContent=false, dataExtractionRules, and no cleartext traffic', () => {
  const pluginSrc = fs.readFileSync(
    path.join(mobileRoot, 'plugins', 'with-private-vault.js'),
    'utf8',
  );
  assert.ok(pluginSrc.includes("'android:allowBackup'] = 'false'"));
  assert.ok(pluginSrc.includes("'android:fullBackupContent'] = 'false'"));
  assert.ok(pluginSrc.includes("'android:dataExtractionRules'] = '@xml/data_extraction_rules'"));
  assert.ok(pluginSrc.includes("'android:usesCleartextTraffic'] = 'false'"));
  assert.ok(pluginSrc.includes("'android:networkSecurityConfig'] = '@xml/network_security_config'"));
  assert.ok(pluginSrc.includes('cleartextTrafficPermitted="false"'));
});

test('Supabase Edge Functions scrub raw SQL error codes/messages from HTTP error responses', () => {
  for (const fnName of ['private-vault', 'game-rooms']) {
    const fnPath = path.join(repoRoot, 'supabase', 'functions', fnName, 'index.ts');
    const src = fs.readFileSync(fnPath, 'utf8');
    assert.ok(!src.includes('`${message} (${detail})`'), `${fnName} must not leak DB details to HTTP clients`);
  }
});

test('API server disables wildcard CORS, enforces body limits, and sets security headers', () => {
  const appPath = path.join(repoRoot, 'artifacts', 'api-server', 'src', 'app.ts');
  const src = fs.readFileSync(appPath, 'utf8');
  assert.ok(!src.includes('app.use(cors());'), 'Wildcard open cors() must not be enabled');
  assert.ok(src.includes('X-Content-Type-Options'));
  assert.ok(src.includes('X-Frame-Options'));
  assert.ok(src.includes('limit: "100kb"'));
  assert.ok(src.includes('x-powered-by'));
});
