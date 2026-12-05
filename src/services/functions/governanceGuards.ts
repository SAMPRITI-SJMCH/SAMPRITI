import type { MemberStatus, UserRole } from '@/types/domain';

export function assertRoleStatusChangeAllowed(params: {
  callerRole: UserRole;
  currentRole: UserRole;
  currentStatus: MemberStatus;
  nextRole: UserRole;
  nextStatus: MemberStatus;
  activeSuperAdminCount: number;
}): void {
  if (params.callerRole !== 'super_admin') {
    throw new Error('Only Super Admins can assign roles or suspend accounts.');
  }

  const removesActiveSuperAdmin =
    params.currentRole === 'super_admin' &&
    params.currentStatus === 'active' &&
    (params.nextRole !== 'super_admin' || params.nextStatus === 'suspended');

  if (removesActiveSuperAdmin && params.activeSuperAdminCount <= 1) {
    throw new Error(
      'Cannot demote or suspend the last active Super Admin. Promote and verify an incoming Super Admin first.',
    );
  }
}
