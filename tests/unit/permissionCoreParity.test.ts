import { describe, expect, it } from 'vitest';
import {
  evaluatePermission,
  type PermissionPolicy,
} from '../../packages/permission-core/src/index';
import {
  PERMISSION_CATALOG,
  resolveEffectivePermissions,
  type EffectivePermissionMap,
} from '../../src/config/permissionCatalog';
import type { CustomRoleDefinition, MemberProfile, UserRole } from '../../src/types/domain';

const RESOURCE_TYPE = 'sampriti.permission';
const PRINCIPAL_ROLE = 'sampriti:active-member';

function member(role: UserRole, overrides: Partial<MemberProfile> = {}): MemberProfile {
  return {
    uid: `fixture-${role}`,
    name: 'Parity Fixture',
    email: 'fixture@example.invalid',
    role,
    designation: 'Test fixture',
    joinedAt: '2026-01-01T00:00:00.000Z',
    status: 'active',
    stats: {
      totalCredits: 0,
      completedTasks: 0,
      pendingTasks: 0,
      overdueTasks: 0,
      completionRate: 0,
      eventsParticipated: 0,
    },
    achievements: [],
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function customRole(
  id: string,
  status: 'active' | 'archived',
  permissions: Partial<EffectivePermissionMap>,
): CustomRoleDefinition {
  return {
    id,
    name: 'Parity fixture role',
    description: 'Synthetic role used only by unit tests.',
    badgeColor: 'navy',
    status,
    permissions,
    createdByUid: 'fixture',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

/**
 * Adapter used only in this parity harness:
 * convert the application's resolved permission map into one explicit policy
 * per granted permission, then ask Permission Core to evaluate that action.
 *
 * This does not claim the package is the source of SAMPRITI permissions.
 */
function policiesFromApplicationMap(map: EffectivePermissionMap): PermissionPolicy[] {
  return PERMISSION_CATALOG
    .filter((entry) => entry.implemented && map[entry.key] === true)
    .map((entry) => ({
      id: `application-grant:${entry.key}`,
      effect: 'allow',
      roles: [PRINCIPAL_ROLE],
      actions: [entry.key],
      resourceTypes: [RESOURCE_TYPE],
    }));
}

function packageDecision(
  policies: PermissionPolicy[],
  permission: string,
): boolean {
  return evaluatePermission(policies, {
    principal: { id: 'fixture-user', roles: [PRINCIPAL_ROLE] },
    action: permission,
    resource: { type: RESOURCE_TYPE, id: permission },
  }).allowed;
}

function expectParity(map: EffectivePermissionMap): void {
  const policies = policiesFromApplicationMap(map);
  for (const entry of PERMISSION_CATALOG) {
    if (!entry.implemented) continue;
    expect(
      packageDecision(policies, entry.key),
      `Permission Core decision should match application grant for "${entry.key}"`,
    ).toBe(map[entry.key] === true);
  }
}

describe('Permission Core — SAMPRITI permission parity harness', () => {
  it.each(['super_admin', 'secretary', 'member'] as const)(
    'preserves every implemented permission for the built-in %s tier',
    (role) => {
      const applicationMap = resolveEffectivePermissions(member(role), []);
      expectParity(applicationMap);
    },
  );

  it('preserves default-deny behaviour for inactive members', () => {
    const applicationMap = resolveEffectivePermissions(
      member('secretary', { status: 'suspended' }),
      [],
    );
    expect(Object.values(applicationMap).every((granted) => !granted)).toBe(true);
    expectParity(applicationMap);
  });

  it('preserves active custom-role grants as additive to the built-in tier', () => {
    const custom = customRole('editorial-custom', 'active', {
      'cms.publish': true,
      'continuity.assets': true,
      'certificates.issue': true,
    });
    const applicationMap = resolveEffectivePermissions(
      member('member', { customRoleId: custom.id }),
      [custom],
    );

    expect(applicationMap['cms.publish']).toBe(true);
    expect(applicationMap['continuity.assets']).toBe(true);
    expect(applicationMap['certificates.issue']).toBe(true);
    expectParity(applicationMap);
  });

  it('ignores archived custom-role definitions', () => {
    const archived = customRole('archived-custom', 'archived', {
      'cms.publish': true,
      'continuity.backup': true,
    });
    const applicationMap = resolveEffectivePermissions(
      member('member', { customRoleId: archived.id }),
      [archived],
    );

    expect(applicationMap['cms.publish']).toBe(false);
    expect(applicationMap['continuity.backup']).toBe(false);
    expectParity(applicationMap);
  });

  it('does not let custom-role grants change the Super Admin tier resolution path', () => {
    const custom = customRole('ignored-for-super-admin', 'active', {});
    const applicationMap = resolveEffectivePermissions(
      member('super_admin', { customRoleId: custom.id }),
      [custom],
    );

    expectParity(applicationMap);
    expect(applicationMap['cms.publish']).toBe(true);
    expect(applicationMap['continuity.backup']).toBe(true);
  });

  it('does not allow an ungranted permission through default-deny evaluation', () => {
    const applicationMap = resolveEffectivePermissions(member('member'), []);
    const policies = policiesFromApplicationMap(applicationMap);

    for (const entry of PERMISSION_CATALOG.filter((item) => item.implemented && !applicationMap[item.key])) {
      expect(packageDecision(policies, entry.key)).toBe(false);
    }
  });
});
