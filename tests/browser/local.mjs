import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { installSubmissionStorage } from './submissionStorageLocal.mjs';
import { createRequire } from 'node:module';

import { project, endpoints } from './preflight.mjs';
import { assertDemoHub } from '../../scripts/firebase-target-guard.mjs';
const localTmpDir = resolve('.browser-tmp', 'tmp');
const preview = process.argv[2] === '--preview';
await assertDemoHub(project, {
  auth: endpoints.FIREBASE_AUTH_EMULATOR_HOST,
  firestore: endpoints.FIRESTORE_EMULATOR_HOST,
  storage: endpoints.FIREBASE_STORAGE_EMULATOR_HOST,
});
mkdirSync(localTmpDir, { recursive: true });
for (const key of Object.keys(process.env)) if (key.startsWith('VITE_')) delete process.env[key];
Object.assign(process.env, {
  ...endpoints, GCLOUD_PROJECT: project, SAMPRITI_TEST_PASSWORD: randomBytes(24).toString('hex'),
  VITE_USE_EMULATORS: 'true', VITE_FIREBASE_PROJECT_ID: project, VITE_FIREBASE_API_KEY: 'demo-only',
  VITE_FIREBASE_AUTH_DOMAIN: '127.0.0.1', VITE_FIREBASE_STORAGE_BUCKET: project + '.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '12345', VITE_FIREBASE_APP_ID: 'demo-app',
  SAMPRITI_BROWSER: 'isolated',
  SAMPRITI_BROWSER_SINGLE_PROJECT: process.argv.slice(2).some(
    arg => /^--project=(desktop|mobile)$/.test(arg)
  ) ? 'true' : 'false',
});
if (process.argv.some((arg) => arg.includes('submissionFiles.spec.ts'))) {
  process.env.SAMPRITI_SUBMISSION_BROWSER = 'isolated';
  process.env.VITE_LOCAL_SUBMISSION_WORKER = 'http://127.0.0.1:5198';
}
function run(...args) {
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  if (result.status !== 0) throw Error('Browser setup or acceptance failed: ' + args[0]);
}
run('scripts/seed-emulator-demo.mjs');
Object.assign(process.env, { TEMP: localTmpDir, TMP: localTmpDir, TMPDIR: localTmpDir });
let storage;
const server = await createServer({
  envDir: false, base: '/', server: { watch: null, host: '127.0.0.1', port: 5198, strictPort: true },
  plugins: [{
    name: 'isolated-submission-storage',
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (storage) return storage.middleware(req, res, next);
        next();
      });
    },
  }],
});
storage = await installSubmissionStorage(server, project, endpoints);
await server.listen();
try {
  if (preview) {
    const loginPath = resolve('.browser-tmp', 'preview-login.txt');
    writeFileSync(loginPath, [
      'Isolated SAMPRITI demo accounts only',
      'http://127.0.0.1:5198',
      'superadmin.demo@sampriti.local, secretary.demo@sampriti.local, ordinary.demo@sampriti.local',
      `Shared demo password ${process.env.SAMPRITI_TEST_PASSWORD}`,
      '',
    ].join('\n'));
    console.log('Isolated preview ready at http://127.0.0.1:5198. Demo login is in .browser-tmp/preview-login.txt.');
    await new Promise((done) => {
      process.once('SIGINT', done);
      process.once('SIGTERM', done);
    });
  } else {
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, [createRequire(import.meta.url).resolve('@playwright/test/cli'), 'test', ...process.argv.slice(2)],
      { stdio: 'inherit' });
    process.exitCode = await new Promise(resolve => child.on('exit', code => resolve(code ?? 1)));
  }
} finally { await server.close(); storage?.close(); }
