import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, MailCheck, Search, Trash2, UserCheck, UserPlus, X } from 'lucide-react';
import { USE_CLOUD_FUNCTIONS } from '@/config/firebase.config';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import { CustomRoleBadge, MemberAvatar, RoleBadge } from '@/components/ui/Badges';
import type { UserRole } from '@/types/domain';

export const MembersDirectoryPage: React.FC = () => {
  const { effectiveRole } = useAuth();
  const { members, memberInvites, enrollmentRequests, roleDefinitions, hasPermission } = usePortalData();
  const { config } = useConfiguration();
  const canManageDirectory = hasPermission('member_directory.manage');
  const canApproveMembership = hasPermission('membership.approve');
  const [requestRoles, setRequestRoles] = useState<Record<string, 'member' | 'secretary'>>({});
  const [reviewingUid, setReviewingUid] = useState<string | null>(null);

  const [queryText, setQueryText] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [customRoleFilter, setCustomRoleFilter] = useState<string>('all');
  const [designationFilter, setDesignationFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [showAddModal, setShowAddModal] = useState(false);

  const [mode, setMode] = useState<'invite' | 'direct'>('invite');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [designation, setDesignation] = useState(
    config.taxonomy.defaultDesignations[0] || 'Editorial Member',
  );
  const [batchOrDepartment, setBatchOrDepartment] = useState('');
  const [role, setRole] = useState<UserRole>('member');
  const [tempPassword, setTempPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const designationOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...(config.taxonomy.defaultDesignations || []),
          ...members.map((m) => m.designation).filter(Boolean),
        ]),
      ).sort((a, b) => a.localeCompare(b)),
    [config.taxonomy.defaultDesignations, members],
  );

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return members.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (customRoleFilter === '__none__' && m.customRoleId) return false;
      if (customRoleFilter === '__any__' && !m.customRoleId) return false;
      if (
        customRoleFilter !== 'all' &&
        customRoleFilter !== '__none__' &&
        customRoleFilter !== '__any__' &&
        m.customRoleId !== customRoleFilter
      ) {
        return false;
      }
      if (designationFilter !== 'all' && m.designation !== designationFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        m.designation.toLowerCase().includes(q) ||
        (m.batchOrDepartment || '').toLowerCase().includes(q) ||
        (m.customRoleName || '').toLowerCase().includes(q)
      );
    });
  }, [members, queryText, roleFilter, customRoleFilter, designationFilter, statusFilter]);

  const hasActiveFilters = Boolean(
    queryText.trim() ||
      roleFilter !== 'all' ||
      customRoleFilter !== 'all' ||
      designationFilter !== 'all' ||
      statusFilter !== 'all',
  );

  const unclaimedInvites = useMemo(
    () => memberInvites.filter((inv) => !inv.claimedByUid),
    [memberInvites],
  );

  const handleSaveMemberOrInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'invite') {
        await backendApi.createMemberInvite({
          email,
          name,
          designation,
          batchOrDepartment,
          role,
        });
      } else {
        await backendApi.provisionOrUpdateMember({
          email,
          name,
          designation,
          batchOrDepartment,
          role,
          temporaryPassword: tempPassword || undefined,
        });
      }
      setShowAddModal(false);
      setName('');
      setEmail('');
      setBatchOrDepartment('');
      setTempPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save member entry.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-navy-900">Member Directory</h1>
          <p className="text-sm text-slate-600">
            SAMPRITI editorial board, secretaries, and active contributors at SJMCH Puri.
          </p>
        </div>
        {canManageDirectory && (
          <button
            type="button"
            onClick={() => {
              setError(null);
              setShowAddModal(true);
            }}
            className="btn-primary"
          >
            <UserPlus className="h-4 w-4" />
            Pre-Approve Email / Add Member
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="portal-card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
            <input
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search name, email, designation, role, batch..."
              className="input-field pl-10"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
            aria-label="Filter by security role"
            className="input-field"
          >
            <option value="all">All Security Tiers</option>
            <option value="super_admin">Super Admin</option>
            <option value="secretary">Secretary</option>
            <option value="member">Member</option>
          </select>
          <select
            value={customRoleFilter}
            onChange={(e) => setCustomRoleFilter(e.target.value)}
            aria-label="Filter by custom society role"
            className="input-field"
          >
            <option value="all">All Custom Roles</option>
            <option value="__any__">Any Custom Role Assigned</option>
            <option value="__none__">No Custom Role</option>
            {roleDefinitions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.status === 'archived' ? ' (Archived)' : ''}
              </option>
            ))}
          </select>
          <select
            value={designationFilter}
            onChange={(e) => setDesignationFilter(e.target.value)}
            aria-label="Filter by institutional designation"
            className="input-field"
          >
            <option value="all">All Designations</option>
            {designationOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Showing <strong className="text-navy-900">{filtered.length}</strong> of {members.length} members
            </span>
            {canManageDirectory && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'suspended')}
                aria-label="Filter by account status"
                className="rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-xs font-medium text-navy-900"
              >
                <option value="all">All Account Statuses</option>
                <option value="active">Active Only</option>
                <option value="suspended">Suspended Only</option>
              </select>
            )}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setQueryText('');
                setRoleFilter('all');
                setCustomRoleFilter('all');
                setDesignationFilter('all');
                setStatusFilter('all');
              }}
              className="text-xs font-semibold text-navy-800 hover:underline"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Pending Access Requests Queue */}
      {canApproveMembership && enrollmentRequests.length > 0 && (
        <div className="portal-card-warm p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-900">
            <UserCheck className="h-4 w-4" />
            Pending Access Requests ({enrollmentRequests.length})
          </div>
          <p className="text-xs text-slate-600">
            The portal is in invite-only mode. Approve or decline new member enrollment requests below.
          </p>
          <div className="space-y-2.5">
            {enrollmentRequests.map((req) => {
              const selectedRole = requestRoles[req.uid] || 'member';
              const isReviewing = reviewingUid === req.uid;
              return (
                <div
                  key={req.uid}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-beige-300 bg-white px-4 py-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-semibold text-navy-900">
                      {req.name} <span className="font-normal text-slate-500">({req.designation})</span>
                    </p>
                    <p className="text-slate-600 truncate">
                      {req.email}
                      {req.batchOrDepartment ? ` • ${req.batchOrDepartment}` : ''}
                    </p>
                    {req.reason && <p className="text-slate-500 italic">"{req.reason}"</p>}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {effectiveRole === 'super_admin' && (
                      <select
                        disabled={isReviewing}
                        value={selectedRole}
                        onChange={(e) =>
                          setRequestRoles((prev) => ({
                            ...prev,
                            [req.uid]: e.target.value as 'member' | 'secretary',
                          }))
                        }
                        className="input-field py-1.5 text-xs w-32"
                      >
                        <option value="member">Member</option>
                        <option value="secretary">Secretary</option>
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={isReviewing}
                      onClick={async () => {
                        setReviewingUid(req.uid);
                        try {
                          await backendApi.reviewEnrollmentRequest({
                            targetUid: req.uid,
                            decision: 'approved',
                            assignedRole: selectedRole,
                          });
                        } finally {
                          setReviewingUid(null);
                        }
                      }}
                      className="btn-primary py-1.5 px-3 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={isReviewing}
                      onClick={async () => {
                        setReviewingUid(req.uid);
                        try {
                          await backendApi.reviewEnrollmentRequest({
                            targetUid: req.uid,
                            decision: 'rejected',
                          });
                        } finally {
                          setReviewingUid(null);
                        }
                      }}
                      className="btn-secondary py-1.5 px-3 text-xs text-rose-700 hover:bg-rose-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Pre-Approved Email Registry (Directory Permission Holders) */}
      {canManageDirectory && unclaimedInvites.length > 0 && (
        <div className="portal-card-warm p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-navy-900">
            <MailCheck className="h-4 w-4" />
            Pre-Approved Email Registry ({unclaimedInvites.length} awaiting first sign-up)
          </div>
          <p className="mt-1 text-xs text-slate-600">
            When any listed person signs up or signs in with Google using their email, their role is
            assigned automatically.
          </p>
          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {unclaimedInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-beige-300 bg-white px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-navy-900 truncate">{inv.name}</p>
                  <p className="text-slate-500 truncate">{inv.email}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <RoleBadge role={inv.role} />
                  <button
                    type="button"
                    onClick={() => void backendApi.deleteMemberInvite({ email: inv.email })}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    title="Remove pre-approved email"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Directory Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {filtered.map((m) => (
          <Link
            key={m.uid}
            to={`/members/${m.uid}`}
            className="portal-card p-5 hover:shadow-elevated transition block"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar name={m.name} avatarUrl={m.avatarUrl} size="lg" />
                <div className="min-w-0">
                  <h2 className="font-serif text-xl font-bold text-navy-900 truncate">{m.name}</h2>
                  <p className="text-xs font-medium text-slate-700 truncate">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                      Designation:
                    </span>
                    {m.designation}
                  </p>
                  {m.batchOrDepartment && (
                    <p className="text-[11px] text-slate-500 truncate">{m.batchOrDepartment}</p>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <div className="flex flex-col items-end">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                    Authority
                  </span>
                  <RoleBadge role={m.role} />
                </div>
                {m.customRoleName && (
                  <CustomRoleBadge name={m.customRoleName} color={m.customRoleBadgeColor} />
                )}
                {m.status === 'suspended' && (
                  <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-800">
                    Suspended
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-beige-50 border border-beige-200 p-3 text-center">
              <div>
                <p className="text-base font-bold text-navy-900">{m.stats.totalCredits}</p>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Credits</p>
              </div>
              <div>
                <p className="text-base font-bold text-navy-900">{m.stats.completedTasks}</p>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Completed</p>
              </div>
              <div>
                <p className="text-base font-bold text-navy-900">{m.stats.completionRate}%</p>
                <p className="text-[10px] uppercase tracking-wider text-slate-500">Rate</p>
              </div>
            </div>
          </Link>
        ))}

        {filtered.length === 0 && (
          <div className="portal-card p-10 text-center col-span-full text-sm text-slate-500">
            No members match your search criteria.
          </div>
        )}
      </div>

      {/* Add Member / Pre-Approve Email Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handleSaveMemberOrInvite}
            className="portal-card max-w-md w-full p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                Add Society Member
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {USE_CLOUD_FUNCTIONS && (
              <div className="grid grid-cols-2 rounded-xl border border-beige-300 bg-beige-50 p-1">
                <button
                  type="button"
                  onClick={() => setMode('invite')}
                  className={`rounded-lg py-1.5 text-xs font-semibold ${
                    mode === 'invite' ? 'bg-navy-800 text-white' : 'text-navy-700'
                  }`}
                >
                  Pre-Approve Email
                </button>
                <button
                  type="button"
                  onClick={() => setMode('direct')}
                  className={`rounded-lg py-1.5 text-xs font-semibold ${
                    mode === 'direct' ? 'bg-navy-800 text-white' : 'text-navy-700'
                  }`}
                >
                  Create Account Now
                </button>
              </div>
            )}

            <p className="text-xs text-slate-500">
              {mode === 'invite' || !USE_CLOUD_FUNCTIONS
                ? 'Add their email & role now. When they sign in with Google (or create their password on first login), this role is assigned automatically.'
                : 'Creates their Firebase Auth account immediately with an initial password.'}
            </p>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Full Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field mt-1"
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field mt-1"
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Institutional Designation (Display Title)
              </label>
              <input
                required
                list="sampriti-designations"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="input-field mt-1"
              />
              <datalist id="sampriti-designations">
                {config.taxonomy.defaultDesignations.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Batch / Department
              </label>
              <input
                value={batchOrDepartment}
                onChange={(e) => setBatchOrDepartment(e.target.value)}
                className="input-field mt-1"
                placeholder="MBBS 2023 / Dept. of Medicine"
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Security Authority Tier
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="input-field mt-1"
                disabled={effectiveRole !== 'super_admin'}
              >
                <option value="member">Member</option>
                {effectiveRole === 'super_admin' && (
                  <option value="secretary">Secretary</option>
                )}
              </select>
            </div>

            {USE_CLOUD_FUNCTIONS && mode === 'direct' && (
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Initial Password (Optional if user already exists)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={tempPassword}
                  onChange={(e) => setTempPassword(e.target.value)}
                  className="input-field mt-1"
                  placeholder="Min 8 characters"
                />
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddModal(false)} className="btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? 'Saving...' : mode === 'invite' ? 'Save Pre-Approval' : 'Provision Member'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
