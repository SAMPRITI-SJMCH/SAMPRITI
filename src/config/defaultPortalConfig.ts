import { readStoragePolicy } from '../../submission-storage/policy';
import { DEFAULT_CREDIT_POLICY, DEFAULT_PORTAL_CONFIG } from '@/services/db/admin.repo';
import { DEFAULT_OPERATIONAL_TIMEZONE, isValidTimezone } from '@/utils/deadlineEngine';
import type {
  CalendarConfigSettings,
  CredentialsConfigSettings,
  CreditPolicySettings,
  DashboardConfigSettings,
  DashboardSectionKey,
  DraftPortalConfiguration,
  InstitutionalDesignationConfig,
  MeetingConfigSettings,
  PortalConfigSettings,
  PublishedPortalConfiguration,
} from '@/types/domain';

export const DEFAULT_DASHBOARD_SECTION_ORDER: DashboardSectionKey[] = [
  'welcome',
  'my_day',
  'upcoming_schedule',
  'stats',
  'my_projects',
  'quick_actions',
  'announcements',
  'society_overview',
];

export const DEFAULT_DASHBOARD_PREFERENCES: DashboardConfigSettings = {
  welcomeMessage: '',
  operationalTimezone: DEFAULT_OPERATIONAL_TIMEZONE,
  upcomingDeadlineWindowDays: 7,
  recentAnnouncementCount: 4,
  defaultMyWorkLayout: 'list',
  sectionOrder: [...DEFAULT_DASHBOARD_SECTION_ORDER],
  visibleSections: {
    welcome: true,
    my_day: true,
    upcoming_schedule: true,
    stats: true,
    my_projects: true,
    quick_actions: true,
    announcements: true,
    society_overview: true,
  },
  quickActions: {
    showMemberShortcuts: true,
    showReviewerShortcuts: true,
    showLeaderShortcuts: true,
    showCoordinatorShortcuts: true,
    showAdminShortcuts: true,
  },
};

export const DEFAULT_DESIGNATION_ITEMS: InstitutionalDesignationConfig[] = [
  {
    id: 'secretary',
    label: 'Secretary',
    description: 'Serving Society Secretary coordinating operations, records, events, and member administration.',
    status: 'active',
    sortOrder: 1,
  },
  {
    id: 'assistant_secretary',
    label: 'Assistant Secretary',
    description: 'Assistant Secretary supporting institutional coordination, governance, and member workflows.',
    status: 'active',
    sortOrder: 2,
  },
  {
    id: 'core_member',
    label: 'Core Member',
    description: 'Core executive member supporting cross-committee activities without elevated admin rights.',
    status: 'active',
    sortOrder: 3,
  },
  {
    id: 'team_leader',
    label: 'Team Leader',
    description: 'Coordinates deliverables, team briefs, and progress within assigned task teams.',
    status: 'active',
    sortOrder: 4,
  },
  {
    id: 'editor',
    label: 'Editor',
    description: 'Edits, proofreads, and prepares journal articles and society publication copy.',
    status: 'active',
    sortOrder: 5,
  },
  {
    id: 'reviewer',
    label: 'Reviewer',
    description: 'Evaluates assigned task submissions and manuscript review stages.',
    status: 'active',
    sortOrder: 6,
  },
  {
    id: 'editorial_lead',
    label: 'Editorial Lead',
    description: 'Leads journal manuscript screening, proofreading, and editorial curation.',
    status: 'active',
    sortOrder: 7,
  },
  {
    id: 'research_lead',
    label: 'Research Lead',
    description: 'Coordinates clinical & academic research initiatives and workshops.',
    status: 'active',
    sortOrder: 8,
  },
  {
    id: 'event_lead',
    label: 'Event Lead',
    description: 'Organizes symposiums, literary competitions, and society logistics.',
    status: 'active',
    sortOrder: 9,
  },
  {
    id: 'technical_lead',
    label: 'Technical Lead',
    description: 'Maintains digital layouts, portal settings, and CMS content presentation.',
    status: 'active',
    sortOrder: 10,
  },
  {
    id: 'general_society_member',
    label: 'General Society Member',
    description: 'Active SAMPRITI member participating in tasks, events, and publications.',
    status: 'active',
    sortOrder: 11,
  },
];

export function deriveDesignationItemsFromStrings(list: string[]): InstitutionalDesignationConfig[] {
  return list.map((label, idx) => ({
    id: label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `desig_${idx + 1}`,
    label,
    status: 'active',
    sortOrder: idx + 1,
  }));
}

export const DEFAULT_CALENDAR_CONFIG: CalendarConfigSettings = {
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
  academicPolicies: [],
};

