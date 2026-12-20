#!/usr/bin/env node
/**
 * Safe, non-custodial member designation correction script.
 *
 * Updates ONLY `members/{uid}.designation` and `updatedAt` inside Firestore and records an
 * `audit_logs` entry. Never re-runs bootstrap, never modifies `system_settings/bootstrap`,
 * never alters `role`, `status`, `customRoleId`, or Firebase Auth custom claims.
 *
 * Usage:
 *   node scripts/update-member-designation.mjs --project=union-management-system-e455e --uid=<member-uid> --designation="Secretary / Super Admin" [--auth=cli-oauth] [--dry-run]
 */
import { assertAdminTarget } from './firebase-target-guard.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getFirestore: getAdminFirestore } = require('firebase-admin/firestore');
const { Firestore } = require('@google-cloud/firestore');
const { GoogleAuth } = require('google-auth-library');

function parseArgs() {
  const args = {};
  for (const arg of process.argv.slice(2)) {
    const stripped = arg.replace(/^--/, '');
    if (!stripped.includes('=')) {
      args[stripped] = 'true';
    } else {
      const [k, ...rest] = stripped.split('=');
      args[k] = rest.join('=');
    }
  }
  return args;
}

const args = parseArgs();
const projectId = typeof args.project === 'string' ? args.project.trim() : '';
const uid = (args.uid || '').trim();
const nextDesignation = (args.designation || '').trim();
const isDryRun = args['dry-run'] === 'true';

if (!uid || !nextDesignation || nextDesignation.length > 120) {
  console.error('Error: --uid=<uid> and --designation="<1-120 chars>" are required.');
  process.exit(1);
}

const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
assertAdminTarget(projectId, 'designation', { emulator: isEmulator, writes: !isDryRun, apply: args.apply === 'true' });

function resolveCliAccessToken() {
  if (process.env.FIREBASE_CLI_ACCESS_TOKEN) return process.env.FIREBASE_CLI_ACCESS_TOKEN.trim();
  const cfgPath = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  if (!existsSync(cfgPath)) return '';
  try {
    const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
    const expiresAt = Number(cfg?.tokens?.expires_at || 0);
    if (expiresAt && Date.now() > expiresAt - 60_000) return '';
    return String(cfg?.tokens?.access_token || '').trim();
  } catch {
    return '';
  }
}

let db;
let authLabel = 'ADC';

if (isEmulator) {
  authLabel = 'Local Firestore Emulator';
  if (getApps().length === 0) initializeApp({ projectId });
  db = getAdminFirestore();
} else if (args.auth === 'cli-oauth' || (!process.env.GOOGLE_APPLICATION_CREDENTIALS && Boolean(resolveCliAccessToken()))) {
  const token = resolveCliAccessToken();
  if (!token) {
    console.error('No active Firebase CLI OAuth token found. Run `npx firebase login --reauth`.');
    process.exit(1);
  }
  authLabel = 'Keyless Firebase CLI OAuth';
  const client = {
    getRequestHeaders: async () => ({ Authorization: `Bearer ${token}` }),
    getAccessToken: async () => ({ token }),
    authorizeRequest: async (o) => ({ ...o, headers: { ...(o?.headers || {}), Authorization: `Bearer ${token}` } }),
  };
  db = new Firestore({ projectId, auth: new GoogleAuth({ authClient: client }), preferRest: true });
} else {
  if (getApps().length === 0) initializeApp({ credential: applicationDefault(), projectId });
  db = getAdminFirestore();
}

async function run() {
  const memberRef = db.collection('members').doc(uid);
  const snap = await memberRef.get();
  if (!snap.exists) {
    console.error(`Member members/${uid} does not exist. Refusing write.`);
    process.exit(1);
  }
  const data = snap.data() || {};
  console.log('--- Safe Designation Correction Preflight ---');
  console.log(`Auth Mode          : ${authLabel}`);
  console.log(`Project ID         : ${projectId}`);
  console.log(`Member UID         : ${uid}`);
  console.log(`Preserved Role     : ${data.role} (status: ${data.status})`);
  console.log(`Current Designation: ${data.designation}`);
  console.log(`Target Designation : ${nextDesignation}`);
  console.log(`Mode               : ${isDryRun ? 'DRY RUN (no writes)' : 'LIVE UPDATE'}`);

  if (data.designation === nextDesignation) {
    console.log('Designation already matches target value. No writes needed.');
    return;
  }

  if (isDryRun) {
    console.log('Dry run succeeded cleanly. Only members/{uid}.designation, updatedAt, and audit_logs would change.');
    return;
  }

  const now = new Date().toISOString();
  await memberRef.update({
    designation: nextDesignation,
    updatedAt: now,
  });

  await db.collection('audit_logs').add({
    actorUid: uid,
    actorEmail: data.email || '',
    actorRole: data.role || 'member',
    action: 'member.designation_updated',
    targetType: 'member',
    targetId: uid,
    details: {
      previousDesignation: data.designation || '',
      nextDesignation,
      custodyPreserved: true,
    },
    createdAt: now,
  });

  console.log(`Updated members/${uid}.designation cleanly to "${nextDesignation}" with zero changes to role/custody.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
