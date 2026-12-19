import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { createRequire } from 'node:module';

import { project, endpoints } from './preflight.mjs';
const localTmpDir = resolve('.browser-tmp', 'tmp');
mkdirSync(localTmpDir, { recursive: true });
for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key];
Object.assign(process.env, {
  ...endpoints, GCLOUD_PROJECT: project, SAMPRITI_TEST_PASSWORD: randomBytes(24).toString('hex'),
  TEMP: localTmpDir, TMP: localTmpDir, TMPDIR: localTmpDir,
  VITE_USE_EMULATORS: 'true', VITE_FIREBASE_PROJECT_ID: project, VITE_FIREBASE_API_KEY: 'demo-only',
  VITE_FIREBASE_AUTH_DOMAIN: '127.0.0.1', VITE_FIREBASE_STORAGE_BUCKET: project + '.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '12345', VITE_FIREBASE_APP_ID: 'demo-app',
  SAMPRITI_BROWSER: 'isolated',
});
function run(...args) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.status !== 0) throw Error('Browser setup or acceptance failed: ' + args[0]);
}
await Promise.all(Object.values(endpoints).map(async host => {
  await fetch('http://' + host, { redirect: 'error', signal: AbortSignal.timeout(4000) });
}));
run('scripts/seed-emulator-demo.mjs');
const server = await createServer({ envDir: false, base: '/', server: { watch: null, host: '127.0.0.1', port: 5198, strictPort: true } });
await server.listen();
try {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [createRequire(import.meta.url).resolve('@playwright/test/cli'), 'test', ...process.argv.slice(2)],
    { stdio: 'inherit' });
  process.exitCode = await new Promise(resolve => child.on('exit', code => resolve(code ?? 1)));
} finally { await server.close(); }
