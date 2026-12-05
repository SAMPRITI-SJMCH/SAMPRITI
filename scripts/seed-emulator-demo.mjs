#!/usr/bin/env node
/**
 * Seeds synthetic demonstration data exclusively into local Firebase Emulators
 * (Auth + Firestore) for isolated acceptance testing.
 *
 * Refuses to run unless FIRESTORE_EMULATOR_HOST and FIREBASE_AUTH_EMULATOR_HOST are set.
 */
process.env.FIREBASE_AUTH_EMULATOR_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
process.env.GCLOUD_PROJECT = 'demo-sampriti-local-test';

import { createRequire } from 'node:module';

const require = createRequire(new URL('../functions/package.json', import.meta.url));
const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

if (
  !process.env.FIREBASE_AUTH_EMULATOR_HOST?.includes('127.0.0.1') ||
  !process.env.FIRESTORE_EMULATOR_HOST?.includes('127.0.0.1')
) {
  console.error('Refusing to run: Emulator hosts must point to 127.0.0.1.');
  process.exit(1);
}

if (getApps().length === 0) {
  initializeApp({ projectId: 'demo-sampriti-local-test' });
}

const auth = getAuth();
const db = getFirestore();

const DEMO_PASSWORD = 'DemoPassword#2026';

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
  ]);

  await db.collection('system_settings').doc('bootstrap').set({
    superAdminEmail: 'superadmin.demo@sampriti.local',
    claimedByUid: superAdmin.uid,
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
        'Editorial Member',
        'Senior Editor',
        'Proofreading Lead',
        'Design & Layout Lead',
        'Society Secretary',
        'Super Admin / Chief Editor',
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

  await db.collection('members').doc(superAdmin.uid).set({
    uid: superAdmin.uid,
    name: 'Dr. A. Patnaik',
    email: 'superadmin.demo@sampriti.local',
    role: 'super_admin',
    designation: 'Super Admin / Chief Editor',
    batchOrDepartment: 'Faculty Editorial Advisor',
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
    designation: 'Society Secretary',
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
        designation: 'Super Admin / Chief Editor',
      },
      {
        uid: secretary.uid,
        name: 'R. Mohanty',
        email: 'secretary.demo@sampriti.local',
        role: 'secretary',
        designation: 'Society Secretary',
      },
    ],
    leaderboardSnapshot: [
      {
        rank: 1,
        uid: superAdmin.uid,
        name: 'Dr. A. Patnaik',
        designation: 'Super Admin / Chief Editor',
        role: 'super_admin',
        sessionCredits: 85,
        lifetimeCredits: 120,
        completedTasks: 2,
      },
      {
        rank: 2,
        uid: secretary.uid,
        name: 'R. Mohanty',
        designation: 'Society Secretary',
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

  await db.collection('announcements').doc('demo_ann_hist_1').set({
    title: 'Volume 3 Archive Published',
    body: 'All Volume 3 editorial credits and manuscripts from 2025–2026 are archived cleanly.',
    category: 'editorial',
    eventId: 'demo_evt_hist_1',
    pinned: false,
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

  console.log('Synthetic emulator data seeded cleanly for demo-sampriti-local-test.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
