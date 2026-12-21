#!/usr/bin/env node
/**
 * Seeds synthetic demonstration data exclusively into local Firebase Emulators
 * (Auth + Firestore) for isolated acceptance testing.
 *
 * Refuses to run unless FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST are set.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { assertDemoHub, demoProject } from './firebase-target-guard.mjs';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

if (
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
  process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080'
) {
  console.error('Refusing to run: Emulator hosts must point to 127.0.0.1.');
  process.exit(1);
}

if (process.env.SAMPRITI_BROWSER !== 'isolated' || !/^[a-f0-9]{48}$/.test(process.env.SAMPRITI_TEST_PASSWORD || '')) {
  throw new Error('Launch the isolated browser runner to seed a fresh demo.');
}
await assertDemoHub(demoProject, {
  auth: process.env.FIREBASE_AUTH_EMULATOR_HOST,
  firestore: process.env.FIRESTORE_EMULATOR_HOST,
});

if (getApps().length === 0) {
  initializeApp({ projectId: demoProject });
}

const auth = getAuth();
const db = getFirestore();

const DEMO_PASSWORD = process.env.SAMPRITI_TEST_PASSWORD;

function readEnvKey(filePath, key) {
  if (!existsSync(filePath)) return '';
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    if (trimmed.slice(0, eqIdx).trim() === key) {
      return trimmed.slice(eqIdx + 1).trim();
    }
  }
  return '';
}

function resolveOptionalDesignatedGoogleEmail() {
  const cliArg = process.argv.find((arg) => arg.startsWith('--designated-email='));
  const cliEmail = cliArg ? cliArg.slice('--designated-email='.length).trim().toLowerCase() : '';
  if (cliEmail) return cliEmail;

  const envEmail = (
    process.env.EMULATOR_DESIGNATED_SUPER_ADMIN_EMAIL ||
    readEnvKey('.env.emulator.local', 'EMULATOR_DESIGNATED_SUPER_ADMIN_EMAIL')
  )
    .trim()
    .toLowerCase();
  if (envEmail) return envEmail;

  return '';
}

async function ensureDesignatedGoogleSuperAdmin(email) {
  const uid = 'demo_google_super_admin_1';
  const displayName = 'Designated Custodian (Emulator Google)';
  try {
    const existing = await auth.getUserByEmail(email);
    if (existing.uid !== uid) {
      await auth.deleteUser(existing.uid);
    }
  } catch {
    // User does not exist yet in Auth Emulator
  }
  try {
    const byUid = await auth.getUser(uid);
    if (byUid.email?.toLowerCase() !== email) {
      await auth.deleteUser(uid);
    } else {
      return await auth.updateUser(uid, { email, displayName, emailVerified: true });
    }
  } catch {
    // UID does not exist yet in Auth Emulator
  }
  const importRes = await auth.importUsers([
    {
      uid,
      email,
      displayName,
      emailVerified: true,
      providerData: [
        {
          uid: `google_${email}`,
          email,
          displayName,
          providerId: 'google.com',
        },
      ],
    },
  ]);
  if (importRes.failureCount > 0) {
    throw new Error(`Failed to seed emulator Google Super Admin: ${JSON.stringify(importRes.errors)}`);
  }
  return await auth.getUser(uid);
}

async function ensureUser(params) {
  try {
    const existing = await auth.getUserByEmail(params.email);
    return await auth.updateUser(existing.uid, {
      displayName: params.displayName,
      password: DEMO_PASSWORD,
      emailVerified: true,
    });
  } catch {
    return await auth.createUser({
      uid: params.uid,
      email: params.email,
      displayName: params.displayName,
      password: DEMO_PASSWORD,
      emailVerified: true,
    });
  }
}

async function run() {
  const superAdmin = await ensureUser({
    uid: 'demo_super_admin_1',
    email: 'superadmin.demo@sampriti.local',
    displayName: 'Dr. A. Patnaik (Demo Super Admin)',
  });
  const secretary = await ensureUser({
    uid: 'demo_secretary_1',
    email: 'secretary.demo@sampriti.local',
    displayName: 'R. Mohanty (Demo Secretary)',
  });
  const member1 = await ensureUser({
    uid: 'demo_member_1',
    email: 'member.demo@sampriti.local',
    displayName: 'S. Dash (Demo Member)',
  });
  const customReviewer = await ensureUser({
    uid: 'demo_reviewer_1',
    email: 'reviewer.demo@sampriti.local',
    displayName: 'P. Sen (Demo Proofreading Lead)',
  });
  const scopedReviewer = await ensureUser({
    uid: 'demo_scoped_reviewer_1',
    email: 'scoped_reviewer.demo@sampriti.local',
    displayName: 'A. Tripathy (Task-Specific Reviewer)',
  });
  const projectCoordinator = await ensureUser({
    uid: 'demo_coordinator_1',
    email: 'coordinator.demo@sampriti.local',
    displayName: 'K. Panda (Project Coordinator)',
  });
  const ordinaryMember2 = await ensureUser({
    uid: 'demo_ordinary_1',
    email: 'ordinary.demo@sampriti.local',
    displayName: 'N. Nayak (Ordinary Member)',
  });
  const suspendedMember = await ensureUser({
    uid: 'demo_suspended_1',
    email: 'suspended.demo@sampriti.local',
    displayName: 'B. Biswal (Suspended Account)',
  });
  const pendingUser = await ensureUser({
    uid: 'demo_pending_1',
    email: 'applicant.demo@sampriti.local',
    displayName: 'T. Behera (Pending Applicant)',
  });

  const now = new Date().toISOString();
  const futureEventStart = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const futureEventEnd = new Date(Date.now() + 3 * 86_400_000 + 3 * 3_600_000).toISOString();
  const taskDeadline = new Date(Date.now() + 5 * 86_400_000).toISOString();

  // Clear previous test config versions, session docs, & succession state so demo starts cleanly
  await Promise.all([
    db.collection('system_settings').doc('succession').delete().catch(() => {}),
    db.collection('system_settings').doc('active_session').delete().catch(() => {}),
    db.collection('config_versions').doc('sampriti_v0002').delete().catch(() => {}),
    db.collection('config_versions').doc('sampriti_v0003').delete().catch(() => {}),
    db.collection('academic_sessions').doc('2025-2026').delete().catch(() => {}),
    db.collection('academic_sessions').doc('2026-2027').delete().catch(() => {}),
    db.collection('academic_sessions').doc('2027-2028').delete().catch(() => {}),
    db.collection('role_definitions').doc('proofreading_lead').delete().catch(() => {}),
    db.collection('role_definitions').doc('event_convener').delete().catch(() => {}),
    db.collection('role_definitions').doc('legacy_liaison').delete().catch(() => {}),
    db.collection('workflow_templates').doc('general_task').delete().catch(() => {}),
    db.collection('workflow_templates').doc('journal_article').delete().catch(() => {}),
    db.collection('workflow_templates').doc('creative_writing').delete().catch(() => {}),
    db.collection('workflow_templates').doc('photography').delete().catch(() => {}),
    db.collection('workflow_templates').doc('research_activity').delete().catch(() => {}),
    db.collection('workflow_templates').doc('editorial_review').delete().catch(() => {}),
    db.collection('workflow_versions').doc('general_task_v0001').delete().catch(() => {}),
    db.collection('workflow_versions').doc('journal_article_v0001').delete().catch(() => {}),
    db.collection('workflow_versions').doc('creative_writing_v0001').delete().catch(() => {}),
    db.collection('workflow_versions').doc('photography_v0001').delete().catch(() => {}),
    db.collection('workflow_versions').doc('research_activity_v0001').delete().catch(() => {}),
    db.collection('workflow_versions').doc('editorial_review_v0001').delete().catch(() => {}),
    db.collection('announcement_acknowledgements').doc(`demo_ann_ack_winter_v1_${member1.uid}`).delete().catch(() => {}),
    db.collection('announcement_acknowledgements').doc(`demo_ann_ack_winter_v1_${superAdmin.uid}`).delete().catch(() => {}),
    db.collection('announcement_acknowledgements').doc(`demo_ann_ack_winter_v1_${projectCoordinator.uid}`).delete().catch(() => {}),
  ]);

  const designatedGoogleEmail = process.env.SAMPRITI_BROWSER ? '' : resolveOptionalDesignatedGoogleEmail();
  const designatedGoogleAdmin = designatedGoogleEmail
    ? await ensureDesignatedGoogleSuperAdmin(designatedGoogleEmail)
    : null;

  await db.collection('members').doc('demo_google_super_admin_1').delete().catch(() => {});

  const custodyHolder = designatedGoogleAdmin || superAdmin;
  await db.collection('system_settings').doc('bootstrap').set({
    superAdminEmail: (custodyHolder.email || 'superadmin.demo@sampriti.local').trim().toLowerCase(),
    claimedByUid: custodyHolder.uid,
    bootstrapLocked: true,
    claimedAt: now,
    updatedAt: now,
  });

  const initialPublished = {
    schemaVersion: 1,
    societyId: 'sampriti',
    publishedVersionId: 'sampriti_v0001',
    publishedVersionNumber: 1,
    publishedAt: now,
    publishedByUid: superAdmin.uid,
    publishedByName: superAdmin.displayName,
    branding: {
      societyName: 'SAMPRITI',
      shortName: 'SAMPRITI',
      subtitle: 'Journal Society • SJMCH Puri',
      institutionName: 'Shri Jagannath Medical College and Hospital, Puri',
      contactEmail: 'demo-editorial@sampriti.local',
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
        { id: 'secretary', label: 'Secretary', description: 'Serving Society Secretary coordinating operations and member administration.', status: 'active', sortOrder: 1 },
        { id: 'assistant_secretary', label: 'Assistant Secretary', description: 'Assistant Secretary supporting institutional coordination and governance.', status: 'active', sortOrder: 2 },
        { id: 'core_member', label: 'Core Member', description: 'Core executive contributor across committees without elevated admin privileges.', status: 'active', sortOrder: 3 },
        { id: 'team_leader', label: 'Team Leader', description: 'Coordinates deliverables, instructions, and members on assigned task teams.', status: 'active', sortOrder: 4 },
        { id: 'editor', label: 'Editor', description: 'Edits, proofreads, and prepares society journal copy.', status: 'active', sortOrder: 5 },
        { id: 'reviewer', label: 'Reviewer', description: 'Evaluates task submissions and manuscripts.', status: 'active', sortOrder: 6 },
        { id: 'editorial_lead', label: 'Editorial Lead', description: 'Leads journal editing and publication curation.', status: 'active', sortOrder: 7 },
        { id: 'research_lead', label: 'Research Lead', description: 'Coordinates student research initiatives.', status: 'active', sortOrder: 8 },
        { id: 'event_lead', label: 'Event Lead', description: 'Organizes society symposiums and competitions.', status: 'active', sortOrder: 9 },
        { id: 'technical_lead', label: 'Technical Lead', description: 'Maintains digital layouts and CMS updates.', status: 'active', sortOrder: 10 },
        { id: 'general_society_member', label: 'General Society Member', description: 'Active society contributor.', status: 'active', sortOrder: 11 },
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
      achievementMilestones: [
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
      ],
    },
    navigation: {
      items: [
        { moduleKey: 'dashboard', label: 'Dashboard', route: '/', visible: true, minTier: 'member', sortOrder: 1 },
        { moduleKey: 'my_work', label: 'My Work', route: '/my-work', visible: true, minTier: 'member', sortOrder: 2 },
        { moduleKey: 'reviews', label: 'Review Inbox', route: '/reviews', visible: true, minTier: 'member', sortOrder: 3 },
        { moduleKey: 'events', label: 'Events & Activities', route: '/events', visible: true, minTier: 'member', sortOrder: 4 },
        { moduleKey: 'tasks', label: 'Task Management', route: '/tasks', visible: true, minTier: 'member', sortOrder: 5 },
        { moduleKey: 'projects', label: 'Projects', route: '/projects', visible: true, minTier: 'member', sortOrder: 6 },
        { moduleKey: 'calendar', label: 'Calendar', route: '/calendar', visible: true, minTier: 'member', sortOrder: 7 },
        { moduleKey: 'meetings', label: 'Meetings & Records', route: '/meetings', visible: true, minTier: 'member', sortOrder: 8 },
        { moduleKey: 'members', label: 'Member Directory', route: '/members', visible: true, minTier: 'member', sortOrder: 9 },
        { moduleKey: 'profile', label: 'My Profile', route: '/members/__self__', visible: true, minTier: 'member', sortOrder: 10 },
        { moduleKey: 'credits', label: 'Performance & Credits', route: '/credits', visible: true, minTier: 'member', sortOrder: 11 },
        { moduleKey: 'leaderboard', label: 'Leaderboard', route: '/leaderboard', visible: true, minTier: 'member', sortOrder: 12 },
        { moduleKey: 'announcements', label: 'Announcements', route: '/announcements', visible: true, minTier: 'member', sortOrder: 13 },
        { moduleKey: 'notifications', label: 'Notifications', route: '/notifications', visible: true, minTier: 'member', sortOrder: 14 },
        { moduleKey: 'admin', label: 'Admin Studio', route: '/admin', visible: true, minTier: 'secretary', sortOrder: 15 },
      ],
    },
    dashboardPreferences: {
      welcomeMessage: 'Focus on priority deadlines, active projects, and upcoming reviews for your academic term.',
      operationalTimezone: 'Asia/Kolkata',
      defaultMyWorkLayout: 'list',
      upcomingDeadlineWindowDays: 7,
      recentAnnouncementCount: 4,
      sectionOrder: ['welcome', 'my_day', 'upcoming_schedule', 'personal_stats', 'my_projects', 'quick_actions', 'recent_announcements'],
      sectionVisibility: {
        welcome: true,
        my_day: true,
        upcoming_schedule: true,
        personal_stats: true,
        my_projects: true,
        quick_actions: true,
        recent_announcements: true,
      },
      quickActionGroups: {
        showMemberActions: true,
        showReviewerActions: true,
        showLeaderActions: true,
        showCoordinatorActions: true,
        showAdminActions: true,
      },
    },
    calendarConfig: {
      defaultView: 'month',
      firstDayOfWeek: 1,
      defaultReminderIntervals: [1440, 60],
      defaultVisibility: 'all_members',
      allowCoordinatorProjectScheduling: true,
      locations: [
        'SJMCH Auditorium, Puri',
        'Central Lecture Theatre',
        'Library Seminar Hall',
        'Editorial Desk Room',
        'Online / Virtual Hall',
      ],
      categories: [
        { id: 'society_activity', label: 'General Society Activity', color: '#102542', enabled: true, sortOrder: 1 },
        { id: 'editorial_planning', label: 'Editorial Planning', color: '#312e81', enabled: true, sortOrder: 2 },
        { id: 'publication_release', label: 'Publication Release', color: '#065f46', enabled: true, sortOrder: 3 },
        { id: 'workshop', label: 'Workshop & Training', color: '#b45309', enabled: true, sortOrder: 4 },
        { id: 'research_activity', label: 'Research Activity', color: '#0f766e', enabled: true, sortOrder: 5 },
        { id: 'internal_deadline', label: 'Internal Deadline', color: '#9f1239', enabled: true, sortOrder: 6 },
        { id: 'academic_holiday', label: 'Holiday / Academic Break', color: '#475569', enabled: true, sortOrder: 7 },
        { id: 'exam_period', label: 'Examination Period', color: '#be123c', enabled: true, sortOrder: 8 },
      ],
      academicPolicies: [
        {
          id: 'pol_exam_2nd_prof',
          title: '2nd Prof Internal Assessments',
          kind: 'exam_period',
          startDate: new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10),
          endDate: new Date(Date.now() + 6 * 86_400_000).toISOString().slice(0, 10),
          severity: 'restricted',
          targetBatches: ['MBBS 2023', 'MBBS 2024'],
          notes: 'Avoid scheduling heavy rehearsals or evening reviews during academic assessments.',
          enabled: true,
        },
        {
          id: 'pol_winter_recess',
          title: 'College Winter Academic Recess',
          kind: 'holiday',
          startDate: new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10),
          endDate: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10),
          severity: 'advisory',
          targetBatches: [],
          notes: 'Official college holiday — digital submissions remain accessible remotely.',
          enabled: true,
        },
      ],
    },
  };

  await db.collection('config_versions').doc('sampriti_v0001').set({
    societyId: 'sampriti',
    versionNumber: 1,
    changeSummary: 'Initial Stage 2.1 baseline configuration (emulator demo)',
    publishedAt: now,
    publishedByUid: superAdmin.uid,
    publishedByName: superAdmin.displayName,
    snapshot: initialPublished,
  });
  await db.collection('config_published').doc('sampriti').set(initialPublished);
  await db.collection('config_drafts').doc('sampriti').set({
    ...initialPublished,
    draftRevision: 1,
    baseVersionNumber: 1,
    lastEditedByUid: superAdmin.uid,
    lastEditedByName: superAdmin.displayName,
    lastEditedAt: now,
    dirtySections: [],
  });

  if (designatedGoogleAdmin) {
    await db.collection('members').doc(designatedGoogleAdmin.uid).set({
      uid: designatedGoogleAdmin.uid,
      name: designatedGoogleAdmin.displayName || 'Designated Custodian (Emulator Google)',
      email: designatedGoogleAdmin.email,
      role: 'super_admin',
      designation: 'Assistant Secretary',
      batchOrDepartment: 'Institutional Custodian (Emulator Google)',
      bio: 'Optional emulator-only Google Sign-In Super Admin account.',
      joinedAt: now,
      status: 'active',
      stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 },
      achievements: [],
      updatedAt: now,
    });
  }

  await db.collection('members').doc(superAdmin.uid).set({
    uid: superAdmin.uid,
    name: 'Dr. A. Patnaik',
    email: 'superadmin.demo@sampriti.local',
    role: 'super_admin',
    designation: 'Assistant Secretary',
    batchOrDepartment: 'SAMPRITI Executive Office',
    bio: 'Synthetic test Super Admin account for local emulator acceptance.',
    joinedAt: now,
    status: 'active',
    stats: { totalCredits: 120, completedTasks: 3, pendingTasks: 0, overdueTasks: 0, completionRate: 100, eventsParticipated: 2 },
    achievements: [
      { id: 'ach_1', badgeCode: 'first_contribution', title: 'Inaugural Contributor', description: 'First approved task.', earnedAt: now },
      { id: 'ach_2', badgeCode: 'editorial_fellow', title: 'Editorial Fellow', description: 'Earned 100 verified SAMPRITI credits.', earnedAt: now },
    ],
    updatedAt: now,
  });

  await db.collection('members').doc(secretary.uid).set({
    uid: secretary.uid,
    name: 'R. Mohanty',
    email: 'secretary.demo@sampriti.local',
    role: 'secretary',
    designation: 'Secretary',
    batchOrDepartment: 'MBBS 2022',
    bio: 'Synthetic Secretary test account & succession candidate.',
    joinedAt: now,
    status: 'active',
    stats: { totalCredits: 85, completedTasks: 2, pendingTasks: 1, overdueTasks: 0, completionRate: 67, eventsParticipated: 2 },
    achievements: [
      { id: 'ach_sec_1', badgeCode: 'first_contribution', title: 'Inaugural Contributor', description: 'First approved task.', earnedAt: now },
    ],
    updatedAt: now,
  });
  await db.collection('members').doc(secretary.uid).collection('private').doc('contact').set({
    phone: '+91-9000000001',
    updatedAt: now,
  });

  await db.collection('members').doc(member1.uid).set({
    uid: member1.uid,
    name: 'S. Dash',
    email: 'member.demo@sampriti.local',
    role: 'member',
    designation: 'Editorial Member',
    batchOrDepartment: 'MBBS 2023',
    bio: 'Synthetic member test account.',
    joinedAt: now,
    status: 'active',
    stats: { totalCredits: 40, completedTasks: 1, pendingTasks: 1, overdueTasks: 0, completionRate: 50, eventsParticipated: 1 },
    achievements: [],
    updatedAt: now,
  });
  await db.collection('members').doc(member1.uid).collection('private').doc('contact').set({
    phone: '+91-9000000002',
    updatedAt: now,
  });

  // Synthetic Custom Roles (Stage 2.3)
  await db.collection('role_definitions').doc('proofreading_lead').set({
    id: 'proofreading_lead',
    name: 'Proofreading Lead',
    description: 'Reviews manuscript submissions and approves peer edits within cap.',
    badgeColor: 'indigo',
    defaultDesignation: 'Proofreading Lead',
    status: 'active',
    permissions: {
      'submissions.review': true,
      'tasks.manage': false,
      'events.manage': false,
      'announcements.manage': false,
      'config.edit_draft': false,
    },
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('role_definitions').doc('event_convener').set({
    id: 'event_convener',
    name: 'Event & Symposium Convener',
    description: 'Coordinates society workshops, symposium venues, and notices.',
    badgeColor: 'emerald',
    defaultDesignation: 'Event Coordinator',
    status: 'active',
    permissions: {
      'events.manage': true,
      'announcements.manage': true,
    },
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('role_definitions').doc('legacy_liaison').set({
    id: 'legacy_liaison',
    name: 'Previous Volume Liaison',
    description: 'Archived historical custom role sample.',
    badgeColor: 'beige',
    status: 'archived',
    permissions: { 'announcements.manage': true },
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
    archivedAt: now,
    archivedByUid: superAdmin.uid,
  });

  await db.collection('members').doc(customReviewer.uid).set({
    uid: customReviewer.uid,
    name: 'P. Sen',
    email: 'reviewer.demo@sampriti.local',
    role: 'member',
    customRoleId: 'proofreading_lead',
    customRoleName: 'Proofreading Lead',
    customRoleBadgeColor: 'indigo',
    designation: 'Proofreading Lead',
    batchOrDepartment: 'MBBS 2022',
    bio: 'Synthetic member assigned the custom Proofreading Lead role (submissions.review only).',
    joinedAt: now,
    status: 'active',
    stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 1 },
    achievements: [],
    updatedAt: now,
  });
  await db.collection('members').doc(customReviewer.uid).collection('private').doc('contact').set({
    phone: '+91-9000000003',
    updatedAt: now,
  });

  await Promise.all([
    db.collection('members').doc(scopedReviewer.uid).set({
      uid: scopedReviewer.uid,
      name: 'A. Tripathy',
      email: 'scoped_reviewer.demo@sampriti.local',
      role: 'member',
      designation: 'Issue Peer Reviewer',
      batchOrDepartment: 'MBBS 2022',
      bio: 'Standard member appointed as reviewer only on specific tasks (no global submissions.review permission).',
      joinedAt: now,
      status: 'active',
      stats: { totalCredits: 30, completedTasks: 1, pendingTasks: 0, overdueTasks: 0, completionRate: 100, eventsParticipated: 1 },
      achievements: [],
      updatedAt: now,
    }),
    db.collection('members').doc(projectCoordinator.uid).set({
      uid: projectCoordinator.uid,
      name: 'K. Panda',
      email: 'coordinator.demo@sampriti.local',
      role: 'member',
      designation: 'Newsletter Coordinator',
      batchOrDepartment: 'MBBS 2023',
      bio: 'Project Coordinator for Winter Edition Newsletter (does NOT automatically hold task review or credit authority).',
      joinedAt: now,
      status: 'active',
      stats: { totalCredits: 45, completedTasks: 2, pendingTasks: 1, overdueTasks: 0, completionRate: 67, eventsParticipated: 2 },
      achievements: [],
      updatedAt: now,
    }),
    db.collection('members').doc(ordinaryMember2.uid).set({
      uid: ordinaryMember2.uid,
      name: 'N. Nayak',
      email: 'ordinary.demo@sampriti.local',
      role: 'member',
      designation: 'Society Member',
      batchOrDepartment: 'MBBS 2024',
      bio: 'Ordinary contributor without Coordinator, Team Leader, or Reviewer authority.',
      joinedAt: now,
      status: 'active',
      stats: { totalCredits: 15, completedTasks: 1, pendingTasks: 3, overdueTasks: 0, completionRate: 25, eventsParticipated: 1 },
      achievements: [],
      updatedAt: now,
    }),
    db.collection('members').doc(suspendedMember.uid).set({
      uid: suspendedMember.uid,
      name: 'B. Biswal',
      email: 'suspended.demo@sampriti.local',
      role: 'member',
      designation: 'Suspended Account',
      batchOrDepartment: 'MBBS 2023',
      bio: 'Suspended membership status test fixture.',
      joinedAt: now,
      status: 'suspended',
      stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 },
      achievements: [],
      updatedAt: now,
    }),
  ]);

  // Synthetic Workflow Templates & Immutable v1 Versions (Stage 2.3)
  const buildWorkflowPreset = (id, name, category, desc, labels, requireAttachment = false, checklistPrompt = undefined) => {
    const reviewers = ['super_admin', 'secretary'];
    const definition = {
      name,
      description: desc,
      category,
      stages: [
        { id: 'assigned', label: labels.start, kind: 'start', responsibleRole: 'assignee', reviewerTiers: reviewers, allowSelfApproval: false, awardCreditsOnEnter: false, sortOrder: 1 },
        { id: 'in_progress', label: labels.work, kind: 'work', responsibleRole: 'assignee', reviewerTiers: reviewers, allowSelfApproval: false, awardCreditsOnEnter: false, sortOrder: 2 },
        { id: 'submitted', label: labels.submission, kind: 'submission', responsibleRole: 'assignee', reviewerTiers: reviewers, allowSelfApproval: false, awardCreditsOnEnter: false, sortOrder: 3 },
        { id: 'under_review', label: labels.review, kind: 'review', responsibleRole: 'reviewer', reviewerTiers: reviewers, reviewerCustomRoleIds: id === 'journal_article' ? ['proofreading_lead'] : [], allowSelfApproval: false, awardCreditsOnEnter: false, sortOrder: 4 },
        { id: 'revision_required', label: labels.revision, kind: 'revision', responsibleRole: 'assignee', reviewerTiers: reviewers, allowSelfApproval: false, awardCreditsOnEnter: false, sortOrder: 5 },
        { id: 'approved', label: labels.approved, kind: 'approved', responsibleRole: 'reviewer', reviewerTiers: reviewers, reviewerCustomRoleIds: id === 'journal_article' ? ['proofreading_lead'] : [], allowSelfApproval: false, awardCreditsOnEnter: true, sortOrder: 6 },
        { id: 'rejected', label: labels.rejected, kind: 'rejected', responsibleRole: 'reviewer', reviewerTiers: reviewers, allowSelfApproval: false, awardCreditsOnEnter: false, sortOrder: 7 },
      ],
      transitions: [
        { id: 't1', fromStageId: 'assigned', toStageId: 'in_progress', label: 'Begin Work', actionType: 'start_work', allowedActor: 'assignee', requireNotes: false },
        { id: 't2', fromStageId: 'assigned', toStageId: 'submitted', label: 'Submit Directly', actionType: 'submit_work', allowedActor: 'assignee', requireNotes: false },
        { id: 't3', fromStageId: 'in_progress', toStageId: 'submitted', label: 'Submit for Review', actionType: 'submit_work', allowedActor: 'assignee', requireNotes: false },
        { id: 't4', fromStageId: 'submitted', toStageId: 'under_review', label: 'Begin Review', actionType: 'begin_review', allowedActor: 'reviewer', requireNotes: false },
        { id: 't5', fromStageId: 'submitted', toStageId: 'approved', label: 'Approve & Award Credits', actionType: 'approve_and_complete', allowedActor: 'reviewer', requireNotes: false },
        { id: 't6', fromStageId: 'submitted', toStageId: 'revision_required', label: 'Request Revisions', actionType: 'request_revision', allowedActor: 'reviewer', requireNotes: true },
        { id: 't7', fromStageId: 'submitted', toStageId: 'rejected', label: 'Reject', actionType: 'reject', allowedActor: 'reviewer', requireNotes: true },
        { id: 't8', fromStageId: 'under_review', toStageId: 'approved', label: 'Approve & Award Credits', actionType: 'approve_and_complete', allowedActor: 'reviewer', requireNotes: false },
        { id: 't9', fromStageId: 'under_review', toStageId: 'revision_required', label: 'Return for Revisions', actionType: 'request_revision', allowedActor: 'reviewer', requireNotes: true },
        { id: 't10', fromStageId: 'under_review', toStageId: 'rejected', label: 'Reject', actionType: 'reject', allowedActor: 'reviewer', requireNotes: true },
        { id: 't11', fromStageId: 'revision_required', toStageId: 'submitted', label: 'Resubmit', actionType: 'submit_work', allowedActor: 'assignee', requireNotes: false },
      ],
      submissionRequirements: {
        requireSummary: true,
        minSummaryLength: 15,
        requireAttachment,
        allowedAttachmentTypes: id === 'photography' ? ['image'] : ['pdf', 'doc', 'image', 'text'],
        requireExternalLink: false,
        ...(checklistPrompt ? { checklistPrompt } : {}),
      },
      creditRule: { trigger: 'on_final_approval' },
      ruleIndex: {
        allowedTransitions: {
          'assigned->in_progress': 'assignee',
          'assigned->submitted': 'assignee',
          'in_progress->submitted': 'assignee',
          'submitted->under_review': 'reviewer',
          'submitted->approved': 'reviewer',
          'submitted->revision_required': 'reviewer',
          'submitted->rejected': 'reviewer',
          'under_review->approved': 'reviewer',
          'under_review->revision_required': 'reviewer',
          'under_review->rejected': 'reviewer',
          'revision_required->submitted': 'assignee',
        },
        secretaryAllowedDecisions: {
          under_review: true,
          approved: true,
          revision_required: true,
          rejected: true,
        },
        customRoleAllowedByDecision: {
          under_review: id === 'journal_article' ? { proofreading_lead: true } : {},
          approved: id === 'journal_article' ? { proofreading_lead: true } : {},
          revision_required: {},
          rejected: {},
        },
        requireNotesDecisions: {
          revision_required: true,
          rejected: true,
        },
        allowCreditAward: true,
      },
    };
    return { id, definition };
  };

  const wfPresets = [
    buildWorkflowPreset('general_task', 'General Task Assignment', 'Operations', 'Standard society task workflow with verified credit release.', { start: 'Assigned', work: 'In Progress', submission: 'Submitted', review: 'Under Review', revision: 'Revision Required', approved: 'Approved', rejected: 'Rejected' }),
    buildWorkflowPreset('journal_article', 'Journal Article Publication', 'Editorial & Journal', 'Academic manuscript drafting, peer screening, and print clearance.', { start: 'Manuscript Assigned', work: 'Drafting & Referencing', submission: 'Submitted for Peer Review', review: 'Editorial Screening', revision: 'Galley & Citation Revision', approved: 'Cleared for Publication', rejected: 'Declined' }, true, 'I confirm authorship declarations and Vancouver citations have been verified.'),
    buildWorkflowPreset('creative_writing', 'Creative Writing', 'Humanities', 'Poetry, essays, and medical humanities prose with literary critique.', { start: 'Prompt Assigned', work: 'Drafting Piece', submission: 'Submitted Draft', review: 'Literary Critique', revision: 'Polish & Revision', approved: 'Selected for Print', rejected: 'Not Selected' }),
    buildWorkflowPreset('photography', 'Photography', 'Visual Media', 'Campus event coverage requiring high-resolution image upload.', { start: 'Brief Assigned', work: 'Shoot & Curation', submission: 'Photos Uploaded', review: 'Visual Curation Review', revision: 'Crop & Caption Revision', approved: 'Approved for Archive', rejected: 'Rejected' }, true),
    buildWorkflowPreset('research_activity', 'Research Activities', 'Research', 'Structured clinical study milestone tracking with document verification.', { start: 'Protocol Assigned', work: 'Literature & Data Work', submission: 'Report Submitted', review: 'Faculty Review', revision: 'Methodology Revision', approved: 'Research Verified', rejected: 'Rejected' }, true),
    buildWorkflowPreset('editorial_review', 'Editorial Review', 'Editorial & Journal', 'Copyediting and Chief Editor press sign-off.', { start: 'Manuscript Queued', work: 'Copyediting & Proofing', submission: 'Proof Submitted', review: 'Chief Editor Sign-Off', revision: 'Final Proof Corrections', approved: 'Press Ready', rejected: 'Returned' }),
  ];

  await Promise.all(
    wfPresets.flatMap(({ id, definition }) => {
      const versionId = `${id}_v0001`;
      return [
        db.collection('workflow_versions').doc(versionId).set({
          templateId: id,
          templateName: definition.name,
          versionNumber: 1,
          changeSummary: 'Initial built-in Stage 2.3 preset',
          definition,
          publishedAt: now,
          publishedByUid: superAdmin.uid,
          publishedByName: superAdmin.displayName,
        }),
        db.collection('workflow_templates').doc(id).set({
          id,
          name: definition.name,
          description: definition.description,
          category: definition.category,
          status: 'published',
          draft: definition,
          latestVersionNumber: 1,
          latestPublishedVersionId: versionId,
          latestPublishedDefinition: definition,
          createdByUid: superAdmin.uid,
          createdAt: now,
          updatedAt: now,
          publishedAt: now,
          publishedByUid: superAdmin.uid,
        }),
      ];
    }),
  );

  await db.collection('enrollment_requests').doc(pendingUser.uid).set({
    uid: pendingUser.uid,
    name: 'T. Behera',
    email: 'applicant.demo@sampriti.local',
    designation: 'Editorial Member',
    batchOrDepartment: 'MBBS 2024',
    reason: 'Interested in proofreading clinical case reports.',
    status: 'pending',
    requestedAt: now,
    updatedAt: now,
  });

  const lastYearStart = '2025-07-01T00:00:00.000Z';
  const lastYearEnd = '2026-06-30T23:59:59.000Z';
  const lastYearArchivedAt = '2026-07-01T00:05:00.000Z';

  await db.collection('academic_sessions').doc('2025-2026').set({
    id: '2025-2026',
    label: '2025–2026',
    title: 'Academic Session 2025–2026 (Volume 3)',
    startDate: lastYearStart,
    endDate: lastYearEnd,
    status: 'archived',
    description: 'Completed historical archive preserved cleanly across rollover.',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    officeBearersSnapshot: [
      {
        uid: superAdmin.uid,
        name: 'Dr. A. Patnaik',
        email: 'superadmin.demo@sampriti.local',
        role: 'super_admin',
        designation: 'Assistant Secretary',
      },
      {
        uid: secretary.uid,
        name: 'R. Mohanty',
        email: 'secretary.demo@sampriti.local',
        role: 'secretary',
        designation: 'Secretary',
      },
    ],
    leaderboardSnapshot: [
      {
        rank: 1,
        uid: superAdmin.uid,
        name: 'Dr. A. Patnaik',
        designation: 'Assistant Secretary',
        role: 'super_admin',
        sessionCredits: 85,
        lifetimeCredits: 120,
        completedTasks: 2,
      },
      {
        rank: 2,
        uid: secretary.uid,
        name: 'R. Mohanty',
        designation: 'Secretary',
        role: 'secretary',
        sessionCredits: 50,
        lifetimeCredits: 85,
        completedTasks: 1,
      },
    ],
    summaryStats: {
      totalEvents: 1,
      totalTasks: 1,
      totalCreditsAwarded: 135,
      totalAnnouncements: 1,
      activeMemberCount: 3,
    },
    rollover: {
      status: 'completed',
      phase: 'completed',
      targetNextSessionId: '2026-2027',
      unfinishedTaskAction: 'leave_in_archive',
      ongoingEventAction: 'mark_completed',
      unfinishedTasksCount: 0,
      carriedForwardTaskIds: [],
      ongoingEventsCount: 0,
      updatedEventIds: [],
      completedAt: lastYearArchivedAt,
      completedByUid: superAdmin.uid,
      resumedCount: 0,
    },
    archivedAt: lastYearArchivedAt,
    archivedByUid: superAdmin.uid,
    createdByUid: superAdmin.uid,
    createdAt: lastYearStart,
    updatedAt: lastYearArchivedAt,
  });

  await db.collection('academic_sessions').doc('2026-2027').set({
    id: '2026-2027',
    label: '2026–2027',
    title: 'Academic Session 2026–2027 (Volume 4)',
    startDate: '2026-07-01T00:00:00.000Z',
    endDate: '2027-06-30T23:59:59.000Z',
    status: 'active',
    description: 'Current active SAMPRITI editorial and academic cycle.',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    activatedAt: now,
    activatedByUid: superAdmin.uid,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('academic_sessions').doc('2027-2028').set({
    id: '2027-2028',
    label: '2027–2028',
    title: 'Academic Session 2027–2028 (Volume 5)',
    startDate: '2027-07-01T00:00:00.000Z',
    endDate: '2028-06-30T23:59:59.000Z',
    status: 'upcoming',
    description: 'Scheduled next annual term ready for Annual Rollover acceptance testing.',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('system_settings').doc('active_session').set({
    sessionId: '2026-2027',
    academicCycle: '2026–2027',
    rolloverVersion: 1,
    activatedAt: now,
    activatedByUid: superAdmin.uid,
    updatedAt: now,
  });

  await db.collection('events').doc('demo_evt_hist_1').set({
    title: 'Volume 3 Medical Humanities Inaugural Issue',
    description: 'Archived flagship edition launch from Academic Session 2025–2026.',
    category: 'journal_release',
    venue: 'Central Lecture Theatre',
    startAt: '2025-11-15T10:00:00.000Z',
    endAt: '2025-11-15T13:00:00.000Z',
    status: 'completed',
    manualStatusOverride: true,
    schedule: [{ id: 'sh1', timeLabel: '10:30 AM', title: 'Volume 3 Presentation', speakerOrLead: 'Dr. A. Patnaik' }],
    organizerUids: [superAdmin.uid, secretary.uid],
    attachments: [],
    photoUrls: [],
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdByUid: superAdmin.uid,
    createdAt: lastYearStart,
    updatedAt: lastYearArchivedAt,
  });

  await db.collection('events').doc('demo_evt_1').set({
    title: 'Annual Journal Volume Release',
    description: 'Formal launch of the SAMPRITI annual medical Humanities & research edition.',
    category: 'journal_release',
    venue: 'SJMCH Auditorium, Puri',
    startAt: futureEventStart,
    endAt: futureEventEnd,
    status: 'upcoming',
    manualStatusOverride: false,
    schedule: [{ id: 's1', timeLabel: '10:00 AM', title: 'Editorial Address', speakerOrLead: 'Dr. A. Patnaik' }],
    organizerUids: [superAdmin.uid, secretary.uid],
    attachments: [],
    photoUrls: [],
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('tasks').doc('demo_task_hist_1').set({
    title: 'Volume 3 Final Proofing & Print Sign-Off',
    description: 'Completed and approved proofing cycle for Volume 3 archive.',
    instructions: 'Verified typesetting and faculty forewords.',
    eventId: 'demo_evt_hist_1',
    assignedTo: [superAdmin.uid, secretary.uid],
    createdByUid: superAdmin.uid,
    priority: 'high',
    deadline: '2025-11-10T18:00:00.000Z',
    creditValue: 50,
    attachments: [],
    assigneeStates: {
      [superAdmin.uid]: { uid: superAdmin.uid, status: 'approved', updatedAt: lastYearArchivedAt, reviewedAt: lastYearArchivedAt, creditsAwarded: 50, history: [] },
      [secretary.uid]: { uid: secretary.uid, status: 'approved', updatedAt: lastYearArchivedAt, reviewedAt: lastYearArchivedAt, creditsAwarded: 50, history: [] },
    },
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: lastYearStart,
    updatedAt: lastYearArchivedAt,
  });

  await db.collection('tasks').doc('demo_task_2').set({
    title: 'Prepare Volume 4 Editorial Charter',
    description: 'Approved baseline editorial charter task for Academic Session 2026–2027.',
    instructions: 'Compile section editor guidelines.',
    eventId: 'demo_evt_1',
    assignedTo: [superAdmin.uid, secretary.uid],
    createdByUid: superAdmin.uid,
    priority: 'high',
    deadline: taskDeadline,
    creditValue: 35,
    attachments: [],
    assigneeStates: {
      [superAdmin.uid]: { uid: superAdmin.uid, status: 'approved', updatedAt: now, reviewedAt: now, creditsAwarded: 35, history: [] },
      [secretary.uid]: { uid: secretary.uid, status: 'approved', updatedAt: now, reviewedAt: now, creditsAwarded: 35, history: [] },
    },
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: now,
    updatedAt: now,
  });

  const journalSnapshot = wfPresets.find((p) => p.id === 'journal_article').definition;

  await db.collection('tasks').doc('demo_task_1').set({
    title: 'Copyedit Original Research Manuscripts',
    description: 'Review Vancouver citations and abstract formatting for Volume 4.',
    instructions: 'Check references and verify author affiliations.',
    eventId: 'demo_evt_1',
    teamName: 'Editorial Proofing Team',
    leaderUid: secretary.uid,
    assignedTo: [secretary.uid, member1.uid],
    createdByUid: superAdmin.uid,
    priority: 'medium',
    deadline: taskDeadline,
    creditValue: 25,
    attachments: [],
    workflowTemplateId: 'journal_article',
    workflowTemplateName: 'Journal Article Publication',
    workflowVersionId: 'journal_article_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: journalSnapshot,
    assigneeStates: {
      [secretary.uid]: {
        uid: secretary.uid,
        status: 'in_progress',
        currentStageId: 'in_progress',
        currentStageLabel: 'Drafting & Referencing',
        updatedAt: now,
        creditsAwarded: 0,
        history: [],
      },
      [member1.uid]: {
        uid: member1.uid,
        status: 'assigned',
        currentStageId: 'assigned',
        currentStageLabel: 'Manuscript Assigned',
        updatedAt: now,
        creditsAwarded: 0,
        history: [],
      },
    },
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: now,
    updatedAt: now,
  });

  if (process.env.SAMPRITI_SUBMISSION_BROWSER === 'isolated') {
    await db.collection('config_published').doc('sampriti').update({
      submissionStorage: { enabled: true, maxFileBytes: 20 * 1024 * 1024, maxFiles: 5, formats: ['pdf'] },
    });
    const template = (await db.collection('tasks').doc('demo_task_1').get()).data();
    for (const viewport of ['desktop', 'mobile']) {
      const { workflowSnapshot, workflowTemplateId, workflowTemplateName, workflowVersionId, workflowVersionNumber, ...task } = template;
      await db.collection('tasks').doc('storage_' + viewport).set({
        ...task, title: 'Private file rehearsal ' + viewport, assignedTo: [member1.uid],
        assigneeStates: { [member1.uid]: task.assigneeStates[member1.uid] }, reviewerUids: [secretary.uid],
      });
      await db.collection('tasks').doc('storage_nonpilot_' + viewport).set({
        ...task, title: 'Link-only rehearsal ' + viewport, assignedTo: [ordinaryMember2.uid],
        assigneeStates: {
          [ordinaryMember2.uid]: { ...task.assigneeStates[member1.uid], uid: ordinaryMember2.uid },
        },
        reviewerUids: [secretary.uid],
      });
    }
  }

  await db.collection('announcements').doc('demo_ann_hist_1').set({
    title: 'Volume 3 Archive Published',
    body: 'All Volume 3 editorial credits and manuscripts from 2025–2026 are archived cleanly.',
    category: 'editorial',
    eventId: 'demo_evt_hist_1',
    pinned: false,
    priority: 'general',
    audienceScope: 'all_members',
    requireAcknowledgement: false,
    announcementVersion: 1,
    authorUid: superAdmin.uid,
    authorName: 'Dr. A. Patnaik',
    authorRole: 'super_admin',
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    publishedAt: lastYearArchivedAt,
    updatedAt: lastYearArchivedAt,
  });

  await db.collection('announcements').doc('demo_ann_1').set({
    title: 'Welcome to Local Emulator Acceptance Testing',
    body: 'This isolated environment uses synthetic data only. Test Branding, Categories, Credits, Rollback, Academic Sessions, and 2-Step Succession freely.',
    category: 'editorial',
    eventId: 'demo_evt_1',
    pinned: true,
    priority: 'important',
    audienceScope: 'all_members',
    requireAcknowledgement: false,
    announcementVersion: 1,
    authorUid: superAdmin.uid,
    authorName: 'Dr. A. Patnaik',
    authorRole: 'super_admin',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    publishedAt: now,
    updatedAt: now,
  });

  await db.collection('announcements').doc('demo_ann_ack_winter').set({
    title: 'Mandatory Winter Edition Submission Ethics & Attribution Policy',
    body: 'All contributors and editors must confirm attribution, original photography consent, and plagiarism checks before final Winter Issue sign-off.',
    category: 'policy',
    eventId: '',
    pinned: true,
    priority: 'urgent',
    audienceScope: 'all_members',
    requireAcknowledgement: true,
    acknowledgementDeadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    announcementVersion: 1,
    authorUid: superAdmin.uid,
    authorName: 'Dr. A. Patnaik',
    authorRole: 'super_admin',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    publishedAt: now,
    updatedAt: now,
  });

  await db
    .collection('announcement_acknowledgements')
    .doc(`demo_ann_ack_winter_v1_${secretary.uid}`)
    .set({
      id: `demo_ann_ack_winter_v1_${secretary.uid}`,
      announcementId: 'demo_ann_ack_winter',
      announcementVersion: 1,
      uid: secretary.uid,
      memberName: 'R. Mohanty',
      memberDesignation: 'General Secretary',
      acknowledgedAt: new Date(),
    });

  await db.collection('announcements').doc('demo_ann_staff_only').set({
    title: 'Staff Governance Reminder: Review SLA & Session Readiness',
    body: 'Confidential coordinator and Secretary briefing on end-of-term review turnaround and credit cap verification.',
    category: 'governance',
    eventId: '',
    pinned: false,
    priority: 'important',
    audienceScope: 'staff_only',
    requireAcknowledgement: false,
    announcementVersion: 1,
    authorUid: superAdmin.uid,
    authorName: 'Dr. A. Patnaik',
    authorRole: 'super_admin',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    publishedAt: now,
    updatedAt: now,
  });

  // Ledger transactions summing strictly to each member's lifetime & session totals
  await db.collection('credit_transactions').doc('demo_tx_hist_sa_1').set({
    memberUid: superAdmin.uid,
    memberName: 'Dr. A. Patnaik',
    type: 'task_reward',
    amount: 50,
    taskId: 'demo_task_hist_1',
    eventId: 'demo_evt_hist_1',
    reason: 'Volume 3 Final Proofing & Print Sign-Off',
    issuedByUid: superAdmin.uid,
    issuedByRole: 'super_admin',
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: '2025-11-12T10:00:00.000Z',
  });

  await db.collection('credit_transactions').doc('demo_tx_hist_sa_2').set({
    memberUid: superAdmin.uid,
    memberName: 'Dr. A. Patnaik',
    type: 'event_contribution',
    amount: 35,
    eventId: 'demo_evt_hist_1',
    reason: 'Volume 3 Editorial Stewardship',
    issuedByUid: superAdmin.uid,
    issuedByRole: 'super_admin',
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: '2025-11-15T14:00:00.000Z',
  });

  await db.collection('credit_transactions').doc('demo_tx_hist_sec_1').set({
    memberUid: secretary.uid,
    memberName: 'R. Mohanty',
    type: 'task_reward',
    amount: 50,
    taskId: 'demo_task_hist_1',
    eventId: 'demo_evt_hist_1',
    reason: 'Volume 3 Final Proofing & Print Sign-Off',
    issuedByUid: superAdmin.uid,
    issuedByRole: 'super_admin',
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: '2025-11-12T10:05:00.000Z',
  });

  await db.collection('credit_transactions').doc('demo_tx_sa_26').set({
    memberUid: superAdmin.uid,
    memberName: 'Dr. A. Patnaik',
    type: 'task_reward',
    amount: 35,
    taskId: 'demo_task_2',
    eventId: 'demo_evt_1',
    reason: 'Prepare Volume 4 Editorial Charter',
    issuedByUid: superAdmin.uid,
    issuedByRole: 'super_admin',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: now,
  });

  await db.collection('credit_transactions').doc('demo_tx_sec_26').set({
    memberUid: secretary.uid,
    memberName: 'R. Mohanty',
    type: 'task_reward',
    amount: 35,
    taskId: 'demo_task_2',
    eventId: 'demo_evt_1',
    reason: 'Prepare Volume 4 Editorial Charter',
    issuedByUid: superAdmin.uid,
    issuedByRole: 'super_admin',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: now,
  });

  await db.collection('credit_transactions').doc('demo_tx_1').set({
    memberUid: member1.uid,
    memberName: 'S. Dash',
    type: 'event_contribution',
    amount: 40,
    eventId: 'demo_evt_1',
    reason: 'Abstract compilation support (Synthetic Demo)',
    issuedByUid: superAdmin.uid,
    issuedByRole: 'super_admin',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: now,
  });

  // Stage 2.4 Demo Event Templates, Published Forms, Rubrics & Live Blind-Judged Competition
  const demoFormSchema = {
    title: 'Annual Literary Contest Registration',
    description: 'Minimal PII participant entry form for Volume 4 Literary Contest.',
    purpose: 'registration',
    collectMinimalPiiOnly: true,
    retentionDays: 365,
    fields: [
      { id: 'batch_dept', type: 'short_text', label: 'Batch / Department', required: true, sortOrder: 1 },
      { id: 'category_track', type: 'dropdown', label: 'Writing Track', options: ['Medical Humanities Essay', 'Poetry', 'Reflective Prose'], required: true, sortOrder: 2 },
      { id: 'rules_ack', type: 'consent', label: 'I confirm my entry contains zero identifying watermarks or author names.', required: true, sortOrder: 3 },
    ],
  };
  await db.collection('form_versions').doc('demo_reg_form_v0001').set({
    formId: 'demo_reg_form',
    formTitle: demoFormSchema.title,
    purpose: 'registration',
    versionNumber: 1,
    changeSummary: 'Initial Stage 2.4 demo registration form',
    schema: demoFormSchema,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    publishedAt: now,
    publishedByUid: superAdmin.uid,
    publishedByName: superAdmin.displayName,
  });
  await db.collection('form_definitions').doc('demo_reg_form').set({
    id: 'demo_reg_form',
    title: demoFormSchema.title,
    description: demoFormSchema.description,
    purpose: 'registration',
    status: 'published',
    draft: demoFormSchema,
    latestVersionNumber: 1,
    latestPublishedVersionId: 'demo_reg_form_v0001',
    latestPublishedSchema: demoFormSchema,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
    publishedByUid: superAdmin.uid,
  });

  const demoRubricDef = {
    name: 'Literary & Editorial Evaluation Rubric',
    description: 'Originality, structure, style & adherence rubric.',
    criteria: [
      { id: 'originality', title: 'Originality & Theme Depth', maxMarks: 25, weightPercent: 30 },
      { id: 'structure', title: 'Narrative Coherence & Structure', maxMarks: 25, weightPercent: 25 },
      { id: 'expression', title: 'Literary Style & Language', maxMarks: 25, weightPercent: 30 },
      { id: 'formatting', title: 'Adherence to Prompt & Guidelines', maxMarks: 25, weightPercent: 15 },
    ],
    criterionMaxMarks: { originality: 25, structure: 25, expression: 25, formatting: 25 },
    criterionWeights: { originality: 30, structure: 25, expression: 30, formatting: 15 },
    maxRawScore: 100,
    maxWeightedScore: 100,
  };
  await db.collection('rubric_versions').doc('literary_editorial_rubric_v0001').set({
    rubricId: 'literary_editorial_rubric',
    rubricName: demoRubricDef.name,
    versionNumber: 1,
    changeSummary: 'Initial Stage 2.4 Literary Rubric',
    definition: demoRubricDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    publishedAt: now,
    publishedByUid: superAdmin.uid,
    publishedByName: superAdmin.displayName,
  });
  await db.collection('judging_rubrics').doc('literary_editorial_rubric').set({
    id: 'literary_editorial_rubric',
    name: demoRubricDef.name,
    description: demoRubricDef.description,
    status: 'published',
    draft: demoRubricDef,
    latestVersionNumber: 1,
    latestPublishedVersionId: 'literary_editorial_rubric_v0001',
    latestPublishedDefinition: demoRubricDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('events').doc('demo_comp_1').set({
    title: 'Volume 4 Medical Humanities Essay Contest',
    description: 'Anonymous jury-evaluated literary competition with dynamic registration and rubric scoring.',
    category: 'competition',
    venue: 'SJMCH Central Auditorium & Portal',
    format: 'hybrid',
    visibility: 'public',
    publicationStatus: 'published',
    isCompetition: true,
    isMultiDay: false,
    participationMode: 'both',
    teamSizeMin: 1,
    teamSizeMax: 2,
    participantLimit: 100,
    enableWaitlist: true,
    registrationOpenMs: Date.now() - 3_600_000,
    registrationCloseMs: Date.now() + 14 * 86_400_000,
    rulesAndInstructions: 'Blind evaluation is active: omit personal names inside submitted text.',
    registrationFormId: 'demo_reg_form',
    rounds: [
      {
        id: 'round_1',
        name: 'Blind Screening Round',
        sortOrder: 1,
        submissionRequired: true,
        anonymousJudging: true,
        rubricId: 'literary_editorial_rubric',
        rubricVersionId: 'literary_editorial_rubric_v0001',
        rubricVersionNumber: 1,
        rubricSnapshot: demoRubricDef,
        assignedJudgeUids: [customReviewer.uid, secretary.uid],
        aggregationMethod: 'weighted_sum',
        tieBreakerMethod: 'highest_weighted_criterion',
        qualificationThreshold: 70,
        scoringStatus: 'scoring_open',
      },
    ],
    roundRules: {
      round_1: {
        scoringStatus: 'scoring_open',
        assignedJudges: { [customReviewer.uid]: true, [secretary.uid]: true },
        assignedJudgeList: [customReviewer.uid, secretary.uid],
        anonymousJudging: true,
        maxRawScore: 100,
        maxWeightedScore: 100,
      },
    },
    creditPolicy: {
      participationCredits: 10,
      attendanceCredits: 5,
      winnerCredits: 35,
      runnerUpCredits: 25,
      thirdPlaceCredits: 15,
      autoAwardOnPublish: false,
    },
    startAt: futureEventStart,
    endAt: futureEventEnd,
    status: 'upcoming',
    manualStatusOverride: false,
    schedule: [{ id: 'c_sch_1', timeLabel: '02:00 PM', title: 'Blind Screening Briefing', speakerOrLead: 'P. Sen' }],
    organizerUids: [superAdmin.uid, secretary.uid],
    attachments: [],
    photoUrls: [],
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('event_slots').doc('demo_comp_1').set({
    eventId: 'demo_comp_1',
    participantLimit: 100,
    enableWaitlist: true,
    reservedCount: 1,
    waitlistCount: 0,
    updatedAt: now,
  });

  await db.collection('public_events').doc('demo_comp_1').set({
    id: 'demo_comp_1',
    title: 'Volume 4 Medical Humanities Essay Contest',
    description: 'Anonymous jury-evaluated literary competition with dynamic registration and rubric scoring.',
    category: 'competition',
    venue: 'SJMCH Central Auditorium & Portal',
    format: 'hybrid',
    isCompetition: true,
    participationMode: 'both',
    status: 'upcoming',
    startAt: futureEventStart,
    endAt: futureEventEnd,
    registrationOpenAt: new Date(Date.now() - 3_600_000).toISOString(),
    registrationCloseAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    publicRegistrationEnabled: false,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    updatedAt: now,
  });

  await db.collection('event_registrations').doc(`demo_comp_1__${member1.uid}`).set({
    id: `demo_comp_1__${member1.uid}`,
    eventId: 'demo_comp_1',
    eventTitle: 'Volume 4 Medical Humanities Essay Contest',
    uid: member1.uid,
    memberName: 'S. Dash',
    memberEmail: 'member.demo@sampriti.local',
    participantCode: 'SMP-84Q9KP',
    uploadKey: 'anon_demo_upload_key_1',
    registrationType: 'individual',
    status: 'approved',
    attendanceStatus: 'present',
    qualifiedRoundIds: [],
    submittedEntries: { round_1: { entryId: 'demo_entry_anon_1', entryCode: 'ENT-R1-401' } },
    formId: 'demo_reg_form',
    formVersionId: 'demo_reg_form_v0001',
    formVersionNumber: 1,
    answers: { batch_dept: 'MBBS 2023', category_track: 'Medical Humanities Essay', rules_ack: true },
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('competition_entries').doc('demo_entry_anon_1').set({
    id: 'demo_entry_anon_1',
    eventId: 'demo_comp_1',
    roundId: 'round_1',
    roundName: 'Blind Screening Round',
    entryCode: 'ENT-R1-401',
    anonymousJudging: true,
    displayLabel: 'Anonymous Entry #ENT-R1-401',
    registrationType: 'individual',
    submissionTitle: 'Empathy at the Bedside: Notes from Night Duty',
    submissionSummary: 'A reflective clinical humanities prose essay on listening to patients beyond the chart.',
    externalLinks: [],
    attachments: [],
    assignedJudgeUids: [customReviewer.uid, secretary.uid],
    qualificationStatus: 'submitted',
    submittedAt: now,
    updatedAt: now,
  });

  await db.collection('event_entry_links').doc('demo_entry_anon_1').set({
    id: 'demo_entry_anon_1',
    eventId: 'demo_comp_1',
    roundId: 'round_1',
    entryId: 'demo_entry_anon_1',
    entryCode: 'ENT-R1-401',
    registrationId: `demo_comp_1__${member1.uid}`,
    participantUid: member1.uid,
    participantCode: 'SMP-84Q9KP',
    participantName: 'S. Dash',
    createdAt: now,
  });

  await db.collection('audit_logs').doc('demo_audit_1').set({
    actorUid: superAdmin.uid,
    actorEmail: 'superadmin.demo@sampriti.local',
    actorRole: 'super_admin',
    action: 'config.published',
    targetType: 'config',
    targetId: 'sampriti_v0001',
    details: { versionNumber: 1, changeSummary: 'Initial emulator demo baseline' },
    createdAt: now,
  });

  // =========================================================================
  // Stage 2.5 Synthetic SAMPRITI Website CMS Seed
  // =========================================================================
  const siteAppearance = {
    siteTitle: 'SAMPRITI — SJMCH Puri',
    tagline: 'Literary, Scientific & Cultural Journal Society',
    institutionName: 'Sri Jagannath Medical College & Hospital, Puri',
    themePreset: 'navy_cream_institutional',
    primaryColor: '#102a43',
    secondaryColor: '#f5efe6',
    accentColor: '#9c7a3c',
    typography: 'serif_classic',
    headerStyle: 'institutional_bar',
    showDraftNoticeBanner: false,
    footerSummary: 'Official public journal, editorial archive & literary competition portal of SAMPRITI, SJMCH Puri.',
    copyrightText: '© SAMPRITI Journal Society, SJMCH Puri',
    socialLinks: [{ id: 'soc_web', platform: 'website', label: 'sampriti.live', url: 'https://sampriti.live' }],
    contactInfo: {
      email: 'editorial@sampriti.live',
      address: 'Sri Jagannath Medical College & Hospital, Puri, Odisha',
      officeHours: 'Mon–Sat • 04:00 PM – 05:30 PM',
    },
  };

  const siteNavigation = [
    { id: 'nav_home', label: 'Home', linkType: 'internal_page', pageId: 'page_home', slug: 'home', visible: true, sortOrder: 1, children: [] },
    { id: 'nav_about', label: 'About', linkType: 'internal_page', pageId: 'page_about', slug: 'about', visible: true, sortOrder: 2, children: [] },
    { id: 'nav_pubs', label: 'Publications', linkType: 'internal_page', pageId: 'page_publications', slug: 'publications', visible: true, sortOrder: 3, children: [] },
    { id: 'nav_board', label: 'Editorial Board', linkType: 'internal_page', pageId: 'page_editorial_board', slug: 'editorial-board', visible: true, sortOrder: 4, children: [] },
    { id: 'nav_events', label: 'Events', linkType: 'internal_page', pageId: 'page_events', slug: 'events', visible: true, sortOrder: 5, children: [] },
    { id: 'nav_gallery', label: 'Gallery', linkType: 'internal_page', pageId: 'page_gallery', slug: 'gallery', visible: true, sortOrder: 6, children: [] },
    { id: 'nav_contact', label: 'Contact', linkType: 'internal_page', pageId: 'page_contact', slug: 'contact', visible: true, sortOrder: 7, children: [] },
  ];

  const siteSeo = {
    titleTemplate: '%page% | SAMPRITI — SJMCH Puri',
    defaultDescription: 'Official journal publications, editorial board, literary competitions, and society updates of SAMPRITI at SJMCH Puri.',
    canonicalBaseUrl: 'https://sampriti.live',
    allowIndexing: true,
    robotsPolicy: 'index,follow',
  };

  const sitePublicFeeds = {
    featuredEventIds: ['demo_comp_1'],
    featuredAnnouncementIds: ['demo_ann_1'],
    featuredPublicationIds: ['pub_vol4_issue1'],
    featuredBoardIds: ['board_2026_2027'],
    featuredAchievementIds: ['ach_demo_1'],
    featuredResultIds: [],
    publicRegistrationEnabled: false,
  };

  // Seed Media Assets (Published referenced public assets + Draft unreferenced asset)
  await db.collection('media_assets').doc('med_symposium_banner').set({
    id: 'med_symposium_banner',
    title: 'Annual Literary Symposium Hall Banner',
    assetType: 'banner',
    folder: 'banners',
    caption: 'SJMCH Academic Block Symposium Setup',
    altText: 'SAMPRITI annual literary and scientific symposium banner',
    attribution: 'SAMPRITI Visual Media Wing',
    status: 'published',
    sourceType: 'external_url',
    url: 'https://sampriti.live/assets/demo-symposium-banner.jpg',
    contentType: 'image/jpeg',
    sizeBytes: 184320,
    usedByPages: ['page_home', 'page_gallery'],
    usedByPublications: [],
    usedByBoards: [],
    activePublishedReleaseRefs: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
  });

  await db.collection('media_assets').doc('med_vol4_cover').set({
    id: 'med_vol4_cover',
    title: 'SAMPRITI Volume 4 Journal Cover',
    assetType: 'image',
    folder: 'publications',
    caption: 'Volume 4 Issue 1 Cover Artwork',
    altText: 'SAMPRITI Volume 4 Journal cover design',
    attribution: 'Editorial Art Desk',
    status: 'published',
    sourceType: 'external_url',
    url: 'https://sampriti.live/assets/vol4-cover.jpg',
    contentType: 'image/jpeg',
    sizeBytes: 142000,
    usedByPages: [],
    usedByPublications: ['pub_vol4_issue1'],
    usedByBoards: [],
    activePublishedReleaseRefs: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
  });

  await db.collection('media_assets').doc('med_draft_unused').set({
    id: 'med_draft_unused',
    title: 'Unpublished Draft Poster Candidate',
    assetType: 'image',
    folder: 'drafts',
    caption: 'Private working draft image (never public)',
    altText: 'Draft poster graphic under review',
    status: 'draft',
    sourceType: 'external_url',
    url: 'https://sampriti.live/assets/draft-candidate.jpg',
    contentType: 'image/jpeg',
    sizeBytes: 96000,
    usedByPages: [],
    usedByPublications: [],
    usedByBoards: [],
    activePublishedReleaseRefs: 0,
    createdByUid: secretary.uid,
    createdAt: now,
    updatedAt: now,
  });

  // Seed Publications
  await db.collection('publications').doc('pub_vol4_issue1').set({
    id: 'pub_vol4_issue1',
    title: 'SAMPRITI Journal — Volume 4, Issue 1 (Medical Humanities)',
    category: 'journal_issue',
    categoryLabel: 'Journal Issue',
    volume: 'Vol. 4',
    issueNumber: 'Issue 1',
    publicationDate: '2026-08-15',
    description: 'Peer-reviewed student clinical reflections, narrative ethics essays, and undergraduate research abstracts.',
    coverImageAssetId: 'med_vol4_cover',
    coverImageUrl: 'https://sampriti.live/assets/vol4-cover.jpg',
    pdfSourceType: 'external_url',
    pdfUrl: 'https://sampriti.live/publications/sampriti-vol4-issue1.pdf',
    authors: ['Dr. A. Patnaik', 'R. Mohanty', 'S. Dash'],
    tableOfContents: [
      { id: 't1', title: 'Editorial: Bedside Humanities in Modern Wards', authors: 'Dr. A. Patnaik', pageRange: '1–5' },
      { id: 't2', title: 'Community Health Storytelling in Coastal Odisha', authors: 'S. Dash', pageRange: '6–14' },
    ],
    featured: true,
    status: 'published',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdByUid: superAdmin.uid,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('publications').doc('pub_vol3_annual_mag').set({
    id: 'pub_vol3_annual_mag',
    title: 'SAMPRITI Annual College Magazine (Volume 3 Archive)',
    category: 'annual_magazine',
    categoryLabel: 'Annual College Magazine',
    volume: 'Vol. 3',
    issueNumber: 'Annual Edition',
    publicationDate: '2025-12-20',
    description: 'Complete 2025–2026 annual campus magazine archive of prose, poetry, and event chronicles.',
    pdfSourceType: 'none',
    authors: ['Volume 3 Editorial Collective'],
    tableOfContents: [{ id: 't3', title: 'Founders & Faculty Reflections', authors: 'Editorial Advisory', pageRange: '1–10' }],
    featured: false,
    status: 'published',
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    createdByUid: superAdmin.uid,
    publishedAt: lastYearArchivedAt,
    createdAt: lastYearArchivedAt,
    updatedAt: lastYearArchivedAt,
  });

  // Seed Session Editorial Boards (Public fields only — zero private phone exposure!)
  await db.collection('editorial_boards').doc('board_2026_2027').set({
    id: 'board_2026_2027',
    title: 'SAMPRITI Editorial Board 2026–2027',
    description: 'Approved public directory of faculty patrons and student editorial leadership.',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    isCurrentBoard: true,
    status: 'published',
    members: [
      {
        id: 'bm_fac_1',
        displayName: 'Prof. (Dr.) M. Tripathy',
        publicDesignation: 'Chief Faculty Patron',
        departmentOrBatch: 'Dept. of Medicine, SJMCH Puri',
        groupType: 'faculty_advisors',
        groupLabel: 'Faculty Advisors',
        bio: 'Faculty advisor overseeing academic integrity and institutional continuity of student research publications.',
        sortOrder: 1,
        approvedForPublicDisplay: true,
      },
      {
        id: 'bm_ed_1',
        importedFromUid: superAdmin.uid,
        displayName: 'Dr. A. Patnaik',
        publicDesignation: 'Chief Editor',
        departmentOrBatch: 'SJMCH Literary Faculty',
        groupType: 'office_bearers',
        groupLabel: 'Office Bearers',
        bio: 'Chief editor and institutional custodian for Volume 4 publications.',
        sortOrder: 2,
        approvedForPublicDisplay: true,
      },
      {
        id: 'bm_sec_1',
        importedFromUid: secretary.uid,
        displayName: 'R. Mohanty',
        publicDesignation: 'General Secretary',
        departmentOrBatch: 'MBBS 2022',
        groupType: 'office_bearers',
        groupLabel: 'Office Bearers',
        bio: 'Coordinates competitions, workshops, and editorial scheduling.',
        sortOrder: 3,
        approvedForPublicDisplay: true,
      },
      {
        id: 'bm_rev_1',
        importedFromUid: customReviewer.uid,
        displayName: 'P. Sen',
        publicDesignation: 'Proofreading Lead',
        departmentOrBatch: 'MBBS 2022',
        groupType: 'editorial_committee',
        groupLabel: 'Editorial Committee',
        bio: 'Leads peer screening and Vancouver citation proofing.',
        sortOrder: 4,
        approvedForPublicDisplay: true,
      },
    ],
    createdByUid: superAdmin.uid,
    publishedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('editorial_boards').doc('board_2025_2026').set({
    id: 'board_2025_2026',
    title: 'Historical Editorial Board 2025–2026 (Volume 3)',
    sessionId: '2025-2026',
    sessionLabel: '2025–2026',
    isCurrentBoard: false,
    status: 'published',
    members: [
      {
        id: 'bm_hist_1',
        displayName: 'Dr. A. Patnaik',
        publicDesignation: 'Volume 3 Founding Chief Editor',
        departmentOrBatch: 'SJMCH Faculty',
        groupType: 'office_bearers',
        groupLabel: 'Office Bearers',
        bio: 'Stewarded the Volume 3 inaugural printed issue.',
        sortOrder: 1,
        approvedForPublicDisplay: true,
      },
    ],
    createdByUid: superAdmin.uid,
    publishedAt: lastYearArchivedAt,
    createdAt: lastYearArchivedAt,
    updatedAt: lastYearArchivedAt,
  });

  // Public Projections (Notices & Curated Achievements)
  await db.collection('public_announcements').doc('demo_ann_1').set({
    id: 'demo_ann_1',
    sourceAnnouncementId: 'demo_ann_1',
    title: 'Call for Manuscripts & Competition Entries — Volume 4',
    summary: 'Submissions for Medical Humanities Essays and Volume 4 Journal Articles are open via the SJMCH Member Portal.',
    category: 'editorial',
    pinned: true,
    publishedAt: now,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    approvedByUid: superAdmin.uid,
    updatedAt: now,
  });

  await db.collection('public_achievements').doc('ach_demo_1').set({
    id: 'ach_demo_1',
    title: 'State Inter-Medical Literary Essay First Prize',
    recipientLabel: 'S. Dash (MBBS 2023)',
    category: 'Literary Excellence',
    description: 'Awarded First Prize at the Odisha Inter-Medical Humanities Symposium for clinical reflective prose.',
    awardedDate: '2026-02-14',
    featured: true,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    approvedByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  // Seed Website Pages + Published Versions + Atomic Release #1
  const defAppearance = { tone: 'default', alignment: 'left', spacing: 'normal', maxWidth: 'standard' };
  const seedPages = [
    {
      id: 'page_home',
      title: 'Home',
      slug: 'home',
      templateId: 'homepage',
      isHomepage: true,
      navOrder: 1,
      seo: { metaTitle: 'Home — SAMPRITI SJMCH Puri', metaDescription: 'Official journal and literary society portal.', noIndex: false },
      sections: [
        {
          id: 'sec_hero_1',
          type: 'hero_banner',
          visible: true,
          sortOrder: 1,
          heading: 'SAMPRITI — Literary, Scientific & Cultural Journal Society',
          subheading: 'Sri Jagannath Medical College & Hospital, Puri',
          appearance: { ...defAppearance, tone: 'navy' },
          schemaVersion: 1,
          settings: {
            eyebrow: 'Volume 4 Academic Cycle 2026–2027',
            body: 'Cultivating medical humanities, student research publications, and peer-evaluated literary dialogue at SJMCH Puri.',
            primaryCtaLabel: 'Explore Publications',
            primaryCtaSlug: 'publications',
            secondaryCtaLabel: 'Upcoming Events',
            secondaryCtaSlug: 'events',
            bannerAssetId: 'med_symposium_banner',
            bannerUrl: 'https://sampriti.live/assets/demo-symposium-banner.jpg',
          },
        },
        {
          id: 'sec_notice_1',
          type: 'notice_banner',
          visible: true,
          sortOrder: 2,
          heading: 'Latest Society Notice',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: { sourceMode: 'latest_announcements', linkSlug: 'events', linkLabel: 'View Events', maxAnnouncements: 2 },
        },
        {
          id: 'sec_stats_1',
          type: 'stats_counters',
          visible: true,
          sortOrder: 3,
          heading: 'SAMPRITI Milestones',
          appearance: { ...defAppearance, tone: 'beige', alignment: 'center' },
          schemaVersion: 1,
          settings: {
            counters: [
              { id: 'c1', value: '4', label: 'Journal & Magazine Volumes' },
              { id: 'c2', value: '120+', label: 'Student Authors & Fellows' },
              { id: 'c3', value: '18', label: 'Symposia & Contests' },
            ],
          },
        },
        {
          id: 'sec_pubs_home',
          type: 'publications_showcase',
          visible: true,
          sortOrder: 4,
          heading: 'Featured Society Publications',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: { categoryFilter: 'all', featuredOnly: false, maxItems: 3 },
        },
        {
          id: 'sec_events_home',
          type: 'upcoming_events',
          visible: true,
          sortOrder: 5,
          heading: 'Upcoming Events & Contests',
          appearance: { ...defAppearance, tone: 'beige' },
          schemaVersion: 1,
          settings: { maxItems: 4, showClosedEvents: false },
        },
        {
          id: 'sec_ach_home',
          type: 'achievements_showcase',
          visible: true,
          sortOrder: 6,
          heading: 'Student Achievements',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: { featuredOnly: true, maxItems: 3 },
        },
      ],
    },
    {
      id: 'page_about',
      title: 'About',
      slug: 'about',
      templateId: 'about',
      isHomepage: false,
      navOrder: 2,
      seo: { metaTitle: 'About SAMPRITI', metaDescription: 'Society mission, heritage, and editorial charter.', noIndex: false },
      sections: [
        {
          id: 'sec_about_text',
          type: 'rich_text',
          visible: true,
          sortOrder: 1,
          heading: 'Charter & Medical Humanities Vision',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: {
            paragraphs: ['SAMPRITI is the official student-and-faculty journal society of Sri Jagannath Medical College & Hospital, Puri.'],
            quote: 'Clear observation in clinic and ward finds enduring voice through disciplined writing.',
            bullets: ['Double-blind literary evaluation', 'Open student scholarship across MBBS batches'],
          },
        },
        {
          id: 'sec_about_tl',
          type: 'timeline',
          visible: true,
          sortOrder: 2,
          heading: 'Editorial Archive Timeline',
          appearance: { ...defAppearance, tone: 'beige' },
          schemaVersion: 1,
          settings: {
            milestones: [
              { id: 'm1', dateLabel: '2025–2026', title: 'Volume 3 Printed Anthology', description: 'Published full annual magazine issue.' },
              { id: 'm2', dateLabel: '2026–2027', title: 'Volume 4 Digital Portal & CMS', description: 'Expanded digital archives and blind competition workflows.' },
            ],
          },
        },
      ],
    },
    {
      id: 'page_publications',
      title: 'Publications',
      slug: 'publications',
      templateId: 'publications',
      isHomepage: false,
      navOrder: 3,
      seo: { metaTitle: 'Publications Archive — SAMPRITI', metaDescription: 'Journal issues, magazines, and research abstracts.', noIndex: false },
      sections: [
        {
          id: 'sec_pubs_all',
          type: 'publications_showcase',
          visible: true,
          sortOrder: 1,
          heading: 'Complete Publications Archive',
          subheading: 'Annual college magazines, journal issues, and student scholarship',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: { categoryFilter: 'all', featuredOnly: false, maxItems: 12 },
        },
      ],
    },
    {
      id: 'page_editorial_board',
      title: 'Editorial Board',
      slug: 'editorial-board',
      templateId: 'editorial_board',
      isHomepage: false,
      navOrder: 4,
      seo: { metaTitle: 'Editorial Board — SAMPRITI', metaDescription: 'Faculty advisors and student editorial committee.', noIndex: false },
      sections: [
        {
          id: 'sec_fac_board',
          type: 'faculty_advisors',
          visible: true,
          sortOrder: 1,
          heading: 'Faculty Advisors & Patrons',
          appearance: { ...defAppearance, tone: 'beige' },
          schemaVersion: 1,
          settings: { boardId: 'board_2026_2027', introNote: 'Faculty patrons guiding SAMPRITI editorial standards.' },
        },
        {
          id: 'sec_ed_board',
          type: 'editorial_board',
          visible: true,
          sortOrder: 2,
          heading: 'Office Bearers & Editorial Committee (2026–2027)',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: { boardId: 'board_2026_2027', groupFilter: 'all', showBiographies: true },
        },
      ],
    },
    {
      id: 'page_events',
      title: 'Events',
      slug: 'events',
      templateId: 'events',
      isHomepage: false,
      navOrder: 5,
      seo: { metaTitle: 'Events & Competitions — SAMPRITI', metaDescription: 'Open competitions, workshops, and official standings.', noIndex: false },
      sections: [
        {
          id: 'sec_ev_list',
          type: 'upcoming_events',
          visible: true,
          sortOrder: 1,
          heading: 'Scheduled Society Events & Competitions',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: { maxItems: 8, showClosedEvents: false },
        },
        {
          id: 'sec_res_list',
          type: 'published_results',
          visible: true,
          sortOrder: 2,
          heading: 'Officially Published Competition Results',
          appearance: { ...defAppearance, tone: 'beige' },
          schemaVersion: 1,
          settings: { maxItems: 4 },
        },
      ],
    },
    {
      id: 'page_gallery',
      title: 'Gallery',
      slug: 'gallery',
      templateId: 'gallery',
      isHomepage: false,
      navOrder: 6,
      seo: { metaTitle: 'Photo Gallery — SAMPRITI', metaDescription: 'Campus symposiums and journal launch photographs.', noIndex: false },
      sections: [
        {
          id: 'sec_gal_1',
          type: 'photo_gallery',
          visible: true,
          sortOrder: 1,
          heading: 'SAMPRITI Campus & Symposium Moments',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: { folderFilter: 'all', maxItems: 9 },
        },
      ],
    },
    {
      id: 'page_contact',
      title: 'Contact',
      slug: 'contact',
      templateId: 'contact',
      isHomepage: false,
      navOrder: 7,
      seo: { metaTitle: 'Contact Editorial Desk — SAMPRITI', metaDescription: 'Correspondence and student submission queries.', noIndex: false },
      sections: [
        {
          id: 'sec_cnt_1',
          type: 'contact_info',
          visible: true,
          sortOrder: 1,
          heading: 'Editorial Office & Correspondence',
          appearance: defAppearance,
          schemaVersion: 1,
          settings: {
            useSiteDefaults: true,
            note: 'Public registrations remain restricted to signed-in society members until Stage 3 sampriti.live integration.',
          },
        },
        {
          id: 'sec_faq_1',
          type: 'faq',
          visible: true,
          sortOrder: 2,
          heading: 'Contributor FAQs',
          appearance: { ...defAppearance, tone: 'beige' },
          schemaVersion: 1,
          settings: {
            items: [
              { id: 'f1', question: 'How do students submit manuscripts?', answer: 'Active SJMCH members submit manuscripts through Tasks & Events inside the SAMPRITI Management Portal.' },
            ],
          },
        },
      ],
    },
  ];

  const releasePages = [];
  const sitemapEntries = [];

  for (const p of seedPages) {
    const verId = `${p.id}_v0001`;
    await db.collection('website_page_versions').doc(verId).set({
      id: verId,
      pageId: p.id,
      pageTitle: p.title,
      slug: p.slug,
      templateId: p.templateId,
      isHomepage: p.isHomepage,
      versionNumber: 1,
      schemaVersion: 1,
      sections: p.sections,
      seo: p.seo,
      changeSummary: 'Initial Stage 2.5 demo release',
      publishedAt: now,
      publishedByUid: superAdmin.uid,
      publishedByName: superAdmin.displayName,
    });
    await db.collection('website_pages').doc(p.id).set({
      id: p.id,
      title: p.title,
      slug: p.slug,
      templateId: p.templateId,
      isHomepage: p.isHomepage,
      status: 'published',
      showInNav: true,
      navOrder: p.navOrder,
      seo: p.seo,
      draftSections: p.sections,
      latestPublishedVersionId: verId,
      latestPublishedVersionNumber: 1,
      latestPublishedSections: p.sections,
      latestPublishedSeo: p.seo,
      draftRevision: 1,
      lastEditedByUid: superAdmin.uid,
      lastEditedByName: superAdmin.displayName,
      lastEditedAt: now,
      publishedAt: now,
      publishedByUid: superAdmin.uid,
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: superAdmin.uid,
      createdAt: now,
      updatedAt: now,
    });

    releasePages.push({
      pageId: p.id,
      title: p.title,
      slug: p.slug,
      templateId: p.templateId,
      isHomepage: p.isHomepage,
      pageVersionId: verId,
      pageVersionNumber: 1,
      seo: p.seo,
      sections: p.sections,
    });
    sitemapEntries.push({
      pageId: p.id,
      slug: p.slug,
      title: p.title,
      isHomepage: p.isHomepage,
      noIndex: Boolean(p.seo.noIndex),
      updatedAt: now,
    });
  }

  await db.collection('website_drafts').doc('sampriti').set({
    id: 'sampriti',
    schemaVersion: 1,
    homepagePageId: 'page_home',
    appearance: siteAppearance,
    navigation: siteNavigation,
    seo: siteSeo,
    publicFeeds: sitePublicFeeds,
    baseReleaseNumber: 1,
    draftRevision: 1,
    dirtySections: [],
    lastEditedByUid: superAdmin.uid,
    lastEditedByName: superAdmin.displayName,
    lastEditedAt: now,
  });

  await db.collection('website_releases').doc('sampriti_r0001').set({
    id: 'sampriti_r0001',
    siteId: 'sampriti',
    schemaVersion: 1,
    releaseNumber: 1,
    homepagePageId: 'page_home',
    homepageSlug: 'home',
    appearance: siteAppearance,
    navigation: siteNavigation,
    seo: siteSeo,
    publicFeeds: sitePublicFeeds,
    pages: releasePages,
    sitemapEntries,
    referencedMediaAssetIds: ['med_symposium_banner', 'med_vol4_cover'],
    changeSummary: 'Initial SAMPRITI Stage 2.5 Website Release',
    publishedByUid: superAdmin.uid,
    publishedByName: superAdmin.displayName,
    publishedAt: now,
  });

  await db.collection('website_published').doc('sampriti').set({
    id: 'sampriti',
    schemaVersion: 1,
    currentReleaseId: 'sampriti_r0001',
    currentReleaseNumber: 1,
    homepagePageId: 'page_home',
    homepageSlug: 'home',
    appearance: siteAppearance,
    navigation: siteNavigation,
    seo: siteSeo,
    publicFeeds: sitePublicFeeds,
    publishedPageSlugs: releasePages.map((p) => p.slug),
    sitemapEntries,
    referencedMediaAssetIds: ['med_symposium_banner', 'med_vol4_cover'],
    publishedByUid: superAdmin.uid,
    publishedByName: superAdmin.displayName,
    publishedAt: now,
  });

  // =========================================================================
  // Stage 2.6 — Institutional Continuity Demo Backup, Handover & Asset Register
  // =========================================================================
  await db.collection('backup_records').doc('bkp_demo_baseline').set({
    id: 'bkp_demo_baseline',
    schemaVersion: 1,
    format: 'json',
    categories: [
      'config_branding',
      'members_roles',
      'academic_sessions',
      'events_competitions',
      'tasks_workflows',
      'website_content',
      'publications_boards',
      'media_metadata',
    ],
    includePrivateContacts: false,
    includedCollections: ['config_published', 'members', 'academic_sessions', 'website_pages', 'publications'],
    excludedData: [
      'Firebase Auth passwords & tokens',
      'Binary Firebase Storage files (media metadata only)',
    ],
    recordCounts: { config_published: 1, members: 4, academic_sessions: 3, website_pages: 7, publications: 2 },
    totalRecords: 17,
    checksumSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    createdByUid: superAdmin.uid,
    createdByEmail: superAdmin.email,
    createdAt: now,
    notes: 'Synthetic Stage 2.6 baseline backup manifest (demo emulator)',
  });

  await db.collection('institutional_assets').doc('asset_domain_demo').set({
    id: 'asset_domain_demo',
    category: 'domain',
    name: 'SAMPRITI Primary Institutional Domain (Demo)',
    identifier: 'sampriti.live',
    provider: 'Institutional Domain Registrar (Demo)',
    authorityScope: 'domain_registrar_owner',
    ownerOrCustodian: 'Institutional Domain Custodian, SJMCH Puri',
    contactEmail: 'demo-editorial@sampriti.local',
    renewalCycle: 'Annual',
    nextRenewalDate: '2027-06-30',
    maintenanceUrl: 'https://sampriti.live',
    maintenanceNotes: 'External domain registrar custody is separate from portal Super Admin access.',
    createdByUid: superAdmin.uid,
    updatedByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('institutional_assets').doc('asset_firebase_demo').set({
    id: 'asset_firebase_demo',
    category: 'firebase_project',
    name: 'SAMPRITI Firebase Project (Demo Reference)',
    identifier: 'demo-sampriti-local-test',
    provider: 'Google Firebase (Spark / Emulator)',
    authorityScope: 'firebase_iam_owner',
    ownerOrCustodian: 'Institutional Google Cloud Owner',
    contactEmail: 'demo-editorial@sampriti.local',
    renewalCycle: 'Spark Free Tier (No Blaze Billing)',
    maintenanceNotes: 'IAM ownership must be transferred via Google Cloud / Firebase Console separately from app succession.',
    createdByUid: superAdmin.uid,
    updatedByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('handover_records').doc('handover_2026-2027').set({
    id: 'handover_2026-2027',
    sessionId: '2026-2027',
    sessionLabel: 'Academic Session 2026–2027 (Volume 4)',
    outgoingUid: superAdmin.uid,
    outgoingEmail: superAdmin.email,
    incomingUid: secretary.uid,
    incomingEmail: secretary.email,
    status: 'in_progress',
    checklist: [
      {
        id: 'backup_verified',
        category: 'outgoing',
        label: 'Export & verify latest JSON Society Backup',
        description: 'Verify JSON backup manifest and SHA-256 checksum prior to term close.',
        completed: true,
        completedAt: now,
        linkedSection: 'system',
      },
      {
        id: 'session_rollover_done',
        category: 'governance',
        label: 'Execute Academic Session Rollover (independent of succession)',
        description: 'Archive closing session and snapshot office bearers.',
        completed: false,
        linkedSection: 'sessions',
      },
      {
        id: 'asset_register_reviewed',
        category: 'technical',
        label: 'Review Institutional Asset Register & external ownership',
        description: 'Verify registrar, hosting, Firebase IAM, and Git custody contacts.',
        completed: true,
        completedAt: now,
        linkedSection: 'system',
      },
    ],
    verifiedBackupId: 'bkp_demo_baseline',
    verifiedBackupAt: now,
    assetRegisterReviewedAt: now,
    rolloverCompleted: false,
    successionCompleted: false,
    notes: 'Prepared mid-session handover checklist for Volume 4 acceptance demo.',
    createdAt: now,
    updatedAt: now,
  });

  // =========================================================================
  // Phase 5C Synthetic Project — Winter Edition Newsletter (4 Teams, Sequential & Parallel)
  // =========================================================================
  const winterProjId = 'proj_winter_newsletter_2026';
  const winterCoordUids = [superAdmin.uid, secretary.uid, projectCoordinator.uid];
  const winterTeams = [
    {
      teamId: 'pteam_sub_collection',
      teamName: 'Submission Collection',
      roleDescription: 'Solicits student humanities columns, clinical reflections, and author metadata.',
      leaderUid: member1.uid,
      memberUids: [member1.uid, secretary.uid, ordinaryMember2.uid],
    },
    {
      teamId: 'pteam_editorial',
      teamName: 'Editorial',
      roleDescription: 'Performs screening, copyediting, proofreading, and revision clearance.',
      leaderUid: customReviewer.uid,
      memberUids: [customReviewer.uid, member1.uid],
    },
    {
      teamId: 'pteam_newsletter_design',
      teamName: 'Newsletter Design',
      roleDescription: 'Prepares master layout templates in parallel and typesets final issue.',
      leaderUid: secretary.uid,
      memberUids: [secretary.uid, superAdmin.uid],
    },
    {
      teamId: 'pteam_photo_media',
      teamName: 'Photography and Media',
      roleDescription: 'Captures campus photographs, captions, and cover graphic visuals.',
      leaderUid: member1.uid,
      memberUids: [member1.uid, customReviewer.uid],
    },
  ];
  const winterLeaderUids = Array.from(new Set(winterTeams.map((t) => t.leaderUid)));
  const winterParticipantUids = Array.from(
    new Set([
      ...winterCoordUids,
      ...winterLeaderUids,
      ...winterTeams.flatMap((t) => t.memberUids),
    ]),
  );

  await db.collection('project_templates').doc('newsletter_edition').set({
    id: 'newsletter_edition',
    name: 'Newsletter Edition Blueprint (4-Team Workflow)',
    description:
      'Reusable multi-team blueprint organizing Submission Collection, Editorial, Newsletter Design, and Photography & Media.',
    category: 'Publications & Newsletter',
    objectives: [
      'Run parallel intake, photography coverage, and layout template design.',
      'Enforce sequential proofreading before final issue compilation and executive approval.',
    ],
    status: 'published',
    teamBlueprints: [
      { key: 'submission_collection', name: 'Submission Collection', roleDescription: 'Article solicitation & roster.' },
      { key: 'editorial', name: 'Editorial', roleDescription: 'Copyediting & proofreading.' },
      { key: 'newsletter_design', name: 'Newsletter Design', roleDescription: 'Grid template & compilation.' },
      { key: 'photography_media', name: 'Photography and Media', roleDescription: 'Campus visuals & captions.' },
    ],
    milestoneBlueprints: [],
    taskBlueprints: [],
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('projects').doc(winterProjId).set({
    id: winterProjId,
    title: 'Winter Edition Newsletter 2026',
    description:
      'Flagship SJMCH Puri Winter Edition Newsletter coordinating four independent society teams from parallel intake & template prep through proofreading, compilation, and final approval.',
    objectives: [
      'Collect at least 10 student/faculty humanities & clinical pieces.',
      'Prepare parallel layout style sheets and campus photography spreads.',
      'Complete editorial proofreading and compile press-ready PDF for Winter Release.',
    ],
    completedObjectiveIndices: [0],
    category: 'Publications & Newsletter',
    status: 'active',
    startDate: new Date(Date.now() - 5 * 86_400_000).toISOString(),
    deadline: new Date(Date.now() + 18 * 86_400_000).toISOString(),
    coordinatorUids: winterCoordUids,
    teams: winterTeams,
    leaderUids: winterLeaderUids,
    participantMemberUids: winterParticipantUids,
    progressSummary: {
      revision: 1,
      totalTasks: 9,
      requiredTasks: 8,
      completedRequiredTasks: 1,
      blockedTasks: 1,
      teamAggregates: {
        pteam_sub_collection: {
          teamId: 'pteam_sub_collection',
          totalTasks: 2,
          requiredTasks: 2,
          completedRequiredTasks: 1,
          blockedTasks: 0,
        },
        pteam_editorial: {
          teamId: 'pteam_editorial',
          totalTasks: 2,
          requiredTasks: 2,
          completedRequiredTasks: 0,
          blockedTasks: 0,
        },
        pteam_newsletter_design: {
          teamId: 'pteam_newsletter_design',
          totalTasks: 2,
          requiredTasks: 2,
          completedRequiredTasks: 0,
          blockedTasks: 1,
        },
        pteam_photo_media: {
          teamId: 'pteam_photo_media',
          totalTasks: 3,
          requiredTasks: 2,
          completedRequiredTasks: 0,
          blockedTasks: 0,
        },
      },
      updatedAt: now,
    },
    templateId: 'newsletter_edition',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    configVersionId: 'sampriti_v0001',
    configVersionNumber: 1,
    createdByUid: superAdmin.uid,
    createdAt: now,
    updatedAt: now,
  });

  await Promise.all([
    db.collection('project_milestones').doc('ms_winter_m1').set({
      id: 'ms_winter_m1',
      projectId: winterProjId,
      title: 'M1: Content Collection, Photography & Template Design (Parallel)',
      description: 'Three concurrent tracks executing submissions intake, photo curation, and newsletter grid styling.',
      sortOrder: 1,
      startDate: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      dueDate: new Date(Date.now() + 4 * 86_400_000).toISOString(),
      status: 'in_progress',
      teamIds: ['pteam_sub_collection', 'pteam_photo_media', 'pteam_newsletter_design'],
      dependsOnMilestoneIds: [],
      sessionId: '2026-2027',
      createdAt: now,
      updatedAt: now,
    }),
    db.collection('project_milestones').doc('ms_winter_m2').set({
      id: 'ms_winter_m2',
      projectId: winterProjId,
      title: 'M2: Editorial Screening & Proofreading',
      description: 'Copyediting & revision loops following M1 submission intake clearance.',
      sortOrder: 2,
      startDate: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      dueDate: new Date(Date.now() + 11 * 86_400_000).toISOString(),
      status: 'planned',
      teamIds: ['pteam_editorial'],
      dependsOnMilestoneIds: ['ms_winter_m1'],
      sessionId: '2026-2027',
      createdAt: now,
      updatedAt: now,
    }),
    db.collection('project_milestones').doc('ms_winter_m3').set({
      id: 'ms_winter_m3',
      projectId: winterProjId,
      title: 'M3: Issue Compilation & Final Approval',
      description: 'Full spread compilation merging proofread text & approved photos, followed by executive sign-off.',
      sortOrder: 3,
      startDate: new Date(Date.now() + 11 * 86_400_000).toISOString(),
      dueDate: new Date(Date.now() + 18 * 86_400_000).toISOString(),
      status: 'planned',
      teamIds: ['pteam_newsletter_design', 'pteam_editorial'],
      dependsOnMilestoneIds: ['ms_winter_m2'],
      sessionId: '2026-2027',
      createdAt: now,
      updatedAt: now,
    }),
  ]);

  const workflowEditorialDef = buildWorkflowPreset(
    'editorial_review',
    'Editorial Review',
    'Editorial & Journal',
    'Copyediting and sign-off workflow.',
    {
      start: 'Manuscript Queued',
      work: 'Copyediting & Proofing',
      submission: 'Proof Submitted',
      review: 'Chief Editor Sign-Off',
      revision: 'Final Proof Corrections',
      approved: 'Press Ready',
      rejected: 'Returned',
    },
  ).definition;

  // Parallel Task 1 (Completed + Credited -> unlocks Editorial Proofreading)
  await db.collection('tasks').doc('task_winter_collect').set({
    title: 'Winter Content Collection & Author Roster',
    description: 'Gather humanities essays, clinical notes, and winter campus interviews.',
    instructions: 'Compile author metadata and confirm originality checklist before Editorial screening.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m1',
    isRequiredForCompletion: true,
    taskCompleted: true,
    subtasks: [
      { id: 'sc_1', title: 'Circulate winter call for entries', completed: true, completedByUid: member1.uid, completedAt: now },
      { id: 'sc_2', title: 'Verify 12 author submissions & bios', completed: true, completedByUid: member1.uid, completedAt: now },
    ],
    teamId: 'pteam_sub_collection',
    teamName: 'Submission Collection',
    leaderUid: member1.uid,
    reviewerUids: [customReviewer.uid],
    assignedTo: [member1.uid],
    createdByUid: superAdmin.uid,
    priority: 'high',
    deadline: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    creditValue: 25,
    attachments: [],
    assigneeStates: {
      [member1.uid]: {
        uid: member1.uid,
        status: 'approved',
        currentStageId: 'approved',
        currentStageLabel: 'Press Ready',
        updatedAt: now,
        submittedAt: now,
        reviewedAt: now,
        creditsAwarded: 25,
        creditAwardedTxId: `task_task_winter_collect_${member1.uid}`,
        latestSubmissionId: 'sub_winter_collect_1',
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Assigned collection task', timestamp: now },
          { status: 'submitted', actorUid: member1.uid, note: 'Submitted 12 vetted pieces', timestamp: now },
          { status: 'approved', actorUid: customReviewer.uid, note: 'Approved collection dossier (+25 credits)', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'editorial_review',
    workflowTemplateName: 'Editorial Review',
    workflowVersionId: 'editorial_review_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowEditorialDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('task_submissions').doc('sub_winter_collect_1').set({
    taskId: 'task_winter_collect',
    taskTitle: 'Winter Content Collection & Author Roster',
    projectId: winterProjId,
    milestoneId: 'ms_winter_m1',
    projectCoordinatorUids: winterCoordUids,
    workflowVersionId: 'editorial_review_v0001',
    stageId: 'approved',
    stageLabel: 'Press Ready',
    memberUid: member1.uid,
    memberName: 'S. Dash',
    teamName: 'Submission Collection',
    isTeamLeaderSubmission: true,
    taskLeaderUid: member1.uid,
    taskReviewerUids: [customReviewer.uid],
    status: 'approved',
    summary: 'Compiled 12 student & faculty pieces across humanities, clinical vignettes, and winter highlights.',
    externalLinks: ['https://sampriti.live/winter-roster-demo'],
    attachments: [],
    submittedAt: now,
    reviewedByUid: customReviewer.uid,
    reviewedByName: 'P. Sen',
    reviewedAt: now,
    reviewNotes: 'All author declarations verified; cleared for Editorial proofreading.',
    creditsAwarded: 25,
    creditTransactionId: `task_task_winter_collect_${member1.uid}`,
    updatedAt: now,
  });

  await db.collection('credit_transactions').doc(`task_task_winter_collect_${member1.uid}`).set({
    memberUid: member1.uid,
    memberName: 'S. Dash',
    type: 'task_reward',
    amount: 25,
    taskId: 'task_winter_collect',
    submissionId: 'sub_winter_collect_1',
    projectId: winterProjId,
    milestoneId: 'ms_winter_m1',
    reason: 'Approved project task: Winter Content Collection & Author Roster',
    issuedByUid: customReviewer.uid,
    issuedByRole: 'member',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
  });

  // Parallel Task 2 (Template Design running in parallel under Milestone 1 — submitted for review)
  await db.collection('tasks').doc('task_winter_template').set({
    title: 'Parallel Newsletter Layout Template & Grid',
    description: 'Design master header, typography scale, and pull-quote frames in parallel with content intake.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m1',
    isRequiredForCompletion: true,
    subtasks: [
      { id: 'td_1', title: 'Set navy-and-ivory cover grid', completed: true, completedByUid: secretary.uid, completedAt: now },
      { id: 'td_2', title: 'Export two-column article style frames', completed: true, completedByUid: secretary.uid, completedAt: now },
    ],
    teamId: 'pteam_newsletter_design',
    teamName: 'Newsletter Design',
    leaderUid: secretary.uid,
    reviewerUids: [superAdmin.uid],
    assignedTo: [secretary.uid],
    createdByUid: superAdmin.uid,
    priority: 'medium',
    deadline: new Date(Date.now() + 4 * 86_400_000).toISOString(),
    creditValue: 20,
    attachments: [],
    assigneeStates: {
      [secretary.uid]: {
        uid: secretary.uid,
        status: 'submitted',
        currentStageId: 'submitted',
        currentStageLabel: 'Proof Submitted',
        updatedAt: now,
        submittedAt: now,
        creditsAwarded: 0,
        latestSubmissionId: 'sub_winter_template_1',
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Assigned parallel template prep', timestamp: now },
          { status: 'submitted', actorUid: secretary.uid, note: 'Submitted grid styles for coordinator review', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'editorial_review',
    workflowTemplateName: 'Editorial Review',
    workflowVersionId: 'editorial_review_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowEditorialDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
    updatedAt: now,
  });

  await db.collection('task_submissions').doc('sub_winter_template_1').set({
    taskId: 'task_winter_template',
    taskTitle: 'Parallel Newsletter Layout Template & Grid',
    projectId: winterProjId,
    milestoneId: 'ms_winter_m1',
    projectCoordinatorUids: winterCoordUids,
    workflowVersionId: 'editorial_review_v0001',
    stageId: 'submitted',
    stageLabel: 'Proof Submitted',
    memberUid: secretary.uid,
    memberName: 'R. Mohanty',
    teamName: 'Newsletter Design',
    isTeamLeaderSubmission: true,
    taskLeaderUid: secretary.uid,
    taskReviewerUids: [superAdmin.uid],
    status: 'submitted',
    summary: 'Prepared parallel Winter Edition masthead & master spread styles matching SAMPRITI typography.',
    externalLinks: ['https://sampriti.live/winter-template-preview'],
    attachments: [],
    submittedAt: now,
    updatedAt: now,
  });

  // Parallel Task 3 (Photography & Media — in_progress)
  await db.collection('tasks').doc('task_winter_photos').set({
    title: 'Winter Campus & Convocation Photography Coverage',
    description: 'Curate high-resolution event visuals, cover banner, and photographer captions.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m1',
    isRequiredForCompletion: true,
    subtasks: [
      { id: 'ph_1', title: 'Select cover visual & campus portraits', completed: true, completedByUid: member1.uid, completedAt: now },
      { id: 'ph_2', title: 'Finalize photographer credit captions', completed: false },
    ],
    teamId: 'pteam_photo_media',
    teamName: 'Photography and Media',
    leaderUid: member1.uid,
    assignedTo: [member1.uid],
    createdByUid: superAdmin.uid,
    priority: 'medium',
    deadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    creditValue: 20,
    attachments: [],
    assigneeStates: {
      [member1.uid]: {
        uid: member1.uid,
        status: 'in_progress',
        currentStageId: 'in_progress',
        currentStageLabel: 'Copyediting & Proofing',
        updatedAt: now,
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Assigned parallel photography coverage', timestamp: now },
          { status: 'in_progress', actorUid: member1.uid, note: 'Shortlisting high-res campus prints', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'editorial_review',
    workflowTemplateName: 'Editorial Review',
    workflowVersionId: 'editorial_review_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowEditorialDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
    updatedAt: now,
  });

  // Sequential Task 4 (Editorial Proofreading — depends on completed task_winter_collect -> unlocked!)
  await db.collection('tasks').doc('task_winter_proofing').set({
    title: 'Editorial Screening & Line Proofreading',
    description: 'Copyedit and proofread approved collection manuscripts before typesetting compilation.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m2',
    dependsOnTaskIds: ['task_winter_collect'],
    isRequiredForCompletion: true,
    subtasks: [
      { id: 'ed_1', title: 'Screen headings, grammar, and clinical terms', completed: false },
      { id: 'ed_2', title: 'Confirm author bio consistency', completed: false },
    ],
    teamId: 'pteam_editorial',
    teamName: 'Editorial',
    leaderUid: customReviewer.uid,
    reviewerUids: [superAdmin.uid, secretary.uid],
    assignedTo: [customReviewer.uid],
    createdByUid: superAdmin.uid,
    priority: 'urgent',
    deadline: new Date(Date.now() + 11 * 86_400_000).toISOString(),
    creditValue: 35,
    attachments: [],
    assigneeStates: {
      [customReviewer.uid]: {
        uid: customReviewer.uid,
        status: 'in_progress',
        currentStageId: 'in_progress',
        currentStageLabel: 'Copyediting & Proofing',
        updatedAt: now,
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Assigned Editorial proofreading (sequential after Intake)', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'editorial_review',
    workflowTemplateName: 'Editorial Review',
    workflowVersionId: 'editorial_review_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowEditorialDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
    updatedAt: now,
  });

  // Sequential Task 5 (Final Issue Compilation & Approval — blocked until Proofing, Template & Photography are approved!)
  await db.collection('tasks').doc('task_winter_compile').set({
    title: 'Full Winter Issue Compilation & Final Approval',
    description: 'Assemble proofread manuscripts, approved photographs, and master template into final press layout.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m3',
    dependsOnTaskIds: ['task_winter_proofing', 'task_winter_template', 'task_winter_photos'],
    isRequiredForCompletion: true,
    subtasks: [
      { id: 'cmp_1', title: 'Merge proofed articles into template spreads', completed: false },
      { id: 'cmp_2', title: 'Complete final Assistant Secretary & Secretary sign-off', completed: false },
    ],
    teamId: 'pteam_newsletter_design',
    teamName: 'Newsletter Design',
    leaderUid: secretary.uid,
    reviewerUids: [superAdmin.uid],
    assignedTo: [secretary.uid],
    createdByUid: superAdmin.uid,
    priority: 'urgent',
    deadline: new Date(Date.now() + 17 * 86_400_000).toISOString(),
    creditValue: 40,
    attachments: [],
    assigneeStates: {
      [secretary.uid]: {
        uid: secretary.uid,
        status: 'assigned',
        currentStageId: 'assigned',
        currentStageLabel: 'Manuscript Queued',
        updatedAt: now,
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Queued behind Proofreading, Template & Photography dependencies', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'editorial_review',
    workflowTemplateName: 'Editorial Review',
    workflowVersionId: 'editorial_review_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowEditorialDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
    updatedAt: now,
  });

  await Promise.all([
    db.collection('project_updates').doc('upd_winter_1').set({
      id: 'upd_winter_1',
      projectId: winterProjId,
      kind: 'announcement',
      visibility: 'all_participants',
      title: 'Winter Edition Kickoff — Parallel Tracks Open',
      body: 'Submission Collection, Photography & Media, and Newsletter Design template prep are running in parallel under Milestone 1. Editorial proofreading begins right after intake approval.',
      authorUid: superAdmin.uid,
      authorName: 'Dr. A. Patnaik',
      authorDesignation: 'Assistant Secretary',
      createdAt: now,
    }),
    db.collection('project_updates').doc('upd_winter_2').set({
      id: 'upd_winter_2',
      projectId: winterProjId,
      kind: 'handoff',
      visibility: 'coordinators_and_leaders',
      teamId: 'pteam_sub_collection',
      teamName: 'Submission Collection',
      title: 'Leader Handoff Note: 12 Pieces Ready for Proofing Desk',
      body: 'Internal coordinator & team leader update: intake dossier approved with 12 clean pieces; Editorial lead P. Sen now has active proofreading queue access.',
      authorUid: member1.uid,
      authorName: 'S. Dash',
      authorDesignation: 'Editorial Member',
      createdAt: now,
    }),
  ]);

  // =========================================================================
  // Phase 5D.1 Synthetic Scenarios (All 11 States + Task-Specific Review)
  // =========================================================================
  const workflowGeneralDef = wfPresets.find((p) => p.id === 'general_task').definition;
  const threeDaysAgo = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const fourDaysAgo = new Date(Date.now() - 4 * 86_400_000).toISOString();
  const todayIso = new Date().toISOString();

  // Task 6: Overdue Project Task (assigned -> overdue by 3 days)
  await db.collection('tasks').doc('task_winter_overdue').set({
    title: 'Convocation Photo Release Permissions Sheet',
    description: 'Collect signed speaker & student media release confirmations before cover selection.',
    instructions: 'Ensure all stage performers have signed media release acknowledgements.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m1',
    isRequiredForCompletion: true,
    teamId: 'pteam_photo_media',
    teamName: 'Photography and Media',
    leaderUid: member1.uid,
    reviewerUids: [scopedReviewer.uid, superAdmin.uid],
    assignedTo: [member1.uid],
    createdByUid: superAdmin.uid,
    priority: 'urgent',
    deadline: threeDaysAgo,
    creditValue: 20,
    attachments: [],
    assigneeStates: {
      [member1.uid]: {
        uid: member1.uid,
        status: 'assigned',
        currentStageId: 'assigned',
        currentStageLabel: 'Assigned',
        updatedAt: fourDaysAgo,
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Urgent release clearance assigned', timestamp: fourDaysAgo },
        ],
      },
    },
    workflowTemplateId: 'general_task',
    workflowTemplateName: 'General Task Assignment',
    workflowVersionId: 'general_task_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowGeneralDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: fourDaysAgo,
    updatedAt: fourDaysAgo,
  });

  // Task 7: Multi-assignee + Revision Requested (member1: revision_required, ordinaryMember2: in_progress)
  await db.collection('tasks').doc('task_winter_revision').set({
    title: 'Clinical Vignette Formatting & Citation Audit',
    description: 'Cross-check Vancouver citations across clinical vignette submissions.',
    instructions: 'Verify DOI links and shorten case abstracts to 220 words.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m2',
    isRequiredForCompletion: true,
    teamId: 'pteam_editorial',
    teamName: 'Editorial',
    leaderUid: customReviewer.uid,
    reviewerUids: [scopedReviewer.uid, superAdmin.uid],
    assignedTo: [member1.uid, ordinaryMember2.uid],
    createdByUid: superAdmin.uid,
    priority: 'high',
    deadline: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    creditValue: 25,
    attachments: [],
    assigneeStates: {
      [member1.uid]: {
        uid: member1.uid,
        status: 'revision_required',
        currentStageId: 'revision_required',
        currentStageLabel: 'Final Proof Corrections',
        updatedAt: now,
        submittedAt: threeDaysAgo,
        reviewedAt: now,
        reviewNotes: 'Case #2 reference list missing volume numbers; please update and resubmit.',
        latestSubmissionId: 'sub_winter_rev_1',
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Assigned vignette citation audit', timestamp: fourDaysAgo },
          { status: 'submitted', actorUid: member1.uid, note: 'Submitted initial reference sheet', timestamp: threeDaysAgo },
          { status: 'revision_required', actorUid: scopedReviewer.uid, note: 'Missing journal volume numbers in references #4-#6', timestamp: now },
        ],
      },
      [ordinaryMember2.uid]: {
        uid: ordinaryMember2.uid,
        status: 'in_progress',
        currentStageId: 'in_progress',
        currentStageLabel: 'Copyediting & Proofing',
        updatedAt: now,
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Assigned co-editor vignette check', timestamp: fourDaysAgo },
          { status: 'in_progress', actorUid: ordinaryMember2.uid, note: 'Started abstract word-count trim', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'editorial_review',
    workflowTemplateName: 'Editorial Review',
    workflowVersionId: 'editorial_review_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowEditorialDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: fourDaysAgo,
    updatedAt: now,
  });

  await db.collection('task_submissions').doc('sub_winter_rev_1').set({
    taskId: 'task_winter_revision',
    taskTitle: 'Clinical Vignette Formatting & Citation Audit',
    projectId: winterProjId,
    milestoneId: 'ms_winter_m2',
    projectCoordinatorUids: winterCoordUids,
    workflowVersionId: 'editorial_review_v0001',
    stageId: 'revision_required',
    stageLabel: 'Final Proof Corrections',
    memberUid: member1.uid,
    memberName: 'S. Dash',
    teamName: 'Editorial',
    isTeamLeaderSubmission: false,
    taskLeaderUid: customReviewer.uid,
    taskReviewerUids: [scopedReviewer.uid, superAdmin.uid],
    status: 'revision_required',
    summary: 'Audited clinical vignettes 1-6 and trimmed case introductions.',
    externalLinks: ['https://sampriti.live/vignettes-draft'],
    attachments: [],
    submittedAt: threeDaysAgo,
    reviewedByUid: scopedReviewer.uid,
    reviewedByName: 'A. Tripathy',
    reviewedAt: now,
    reviewNotes: 'Case #2 reference list missing volume numbers; please update and resubmit.',
    updatedAt: now,
  });

  // Task 8: Resubmitted After Revision & Aged >= 3d (triggers Resubmitted + Escalated in Review Inbox)
  await db.collection('tasks').doc('task_winter_resubmit').set({
    title: 'Author Bio & Consent Roster Resubmission',
    description: 'Updated author consent sheet following first peer review.',
    instructions: 'Verify faculty department affiliations on all entries.',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m1',
    isRequiredForCompletion: true,
    teamId: 'pteam_sub_collection',
    teamName: 'Submission Collection',
    leaderUid: member1.uid,
    reviewerUids: [scopedReviewer.uid, superAdmin.uid],
    assignedTo: [member1.uid],
    createdByUid: superAdmin.uid,
    priority: 'high',
    deadline: new Date(Date.now() + 3 * 86_400_000).toISOString(),
    creditValue: 20,
    attachments: [],
    assigneeStates: {
      [member1.uid]: {
        uid: member1.uid,
        status: 'submitted',
        currentStageId: 'submitted',
        currentStageLabel: 'Submitted',
        updatedAt: threeDaysAgo,
        submittedAt: threeDaysAgo,
        latestSubmissionId: 'sub_winter_resubmit_2',
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Assigned roster update', timestamp: fourDaysAgo },
          { status: 'submitted', actorUid: member1.uid, note: 'Initial consent roster', timestamp: fourDaysAgo },
          { status: 'revision_required', actorUid: scopedReviewer.uid, note: 'Department code missing for faculty #3', timestamp: fourDaysAgo },
          { status: 'submitted', actorUid: member1.uid, note: 'Resubmitted updated department codes', timestamp: threeDaysAgo },
        ],
      },
    },
    workflowTemplateId: 'general_task',
    workflowTemplateName: 'General Task Assignment',
    workflowVersionId: 'general_task_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowGeneralDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: fourDaysAgo,
    updatedAt: threeDaysAgo,
  });

  await Promise.all([
    db.collection('task_submissions').doc('sub_winter_resubmit_1').set({
      taskId: 'task_winter_resubmit',
      taskTitle: 'Author Bio & Consent Roster Resubmission',
      projectId: winterProjId,
      milestoneId: 'ms_winter_m1',
      projectCoordinatorUids: winterCoordUids,
      workflowVersionId: 'general_task_v0001',
      stageId: 'revision_required',
      stageLabel: 'Revision Required',
      memberUid: member1.uid,
      memberName: 'S. Dash',
      teamName: 'Submission Collection',
      isTeamLeaderSubmission: true,
      taskLeaderUid: member1.uid,
      taskReviewerUids: [scopedReviewer.uid, superAdmin.uid],
      status: 'revision_required',
      summary: 'First pass of faculty and student bio table.',
      externalLinks: ['https://sampriti.live/bio-v1'],
      attachments: [],
      submittedAt: fourDaysAgo,
      reviewedByUid: scopedReviewer.uid,
      reviewedByName: 'A. Tripathy',
      reviewedAt: fourDaysAgo,
      reviewNotes: 'Department code missing for faculty #3; please add before re-check.',
      updatedAt: fourDaysAgo,
    }),
    db.collection('task_submissions').doc('sub_winter_resubmit_2').set({
      taskId: 'task_winter_resubmit',
      taskTitle: 'Author Bio & Consent Roster Resubmission',
      projectId: winterProjId,
      milestoneId: 'ms_winter_m1',
      projectCoordinatorUids: winterCoordUids,
      workflowVersionId: 'general_task_v0001',
      stageId: 'submitted',
      stageLabel: 'Submitted',
      memberUid: member1.uid,
      memberName: 'S. Dash',
      teamName: 'Submission Collection',
      isTeamLeaderSubmission: true,
      taskLeaderUid: member1.uid,
      taskReviewerUids: [scopedReviewer.uid, superAdmin.uid],
      status: 'submitted',
      summary: 'Added missing department designations and verified email consent entries.',
      externalLinks: ['https://sampriti.live/bio-v2'],
      attachments: [],
      submittedAt: threeDaysAgo,
      updatedAt: threeDaysAgo,
    }),
  ]);

  // Task 9: Optional Project Task Due Today
  await db.collection('tasks').doc('task_winter_optional').set({
    title: 'Optional Bonus Collage: Winter Campus Sketchbook',
    description: 'Optional decorative spot illustrations for filler margins (does not block issue completion).',
    projectId: winterProjId,
    projectCoordinatorUids: winterCoordUids,
    milestoneId: 'ms_winter_m1',
    isRequiredForCompletion: false,
    teamId: 'pteam_photo_media',
    teamName: 'Photography and Media',
    leaderUid: member1.uid,
    reviewerUids: [superAdmin.uid],
    assignedTo: [member1.uid],
    createdByUid: superAdmin.uid,
    priority: 'low',
    deadline: todayIso,
    creditValue: 10,
    attachments: [],
    assigneeStates: {
      [member1.uid]: {
        uid: member1.uid,
        status: 'assigned',
        currentStageId: 'assigned',
        currentStageLabel: 'Assigned',
        updatedAt: now,
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: superAdmin.uid, note: 'Optional margin art assigned', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'general_task',
    workflowTemplateName: 'General Task Assignment',
    workflowVersionId: 'general_task_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowGeneralDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
    updatedAt: now,
  });

  // Standalone Task 10: Newly Assigned Standalone Multi-Assignee Task (no projectId)
  await db.collection('tasks').doc('task_standalone_new').set({
    title: 'Library Reading Room Bulletin Maintenance',
    description: 'Standalone society operational task to refresh the reading room notice board.',
    instructions: 'Post current month literary club timings and QR link to newsletter archive.',
    reviewerUids: [scopedReviewer.uid, superAdmin.uid],
    assignedTo: [member1.uid, ordinaryMember2.uid],
    createdByUid: secretary.uid,
    priority: 'medium',
    deadline: new Date(Date.now() + 6 * 86_400_000).toISOString(),
    creditValue: 15,
    subtasks: [
      { id: 'sb_1', title: 'Print A3 quarterly reading notice', completed: false },
      { id: 'sb_2', title: 'Update library desk flyer holder', completed: false },
    ],
    attachments: [],
    assigneeStates: {
      [member1.uid]: {
        uid: member1.uid,
        status: 'assigned',
        currentStageId: 'assigned',
        currentStageLabel: 'Assigned',
        updatedAt: now,
        creditsAwarded: 0,
        history: [{ status: 'assigned', actorUid: secretary.uid, note: 'Standalone task assigned', timestamp: now }],
      },
      [ordinaryMember2.uid]: {
        uid: ordinaryMember2.uid,
        status: 'assigned',
        currentStageId: 'assigned',
        currentStageLabel: 'Assigned',
        updatedAt: now,
        creditsAwarded: 0,
        history: [{ status: 'assigned', actorUid: secretary.uid, note: 'Standalone task assigned', timestamp: now }],
      },
    },
    workflowTemplateId: 'general_task',
    workflowTemplateName: 'General Task Assignment',
    workflowVersionId: 'general_task_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowGeneralDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
    updatedAt: now,
  });

  // Standalone Task 11: Awaiting Scoped Reviewer Evaluation
  await db.collection('tasks').doc('task_standalone_review').set({
    title: 'Guest Speaker Welcome Citation Draft',
    description: 'Standalone draft awaiting review by task-specific reviewer A. Tripathy.',
    reviewerUids: [scopedReviewer.uid],
    assignedTo: [ordinaryMember2.uid],
    createdByUid: secretary.uid,
    priority: 'high',
    deadline: new Date(Date.now() + 2 * 86_400_000).toISOString(),
    creditValue: 15,
    attachments: [],
    assigneeStates: {
      [ordinaryMember2.uid]: {
        uid: ordinaryMember2.uid,
        status: 'submitted',
        currentStageId: 'submitted',
        currentStageLabel: 'Submitted',
        updatedAt: now,
        submittedAt: now,
        latestSubmissionId: 'sub_standalone_review_1',
        creditsAwarded: 0,
        history: [
          { status: 'assigned', actorUid: secretary.uid, note: 'Assigned standalone draft', timestamp: fourDaysAgo },
          { status: 'submitted', actorUid: ordinaryMember2.uid, note: 'Submitted welcome citation draft', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'general_task',
    workflowTemplateName: 'General Task Assignment',
    workflowVersionId: 'general_task_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowGeneralDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: fourDaysAgo,
    updatedAt: now,
  });

  await db.collection('task_submissions').doc('sub_standalone_review_1').set({
    taskId: 'task_standalone_review',
    taskTitle: 'Guest Speaker Welcome Citation Draft',
    workflowVersionId: 'general_task_v0001',
    stageId: 'submitted',
    stageLabel: 'Submitted',
    memberUid: ordinaryMember2.uid,
    memberName: 'N. Nayak',
    taskReviewerUids: [scopedReviewer.uid],
    status: 'submitted',
    summary: 'Prepared two-minute formal introduction and academic biography note for guest speaker.',
    externalLinks: ['https://sampriti.live/speaker-citation'],
    attachments: [],
    submittedAt: now,
    updatedAt: now,
  });

  // Standalone Task 12: Approved Standalone Task (for Approved/Completed verification on Ordinary Member)
  await db.collection('tasks').doc('task_standalone_approved').set({
    title: 'Annual Book Fair Volunteer Logistics Note',
    description: 'Approved standalone operational checklist.',
    reviewerUids: [scopedReviewer.uid],
    assignedTo: [ordinaryMember2.uid],
    createdByUid: secretary.uid,
    priority: 'medium',
    deadline: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    creditValue: 15,
    taskCompleted: true,
    attachments: [],
    assigneeStates: {
      [ordinaryMember2.uid]: {
        uid: ordinaryMember2.uid,
        status: 'approved',
        currentStageId: 'approved',
        currentStageLabel: 'Approved',
        updatedAt: now,
        submittedAt: fourDaysAgo,
        reviewedAt: now,
        reviewNotes: 'Clean roster and hall timing notes approved.',
        creditsAwarded: 15,
        creditAwardedTxId: `task_task_standalone_approved_${ordinaryMember2.uid}`,
        history: [
          { status: 'assigned', actorUid: secretary.uid, note: 'Assigned standalone logistics', timestamp: fourDaysAgo },
          { status: 'submitted', actorUid: ordinaryMember2.uid, note: 'Submitted hall roster', timestamp: fourDaysAgo },
          { status: 'approved', actorUid: scopedReviewer.uid, note: 'Approved standalone checklist (+15 credits)', timestamp: now },
        ],
      },
    },
    workflowTemplateId: 'general_task',
    workflowTemplateName: 'General Task Assignment',
    workflowVersionId: 'general_task_v0001',
    workflowVersionNumber: 1,
    workflowSnapshot: workflowGeneralDef,
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: fourDaysAgo,
    updatedAt: now,
  });

  await db.collection('credit_transactions').doc(`task_task_standalone_approved_${ordinaryMember2.uid}`).set({
    memberUid: ordinaryMember2.uid,
    memberName: 'N. Nayak',
    type: 'task_reward',
    amount: 15,
    taskId: 'task_standalone_approved',
    reason: 'Approved standalone task: Annual Book Fair Volunteer Logistics Note',
    issuedByUid: scopedReviewer.uid,
    issuedByRole: 'member',
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    createdAt: now,
  });

  // =========================================================================
  // Phase 5D.2A Synthetic @Mentions, Notification Centre & Chronological Data
  // =========================================================================
  const yesterdayIso = new Date(Date.now() - 86_400_000).toISOString();
  const fourDaysPriorIso = new Date(Date.now() - 4 * 86_400_000).toISOString();
  const twentyFiveDaysAgoIso = new Date(Date.now() - 25 * 86_400_000).toISOString();

  await db.collection('project_updates').doc('upd_winter_mention_1').set({
    id: 'upd_winter_mention_1',
    projectId: winterProjId,
    kind: 'comment',
    visibility: 'all_participants',
    teamId: 'pteam_editorial',
    teamName: 'Editorial',
    title: 'Proofreading Check-In',
    body: '@S. Dash and @P. Sen please review the revised feature lead and verify contributor credits before Milestone 2 sign-off.',
    mentionedUids: [member1.uid, customReviewer.uid],
    authorUid: superAdmin.uid,
    authorName: 'Dr. A. Patnaik',
    authorDesignation: 'Assistant Secretary',
    createdAt: now,
  });

  const seededNotifBatch = db.batch();
  const demoNotifs = [
    {
      id: `seed_n_mention_${member1.uid}`,
      recipientUid: member1.uid,
      type: 'mention',
      category: 'mentions',
      priority: 'high',
      actorUid: superAdmin.uid,
      actorName: 'Dr. A. Patnaik',
      sourceType: 'project',
      sourceId: winterProjId,
      title: 'Dr. A. Patnaik mentioned you in Winter Edition Newsletter 2026–2027',
      body: '@S. Dash and @P. Sen please review the revised feature lead before Milestone 2 sign-off.',
      actionRoute: `/projects/${winterProjId}`,
      read: false,
      archived: false,
      createdAt: now,
    },
    {
      id: `seed_n_task_${member1.uid}`,
      recipientUid: member1.uid,
      type: 'task_assigned',
      category: 'tasks',
      priority: 'high',
      actorUid: superAdmin.uid,
      actorName: 'Dr. A. Patnaik',
      sourceType: 'task',
      sourceId: 'task_overdue_project',
      title: 'New Task Assigned: Curate & Verify Winter Issue Submissions',
      body: 'Team: Submission Collection • Priority: HIGH • 25 credits',
      actionRoute: `/projects/${winterProjId}`,
      read: false,
      archived: false,
      createdAt: yesterdayIso,
    },
    {
      id: `seed_n_credit_${member1.uid}`,
      recipientUid: member1.uid,
      type: 'credit_adjusted',
      category: 'credits',
      priority: 'normal',
      actorUid: superAdmin.uid,
      actorName: 'Dr. A. Patnaik',
      title: 'Verified Credits Recorded (+30)',
      body: 'Editorial Desk & Issue Proofing credit entry posted to your session ledger.',
      actionRoute: '/leaderboard',
      read: true,
      archived: false,
      createdAt: fourDaysPriorIso,
    },
    {
      id: `seed_n_arch_${member1.uid}`,
      recipientUid: member1.uid,
      type: 'event_update',
      category: 'events',
      priority: 'low',
      actorUid: secretary.uid,
      actorName: 'R. Mohanty',
      title: 'Event Archived Notice: Previous Volume Showcase',
      body: 'Historical schedule archived for reference.',
      actionRoute: '/events',
      read: true,
      archived: true,
      archivedAt: yesterdayIso,
      createdAt: twentyFiveDaysAgoIso,
    },
    {
      id: `seed_n_mention_${customReviewer.uid}`,
      recipientUid: customReviewer.uid,
      type: 'mention',
      category: 'mentions',
      priority: 'high',
      actorUid: superAdmin.uid,
      actorName: 'Dr. A. Patnaik',
      sourceType: 'project',
      sourceId: winterProjId,
      title: 'Dr. A. Patnaik mentioned you in Winter Edition Newsletter 2026–2027',
      body: '@S. Dash and @P. Sen please review the revised feature lead before Milestone 2 sign-off.',
      actionRoute: `/projects/${winterProjId}`,
      read: false,
      archived: false,
      createdAt: now,
    },
    {
      id: `seed_n_rev_${superAdmin.uid}`,
      recipientUid: superAdmin.uid,
      type: 'submission_received',
      category: 'reviews',
      priority: 'high',
      actorUid: member1.uid,
      actorName: 'S. Dash',
      sourceType: 'task',
      sourceId: 'demo_task_1',
      title: 'Submission Ready: Copyedit Winter Issue Feature Article',
      body: 'S. Dash submitted work awaiting verification.',
      actionRoute: '/reviews',
      read: false,
      archived: false,
      createdAt: now,
    },
    {
      id: `seed_n_gov_${superAdmin.uid}`,
      recipientUid: superAdmin.uid,
      type: 'governance',
      category: 'administration',
      priority: 'urgent',
      isMandatory: true,
      actorUid: superAdmin.uid,
      actorName: 'SAMPRITI System',
      title: 'Institutional Custody Verified — 2026–2027 Session Active',
      body: 'Designation: Assistant Secretary • Authority: Super Admin • Bootstrap Custody Locked.',
      actionRoute: '/admin',
      read: false,
      archived: false,
      createdAt: yesterdayIso,
    },
  ];
  for (const item of demoNotifs) {
    seededNotifBatch.set(db.collection('notifications').doc(item.id), item);
  }
  await seededNotifBatch.commit();

  // Synthetic Phase 5D.2B Unified Calendar Schedules & Owner-Private Personal Reminders
  const mkDayIso = (offsetDays, hour, min) => {
    const d = new Date(Date.now() + offsetDays * 86_400_000);
    d.setHours(hour, min, 0, 0);
    return d.toISOString();
  };

  const seededCalEvents = [
    {
      id: 'cal_winter_editorial_planning',
      title: 'Winter Edition Editorial Planning Meeting',
      description: 'Cross-team checkpoint for article selection, photography spread pacing, and cover typography.',
      category: 'editorial_planning',
      color: '#312e81',
      priority: 'high',
      status: 'published',
      startAt: mkDayIso(1, 16, 0),
      endAt: mkDayIso(1, 17, 30),
      allDay: false,
      isMultiDay: false,
      timezone: 'Asia/Kolkata',
      location: 'Library Seminar Hall',
      meetingUrl: '/projects/proj_winter_newsletter_2026',
      visibility: 'all_members',
      projectId: winterProjId,
      projectTitle: 'Winter Edition Newsletter 2026',
      teamId: 'pteam_editorial',
      teamName: 'Editorial',
      organizerUid: secretary.uid,
      organizerName: 'R. Mohanty',
      participantUids: [superAdmin.uid, secretary.uid, member1.uid, customReviewer.uid, projectCoordinator.uid],
      reminderIntervalsMinutes: [1440, 60],
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: secretary.uid,
      createdAt: now,
      updatedAt: now,
      history: [
        { timestamp: now, actorUid: secretary.uid, actorName: 'R. Mohanty', action: 'created', note: 'Published Winter Editorial Planning schedule' },
      ],
    },
    {
      id: 'cal_weekly_desk_sync',
      title: 'Weekly Editorial Desk Sync',
      description: 'Recurring editorial proofreading & copy-tracking huddle.',
      category: 'editorial_planning',
      color: '#312e81',
      priority: 'medium',
      status: 'published',
      startAt: mkDayIso(2, 17, 0),
      endAt: mkDayIso(2, 18, 0),
      allDay: false,
      isMultiDay: false,
      timezone: 'Asia/Kolkata',
      location: 'Editorial Desk Room',
      visibility: 'team_and_project',
      projectId: winterProjId,
      projectTitle: 'Winter Edition Newsletter 2026',
      teamId: 'pteam_editorial',
      teamName: 'Editorial',
      organizerUid: customReviewer.uid,
      organizerName: 'P. Sen',
      participantUids: [customReviewer.uid, member1.uid, projectCoordinator.uid],
      recurrence: {
        freq: 'weekly',
        interval: 1,
        endType: 'count',
        maxOccurrences: 6,
      },
      reminderIntervalsMinutes: [60, 15],
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: superAdmin.uid,
      createdAt: now,
      updatedAt: now,
      history: [
        { timestamp: now, actorUid: superAdmin.uid, actorName: 'Dr. A. Patnaik', action: 'created', note: 'Created recurring 6-week editorial desk series' },
      ],
    },
    {
      id: 'cal_clinical_writing_workshop',
      title: 'Clinical Vignette & Medical Citation Workshop',
      description: 'Open hands-on session on ethical clinical case reporting and Vancouver referencing.',
      category: 'workshop',
      color: '#b45309',
      priority: 'high',
      status: 'published',
      startAt: mkDayIso(4, 15, 0),
      endAt: mkDayIso(4, 16, 30),
      allDay: false,
      isMultiDay: false,
      timezone: 'Asia/Kolkata',
      location: 'SJMCH Auditorium, Puri',
      visibility: 'all_members',
      organizerUid: superAdmin.uid,
      organizerName: 'Dr. A. Patnaik',
      participantUids: [superAdmin.uid, secretary.uid, member1.uid, ordinaryMember2.uid],
      reminderIntervalsMinutes: [1440, 60],
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: superAdmin.uid,
      createdAt: now,
      updatedAt: now,
      history: [
        { timestamp: now, actorUid: superAdmin.uid, actorName: 'Dr. A. Patnaik', action: 'created', note: 'Scheduled Auditorium workshop (overlaps Exam Period for advisory test)' },
      ],
    },
    {
      id: 'cal_coordinator_layout_sync',
      title: 'Newsletter Layout Grid & Compilation Review',
      description: 'Coordinator-scheduled team alignment for parallel InDesign grid freeze.',
      category: 'editorial_planning',
      color: '#312e81',
      priority: 'medium',
      status: 'rescheduled',
      startAt: mkDayIso(5, 18, 0),
      endAt: mkDayIso(5, 19, 0),
      allDay: false,
      isMultiDay: false,
      timezone: 'Asia/Kolkata',
      location: 'Online / Virtual Hall',
      meetingUrl: 'https://meet.sampriti.live/winter-layout-review',
      visibility: 'team_and_project',
      projectId: winterProjId,
      projectTitle: 'Winter Edition Newsletter 2026',
      teamId: 'pteam_newsletter_design',
      teamName: 'Newsletter Design',
      organizerUid: projectCoordinator.uid,
      organizerName: 'K. Panda',
      participantUids: [projectCoordinator.uid, secretary.uid, superAdmin.uid],
      reminderIntervalsMinutes: [60],
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: projectCoordinator.uid,
      createdAt: now,
      updatedAt: now,
      history: [
        { timestamp: now, actorUid: projectCoordinator.uid, actorName: 'K. Panda', action: 'rescheduled', note: 'Moved to evening virtual slot to avoid morning clinics' },
      ],
    },
    {
      id: 'cal_leadership_custody_briefing',
      title: 'Executive Committee & Annual Succession Review',
      description: 'Restricted leadership briefing covering term audit readiness and budget-free Spark operations.',
      category: 'society_activity',
      color: '#102542',
      priority: 'urgent',
      status: 'published',
      startAt: mkDayIso(6, 19, 30),
      endAt: mkDayIso(6, 20, 30),
      allDay: false,
      isMultiDay: false,
      timezone: 'Asia/Kolkata',
      location: 'Editorial Desk Room',
      visibility: 'leadership_only',
      organizerUid: superAdmin.uid,
      organizerName: 'Dr. A. Patnaik',
      participantUids: [superAdmin.uid, secretary.uid, projectCoordinator.uid],
      reminderIntervalsMinutes: [1440, 60],
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: superAdmin.uid,
      createdAt: now,
      updatedAt: now,
      history: [
        { timestamp: now, actorUid: superAdmin.uid, actorName: 'Dr. A. Patnaik', action: 'created', note: 'Published leadership-only governance briefing' },
      ],
    },
    {
      id: 'cal_cancelled_mixer',
      title: 'Early Winter Reading Circle (Cancelled)',
      description: 'Postponed due to internal assessment timetable.',
      category: 'society_activity',
      color: '#102542',
      priority: 'low',
      status: 'cancelled',
      startAt: mkDayIso(3, 17, 0),
      endAt: mkDayIso(3, 18, 0),
      allDay: false,
      isMultiDay: false,
      timezone: 'Asia/Kolkata',
      location: 'Central Lecture Theatre',
      visibility: 'all_members',
      organizerUid: secretary.uid,
      organizerName: 'R. Mohanty',
      participantUids: [secretary.uid, member1.uid],
      reminderIntervalsMinutes: [60],
      sessionId: '2026-2027',
      sessionLabel: '2026–2027',
      createdByUid: secretary.uid,
      createdAt: now,
      updatedAt: now,
      history: [
        { timestamp: now, actorUid: secretary.uid, actorName: 'R. Mohanty', action: 'cancelled', note: 'Cancelled due to 2nd Prof Internal Assessments' },
      ],
    },
  ];

  const calBatch = db.batch();
  for (const cal of seededCalEvents) {
    calBatch.set(db.collection('calendar_events').doc(cal.id), cal);
  }
  const remM1Iso = mkDayIso(1, 19, 0);
  const remO2Iso = mkDayIso(2, 20, 0);
  calBatch.set(db.collection('personal_reminders').doc('rem_member1_private_1'), {
    id: 'rem_member1_private_1',
    ownerUid: member1.uid,
    title: 'Confirm faculty preface quote before Tuesday (Private)',
    notes: 'Personal note visible only to S. Dash.',
    dueDate: remM1Iso.slice(0, 10),
    dueTime: '19:00',
    startAt: remM1Iso,
    allDay: false,
    priority: 'medium',
    completed: false,
    reminderIntervalsMinutes: [60],
    sessionId: '2026-2027',
    createdAt: now,
    updatedAt: now,
  });
  calBatch.set(db.collection('personal_reminders').doc('rem_ordinary2_private_1'), {
    id: 'rem_ordinary2_private_1',
    ownerUid: ordinaryMember2.uid,
    title: 'Draft clinical vignette outline — Private Personal Study Note',
    notes: 'Confidential personal reminder; invisible to admins, coordinators, and peers.',
    dueDate: remO2Iso.slice(0, 10),
    dueTime: '20:00',
    startAt: remO2Iso,
    allDay: false,
    priority: 'high',
    completed: false,
    reminderIntervalsMinutes: [60],
    sessionId: '2026-2027',
    createdAt: now,
    updatedAt: now,
  });
  await calBatch.commit();

  // Synthetic Phase 5D.2C Meetings, Journal Society Room Bookings, Attendance, Minutes & Resolutions
  const allActiveMemberUids = [
    superAdmin.uid,
    secretary.uid,
    member1.uid,
    customReviewer.uid,
    scopedReviewer.uid,
    projectCoordinator.uid,
    ordinaryMember2.uid,
  ];
  const baseMeeting = (overrides) => ({
    timezone: 'Asia/Kolkata',
    format: 'physical',
    visibility: 'all_members',
    audienceType: 'entire_society',
    invitedUids: allActiveMemberUids,
    requiredUids: allActiveMemberUids,
    optionalUids: [],
    teamIds: [],
    sessionId: '2026-2027',
    sessionLabel: '2026–2027',
    agendaPublished: true,
    agendaItems: [
      {
        id: 'ag_seed_1',
        title: 'Review Agenda & Quorum',
        estimatedMinutes: 10,
        priority: 'medium',
        supportingLinks: [],
        decisionRequired: false,
        status: 'pending',
        approvalState: 'approved',
        sortOrder: 1,
      },
      {
        id: 'ag_seed_2',
        title: 'Core Deliverable & Timeline Alignment',
        estimatedMinutes: 30,
        priority: 'high',
        supportingLinks: [],
        decisionRequired: true,
        status: 'pending',
        approvalState: 'approved',
        sortOrder: 2,
      },
    ],
    minutesApprovalMode: 'joint_secretary_super_admin',
    attendanceCreditPolicy: {
      enabled: false,
      maxCredits: 25,
      presentCredits: 10,
      lateCredits: 5,
      excusedCredits: 0,
      approverRole: 'super_admin',
    },
    allowedAttendanceMethods: ['manual', 'qr_checkin', 'organizer_verified'],
    history: [{ action: 'scheduled', actorUid: secretary.uid, actorName: 'R. Mohanty', timestamp: now }],
    createdByUid: secretary.uid,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });

  const seededMeetings = [
    baseMeeting({
      id: 'mtg_winter_editorial',
      referenceNumber: 'SMP/2026-27/MTG/001',
      title: 'Winter Edition Newsletter Editorial Meeting',
      purpose: 'Coordinate manuscript selection, layout grid freeze, and campus photography deadlines.',
      categoryId: 'editorial',
      categoryLabel: 'Editorial Meeting',
      status: 'scheduled',
      attendanceStatus: 'open',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(1, 15, 0).slice(0, 10),
      startAt: mkDayIso(1, 15, 0),
      endAt: mkDayIso(1, 16, 30),
      roomId: 'journal_society_room',
      venueName: 'Journal Society Room',
      organizerUid: secretary.uid,
      organizerName: 'R. Mohanty',
      proposedByUid: secretary.uid,
      proposedByName: 'R. Mohanty',
      projectId: winterProjId,
      projectTitle: 'Winter Edition Newsletter 2026',
      teamIds: ['pteam_editorial', 'pteam_newsletter_design'],
    }),
    baseMeeting({
      id: 'mtg_general_body',
      referenceNumber: 'SMP/2026-27/MTG/002',
      title: 'Annual General Body Meeting — Volume 4',
      purpose: 'Society-wide briefing on editorial calendar, student outreach, and annual milestones.',
      categoryId: 'general_body',
      categoryLabel: 'General Body Meeting',
      status: 'scheduled',
      attendanceStatus: 'not_opened',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(3, 14, 0).slice(0, 10),
      startAt: mkDayIso(3, 14, 0),
      endAt: mkDayIso(3, 15, 30),
      venueName: 'Library Seminar Hall',
      roomId: 'library_seminar_hall',
      organizerUid: superAdmin.uid,
      organizerName: 'Dr. A. Patnaik',
      proposedByUid: superAdmin.uid,
      proposedByName: 'Dr. A. Patnaik',
    }),
    baseMeeting({
      id: 'mtg_executive_custody',
      referenceNumber: 'SMP/2026-27/MTG/003',
      title: 'Executive Committee Governance Review',
      purpose: 'Restricted executive session on institutional custody, library room protocols, and term budget.',
      categoryId: 'executive',
      categoryLabel: 'Executive Meeting',
      visibility: 'executive_only',
      audienceType: 'office_bearers',
      invitedUids: [superAdmin.uid, secretary.uid],
      requiredUids: [superAdmin.uid, secretary.uid],
      status: 'scheduled',
      attendanceStatus: 'not_opened',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(5, 16, 0).slice(0, 10),
      startAt: mkDayIso(5, 16, 0),
      endAt: mkDayIso(5, 17, 0),
      roomId: 'journal_society_room',
      venueName: 'Journal Society Room',
      organizerUid: superAdmin.uid,
      organizerName: 'Dr. A. Patnaik',
      proposedByUid: superAdmin.uid,
      proposedByName: 'Dr. A. Patnaik',
    }),
    baseMeeting({
      id: 'mtg_research_project',
      referenceNumber: 'SMP/2026-27/MTG/004',
      title: 'Clinical Humanities Research Proposal Review',
      purpose: 'Member-proposed research meeting awaiting authorized approval.',
      categoryId: 'research',
      categoryLabel: 'Research Meeting',
      status: 'proposed',
      attendanceStatus: 'not_opened',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(7, 15, 0).slice(0, 10),
      startAt: mkDayIso(7, 15, 0),
      endAt: mkDayIso(7, 16, 0),
      venueName: 'Journal Society Room',
      roomId: 'journal_society_room',
      organizerUid: member1.uid,
      organizerName: 'S. Dash',
      proposedByUid: member1.uid,
      proposedByName: 'S. Dash',
      createdByUid: member1.uid,
    }),
    baseMeeting({
      id: 'mtg_room_reserved',
      referenceNumber: 'SMP/2026-27/MTG/005',
      title: 'Journal Society Room Key & Archive Inspection',
      purpose: 'Confirmed Journal Society Room slot for bound volume cataloging.',
      categoryId: 'publication_planning',
      categoryLabel: 'Publication Planning',
      status: 'scheduled',
      attendanceStatus: 'not_opened',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(2, 11, 0).slice(0, 10),
      startAt: mkDayIso(2, 11, 0),
      endAt: mkDayIso(2, 12, 0),
      roomId: 'journal_society_room',
      venueName: 'Journal Society Room',
      organizerUid: secretary.uid,
      organizerName: 'R. Mohanty',
      proposedByUid: secretary.uid,
      proposedByName: 'R. Mohanty',
    }),
    baseMeeting({
      id: 'mtg_cancelled_sample',
      referenceNumber: 'SMP/2026-27/MTG/006',
      title: 'Cancelled Orientation Briefing',
      purpose: 'Postponed due to internal assessments.',
      categoryId: 'training',
      categoryLabel: 'Training Session',
      status: 'cancelled',
      attendanceStatus: 'not_opened',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(4, 10, 0).slice(0, 10),
      startAt: mkDayIso(4, 10, 0),
      endAt: mkDayIso(4, 11, 0),
      venueName: 'Online Meeting',
      format: 'online',
      organizerUid: secretary.uid,
      organizerName: 'R. Mohanty',
      proposedByUid: secretary.uid,
      proposedByName: 'R. Mohanty',
    }),
    baseMeeting({
      id: 'mtg_recurring_team',
      referenceNumber: 'SMP/2026-27/MTG/007',
      title: 'Weekly Proofreading & Copy Desk Sync',
      purpose: 'Recurring editorial team huddle.',
      categoryId: 'editorial',
      categoryLabel: 'Editorial Meeting',
      status: 'scheduled',
      attendanceStatus: 'not_opened',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(6, 17, 0).slice(0, 10),
      startAt: mkDayIso(6, 17, 0),
      endAt: mkDayIso(6, 17, 45),
      venueName: 'Journal Society Room',
      roomId: 'journal_society_room',
      recurrence: { freq: 'weekly', interval: 1, endType: 'count', maxOccurrences: 4 },
      organizerUid: projectCoordinator.uid,
      organizerName: 'K. Panda',
      proposedByUid: projectCoordinator.uid,
      proposedByName: 'K. Panda',
      projectId: winterProjId,
      projectTitle: 'Winter Edition Newsletter 2026',
    }),
    baseMeeting({
      id: 'mtg_awaiting_minutes',
      referenceNumber: 'SMP/2026-27/MTG/008',
      title: 'Winter Issue Cover & Photography Screening',
      purpose: 'Joint Secretary + Super Admin minutes sign-off test meeting.',
      categoryId: 'publication_planning',
      categoryLabel: 'Publication Planning',
      status: 'minutes_under_review',
      attendanceStatus: 'finalized',
      minutesStatus: 'under_review',
      scheduledDateKey: mkDayIso(-2, 15, 0).slice(0, 10),
      startAt: mkDayIso(-2, 15, 0),
      endAt: mkDayIso(-2, 16, 0),
      venueName: 'Journal Society Room',
      roomId: 'journal_society_room',
      organizerUid: secretary.uid,
      organizerName: 'R. Mohanty',
      proposedByUid: secretary.uid,
      proposedByName: 'R. Mohanty',
    }),
    baseMeeting({
      id: 'mtg_attendance_credits',
      referenceNumber: 'SMP/2026-27/MTG/009',
      title: 'Medical Humanities Citation Training Workshop',
      purpose: 'Verified finalized attendance eligible for configurable attendance credits.',
      categoryId: 'training',
      categoryLabel: 'Training Session',
      status: 'completed',
      attendanceStatus: 'finalized',
      minutesStatus: 'not_started',
      scheduledDateKey: mkDayIso(-1, 14, 0).slice(0, 10),
      startAt: mkDayIso(-1, 14, 0),
      endAt: mkDayIso(-1, 15, 30),
      venueName: 'Library Seminar Hall',
      attendanceCreditPolicy: {
        enabled: true,
        maxCredits: 15,
        presentCredits: 10,
        lateCredits: 5,
        excusedCredits: 0,
        approverRole: 'super_admin',
      },
      organizerUid: superAdmin.uid,
      organizerName: 'Dr. A. Patnaik',
      proposedByUid: superAdmin.uid,
      proposedByName: 'Dr. A. Patnaik',
    }),
    baseMeeting({
      id: 'mtg_deferred_resolutions',
      referenceNumber: 'SMP/2026-27/MTG/010',
      title: 'Autumn Volume Retrospective & Continuity Handover',
      purpose: 'Contains deferred agenda items and resolutions for continuity pickup.',
      categoryId: 'general_body',
      categoryLabel: 'General Body Meeting',
      status: 'finalized',
      attendanceStatus: 'finalized',
      minutesStatus: 'finalized',
      scheduledDateKey: mkDayIso(-5, 16, 0).slice(0, 10),
      startAt: mkDayIso(-5, 16, 0),
      endAt: mkDayIso(-5, 17, 0),
      venueName: 'Journal Society Room',
      agendaItems: [
        {
          id: 'ag_def_seed',
          title: 'Digitize Bound Journal Archive Index',
          estimatedMinutes: 20,
          priority: 'medium',
          supportingLinks: [],
          decisionRequired: true,
          status: 'deferred',
          approvalState: 'approved',
          sortOrder: 1,
        },
      ],
      organizerUid: secretary.uid,
      organizerName: 'R. Mohanty',
      proposedByUid: secretary.uid,
      proposedByName: 'R. Mohanty',
    }),
  ];

  const mtgBatch = db.batch();
  mtgBatch.set(db.collection('meeting_counters').doc('MTG_2026-27'), { nextSeq: 10, updatedAt: now });
  mtgBatch.set(db.collection('meeting_counters').doc('RES_2026-27'), { nextSeq: 2, updatedAt: now });

  for (const m of seededMeetings) {
    mtgBatch.set(db.collection('meetings').doc(m.id), m);
  }

  // Confirmed room booking slots for mtg_room_reserved (11:00 and 11:30)
  const roomDayKey = mkDayIso(2, 11, 0).slice(0, 10);
  for (const hhmm of ['1100', '1130']) {
    const slotId = `journal_society_room__${roomDayKey}_${hhmm}`;
    mtgBatch.set(db.collection('room_bookings').doc(slotId), {
      id: slotId,
      roomId: 'journal_society_room',
      roomName: 'Journal Society Room',
      dateKey: roomDayKey,
      slotKey: `${roomDayKey}_${hhmm}`,
      startAt: mkDayIso(2, 11, hhmm === '1130' ? 30 : 0),
      endAt: mkDayIso(2, hhmm === '1130' ? 12 : 11, hhmm === '1130' ? 0 : 30),
      meetingId: 'mtg_room_reserved',
      meetingRef: 'SMP/2026-27/MTG/005',
      meetingTitle: 'Journal Society Room Key & Archive Inspection',
      status: 'confirmed',
      requestedByUid: secretary.uid,
      approvedByUid: secretary.uid,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Sample private RSVP absence explanation for ordinaryMember2 (private from peers)
  mtgBatch.set(db.collection('meeting_rsvps').doc(`mtg_winter_editorial__${ordinaryMember2.uid}`), {
    id: `mtg_winter_editorial__${ordinaryMember2.uid}`,
    meetingId: 'mtg_winter_editorial',
    uid: ordinaryMember2.uid,
    memberName: 'N. Nayak',
    required: true,
    response: 'unable',
    absenceReason: 'Confidential ward posting overlap — private note to organizer.',
    updatedAt: now,
  });

  // Finalized verified attendance on mtg_attendance_credits ready for credit release test
  mtgBatch.set(db.collection('meeting_attendance').doc(`mtg_attendance_credits__${member1.uid}`), {
    id: `mtg_attendance_credits__${member1.uid}`,
    meetingId: 'mtg_attendance_credits',
    uid: member1.uid,
    memberName: 'S. Dash',
    memberDesignation: 'Editorial Member',
    status: 'present',
    method: 'manual',
    verificationStatus: 'verified',
    checkedInAt: now,
    verifiedByUid: superAdmin.uid,
    verifiedByName: 'Dr. A. Patnaik',
    creditsAwarded: 0,
    corrections: [],
    updatedAt: now,
  });

  // Minutes awaiting joint approval (Secretary + Super Admin) on mtg_awaiting_minutes
  mtgBatch.set(db.collection('meeting_minutes').doc('mtg_awaiting_minutes'), {
    id: 'mtg_awaiting_minutes',
    meetingId: 'mtg_awaiting_minutes',
    currentVersion: 1,
    revisionToken: 1,
    status: 'under_review',
    workflowMode: 'joint_secretary_super_admin',
    approvalSlots: [
      { slotId: 'slot_sec', label: 'Secretary Approval', requiredRole: 'secretary', status: 'pending' },
      { slotId: 'slot_sa', label: 'Super Admin Approval', requiredRole: 'super_admin', status: 'pending' },
    ],
    preparedByUid: secretary.uid,
    preparedByName: 'R. Mohanty',
    summary: 'Reviewed cover photography shortlist and final proofread layout deadlines.',
    discussionNotes: 'Selected three campus winter dusk frames for cover options.',
    decisionsTaken: 'Approved cover palette and press deadline.',
    deferredMatters: 'Archive digitization moved to next term.',
    publishedToAudience: false,
    updatedAt: now,
  });

  // Resolutions & Action Items (including deferred resolution for continuity)
  mtgBatch.set(db.collection('meeting_resolutions').doc('res_seed_deferred'), {
    id: 'res_seed_deferred',
    referenceNumber: 'SMP/2026-27/RES/001',
    meetingId: 'mtg_deferred_resolutions',
    meetingTitle: 'Autumn Volume Retrospective & Continuity Handover',
    meetingRef: 'SMP/2026-27/MTG/010',
    title: 'Establish Bound Print Archive Index in College Library',
    decisionText: 'Catalog all printed SAMPRITI volumes in the Journal Society Room cabinet.',
    proposedByUid: secretary.uid,
    proposedByName: 'R. Mohanty',
    decisionDate: now,
    approvedAuthority: 'Dr. A. Patnaik',
    responsibleUid: member1.uid,
    responsibleName: 'S. Dash',
    status: 'deferred',
    supportingLinks: [],
    sessionId: '2026-2027',
    visibility: 'all_members',
    createdAt: now,
    updatedAt: now,
  });

  mtgBatch.set(db.collection('meeting_action_items').doc('act_seed_winter_1'), {
    id: 'act_seed_winter_1',
    meetingId: 'mtg_winter_editorial',
    meetingTitle: 'Winter Edition Newsletter Editorial Meeting',
    meetingRef: 'SMP/2026-27/MTG/001',
    title: 'Confirm Library Key Collection & Physical Register Entry',
    description: 'Coordinate with College Library Assistant for Journal Society Room access.',
    responsibleUid: member1.uid,
    responsibleName: 'S. Dash',
    projectId: winterProjId,
    projectTitle: 'Winter Edition Newsletter 2026',
    dueDate: mkDayIso(2, 18, 0),
    priority: 'high',
    reviewerUids: [secretary.uid],
    creditValue: 10,
    status: 'pending',
    sessionId: '2026-2027',
    visibility: 'all_members',
    createdByUid: secretary.uid,
    createdAt: now,
    updatedAt: now,
  });

  mtgBatch.set(db.collection('room_usage_registers').doc('mtg_room_reserved'), {
    id: 'mtg_room_reserved',
    meetingId: 'mtg_room_reserved',
    meetingRef: 'SMP/2026-27/MTG/005',
    roomId: 'journal_society_room',
    roomName: 'Journal Society Room',
    purpose: 'Bound volume cataloging',
    responsibleOfficerUid: secretary.uid,
    responsibleOfficerName: 'R. Mohanty',
    expectedParticipants: 7,
    actualAttendanceCount: 0,
    plannedEntryTime: mkDayIso(2, 11, 0),
    plannedExitTime: mkDayIso(2, 12, 0),
    libraryAssistantInformed: true,
    physicalRegisterCompleted: false,
    keyCollected: false,
    keyReturned: false,
    roomConditionConfirmed: false,
    executivePresenceConfirmed: true,
    remarks: 'Digital register supplements physical Library Register.',
    updatedByUid: secretary.uid,
    updatedAt: now,
  });

  await mtgBatch.commit();

  // Phase 5D.3B synthetic contribution claims & institutional report
  const crBatch = db.batch();
  const sampleClaims = [
    {
      id: 'clm_seed_winter_edit',
      memberUid: member1.uid,
      memberName: 'S. Dash',
      memberDesignation: 'Editorial Member / Team Leader',
      title: 'Winter Newsletter Offline Article Collection',
      categoryId: 'article_collection',
      categoryLabel: 'Article collection',
      description: 'Coordinated print article collection across 3 batches outside portal tasks.',
      startDate: '2026-12-05',
      sessionId: '2026-27',
      sessionLabel: '2026–2027',
      responsibility: 'Batch Liaison',
      outcome: '12 draft manuscripts received',
      evidenceLinks: ['https://sampriti.live/editorial-note'],
      status: 'approved',
      approvedByUid: secretary.uid,
      approvedByName: 'R. Mohanty',
      approvedAt: now,
      creditsAwarded: 0,
      history: [{ action: 'approved', actorUid: secretary.uid, actorName: 'R. Mohanty', timestamp: now }],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'clm_seed_faculty_coord',
      memberUid: ordinaryMember2.uid,
      memberName: 'N. Nayak',
      memberDesignation: 'Ordinary Member',
      title: 'Faculty Advisor Coordination',
      categoryId: 'faculty_coordination',
      categoryLabel: 'Faculty coordination',
      description: 'Scheduled editorial briefing with faculty advisors.',
      startDate: '2026-12-10',
      sessionId: '2026-27',
      sessionLabel: '2026–2027',
      responsibility: 'Point of Contact',
      outcome: 'Briefing confirmed',
      evidenceLinks: [],
      status: 'submitted',
      creditsAwarded: 0,
      history: [{ action: 'submitted', actorUid: ordinaryMember2.uid, actorName: 'N. Nayak', timestamp: now }],
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const clm of sampleClaims) {
    crBatch.set(db.collection('contribution_claims').doc(clm.id), clm);
  }
  crBatch.set(db.collection('institutional_reports').doc('rpt_seed_annual_2026'), {
    id: 'rpt_seed_annual_2026',
    referenceNumber: 'SMP/2026-27/RPT/001',
    reportType: 'annual_society',
    title: 'Annual Society Report (2026–2027 Draft)',
    sessionId: '2026-27',
    sessionLabel: '2026–2027',
    visibility: 'all_members',
    status: 'under_review',
    currentVersion: 1,
    revisionToken: 1,
    approvalMode: 'joint',
    approvalSlots: [
      { slotId: 'slot_primary', label: 'Assistant Secretary / Super Admin', status: 'pending' },
      { slotId: 'slot_secondary', label: 'Secretary, SAMPRITI', status: 'pending' },
    ],
    sections: [
      { id: 'summary', title: 'Executive Summary', visible: true, sortOrder: 1, kind: 'derived', body: 'Seeded synthetic Annual Society Report for local verification.' },
      { id: 'editorial', title: 'Editorial Notes', visible: true, sortOrder: 2, kind: 'narrative', body: 'Winter Edition Newsletter underway across four teams.' },
    ],
    dataCompletenessNote: 'Synthetic demonstration report.',
    createdByUid: secretary.uid,
    createdByName: 'R. Mohanty',
    createdAt: now,
    updatedAt: now,
  });
  await crBatch.commit();

  console.log('Synthetic emulator data seeded cleanly for demo-sampriti-local-test.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
