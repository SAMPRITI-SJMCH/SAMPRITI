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
  category: 'Members & Governance' | 'Events, Tasks & Credits' | 'Notices & Studio';
  implemented: boolean;
  rulesEnforced: string;
}

/**
 * Implemented permissions exposed in the Role & Permission Designer.
 * Future Stage 2.4 publication permissions remain reserved in type definitions
 * and are NOT shown as functional controls until Stage 2.4 is implemented.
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
    key: 'tasks.manage',
    label: 'Create & Assign Tasks / Teams',
    description: 'Assign workflow tasks, manage task teams, and upload task brief files.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (tasks, teams) & storage.rules (/tasks/*)',
  },
  {
    key: 'submissions.review',
    label: 'Review & Approve Submissions',
    description: 'Inspect submitted work, request revisions, and approve peer completions.',
    category: 'Events, Tasks & Credits',
    implemented: true,
    rulesEnforced: 'firestore.rules (tasks, task_submissions, credit_transactions task_reward)',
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
    key: 'config.edit_draft',
    label: 'Edit Configuration & Workflow Drafts',
    description: 'Prepare non-security branding, category, and workflow template drafts for review.',
    category: 'Notices & Studio',
    implemented: true,
    rulesEnforced: 'firestore.rules (config_drafts, workflow_templates & storage.rules /branding/*)',
  },
];

export const RESERVED_FUTURE_PERMISSIONS: ReadonlyArray<{
  key: PermissionKey;
  label: string;
  targetStage: string;
}> = [
    {
      key: 'website.manage_reserved',
      label: 'Public Website & Journal Publication Manager (sampriti.live)',
      targetStage: 'Stage 2.4',
    },
  ];

export type EffectivePermissionMap = Record<PermissionKey, boolean>;

export function emptyPermissionMap(): EffectivePermissionMap {
  return {
    'member_directory.manage': false,
    'membership.approve': false,
    'events.manage': false,
    'tasks.manage': false,
    'submissions.review': false,
    'credits.award': false,
    'announcements.manage': false,
    'config.edit_draft': false,
    'website.manage_reserved': false,
  };
}

export function getBuiltinTierPermissions(role: UserRole): EffectivePermissionMap {
  if (role === 'super_admin' || role === 'secretary') {
    return {
      'member_directory.manage': true,
      'membership.approve': true,
      'events.manage': true,
      'tasks.manage': true,
      'submissions.review': true,
      'credits.award': true,
      'announcements.manage': true,
      'config.edit_draft': true,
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

export function hasAnyStaffPermission(map: EffectivePermissionMap): boolean {
  return (Object.keys(map) as PermissionKey[]).some(
    (k) => k !== 'website.manage_reserved' && map[k],
  );
}

