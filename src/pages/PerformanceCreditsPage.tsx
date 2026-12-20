import React, { useMemo, useState } from 'react';
import { Award, PlusCircle, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import { StatCard } from '@/components/ui/Badges';
import { computeMemberTaskMetrics } from '@/services/db/tasks.repo';

export const PerformanceCreditsPage: React.FC = () => {
  const { profile, effectiveRole } = useAuth();
  const {
    members,
    tasks,
    scopedCreditTransactions: creditTransactions,
    creditPolicy,
    selectedSession,
    selectedSessionId,
    isViewingHistoricalSession,
    hasPermission,
  } = usePortalData();
  const isStaff = hasPermission('credits.award');

  const mySessionCredits = creditTransactions
    .filter((tx) => tx.memberUid === (profile?.uid || ''))
    .reduce((sum, tx) => sum + tx.amount, 0);
  const myTaskMetrics = useMemo(
    () => computeMemberTaskMetrics(tasks, profile?.uid || ''),
    [tasks, profile?.uid],
  );

  const [memberUid, setMemberUid] = useState('');
  const [txType, setTxType] = useState<'admin_bonus' | 'admin_deduction' | 'event_contribution'>(
    'admin_bonus',
  );
  const [amount, setAmount] = useState(10);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      await backendApi.adjustMemberCredits({
        memberUid,
        type: txType,
        amount,
        reason,
      });
      setReason('');
      setSuccess('Verified credit transaction recorded permanently.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to adjust credits.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-navy-900">Performance &amp; Credits</h1>
        <p className="text-sm text-slate-600">
          Verified contribution metrics and immutable credit transaction history.
        </p>
      </div>

      {/* Personal Stats Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="My Lifetime Credits"
          value={profile?.stats.totalCredits ?? 0}
          sublabel={
            selectedSession && selectedSessionId !== 'all'
              ? `${mySessionCredits} cr in ${selectedSession.label}`
              : 'Preserved across all academic sessions'
          }
          icon={<Award className="h-5 w-5" />}
          accent="beige"
        />
        <StatCard
          label="Completed Tasks"
          value={myTaskMetrics.completedTasks}
          sublabel={`${myTaskMetrics.completionRate}% of visible assignments`}
          icon={<Award className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Pending Tasks"
          value={myTaskMetrics.pendingTasks}
          sublabel="Assignments in the current task view"
          icon={<Award className="h-5 w-5" />}
          accent="navy"
        />
        <StatCard
          label="Achievements"
          value={profile?.achievements.length ?? 0}
          icon={<Award className="h-5 w-5" />}
          accent="amber"
        />
      </div>

      {/* Staff Credit Adjustment Panel */}
      {isStaff && !isViewingHistoricalSession && (
        <form onSubmit={handleAdjust} className="portal-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Authorised Credit Adjustment
              </h2>
              <p className="text-xs text-slate-500">
                {effectiveRole === 'secretary'
                  ? `Secretaries may award bonuses or event credits up to ${creditPolicy.secretaryMaxAwardPerAction} credits per transaction.`
                  : 'Super Admins may issue bonuses, event credits, or deductions.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-800">
              <ShieldAlert className="h-3.5 w-3.5" />
              Server-Validated Ledger
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {success}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select
              required
              value={memberUid}
              onChange={(e) => setMemberUid(e.target.value)}
              className="input-field"
            >
              <option value="">Select Member...</option>
              {members
                .filter((m) => m.status === 'active')
                .map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.name} ({m.stats.totalCredits} cr)
                  </option>
                ))}
            </select>

            <select
              value={txType}
              onChange={(e) =>
                setTxType(
                  e.target.value as 'admin_bonus' | 'admin_deduction' | 'event_contribution',
                )
              }
              className="input-field"
            >
              <option value="admin_bonus">Bonus Award</option>
              <option value="event_contribution">Event Contribution</option>
              {effectiveRole === 'super_admin' && (
                <option value="admin_deduction">Credit Deduction</option>
              )}
            </select>

            <input
              type="number"
              min={1}
              max={
                effectiveRole === 'secretary'
                  ? creditPolicy.secretaryMaxAwardPerAction
                  : 1000
              }
              required
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              className="input-field"
              placeholder="Credits"
            />

            <button type="submit" disabled={busy} className="btn-primary">
              <PlusCircle className="h-4 w-4" />
              {busy ? 'Recording...' : 'Record Transaction'}
            </button>
          </div>

          <input
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="input-field"
            placeholder="Reason for credit adjustment (recorded permanently in ledger & audit logs)"
          />
        </form>
      )}

      {/* Immutable Ledger Table */}
      <div className="portal-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Credit Transaction Ledger
            {selectedSession ? ` — ${selectedSession.label}` : ''}
          </h2>
          <span className="text-xs text-slate-500">
            Showing {creditTransactions.length} verified ledger{' '}
            {creditTransactions.length === 1 ? 'entry' : 'entries'}
          </span>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-beige-200 text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 pr-4">Date</th>
                {isStaff && <th className="py-2.5 pr-4">Member</th>}
                <th className="py-2.5 pr-4">Session</th>
                <th className="py-2.5 pr-4">Type</th>
                <th className="py-2.5 pr-4">Reason</th>
                <th className="py-2.5 text-right">Credits</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-100">
              {creditTransactions.map((tx) => {
                const member = members.find((m) => m.uid === tx.memberUid);
                return (
                  <tr key={tx.id}>
                    <td className="py-3 pr-4 font-mono text-slate-500">
                      {new Date(tx.createdAt).toLocaleString('en-IN')}
                    </td>
                    {isStaff && (
                      <td className="py-3 pr-4 font-semibold text-navy-900">
                        {tx.memberName || member?.name || tx.memberUid}
                      </td>
                    )}
                    <td className="py-3 pr-4 text-xs text-slate-600">
                      {tx.sessionLabel || tx.sessionId || 'Baseline'}
                    </td>
                    <td className="py-3 pr-4 uppercase font-semibold text-navy-700">
                      {tx.type.replace('_', ' ')}
                    </td>
                    <td className="py-3 pr-4 text-slate-700">{tx.reason}</td>
                    <td
                      className={`py-3 text-right font-mono font-bold ${
                        tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                    </td>
                  </tr>
                );
              })}
              {creditTransactions.length === 0 && (
                <tr>
                  <td colSpan={isStaff ? 6 : 5} className="py-6 text-center text-slate-500">
                    No credit transactions recorded for this session scope yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
