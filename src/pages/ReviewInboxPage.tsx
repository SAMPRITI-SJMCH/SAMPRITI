import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FolderKanban,
  Lock,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import type { TaskSubmission, TaskWorkflowStatus } from '@/types/domain';
import {
  evaluateReviewAttentionStatus,
  formatDateInTimezone,
  resolveOperationalTimezone,
  type ReviewAttentionEvaluation,
} from '@/utils/deadlineEngine';
import { canCallerReviewSubmission, canCallerReviewTask } from '@/utils/workspaceHelpers';

type ReviewInboxViewKey =
  | 'awaiting'
  | 'new'
  | 'resubmitted'
  | 'completed_by_me'
  | 'revisions'
  | 'escalated';

const SUBMISSION_STATUS_BADGE: Record<TaskWorkflowStatus, string> = {
  assigned: 'bg-slate-100 text-slate-700 border-slate-200',
  in_progress: 'bg-sky-50 text-sky-800 border-sky-200',
  submitted: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  under_review: 'bg-purple-50 text-purple-800 border-purple-200',
  revision_required: 'bg-amber-50 text-amber-900 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};

const ATTN_TONE_CLASS: Record<ReviewAttentionEvaluation['tone'], string> = {
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  amber: 'bg-amber-50 text-amber-900 border-amber-200',
  navy: 'bg-navy-50 text-navy-900 border-navy-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

export const ReviewInboxPage: React.FC = () => {
  const { identity, effectiveRole } = useAuth();
  const { config } = useConfiguration();
  const {
    tasks,
    projects,
    events,
    submissions,
    members,
    sessions,
    selectedSessionId,
    creditPolicy,
    hasPermission,
  } = usePortalData();
  const [searchParams, setSearchParams] = useSearchParams();

  const uid = identity?.uid || '';
  const hasGlobalReviewPerm = hasPermission('submissions.review');
  const tz = resolveOperationalTimezone(config.dashboardPreferences?.operationalTimezone);

  const [activeView, setActiveView] = useState<ReviewInboxViewKey>(() => {
    const q = searchParams.get('view') as ReviewInboxViewKey | null;
    const valid: ReviewInboxViewKey[] = [
      'awaiting',
      'new',
      'resubmitted',
      'completed_by_me',
      'revisions',
      'escalated',
    ];
    return q && valid.includes(q) ? q : 'awaiting';
  });

  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [sessionFilter, setSessionFilter] = useState<string>(selectedSessionId || 'all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedSubId, setSelectedSubId] = useState<string | null>(() =>
    searchParams.get('submission'),
  );
  const [reviewNotes, setReviewNotes] = useState('');
  const [creditOverride, setCreditOverride] = useState('');
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setSessionFilter(selectedSessionId || 'all');
  }, [selectedSessionId]);

  useEffect(() => {
    const qView = searchParams.get('view') as ReviewInboxViewKey | null;
    if (qView) setActiveView(qView);
    const qSub = searchParams.get('submission');
    if (qSub) setSelectedSubId(qSub);
  }, [searchParams]);

  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const eventMap = useMemo(() => new Map(events.map((e) => [e.id, e])), [events]);
  const memberMap = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const sessionMap = useMemo(() => new Map(sessions.map((s) => [s.id, s])), [sessions]);

  // Identify submissions on the same (taskId, memberUid) where prior submissions were revision_required/rejected
  const submissionHistoryByPair = useMemo(() => {
    const map = new Map<string, TaskSubmission[]>();
    for (const sub of submissions) {
      const key = `${sub.taskId}__${sub.memberUid}`;
      const arr = map.get(key) || [];
      arr.push(sub);
      map.set(key, arr);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());
    }
    return map;
  }, [submissions]);

  const enrichedSubmissions = useMemo(() => {
    return submissions.map((sub) => {
      const task = taskMap.get(sub.taskId);
      const project = sub.projectId ? projectMap.get(sub.projectId) : undefined;
      const event = task?.eventId ? eventMap.get(task.eventId) : undefined;
      const submitter = memberMap.get(sub.memberUid);
      const canReviewNow = canCallerReviewSubmission(
        sub,
        task,
        uid,
        effectiveRole,
        hasGlobalReviewPerm,
      );
      const canInspectAsTaskReviewer = canCallerReviewTask(
        task || { reviewerUids: sub.taskReviewerUids || [] },
        uid,
        effectiveRole,
        hasGlobalReviewPerm,
      );
      const pairHistory = submissionHistoryByPair.get(`${sub.taskId}__${sub.memberUid}`) || [];
      const priorRevisions = pairHistory.filter(
        (prev) =>
          prev.id !== sub.id &&
          new Date(prev.submittedAt).getTime() < new Date(sub.submittedAt).getTime() &&
          (prev.status === 'revision_required' || prev.status === 'rejected'),
      );
      const taskHistory = task?.assigneeStates?.[sub.memberUid]?.history || [];
      const hasPriorRevision =
        priorRevisions.length > 0 ||
        taskHistory.some((h) => h.status === 'revision_required');

      const attention = evaluateReviewAttentionStatus({
        submittedAt: sub.submittedAt,
        slaDays: 3,
        timeZone: tz,
      });

      const taskSessionId = task?.sessionId || project?.sessionId || '';
      const isSessionArchived = Boolean(
        taskSessionId && sessionMap.get(taskSessionId)?.status === 'archived',
      );
      const isProjectArchived = project?.status === 'archived';
      const isReadOnly = isSessionArchived || isProjectArchived;

      return {
        sub,
        task,
        project,
        event,
        submitter,
        canReviewNow,
        canInspectAsTaskReviewer,
        pairHistory,
        hasPriorRevision,
        attention,
        taskSessionId,
        isReadOnly,
      };
    });
  }, [
    submissions,
    taskMap,
    projectMap,
    eventMap,
    memberMap,
    uid,
    effectiveRole,
    hasGlobalReviewPerm,
    submissionHistoryByPair,
    tz,
    sessionMap,
  ]);

  const sessionScoped = useMemo(() => {
    if (sessionFilter === 'all') return enrichedSubmissions;
    return enrichedSubmissions.filter(
      (item) => !item.taskSessionId || item.taskSessionId === sessionFilter,
    );
  }, [enrichedSubmissions, sessionFilter]);

  const viewCounts = useMemo(() => {
    const counts: Record<ReviewInboxViewKey, number> = {
      awaiting: 0,
      new: 0,
      resubmitted: 0,
      completed_by_me: 0,
      revisions: 0,
      escalated: 0,
    };
    for (const item of sessionScoped) {
      if (item.canReviewNow && (item.sub.status === 'submitted' || item.sub.status === 'under_review')) {
        counts.awaiting += 1;
        if (item.hasPriorRevision) {
          counts.resubmitted += 1;
        } else if (item.sub.status === 'submitted') {
          counts.new += 1;
        }
        if (item.attention.isEscalated) {
          counts.escalated += 1;
        }
      }
      if (
        item.sub.reviewedByUid === uid &&
        (item.sub.status === 'approved' ||
          item.sub.status === 'revision_required' ||
          item.sub.status === 'rejected')
      ) {
        counts.completed_by_me += 1;
      }
      if (
        item.canInspectAsTaskReviewer &&
        item.sub.memberUid !== uid &&
        item.sub.status === 'revision_required'
      ) {
        counts.revisions += 1;
      }
    }
    return counts;
  }, [sessionScoped, uid]);

  const filterOptions = useMemo(() => {
    const projs = new Map<string, string>();
    const teams = new Set<string>();
    for (const item of sessionScoped) {
      if (!item.canInspectAsTaskReviewer && item.sub.reviewedByUid !== uid) continue;
      if (item.project) projs.set(item.project.id, item.project.title);
      if (item.sub.teamName) teams.add(item.sub.teamName);
    }
    return {
      projects: Array.from(projs.entries()),
      teams: Array.from(teams).sort(),
    };
  }, [sessionScoped, uid]);

  const visibleSubmissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sessionScoped
      .filter((item) => {
        if (activeView === 'awaiting') {
          if (!item.canReviewNow) return false;
          if (item.sub.status !== 'submitted' && item.sub.status !== 'under_review') return false;
        } else if (activeView === 'new') {
          if (!item.canReviewNow || item.sub.status !== 'submitted' || item.hasPriorRevision) {
            return false;
          }
        } else if (activeView === 'resubmitted') {
          if (
            !item.canReviewNow ||
            (item.sub.status !== 'submitted' && item.sub.status !== 'under_review') ||
            !item.hasPriorRevision
          ) {
            return false;
          }
        } else if (activeView === 'completed_by_me') {
          if (
            item.sub.reviewedByUid !== uid ||
            (item.sub.status !== 'approved' &&
              item.sub.status !== 'revision_required' &&
              item.sub.status !== 'rejected')
          ) {
            return false;
          }
        } else if (activeView === 'revisions') {
          if (
            !item.canInspectAsTaskReviewer ||
            item.sub.memberUid === uid ||
            item.sub.status !== 'revision_required'
          ) {
            return false;
          }
        } else if (activeView === 'escalated') {
          if (
            !item.canReviewNow ||
            (item.sub.status !== 'submitted' && item.sub.status !== 'under_review') ||
            !item.attention.isEscalated
          ) {
            return false;
          }
        }

        if (projectFilter === 'standalone' && item.sub.projectId) return false;
        if (projectFilter !== 'all' && projectFilter !== 'standalone' && item.sub.projectId !== projectFilter) {
          return false;
        }
        if (teamFilter !== 'all' && (item.sub.teamName || '') !== teamFilter) return false;

        if (q) {
          const text = [
            item.sub.taskTitle,
            item.sub.memberName,
            item.sub.teamName || '',
            item.sub.summary,
            item.project?.title || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!text.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => new Date(b.sub.submittedAt).getTime() - new Date(a.sub.submittedAt).getTime());
  }, [sessionScoped, activeView, uid, projectFilter, teamFilter, searchQuery]);

  const activeItem = useMemo(
    () => (selectedSubId ? enrichedSubmissions.find((x) => x.sub.id === selectedSubId) || null : null),
    [selectedSubId, enrichedSubmissions],
  );

  const selectSubmission = (subId: string | null) => {
    setSelectedSubId(subId);
    setReviewNotes('');
    setCreditOverride('');
    setBanner(null);
    const next = new URLSearchParams(searchParams);
    if (subId) next.set('submission', subId);
    else next.delete('submission');
    setSearchParams(next, { replace: true });
  };

  const handleReviewAction = async (
    decision: 'under_review' | 'approved' | 'revision_required' | 'rejected',
  ) => {
    if (!activeItem) return;
    if (activeItem.isReadOnly) {
      setBanner({ type: 'err', text: 'Archived academic session or project records cannot be altered.' });
      return;
    }
    if (!activeItem.canReviewNow) {
      setBanner({
        type: 'err',
        text: 'Only an appointed non-author reviewer may act on this submission.',
      });
      return;
    }
    if ((decision === 'revision_required' || decision === 'rejected') && reviewNotes.trim().length < 5) {
      setBanner({
        type: 'err',
        text: 'Please provide clear reviewer feedback (at least 5 characters) when requesting a revision or rejecting.',
      });
      return;
    }

    setBusy(true);
    setBanner(null);
    try {
      const res = await backendApi.reviewTaskSubmission({
        submissionId: activeItem.sub.id,
        decision,
        reviewNotes: reviewNotes.trim(),
        awardedCreditsOverride:
          decision === 'approved' && creditOverride.trim() !== ''
            ? Number(creditOverride)
            : undefined,
      });

      const msg =
        decision === 'approved'
          ? `Approved submission by ${activeItem.sub.memberName}. ${
              res.creditsAwarded > 0 ? `${res.creditsAwarded} credits awarded.` : 'No duplicate credits awarded.'
            }`
          : decision === 'revision_required'
            ? `Revision requested from ${activeItem.sub.memberName}.`
            : decision === 'rejected'
              ? `Submission by ${activeItem.sub.memberName} marked rejected.`
              : `Submission marked Under Review.`;

      setBanner({ type: 'ok', text: msg });
      setReviewNotes('');
      setCreditOverride('');
      if (decision !== 'under_review') {
        selectSubmission(null);
      }
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save review decision.',
      });
    } finally {
      setBusy(false);
    }
  };

  const viewTabs: Array<{ id: ReviewInboxViewKey; label: string; count: number; alert?: boolean }> = [
    { id: 'awaiting', label: 'Awaiting My Review', count: viewCounts.awaiting },
    { id: 'new', label: 'Newly Submitted', count: viewCounts.new },
    { id: 'resubmitted', label: 'Resubmitted After Revision', count: viewCounts.resubmitted },
    { id: 'revisions', label: 'Revision Follow-ups', count: viewCounts.revisions },
    {
      id: 'escalated',
      label: 'Escalated (3d+)',
      count: viewCounts.escalated,
      alert: viewCounts.escalated > 0,
    },
    { id: 'completed_by_me', label: 'Completed by Me', count: viewCounts.completed_by_me },
  ];

  const maxAllowedCredits = activeItem?.task
    ? effectiveRole === 'super_admin'
      ? activeItem.task.creditValue
      : Math.min(activeItem.task.creditValue, creditPolicy.secretaryMaxAwardPerAction)
    : creditPolicy.secretaryMaxAwardPerAction;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-indigo-900">
            <ShieldCheck className="h-3.5 w-3.5" /> Scoped Reviewer Workspace
          </span>
          <h1 className="mt-2 font-serif text-2xl sm:text-3xl font-bold text-navy-900">
            Review Inbox
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Evaluate deliverables you are explicitly authorized to review. Self-approval is always disabled.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/my-work" className="btn-secondary text-xs">
            <Sparkles className="h-4 w-4" /> My Work
          </Link>
          <Link to="/tasks" className="btn-secondary text-xs">
            <ClipboardCheck className="h-4 w-4" /> Operational Tasks
          </Link>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-sm ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <p>{banner.text}</p>
          <button type="button" onClick={() => setBanner(null)} className="rounded p-1 hover:bg-black/5">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* View Tabs */}
      <div className="flex flex-wrap gap-2">
        {viewTabs.map((tab) => {
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isActive
                  ? 'border-navy-900 bg-navy-900 text-white shadow-sm'
                  : tab.alert
                    ? 'border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100'
                    : 'border-beige-300 bg-white text-navy-900 hover:bg-beige-100'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-beige-200 text-navy-900'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filters */}
      <div className="card p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search task, author, team..."
              className="input-field pl-9 text-xs"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="input-field text-xs"
            aria-label="Filter submissions by project"
          >
            <option value="all">All Projects &amp; Standalone</option>
            <option value="standalone">Standalone Tasks Only</option>
            {filterOptions.projects.map(([id, title]) => (
              <option key={id} value={id}>
                Project: {title}
              </option>
            ))}
          </select>

          <select
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="input-field text-xs"
            aria-label="Filter submissions by team"
          >
            <option value="all">All Teams</option>
            {filterOptions.teams.map((tm) => (
              <option key={tm} value={tm}>
                Team: {tm}
              </option>
            ))}
          </select>

          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            className="input-field text-xs"
            aria-label="Filter submissions by academic session"
          >
            <option value="all">All Academic Sessions</option>
            {sessions.map((ses) => (
              <option key={ses.id} value={ses.id}>
                {ses.label} {ses.status === 'archived' ? '(Archived)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Submission List & Detail Drawer Split */}
      {visibleSubmissions.length === 0 ? (
        <div className="card p-10 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
          <h2 className="mt-3 font-serif text-xl font-bold text-navy-900">
            Nothing awaiting action in this queue
          </h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-600">
            Submissions appear here when you hold global review authority or are explicitly named as a reviewer on a task.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <div className={activeItem ? 'space-y-3 xl:col-span-6' : 'space-y-3 xl:col-span-12'}>
            {visibleSubmissions.map((item) => {
              const isSelected = activeItem?.sub.id === item.sub.id;
              return (
                <button
                  key={item.sub.id}
                  type="button"
                  onClick={() => selectSubmission(item.sub.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-navy-900 bg-navy-50/40 ring-2 ring-navy-900/15'
                      : 'border-beige-300 bg-white hover:border-navy-300 hover:bg-beige-50/40'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${SUBMISSION_STATUS_BADGE[item.sub.status]}`}
                      >
                        {item.sub.stageLabel || item.sub.status.replace(/_/g, ' ')}
                      </span>
                      {item.hasPriorRevision && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          <RotateCcw className="h-3 w-3" /> Resubmission
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${ATTN_TONE_CLASS[item.attention.tone]}`}
                      >
                        <Clock className="h-3 w-3" /> {item.attention.label}
                      </span>
                      {item.isReadOnly && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          <Lock className="h-3 w-3" /> Archived
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {formatDateInTimezone(item.sub.submittedAt, tz)}
                    </span>
                  </div>

                  <h3 className="mt-2 font-serif text-base font-bold text-navy-900">
                    {item.sub.taskTitle}
                  </h3>

                  <p className="mt-1 text-xs text-slate-600">
                    Submitted by <strong className="text-navy-900">{item.sub.memberName}</strong>
                    {item.submitter?.designation ? ` (${item.submitter.designation})` : ''}
                    {item.sub.teamName ? ` • ${item.sub.teamName}` : ''}
                    {item.project ? ` • ${item.project.title}` : ''}
                  </p>

                  <p className="mt-2 line-clamp-2 text-xs text-slate-700">{item.sub.summary}</p>
                </button>
              );
            })}
          </div>

          {/* Detail & Review Action Panel */}
          {activeItem && (
            <div className="xl:col-span-6">
              <div className="card sticky top-20 space-y-4 border-navy-200 p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${SUBMISSION_STATUS_BADGE[activeItem.sub.status]}`}
                      >
                        {activeItem.sub.stageLabel || activeItem.sub.status.replace(/_/g, ' ')}
                      </span>
                      {activeItem.hasPriorRevision && (
                        <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                          Resubmitted After Revision
                        </span>
                      )}
                    </div>
                    <h2 className="mt-2 font-serif text-xl font-bold text-navy-900">
                      {activeItem.sub.taskTitle}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectSubmission(null)}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
                    aria-label="Close review panel"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-beige-200 bg-beige-50 p-3.5 text-xs sm:grid-cols-2">
                  <div>
                    <p className="text-slate-500">Author</p>
                    <p className="font-semibold text-navy-900">
                      {activeItem.sub.memberName}{' '}
                      {activeItem.submitter?.designation ? `• ${activeItem.submitter.designation}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Submitted On</p>
                    <p className="font-semibold text-navy-900">
                      {formatDateInTimezone(activeItem.sub.submittedAt, tz)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Project / Team</p>
                    <p className="font-semibold text-navy-900">
                      {activeItem.project ? (
                        <Link to={`/projects/${activeItem.project.id}`} className="inline-flex items-center gap-1 underline">
                          <FolderKanban className="h-3.5 w-3.5" /> {activeItem.project.title}
                        </Link>
                      ) : activeItem.event ? (
                        activeItem.event.title
                      ) : (
                        'Standalone Society Task'
                      )}
                      {activeItem.sub.teamName ? ` • ${activeItem.sub.teamName}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Credit Policy &amp; Cap</p>
                    <p className="font-semibold text-navy-900">
                      Task: {activeItem.task?.creditValue ?? 0} credits (Your max: {maxAllowedCredits})
                    </p>
                  </div>
                </div>

                {activeItem.task?.instructions && (
                  <div className="rounded-xl border border-navy-100 bg-navy-50/50 p-3 text-xs text-navy-900">
                    <p className="font-bold">Assignment Review Scope &amp; Instructions</p>
                    <p className="mt-1 whitespace-pre-line">{activeItem.task.instructions}</p>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-navy-800">
                    Deliverable Summary
                  </p>
                  <div className="rounded-xl border border-beige-200 bg-white p-3.5 text-sm whitespace-pre-line text-navy-900">
                    {activeItem.sub.summary}
                  </div>
                </div>

                {/* External Links & Attachments */}
                {((activeItem.sub.externalLinks && activeItem.sub.externalLinks.length > 0) ||
                  (activeItem.sub.attachments && activeItem.sub.attachments.length > 0)) && (
                  <div className="space-y-2 text-xs">
                    <p className="font-bold uppercase tracking-wider text-navy-800">
                      Attached References &amp; Deliverables
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {activeItem.sub.externalLinks?.map((lnk, idx) => (
                        <a
                          key={idx}
                          href={lnk}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-navy-200 bg-navy-50 px-2.5 py-1.5 font-semibold text-navy-900 hover:bg-navy-100"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> {lnk}
                        </a>
                      ))}
                      {activeItem.sub.attachments?.map((att, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-center gap-1 rounded-lg border border-beige-300 bg-beige-50 px-2.5 py-1.5 font-medium text-navy-900"
                        >
                          File: {att.name}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Previous Revision History */}
                {activeItem.pairHistory.length > 1 && (
                  <div className="space-y-2 rounded-xl border border-beige-200 bg-beige-50/70 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-bold text-navy-900">
                      <MessageSquare className="h-3.5 w-3.5" /> Prior Submission &amp; Revision Trail (
                      {activeItem.pairHistory.length - 1} earlier)
                    </p>
                    <div className="space-y-1.5">
                      {activeItem.pairHistory
                        .filter((h) => h.id !== activeItem.sub.id)
                        .slice(0, 3)
                        .map((prev) => (
                          <div key={prev.id} className="rounded-lg border border-beige-200 bg-white p-2">
                            <p className="font-semibold text-navy-900">
                              {formatDateInTimezone(prev.submittedAt, tz)} •{' '}
                              {prev.status.replace(/_/g, ' ')}
                            </p>
                            {prev.reviewNotes && (
                              <p className="mt-0.5 text-slate-600">Feedback: {prev.reviewNotes}</p>
                            )}
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Action Controls */}
                {activeItem.canReviewNow && !activeItem.isReadOnly ? (
                  <div className="space-y-3 border-t border-beige-200 pt-4">
                    <div>
                      <label className="text-xs font-bold uppercase text-navy-800">
                        Reviewer Decision Notes
                      </label>
                      <textarea
                        rows={3}
                        value={reviewNotes}
                        onChange={(e) => setReviewNotes(e.target.value)}
                        placeholder="Provide constructive feedback, revision instructions, or approval confirmation..."
                        className="input-field mt-1 text-xs"
                      />
                    </div>

                    {activeItem.task?.workflowSnapshot?.creditRule.trigger !== 'none' && (
                      <div>
                        <label className="text-xs font-bold uppercase text-navy-800">
                          Credit Override (Optional, max {maxAllowedCredits})
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={maxAllowedCredits}
                          value={creditOverride}
                          onChange={(e) => setCreditOverride(e.target.value)}
                          placeholder={`Leave blank for default (${maxAllowedCredits})`}
                          className="input-field mt-1 text-xs"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {activeItem.sub.status === 'submitted' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleReviewAction('under_review')}
                          className="btn-secondary justify-center text-xs"
                        >
                          <Clock className="h-3.5 w-3.5" /> Mark Under Review
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewAction('approved')}
                        className="btn-primary justify-center text-xs"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Award Credits
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewAction('revision_required')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Request Revision
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleReviewAction('rejected')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-900 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
                    <p>
                      {activeItem.isReadOnly
                        ? 'This record belongs to an archived academic session or archived project and is locked against modifications.'
                        : activeItem.sub.status === 'approved' || activeItem.sub.status === 'rejected'
                          ? `This submission is finalized (${activeItem.sub.status.replace(/_/g, ' ')}).${
                              activeItem.sub.reviewNotes ? ` Note: ${activeItem.sub.reviewNotes}` : ''
                            }`
                          : activeItem.sub.status === 'revision_required'
                            ? 'Awaiting updated resubmission from the assignee.'
                            : 'Read-only preview.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
