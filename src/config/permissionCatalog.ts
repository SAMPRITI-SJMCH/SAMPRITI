import type {
  CustomRoleDefinition,
  MemberProfile,
  PermissionKey,
  UserRole,
} from '@/types/domain';

export interface PermissionCatalogEntry {
  key: PermissionKey;
  label: string;
  description: string;
  category:
    | 'Members & Governance'
    | 'Events, Tasks & Credits'
    | 'Notices & Studio'
    | 'Credentials, Recognition & Letters'
    | 'Website & Publishing (CMS)'
    | 'Continuity, Backup & Assets';
  implemented: boolean;
  rulesEnforced: string;
}

/**
 * Implemented permissions exposed in the Role & Permission Designer.
 * Granular Stage 2.5 Website CMS permissions keep draft editing separated
 * from explicit release publishing (`cms.publish`).
 */
export const PERMISSION_CATALOG: PermissionCatalogEntry[] = [
  {
    key: 'member_directory.manage',
    label: 'Manage Member Directory & Invites',
    description: 'Create and revoke member invitations and manage member directory entries.',
    category: 'Members & Governance',
    implemented: true,
    rulesEnforced: 'firestore.rules (member_invites, teams)',
  },
  {
    key: 'membership.approve',
    label: 'Review Access Requests',
    description: 'Approve or reject pending member enrollment requests in invite-only mode.',
    category: 'Members & Governance',
    implemented: true,
    rulesEnforced: 'firestore.rules (enrollment_requests, members create)',
  },
  {
    key: 'events.manage',
    label: 'Create & Manage Events',
    description: 'Publish, edit, schedule, and upload assets for society events.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (events) & storage.rules (/events/*)',
  },
  {
    key: 'projects.manage',
    label: 'Create & Govern Society Projects',
    description: 'Create multi-team projects, appoint coordinators, manage project templates, and execute final completion/archive locks.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (projects, project_milestones, project_templates)',
  },
  {
    key: 'tasks.manage',
    label: 'Create & Assign Tasks / Teams',
    description: 'Assign workflow tasks, manage task teams, and upload task brief files.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (tasks, teams) & storage.rules (/tasks/*)',
  },
  {
    key: 'tasks.view_all',
    label: 'Read All Society Tasks',
    description:
      'View tasks and project boards across all society teams without automatically granting edit/delete authority. Ordinary reviewers without this permission only see tasks assigned to them, led by them, coordinated by them, or explicitly naming them as reviewer.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (tasks, task_submissions read scope & project progress sync)',
  },
  {
    key: 'submissions.review',
    label: 'Review & Approve Submissions',
    description:
      'Inspect and review submissions where named as reviewer (or unscoped legacy tasks), request revisions, and approve completions. Does not grant society-wide browsing of unrelated tasks unless Read All Society Tasks is enabled.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (task_submissions, scoped review transitions & atomic task_reward ledger)',
  },
  {
    key: 'credits.award',
    label: 'Award Contribution Credits',
    description: 'Issue bonus or event contribution credits within configured security caps.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (credit_transactions within secretaryCreditCap)',
  },
  {
    key: 'announcements.manage',
    label: 'Publish & Edit Announcements',
    description: 'Post official society notices, circulars, and event updates.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'firestore.rules (announcements)',
  },
  {
    key: 'calendar.manage',
    label: 'Manage Society Calendar & Schedules',
    description: 'Create, reschedule, cancel, and archive society-wide calendar schedules and academic planning notices.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (calendar_events)',
  },
  {
    key: 'meetings.propose',
    label: 'Propose Society Meetings',
    description: 'Submit meeting proposals and suggest agenda points for authorized organizer review.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (meetings create proposed)',
  },
  {
    key: 'meetings.schedule',
    label: 'Schedule & Convert Meetings',
    description: 'Schedule authorized meetings directly and convert approved proposals into live meetings.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (meetings, room_bookings)',
  },
  {
    key: 'meetings.approve',
    label: 'Approve Meeting Proposals',
    description: 'Approve, request changes, reschedule, or reject member meeting proposals.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (proposal transitions; explicit custodian-tier exception only)',
  },
  {
    key: 'meetings.manage',
    label: 'Full Meeting Administration',
    description: 'Manage executive meetings, agendas, action items, resolutions, cancellation, and archival.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (meetings, meeting_resolutions, meeting_action_items)',
  },
  {
    key: 'meetings.attendance',
    label: 'Manage Meeting Attendance & QR',
    description: 'Open/close/finalize attendance, rotate temporary QR check-in windows, and verify member presence.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (meeting_attendance, meeting_qr_challenges)',
  },
  {
    key: 'meetings.minutes.prepare',
    label: 'Prepare & Edit Meeting Minutes',
    description: 'Draft structured Minutes of Meeting, resolutions, and submit for approval.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (meeting_minutes)',
  },
  {
    key: 'meetings.minutes.approve',
    label: 'Approve & Finalize Meeting Minutes',
    description: 'Sign off single or joint Minutes of Meeting approval stages and publish approved versions.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (meeting_minutes, meeting_minutes_versions)',
  },
  {
    key: 'meetings.rooms.manage',
    label: 'Manage Journal Society Rooms & Register',
    description: 'Approve room reservations and verify Journal Society Room usage & key-return registers.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (room_bookings, room_usage_registers)',
  },
  {
    key: 'meetings.records.export',
    label: 'Export Official Meeting Records',
    description: 'Generate PDFs, A4 printouts, and CSV exports of minutes, attendance sheets, and registers.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'Application export controls; Firestore restricts source records',
  },
  {
    key: 'leadership.view',
    label: 'View Leadership Dashboard & Operational Intelligence',
    description: 'Read scoped operational metrics, meeting attendance funnels, project health, and continuity signals. Does NOT grant tasks.view_all or executive meeting access.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'Application view gate; Firestore rules still enforce tasks.view_all, executive_only & PII boundaries',
  },
  {
    key: 'contributions.submit',
    label: 'Submit Manual Contribution Claims',
    description: 'Submit offline or external society contribution claims with validated HTTPS links for authorized review.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (contribution_claims)',
  },
  {
    key: 'contributions.review',
    label: 'Review Contribution Claims',
    description: 'Approve, reject, or request clarification on submitted contribution claims (non-self-approval enforced).',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (contribution_claims)',
  },
  {
    key: 'contributions.correct',
    label: 'Revoke / Correct Approved Contributions',
    description: 'Revoke approved contribution claims with recorded justification while preserving historical records.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (contribution_claims)',
  },
  {
    key: 'contributions.credits.approve',
    label: 'Approve Optional Contribution Credits',
    description: 'Release verified credit awards for approved manual contributions when enabled by society policy.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (credit_transactions, contribution_claims)',
  },
  {
    key: 'reports.personal',
    label: 'Generate Personal Contribution Report',
    description: 'Export self-scoped personal contribution portfolio summaries as A4 PDF or CSV.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'Application export controls; own-data read boundary',
  },
  {
    key: 'reports.team',
    label: 'Generate Team Performance Reports',
    description: 'Preview and export team-scoped operational reports.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'Application export controls; scoped data reads',
  },
  {
    key: 'reports.project',
    label: 'Generate Project Completion Reports',
    description: 'Preview and export project-scoped interim or completion reports.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'Application export controls; project read rules',
  },
  {
    key: 'reports.institutional',
    label: 'Prepare Institutional Society Reports',
    description: 'Draft Weekly Briefings, Monthly, Annual, and Handover reports.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'firestore.rules (institutional_reports)',
  },
  {
    key: 'reports.approve',
    label: 'Approve & Finalize Institutional Reports',
    description: 'Sign single/joint report approvals and lock immutable finalized snapshots.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'firestore.rules (institutional_reports, institutional_report_versions)',
  },
  {
    key: 'reports.export',
    label: 'Export Official Institutional Reports',
    description: 'Download official approved institutional PDF and CSV reports.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'Application export controls; Firestore restricts drafts',
  },
  {
    key: 'reports.templates.manage',
    label: 'Manage Report Templates & Designer',
    description: 'Create, duplicate, edit, archive, and restore reusable institutional report templates.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'firestore.rules (report_templates)',
  },
  {
    key: 'certificates.prepare',
    label: 'Prepare & Edit Certificate Drafts',
    description: 'Create and edit draft certificates and prepare approval packages without issuing or revoking them.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (certificates)',
  },
  {
    key: 'certificates.approve',
    label: 'Approve Certificate Slots',
    description: 'Review and sign certificate approval slots (non-self-approval and non-self-recipient strictly enforced).',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (certificates)',
  },
  {
    key: 'certificates.issue',
    label: 'Issue Approved Certificates',
    description: 'Issue approved certificates, consume session reference counters, create immutable snapshots, and update verification index.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (certificates, certificate_versions, certificate_counters, certificate_dedupe, certificate_verification_index)',
  },
  {
    key: 'certificates.revoke',
    label: 'Revoke or Supersede Issued Certificates',
    description: 'Revoke issued certificates with mandatory justification or link replacement superseding certificates.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (certificates, certificate_versions, certificate_verification_index)',
  },
  {
    key: 'certificates.templates.manage',
    label: 'Manage Certificate & Letter Templates',
    description: 'Create, edit, publish immutable versions of, and archive declarative certificate and letter templates.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (certificate_templates, certificate_template_versions)',
  },
  {
    key: 'recognition.nominate',
    label: 'Nominate for Society Recognition',
    description: 'Create evidence-based recognition nominations citing approved society records.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (recognition_records)',
  },
  {
    key: 'recognition.approve',
    label: 'Approve or Revoke Recognition Awards',
    description: 'Sign recognition committee approvals and revoke awards with mandatory justification.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (recognition_records)',
  },
  {
    key: 'letters.prepare',
    label: 'Prepare Official Letter Drafts',
    description: 'Draft official society letters (recommendation, NOC, appreciation, bonafide, verification, clarification notice).',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (official_letters)',
  },
  {
    key: 'letters.approve',
    label: 'Approve Official Letters',
    description: 'Review and approve official society letters (non-self-approval enforced).',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (official_letters)',
  },
  {
    key: 'letters.issue',
    label: 'Issue Official Letters',
    description: 'Issue approved official letters, consume letter reference counters, and write immutable letter snapshots.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (official_letters, official_letter_versions, certificate_counters)',
  },
  {
    key: 'letters.executive',
    label: 'Access Executive Correspondence',
    description: 'Access executive-only correspondence. Drafting, approval and issuance require their respective permissions.',
    category: 'Credentials, Recognition & Letters',
    implemented: true,
    rulesEnforced: 'firestore.rules (official_letters, official_letter_versions)',
  },
  {
    key: 'config.edit_draft',
    label: 'Edit Configuration & Workflow Drafts',
    description: 'Prepare non-security branding, category, and workflow template drafts for review.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'firestore.rules (config_drafts, workflow_templates & storage.rules /branding/*)',
  },
  {
    key: 'cms.content.edit',
    label: 'Edit Website Content, Appearance & SEO Drafts',
    description: 'Edit website theme settings, navigation menus, SEO metadata, and curate safe public showcase projections.',
    category: 'Website & Publishing (CMS)',
    implemented: true,
    rulesEnforced: 'firestore.rules (website_drafts, public_announcements, public_achievements, public_results)',
  },
  {
    key: 'cms.pages.manage',
    label: 'Manage Website Pages & Layouts',
    description: 'Create, duplicate, reorder, and design schema-validated Website Page Builder sections.',
    category: 'Website & Publishing (CMS)',
    implemented: true,
    rulesEnforced: 'firestore.rules (website_pages, website_page_versions)',
  },
  {
    key: 'cms.publications.manage',
    label: 'Manage Publications & Journal Issues',
    description: 'Create, edit, publish, and archive society magazines, newsletters, journal issues, and articles.',
    category: 'Website & Publishing (CMS)',
    implemented: true,
    rulesEnforced: 'firestore.rules (publications)',
  },
  {
    key: 'cms.board.manage',
    label: 'Manage Editorial Board Profiles',
    description: 'Curate session-specific editorial boards, faculty advisors, and explicitly approved public member profiles.',
    category: 'Website & Publishing (CMS)',
    implemented: true,
    rulesEnforced: 'firestore.rules (editorial_boards)',
  },
  {
    key: 'cms.media.manage',
    label: 'Manage Central Media Library',
    description: 'Upload, organize, tag, approve public release status, and clean up unused media assets.',
    category: 'Website & Publishing (CMS)',
    implemented: true,
    rulesEnforced: 'firestore.rules (media_assets) & storage.rules (/cms_media/*)',
  },
  {
    key: 'cms.publish',
    label: 'Publish Website Releases & Execute Rollbacks',
    description: 'Publish atomic website releases and perform 1-click rollbacks to historical releases. Editing authority never grants this automatically.',
    category: 'Website & Publishing (CMS)',
    implemented: true,
    rulesEnforced: 'firestore.rules (website_published, website_releases)',
  },
  {
    key: 'continuity.backup',
    label: 'Export Institutional Backups',
    description: 'Export structured JSON and CSV backups of authorized society collections and record backup manifests. Private contacts additionally require member_directory.manage.',
    category: 'Continuity, Backup & Assets',
    implemented: true,
    rulesEnforced: 'firestore.rules (backup_records, private contact scope)',
  },
  {
    key: 'continuity.recovery',
    label: 'Validate & Restore Draft Configurations',
    description: 'Validate backup checksums, preview recovery diffs, execute non-destructive draft configuration restores, and view recovery logs.',
    category: 'Continuity, Backup & Assets',
    implemented: true,
    rulesEnforced: 'firestore.rules (recovery_logs, config_drafts, website_drafts)',
  },
  {
    key: 'continuity.assets',
    label: 'Manage Institutional Asset Register',
    description: 'View and update non-secret ownership documentation for society emails, domains, hosting, Git repositories, and renewals.',
    category: 'Continuity, Backup & Assets',
    implemented: true,
    rulesEnforced: 'firestore.rules (institutional_assets)',
  },
];

export const RESERVED_FUTURE_PERMISSIONS: ReadonlyArray<{
  key: PermissionKey;
  label: string;
  targetStage: string;
}> = [];

export type EffectivePermissionMap = Record<PermissionKey, boolean>;

export function emptyPermissionMap(): EffectivePermissionMap {
  return {
    'member_directory.manage': false,
    'membership.approve': false,
    'events.manage': false,
    'projects.manage': false,
    'tasks.manage': false,
    'tasks.view_all': false,
    'submissions.review': false,
    'credits.award': false,
    'announcements.manage': false,
    'calendar.manage': false,
    'meetings.propose': false,
    'meetings.schedule': false,
    'meetings.approve': false,
    'meetings.manage': false,
    'meetings.attendance': false,
    'meetings.minutes.prepare': false,
    'meetings.minutes.approve': false,
    'meetings.rooms.manage': false,
    'meetings.records.export': false,
    'leadership.view': false,
    'contributions.submit': false,
    'contributions.review': false,
    'contributions.correct': false,
    'contributions.credits.approve': false,
    'reports.personal': false,
    'reports.team': false,
    'reports.project': false,
    'reports.institutional': false,
    'reports.approve': false,
    'reports.export': false,
    'reports.templates.manage': false,
    'certificates.prepare': false,
    'certificates.approve': false,
    'certificates.issue': false,
    'certificates.revoke': false,
    'certificates.templates.manage': false,
    'recognition.nominate': false,
    'recognition.approve': false,
    'letters.prepare': false,
    'letters.approve': false,
    'letters.issue': false,
    'letters.executive': false,
    'config.edit_draft': false,
    'cms.content.edit': false,
    'cms.pages.manage': false,
    'cms.publications.manage': false,
    'cms.board.manage': false,
    'cms.media.manage': false,
    'cms.publish': false,
    'continuity.backup': false,
    'continuity.recovery': false,
    'continuity.assets': false,
    'website.manage_reserved': false,
  };
}

export function getBuiltinTierPermissions(role: UserRole): EffectivePermissionMap {
  if (role === 'super_admin') {
    return {
      'member_directory.manage': true,
      'membership.approve': true,
      'events.manage': true,
      'projects.manage': true,
      'tasks.manage': true,
      'tasks.view_all': true,
      'submissions.review': true,
      'credits.award': true,
      'announcements.manage': true,
      'calendar.manage': true,
      'meetings.propose': true,
      'meetings.schedule': true,
      'meetings.approve': true,
      'meetings.manage': true,
      'meetings.attendance': true,
      'meetings.minutes.prepare': true,
      'meetings.minutes.approve': true,
      'meetings.rooms.manage': true,
      'meetings.records.export': true,
      'leadership.view': true,
      'contributions.submit': true,
      'contributions.review': true,
      'contributions.correct': true,
      'contributions.credits.approve': true,
      'reports.personal': true,
      'reports.team': true,
      'reports.project': true,
      'reports.institutional': true,
      'reports.approve': true,
      'reports.export': true,
      'reports.templates.manage': true,
      'certificates.prepare': true,
      'certificates.approve': true,
      'certificates.issue': true,
      'certificates.revoke': true,
      'certificates.templates.manage': true,
      'recognition.nominate': true,
      'recognition.approve': true,
      'letters.prepare': true,
      'letters.approve': true,
      'letters.issue': true,
      'letters.executive': true,
      'config.edit_draft': true,
      'cms.content.edit': true,
      'cms.pages.manage': true,
      'cms.publications.manage': true,
      'cms.board.manage': true,
      'cms.media.manage': true,
      'cms.publish': true,
      'continuity.backup': true,
      'continuity.recovery': true,
      'continuity.assets': true,
      'website.manage_reserved': false,
    };
  }
  if (role === 'secretary') {
    // Routine editors can curate website drafts, pages, publications, board & media,
    // while publishing, backups, recovery & institutional asset register require Super Admin or explicit role grants.
    return {
      'member_directory.manage': true,
      'membership.approve': true,
      'events.manage': true,
      'projects.manage': true,
      'tasks.manage': true,
      'tasks.view_all': true,
      'submissions.review': true,
      'credits.award': true,
      'announcements.manage': true,
      'calendar.manage': true,
      'meetings.propose': true,
      'meetings.schedule': true,
      'meetings.approve': true,
      'meetings.manage': true,
      'meetings.attendance': true,
      'meetings.minutes.prepare': true,
      'meetings.minutes.approve': true,
      'meetings.rooms.manage': true,
      'meetings.records.export': true,
      'leadership.view': true,
      'contributions.submit': true,
      'contributions.review': true,
      'contributions.correct': false,
      'contributions.credits.approve': false,
      'reports.personal': true,
      'reports.team': true,
      'reports.project': true,
      'reports.institutional': true,
      'reports.approve': true,
      'reports.export': true,
      'reports.templates.manage': false,
      'certificates.prepare': true,
      'certificates.approve': true,
      'certificates.issue': false,
      'certificates.revoke': false,
      'certificates.templates.manage': false,
      'recognition.nominate': true,
      'recognition.approve': false,
      'letters.prepare': true,
      'letters.approve': true,
      'letters.issue': false,
      'letters.executive': false,
      'config.edit_draft': true,
      'cms.content.edit': true,
      'cms.pages.manage': true,
      'cms.publications.manage': true,
      'cms.board.manage': true,
      'cms.media.manage': true,
      'cms.publish': false,
      'continuity.backup': false,
      'continuity.recovery': false,
      'continuity.assets': false,
      'website.manage_reserved': false,
    };
  }
  return {
    ...emptyPermissionMap(),
    'meetings.propose': true,
    'contributions.submit': true,
    'reports.personal': true,
  };
}

export function previewCustomRolePermissions(
  roleDef: Pick<CustomRoleDefinition, 'status' | 'permissions'>,
): EffectivePermissionMap {
  const base = emptyPermissionMap();
  if (roleDef.status !== 'active') {
    return base;
  }
  for (const entry of PERMISSION_CATALOG) {
    if (entry.implemented && roleDef.permissions[entry.key] === true) {
      base[entry.key] = true;
    }
  }
  return base;
}

export function resolveEffectivePermissions(
  member: Pick<MemberProfile, 'role' | 'status' | 'customRoleId'> | null | undefined,
  roleDefinitions: CustomRoleDefinition[],
): EffectivePermissionMap {
  if (!member || member.status !== 'active') {
    return emptyPermissionMap();
  }
  if (member.role === 'super_admin') {
    return getBuiltinTierPermissions('super_admin');
  }
  const map = getBuiltinTierPermissions(member.role);
  if (member.customRoleId) {
    const custom = roleDefinitions.find(
      (r) => r.id === member.customRoleId && r.status === 'active',
    );
    if (custom) {
      const customMap = previewCustomRolePermissions(custom);
      (Object.keys(map) as PermissionKey[]).forEach((k) => {
        if (customMap[k]) {
          map[k] = true;
        }
      });
    }
  }
  return map;
}

export function hasAnyCmsPermission(map: EffectivePermissionMap): boolean {
  return (
    map['cms.content.edit'] ||
    map['cms.pages.manage'] ||
    map['cms.publications.manage'] ||
    map['cms.board.manage'] ||
    map['cms.media.manage'] ||
    map['cms.publish']
  );
}

export function hasAnyStaffPermission(map: EffectivePermissionMap): boolean {
  return (Object.keys(map) as PermissionKey[]).some(
    (k) => k !== 'website.manage_reserved' && map[k],
  );
}