export const DEFAULT_MEETING_CONFIG: MeetingConfigSettings = {
  categories: [
    { id: 'general_body', label: 'General Body Meeting', enabled: true, sortOrder: 1 },
    { id: 'executive', label: 'Executive Meeting', enabled: true, sortOrder: 2 },
    { id: 'editorial', label: 'Editorial Meeting', enabled: true, sortOrder: 3 },
    { id: 'project', label: 'Project Meeting', enabled: true, sortOrder: 4 },
    { id: 'research', label: 'Research Meeting', enabled: true, sortOrder: 5 },
    { id: 'publication_planning', label: 'Publication Planning', enabled: true, sortOrder: 6 },
    { id: 'emergency', label: 'Emergency Meeting', enabled: true, sortOrder: 7 },
    { id: 'training', label: 'Training Session', enabled: true, sortOrder: 8 },
    { id: 'other', label: 'Other', enabled: true, sortOrder: 9 },
  ],
  allowMemberProposals: true,
  allowProposalSelfApproval: false,
  defaultMinutesApprovalMode: 'joint_secretary_super_admin',
  defaultAllowedAttendanceMethods: ['manual', 'qr_checkin', 'organizer_verified'],
  qrWindowMinutes: 20,
  defaultAttendanceCreditsEnabled: false,
  defaultPresentCredits: 10,
  defaultLateCredits: 5,
  defaultMaxAttendanceCredits: 25,
  referenceFormat: 'SMP/{cycle}/MTG/{seq}',
  documentInstitutionHeader: 'SAMPRITI — JOURNAL SOCIETY',
  documentInstitutionSubheader: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI',
  rooms: [
    {
      id: 'journal_society_room',
      name: 'Journal Society Room',
      location: 'College Library, Shri Jagannath Medical College & Hospital, Puri',
      capacity: 24,
      available: true,
      operatingHours: '09:00 AM – 06:00 PM (Mon–Sat)',
      responsibleOfficers: ['Secretary', 'Assistant Secretary'],
      usageInstructions:
        'Presence of Secretary or Assistant Secretary (or documented College Library Assistant intimation) is required. Complete the physical library register upon key collection and return.',
      requireLibraryIntimation: true,
      requireExecutivePresence: true,
    },
    {
      id: 'library_seminar_hall',
      name: 'Library Seminar Hall',
      location: 'College Library Block, SJMCH Puri',
      capacity: 60,
      available: true,
      operatingHours: '09:00 AM – 05:30 PM (Mon–Sat)',
      responsibleOfficers: ['Secretary', 'Event Lead'],
      usageInstructions: 'Subject to institutional library hall clearance.',
      requireLibraryIntimation: true,
      requireExecutivePresence: false,
    },
  ],
  roomPolicyNotes:
    'Portal room approval does NOT constitute official college administration authorization unless confirmed through the required institutional process. The digital Room Usage Register supplements—never replaces—the physical Library Register.',
  autoArchiveCompletedDays: 180,
};

export const SAMPRITI_SOCIETY_ID = 'sampriti';

export const DEFAULT_PUBLISHED_CONFIG: PublishedPortalConfiguration = {
  schemaVersion: 1,
  societyId: SAMPRITI_SOCIETY_ID,
  publishedVersionId: 'sampriti_default',
  publishedVersionNumber: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
  publishedByUid: 'system',
  publishedByName: 'System Defaults',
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
    academicCycle: DEFAULT_PORTAL_CONFIG.academicCycle,
    registrationMode: 'invite_only',
    allowSelfProfileEdit: true,
    enablePushNotifications: true,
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
    defaultDesignations: DEFAULT_DESIGNATION_ITEMS.map((d) => d.label),
    designationItems: DEFAULT_DESIGNATION_ITEMS,
  },
  rolesAndPermissions: {
    customRoleLabels: {
      super_admin: 'Super Admin',
      secretary: 'Secretary',
      member: 'Member',
    },
  },
  workflowAndCredits: {
    secretaryMaxAwardPerAction: DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction,
    deadlineReminderHoursBefore: DEFAULT_CREDIT_POLICY.deadlineReminderHoursBefore,
    defaultLowPriorityCredits: DEFAULT_CREDIT_POLICY.defaultLowPriorityCredits,
    defaultMediumPriorityCredits: DEFAULT_CREDIT_POLICY.defaultMediumPriorityCredits,
    defaultHighPriorityCredits: DEFAULT_CREDIT_POLICY.defaultHighPriorityCredits,
    defaultUrgentPriorityCredits: DEFAULT_CREDIT_POLICY.defaultUrgentPriorityCredits,
    maxAttachmentSizeMb: 15,
    maxAvatarSizeMb: 5,
    leaderboard: {
      enabled: true,
      podiumSize: 3,
      showCompletionRate: true,
      tieBreaker: 'completed_tasks',
    },
    achievementMilestones: DEFAULT_CREDIT_POLICY.achievementMilestones.map((m) => ({
      ...m,
      enabled: true,
    })),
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
      { moduleKey: 'leadership', label: 'Leadership Intel', route: '/leadership', visible: true, minTier: 'secretary', sortOrder: 9 },
      { moduleKey: 'contributions', label: 'Contributions', route: '/contributions', visible: true, minTier: 'member', sortOrder: 10 },
      { moduleKey: 'reports', label: 'Report Centre', route: '/reports', visible: true, minTier: 'secretary', sortOrder: 11 },
      { moduleKey: 'members', label: 'Member Directory', route: '/members', visible: true, minTier: 'member', sortOrder: 12 },
      { moduleKey: 'profile', label: 'My Profile', route: '/members/__self__', visible: true, minTier: 'member', sortOrder: 13 },
      { moduleKey: 'credits', label: 'Performance & Credits', route: '/credits', visible: true, minTier: 'member', sortOrder: 14 },
      { moduleKey: 'leaderboard', label: 'Leaderboard', route: '/leaderboard', visible: true, minTier: 'member', sortOrder: 15 },
      { moduleKey: 'announcements', label: 'Announcements', route: '/announcements', visible: true, minTier: 'member', sortOrder: 16 },
      { moduleKey: 'notifications', label: 'Notifications', route: '/notifications', visible: true, minTier: 'member', sortOrder: 17 },
      { moduleKey: 'documents', label: 'My Documents', route: '/documents', visible: true, minTier: 'member', sortOrder: 17 },
      { moduleKey: 'recognition', label: 'Recognition', route: '/recognition', visible: true, minTier: 'member', sortOrder: 17 },
      { moduleKey: 'letters', label: 'Correspondence', route: '/letters', visible: true, minTier: 'member', sortOrder: 17 },
      { moduleKey: 'admin', label: 'Admin Studio', route: '/admin', visible: true, minTier: 'secretary', sortOrder: 18 },
    ],
  },
  dashboardPreferences: DEFAULT_DASHBOARD_PREFERENCES,
  calendarConfig: DEFAULT_CALENDAR_CONFIG,
  meetingConfig: DEFAULT_MEETING_CONFIG,
  leadershipConfig: {
    defaultPeriod: 'current_session',
    sections: [
      { id: 'kpis', label: 'Executive KPIs', visible: true, sortOrder: 1 },
      { id: 'attention_centre', label: 'Attention Required Centre', visible: true, sortOrder: 2 },
      { id: 'quick_actions', label: 'Quick Actions & Reminders', visible: true, sortOrder: 3 },
      { id: 'project_health', label: 'Project Health Monitoring', visible: true, sortOrder: 4 },
      { id: 'team_workload', label: 'Team & Member Workload', visible: true, sortOrder: 5 },
      { id: 'review_bottlenecks', label: 'Review Bottlenecks', visible: true, sortOrder: 6 },
      { id: 'meeting_analytics', label: 'Meeting Attendance Funnel', visible: true, sortOrder: 7 },
      { id: 'trends_credits', label: 'Trends, Projects & Credits', visible: true, sortOrder: 8 },
      { id: 'continuity_signals', label: 'Governance & Continuity Signals', visible: true, sortOrder: 9 },
    ],
    projectRiskThresholds: {
      delayedDaysPastDeadline: 1,
      atRiskProgressGapPct: 25,
      attentionBlockedTasks: 1,
      attentionOverdueTasks: 1,
    },
    reviewEscalationThresholds: {
      delayedReviewHours: 72,
      highReviewerQueueCount: 5,
    },
    workloadThresholds: {
      heavyActiveTaskCount: 6,
      moderateActiveTaskCount: 3,
    },
    reminderCooldownMinutes: 60,
    enabledCharts: {
      attendanceFunnel: true,
      projectStatus: true,
      teamWorkload: true,
      creditsBySource: true,
      completionTrends: true,
    },
    enabledQuickActions: [
      'create_project',
      'assign_task',
      'schedule_meeting',
      'create_event',
      'publish_announcement',
      'review_submissions',
      'inspect_workload',
      'send_reminder',
    ],
    allowCoordinatorScopedView: true,
    allowTeamLeaderScopedView: true,
  },
};

