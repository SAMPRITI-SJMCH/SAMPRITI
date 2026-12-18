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
  return emptyPermissionMap();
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

