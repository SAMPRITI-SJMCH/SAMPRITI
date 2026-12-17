import React, { useState } from 'react';
import { CheckCircle2, Eye, Shield, XCircle } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { RoleBadge } from '@/components/ui/Badges';
import { PERMISSION_CATALOG, getBuiltinTierPermissions } from '@/config/permissionCatalog';
import type {
  BootstrapConfigInfo,
  MemberProfile,
  MemberStatus,
  SuperAdminSuccessionRecord,
  UserRole,
} from '@/types/domain';

interface RolesGovernanceTabProps {
  members: MemberProfile[];
  currentUid: string;
  isSuperAdmin: boolean;
  bootstrapInfo: BootstrapConfigInfo | null;
  successionRecord: SuperAdminSuccessionRecord | null;
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

export const RolesGovernanceTab: React.FC<RolesGovernanceTabProps> = ({
  members,
  currentUid,
  isSuperAdmin,
  bootstrapInfo,
  successionRecord,
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const [incomingUid, setIncomingUid] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [demoteOutgoingTo, setDemoteOutgoingTo] = useState<'secretary' | 'member' | 'keep'>('secretary');
  const [previewTier, setPreviewTier] = useState<UserRole>('secretary');

  const BUILTIN_TIER_SUMMARY: Record<UserRole, { summary: string; custodyNote: string }> = {
    super_admin: {
      summary: 'System security authority for institutional custody, custom roles, workflow/website publishing, backups, exports, and verified succession.',
      custodyNote: 'Designation-independent authority locked by Firestore Rules; transfers only via verified two-step nomination to any eligible member.',
    },
    secretary: {
      summary: 'Separate serving Secretary operational tier: onboarding, directory management, tasks, submission reviews, events, notices, and configurable credit caps.',
      custodyNote: 'Independently configurable with Secretary limits or custom role grants; never overwrites or locks Super Admin custody.',
    },
    member: {
      summary: 'Standard society contributor authority: view events/directory, participate in tasks & competitions, and edit own profile display details.',
      custodyNote: 'Cannot elevate privileges or read private peer contact records; may hold delegated custom roles or task-specific reviewer/leader scope.',
    },
  };

  const activePending = Boolean(
    successionRecord &&
      successionRecord.status === 'pending_acceptance' &&
      successionRecord.expiresAtMs > Date.now(),
  );
  const isIncomingNominee = Boolean(activePending && successionRecord?.incomingUid === currentUid);

  const handleRoleChange = async (targetUid: string, role: UserRole, status: MemberStatus) => {
    onActionStart();
    try {
      await backendApi.assignMemberRole({ targetUid, role, status });
      onSuccess('Member role and membership status updated cleanly.');
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Role update failed.');
    } finally {
      onActionEnd();
    }
  };

  return (
    <div className="space-y-6">
      {isIncomingNominee && successionRecord && (
        <div className="rounded-2xl border-2 border-navy-800 bg-beige-100 p-6 space-y-3 shadow-sm">
          <div className="flex items-center gap-2 text-navy-900">
            <Shield className="h-5 w-5" />
            <h2 className="font-serif text-xl font-bold">
              Pending Super Admin Custody Invitation
            </h2>
          </div>
          <p className="text-xs text-slate-700">
            You have been nominated as incoming institutional Super Admin. Accepting requires a
            verified email and atomically transfers bootstrap custody to your account (expires{' '}
            {new Date(successionRecord.expiresAtMs).toLocaleString('en-IN')}).
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                onActionStart();
                try {
                  await backendApi.acceptSuperAdminSuccession();
                  onSuccess('Super Admin custody accepted and transferred atomically.');
                } catch (e) {
                  onError(e instanceof Error ? e.message : 'Acceptance failed.');
                } finally {
                  onActionEnd();
                }
              }}
              className="btn-primary text-xs"
            >
              <CheckCircle2 className="h-4 w-4" />
              Verify &amp; Accept Super Admin Custody
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                onActionStart();
                try {
                  await backendApi.cancelSuperAdminSuccession();
                  onSuccess('Succession nomination declined.');
                } catch (e) {
                  onError(e instanceof Error ? e.message : 'Decline failed.');
                } finally {
                  onActionEnd();
                }
              }}
              className="btn-secondary text-xs text-rose-700"
            >
              <XCircle className="h-4 w-4" />
              Decline Nomination
            </button>
          </div>
        </div>
      )}

      {isSuperAdmin && (
        <>
          <div className="portal-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                  <Eye className="h-5 w-5 text-navy-800" />
                  Built-In Security Tier Descriptions &amp; Effective Permissions
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Preview exact permissions enforced for each base security tier independently of member display designations.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-beige-300 bg-beige-50 p-1 text-xs">
                {(['super_admin', 'secretary', 'member'] as UserRole[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPreviewTier(t)}
                    className={`rounded-lg px-3 py-1 font-semibold transition ${
                      previewTier === t ? 'bg-navy-900 text-white' : 'text-navy-800 hover:bg-white'
                    }`}
                  >
                    {t === 'super_admin' ? 'Super Admin' : t === 'secretary' ? 'Secretary' : 'Member'}
                  </button>
                ))}
              </div>
            </div>
            <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 text-xs space-y-2.5">
              <p className="font-semibold text-navy-900">{BUILTIN_TIER_SUMMARY[previewTier].summary}</p>
              <p className="text-[11px] text-slate-600">{BUILTIN_TIER_SUMMARY[previewTier].custodyNote}</p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {PERMISSION_CATALOG.filter((p) => getBuiltinTierPermissions(previewTier)[p.key]).map((p) => (
                  <span
                    key={p.key}
                    className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-900"
                    title={p.description}
                  >
                    {p.label}
                  </span>
                ))}
                {PERMISSION_CATALOG.every((p) => !getBuiltinTierPermissions(previewTier)[p.key]) && (
                  <span className="text-[11px] italic text-slate-500">
                    Baseline contributor tier has zero administrative privileges unless assigned an active custom role.
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="portal-card p-6 overflow-x-auto">
            <h2 className="font-serif text-xl font-bold text-navy-900 mb-4">
              Appoint Secretaries &amp; Manage Access
            </h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-beige-200 uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-4">Member &amp; Designation</th>
                  <th className="py-2.5 pr-4">System Authority</th>
                  <th className="py-2.5 pr-4">Assign Authority</th>
                  <th className="py-2.5">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige-100">
                {members.map((m) => (
                  <tr key={m.uid}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-navy-900">{m.name}</p>
                      <p className="text-[11px] text-navy-700">
                        Designation: <span className="font-medium">{m.designation}</span>
                      </p>
                      <p className="text-slate-500">{m.email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <RoleBadge role={m.role} />
                    </td>
                    <td className="py-3 pr-4">
                      <select
                        disabled={busy || m.uid === currentUid}
                        value={m.role}
                        onChange={(e) =>
                          void handleRoleChange(m.uid, e.target.value as UserRole, m.status)
                        }
                        className="input-field py-1.5 w-40 text-xs"
                      >
                        <option value="member">Member</option>
                        <option value="secretary">Secretary</option>
                        <option value="super_admin">Super Admin</option>
                      </select>
                    </td>
                    <td className="py-3">
                      <select
                        disabled={busy || m.uid === currentUid}
                        value={m.status}
                        onChange={(e) =>
                          void handleRoleChange(m.uid, m.role, e.target.value as MemberStatus)
                        }
                        className="input-field py-1.5 w-32 text-xs"
                      >
                        <option value="active">Active</option>
                        <option value="suspended">Suspended</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="portal-card-warm p-6 space-y-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Two-Step Super Admin Custody &amp; Succession
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Rule-enforced handover: nominate any eligible, active, email-verified member —
                regardless of institutional designation (Secretary, Assistant Secretary, Core Member,
                Editor, etc.). Custody transfers only after the nominee verifies their email and clicks
                Accept.
              </p>
              {bootstrapInfo?.superAdminEmail && (
                <p className="mt-2 rounded-lg border border-beige-300 bg-white px-3 py-2 text-xs text-navy-900">
                  Primary Institutional Owner:{' '}
                  <span className="font-mono font-semibold">{bootstrapInfo.superAdminEmail}</span>
                  {bootstrapInfo.claimedByUid ? ' (Verified & Locked)' : ' (Awaiting First Sign-In)'}
                </p>
              )}
            </div>

            {activePending && successionRecord ? (
              <div className="rounded-xl border border-amber-300 bg-white p-4 text-xs space-y-2">
                <p className="font-bold text-navy-900">
                  Active Nomination Pending Acceptance: {successionRecord.incomingEmail}
                </p>
                <p className="text-slate-600">
                  Outgoing Transition: <span className="font-mono">{successionRecord.demoteOutgoingTo}</span> •
                  Expires {new Date(successionRecord.expiresAtMs).toLocaleString('en-IN')}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    onActionStart();
                    try {
                      await backendApi.cancelSuperAdminSuccession();
                      onSuccess('Pending succession nomination cancelled.');
                    } catch (e) {
                      onError(e instanceof Error ? e.message : 'Failed to cancel nomination.');
                    } finally {
                      onActionEnd();
                    }
                  }}
                  className="btn-secondary py-1.5 px-3 text-xs text-rose-700"
                >
                  Cancel Nomination
                </button>
              </div>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  onActionStart();
                  try {
                    await backendApi.nominateSuperAdminSuccession({
                      incomingUid,
                      confirmEmail,
                      demoteOutgoingTo,
                    });
                    onSuccess(
                      'Succession nomination created. Ask the incoming successor to accept inside Admin Studio.',
                    );
                    setIncomingUid('');
                    setConfirmEmail('');
                  } catch (e2) {
                    onError(e2 instanceof Error ? e2.message : 'Nomination failed.');
                  } finally {
                    onActionEnd();
                  }
                }}
                className="grid grid-cols-1 sm:grid-cols-3 gap-4"
              >
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">
                    Incoming Active Member
                  </label>
                  <select
                    required
                    value={incomingUid}
                    onChange={(e) => setIncomingUid(e.target.value)}
                    className="input-field mt-1 text-xs"
                  >
                    <option value="">Select active account...</option>
                    {members
                      .filter((m) => m.status === 'active' && m.uid !== currentUid)
                      .map((m) => (
                        <option key={m.uid} value={m.uid}>
                          {m.name} — {m.designation} ({m.email})
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">
                    Confirm Incoming Email
                  </label>
                  <input
                    required
                    type="email"
                    value={confirmEmail}
                    onChange={(e) => setConfirmEmail(e.target.value)}
                    placeholder="Exact email of nominee"
                    className="input-field mt-1 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">
                    Outgoing Account After Acceptance
                  </label>
                  <select
                    value={demoteOutgoingTo}
                    onChange={(e) =>
                      setDemoteOutgoingTo(e.target.value as 'secretary' | 'member' | 'keep')
                    }
                    className="input-field mt-1 text-xs"
                  >
                    <option value="secretary">Step Down to Secretary (Revokes Admin)</option>
                    <option value="member">Step Down to Member</option>
                    <option value="keep">Remain Co-Super Admin</option>
                  </select>
                </div>
                <div className="sm:col-span-3 flex justify-end">
                  <button type="submit" disabled={busy} className="btn-primary text-xs">
                    <Shield className="h-4 w-4" />
                    {busy ? 'Nominating...' : 'Nominate Incoming Super Admin'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </>
      )}
    </div>
  );
};
