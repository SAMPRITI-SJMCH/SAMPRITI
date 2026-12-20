#!/usr/bin/env node
/**
 * Firebase Project Migration Helper (Development Firebase -> Main SAMPRITI Website Firebase)
 *
 * Maps existing development `members` documents to the target Firebase Auth UIDs
 * (matched by verified email) and re-keys UID references across Firestore collections
 * so users retain a single permanent identity (the main site's Firebase UID).
 *
 * Dry-run by default. Pass --execute to write to the target Firestore project.
 *
 * Usage:
 *   node scripts/migrate-firebase-project.mjs \
 *     --sourceKey=./dev-sa.json \
 *     --targetKey=./prod-sa.json \
 *     [--execute]
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

function parseArgs() {
  const args = {};
  for (const arg of process.argv.slice(2)) {
    const clean = arg.replace(/^--/, '');
    if (!clean.includes('=')) {
      args[clean] = true;
    } else {
      const [k, ...rest] = clean.split('=');
      args[k] = rest.join('=');
    }
  }
  return args;
}

const args = parseArgs();
if (!args.sourceKey || !args.targetKey) {
  console.error('Usage: node scripts/migrate-firebase-project.mjs --sourceKey=<path> --targetKey=<path> [--execute]');
  process.exit(1);
}

const execute = args.execute === true;
const sourceKey = JSON.parse(readFileSync(args.sourceKey, 'utf8'));
const targetKey = JSON.parse(readFileSync(args.targetKey, 'utf8'));
if (!args.sourceProject || !args.targetProject || sourceKey.project_id !== args.sourceProject
  || targetKey.project_id !== args.targetProject || args.sourceProject === args.targetProject) {
  throw new Error('Pass distinct explicit --sourceProject and --targetProject matching the credential projects.');
}
if (execute && (['union-management-system-e455e', 'sampriti-d6fcf'].includes(args.targetProject)
  || process.env.SAMPRITI_MIGRATION_TARGET !== args.targetProject)) {
  throw new Error('Migration writes require explicit authorization for a non-production target.');
}
const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const sourceApp = initializeApp(
  { projectId: args.sourceProject, credential: cert(sourceKey) },
  'source',
);
const targetApp = initializeApp(
  { projectId: args.targetProject, credential: cert(targetKey) },
  'target',
);

const sourceDb = getFirestore(sourceApp);
const targetAuth = getAuth(targetApp);
const targetDb = getFirestore(targetApp);

function mapUid(uid, uidMap) {
  return uidMap.get(uid) || uid;
}

async function run() {
  console.log(`Mode: ${execute ? 'EXECUTE (writing to target)' : 'DRY RUN'}`);
  const sourceMembers = await sourceDb.collection('members').get();
  const uidMap = new Map();

  for (const doc of sourceMembers.docs) {
    const member = doc.data();
    const email = String(member.email || '').toLowerCase();
    if (!email) continue;

    let targetUid;
    try {
      const existingTargetUser = await targetAuth.getUserByEmail(email);
      targetUid = existingTargetUser.uid;
    } catch {
      if (execute) {
        const created = await targetAuth.createUser({
          email,
          displayName: member.name || undefined,
          emailVerified: true,
        });
        targetUid = created.uid;
      } else {
        targetUid = `<NEW_TARGET_UID_FOR_${email}>`;
      }
    }

    uidMap.set(doc.id, targetUid);
    console.log(`UID Map: ${doc.id} (${email}) -> ${targetUid} [role=${member.role}]`);

    if (execute) {
      await targetAuth.setCustomUserClaims(targetUid, { role: member.role || 'member' });
      await targetDb.collection('members').doc(targetUid).set({
        ...member,
        uid: targetUid,
        migratedFromUid: doc.id,
        updatedAt: new Date().toISOString(),
      });
    }
  }

  // Migrate events
  const events = await sourceDb.collection('events').get();
  for (const doc of events.docs) {
    const data = doc.data();
    const migrated = {
      ...data,
      createdByUid: mapUid(data.createdByUid, uidMap),
      organizerUids: (data.organizerUids || []).map((u) => mapUid(u, uidMap)),
    };
    if (execute) await targetDb.collection('events').doc(doc.id).set(migrated);
  }

  // Migrate tasks (re-key assigneeStates & assignedTo)
  const tasks = await sourceDb.collection('tasks').get();
  for (const doc of tasks.docs) {
    const data = doc.data();
    const nextStates = {};
    for (const [oldUid, state] of Object.entries(data.assigneeStates || {})) {
      const newUid = mapUid(oldUid, uidMap);
      nextStates[newUid] = { ...state, uid: newUid };
    }
    const migrated = {
      ...data,
      createdByUid: mapUid(data.createdByUid, uidMap),
      assignedTo: (data.assignedTo || []).map((u) => mapUid(u, uidMap)),
      assigneeStates: nextStates,
    };
    if (execute) await targetDb.collection('tasks').doc(doc.id).set(migrated);
  }

  // Migrate submissions, credit_transactions, announcements, notifications, system_settings
  const collectionsToCopy = [
    'task_submissions',
    'credit_transactions',
    'announcements',
    'notifications',
    'system_settings',
  ];
  for (const col of collectionsToCopy) {
    const snap = await sourceDb.collection(col).get();
    for (const doc of snap.docs) {
      const data = { ...doc.data() };
      if (data.memberUid) data.memberUid = mapUid(data.memberUid, uidMap);
      if (data.reviewedByUid) data.reviewedByUid = mapUid(data.reviewedByUid, uidMap);
      if (data.issuedByUid) data.issuedByUid = mapUid(data.issuedByUid, uidMap);
      if (data.authorUid) data.authorUid = mapUid(data.authorUid, uidMap);
      if (data.recipientUid) data.recipientUid = mapUid(data.recipientUid, uidMap);
      if (execute) {
        const docId =
          col === 'credit_transactions' && doc.id.startsWith('task_') && data.taskId && data.memberUid
            ? `task_${data.taskId}_${data.memberUid}`
            : doc.id;
        await targetDb.collection(col).doc(docId).set(data);
      }
    }
  }

  console.log('Migration scan complete.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
