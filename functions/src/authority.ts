import type { UserRole } from './helpers';

/** No token argument by design: claims are advisory identity metadata only. */
export function activeMemberRole(member?: Record<string, unknown>): UserRole | null {
  if (member?.status !== 'active') return null;
  const role = member.role;
  return role === 'member' || role === 'secretary' || role === 'super_admin' ? role : null;
}
