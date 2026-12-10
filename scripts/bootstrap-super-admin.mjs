#!/usr/bin/env node
/**
 * Safe, non-destructive one-time Admin SDK bootstrap script for SAMPRITI Management Portal.
 *
 * Enforces permanent bootstrap custody locking:
 *  - Refuses execution if system_settings/bootstrap already has bootstrapLocked === true.
 *  - Refuses execution if an active super_admin member record already exists (preserving succession).
 *  - Requires user.emailVerified === true on the target Firebase Auth account.
 *  - Supports --dry-run to verify Auth UID, emailVerified status, and empty Firestore state first.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
 *   node scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --email=<verified-google-email> [--uid=<expected-uid>] [--dry-run]
 *
 * Security: Never commit service account JSON keys into the repository.
 */
import { createRequire } from 'node:module';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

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
const isDryRun = args['dry-run'] === 'true';
const projectId = (args.project || process.env.GCLOUD_PROJECT || 'union-management-system-e455e').trim();

if (!args.email && !args.uid) {
  console.error('Error: --email=<verified-google-email> or --uid=<firebase-uid> is required.');
  process.exit(1);
}

if (getApps().length === 0) {
  initializeApp({ credential: applicationDefault(), projectId });
}
const auth = getAuth();
const db = getFirestore();

async function run() {
  let user;
  try {
    user = args.uid ? await auth.getUser(args.uid) : await auth.getUserByEmail(args.email);
  } catch {
    console.error(`No Firebase Auth user found for ${args.uid || args.email}. Sign in or create the Auth account first.`);
    process.exit(1);
  }

  if (args.uid && args.email && (user.email || '').toLowerCase() !== args.email.trim().toLowerCase()) {
    console.error(`UID/email mismatch: UID ${user.uid} belongs to "${user.email}", not "${args.email}".`);
    process.exit(1);
  }

  if (!user.emailVerified || !user.email) {
    console.error(`Refusing bootstrap: account ${user.uid} must have a verified email (emailVerified === true).`);
    process.exit(1);
  }

  // Enforce permanent bootstrap lock & active custody preservation
  const bootstrapSnap = await db.collection('system_settings').doc('bootstrap').get();
  if (bootstrapSnap.exists && bootstrapSnap.data()?.bootstrapLocked === true) {
    console.error(
      `Refusing bootstrap: system_settings/bootstrap is already permanently locked (claimedByUid=${bootstrapSnap.data()?.claimedByUid || 'unknown'}). Use verified two-step succession inside the portal instead.`,
    );
    process.exit(1);
  }

  const existingSuperAdmins = await db
    .collection('members')
    .where('role', '==', 'super_admin')
    .where('status', '==', 'active')
    .limit(1)
    .get();
  if (!existingSuperAdmins.empty) {
    const existing = existingSuperAdmins.docs[0];
    console.error(
      `Refusing bootstrap: an active Super Admin already exists (${existing.id}). Never bypass verified succession.`,
    );
    process.exit(1);
  }

  const now = new Date().toISOString();
  const displayName = args.name || user.displayName || user.email.split('@')[0];
  const designation = args.designation || 'Faculty Advisor / Super Admin';

  console.log('--- Bootstrap Preflight Verified ---');
  console.log(`Project ID    : ${projectId}`);
  console.log(`Auth UID      : ${user.uid}`);
  console.log(`Verified Email: ${user.email}`);
  console.log(`Display Name  : ${displayName}`);
  console.log(`Mode          : ${isDryRun ? 'DRY RUN (no writes)' : 'LIVE INITIALIZATION'}`);

  if (isDryRun) {
    console.log('Dry run succeeded cleanly. Re-run without --dry-run when ready to initialize.');
    return;
  }

  await auth.setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    role: 'super_admin',
  });

  await db.collection('members').doc(user.uid).create({
    uid: user.uid,
    name: displayName,
    email: user.email,
    role: 'super_admin',
    designation,
    status: 'active',
    joinedAt: now,
    stats: {
      totalCredits: 0,
      completedTasks: 0,
      pendingTasks: 0,
      overdueTasks: 0,
      completionRate: 0,
      eventsParticipated: 0,
    },
    achievements: [],
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('system_settings').doc('bootstrap').create({
    superAdminEmail: user.email.trim().toLowerCase(),
    claimedByUid: user.uid,
    bootstrapLocked: true,
    claimedAt: now,
    updatedAt: now,
  });

  // Non-destructively initialize baseline settings only if absent
  const creditPolicyRef = db.collection('system_settings').doc('credit_policy');
  if (!(await creditPolicyRef.get()).exists) {
    await creditPolicyRef.set({
      secretaryMaxAwardPerAction: 50,
      defaultLowPriorityCredits: 10,
      defaultMediumPriorityCredits: 20,
      defaultHighPriorityCredits: 35,
      defaultUrgentPriorityCredits: 50,
      deadlineReminderHoursBefore: 24,
      updatedAt: now,
      updatedByUid: user.uid,
    });
  }

  const portalConfigRef = db.collection('system_settings').doc('portal_config');
  if (!(await portalConfigRef.get()).exists) {
    await portalConfigRef.set({
      societyName: 'SAMPRITI – The Journal Society',
      institutionName: 'Shri Jagannath Medical College and Hospital, Puri',
      academicCycle: '2026–2027',
      registrationMode: 'invite_only',
      allowSelfProfileEdit: true,
      enablePushNotifications: false,
      updatedAt: now,
      updatedByUid: user.uid,
    });
  }

  const defaultSessionId = 'session_2026_2027';
  const sessionDocRef = db.collection('academic_sessions').doc(defaultSessionId);
  if (!(await sessionDocRef.get()).exists) {
    await sessionDocRef.set({
      id: defaultSessionId,
      label: '2026–2027',
      status: 'active',
      startDate: '2026-07-01T00:00:00.000Z',
      endDate: '2027-06-30T23:59:59.000Z',
      officeBearers: [
        {
          uid: user.uid,
          name: displayName,
          role: 'super_admin',
          designation,
        },
      ],
      createdAt: now,
      createdByUid: user.uid,
      updatedAt: now,
    });
  }

  const activeSessionRef = db.collection('system_settings').doc('active_session');
  if (!(await activeSessionRef.get()).exists) {
    await activeSessionRef.set({
      activeSessionId: defaultSessionId,
      activeSessionLabel: '2026–2027',
      updatedAt: now,
      updatedByUid: user.uid,
    });
  }

  await db.collection('audit_logs').add({
    actorUid: user.uid,
    actorEmail: user.email,
    actorRole: 'super_admin',
    action: 'system.super_admin_bootstrapped',
    targetType: 'member',
    targetId: user.uid,
    details: { email: user.email, projectId, sessionId: defaultSessionId },
    createdAt: now,
  });

  console.log(`Super Admin bootstrapped cleanly for UID: ${user.uid} (${user.email})`);
  console.log('Permanent lock written to system_settings/bootstrap (bootstrapLocked: true).');
  console.log('Sign out and sign back in to receive refreshed custom claims.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
