import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const demoProject = 'demo-sampriti-local-test';
const portalProject = 'union-management-system-e455e';
const productionTargets = ['hosting', 'firestore', 'storage', 'functions'];

export function assertAdminTarget(project, operation, { emulator = false, writes = false, apply = false } = {}) {
  if (writes && !apply) throw new Error('Administrative writes require --apply.');
  if (emulator) {
    if (project !== demoProject || process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080'
      || process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099') {
      throw new Error('Administrative emulator operations require explicit matching demo endpoints.');
    }
    return;
  }
  if (project !== portalProject || process.env.SAMPRITI_RELEASE_PROJECT !== portalProject
    || process.env.SAMPRITI_PRODUCTION_OPERATION !== operation) {
    throw new Error('Explicit portal project and matching production operation authorization are required.');
  }
}

export async function assertDemoHub(project, endpoints, env = process.env) {
  if (project !== demoProject || env.GCLOUD_PROJECT !== project || env.GOOGLE_APPLICATION_CREDENTIALS
    || env.FIREBASE_TOKEN || env.SAMPRITI_RELEASE_PROJECT) {
    throw new Error('A credential-free Firebase demo emulator process is required.');
  }
  const hub = env.FIREBASE_EMULATOR_HUB;
  if (!/^127\\.0\\.0\\.1:[0-9]{1,5}$/.test(hub || '')) throw new Error('Missing loopback emulator hub.');
  const locator = JSON.parse(readFileSync(join(tmpdir(), `hub-${project}.json`), 'utf8'));
  if (!locator.origins?.includes('http://' + hub)) throw new Error('The hub does not belong to the demo project.');
  const options = { redirect: 'error', signal: AbortSignal.timeout(5000) };
  const response = await fetch('http://' + hub + '/emulators', options);
  if (!response.ok) throw new Error('The demo emulator registry is unavailable.');
  const registry = await response.json();
  for (const [service, expected] of Object.entries(endpoints)) {
    const emulator = registry[service];
    if (!emulator || emulator.host + ':' + emulator.port !== expected) {
      throw new Error('Unexpected emulator binding for ' + service);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!productionTargets.includes(target) || process.env.GCLOUD_PROJECT !== portalProject
    || process.env.SAMPRITI_RELEASE_PROJECT !== portalProject
    || process.env.SAMPRITI_PRODUCTION_OPERATION !== 'deploy:' + target) {
    throw new Error('Deployment refused. Use the reviewed portal release runbook.');
  }
  if (target === 'hosting') {
    const profile = JSON.parse(readFileSync(join(process.env.RESOURCE_DIR || 'dist', 'release-profile.json'), 'utf8'));
    if (profile.project !== portalProject || profile.profile !== 'spark'
      || !/^[0-9a-f]{40}$/.test(profile.gitSha || '')
      || profile.gitSha !== process.env.SAMPRITI_RELEASE_SHA) {
      throw new Error('Hosting requires the reviewed production build for SAMPRITI_RELEASE_SHA.');
    }
  }
}
