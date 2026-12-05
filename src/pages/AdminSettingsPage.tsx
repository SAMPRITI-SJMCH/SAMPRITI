import React, { useEffect, useState } from 'react';
import { Shield, Sliders, FileClock, Save } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import { RoleBadge } from '@/components/ui/Badges';
import type { MemberStatus, UserRole } from '@/types/domain';

export const AdminSettingsPage: React.FC = () => {
  const { effectiveRole, identity } = useAuth();
  const { members, creditPolicy, portalConfig, auditLogs, bootstrapInfo } = usePortalData();
  const isSuperAdmin = effectiveRole === 'super_admin';

  const [tab, setTab] = useState<'roles' | 'policy' | 'audit'>(isSuperAdmin ? 'roles' : 'policy');
  const [secretaryMax, setSecretaryMax] = useState(creditPolicy.secretaryMaxAwardPerAction);
  const [reminderHours, setReminderHours] = useState(creditPolicy.deadlineReminderHoursBefore);
  const [lowCr, setLowCr] = useState(creditPolicy.defaultLowPriorityCredits);
  const [medCr, setMedCr] = useState(creditPolicy.defaultMediumPriorityCredits);
  const [highCr, setHighCr] = useState(creditPolicy.defaultHighPriorityCredits);
  const [urgentCr, setUrgentCr] = useState(creditPolicy.defaultUrgentPriorityCredits);
  const [cycle, setCycle] = useState(portalConfig.academicCycle);
  const [registrationMode, setRegistrationMode] = useState<'invite_only' | 'open'>(
    portalConfig.registrationMode || 'invite_only',
  );
  const [allowSelfEdit, setAllowSelfEdit] = useState(portalConfig.allowSelfProfileEdit);

  const [incomingUid, setIncomingUid] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [demoteSelfTo, setDemoteSelfTo] = useState<'keep' | 'secretary' | 'member'>('keep');

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setSecretaryMax(creditPolicy.secretaryMaxAwardPerAction);
    setReminderHours(creditPolicy.deadlineReminderHoursBefore);
    setLowCr(creditPolicy.defaultLowPriorityCredits);
    setMedCr(creditPolicy.defaultMediumPriorityCredits);
    setHighCr(creditPolicy.defaultHighPriorityCredits);
    setUrgentCr(creditPolicy.defaultUrgentPriorityCredits);
    setCycle(portalConfig.academicCycle);
    setRegistrationMode(portalConfig.registrationMode || 'invite_only');
    setAllowSelfEdit(portalConfig.allowSelfProfileEdit);
  }, [creditPolicy, portalConfig]);

  if (effectiveRole === 'member') {
    return (
      <div className="portal-card p-10 text-center text-sm text-rose-700">
        Administrative controls are restricted to Super Admins and Secretaries.
      </div>
    );
  }

  const handleRoleChange = async (
    targetUid: string,
    role: UserRole,
    status: MemberStatus,
  ) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await backendApi.assignMemberRole({ targetUid, role, status });
      setMsg('Member role updated via Firebase Custom Claims.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Role update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      await backendApi.updateSystemSettings({
        creditPolicy: {
          secretaryMaxAwardPerAction: secretaryMax,
          deadlineReminderHoursBefore: reminderHours,
          defaultLowPriorityCredits: lowCr,
          defaultMediumPriorityCredits: medCr,
          defaultHighPriorityCredits: highCr,
          defaultUrgentPriorityCredits: urgentCr,
        },
        portalConfig: {
          academicCycle: cycle,
          registrationMode,
          allowSelfProfileEdit: allowSelfEdit,
        },
      });
      setMsg('System settings saved.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save settings.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-navy-900">
          Administration &amp; Settings
        </h1>
        <p className="text-sm text-slate-600">
          Role governance, credit system rules, portal settings, and immutable audit logs.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab('roles')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === 'roles' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
            }`}
          >
            <Shield className="h-4 w-4" />
            Role Governance
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('policy')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'policy' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
          }`}
        >
          <Sliders className="h-4 w-4" />
          Credit &amp; Portal Policy
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === 'audit' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
            }`}
          >
            <FileClock className="h-4 w-4" />
            Audit Logs ({auditLogs.length})
          </button>
        )}
      </div>

      {err && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {err}
        </div>
      )}
      {msg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
          {msg}
        </div>
      )}

      {tab === 'roles' && isSuperAdmin && (
        <div className="space-y-6">
          <div className="portal-card p-6 overflow-x-auto">
            <h2 className="font-serif text-xl font-bold text-navy-900 mb-4">
              Appoint Secretaries &amp; Manage Access
            </h2>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-beige-200 uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-4">Member</th>
                  <th className="py-2.5 pr-4">Current Role</th>
                  <th className="py-2.5 pr-4">Assign Role</th>
                  <th className="py-2.5">Account Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige-100">
                {members.map((m) => (
                  <tr key={m.uid}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-navy-900">{m.name}</p>
                      <p className="text-slate-500">{m.email}</p>
                    </td>
                    <td className="py-3 pr-4">
                      <RoleBadge role={m.role} />
                    </td>
                    <td className="py-3 pr-4">
                      <select
                        disabled={busy || m.uid === identity?.uid}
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
                        disabled={busy || m.uid === identity?.uid}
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
                Super Admin Succession &amp; Institutional Ownership
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Safely hand over Super Admin privileges to a verified active account. The incoming account is
                promoted and locked to bootstrap settings before any step-down of the current Super Admin.
              </p>
              {bootstrapInfo?.superAdminEmail && (
                <p className="mt-2 rounded-lg border border-beige-300 bg-white px-3 py-2 text-xs text-navy-900">
                  Institutional Bootstrap Lock:{' '}
                  <span className="font-mono font-semibold">{bootstrapInfo.superAdminEmail}</span>
                  {bootstrapInfo.claimedByUid ? ' (Claimed & Locked)' : ' (Unclaimed)'}
                </p>
              )}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setErr(null);
                setMsg(null);
                try {
                  await backendApi.transferSuperAdminSuccession({
                    incomingUid,
                    confirmEmail,
                    demoteSelfTo: demoteSelfTo === 'keep' ? undefined : demoteSelfTo,
                  });
                  setMsg('Super Admin succession completed cleanly.');
                  setIncomingUid('');
                  setConfirmEmail('');
                } catch (e2) {
                  setErr(e2 instanceof Error ? e2.message : 'Succession transfer failed.');
                } finally {
                  setBusy(false);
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
                    .filter((m) => m.status === 'active' && m.uid !== identity?.uid)
                    .map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.name} ({m.email})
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
                  placeholder="Verify exact email address"
                  className="input-field mt-1 text-xs"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Your Role After Transfer
                </label>
                <select
                  value={demoteSelfTo}
                  onChange={(e) => setDemoteSelfTo(e.target.value as 'keep' | 'secretary' | 'member')}
                  className="input-field mt-1 text-xs"
                >
                  <option value="keep">Remain Co-Super Admin</option>
                  <option value="secretary">Step Down to Secretary</option>
                  <option value="member">Step Down to Member</option>
                </select>
              </div>
              <div className="sm:col-span-3 flex justify-end">
                <button type="submit" disabled={busy} className="btn-primary text-xs">
                  <Shield className="h-4 w-4" />
                  {busy ? 'Transferring...' : 'Execute Verified Succession'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {tab === 'policy' && (
        <form onSubmit={handleSaveSettings} className="portal-card p-6 space-y-5">
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Credit &amp; Portal Configuration
          </h2>
          {!isSuperAdmin && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
              Read-only view: Only Super Admins may modify society-wide credit policies.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Secretary Max Credit Award
              </label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={secretaryMax}
                onChange={(e) => setSecretaryMax(Number(e.target.value))}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Deadline Reminder (Hours Before)
              </label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={reminderHours}
                onChange={(e) => setReminderHours(Number(e.target.value))}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Academic Cycle
              </label>
              <input
                disabled={!isSuperAdmin}
                value={cycle}
                onChange={(e) => setCycle(e.target.value)}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Member Registration Mode
              </label>
              <select
                disabled={!isSuperAdmin}
                value={registrationMode}
                onChange={(e) => setRegistrationMode(e.target.value as 'invite_only' | 'open')}
                className="input-field mt-1"
              >
                <option value="invite_only">Invite-Only (Recommended — Requires Pre-Approval)</option>
                <option value="open">Open Cohort Window (Self-Provision Member)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Default Low Priority Credits
              </label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={lowCr}
                onChange={(e) => setLowCr(Number(e.target.value))}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Default Medium Priority Credits
              </label>
              <input
                type="number"
                disabled={!isSuperAdmin}
                value={medCr}
                onChange={(e) => setMedCr(Number(e.target.value))}
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Default High / Urgent Credits
              </label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <input
                  type="number"
                  disabled={!isSuperAdmin}
                  value={highCr}
                  onChange={(e) => setHighCr(Number(e.target.value))}
                  className="input-field"
                  title="High"
                />
                <input
                  type="number"
                  disabled={!isSuperAdmin}
                  value={urgentCr}
                  onChange={(e) => setUrgentCr(Number(e.target.value))}
                  className="input-field"
                  title="Urgent"
                />
              </div>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-navy-800">
            <input
              type="checkbox"
              disabled={!isSuperAdmin}
              checked={allowSelfEdit}
              onChange={(e) => setAllowSelfEdit(e.target.checked)}
            />
            Allow members to update their own bio, designation, and avatar
          </label>

          {isSuperAdmin && (
            <div className="flex justify-end">
              <button type="submit" disabled={busy} className="btn-primary">
                <Save className="h-4 w-4" />
                {busy ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'audit' && isSuperAdmin && (
        <div className="portal-card p-6 overflow-x-auto">
          <h2 className="font-serif text-xl font-bold text-navy-900 mb-4">
            Immutable Security Audit Logs
          </h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-beige-200 uppercase tracking-wider text-slate-500">
                <th className="py-2.5 pr-4">Timestamp</th>
                <th className="py-2.5 pr-4">Actor</th>
                <th className="py-2.5 pr-4">Role</th>
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-4 font-mono text-slate-500">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-navy-900">
                    {log.actorEmail || log.actorUid}
                  </td>
                  <td className="py-2.5 pr-4">
                    <RoleBadge role={log.actorRole} />
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-navy-800">{log.action}</td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-500">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
