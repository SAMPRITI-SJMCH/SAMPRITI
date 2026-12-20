import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, FileText, Lock, Plus, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_REPORT_CONFIG } from '@/config/defaultPortalConfig';
import { subscribeInstitutionalReports } from '@/services/db/contributions.repo';
import {
  decideInstitutionalReportApprovalSpark,
  saveInstitutionalReportDraftSpark,
} from '@/services/functions/stage5d3bApi';
import {
  REPORT_TYPE_CATALOG,
  buildReportSections,
} from '@/utils/contributionEngine';
import { exportInstitutionalReportPdf } from '@/utils/reportDocumentExport';
import { formatFriendlyError } from '@/utils/errorMessages';
import type { InstitutionalReportRecord, InstitutionalReportType } from '@/types/domain';

export const ReportsPage: React.FC = () => {
  const { gateState, profile, effectiveRole } = useAuth();
  const { config } = useConfiguration();
  const {
    members,
    projects,
    tasks,
    submissions,
    meetings,
    meetingsMeta,
    meetingResolutions,
    meetingActionItems,
    events,
    publications,
    creditTransactions,
    announcements,
    announcementAcknowledgements,
    teams,
    backupRecords,
    activeSession,
    hasPermission,
  } = usePortalData();

  const uid = profile?.uid || '';
  const rCfg = config.reportConfig || DEFAULT_REPORT_CONFIG;
  const canManageReports =
    hasPermission('reports.institutional') ||
    hasPermission('reports.approve') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'secretary';
  const canApprove = hasPermission('reports.approve') || effectiveRole === 'super_admin' || effectiveRole === 'secretary';

  const [reports, setReports] = useState<InstitutionalReportRecord[]>([]);
  const [selectedType, setSelectedType] = useState<InstitutionalReportType>('weekly_briefing');
  const [selectedReportId, setSelectedReportId] = useState('');
  const selectedReport = reports.find((report) => report.id === selectedReportId);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (gateState !== 'authenticated' || !uid) return;
    return subscribeInstitutionalReports(
      { uid, canManageAll: canManageReports },
      setReports,
      () => setReports([]),
    );
  }, [gateState, uid, canManageReports]);

  if (gateState !== 'authenticated') return null;

  if (!canManageReports && reports.length === 0) {
    return (
      <div className="portal-card p-8 max-w-2xl mx-auto text-center space-y-3">
        <Lock className="h-8 w-8 mx-auto text-navy-800" />
        <h1 className="font-serif text-2xl font-bold text-navy-900">Report Centre Restricted</h1>
        <p className="text-sm text-slate-600">
          Preparing institutional reports requires <code>reports.institutional</code> or Secretary / Super Admin authority.
        </p>
      </div>
    );
  }

  const handleGenerateDraft = async () => {
    const meta = REPORT_TYPE_CATALOG.find((r) => r.type === selectedType)!;
    setBusy(true);
    setBanner(null);
    try {
      const { sections, dataCompletenessNote } = buildReportSections({
        reportType: selectedType,
        sessionLabel: activeSession?.label || 'Current Session',
        members,
        projects,
        tasks,
        submissions,
        meetings,
        resolutions: meetingResolutions,
        actionItems: meetingActionItems,
        events,
        publications,
        claims: [],
        creditTransactions,
        announcements,
        acknowledgements: announcementAcknowledgements,
        teams,
        backupCount: backupRecords.length,
        hasMoreMeetings: meetingsMeta.hasMore,
      });
      await saveInstitutionalReportDraftSpark({
        reportType: selectedType,
        title: `${meta.label} (${activeSession?.label || 'Current'})`,
        sessionId: activeSession?.id,
        sessionLabel: activeSession?.label,
        visibility: 'all_members',
        approvalMode: rCfg.defaultApprovalMode,
        sections,
        dataCompletenessNote,
        actorName: profile?.name || 'Officer',
      });
      setBanner({ type: 'ok', text: `Generated draft: ${meta.label}.` });
    } catch (err) {
      setBanner({ type: 'err', text: formatFriendlyError(err, 'Unable to generate report draft.').friendlyMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleApproveSlot = async (report: InstitutionalReportRecord, slotId: string) => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await decideInstitutionalReportApprovalSpark({
        reportId: report.id,
        slotId,
        decision: 'approved',
        actorName: profile?.name || 'Officer',
      });
      setBanner({
        type: 'ok',
        text: res.finalized
          ? 'All approval slots signed. Report finalized into an immutable snapshot.'
          : 'Approval slot recorded.',
      });
    } catch (err) {
      setBanner({ type: 'err', text: formatFriendlyError(err, 'Unable to record approval.').friendlyMessage });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700">
            Institutional Archive &amp; Governance
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900 flex items-center gap-2">
            <FileText className="h-7 w-7 text-navy-800" />
            Central Report Centre
          </h1>
          <p className="text-sm text-slate-600">
            Generate, preview, approve, and export all 11 official SAMPRITI institutional report types locally as A4 PDF without Firebase Storage or paid AI services.
          </p>
        </div>
        {canManageReports && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as InstitutionalReportType)}
              className="input-field text-xs max-w-xs"
            >
              {REPORT_TYPE_CATALOG.map((r) => (
                <option key={r.type} value={r.type}>{r.label}</option>
              ))}
            </select>
            <button type="button" disabled={busy} onClick={() => void handleGenerateDraft()} className="btn-primary text-xs">
              <Plus className="h-3.5 w-3.5" /> Generate Draft
            </button>
          </div>
        )}
      </div>

      {banner && (
        <div className={`rounded-xl border px-4 py-3 text-xs ${banner.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {banner.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
        <div className="lg:col-span-5 portal-card p-5 space-y-3">
          <h2 className="font-serif text-xl font-bold text-navy-900">Saved &amp; Finalized Reports ({reports.length})</h2>
          {reports.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No institutional reports generated yet.</p>
          ) : (
            <div className="divide-y divide-beige-100">
              {reports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedReportId(r.id)}
                  className={`w-full text-left py-3 px-2 rounded-lg transition ${selectedReport?.id === r.id ? 'bg-beige-100' : 'hover:bg-beige-50'}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-navy-800">{r.referenceNumber}</span>
                    <span className="rounded-full bg-white border border-beige-200 px-2 py-0.5 text-[10px] font-bold uppercase">
                      {r.status}
                    </span>
                  </div>
                  <p className="font-bold text-navy-900 mt-1">{r.title}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 portal-card p-6 space-y-4">
          {selectedReport ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-xl font-bold text-navy-900">{selectedReport.title}</h2>
                  <p className="text-[11px] text-slate-500">
                    {selectedReport.referenceNumber} • v{selectedReport.currentVersion} • {selectedReport.dataCompletenessNote}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => exportInstitutionalReportPdf({ report: selectedReport, config: rCfg })}
                  className="btn-primary text-xs"
                >
                  <Download className="h-3.5 w-3.5" /> Export A4 PDF
                </button>
              </div>

              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-2">
                <p className="font-bold text-navy-900 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-navy-700" />
                  Approval Slots ({selectedReport.approvalMode})
                </p>
                {selectedReport.approvalSlots.map((slot) => (
                  <div key={slot.slotId} className="flex items-center justify-between gap-2">
                    <span>{slot.label}: <strong>{slot.status}</strong> {slot.actorName ? `(${slot.actorName})` : ''}</span>
                    {canApprove && selectedReport.approvalPolicyVersion === 1
                      && selectedReport.createdByUid !== uid
                      && ['draft', 'under_review'].includes(selectedReport.status)
                      && !selectedReport.approvalSlots.some((vote) => vote.status === 'approved' && vote.actorUid === uid)
                      && slot.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleApproveSlot(selectedReport, slot.slotId)}
                        className="btn-secondary text-[11px]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Sign Slot
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                {selectedReport.sections.filter((s) => s.visible).map((s) => (
                  <div key={s.id} className="rounded-xl border border-beige-200 p-3">
                    <p className="font-bold text-navy-900">
                      {s.title} <span className="text-[10px] font-normal text-slate-500">[{s.kind}]</span>
                    </p>
                    <p className="whitespace-pre-line text-slate-700 mt-1">{s.body}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-slate-500 py-12 text-center">Select a report on the left to preview, approve, or export as A4 PDF.</p>
          )}
        </div>
      </div>
    </div>
  );
};