export const DEFAULT_LEADERSHIP_CONFIG = DEFAULT_PUBLISHED_CONFIG.leadershipConfig!;

export const DEFAULT_CONTRIBUTION_CONFIG: import('@/types/domain').ContributionConfigSettings = {
  categories: [
    { id: 'editorial_work', label: 'Editorial work', enabled: true, eligibleForCredits: false, maxCredits: 20 },
    { id: 'article_collection', label: 'Article collection', enabled: true, eligibleForCredits: false, maxCredits: 15 },
    { id: 'research_assistance', label: 'Research assistance', enabled: true, eligibleForCredits: false, maxCredits: 25 },
    { id: 'graphic_design', label: 'Graphic design', enabled: true, eligibleForCredits: false, maxCredits: 20 },
    { id: 'photography', label: 'Photography', enabled: true, eligibleForCredits: false, maxCredits: 15 },
    { id: 'videography', label: 'Videography', enabled: true, eligibleForCredits: false, maxCredits: 20 },
    { id: 'social_media', label: 'Social media management', enabled: true, eligibleForCredits: false, maxCredits: 15 },
    { id: 'event_coordination', label: 'Event coordination', enabled: true, eligibleForCredits: false, maxCredits: 20 },
    { id: 'faculty_coordination', label: 'Faculty coordination', enabled: true, eligibleForCredits: false, maxCredits: 15 },
    { id: 'technical_assistance', label: 'Technical assistance', enabled: true, eligibleForCredits: false, maxCredits: 20 },
    { id: 'publication_work', label: 'Publication work', enabled: true, eligibleForCredits: false, maxCredits: 25 },
    { id: 'external_representation', label: 'External representation', enabled: true, eligibleForCredits: false, maxCredits: 20 },
    { id: 'administrative_assistance', label: 'Administrative assistance', enabled: true, eligibleForCredits: false, maxCredits: 15 },
    { id: 'other', label: 'Other', enabled: true, eligibleForCredits: false, maxCredits: 10 },
  ],
  manualCreditsEnabled: false,
  maxCreditsPerClaim: 20,
  maxCreditsPerSession: 100,
  requireSecondaryCreditApproval: false,
  allowTeamLeaderReview: false,
  allowCoordinatorReview: true,
};

export const DEFAULT_REPORT_CONFIG: import('@/types/domain').ReportConfigSettings = {
  institutionHeader: 'SAMPRITI — JOURNAL SOCIETY',
  institutionSubheader: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI',
  referenceFormat: 'SMP/{SESSION}/RPT/{NNN}',
  defaultApprovalMode: 'joint',
  draftWatermark: 'DRAFT — NOT FINALIZED',
  confidentialityLabel: 'Internal Society Record',
  primarySignatureLabel: 'Assistant Secretary / Super Admin',
  secondarySignatureLabel: 'Secretary, SAMPRITI',
  showPageNumbers: true,
};

