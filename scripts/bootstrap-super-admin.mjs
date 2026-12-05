#!/usr/bin/env node
/**
 * One-time Admin SDK bootstrap script for SAMPRITI Management Portal.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
 *   node scripts/bootstrap-super-admin.mjs --email=admin@sjmch.edu --name="Dr. Name" --designation="Chief Editor"
 *
 * Security: Never commit service account JSON keys into the repository.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

function parseArgs() {
  const args = {};
  for (const arg of process.argv.slice(2)) {
    const [k, ...rest] = arg.replace(/^--/, '').split('=');
    args[k] = rest.join('=');
  }
  return args;
}

const args = parseArgs();
if (!args.email) {
  console.error('Error: --email=<user-email> is required.');
  process.exit(1);
}

initializeApp({ credential: applicationDefault() });
const auth = getAuth();
const db = getFirestore();

async function run() {
  let user;
  try {
    user = await auth.getUserByEmail(args.email);
  } catch {
    console.error(`No Firebase Auth user found for ${args.email}. Create the user in Firebase Auth first.`);
    process.exit(1);
  }

  await auth.setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    role: 'super_admin',
  });

  const now = new Date().toISOString();
  await db.collection('members').doc(user.uid).set(
    {
      uid: user.uid,
      name: args.name || user.displayName || args.email.split('@')[0],
      email: user.email,
      role: 'super_admin',
      designation: args.designation || 'Faculty Advisor / Super Admin',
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
      updatedAt: now,
    },
    { merge: true },
  );

  // Initialize default system_settings if absent
  await db.collection('system_settings').doc('credit_policy').set(
    {
      secretaryMaxAwardPerAction: 50,
      defaultLowPriorityCredits: 10,
      defaultMediumPriorityCredits: 20,
      defaultHighPriorityCredits: 35,
      defaultUrgentPriorityCredits: 50,
      deadlineReminderHoursBefore: 24,
      updatedAt: now,
      updatedByUid: user.uid,
    },
    { merge: true },
  );

  await db.collection('system_settings').doc('portal_config').set(
    {
      societyName: 'SAMPRITI – Journal Society',
      institutionName: 'Shri Jagannath Medical College and Hospital, Puri',
      academicCycle: '2026–2027',
      registrationMode: 'invite_only',
      allowSelfProfileEdit: true,
      enablePushNotifications: true,
      updatedAt: now,
      updatedByUid: user.uid,
    },
    { merge: true },
  );

  await db.collection('system_settings').doc('bootstrap').set(
    {
      superAdminEmail: (user.email || args.email).trim().toLowerCase(),
      claimedByUid: user.uid,
      bootstrapLocked: true,
      claimedAt: now,
      updatedAt: now,
    },
    { merge: true },
  );

  await db.collection('audit_logs').add({
    actorUid: user.uid,
    actorEmail: user.email,
    actorRole: 'super_admin',
    action: 'system.super_admin_bootstrapped',
    targetType: 'member',
    targetId: user.uid,
    details: { email: user.email },
    createdAt: now,
  });

  console.log(`Super Admin bootstrapped successfully for UID: ${user.uid} (${user.email})`);
  console.log('The user must sign out and sign back in to receive the updated custom claim token.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
