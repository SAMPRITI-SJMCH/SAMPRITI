#!/usr/bin/env node
/**
 * Admin SDK utility to sync Firestore member roles to Firebase Auth Custom Claims.
 *
 * Useful on Firebase Spark plan (without deployed Cloud Functions) so Storage rules
 * and Firestore rules can read request.auth.token.role without extra Firestore reads.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
 *   node scripts/sync-custom-claims.mjs [--dry-run] [--uid=<uid>]
 */
import { createRequire } from 'node:module';
import { assertAdminTarget } from './firebase-target-guard.mjs';

const args = new Set(process.argv.slice(2));
const dryRun = !args.has('--apply') || args.has('--dry-run');
const projectId = [...args].find((a) => a.startsWith('--project='))?.slice('--project='.length);
const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);
assertAdminTarget(projectId, 'sync-claims', { emulator, writes: !dryRun, apply: args.has('--apply') });
const uidFlag = [...args].find((a) => a.startsWith('--uid='));
const targetUid = uidFlag ? uidFlag.slice('--uid='.length).trim() : null;

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
initializeApp(emulator ? { projectId } : { projectId, credential: applicationDefault() });
const auth = getAuth();
const db = getFirestore();

async function syncOne(uid, memberData) {
  const role = memberData.role;
  const status = memberData.status;
  const desiredRole =
    status === 'active' && (role === 'super_admin' || role === 'secretary' || role === 'member')
      ? role
      : null;

  const user = await auth.getUser(uid);
  const existingClaims = user.customClaims || {};
  const nextClaims = { ...existingClaims };

  if (desiredRole) {
    nextClaims.role = desiredRole;
  } else {
    delete nextClaims.role;
  }

  if (existingClaims.role === nextClaims.role) {
    console.log(`[skip] ${uid} (${memberData.email || ''}) already has claim role=${existingClaims.role ?? 'none'}`);
    return;
  }

  if (dryRun) {
    console.log(`[dry-run] Would update ${uid} (${memberData.email || ''}): ${existingClaims.role ?? 'none'} -> ${nextClaims.role ?? 'none'}`);
    return;
  }

  await auth.setCustomUserClaims(uid, nextClaims);
  if (status === 'suspended' || existingClaims.role !== nextClaims.role) {
    await auth.revokeRefreshTokens(uid);
  }
  console.log(`[updated] ${uid} (${memberData.email || ''}) -> role=${nextClaims.role ?? 'none'}`);
}

async function run() {
  if (targetUid) {
    const snap = await db.collection('members').doc(targetUid).get();
    if (!snap.exists) {
      console.error(`Member ${targetUid} does not exist.`);
      process.exit(1);
    }
    await syncOne(snap.id, snap.data());
    return;
  }

  const snap = await db.collection('members').get();
  for (const docSnap of snap.docs) {
    await syncOne(docSnap.id, docSnap.data());
  }
  console.log(`Processed ${snap.size} member record(s).`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