export const DEFAULT_CREDENTIALS_CONFIG: CredentialsConfigSettings = {
  enabled: true,
  institutionHeader: 'SAMPRITI — JOURNAL SOCIETY',
  institutionSubheader: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI',
  certificateCategories: [
    { key: 'membership', label: 'Membership Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'single', defaultQuorum: 1, builtIn: true, sortOrder: 1 },
    { key: 'active_service', label: 'Active Service Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'joint', defaultQuorum: 2, builtIn: true, sortOrder: 2 },
    { key: 'participation', label: 'Participation Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'single', defaultQuorum: 1, builtIn: true, sortOrder: 3 },
    { key: 'achievement', label: 'Achievement Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'joint', defaultQuorum: 2, builtIn: true, sortOrder: 4 },
    { key: 'competition_winner', label: 'Competition Winner Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'joint', defaultQuorum: 2, builtIn: true, sortOrder: 5 },
    { key: 'editorial_contribution', label: 'Editorial Contribution Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'sequential', defaultQuorum: 2, builtIn: true, sortOrder: 6 },
    { key: 'research_contribution', label: 'Research Contribution Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'sequential', defaultQuorum: 2, builtIn: true, sortOrder: 7 },
    { key: 'publication_contribution', label: 'Publication Contribution Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'sequential', defaultQuorum: 2, builtIn: true, sortOrder: 8 },
    { key: 'project_completion', label: 'Project Completion Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'single', defaultQuorum: 1, builtIn: true, sortOrder: 9 },
    { key: 'leadership_office_bearer', label: 'Leadership & Office-Bearer Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'joint', defaultQuorum: 2, builtIn: true, sortOrder: 10 },
    { key: 'appreciation', label: 'Certificate of Appreciation', kind: 'certificate', enabled: true, defaultApprovalMode: 'single', defaultQuorum: 1, builtIn: true, sortOrder: 11 },
    { key: 'volunteer_service', label: 'Volunteer / Organizing Service Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'single', defaultQuorum: 1, builtIn: true, sortOrder: 12 },
    { key: 'custom', label: 'Custom Institutional Certificate', kind: 'certificate', enabled: true, defaultApprovalMode: 'joint', defaultQuorum: 2, builtIn: true, sortOrder: 13 },
  ],
  recognitionCategories: [
    { key: 'editorial_excellence', label: 'Editorial Excellence', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 1 },
    { key: 'research_merit', label: 'Research Merit', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 2 },
    { key: 'best_contributor', label: 'Best Contributor', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 3 },
    { key: 'leadership_service', label: 'Leadership & Governance Service', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 4 },
    { key: 'event_excellence', label: 'Event Organization Excellence', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 5 },
    { key: 'community_outreach', label: 'Community & Academic Outreach', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 6 },
    { key: 'innovation_initiative', label: 'Innovation & Initiative', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 7 },
    { key: 'rising_member', label: 'Rising Member Recognition', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 8 },
    { key: 'special_mention', label: 'Special Mention', kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, builtIn: true, sortOrder: 9 },
  ],
  recognitionShowcaseEnabled: false,
  correspondenceClassificationLabels: {
    recipient_and_officers: 'Recipient and authorized officers',
    officers_only: 'Authorized officers only',
    executive_only: 'Executive officers only',
  },
  correspondenceTemplates: [
    { key: 'appreciation', label: 'Appreciation', subject: 'Letter of appreciation', body: 'We appreciate your contribution to the Society.', enabled: true },
    { key: 'recommendation', label: 'Recommendation', subject: 'Letter of recommendation', body: 'We are pleased to recommend you for the opportunity described below.', enabled: true },
    { key: 'appointment', label: 'Appointment', subject: 'Letter of appointment', body: 'We are writing to confirm your appointment to the role described below.', enabled: true },
    { key: 'relieving', label: 'Relieving', subject: 'Relieving letter', body: 'We confirm that you have been relieved of the duties described below.', enabled: true },
    { key: 'participation_confirmation', label: 'Participation confirmation', subject: 'Confirmation of participation', body: 'We confirm your participation in the activity described below.', enabled: true },
    { key: 'custom_correspondence', label: 'Custom correspondence', subject: '', body: '', enabled: true },
  ],
  numberingFormats: {
    certificate: 'SMP/{SESSION}/CERT/{NNNN}',
    award: 'SMP/{SESSION}/AWD/{NNNN}',
    letter: 'SMP/{SESSION}/LTR/{NNNN}',
  },
  defaultApprovalMode: 'joint',
  defaultCommitteeQuorum: 2,
  sessionSignatories: {},
  verificationDisclaimer:
    'Portal approvals, verification IDs, and SHA-256 checksums confirm internal society record integrity only. They do not constitute legally certified cryptographic digital signatures (PKI/DSC).',
  publicVerificationEnabled: false,
  brandingKit: {
    societyName: 'SAMPRITI — JOURNAL SOCIETY',
    institutionName: 'Shri Jagannath Medical College & Hospital, Puri',
    institutionSubtitle: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI',
    primaryColorHex: '#0F2942',
    accentColorHex: '#B5903B',
    backgroundColorHex: '#FBF8F1',
    defaultFontFamily: 'times',
    defaultFooterWording:
      'Official society record verified via SAMPRITI portal. Sample previews carry no official validity.',
  },
};

export function hydratePublishedConfig(
  rawPublished: Partial<PublishedPortalConfiguration> | null,
  legacy?: {
    creditPolicy?: Partial<CreditPolicySettings> | null;
    portalConfig?: Partial<PortalConfigSettings> | null;
  },
): PublishedPortalConfiguration {
  const base = DEFAULT_PUBLISHED_CONFIG;

  if (!rawPublished) {
    // Hydrate seamlessly from legacy system_settings only until first publish of config_published/sampriti
    return {
      ...base,
      session: {
        ...base.session,
        academicCycle: legacy?.portalConfig?.academicCycle || base.session.academicCycle,
        registrationMode: legacy?.portalConfig?.registrationMode || base.session.registrationMode,
        allowSelfProfileEdit:
          legacy?.portalConfig?.allowSelfProfileEdit !== undefined
            ? Boolean(legacy.portalConfig.allowSelfProfileEdit)
            : base.session.allowSelfProfileEdit,
        enablePushNotifications:
          legacy?.portalConfig?.enablePushNotifications !== undefined
            ? Boolean(legacy.portalConfig.enablePushNotifications)
            : base.session.enablePushNotifications,
      },
      workflowAndCredits: {
        ...base.workflowAndCredits,
        secretaryMaxAwardPerAction:
          legacy?.creditPolicy?.secretaryMaxAwardPerAction ??
          base.workflowAndCredits.secretaryMaxAwardPerAction,
        deadlineReminderHoursBefore:
          legacy?.creditPolicy?.deadlineReminderHoursBefore ??
          base.workflowAndCredits.deadlineReminderHoursBefore,
        defaultLowPriorityCredits:
          legacy?.creditPolicy?.defaultLowPriorityCredits ??
          base.workflowAndCredits.defaultLowPriorityCredits,
        defaultMediumPriorityCredits:
          legacy?.creditPolicy?.defaultMediumPriorityCredits ??
          base.workflowAndCredits.defaultMediumPriorityCredits,
        defaultHighPriorityCredits:
          legacy?.creditPolicy?.defaultHighPriorityCredits ??
          base.workflowAndCredits.defaultHighPriorityCredits,
        defaultUrgentPriorityCredits:
          legacy?.creditPolicy?.defaultUrgentPriorityCredits ??
          base.workflowAndCredits.defaultUrgentPriorityCredits,
        achievementMilestones:
          legacy?.creditPolicy?.achievementMilestones?.map((m) => ({ ...m, enabled: true })) ||
          base.workflowAndCredits.achievementMilestones,
      },
    };
  }

  return {
    ...base,
    ...rawPublished,
    branding: {
      ...base.branding,
      ...(rawPublished.branding || {}),
      theme: {
        ...base.branding.theme,
        ...(rawPublished.branding?.theme || {}),
      },
    },
    session: {
      ...base.session,
      ...(rawPublished.session || {}),
    },
    taxonomy: {
      eventCategories:
        Array.isArray(rawPublished.taxonomy?.eventCategories) &&
        rawPublished.taxonomy.eventCategories.length > 0
          ? rawPublished.taxonomy.eventCategories
          : base.taxonomy.eventCategories,
      announcementCategories:
        Array.isArray(rawPublished.taxonomy?.announcementCategories) &&
        rawPublished.taxonomy.announcementCategories.length > 0
          ? rawPublished.taxonomy.announcementCategories
          : base.taxonomy.announcementCategories,
      defaultVenues:
        Array.isArray(rawPublished.taxonomy?.defaultVenues) &&
        rawPublished.taxonomy.defaultVenues.length > 0
          ? rawPublished.taxonomy.defaultVenues
          : base.taxonomy.defaultVenues,
      defaultDesignations:
        Array.isArray(rawPublished.taxonomy?.designationItems) &&
        rawPublished.taxonomy.designationItems.length > 0
          ? rawPublished.taxonomy.designationItems
              .filter((d) => d.status === 'active')
              .map((d) => d.label)
          : Array.isArray(rawPublished.taxonomy?.defaultDesignations) &&
              rawPublished.taxonomy.defaultDesignations.length > 0
            ? rawPublished.taxonomy.defaultDesignations
            : base.taxonomy.defaultDesignations,
      designationItems:
        Array.isArray(rawPublished.taxonomy?.designationItems) &&
        rawPublished.taxonomy.designationItems.length > 0
          ? rawPublished.taxonomy.designationItems
          : Array.isArray(rawPublished.taxonomy?.defaultDesignations) &&
              rawPublished.taxonomy.defaultDesignations.length > 0
            ? deriveDesignationItemsFromStrings(rawPublished.taxonomy.defaultDesignations)
            : DEFAULT_DESIGNATION_ITEMS,
    },
    rolesAndPermissions: {
      customRoleLabels: {
        ...base.rolesAndPermissions.customRoleLabels,
        ...(rawPublished.rolesAndPermissions?.customRoleLabels || {}),
      },
    },
    workflowAndCredits: {
      ...base.workflowAndCredits,
      ...(rawPublished.workflowAndCredits || {}),
      leaderboard: {
        ...base.workflowAndCredits.leaderboard,
        ...(rawPublished.workflowAndCredits?.leaderboard || {}),
      },
      achievementMilestones:
        Array.isArray(rawPublished.workflowAndCredits?.achievementMilestones)
          ? rawPublished.workflowAndCredits.achievementMilestones
          : base.workflowAndCredits.achievementMilestones,
    },
    navigation: {
      items: (() => {
        const rawItems =
          Array.isArray(rawPublished.navigation?.items) && rawPublished.navigation.items.length > 0
            ? [...rawPublished.navigation.items]
            : [...base.navigation.items];
        for (const key of ['recognition', 'letters']) {
          const item = base.navigation.items.find((entry) => entry.moduleKey === key);
          if (item && !rawItems.some((entry) => entry.moduleKey === key)) rawItems.push(item);
        }
        const documentsNav = base.navigation.items.find((item) => item.moduleKey === 'documents');
        if (documentsNav && !rawItems.some((item) => item.moduleKey === 'documents')) rawItems.push(documentsNav);
        if (!rawItems.some((item) => item.moduleKey === 'my_work')) {
          const dashIdx = rawItems.findIndex((item) => item.moduleKey === 'dashboard');
          const myWorkNav = {
            moduleKey: 'my_work' as const,
            label: 'My Work',
            route: '/my-work',
            visible: true,
            minTier: 'member' as const,
            sortOrder: 2,
          };
          rawItems.splice(dashIdx >= 0 ? dashIdx + 1 : 0, 0, myWorkNav);
        }
        if (!rawItems.some((item) => item.moduleKey === 'reviews')) {
          const myWorkIdx = rawItems.findIndex((item) => item.moduleKey === 'my_work');
          const reviewsNav = {
            moduleKey: 'reviews' as const,
            label: 'Review Inbox',
            route: '/reviews',
            visible: true,
            minTier: 'member' as const,
            sortOrder: 3,
          };
          rawItems.splice(myWorkIdx >= 0 ? myWorkIdx + 1 : 1, 0, reviewsNav);
        }
        if (!rawItems.some((item) => item.moduleKey === 'projects')) {
          const idx = rawItems.findIndex((item) => item.moduleKey === 'tasks');
          const projectsNav = {
            moduleKey: 'projects' as const,
            label: 'Projects',
            route: '/projects',
            visible: true,
            minTier: 'member' as const,
            sortOrder: 6,
          };
          if (idx >= 0) {
            rawItems.splice(idx + 1, 0, projectsNav);
          } else {
            rawItems.push(projectsNav);
          }
        }
        if (!rawItems.some((item) => item.moduleKey === 'calendar')) {
          const idx = rawItems.findIndex((item) => item.moduleKey === 'projects');
          const calendarNav = {
            moduleKey: 'calendar' as const,
            label: 'Calendar',
            route: '/calendar',
            visible: true,
            minTier: 'member' as const,
            sortOrder: 7,
          };
          if (idx >= 0) {
            rawItems.splice(idx + 1, 0, calendarNav);
          } else {
            rawItems.push(calendarNav);
          }
        }
        if (!rawItems.some((item) => item.moduleKey === 'meetings')) {
          const idx = rawItems.findIndex((item) => item.moduleKey === 'calendar');
          const meetingsNav = {
            moduleKey: 'meetings' as const,
            label: 'Meetings & Records',
            route: '/meetings',
            visible: true,
            minTier: 'member' as const,
            sortOrder: 8,
          };
          if (idx >= 0) {
            rawItems.splice(idx + 1, 0, meetingsNav);
          } else {
            rawItems.push(meetingsNav);
          }
        }
        if (!rawItems.some((item) => item.moduleKey === 'leadership')) {
          const idx = rawItems.findIndex((item) => item.moduleKey === 'meetings');
          const leadershipNav = {
            moduleKey: 'leadership' as const,
            label: 'Leadership Intel',
            route: '/leadership',
            visible: true,
            minTier: 'secretary' as const,
            sortOrder: 9,
          };
          if (idx >= 0) {
            rawItems.splice(idx + 1, 0, leadershipNav);
          } else {
            rawItems.push(leadershipNav);
          }
        }
        if (!rawItems.some((item) => item.moduleKey === 'contributions')) {
          const idx = rawItems.findIndex((item) => item.moduleKey === 'leadership');
          const contribNav = {
            moduleKey: 'contributions' as const,
            label: 'Contributions',
            route: '/contributions',
            visible: true,
            minTier: 'member' as const,
            sortOrder: 10,
          };
          if (idx >= 0) rawItems.splice(idx + 1, 0, contribNav);
          else rawItems.push(contribNav);
        }
        if (!rawItems.some((item) => item.moduleKey === 'reports')) {
          const idx = rawItems.findIndex((item) => item.moduleKey === 'contributions');
          const repNav = {
            moduleKey: 'reports' as const,
            label: 'Report Centre',
            route: '/reports',
            visible: true,
            minTier: 'secretary' as const,
            sortOrder: 11,
          };
          if (idx >= 0) rawItems.splice(idx + 1, 0, repNav);
          else rawItems.push(repNav);
        }
        return rawItems;
      })(),
    },
    calendarConfig: (() => {
      const rawCal = rawPublished.calendarConfig;
      return {
        ...DEFAULT_CALENDAR_CONFIG,
        ...(rawCal || {}),
        firstDayOfWeek: rawCal?.firstDayOfWeek === 0 ? 0 : 1,
        defaultReminderIntervals:
          Array.isArray(rawCal?.defaultReminderIntervals) && rawCal!.defaultReminderIntervals.length > 0
            ? rawCal!.defaultReminderIntervals
            : DEFAULT_CALENDAR_CONFIG.defaultReminderIntervals,
        locations:
          Array.isArray(rawCal?.locations) && rawCal!.locations.length > 0
            ? rawCal!.locations
            : DEFAULT_CALENDAR_CONFIG.locations,
        categories:
          Array.isArray(rawCal?.categories) && rawCal!.categories.length > 0
            ? rawCal!.categories
            : DEFAULT_CALENDAR_CONFIG.categories,
        academicPolicies: Array.isArray(rawCal?.academicPolicies) ? rawCal!.academicPolicies : [],
      };
    })(),
    meetingConfig: (() => {
      const rawMtg = rawPublished.meetingConfig;
      return {
        ...DEFAULT_MEETING_CONFIG,
        ...(rawMtg || {}),
        categories:
          Array.isArray(rawMtg?.categories) && rawMtg!.categories.length > 0
            ? rawMtg!.categories
            : DEFAULT_MEETING_CONFIG.categories,
        rooms:
          Array.isArray(rawMtg?.rooms) && rawMtg!.rooms.length > 0
            ? rawMtg!.rooms
            : DEFAULT_MEETING_CONFIG.rooms,
        defaultAllowedAttendanceMethods:
          Array.isArray(rawMtg?.defaultAllowedAttendanceMethods) &&
          rawMtg!.defaultAllowedAttendanceMethods.length > 0
            ? rawMtg!.defaultAllowedAttendanceMethods
            : DEFAULT_MEETING_CONFIG.defaultAllowedAttendanceMethods,
      };
    })(),
    leadershipConfig: (() => {
      const rawLead = rawPublished.leadershipConfig;
      const base = DEFAULT_LEADERSHIP_CONFIG;
      return {
        ...base,
        ...(rawLead || {}),
        sections:
          Array.isArray(rawLead?.sections) && rawLead!.sections.length > 0
            ? rawLead!.sections
            : base.sections,
        projectRiskThresholds: {
          ...base.projectRiskThresholds,
          ...(rawLead?.projectRiskThresholds || {}),
        },
        reviewEscalationThresholds: {
          ...base.reviewEscalationThresholds,
          ...(rawLead?.reviewEscalationThresholds || {}),
        },
        workloadThresholds: {
          ...base.workloadThresholds,
          ...(rawLead?.workloadThresholds || {}),
        },
        enabledCharts: {
          ...base.enabledCharts,
          ...(rawLead?.enabledCharts || {}),
        },
        enabledQuickActions: Array.isArray(rawLead?.enabledQuickActions)
          ? rawLead!.enabledQuickActions
          : base.enabledQuickActions,
      };
    })(),
    contributionConfig: (() => {
      const rawC = rawPublished.contributionConfig;
      return {
        ...DEFAULT_CONTRIBUTION_CONFIG,
        ...(rawC || {}),
        categories:
          Array.isArray(rawC?.categories) && rawC!.categories.length > 0
            ? rawC!.categories
            : DEFAULT_CONTRIBUTION_CONFIG.categories,
      };
    })(),
    reportConfig: (() => ({
      ...DEFAULT_REPORT_CONFIG,
      ...(rawPublished.reportConfig || {}),
    }))(),
    credentialsConfig: (() => {
      const rawCred = rawPublished.credentialsConfig;
      return {
        ...DEFAULT_CREDENTIALS_CONFIG,
        ...(rawCred || {}),
        certificateCategories:
          Array.isArray(rawCred?.certificateCategories) && rawCred!.certificateCategories.length > 0
            ? rawCred!.certificateCategories
            : DEFAULT_CREDENTIALS_CONFIG.certificateCategories,
        recognitionCategories:
          Array.isArray(rawCred?.recognitionCategories) && rawCred!.recognitionCategories.length > 0
            ? rawCred!.recognitionCategories
            : DEFAULT_CREDENTIALS_CONFIG.recognitionCategories,
        numberingFormats: {
          ...DEFAULT_CREDENTIALS_CONFIG.numberingFormats,
          ...(rawCred?.numberingFormats || {}),
        },
        correspondenceClassificationLabels: {
          ...DEFAULT_CREDENTIALS_CONFIG.correspondenceClassificationLabels!,
          ...(rawCred?.correspondenceClassificationLabels || {}),
        },
        sessionSignatories: {
          ...DEFAULT_CREDENTIALS_CONFIG.sessionSignatories,
          ...(rawCred?.sessionSignatories || {}),
        },
        brandingKit: {
          ...DEFAULT_CREDENTIALS_CONFIG.brandingKit!,
          ...(rawCred?.brandingKit || {}),
        },
        // Fail-safe on Spark: never silently enable unauthenticated public verification.
        publicVerificationEnabled: false,
      };
    })(),
    dashboardPreferences: (() => {
      const rawDash = rawPublished.dashboardPreferences;
      const incomingOrder = Array.isArray(rawDash?.sectionOrder)
        ? rawDash!.sectionOrder.filter((k): k is DashboardSectionKey =>
            DEFAULT_DASHBOARD_SECTION_ORDER.includes(k),
          )
        : [];
      const completeOrder = [
        ...incomingOrder,
        ...DEFAULT_DASHBOARD_SECTION_ORDER.filter((k) => !incomingOrder.includes(k)),
      ];
      return {
        ...DEFAULT_DASHBOARD_PREFERENCES,
        ...(rawDash || {}),
        operationalTimezone: isValidTimezone(rawDash?.operationalTimezone)
          ? rawDash!.operationalTimezone
          : DEFAULT_DASHBOARD_PREFERENCES.operationalTimezone,
        upcomingDeadlineWindowDays: Number.isFinite(rawDash?.upcomingDeadlineWindowDays)
          ? Math.min(30, Math.max(1, Number(rawDash!.upcomingDeadlineWindowDays)))
          : DEFAULT_DASHBOARD_PREFERENCES.upcomingDeadlineWindowDays,
        recentAnnouncementCount: Number.isFinite(rawDash?.recentAnnouncementCount)
          ? Math.min(12, Math.max(1, Number(rawDash!.recentAnnouncementCount)))
          : DEFAULT_DASHBOARD_PREFERENCES.recentAnnouncementCount,
        defaultMyWorkLayout:
          rawDash?.defaultMyWorkLayout === 'kanban' ? 'kanban' : 'list',
        sectionOrder: completeOrder,
        visibleSections: {
          ...DEFAULT_DASHBOARD_PREFERENCES.visibleSections,
          ...(rawDash?.visibleSections || {}),
        },
        quickActions: {
          ...DEFAULT_DASHBOARD_PREFERENCES.quickActions,
          ...(rawDash?.quickActions || {}),
        },
      };
    })(),
  };
}

export function createInitialDraftFromPublished(
  published: PublishedPortalConfiguration,
): DraftPortalConfiguration {
  return {
    ...published,
    draftRevision: 1,
    baseVersionNumber: published.publishedVersionNumber || 0,
    dirtySections: [],
  };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function isSafeHttpOrRelativeUrl(url?: string): boolean {
  if (!url || !url.trim()) return true;
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validateConfigurationForPublish(cfg: PublishedPortalConfiguration): void {
  if (cfg.submissionStorage?.enabled && !readStoragePolicy(cfg.submissionStorage).enabled) {
    throw new Error('Choose valid task upload limits and at least one file format.');
  }
  const credentials = cfg.credentialsConfig;
  if (credentials) {
    const categories = credentials.recognitionCategories ?? [];
    if (new Set(categories.map((category) => category.key)).size !== categories.length
      || categories.some((category) => !category.label.trim() || category.label.length > 100)) {
      throw new Error('Recognition categories require unique keys and labels of up to 100 characters.');
    }
    const templates = credentials.correspondenceTemplates ?? [];
    if (new Set(templates.map((template) => template.key)).size !== templates.length
      || templates.some((template) => !template.label.trim() || template.label.length > 100
        || template.subject.length > 240 || template.body.length > 12000)) {
      throw new Error('Correspondence templates require unique types and valid labels and wording.');
    }
  }
  if (!cfg.branding.societyName.trim()) {
    throw new Error('Society name is required.');
  }
  if (!cfg.branding.subtitle.trim()) {
    throw new Error('Society subtitle is required.');
  }
  if (!cfg.branding.institutionName.trim()) {
    throw new Error('Institution name is required.');
  }
  if (
    !HEX_COLOR_RE.test(cfg.branding.theme.primaryColor) ||
    !HEX_COLOR_RE.test(cfg.branding.theme.accentColor) ||
    !HEX_COLOR_RE.test(cfg.branding.theme.surfaceColor)
  ) {
    throw new Error('Theme colors must be valid 6-digit hex color codes (e.g., #102542).');
  }
  if (
    !isSafeHttpOrRelativeUrl(cfg.branding.logoUrl) ||
    !isSafeHttpOrRelativeUrl(cfg.branding.faviconUrl) ||
    !isSafeHttpOrRelativeUrl(cfg.branding.websiteUrl)
  ) {
    throw new Error('Branding URLs must use https://, http://, or a relative path.');
  }
  if (!cfg.session.academicCycle.trim()) {
    throw new Error('Academic cycle is required.');
  }
  if (cfg.session.registrationMode !== 'invite_only' && cfg.session.registrationMode !== 'open') {
    throw new Error('Invalid registrationMode.');
  }

  const wc = cfg.workflowAndCredits;
  if (!Number.isFinite(wc.secretaryMaxAwardPerAction) || wc.secretaryMaxAwardPerAction < 0 || wc.secretaryMaxAwardPerAction > 1000) {
    throw new Error('Secretary max award per action must be between 0 and 1000.');
  }
  if (!Number.isFinite(wc.deadlineReminderHoursBefore) || wc.deadlineReminderHoursBefore < 1 || wc.deadlineReminderHoursBefore > 336) {
    throw new Error('Deadline reminder window must be between 1 and 336 hours.');
  }
  if (!Number.isFinite(wc.maxAttachmentSizeMb) || wc.maxAttachmentSizeMb < 1 || wc.maxAttachmentSizeMb > 15) {
    throw new Error('Max attachment size must be between 1 MB and 15 MB.');
  }
  if (!Number.isFinite(wc.maxAvatarSizeMb) || wc.maxAvatarSizeMb < 1 || wc.maxAvatarSizeMb > 5) {
    throw new Error('Max avatar size must be between 1 MB and 5 MB.');
  }
  if (!Number.isFinite(wc.leaderboard.podiumSize) || wc.leaderboard.podiumSize < 1 || wc.leaderboard.podiumSize > 10) {
    throw new Error('Leaderboard podium size must be between 1 and 10.');
  }
  if (!cfg.taxonomy.eventCategories.some((c) => c.enabled)) {
    throw new Error('At least one event category must remain enabled.');
  }
  if (!cfg.taxonomy.announcementCategories.some((c) => c.enabled)) {
    throw new Error('At least one announcement category must remain enabled.');
  }
  const essentialModules = ['dashboard', 'my_work', 'members', 'admin'] as const;
  for (const mod of essentialModules) {
    if (!cfg.navigation.items.some((i) => i.moduleKey === mod && i.visible)) {
      throw new Error(
        `Essential module "${mod}" cannot be hidden so daily workspace, recovery, enrollment approvals, and administration remain accessible.`,
      );
    }
  }
  if (cfg.dashboardPreferences) {
    const dp = cfg.dashboardPreferences;
    if (!isValidTimezone(dp.operationalTimezone)) {
      throw new Error('Dashboard operational timezone must be a valid IANA timezone (e.g., Asia/Kolkata).');
    }
    if (
      !Number.isFinite(dp.upcomingDeadlineWindowDays) ||
      dp.upcomingDeadlineWindowDays < 1 ||
      dp.upcomingDeadlineWindowDays > 30
    ) {
      throw new Error('Upcoming deadline window must be between 1 and 30 days.');
    }
    if (
      !Number.isFinite(dp.recentAnnouncementCount) ||
      dp.recentAnnouncementCount < 1 ||
      dp.recentAnnouncementCount > 12
    ) {
      throw new Error('Recent announcement count must be between 1 and 12.');
    }
  }
  if (cfg.calendarConfig) {
    const cc = cfg.calendarConfig;
    if (!cc.categories.some((c) => c.enabled)) {
      throw new Error('At least one calendar category must remain enabled.');
    }
    for (const c of cc.categories) {
      if (!HEX_COLOR_RE.test(c.color)) {
        throw new Error(`Calendar category "${c.label}" color must be a valid 6-digit hex code.`);
      }
    }
    for (const pol of cc.academicPolicies || []) {
      if (!pol.title.trim() || !pol.startDate || !pol.endDate) {
        throw new Error('Every academic policy window requires a title, start date, and end date.');
      }
      if (new Date(pol.endDate).getTime() < new Date(pol.startDate).getTime()) {
        throw new Error(`Academic policy "${pol.title}" end date cannot precede its start date.`);
      }
    }
  }
}
