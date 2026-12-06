import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ClipboardCheck, Lock, ShieldCheck } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { createDefaultHandoverChecklist } from '@/config/continuityEngine';
import { ConfirmActionModal } from '@/components/admin/ConfirmActionModal';
import type {
  AcademicSession,
  BackupRecord,
  BootstrapConfigInfo,
  HandoverChecklistItem,
  HandoverRecord,
  InstitutionalAssetRecord,
  MemberProfile,
  SuperAdminSuccessionRecord,
} from '@/types/domain';

interface HandoverCentrePanelProps {
  isSuperAdmin: boolean;
  busy: boolean;
  activeSession: AcademicSession | null;
  sessions: AcademicSession[];
  members: MemberProfile[];
  bootstrapInfo: BootstrapConfigInfo | null;
  successionRecord: SuperAdminSuccessionRecord | null;
  backupRecords: BackupRecord[];
  assetRecords: InstitutionalAssetRecord[];
  handoverRecords: HandoverRecord[];
  unpublishedWebsiteChanges: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
  onNavigateSection: (section: 'overview' | 'branding' | 'members' | 'sessions' | 'events' | 'workflows' | 'website' | 'system') => void;
  onJumpSubTab: (subTab: string) => void;
}

export const HandoverCentrePanel: React.FC<HandoverCentrePanelProps> = ({
  isSuperAdmin,
  busy,
  activeSession,
  sessions,
  members,
  bootstrapInfo,
  successionRecord,
  backupRecords,
  assetRecords,
  handoverRecords,
  unpublishedWebsiteChanges,
  runAction,
  onNavigateSection,
  onJumpSubTab,
}) => {
  const sessionId = activeSession?.id || sessions[0]?.id || 'current';
  const sessionLabel = activeSession?.label || 'Current Academic Session';
  const existingRecord = handoverRecords.find((h) => h.sessionId === sessionId);

  const defaultChecklist = useMemo(
    () =>
      createDefaultHandoverChecklist({
        bootstrapLocked: Boolean(bootstrapInfo?.bootstrapLocked),
        hasActiveSession: Boolean(activeSession),
        latestBackupRecord: backupRecords[0] || null,
        hasAssets: assetRecords.length > 0,
        unpublishedWebsiteChanges,
        rolloverCompleted: sessions.some((s) => s.status === 'archived'),
        successionCompleted: successionRecord?.status === 'completed',
      }),
    [bootstrapInfo, activeSession, backupRecords, assetRecords.length, unpublishedWebsiteChanges, sessions, successionRecord],
  );

  const [checklist, setChecklist] = useState<HandoverChecklistItem[]>(
    existingRecord?.checklist?.length ? existingRecord.checklist : defaultChecklist,
  );
  const [incomingUid, setIncomingUid] = useState(existingRecord?.incomingUid || successionRecord?.incomingUid || '');
  const [notes, setNotes] = useState(existingRecord?.notes || '');
  const [confirmCompleteOpen, setConfirmCompleteOpen] = useState(false);

  const isCompleted = existingRecord?.status === 'completed';
  const completedSteps = checklist.filter((c) => c.completed).length;

  const toggleItem = (id: string) => {
    if (isCompleted) return;
    setChecklist((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              completed: !item.completed,
              completedAt: !item.completed ? new Date().toISOString() : undefined,
            }
          : item,
      ),
    );
  };

  const handleSave = (markCompleted: boolean) => {
    setConfirmCompleteOpen(false);
    const incomingMember = members.find((m) => m.uid === incomingUid);
    void runAction(async () => {
      const res = await backendApi.saveHandoverRecord({
        id: existingRecord?.id || `handover_${sessionId}`,
        sessionId,
        sessionLabel,
        incomingUid: incomingMember?.uid || incomingUid || undefined,
        incomingEmail: incomingMember?.email || successionRecord?.incomingEmail || undefined,
        checklist,
        verifiedBackupId: backupRecords[0]?.id,
        verifiedBackupAt: backupRecords[0]?.createdAt,
        assetRegisterReviewedAt: assetRecords.length > 0 ? new Date().toISOString() : undefined,
        websiteReviewedAt: !unpublishedWebsiteChanges ? new Date().toISOString() : undefined,
        rolloverCompleted: checklist.find((c) => c.id === 'session_rollover_done')?.completed,
        successionCompleted:
          successionRecord?.status === 'completed' ||
          checklist.find((c) => c.id === 'authority_transfer')?.completed,
        notes,
        markCompleted,
      });
      return res.status === 'completed'
        ? `Annual handover record (${res.id}) finalized cleanly.`
        : `Saved handover checklist progress (${res.id}).`;
    });
  };

  return (
    <div className="space-y-5">
      <div className="portal-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <ClipboardCheck className="h-5 w-5 text-navy-800" />
              Annual Handover Centre — {sessionLabel}
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              Coordinates session archival, backup verification, website/publication checks, asset review, and optional two-step Super Admin succession.
            </p>
          </div>
          <span className="rounded-full border border-navy-200 bg-navy-50 px-3 py-1 text-xs font-bold text-navy-900">
            {completedSteps} / {checklist.length} Steps Ready
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <button
            type="button"
            onClick={() => onNavigateSection('sessions')}
            className="rounded-xl border border-beige-300 bg-beige-50/70 p-3.5 text-left hover:bg-beige-100 transition space-y-1"
          >
            <p className="font-bold text-navy-900 flex items-center justify-between">
              1. Academic Session Rollover <ArrowRight className="h-3.5 w-3.5" />
            </p>
            <p className="text-[11px] text-slate-600">
              Executes independently under Academic Sessions (archives old term &amp; snapshots office bearers).
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('members')}
            className="rounded-xl border border-beige-300 bg-beige-50/70 p-3.5 text-left hover:bg-beige-100 transition space-y-1"
          >
            <p className="font-bold text-navy-900 flex items-center justify-between">
              2. Verified Custody Succession <ArrowRight className="h-3.5 w-3.5" />
            </p>
            <p className="text-[11px] text-slate-600">
              Executes independently via existing two-step verified nomination &amp; acceptance.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onJumpSubTab('assets')}
            className="rounded-xl border border-beige-300 bg-beige-50/70 p-3.5 text-left hover:bg-beige-100 transition space-y-1"
          >
            <p className="font-bold text-navy-900 flex items-center justify-between">
              3. Institutional Asset Register <ArrowRight className="h-3.5 w-3.5" />
            </p>
            <p className="text-[11px] text-slate-600">
              Confirm domains, registrar, hosting, Git repo, and official contacts before closing handover.
            </p>
          </button>
        </div>

        {!isSuperAdmin ? (
          <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 text-xs text-slate-600 flex items-center gap-2">
            <Lock className="h-4 w-4 text-slate-500" />
            Saving or completing official Annual Handover records requires active Super Admin custody.
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              {checklist.map((item) => (
                <div
                  key={item.id}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border p-3 ${
                    item.completed ? 'border-emerald-200 bg-emerald-50/50' : 'border-beige-200 bg-white'
                  }`}
                >
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={isCompleted}
                      checked={item.completed}
                      onChange={() => toggleItem(item.id)}
                      className="mt-1"
                    />
                    <div>
                      <p className="font-semibold text-navy-900">
                        <span className="uppercase text-[10px] font-bold text-slate-500 mr-1.5">
                          [{item.category}]
                        </span>
                        {item.label}
                      </p>
                      <p className="text-[11px] text-slate-600">{item.description}</p>
                    </div>
                  </label>
                  {item.linkedSection && (
                    <button
                      type="button"
                      onClick={() => {
                        if (item.linkedSection === 'system') {
                          onJumpSubTab(item.id === 'backup_verified' ? 'backup' : 'assets');
                        } else {
                          onNavigateSection(item.linkedSection as 'overview' | 'branding' | 'members' | 'sessions' | 'events' | 'workflows' | 'website' | 'system');
                        }
                      }}
                      className="text-[11px] font-semibold text-navy-800 underline shrink-0 self-start sm:self-center"
                    >
                      Open Step
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Incoming Secretary / Successor Candidate (Optional)
                </label>
                <select
                  disabled={isCompleted}
                  value={incomingUid}
                  onChange={(e) => setIncomingUid(e.target.value)}
                  className="input-field"
                >
                  <option value="">Select active member (optional)</option>
                  {members
                    .filter((m) => m.status === 'active')
                    .map((m) => (
                      <option key={m.uid} value={m.uid}>
                        {m.name} ({m.email}) — {m.role}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                  Handover Summary Notes
                </label>
                <input
                  disabled={isCompleted}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Verification details, pending external renewals, or handover remarks"
                  className="input-field"
                />
              </div>
            </div>

            {isCompleted ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900 font-semibold flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                Handover Record for {sessionLabel} was completed on{' '}
                {existingRecord?.completedAt ? new Date(existingRecord.completedAt).toLocaleString('en-IN') : ''} and is now immutable.
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSave(false)}
                  className="btn-secondary text-xs"
                >
                  Save Handover Progress
                </button>
                <button
                  type="button"
                  disabled={busy || !backupRecords[0]}
                  onClick={() => setConfirmCompleteOpen(true)}
                  className="btn-primary text-xs"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Finalize Handover Record
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {handoverRecords.length > 0 && (
        <div className="portal-card p-6 space-y-3">
          <h4 className="font-serif text-lg font-bold text-navy-900">
            Recorded Handover History ({handoverRecords.length})
          </h4>
          <div className="divide-y divide-beige-100 text-xs">
            {handoverRecords.map((rec) => (
              <div key={rec.id} className="py-2.5 flex items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-navy-900">
                    {rec.sessionLabel} ({rec.id})
                  </p>
                  <p className="text-slate-600">
                    Outgoing: {rec.outgoingEmail || rec.outgoingUid}
                    {rec.incomingEmail ? ` • Incoming: ${rec.incomingEmail}` : ''}
                    {rec.verifiedBackupId ? ` • Backup: ${rec.verifiedBackupId}` : ''}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    rec.status === 'completed'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                  }`}
                >
                  {rec.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={confirmCompleteOpen}
        title="Finalize Annual Handover Record?"
        description="Completing this record locks the handover documentation snapshot for the academic session. Session rollover and custody succession remain safe and independently controlled."
        confirmLabel="Finalize Handover Record"
        tone="navy"
        busy={busy}
        onCancel={() => setConfirmCompleteOpen(false)}
        onConfirm={() => handleSave(true)}
      />
    </div>
  );
};
