#!/usr/bin/env node
/**
 * Safe, idempotent migration script to move legacy root-level `members/{uid}.phone`
 * values into `members/{uid}/private/contact` and remove `phone` from public member docs.
 *
 * Supports --dry-run (default check without mutations) and post-migration verification.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
 *   node scripts/migrate-private-contact.mjs --dry-run
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
 *   node scripts/migrate-private-contact.mjs --apply
 */
import { createRequire } from 'node:module';
import { assertAdminTarget } from './firebase-target-guard.mjs';

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply') && !args.has('--dry-run');
const dryRun = !apply;

const projectId = [...args].find((a) => a.startsWith('--project='))?.slice('--project='.length);
const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);
assertAdminTarget(projectId, 'private-contact', { emulator, writes: apply, apply });
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
initializeApp(emulator ? { projectId } : { projectId, credential: applicationDefault() });
const db = getFirestore(process.env.FIRESTORE_DATABASE_ID || '(default)');

async function run() {
  const membersSnap = await db.collection('members').get();
  let totalScanned = 0;
  let withRootPhoneKey = 0;
  let migratedNonEmpty = 0;
  let strippedEmpty = 0;
  let skippedConflicts = 0;

  for (const memberDoc of membersSnap.docs) {
    totalScanned += 1;
    const data = memberDoc.data() || {};
    if (!Object.prototype.hasOwnProperty.call(data, 'phone')) {
      continue;
    }

    withRootPhoneKey += 1;
    const rawPhone = typeof data.phone === 'string' ? data.phone.trim().slice(0, 32) : '';
    const privateRef = memberDoc.ref.collection('private').doc('contact');
    const privateSnap = await privateRef.get();
    const existingPrivatePhone =
      privateSnap.exists && typeof privateSnap.data()?.phone === 'string'
        ? privateSnap.data().phone.trim()
        : '';

    const now = new Date().toISOString();

    if (rawPhone) {
      if (existingPrivatePhone && existingPrivatePhone !== rawPhone) {
        skippedConflicts += 1;
        console.log(
          `[conflict-preserve] ${memberDoc.id}: private/contact already holds a distinct phone; ${dryRun ? 'would strip' : 'stripping'} legacy root key only.`,
        );
      } else {
        migratedNonEmpty += 1;
        console.log(
          `[${dryRun ? 'dry-run' : 'migrate'}] ${memberDoc.id}: copy non-empty phone -> members/${memberDoc.id}/private/contact`,
        );
        if (!dryRun && !existingPrivatePhone) {
          await privateRef.set({ phone: rawPhone, updatedAt: now, migratedAt: now }, { merge: true });
        }
      }
    } else {
      strippedEmpty += 1;
      console.log(
        `[${dryRun ? 'dry-run' : 'cleanup'}] ${memberDoc.id}: remove empty legacy root phone key`,
      );
    }

    if (!dryRun) {
      await memberDoc.ref.update({
        phone: FieldValue.delete(),
        updatedAt: now,
      });
    }
  }

  console.log('\n--- Legacy Private Contact Migration Summary ---');
  console.log(`Mode: ${dryRun ? 'DRY RUN (no changes written)' : 'APPLIED'}`);
  console.log(`Total members scanned:       ${totalScanned}`);
  console.log(`Docs containing root phone:  ${withRootPhoneKey}`);
  console.log(`Non-empty phones migrated:   ${migratedNonEmpty}`);
  console.log(`Empty phone keys stripped:   ${strippedEmpty}`);
  console.log(`Preserved private conflicts: ${skippedConflicts}`);

  if (!dryRun) {
    const verifySnap = await db.collection('members').get();
    const remaining = verifySnap.docs.filter((d) =>
      Object.prototype.hasOwnProperty.call(d.data() || {}, 'phone'),
    ).length;
    console.log(`Post-migration verification — root phone keys remaining: ${remaining}`);
    if (remaining !== 0) {
      console.error('Verification failed: some member documents still contain a root phone field.');
      process.exit(1);
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
