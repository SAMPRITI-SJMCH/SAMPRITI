#!/usr/bin/env node
/**
 * Atomic, interruption-safe one-time Admin SDK bootstrap script for SAMPRITI Management Portal.
 *
 * Security & Atomicity Guarantees:
 *  - Executes all initial Firestore documents (members/{uid}, system_settings/bootstrap,
 *    portal_config, credit_policy, active_session, academic_sessions, config_published/sampriti,
 *    config_drafts/sampriti, config_versions/sampriti_v1, audit_logs) inside a SINGLE
 *    db.runTransaction(...) commit so partial/half-bootstrapped states cannot occur.
 *  - Refuses execution if system_settings/bootstrap already has bootstrapLocked === true
 *    (unless --repair-claims is explicitly passed for the already-bound claimedByUid whose
 *    Auth custom claim was interrupted after Firestore commit).
 *  - Refuses execution if any active super_admin member record already exists.
 *  - Requires user.emailVerified === true on Firebase Auth.
 *  - Supports --dry-run to verify Auth UID, emailVerified status, and empty Firestore state.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
 *   node scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --uid=<expected-uid> --email=<verified-google-email> [--dry-run]
 *
 * Security: Never commit service account JSON keys into the repository.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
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

function buildBaselinePublishedConfig({ uid, displayName, now }) {
  const milestones = [
    {
      badgeCode: 'first_contribution',
      title: 'Inaugural Contributor',
      description: 'Completed and gained approval for your first SAMPRITI task.',
      minCompletedTasks: 1,
      enabled: true,
    },
    {
      badgeCode: 'editorial_fellow',
      title: 'Editorial Fellow',
      description: 'Earned 100 verified SAMPRITI contribution credits.',
      minCredits: 100,
      enabled: true,
    },
    {
      badgeCode: 'society_pillar',
      title: 'Pillar of SAMPRITI',
      description: 'Completed 10 verified tasks for the Journal Society.',
      minCompletedTasks: 10,
      enabled: true,
    },
    {
      badgeCode: 'laureate_scribe',
      title: 'Laureate Scribe',
      description: 'Accumulated 300+ verified contribution credits.',
      minCredits: 300,
      enabled: true,
    },
  ];

  return {
    schemaVersion: 1,
    societyId: 'sampriti',
    publishedVersionId: 'sampriti_v1',
    publishedVersionNumber: 1,
    publishedAt: now,
    publishedByUid: uid,
    publishedByName: displayName,
    branding: {
      societyName: 'SAMPRITI',
      shortName: 'SAMPRITI',
      subtitle: 'Journal Society • SJMCH Puri',
      institutionName: 'Shri Jagannath Medical College and Hospital, Puri',
      contactEmail: '',
      websiteUrl: 'https://sampriti.live',
      logoUrl: '',
      faviconUrl: '',
      theme: {
        primaryColor: '#102542',
        accentColor: '#D8C39E',
        surfaceColor: '#F7F3EA',
      },
    },
    session: {
      academicCycle: '2026–2027',
      registrationMode: 'invite_only',
      allowSelfProfileEdit: true,
      enablePushNotifications: false,
    },
    taxonomy: {
      eventCategories: [
        { id: 'journal_release', label: 'Journal Release', enabled: true, sortOrder: 1 },
        { id: 'workshop', label: 'Workshop', enabled: true, sortOrder: 2 },
        { id: 'editorial_meet', label: 'Editorial Meet', enabled: true, sortOrder: 3 },
        { id: 'symposium', label: 'Symposium', enabled: true, sortOrder: 4 },
        { id: 'general', label: 'General', enabled: true, sortOrder: 5 },
      ],
      announcementCategories: [
        { id: 'general', label: 'General', badgeTone: 'navy', enabled: true, sortOrder: 1 },
        { id: 'editorial', label: 'Editorial', badgeTone: 'amber', enabled: true, sortOrder: 2 },
        { id: 'event', label: 'Event', badgeTone: 'emerald', enabled: true, sortOrder: 3 },
        { id: 'urgent', label: 'Urgent', badgeTone: 'rose', enabled: true, sortOrder: 4 },
      ],
      defaultVenues: ['SJMCH Auditorium, Puri', 'Central Lecture Theatre', 'Library Seminar Hall'],
      defaultDesignations: [
        'Secretary / Super Admin',
        'Secretary',
        'Assistant Secretary',
        'Core Member',
        'Team Leader',
        'Editor',
        'Reviewer',
        'Editorial Lead',
        'Research Lead',
        'Event Lead',
        'Technical Lead',
        'General Society Member',
      ],
      designationItems: [
        { id: 'secretary_super_admin', label: 'Secretary / Super Admin', description: 'Primary institutional executive display title for the active custodian.', status: 'active', sortOrder: 1 },
        { id: 'secretary', label: 'Secretary', description: 'Coordinates society operations, records, events, and member administration.', status: 'active', sortOrder: 2 },
        { id: 'assistant_secretary', label: 'Assistant Secretary', description: 'Supports secretarial coordination, attendance, and member communications.', status: 'active', sortOrder: 3 },
        { id: 'core_member', label: 'Core Member', description: 'Core executive member supporting cross-committee activities without elevated admin rights.', status: 'active', sortOrder: 4 },
        { id: 'team_leader', label: 'Team Leader', description: 'Coordinates deliverables, team briefs, and progress within assigned task teams.', status: 'active', sortOrder: 5 },
        { id: 'editor', label: 'Editor', description: 'Edits, proofreads, and prepares journal articles and society publication copy.', status: 'active', sortOrder: 6 },
        { id: 'reviewer', label: 'Reviewer', description: 'Evaluates assigned task submissions and manuscript review stages.', status: 'active', sortOrder: 7 },
        { id: 'editorial_lead', label: 'Editorial Lead', description: 'Leads journal manuscript screening, proofreading, and editorial curation.', status: 'active', sortOrder: 8 },
        { id: 'research_lead', label: 'Research Lead', description: 'Coordinates clinical & academic research initiatives and workshops.', status: 'active', sortOrder: 9 },
        { id: 'event_lead', label: 'Event Lead', description: 'Organizes symposiums, literary competitions, and society logistics.', status: 'active', sortOrder: 10 },
        { id: 'technical_lead', label: 'Technical Lead', description: 'Maintains digital layouts, portal settings, and CMS content presentation.', status: 'active', sortOrder: 11 },
        { id: 'general_society_member', label: 'General Society Member', description: 'Active SAMPRITI member participating in tasks, events, and publications.', status: 'active', sortOrder: 12 },
      ],
    },
    rolesAndPermissions: {
      customRoleLabels: {
        super_admin: 'Super Admin',
        secretary: 'Secretary',
        member: 'Member',
      },
    },
    workflowAndCredits: {
      secretaryMaxAwardPerAction: 50,
      deadlineReminderHoursBefore: 24,
      defaultLowPriorityCredits: 10,
      defaultMediumPriorityCredits: 20,
      defaultHighPriorityCredits: 35,
      defaultUrgentPriorityCredits: 50,
      maxAttachmentSizeMb: 15,
      maxAvatarSizeMb: 5,
      leaderboard: {
        enabled: true,
        podiumSize: 3,
        showCompletionRate: true,
        tieBreaker: 'completed_tasks',
      },
      achievementMilestones: milestones,
    },
    navigation: {
      items: [
        { moduleKey: 'dashboard', label: 'Dashboard', route: '/', visible: true, minTier: 'member', sortOrder: 1 },
        { moduleKey: 'events', label: 'Events & Activities', route: '/events', visible: true, minTier: 'member', sortOrder: 2 },
        { moduleKey: 'tasks', label: 'Task Management', route: '/tasks', visible: true, minTier: 'member', sortOrder: 3 },
        { moduleKey: 'members', label: 'Member Directory', route: '/members', visible: true, minTier: 'member', sortOrder: 4 },
        { moduleKey: 'profile', label: 'My Profile', route: '/members/__self__', visible: true, minTier: 'member', sortOrder: 5 },
        { moduleKey: 'credits', label: 'Performance & Credits', route: '/credits', visible: true, minTier: 'member', sortOrder: 6 },
        { moduleKey: 'leaderboard', label: 'Leaderboard', route: '/leaderboard', visible: true, minTier: 'member', sortOrder: 7 },
        { moduleKey: 'announcements', label: 'Announcements', route: '/announcements', visible: true, minTier: 'member', sortOrder: 8 },
        { moduleKey: 'notifications', label: 'Notifications', route: '/notifications', visible: true, minTier: 'member', sortOrder: 9 },
        { moduleKey: 'admin', label: 'Admin Studio', route: '/admin', visible: true, minTier: 'secretary', sortOrder: 10 },
      ],
    },
  };
}

const args = parseArgs();
const isDryRun = args['dry-run'] === 'true';
const isRepairClaims = args['repair-claims'] === 'true';
const projectId = (args.project || process.env.GCLOUD_PROJECT || 'union-management-system-e455e').trim();

if (!args.email && !args.uid) {
  console.error('Error: --email=<verified-google-email> or --uid=<firebase-uid> is required.');
  process.exit(1);
}

const isEmulator = Boolean(
  process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST,
);

function resolveKeylessCliAccessToken() {
  if (process.env.FIREBASE_CLI_ACCESS_TOKEN) {
    return process.env.FIREBASE_CLI_ACCESS_TOKEN.trim();
  }
  const cfgPath = path.join(os.homedir(), '.config', 'configstore', 'firebase-tools.json');
  if (!existsSync(cfgPath)) return '';
  try {
    const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'));
    const expiresAt = Number(cfg?.tokens?.expires_at || 0);
    if (expiresAt && Date.now() > expiresAt - 60_000) {
      return '';
    }
    return String(cfg?.tokens?.access_token || '').trim();
  } catch {
    return '';
  }
}

const hasExplicitJsonKeyOrGcloudAdc = Boolean(
  process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    existsSync(path.join(process.env.APPDATA || '', 'gcloud', 'application_default_credentials.json')) ||
    existsSync(path.join(os.homedir(), '.config', 'gcloud', 'application_default_credentials.json')),
);

const useCliOauth =
  !isEmulator &&
  (args.auth === 'cli-oauth' || (!hasExplicitJsonKeyOrGcloudAdc && Boolean(resolveKeylessCliAccessToken())));

let authModeLabel = 'Application Default Credentials (ADC)';
let auth;
let db;

if (isEmulator) {
  authModeLabel = 'Local Firebase Emulator Suite';
  if (getApps().length === 0) {
    initializeApp({ projectId });
  }
  auth = getAuth();
  db = getAdminFirestore();
} else if (useCliOauth) {
  const accessToken = resolveKeylessCliAccessToken();
  if (!accessToken) {
    console.error(
      'No valid Firebase CLI OAuth access token found (token missing or near expiry). Run `npx firebase login --reauth` first.',
    );
    process.exit(1);
  }
  authModeLabel = 'Keyless Firebase CLI OAuth (no service account JSON key)';
  if (getApps().length === 0) {
    initializeApp({
      credential: {
        getAccessToken: async () => ({ access_token: accessToken, expires_in: 3000 }),
      },
      projectId,
    });
  }
  auth = getAuth();
  const staticClient = {
    getRequestHeaders: async () => ({ Authorization: `Bearer ${accessToken}` }),
    getAccessToken: async () => ({ token: accessToken }),
    authorizeRequest: async (opts) => ({
      ...opts,
      headers: { ...(opts?.headers || {}), Authorization: `Bearer ${accessToken}` },
    }),
  };
  db = new Firestore({
    projectId,
    auth: new GoogleAuth({ authClient: staticClient }),
    preferRest: true,
  });
} else {
  if (getApps().length === 0) {
    initializeApp({ credential: applicationDefault(), projectId });
  }
  auth = getAuth();
  db = getAdminFirestore();
}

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

  const bootstrapRef = db.collection('system_settings').doc('bootstrap');
  const memberRef = db.collection('members').doc(user.uid);
  const creditPolicyRef = db.collection('system_settings').doc('credit_policy');
  const portalConfigRef = db.collection('system_settings').doc('portal_config');
  const defaultSessionId = 'session_2026_2027';
  const sessionDocRef = db.collection('academic_sessions').doc(defaultSessionId);
  const activeSessionRef = db.collection('system_settings').doc('active_session');
  const configPublishedRef = db.collection('config_published').doc('sampriti');
  const configDraftRef = db.collection('config_drafts').doc('sampriti');
  const configVersionRef = db.collection('config_versions').doc('sampriti_v1');
  const auditRef = db.collection('audit_logs').doc();

  const existingSuperAdmins = await db
    .collection('members')
    .where('role', '==', 'super_admin')
    .where('status', '==', 'active')
    .limit(1)
    .get();

  const bootSnapPreview = await bootstrapRef.get();
  if (bootSnapPreview.exists && bootSnapPreview.data()?.bootstrapLocked === true) {
    if (isRepairClaims) {
      const bootData = bootSnapPreview.data() || {};
      const memberSnap = await memberRef.get();
      const memberData = memberSnap.exists ? memberSnap.data() || {} : {};
      const isAuthorizedCustodian =
        bootData.claimedByUid === user.uid &&
        bootData.superAdminEmail === user.email.trim().toLowerCase() &&
        memberSnap.exists &&
        memberData.role === 'super_admin' &&
        memberData.status === 'active' &&
        user.emailVerified === true;

      if (!isAuthorizedCustodian) {
        console.error(
          `Refusing --repair-claims: UID ${user.uid} is not the active verified bootstrap custodian (claimedByUid=${bootData.claimedByUid || 'unknown'}, memberRole=${memberData.role || 'missing'}, memberStatus=${memberData.status || 'missing'}).`,
        );
        process.exit(1);
      }
      if ((user.customClaims || {}).role === 'super_admin') {
        console.log(`Claims already synced for locked custodian ${user.uid}. Nothing to repair.`);
        return;
      }
      if (isDryRun) {
        console.log(`DRY RUN: Would repair missing custom claim role='super_admin' for active verified custodian ${user.uid}.`);
        return;
      }
      await auth.setCustomUserClaims(user.uid, { ...(user.customClaims || {}), role: 'super_admin' });
      console.log(`Repaired custom claim role='super_admin' for active verified custodian ${user.uid}.`);
      return;
    }
    console.error(
      `Refusing bootstrap: system_settings/bootstrap is already permanently locked (claimedByUid=${bootSnapPreview.data()?.claimedByUid || 'unknown'}). Use verified two-step succession inside the portal instead.`,
    );
    process.exit(1);
  }

  if (!existingSuperAdmins.empty) {
    console.error(
      `Refusing bootstrap: an active Super Admin already exists (${existingSuperAdmins.docs[0].id}). Never bypass verified succession.`,
    );
    process.exit(1);
  }

  const now = new Date().toISOString();
  const displayName = args.name || user.displayName || user.email.split('@')[0];
  const designation = args.designation || 'Secretary / Super Admin';
  const publishedConfig = buildBaselinePublishedConfig({ uid: user.uid, displayName, now });

  console.log('--- Atomic Bootstrap Preflight Verified ---');
  console.log(`Auth Mode     : ${authModeLabel}`);
  console.log(`Project ID    : ${projectId}`);
  console.log(`Auth UID      : ${user.uid}`);
  console.log(`Verified Email: ${user.email}`);
  console.log(`Display Name  : ${displayName}`);
  console.log('Atomic Writes : members, bootstrap, portal_config, credit_policy, active_session, academic_sessions, config_published/sampriti, config_drafts/sampriti, config_versions/sampriti_v1, audit_logs');
  console.log(`Mode          : ${isDryRun ? 'DRY RUN (no writes)' : 'LIVE ATOMIC TRANSACTION'}`);

  if (isDryRun) {
    console.log('Dry run succeeded cleanly. Re-run without --dry-run when ready to initialize.');
    return;
  }

  // Step 1: Atomic Firestore transaction — all baseline docs commit together or none commit.
  await db.runTransaction(async (tx) => {
    const [
      txBootSnap,
      txMemberSnap,
      txCreditSnap,
      txPortalSnap,
      txSessionSnap,
      txActiveSessionSnap,
      txPublishedSnap,
      txDraftSnap,
      txVersionSnap,
    ] = await Promise.all([
      tx.get(bootstrapRef),
      tx.get(memberRef),
      tx.get(creditPolicyRef),
      tx.get(portalConfigRef),
      tx.get(sessionDocRef),
      tx.get(activeSessionRef),
      tx.get(configPublishedRef),
      tx.get(configDraftRef),
      tx.get(configVersionRef),
    ]);

    if (txBootSnap.exists && txBootSnap.data()?.bootstrapLocked === true) {
      throw new Error('Concurrent bootstrap detected: system_settings/bootstrap is already locked.');
    }
    if (txMemberSnap.exists) {
      throw new Error(`Member document members/${user.uid} already exists.`);
    }

    tx.create(memberRef, {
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

    tx.set(bootstrapRef, {
      superAdminEmail: user.email.trim().toLowerCase(),
      claimedByUid: user.uid,
      bootstrapLocked: true,
      claimedAt: now,
      updatedAt: now,
    });

    if (!txCreditSnap.exists) {
      tx.set(creditPolicyRef, {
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

    if (!txPortalSnap.exists) {
      tx.set(portalConfigRef, {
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

    if (!txSessionSnap.exists) {
      tx.set(sessionDocRef, {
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

    if (!txActiveSessionSnap.exists) {
      tx.set(activeSessionRef, {
        activeSessionId: defaultSessionId,
        activeSessionLabel: '2026–2027',
        updatedAt: now,
        updatedByUid: user.uid,
      });
    }

    if (!txVersionSnap.exists) {
      tx.set(configVersionRef, {
        id: 'sampriti_v1',
        societyId: 'sampriti',
        versionNumber: 1,
        changeSummary: 'Initial custodian bootstrap baseline configuration',
        changedSections: ['branding', 'session', 'taxonomy', 'rolesAndPermissions', 'workflowAndCredits', 'navigation'],
        publishedAt: now,
        publishedByUid: user.uid,
        publishedByName: displayName,
        snapshot: publishedConfig,
      });
    }

    if (!txPublishedSnap.exists) {
      tx.set(configPublishedRef, publishedConfig);
    }

    if (!txDraftSnap.exists) {
      tx.set(configDraftRef, {
        ...publishedConfig,
        draftRevision: 1,
        baseVersionNumber: 1,
        dirtySections: [],
      });
    }

    tx.create(auditRef, {
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: 'super_admin',
      action: 'system.super_admin_bootstrapped',
      targetType: 'member',
      targetId: user.uid,
      details: {
        email: user.email,
        projectId,
        sessionId: defaultSessionId,
        initializedConfigVersionId: 'sampriti_v1',
      },
      createdAt: now,
    });
  });

  // Step 2: Set Auth custom claims after atomic Firestore commit (repairable via --repair-claims if interrupted).
  await auth.setCustomUserClaims(user.uid, {
    ...(user.customClaims || {}),
    role: 'super_admin',
  });

  console.log(`Atomic Super Admin bootstrap committed for UID: ${user.uid} (${user.email})`);
  console.log('Created: members/{uid}, bootstrap lock, portal_config, credit_policy, active_session, config_published/sampriti, config_drafts/sampriti, config_versions/sampriti_v1.');
  console.log('Sign out and sign back in to refresh your Firebase Auth ID token claims.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
