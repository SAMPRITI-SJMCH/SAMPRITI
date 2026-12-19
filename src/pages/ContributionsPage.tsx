import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileText,
  Plus,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_CONTRIBUTION_CONFIG, DEFAULT_REPORT_CONFIG } from '@/config/defaultPortalConfig';
import { subscribeContributionClaims } from '@/services/db/contributions.repo';
import {
  reviewContributionClaimSpark,
  revokeContributionClaimSpark,
  saveContributionClaimSpark,
} from '@/services/functions/stage5d3bApi';
import {
  buildMemberPortfolio,
  detectDuplicateClaims,
} from '@/utils/contributionEngine';
import {
  exportInstitutionalReportPdf,
  exportPersonalPortfolioCsv,
} from '@/utils/reportDocumentExport';
import { formatFriendlyError } from '@/utils/errorMessages';
import type { ContributionClaimRecord } from '@/types/domain';

type TabId = 'overview' | 'timeline' | 'claims' | 'review' | 'reports';

export const ContributionsPage: React.FC = () => {
  const { gateState, profile, effectiveRole } = useAuth();
  const { config } = useConfiguration();
  const {
    tasks,
    submissions,
    projects,
    publications,
    events,
    meetings,
    sessions,
    activeSession,
    creditTransactions,
    hasPermission,
  } = usePortalData();

  const uid = profile?.uid || '';
  const cCfg = config.contributionConfig || DEFAULT_CONTRIBUTION_CONFIG;
  const rCfg = config.reportConfig || DEFAULT_REPORT_CONFIG;
  const canReview =
    hasPermission('contributions.review') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'secretary';
  const canCorrect =
    hasPermission('contributions.correct') || effectiveRole === 'super_admin';

  const [tab, setTab] = useState<TabId>('overview');
  const [sessionFilter, setSessionFilter] = useState<string>('all');
  const [claims, setClaims] = useState<ContributionClaimRecord[]>([]);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Claim Modal
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [editingClaim, setEditingClaim] = useState<ContributionClaimRecord | null>(null);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState(cCfg.categories[0]?.id || 'editorial_work');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState('');
  const [responsibility, setResponsibility] = useState('');
  const [outcome, setOutcome] = useState('');
  const [hoursSpent, setHoursSpent] = useState('');
  const [evidenceRaw, setEvidenceRaw] = useState('');
  const [projectId, setProjectId] = useState('');
  const [eventId, setEventId] = useState('');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (gateState !== 'authenticated' || !uid) return;
    return subscribeContributionClaims(
      { uid, canReviewAll: canReview || canCorrect },
      setClaims,
      () => setClaims([]),
    );
  }, [gateState, uid, canReview, canCorrect]);

  const portfolio = useMemo(() => {
    if (!profile) return null;
    return buildMemberPortfolio({
      member: profile,
      sessionFilter,
      tasks,
      submissions,
      projects,
      publications,
      events,
      meetings,
      claims,
      creditTransactions,
    });
  }, [profile, sessionFilter, tasks, submissions, projects, publications, events, meetings, claims, creditTransactions]);

  const duplicateWarnings = useMemo(() => {
    if (!title.trim() || !uid) return [];
    return detectDuplicateClaims({
      candidate: {
        memberUid: uid,
        title,
        description,
        startDate,
        projectId: projectId || undefined,
        eventId: eventId || undefined,
      },
      existingClaims: claims,
      existingTasks: tasks,
      ignoreClaimId: editingClaim?.id,
    });
  }, [title, description, startDate, projectId, eventId, uid, claims, tasks, editingClaim?.id]);

  const openNewClaim = () => {
    setEditingClaim(null);
    setTitle('');
    setDescription('');
    setResponsibility('');
    setOutcome('');
    setHoursSpent('');
    setEvidenceRaw('');
    setProjectId('');
    setEventId('');
    setEndDate('');
    setShowClaimModal(true);
  };

  const handleSaveClaim = async (submitNow: boolean) => {
    if (!title.trim() || !description.trim() || !responsibility.trim()) {
      setBanner({ type: 'err', text: 'Title, description, and responsibility are required.' });
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const cat = cCfg.categories.find((c) => c.id === categoryId);
      const proj = projects.find((p) => p.id === projectId);
      const ev = events.find((e) => e.id === eventId);
      await saveContributionClaimSpark({
        title,
        categoryId,
        categoryLabel: cat?.label || 'Other',
        description,
        startDate,
        endDate: endDate || undefined,
        sessionId: activeSession?.id,
        sessionLabel: activeSession?.label,
        projectId: proj?.id,
        projectTitle: proj?.title,
        eventId: ev?.id,
        eventTitle: ev?.title,
        responsibility,
        outcome: outcome.trim() || 'Completed',
        hoursSpent: hoursSpent ? Number(hoursSpent) : undefined,
        evidenceLinks: evidenceRaw.split(/\n|,/).map((s) => s.trim()).filter(Boolean),
        memberName: profile?.name || 'Member',
        memberDesignation: profile?.designation,
        submitNow,
        duplicateWarnings,
        existing: editingClaim,
      });
      setShowClaimModal(false);
      setBanner({
        type: 'ok',
        text: submitNow ? 'Contribution claim submitted for review.' : 'Contribution claim draft saved.',
      });
    } catch (err) {
      setBanner({ type: 'err', text: formatFriendlyError(err, 'Unable to save contribution claim.').friendlyMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleReview = async (
    claim: ContributionClaimRecord,
    decision: 'approved' | 'rejected' | 'clarification_requested',
  ) => {
    setBusy(true);
    setBanner(null);
    try {
      await reviewContributionClaimSpark({
        claim,
        decision,
        note: reviewNotes[claim.id] || '',
        actorName: profile?.name || 'Reviewer',
      });
      setBanner({ type: 'ok', text: `Claim marked ${decision.replace(/_/g, ' ')}.` });
    } catch (err) {
      setBanner({ type: 'err', text: formatFriendlyError(err, 'Unable to review claim.').friendlyMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (claim: ContributionClaimRecord) => {
    const reason = reviewNotes[claim.id] || '';
    setBusy(true);
    setBanner(null);
    try {
      await revokeContributionClaimSpark({
        claim,
        reason,
        actorName: profile?.name || 'Super Admin',
      });
      setBanner({ type: 'ok', text: 'Approved claim revoked with recorded reason.' });
    } catch (err) {
      setBanner({ type: 'err', text: formatFriendlyError(err, 'Unable to revoke claim.').friendlyMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!portfolio || !profile) return;
    const csv = exportPersonalPortfolioCsv(profile.name, portfolio);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sampriti-portfolio-${sessionFilter}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (!portfolio || !profile) return;
    exportInstitutionalReportPdf({
      isPersonalSelfDownload: true,
      config: rCfg,
      report: {
        id: `self_${uid}`,
        referenceNumber: `SELF/${sessionFilter.toUpperCase()}`,
        reportType: 'individual_contribution',
        title: `Personal Contribution Portfolio — ${profile.name}`,
        sessionLabel: sessionFilter === 'all' ? 'Lifetime' : sessionFilter,
        visibility: 'staff_only',
        status: 'draft',
        currentVersion: 1,
        revisionToken: 1,
        approvalMode: 'single',
        approvalSlots: [],
        sections: [
          {
            id: 'summary',
            title: 'Portfolio Summary',
            visible: true,
            sortOrder: 1,
            kind: 'derived',
            body: `Name: ${profile.name}\nDesignation: ${profile.designation}\nCompleted Tasks: ${portfolio.completedTasks.length}\nApproved Submissions: ${portfolio.approvedSubmissions.length}\nApproved Manual Claims: ${portfolio.approvedManualClaims.length}\nProjects: ${portfolio.projects.length}\nVerified Credits: ${portfolio.totalVerifiedCredits}`,
          },
          {
            id: 'timeline',
            title: 'Contribution Timeline',
            visible: true,
            sortOrder: 2,
            kind: 'derived',
            body:
              portfolio.timeline.length === 0
                ? 'No contributions recorded in selected scope.'
                : portfolio.timeline.map((t) => `• ${t.date.slice(0, 10)} [${t.source}] ${t.title} — ${t.status} (${t.credits} cr)`).join('\n'),
          },
        ],
        dataCompletenessNote: 'Self-downloaded personal record from authorized portal subscriptions.',
        createdByUid: uid,
        createdByName: profile.name,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    });
  };

  if (gateState !== 'authenticated' || !profile || !portfolio) return null;

  const myClaims = claims.filter((c) => c.memberUid === uid);
  const reviewQueue = claims.filter((c) =>
    ['submitted', 'under_review', 'resubmitted', 'clarification_requested', 'approved'].includes(c.status),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700">
            Institutional Portfolio &amp; Recognition
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900">
            Contribution Portfolio &amp; Claims
          </h1>
          <p className="text-sm text-slate-600">
            Permanent record of verified assignments, projects, meetings, publications, and approved offline contributions. Manual claim credits default to disabled unless enabled by administration.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="input-field text-xs w-44"
          >
            <option value="all">Lifetime (All Sessions)</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <button type="button" onClick={openNewClaim} className="btn-primary text-xs">
            <Plus className="h-3.5 w-3.5" />
            Submit Claim
          </button>
        </div>
      </div>

      {banner && (
        <div className={`rounded-xl border px-4 py-3 text-xs ${banner.type === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {banner.text}
        </div>
      )}

      <div className="flex flex-wrap gap-1.5" role="tablist">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'timeline', label: 'Timeline' },
            { id: 'claims', label: `My Claims (${myClaims.length})` },
            ...(canReview || canCorrect ? [{ id: 'review', label: `Review Inbox (${reviewQueue.filter((c) => c.status !== 'approved').length})` }] : []),
            { id: 'reports', label: 'Download Reports' },
          ] as Array<{ id: TabId; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              tab === t.id
                ? 'bg-navy-900 text-white'
                : 'bg-white border border-beige-200 text-navy-900 hover:bg-beige-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="portal-card p-5 space-y-1">
            <p className="text-xs font-semibold uppercase text-slate-500">Completed Tasks</p>
            <p className="text-3xl font-bold text-navy-900">{portfolio.completedTasks.length}</p>
            <p className="text-[11px] text-slate-500">{portfolio.approvedSubmissions.length} approved submissions</p>
          </div>
          <div className="portal-card p-5 space-y-1">
            <p className="text-xs font-semibold uppercase text-slate-500">Approved Manual Claims</p>
            <p className="text-3xl font-bold text-navy-900">{portfolio.approvedManualClaims.length}</p>
            <p className="text-[11px] text-slate-500">{portfolio.pendingManualClaims.length} pending / draft</p>
          </div>
          <div className="portal-card p-5 space-y-1">
            <p className="text-xs font-semibold uppercase text-slate-500">Projects / Meetings</p>
            <p className="text-3xl font-bold text-navy-900">{portfolio.projects.length} / {portfolio.meetingsAttended.length}</p>
            <p className="text-[11px] text-slate-500">{portfolio.publications.length} publications • {portfolio.events.length} events</p>
          </div>
          <div className="portal-card p-5 space-y-1">
            <p className="text-xs font-semibold uppercase text-slate-500 flex items-center gap-1">
              <Award className="h-4 w-4 text-navy-700" /> Verified Credits
            </p>
            <p className="text-3xl font-bold text-navy-900">{portfolio.totalVerifiedCredits}</p>
            <p className="text-[11px] text-slate-500">Immutable ledger total</p>
          </div>
        </div>
      )}

      {tab === 'timeline' && (
        <div className="portal-card p-6 space-y-3 text-xs">
          <h2 className="font-serif text-xl font-bold text-navy-900">Contribution Timeline</h2>
          {portfolio.timeline.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No contributions recorded for this filter.</p>
          ) : (
            <div className="divide-y divide-beige-100">
              {portfolio.timeline.map((item) => (
                <div key={item.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-navy-900">{item.title}</p>
                    <p className="text-[11px] text-slate-500">
                      {item.date.slice(0, 10)} • {item.category} • Source: {item.source.replace('_', ' ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-beige-100 px-2.5 py-0.5 font-semibold text-navy-900">{item.status}</span>
                    {item.credits > 0 && <span className="font-bold text-emerald-800">+{item.credits} cr</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'claims' && (
        <div className="portal-card p-6 space-y-3 text-xs">
          <h2 className="font-serif text-xl font-bold text-navy-900">My Contribution Claims</h2>
          {myClaims.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No manual contribution claims yet.</p>
          ) : (
            <div className="divide-y divide-beige-100">
              {myClaims.map((c) => (
                <div key={c.id} className="py-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{c.title}</span>
                    <span className="rounded-full bg-beige-100 px-2.5 py-0.5 font-bold uppercase text-[10px]">
                      {c.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-slate-600">{c.categoryLabel} • {c.startDate.slice(0, 10)} • {c.responsibility}</p>
                  {c.status === 'approved' && <p className="break-all text-slate-600">Evidence claim ID {c.id}</p>}
                  {c.reviewNote && <p className="text-amber-900 italic">Reviewer note: {c.reviewNote}</p>}
                  {c.duplicateWarnings && c.duplicateWarnings.length > 0 && (
                    <p className="text-amber-800 flex items-center gap-1">
                      <AlertTriangle className="h-3.5 w-3.5" /> Advisory duplicate warning: {c.duplicateWarnings.join(' ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'review' && (canReview || canCorrect) && (
        <div className="portal-card p-6 space-y-4 text-xs">
          <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-navy-800" />
            Contribution Review Inbox
          </h2>
          {reviewQueue.length === 0 ? (
            <p className="text-slate-500 py-6 text-center">No contribution claims awaiting review.</p>
          ) : (
            <div className="space-y-3">
              {reviewQueue.map((c) => (
                <div key={c.id} className="rounded-xl border border-beige-200 p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-navy-900">{c.title} — {c.memberName}</span>
                    <span className="rounded-full bg-beige-100 px-2.5 py-0.5 font-bold uppercase text-[10px]">
                      {c.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-slate-600">{c.description}</p>
                  {c.status === 'approved' && <p className="break-all text-slate-600">Evidence claim ID {c.id}</p>}
                  {c.duplicateWarnings && c.duplicateWarnings.length > 0 && (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-amber-900">
                      Advisory duplicate warning: {c.duplicateWarnings.join(' ')}
                    </div>
                  )}
                  <input
                    value={reviewNotes[c.id] || ''}
                    onChange={(e) => setReviewNotes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    placeholder="Decision note / reason..."
                    className="input-field"
                  />
                  <div className="flex flex-wrap gap-2">
                    {canReview && c.memberUid !== uid && ['submitted', 'under_review', 'resubmitted', 'clarification_requested'].includes(c.status) && (
                      <>
                        <button type="button" disabled={busy} onClick={() => void handleReview(c, 'approved')} className="btn-primary">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button type="button" disabled={busy} onClick={() => void handleReview(c, 'clarification_requested')} className="btn-secondary">
                          Request Clarification
                        </button>
                        <button type="button" disabled={busy} onClick={() => void handleReview(c, 'rejected')} className="btn-secondary text-rose-800">
                          Reject
                        </button>
                      </>
                    )}
                    {canCorrect && c.status === 'approved' && (
                      <button type="button" disabled={busy} onClick={() => void handleRevoke(c)} className="btn-secondary text-rose-800">
                        Revoke with Reason
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'reports' && (
        <div className="portal-card p-6 space-y-4 text-xs">
          <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
            <FileText className="h-5 w-5 text-navy-800" />
            Download Personal Contribution Report
          </h2>
          <p className="text-slate-600">
            Self-downloaded personal reports are clearly marked as personal summaries and are distinct from officially approved institutional reports.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleExportPdf} className="btn-primary">
              <Download className="h-3.5 w-3.5" /> Download Personal PDF (A4)
            </button>
            <button type="button" onClick={handleExportCsv} className="btn-secondary">
              <Download className="h-3.5 w-3.5" /> Export Formula-Safe CSV
            </button>
          </div>
        </div>
      )}

      {showClaimModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 overflow-y-auto">
          <div className="portal-card w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">Submit Manual Contribution Claim</h2>
              <button type="button" aria-label="Close claim modal" onClick={() => setShowClaimModal(false)} className="p-1 text-slate-400 hover:bg-beige-100 rounded-lg">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 flex items-start gap-2 text-rose-900">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                <strong>Privacy Warning:</strong> Never include confidential patient information, names, IDs, or sensitive clinical records in research-related contribution claims.
              </span>
            </div>
            {duplicateWarnings.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950">
                <strong>Advisory Duplicate Warning:</strong> {duplicateWarnings.join(' ')}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Contribution title*" className="input-field" />
              <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input-field">
                {cCfg.categories.filter((c) => c.enabled).map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="input-field" />
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="input-field" />
              <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className="input-field">
                <option value="">Linked Project (optional)</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
              <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="input-field">
                <option value="">Linked Event (optional)</option>
                {events.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
              </select>
            </div>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description of contribution*" className="input-field" />
            <input value={responsibility} onChange={(e) => setResponsibility(e.target.value)} placeholder="Your specific responsibility*" className="input-field" />
            <input value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="Verified outcome / deliverable" className="input-field" />
            <textarea rows={2} value={evidenceRaw} onChange={(e) => setEvidenceRaw(e.target.value)} placeholder="Supporting HTTPS links (one per line; Firebase Storage not required)" className="input-field" />
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => void handleSaveClaim(false)} className="btn-secondary">Save Draft</button>
              <button type="button" disabled={busy} onClick={() => void handleSaveClaim(true)} className="btn-primary">
                <Send className="h-3.5 w-3.5" /> Submit Claim
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
