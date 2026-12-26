export interface AdministratorState {
  role: string;
  status: string;
}

/** Prevents removing the final active administrator from an organisation. */
export function assertLastActiveAdministratorRetained(params: {
  current: AdministratorState;
  next: AdministratorState;
  administratorRole?: string;
  activeStatus?: string;
  activeAdministratorCount: number;
}): void {
  const administratorRole = params.administratorRole ?? 'admin';
  const activeStatus = params.activeStatus ?? 'active';
  const removesActiveAdministrator =
    params.current.role === administratorRole
    && params.current.status === activeStatus
    && (params.next.role !== administratorRole || params.next.status !== activeStatus);
  if (!removesActiveAdministrator) return;
  if (!Number.isInteger(params.activeAdministratorCount) || params.activeAdministratorCount < 0) {
    throw new Error('Active administrator count must be a non-negative integer.');
  }
  if (params.activeAdministratorCount <= 1) {
    throw new Error('Cannot remove the last active administrator.');
  }
}
