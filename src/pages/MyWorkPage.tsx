import { SubmissionUploadControls, useSubmissionUploads } from '@/components/tasks/SubmissionUploads';
import { SubmissionDraftControls } from '@/components/tasks/SubmissionDraftControls';
import { SubmissionResources } from '@/components/tasks/SubmissionResources';
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Columns3,
  FileUp,
  FolderKanban,
  Info,
  LayoutList,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { isTaskDependencyBlocked } from '@/services/db/projects.repo';
import { doesRecordBelongToSession } from '@/services/db/sessions.repo';
import { backendApi } from '@/services/functions/backendApi';
import { uploadTaskSubmissionAttachment } from '@/services/storage/storage.service';
import type {
  AttachmentRef,
  SocietyTask,
  TaskSubmission,
  TaskWorkflowStatus,
} from '@/types/domain';
import {
  evaluateTaskDeadlineStatus,
  formatDateInTimezone,
  resolveOperationalTimezone,
  type DeadlineEvaluation,
} from '@/utils/deadlineEngine';

type MyWorkViewKey =
  | 'all'
  | 'todo'
  | 'in_progress'
  | 'awaiting_review'
  | 'revision_requested'
  | 'approved'
  | 'blocked'
  | 'overdue';

type KanbanColumnId = 'todo' | 'in_progress' | 'awaiting_review' | 'revision_requested' | 'completed';

const STATUS_BADGE_MAP: Record<TaskWorkflowStatus, string> = {
  assigned: 'bg-slate-100 text-slate-700 border-slate-200',
  in_progress: 'bg-sky-50 text-sky-800 border-sky-200',
  submitted: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  under_review: 'bg-purple-50 text-purple-800 border-purple-200',
  revision_required: 'bg-amber-50 text-amber-800 border-amber-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',
};

const PRIORITY_BADGE_MAP: Record<SocietyTask['priority'], string> = {
  urgent: 'bg-rose-100 text-rose-900 border-rose-200',
  high: 'bg-amber-100 text-amber-900 border-amber-200',
  medium: 'bg-beige-200 text-navy-900 border-beige-300',
  low: 'bg-slate-100 text-slate-700 border-slate-200',
};

const PRIORITY_ORDER: Record<SocietyTask['priority'], number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const TONE_CLASS_MAP: Record<DeadlineEvaluation['tone'], string> = {
  rose: 'bg-rose-50 text-rose-800 border-rose-200',
  amber: 'bg-amber-50 text-amber-900 border-amber-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  indigo: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  navy: 'bg-navy-50 text-navy-900 border-navy-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
};

function computePersonalProgress(task: SocietyTask, status: TaskWorkflowStatus): number {
  if (status === 'approved') return 100;
  if (status === 'rejected') return 100;
  if (status === 'submitted' || status === 'under_review') return 80;
  const subtasks = task.subtasks || [];
  if (subtasks.length > 0) {
    const done = subtasks.filter((s) => s.completed).length;
    const base = Math.round((done / subtasks.length) * 65);
    return status === 'in_progress' || status === 'revision_required'
      ? Math.max(20, base)
      : base;
  }
  if (status === 'in_progress') return 45;
  if (status === 'revision_required') return 35;
  return 0;
}

function getKanbanColumnForStatus(status: TaskWorkflowStatus): KanbanColumnId {
  if (status === 'assigned') return 'todo';
  if (status === 'in_progress') return 'in_progress';
  if (status === 'submitted' || status === 'under_review') return 'awaiting_review';
  if (status === 'revision_required') return 'revision_requested';
  return 'completed';
}

export const MyWorkPage: React.FC = () => {
  const { identity, profile } = useAuth();
  const { config } = useConfiguration();
  const {
    tasks,
    tasksLoading,
    projects,
    events,
    submissions,
    members,
    sessions,
    selectedSessionId,
    legacyBaselineSessionId,
    dataErrorDetails,
    retrySync,
  } = usePortalData();
  const [searchParams, setSearchParams] = useSearchParams();

  const uid = identity?.uid || '';
  const tz = resolveOperationalTimezone(config.dashboardPreferences?.operationalTimezone);
  const windowDays = Math.max(1, config.dashboardPreferences?.upcomingDeadlineWindowDays ?? 7);
  const defaultLayout =
    profile?.workspacePrefs?.preferredMyWorkLayout ||
    config.dashboardPreferences?.defaultMyWorkLayout ||
    'list';

  const validViews: MyWorkViewKey[] = [
    'all',
    'todo',
    'in_progress',
    'awaiting_review',
    'revision_requested',
    'approved',
    'blocked',
    'overdue',
  ];

  const [layoutMode, setLayoutMode] = useState<'list' | 'kanban'>(defaultLayout);
  const [activeView, setActiveView] = useState<MyWorkViewKey>(() => {
    const qView = searchParams.get('view') as MyWorkViewKey | null;
    if (qView === ('revision' as MyWorkViewKey)) return 'revision_requested';
    return qView && validViews.includes(qView) ? qView : 'all';
  });

  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [deadlineFilter, setDeadlineFilter] = useState<string>(() =>
    searchParams.get('view') === 'due_soon' ? 'due_soon' : 'all',
  );
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [sessionFilter, setSessionFilter] = useState<string>(selectedSessionId || 'all');
  const [activeOnlyFilter, setActiveOnlyFilter] = useState<boolean>(
    () => searchParams.get('view') === 'active',
  );
  const [showMoreFilters, setShowMoreFilters] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'deadline_asc' | 'priority_desc' | 'updated_desc' | 'credits_desc'>('deadline_asc');

  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);

  // Task inspector & submit modal
  const [inspectedTaskId, setInspectedTaskId] = useState<string | null>(() => searchParams.get('task'));
  const [submitTaskTarget, setSubmitTaskTarget] = useState<SocietyTask | null>(null);
  const uploads = useSubmissionUploads(submitTaskTarget?.id);
  const [submissionSummary, setSubmissionSummary] = useState('');
  const [submissionLinks, setSubmissionLinks] = useState('');
  const [submissionFiles, setSubmissionFiles] = useState<AttachmentRef[]>([]);
  const [checklistAcknowledged, setChecklistAcknowledged] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSessionFilter(selectedSessionId || 'all');
  }, [selectedSessionId]);

  useEffect(() => {
    setLayoutMode(
      profile?.workspacePrefs?.preferredMyWorkLayout ||
        config.dashboardPreferences?.defaultMyWorkLayout ||
        'list',
    );
    // Only reset layout when switching accounts (`uid`) so rapid List/Board toggles never race with Firestore snapshots
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  useEffect(() => {
    // Reset stale local filters when switching accounts
    setProjectFilter('all');
    setEventFilter('all');
    setTeamFilter('all');
    setPriorityFilter('all');
    setDeadlineFilter('all');
    setStageFilter('all');
    setActiveOnlyFilter(false);
    setSearchQuery('');
    setFeedbackBanner(null);
  }, [uid]);

  useEffect(() => {
    const rawView = searchParams.get('view');
    if (rawView) {
      if (rawView === 'due_soon') {
        setActiveView('all');
        setDeadlineFilter('due_soon');
        setActiveOnlyFilter(false);
      } else if (rawView === 'active') {
        setActiveView('all');
        setActiveOnlyFilter(true);
      } else if (rawView === 'revision') {
        setActiveView('revision_requested');
        setActiveOnlyFilter(false);
      } else if (validViews.includes(rawView as MyWorkViewKey)) {
        setActiveView(rawView as MyWorkViewKey);
        setActiveOnlyFilter(false);
      } else {
        setActiveView('all');
        setActiveOnlyFilter(false);
      }
    }
    const qTask = searchParams.get('task');
    if (qTask) {
      setInspectedTaskId(qTask);
    }
  }, [searchParams]);

  const memberNameMap = useMemo(() => {
    const m = new Map<string, { name: string; designation: string }>();
    members.forEach((mb) => m.set(mb.uid, { name: mb.name, designation: mb.designation || 'Member' }));
    return m;
  }, [members]);

  const sessionMap = useMemo(() => {
    const m = new Map<string, { label: string; status: string }>();
    sessions.forEach((s) => m.set(s.id, { label: s.label, status: s.status }));
    return m;
  }, [sessions]);

  const allMyAssignedTasks = useMemo(() => {
    if (!uid) return [] as SocietyTask[];
    return tasks.filter((t) => Array.isArray(t.assignedTo) && t.assignedTo.includes(uid));
  }, [tasks, uid]);

  const sessionScopedMyTasks = useMemo(() => {
    if (sessionFilter === 'all') return allMyAssignedTasks;
    return allMyAssignedTasks.filter((t) =>
      doesRecordBelongToSession(t.sessionId, sessionFilter, legacyBaselineSessionId),
    );
  }, [allMyAssignedTasks, sessionFilter, legacyBaselineSessionId]);

  const mySubmissionsByTask = useMemo(() => {
    const map = new Map<string, TaskSubmission[]>();
    submissions
      .filter((s) => s.memberUid === uid)
      .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime())
      .forEach((s) => {
        const list = map.get(s.taskId) || [];
        list.push(s);
        map.set(s.taskId, list);
      });
    return map;
  }, [submissions, uid]);

  const enrichedTasks = useMemo(() => {
    return sessionScopedMyTasks.map((task) => {
      const state = task.assigneeStates?.[uid];
      const status: TaskWorkflowStatus = state?.status || 'assigned';
      const siblings = task.projectId ? tasks.filter((x) => x.projectId === task.projectId) : tasks;
      const depCheck = isTaskDependencyBlocked(task, siblings);
      const deadlineEval = evaluateTaskDeadlineStatus({
        deadline: task.deadline,
        status,
        blockedByDependencies: depCheck.blocked,
        completedAt: state?.reviewedAt || state?.updatedAt,
        timeZone: tz,
        upcomingWindowDays: windowDays,
      });
      const project = task.projectId ? projects.find((p) => p.id === task.projectId) : undefined;
      const event = task.eventId ? events.find((e) => e.id === task.eventId) : undefined;
      const isSessionArchived = Boolean(
        task.sessionId && sessionMap.get(task.sessionId)?.status === 'archived',
      );
      const isProjectArchived = project?.status === 'archived';
      const isReadOnly = isSessionArchived || isProjectArchived;
      const stageLabel = state?.currentStageLabel || status.replace(/_/g, ' ');
      const taskSubs = mySubmissionsByTask.get(task.id) || [];
      const latestSub = taskSubs[0];
      const latestReviewNotes =
        latestSub?.reviewNotes ||
        [...(state?.history || [])]
          .reverse()
          .find((h) => h.status === 'revision_required' || h.status === 'rejected' || h.status === 'approved')
          ?.note ||
        '';
      const leaderInfo = task.leaderUid ? memberNameMap.get(task.leaderUid) : undefined;
      const reviewerNames = (task.reviewerUids || [])
        .map((rUid) => memberNameMap.get(rUid)?.name || rUid)
        .filter(Boolean);
      const progressPercent = computePersonalProgress(task, status);
      const milestoneTitle = task.milestoneId ? 'Linked Milestone' : undefined;

      return {
        task,
        state,
        status,
        depCheck,
        deadlineEval,
        project,
        event,
        milestoneTitle,
        isReadOnly,
        stageLabel,
        taskSubs,
        latestSub,
        latestReviewNotes,
        leaderInfo,
        reviewerNames,
        progressPercent,
      };
    });
  }, [
    sessionScopedMyTasks,
    uid,
    tasks,
    tz,
    windowDays,
    projects,
    events,
    sessionMap,
    mySubmissionsByTask,
    memberNameMap,
  ]);

  const viewCounts = useMemo(() => {
    const counts: Record<MyWorkViewKey, number> = {
      all: enrichedTasks.length,
      todo: 0,
      in_progress: 0,
      awaiting_review: 0,
      revision_requested: 0,
      approved: 0,
      blocked: 0,
      overdue: 0,
    };
    for (const item of enrichedTasks) {
      if (item.status === 'assigned') counts.todo += 1;
      if (item.status === 'in_progress') counts.in_progress += 1;
      if (item.status === 'submitted' || item.status === 'under_review') counts.awaiting_review += 1;
      if (item.status === 'revision_required') counts.revision_requested += 1;
      if (item.status === 'approved') counts.approved += 1;
      if (item.depCheck.blocked && item.status !== 'approved' && item.status !== 'rejected') {
        counts.blocked += 1;
      }
      if (item.deadlineEval.isOverdueForMember) counts.overdue += 1;
    }
    return counts;
  }, [enrichedTasks]);

  const filterOptions = useMemo(() => {
    const projSet = new Map<string, string>();
    const evtSet = new Map<string, string>();
    const teamSet = new Set<string>();
    const stageSet = new Set<string>();

    for (const item of enrichedTasks) {
      if (item.project) projSet.set(item.project.id, item.project.title);
      if (item.event) evtSet.set(item.event.id, item.event.title);
      if (item.task.teamName) teamSet.add(item.task.teamName);
      if (item.stageLabel) stageSet.add(item.stageLabel);
    }
    return {
      projects: Array.from(projSet.entries()),
      events: Array.from(evtSet.entries()),
      teams: Array.from(teamSet).sort(),
      stages: Array.from(stageSet).sort(),
    };
  }, [enrichedTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const result = enrichedTasks.filter((item) => {
      if (activeView === 'todo' && item.status !== 'assigned') return false;
      if (activeView === 'in_progress' && item.status !== 'in_progress') return false;
      if (
        activeView === 'awaiting_review' &&
        item.status !== 'submitted' &&
        item.status !== 'under_review'
      ) {
        return false;
      }
      if (activeView === 'revision_requested' && item.status !== 'revision_required') return false;
      if (activeView === 'approved' && item.status !== 'approved') return false;
      if (
        activeView === 'blocked' &&
        (!item.depCheck.blocked || item.status === 'approved' || item.status === 'rejected')
      ) {
        return false;
      }
      if (activeView === 'overdue' && !item.deadlineEval.isOverdueForMember) return false;

      if (activeOnlyFilter && (item.status === 'approved' || item.status === 'rejected')) {
        return false;
      }
      if (projectFilter === 'standalone' && item.task.projectId) return false;
      if (projectFilter !== 'all' && projectFilter !== 'standalone' && item.task.projectId !== projectFilter) {
        return false;
      }
      if (eventFilter !== 'all' && item.task.eventId !== eventFilter) return false;
      if (teamFilter !== 'all' && (item.task.teamName || '') !== teamFilter) return false;
      if (priorityFilter !== 'all' && item.task.priority !== priorityFilter) return false;
      if (stageFilter !== 'all' && item.stageLabel !== stageFilter) return false;

      if (deadlineFilter === 'overdue' && !item.deadlineEval.isOverdueForMember) return false;
      if (deadlineFilter === 'due_today' && !item.deadlineEval.isDueToday) return false;
      if (deadlineFilter === 'due_soon' && !item.deadlineEval.isDueSoon) return false;
      if (deadlineFilter === 'no_deadline' && item.deadlineEval.bucket !== 'no_deadline') return false;

      if (q) {
        const haystack = [
          item.task.title,
          item.task.description,
          item.task.instructions || '',
          item.task.teamName || '',
          item.project?.title || '',
          item.event?.title || '',
          item.milestoneTitle || '',
          item.stageLabel,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    result.sort((a, b) => {
      if (sortBy === 'priority_desc') {
        const diff = PRIORITY_ORDER[b.task.priority] - PRIORITY_ORDER[a.task.priority];
        if (diff !== 0) return diff;
      } else if (sortBy === 'updated_desc') {
        return (
          new Date(b.state?.updatedAt || b.task.updatedAt).getTime() -
          new Date(a.state?.updatedAt || a.task.updatedAt).getTime()
        );
      } else if (sortBy === 'credits_desc') {
        return b.task.creditValue - a.task.creditValue;
      }
      const aTime = a.task.deadline ? new Date(a.task.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      const bTime = b.task.deadline ? new Date(b.task.deadline).getTime() : Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    });

    return result;
  }, [
    enrichedTasks,
    activeView,
    activeOnlyFilter,
    projectFilter,
    eventFilter,
    teamFilter,
    priorityFilter,
    stageFilter,
    deadlineFilter,
    searchQuery,
    sortBy,
  ]);

  const tasksSyncError = useMemo(
    () => dataErrorDetails.find((d) => d.source === 'tasks') || null,
    [dataErrorDetails],
  );
  const isTasksPermissionDenied = useMemo(
    () =>
      Boolean(
        tasksSyncError &&
          /permission|insufficient|unauthorized/i.test(
            `${tasksSyncError.friendlyMessage} ${tasksSyncError.technicalDetails}`,
          ),
      ),
    [tasksSyncError],
  );

  const secondaryFilterCount = useMemo(() => {
    let n = 0;
    if (teamFilter !== 'all') n += 1;
    if (deadlineFilter !== 'all') n += 1;
    if (eventFilter !== 'all') n += 1;
    if (stageFilter !== 'all') n += 1;
    if (sessionFilter !== (selectedSessionId || 'all')) n += 1;
    if (activeOnlyFilter) n += 1;
    return n;
  }, [teamFilter, deadlineFilter, eventFilter, stageFilter, sessionFilter, selectedSessionId, activeOnlyFilter]);

  const hasAnyActiveFilters =
    activeView !== 'all' ||
    projectFilter !== 'all' ||
    priorityFilter !== 'all' ||
    searchQuery.trim() !== '' ||
    secondaryFilterCount > 0;

  const resetAllFilters = () => {
    setActiveView('all');
    setProjectFilter('all');
    setEventFilter('all');
    setTeamFilter('all');
    setPriorityFilter('all');
    setDeadlineFilter('all');
    setStageFilter('all');
    setSessionFilter(selectedSessionId || 'all');
    setActiveOnlyFilter(false);
    setSearchQuery('');
    if (searchParams.has('view')) {
      const next = new URLSearchParams(searchParams);
      next.delete('view');
      setSearchParams(next, { replace: true });
    }
  };

  const allSessionWorkCompleted =
    !tasksLoading &&
    sessionScopedMyTasks.length > 0 &&
    enrichedTasks.every((item) => item.status === 'approved' || item.status === 'rejected');

  const inspectedItem = useMemo(
    () => (inspectedTaskId ? enrichedTasks.find((e) => e.task.id === inspectedTaskId) || null : null),
    [inspectedTaskId, enrichedTasks],
  );

  const handleLayoutSwitch = async (nextLayout: 'list' | 'kanban') => {
    setLayoutMode(nextLayout);
    try {
      await backendApi.saveMyWorkspacePrefs({ preferredMyWorkLayout: nextLayout });
    } catch {
      // Non-blocking preference save
    }
  };

  const openSubmitModal = (task: SocietyTask) => {
    setSubmitTaskTarget(task);
    setSubmissionSummary('');
    setSubmissionLinks('');
    setSubmissionFiles([]);
    setChecklistAcknowledged(false);
    setFeedbackBanner(null);
  };

  const handleStatusChange = async (
    item: (typeof enrichedTasks)[number],
    nextStatus: 'assigned' | 'in_progress',
  ) => {
    if (item.isReadOnly) {
      setFeedbackBanner({ type: 'err', text: 'This archived assignment is read-only.' });
      return;
    }
    if (item.depCheck.blocked && nextStatus === 'in_progress') {
      setFeedbackBanner({
        type: 'err',
        text: `Blocked until prerequisite completes: ${item.depCheck.unmetPrerequisites
          .map((p) => p.title)
          .join(', ')}.`,
      });
      return;
    }
    setBusyTaskId(item.task.id);
    setFeedbackBanner(null);
    try {
      await backendApi.updateOwnTaskStatus({
        taskId: item.task.id,
        status: nextStatus,
      });
      setFeedbackBanner({
        type: 'ok',
        text:
          nextStatus === 'in_progress'
            ? `"${item.task.title}" moved to In Progress.`
            : `"${item.task.title}" moved back to To Do.`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update assignment status.',
      });
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleToggleSubtask = async (taskId: string, subtaskId: string) => {
    setBusyTaskId(taskId);
    setFeedbackBanner(null);
    try {
      await backendApi.toggleTaskSubtask({ taskId, subtaskId });
    } catch (err) {
      setFeedbackBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to toggle subtask.',
      });
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (!identity || !submitTaskTarget) return;
    setSubmitting(true);
    setFeedbackBanner(null);
    try {
      const ref = await uploadTaskSubmissionAttachment(submitTaskTarget.id, identity.uid, file);
      setSubmissionFiles((prev) => [...prev, ref]);
    } catch (err) {
      setFeedbackBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Attachment upload failed.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTaskTarget) return;
    setSubmitting(true);
    setFeedbackBanner(null);
    try {
      const links = submissionLinks
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
      if (uploads.blocked) throw new Error('Finish uploading or clear the selected files before submitting.');
      await backendApi.submitTaskWork({
        taskId: submitTaskTarget.id,
        summary: submissionSummary,
        externalLinks: links,
        attachments: uploads.attachments.length ? uploads.attachments : submissionFiles,
        ...(uploads.attachments.length && { storageSubmissionId: uploads.version }),
        checklistAcknowledged,
      });
      const submittedTitle = submitTaskTarget.title;
      setSubmitTaskTarget(null);
      setSubmissionSummary('');
      setSubmissionLinks('');
      setSubmissionFiles([]);
      setChecklistAcknowledged(false);
      setFeedbackBanner({
        type: 'ok',
        text: `Work submitted for "${submittedTitle}". An appointed reviewer will evaluate it.`,
      });
    } catch (err) {
      setFeedbackBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to submit work.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleKanbanDrop = async (targetColumn: KanbanColumnId) => {
    if (!draggedTaskId) return;
    const item = enrichedTasks.find((e) => e.task.id === draggedTaskId);
    setDraggedTaskId(null);
    if (!item) return;

    if (item.isReadOnly) {
      setFeedbackBanner({ type: 'err', text: 'Archived session/project tasks are read-only.' });
      return;
    }

    const currentColumn = getKanbanColumnForStatus(item.status);
    if (currentColumn === targetColumn) return;

    if (targetColumn === 'completed') {
      setFeedbackBanner({
        type: 'err',
        text: 'Completed status cannot be dragged directly. Only authorized reviewers can approve submitted work.',
      });
      return;
    }

    if (targetColumn === 'revision_requested') {
      setFeedbackBanner({
        type: 'err',
        text: 'Only a reviewer can move a submission to Revision Requested.',
      });
      return;
    }

    if (item.status === 'approved' || item.status === 'rejected') {
      setFeedbackBanner({
        type: 'err',
        text: 'Finalized assignments cannot be moved backwards.',
      });
      return;
    }

    if (item.status === 'submitted' || item.status === 'under_review') {
      setFeedbackBanner({
        type: 'err',
        text: 'Submissions awaiting review cannot be dragged backwards while under evaluation.',
      });
      return;
    }

    if (targetColumn === 'in_progress') {
      await handleStatusChange(item, 'in_progress');
      return;
    }

    if (targetColumn === 'todo') {
      if (item.status === 'revision_required') {
        setFeedbackBanner({
          type: 'err',
          text: 'Revision-requested tasks must either move to In Progress or be Resubmitted with deliverables.',
        });
        return;
      }
      await handleStatusChange(item, 'assigned');
      return;
    }

    if (targetColumn === 'awaiting_review') {
      if (item.depCheck.blocked) {
        setFeedbackBanner({
          type: 'err',
          text: `Blocked by incomplete prerequisite: ${item.depCheck.unmetPrerequisites
            .map((p) => p.title)
            .join(', ')}.`,
        });
        return;
      }
      openSubmitModal(item.task);
    }
  };

  const viewTabs: Array<{ id: MyWorkViewKey; label: string; count: number; highlight?: 'rose' | 'amber' }> = [
    { id: 'all', label: 'All My Work', count: viewCounts.all },
    { id: 'todo', label: 'To Do', count: viewCounts.todo },
    { id: 'in_progress', label: 'In Progress', count: viewCounts.in_progress },
    { id: 'awaiting_review', label: 'Awaiting Review', count: viewCounts.awaiting_review },
    {
      id: 'revision_requested',
      label: 'Revision Requested',
      count: viewCounts.revision_requested,
      highlight: viewCounts.revision_requested > 0 ? 'amber' : undefined,
    },
    { id: 'approved', label: 'Approved / Completed', count: viewCounts.approved },
    { id: 'blocked', label: 'Blocked', count: viewCounts.blocked },
    {
      id: 'overdue',
      label: 'Overdue',
      count: viewCounts.overdue,
      highlight: viewCounts.overdue > 0 ? 'rose' : undefined,
    },
  ];

  const kanbanColumns: Array<{ id: KanbanColumnId; title: string; subtitle: string; border: string }> = [
    { id: 'todo', title: 'To Do', subtitle: 'Ready to begin', border: 'border-slate-300' },
    { id: 'in_progress', title: 'In Progress', subtitle: 'Active drafting / execution', border: 'border-sky-300' },
    { id: 'awaiting_review', title: 'Awaiting Review', subtitle: 'Submitted for feedback', border: 'border-indigo-300' },
    { id: 'revision_requested', title: 'Revision Requested', subtitle: 'Address feedback & resubmit', border: 'border-amber-300' },
    { id: 'completed', title: 'Approved / Closed', subtitle: 'Finalized by reviewer', border: 'border-emerald-300' },
  ];

  const openTaskDetails = (taskId: string) => {
    setInspectedTaskId(taskId);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('task', taskId);
    setSearchParams(nextParams, { replace: true });
  };

  const closeTaskDetails = () => {
    setInspectedTaskId(null);
    if (searchParams.has('task')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('task');
      setSearchParams(nextParams, { replace: true });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-navy-200 bg-navy-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-navy-900">
            <Sparkles className="h-3.5 w-3.5" /> Personal Member Workspace
          </span>
          <h1 className="mt-2 font-serif text-2xl sm:text-3xl font-bold text-navy-900">
            My Work &amp; Assignments
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track assigned project deliverables, standalone tasks, prerequisites, feedback, and deadlines.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-beige-300 bg-beige-100 p-1">
            <button
              type="button"
              onClick={() => void handleLayoutSwitch('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                layoutMode === 'list' ? 'bg-navy-900 text-white shadow-sm' : 'text-navy-800 hover:bg-white'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" /> List
            </button>
            <button
              type="button"
              onClick={() => void handleLayoutSwitch('kanban')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                layoutMode === 'kanban' ? 'bg-navy-900 text-white shadow-sm' : 'text-navy-800 hover:bg-white'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" /> Board
            </button>
          </div>
          <Link to="/projects" className="btn-secondary text-xs">
            <FolderKanban className="h-4 w-4" /> All Projects
          </Link>
        </div>
      </div>

      {feedbackBanner && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-sm ${
            feedbackBanner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <p>{feedbackBanner.text}</p>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="rounded p-1 hover:bg-black/5"
            aria-label="Dismiss notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* View Switcher Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {viewTabs.map((tab) => {
          const isActive = activeView === tab.id && !activeOnlyFilter;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveOnlyFilter(false);
                setActiveView(tab.id);
              }}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isActive
                  ? 'border-navy-900 bg-navy-900 text-white shadow-sm'
                  : tab.highlight === 'rose'
                    ? 'border-rose-200 bg-rose-50 text-rose-900 hover:bg-rose-100'
                    : tab.highlight === 'amber'
                      ? 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                      : 'border-beige-300 bg-white text-navy-900 hover:bg-beige-100'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  isActive ? 'bg-white/20 text-white' : 'bg-beige-200 text-navy-900'
                }`}
              >
                {tasksLoading ? '…' : tab.count}
              </span>
            </button>
          );
        })}
        {activeOnlyFilter && (
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-navy-300 bg-navy-50 px-3 py-2 text-xs font-semibold text-navy-900">
            Active Assignments Only
            <button
              type="button"
              onClick={() => setActiveOnlyFilter(false)}
              className="rounded p-0.5 hover:bg-navy-100"
              aria-label="Clear active assignments filter"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        )}
      </div>

      {/* Filters & Search */}
      <div className="card space-y-3 p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search task title, instructions, milestone..."
              className="input-field pl-9 text-xs"
            />
          </div>

          <select
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="input-field text-xs lg:col-span-3"
            aria-label="Filter by project"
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
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="input-field text-xs lg:col-span-2"
            aria-label="Filter by priority"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="input-field text-xs lg:col-span-3"
            aria-label="Sort assignments"
          >
            <option value="deadline_asc">Sort: Earliest Deadline</option>
            <option value="priority_desc">Sort: Highest Priority</option>
            <option value="updated_desc">Sort: Recently Updated</option>
            <option value="credits_desc">Sort: Highest Credits</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setShowMoreFilters((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-beige-300 bg-beige-50 px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-beige-100"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {showMoreFilters ? 'Hide More Filters' : 'More Filters'}
            {secondaryFilterCount > 0 && (
              <span className="rounded-full bg-navy-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {secondaryFilterCount}
              </span>
            )}
          </button>

          {hasAnyActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-beige-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-beige-100"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Filters
            </button>
          )}
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-1 gap-3 border-t border-beige-200 pt-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              value={teamFilter}
              onChange={(e) => setTeamFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter by team"
            >
              <option value="all">All Teams</option>
              {filterOptions.teams.map((tm) => (
                <option key={tm} value={tm}>
                  Team: {tm}
                </option>
              ))}
            </select>

            <select
              value={deadlineFilter}
              onChange={(e) => setDeadlineFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter by deadline window"
            >
              <option value="all">All Deadlines</option>
              <option value="overdue">Overdue Only</option>
              <option value="due_today">Due Today</option>
              <option value="due_soon">Due Within {windowDays} Days</option>
              <option value="no_deadline">No Deadline</option>
            </select>

            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter by linked event"
            >
              <option value="all">All Linked Events</option>
              {filterOptions.events.map(([id, title]) => (
                <option key={id} value={id}>
                  Event: {title}
                </option>
              ))}
            </select>

            <select
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter by workflow stage"
            >
              <option value="all">All Workflow Stages</option>
              {filterOptions.stages.map((st) => (
                <option key={st} value={st}>
                  Stage: {st}
                </option>
              ))}
            </select>

            <select
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value)}
              className="input-field text-xs"
              aria-label="Filter by academic session"
            >
              <option value="all">All Sessions</option>
              {sessions.map((ses) => (
                <option key={ses.id} value={ses.id}>
                  {ses.label} {ses.status === 'archived' ? '(Archived)' : ''}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* All-work-completed celebratory notice when viewing completed history */}
      {allSessionWorkCompleted && filteredTasks.length > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <p className="font-medium">
            All assigned work for this academic session has been completed and finalized.
          </p>
        </div>
      )}

      {/* Distinct Loading, Error, Permission, Empty, and Completed States */}
      {tasksLoading ? (
        <div className="card p-10 text-center space-y-3" role="status" aria-live="polite">
          <RefreshCw className="mx-auto h-9 w-9 animate-spin text-navy-700" />
          <h2 className="font-serif text-xl font-bold text-navy-900">Loading your assignments…</h2>
          <p className="mx-auto max-w-md text-xs text-slate-600">
            Fetching your active tasks, project milestones, and review statuses.
          </p>
        </div>
      ) : isTasksPermissionDenied ? (
        <div className="card border-rose-200 bg-rose-50/40 p-10 text-center space-y-3">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" />
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Permission denied loading assignments
          </h2>
          <p className="mx-auto max-w-md text-xs text-slate-700">
            {tasksSyncError?.friendlyMessage ||
              'Your account does not currently have active assignment read access.'}
          </p>
          <button type="button" onClick={retrySync} className="btn-secondary mx-auto text-xs">
            <RefreshCw className="h-3.5 w-3.5" /> Retry Sync
          </button>
        </div>
      ) : tasksSyncError ? (
        <div className="card border-amber-200 bg-amber-50/50 p-10 text-center space-y-3">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" />
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Unable to load assignments right now
          </h2>
          <p className="mx-auto max-w-md text-xs text-slate-700">{tasksSyncError.friendlyMessage}</p>
          <button type="button" onClick={retrySync} className="btn-primary mx-auto text-xs">
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      ) : allMyAssignedTasks.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <ClipboardCheck className="mx-auto h-10 w-10 text-navy-600" />
          <h2 className="font-serif text-xl font-bold text-navy-900">No assigned work yet</h2>
          <p className="mx-auto max-w-md text-xs text-slate-600">
            You do not have any tasks assigned to your account yet. Explore active Projects or Society Events to collaborate with your team.
          </p>
          <div className="flex justify-center gap-2 pt-1">
            <Link to="/projects" className="btn-secondary text-xs">
              <FolderKanban className="h-3.5 w-3.5" /> Browse Projects
            </Link>
          </div>
        </div>
      ) : filteredTasks.length === 0 ? (
        allSessionWorkCompleted && !hasAnyActiveFilters ? (
          <div className="card border-emerald-200 bg-emerald-50/30 p-10 text-center space-y-3">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <h2 className="font-serif text-xl font-bold text-navy-900">All work completed</h2>
            <p className="mx-auto max-w-md text-xs text-slate-600">
              Every assignment in this session is approved or closed. Switch to Approved / Completed to inspect your history.
            </p>
          </div>
        ) : (
          <div className="card p-10 text-center space-y-3">
            <Search className="mx-auto h-10 w-10 text-slate-400" />
            <h2 className="font-serif text-xl font-bold text-navy-900">
              No matching filtered assignments
            </h2>
            <p className="mx-auto max-w-md text-xs text-slate-600">
              Your account has {sessionScopedMyTasks.length} assignment
              {sessionScopedMyTasks.length === 1 ? '' : 's'} in this session, but none match the active view or filters.
            </p>
            <button type="button" onClick={resetAllFilters} className="btn-primary mx-auto text-xs">
              <RotateCcw className="h-3.5 w-3.5" /> Reset Filters
            </button>
          </div>
        )
      ) : layoutMode === 'list' ? (
        <div className="space-y-4">
          {filteredTasks.map((item) => {
            const { task, status, depCheck, deadlineEval, project, event, milestoneTitle } = item;
            const canSubmit =
              !item.isReadOnly &&
              !depCheck.blocked &&
              status !== 'approved' &&
              status !== 'rejected' &&
              status !== 'submitted' &&
              status !== 'under_review';
            const canStart =
              !item.isReadOnly &&
              !depCheck.blocked &&
              (status === 'assigned' || status === 'revision_required');

            return (
              <div
                key={task.id}
                className={`card p-5 transition ${
                  status === 'revision_required'
                    ? 'border-amber-300 bg-amber-50/20'
                    : deadlineEval.isOverdueForMember
                      ? 'border-rose-300 bg-rose-50/20'
                      : ''
                }`}
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    {/* Top badges */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${STATUS_BADGE_MAP[status]}`}
                      >
                        {item.stageLabel}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${PRIORITY_BADGE_MAP[task.priority]}`}
                      >
                        {task.priority}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${TONE_CLASS_MAP[deadlineEval.tone]}`}
                      >
                        <CalendarClock className="h-3 w-3" /> {deadlineEval.label} ({deadlineEval.formattedDate})
                      </span>
                      {task.isRequiredForCompletion === false && (
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
                          Optional Task
                        </span>
                      )}
                      {item.isReadOnly && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          <Lock className="h-3 w-3" /> Archived Read-Only
                        </span>
                      )}
                    </div>

                    <div>
                      <h2 className="font-serif text-lg font-bold text-navy-900">{task.title}</h2>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        {project ? (
                          <Link
                            to={`/projects/${project.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:underline"
                          >
                            <FolderKanban className="h-3.5 w-3.5" /> {project.title}
                          </Link>
                        ) : event ? (
                          <Link
                            to={`/events?event=${event.id}`}
                            className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:underline"
                          >
                            Event: {event.title}
                          </Link>
                        ) : (
                          <span className="rounded bg-beige-100 px-2 py-0.5 font-medium text-navy-800">
                            Standalone Society Task
                          </span>
                        )}
                        {milestoneTitle && (
                          <span>
                            Milestone: <strong className="text-navy-900">{milestoneTitle}</strong>
                          </span>
                        )}
                        {task.teamName && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" /> {task.teamName}
                            {item.leaderInfo ? ` (Lead: ${item.leaderInfo.name})` : ''}
                          </span>
                        )}
                        <span>
                          Credits: <strong className="text-navy-900">{task.creditValue}</strong>
                        </span>
                        {task.assignedTo.length > 1 && (
                          <span className="text-slate-500">
                            Team Shared ({task.assignedTo.length} assignees)
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-slate-700">
                      {task.instructions || task.description}
                    </p>

                    {item.reviewerNames.length > 0 && (
                      <p className="text-[11px] text-slate-600">
                        Appointed Reviewers:{' '}
                        <span className="font-semibold text-navy-800">
                          {item.reviewerNames.join(', ')}
                        </span>
                      </p>
                    )}

                    {/* Blocked Prerequisite Warning */}
                    {depCheck.blocked && status !== 'approved' && status !== 'rejected' && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                        <div>
                          <p className="font-semibold">Blocked by incomplete prerequisite task(s)</p>
                          <p className="mt-0.5 text-amber-900">
                            Waiting for approval on:{' '}
                            {depCheck.unmetPrerequisites.map((p) => p.title).join(', ') ||
                              'Prerequisite task'}
                            .
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Revision / Reviewer Feedback */}
                    {item.latestReviewNotes &&
                      (status === 'revision_required' || status === 'rejected' || status === 'approved') && (
                        <div
                          className={`rounded-xl border p-3 text-xs ${
                            status === 'revision_required'
                              ? 'border-amber-300 bg-amber-50 text-amber-950'
                              : status === 'approved'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                                : 'border-rose-200 bg-rose-50 text-rose-950'
                          }`}
                        >
                          <p className="flex items-center gap-1.5 font-semibold">
                            <MessageSquareWarning className="h-3.5 w-3.5" /> Reviewer Feedback
                            {item.latestSub?.reviewedAt
                              ? ` (${formatDateInTimezone(item.latestSub.reviewedAt, tz)})`
                              : ''}
                          </p>
                          <p className="mt-1">{item.latestReviewNotes}</p>
                        </div>
                      )}

                    {/* Inline Subtasks */}
                    {task.subtasks && task.subtasks.length > 0 && (
                      <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-navy-800">
                          Checklist Subtasks ({task.subtasks.filter((s) => s.completed).length}/
                          {task.subtasks.length})
                        </p>
                        <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {task.subtasks.map((st) => (
                            <label
                              key={st.id}
                              className="flex cursor-pointer items-center gap-2 rounded-lg border border-beige-200 bg-white px-2.5 py-1.5 text-xs"
                            >
                              <input
                                type="checkbox"
                                checked={st.completed}
                                disabled={
                                  busyTaskId === task.id ||
                                  item.isReadOnly ||
                                  status === 'approved' ||
                                  status === 'rejected'
                                }
                                onChange={() => void handleToggleSubtask(task.id, st.id)}
                              />
                              <span className={st.completed ? 'line-through text-slate-400' : 'text-navy-900'}>
                                {st.title}
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right column: Personal progress & contextual actions */}
                  <div className="flex shrink-0 flex-col gap-3 lg:w-64">
                    <div className="rounded-xl border border-beige-200 bg-beige-50 p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-navy-800">My Task Progress</span>
                        <span className="font-bold text-navy-900">{item.progressPercent}%</span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-beige-200">
                        <div
                          className={`h-full rounded-full transition-all ${
                            status === 'approved'
                              ? 'bg-emerald-600'
                              : status === 'revision_required'
                                ? 'bg-amber-500'
                                : 'bg-navy-800'
                          }`}
                          style={{ width: `${item.progressPercent}%` }}
                        />
                      </div>
                      {item.taskSubs.length > 0 && (
                        <p className="mt-2 text-[11px] text-slate-600">
                          {item.taskSubs.length} submission{item.taskSubs.length === 1 ? '' : 's'} logged
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col gap-2">
                      {canStart && status === 'assigned' && (
                        <button
                          type="button"
                          disabled={busyTaskId === task.id}
                          onClick={() => void handleStatusChange(item, 'in_progress')}
                          className="btn-secondary w-full justify-center text-xs"
                        >
                          <Clock className="h-3.5 w-3.5" /> Start Work
                        </button>
                      )}

                      {canSubmit && (
                        <button
                          type="button"
                          onClick={() => openSubmitModal(task)}
                          className="btn-primary w-full justify-center text-xs"
                        >
                          {status === 'revision_required' ? (
                            <>
                              <RotateCcw className="h-3.5 w-3.5" /> Resubmit Revision
                            </>
                          ) : (
                            <>
                              <Send className="h-3.5 w-3.5" /> Submit Work
                            </>
                          )}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openTaskDetails(task.id)}
                        className="btn-secondary w-full justify-center text-xs"
                      >
                        <Info className="h-3.5 w-3.5" /> View Details &amp; History
                      </button>

                      {project && (
                        <Link
                          to={`/projects/${project.id}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-beige-300 bg-white px-3 py-2 text-xs font-semibold text-navy-900 hover:bg-beige-100"
                        >
                          Open Related Project <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Personal Kanban View (workflow-restricted) */
        <div className="space-y-3">
          <div className="rounded-xl border border-navy-200 bg-navy-50 px-4 py-2.5 text-xs text-navy-900">
            <strong>Workflow-Protected Kanban:</strong> Moving a card to <em>Awaiting Review</em> opens
            the required submission checklist. Only appointed reviewers may approve or finalize work.
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
            {kanbanColumns.map((col) => {
              const colItems = filteredTasks.filter(
                (item) => getKanbanColumnForStatus(item.status) === col.id,
              );
              return (
                <div
                  key={col.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void handleKanbanDrop(col.id)}
                  className={`flex min-h-[280px] flex-col rounded-2xl border ${col.border} bg-beige-50/70 p-3`}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-bold uppercase tracking-wider text-navy-900">
                        {col.title}
                      </h3>
                      <p className="text-[11px] text-slate-500">{col.subtitle}</p>
                    </div>
                    <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-navy-900 shadow-sm">
                      {colItems.length}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {colItems.map((item) => {
                      const { task, status, deadlineEval, depCheck, project } = item;
                      const draggable =
                        !item.isReadOnly &&
                        status !== 'approved' &&
                        status !== 'rejected' &&
                        status !== 'submitted' &&
                        status !== 'under_review';
                      return (
                        <div
                          key={task.id}
                          draggable={draggable}
                          onDragStart={() => setDraggedTaskId(task.id)}
                          className="rounded-xl border border-beige-300 bg-white p-3 shadow-sm transition hover:border-navy-300"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-navy-900 leading-snug">
                              {task.title}
                            </p>
                            <span
                              className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-bold uppercase ${PRIORITY_BADGE_MAP[task.priority]}`}
                            >
                              {task.priority}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 truncate">
                            {project ? project.title : 'Standalone Task'}
                            {task.teamName ? ` • ${task.teamName}` : ''}
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TONE_CLASS_MAP[deadlineEval.tone]}`}
                            >
                              {deadlineEval.label}
                            </span>
                            {depCheck.blocked && status !== 'approved' && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                Blocked
                              </span>
                            )}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            {!item.isReadOnly && !depCheck.blocked && status === 'assigned' && (
                              <button
                                type="button"
                                disabled={busyTaskId === task.id}
                                onClick={() => void handleStatusChange(item, 'in_progress')}
                                className="rounded-lg border border-navy-200 bg-navy-50 px-2 py-1 text-[11px] font-semibold text-navy-900 hover:bg-navy-100"
                              >
                                Start
                              </button>
                            )}
                            {!item.isReadOnly &&
                              !depCheck.blocked &&
                              (status === 'assigned' ||
                                status === 'in_progress' ||
                                status === 'revision_required') && (
                                <button
                                  type="button"
                                  onClick={() => openSubmitModal(task)}
                                  className="rounded-lg bg-navy-900 px-2 py-1 text-[11px] font-semibold text-white hover:bg-navy-800"
                                >
                                  {status === 'revision_required' ? 'Resubmit' : 'Submit'}
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => openTaskDetails(task.id)}
                              className="rounded-lg border border-beige-300 bg-beige-50 px-2 py-1 text-[11px] font-semibold text-navy-900 hover:bg-beige-100"
                            >
                              Inspect
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Task Detail Inspector Modal */}
      {inspectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-beige-300 bg-white p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${STATUS_BADGE_MAP[inspectedItem.status]}`}
                  >
                    {inspectedItem.stageLabel}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${TONE_CLASS_MAP[inspectedItem.deadlineEval.tone]}`}
                  >
                    {inspectedItem.deadlineEval.label} ({inspectedItem.deadlineEval.formattedDate})
                  </span>
                </div>
                <h2 className="mt-2 font-serif text-2xl font-bold text-navy-900">
                  {inspectedItem.task.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeTaskDetails}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
                aria-label="Close task details"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-beige-200 bg-beige-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="text-slate-500">Project / Context</p>
                <p className="font-semibold text-navy-900">
                  {inspectedItem.project
                    ? inspectedItem.project.title
                    : inspectedItem.event
                      ? inspectedItem.event.title
                      : 'Standalone Society Task'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Milestone / Team</p>
                <p className="font-semibold text-navy-900">
                  {[inspectedItem.milestoneTitle, inspectedItem.task.teamName].filter(Boolean).join(' • ') ||
                    'General Assignment'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Workflow Template</p>
                <p className="font-semibold text-navy-900">
                  {inspectedItem.task.workflowSnapshot?.name || 'Standard Workflow'} (v
                  {inspectedItem.task.workflowVersionNumber || 1})
                </p>
              </div>
              <div>
                <p className="text-slate-500">Awardable Credits</p>
                <p className="font-semibold text-navy-900">{inspectedItem.task.creditValue} credits</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                Instructions &amp; Deliverable Scope
              </h3>
              <p className="whitespace-pre-line text-sm text-slate-700">
                {inspectedItem.task.instructions || inspectedItem.task.description}
              </p>
            </div>

            {inspectedItem.task.workflowSnapshot?.stages && inspectedItem.task.workflowSnapshot.stages.length > 0 && (
              <div className="rounded-xl border border-navy-200 bg-navy-50/60 p-3.5 text-xs text-navy-900 space-y-1">
                <p className="font-bold">Pinned Workflow Stages</p>
                <div className="flex flex-wrap gap-1.5">
                  {inspectedItem.task.workflowSnapshot.stages.map((st) => (
                    <span
                      key={st.id}
                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        st.id === inspectedItem.state?.currentStageId
                          ? 'border-navy-900 bg-navy-900 font-bold text-white'
                          : 'border-navy-200 bg-white text-navy-800'
                      }`}
                    >
                      {st.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Submission & Review History */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                My Submission &amp; Revision History ({inspectedItem.taskSubs.length})
              </h3>
              {inspectedItem.taskSubs.length === 0 ? (
                <p className="rounded-xl border border-beige-200 bg-beige-50 p-3 text-xs text-slate-600">
                  No submissions uploaded yet for this assignment.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {inspectedItem.taskSubs.map((sub, idx) => (
                    <div
                      key={sub.id}
                      className="rounded-xl border border-beige-200 bg-beige-50/60 p-3.5 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-navy-900">
                          Submission #{inspectedItem.taskSubs.length - idx} •{' '}
                          {formatDateInTimezone(sub.submittedAt, tz)}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE_MAP[sub.status]}`}
                        >
                          {sub.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-slate-700">{sub.summary}</p>
                      <SubmissionResources submission={sub} />
                      {sub.reviewNotes && (
                        <div className="rounded-lg border border-beige-300 bg-white p-2.5">
                          <p className="font-semibold text-navy-900">
                            Reviewer Note ({sub.reviewedByName || 'Reviewer'}):
                          </p>
                          <p className="mt-0.5 text-slate-700">{sub.reviewNotes}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {!inspectedItem.isReadOnly &&
                !inspectedItem.depCheck.blocked &&
                inspectedItem.status !== 'approved' &&
                inspectedItem.status !== 'rejected' &&
                inspectedItem.status !== 'submitted' &&
                inspectedItem.status !== 'under_review' && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = inspectedItem.task;
                      closeTaskDetails();
                      openSubmitModal(target);
                    }}
                    className="btn-primary text-xs"
                  >
                    <Send className="h-3.5 w-3.5" />{' '}
                    {inspectedItem.status === 'revision_required' ? 'Resubmit Work' : 'Submit Work'}
                  </button>
                )}
              <button type="button" onClick={closeTaskDetails} className="btn-secondary text-xs">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Submit Work Modal */}
      {submitTaskTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSubmitWork}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-beige-300 bg-white p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {submitTaskTarget.assigneeStates?.[uid]?.status === 'revision_required'
                  ? 'Resubmit Revised Work'
                  : 'Submit Completed Work'}
              </h2>
              <button
                type="button"
                onClick={() => setSubmitTaskTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs font-semibold text-navy-800">{submitTaskTarget.title}</p>

            {(() => {
              const latestNotes = mySubmissionsByTask.get(submitTaskTarget.id)?.[0]?.reviewNotes;
              if (
                submitTaskTarget.assigneeStates?.[uid]?.status !== 'revision_required' ||
                !latestNotes
              ) {
                return null;
              }
              return (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                  <p className="font-bold">Requested Revision Notes:</p>
                  <p className="mt-1">{latestNotes}</p>
                </div>
              );
            })()}

            {submitTaskTarget.workflowSnapshot && (
              <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3 text-xs text-navy-900 space-y-1">
                <p className="font-semibold">
                  Workflow: {submitTaskTarget.workflowSnapshot.name} (v
                  {submitTaskTarget.workflowVersionNumber || 1})
                </p>
                <p className="text-[11px] text-slate-700">
                  Requirements:
                  {submitTaskTarget.workflowSnapshot.submissionRequirements?.requireSummary
                    ? ` Summary (${submitTaskTarget.workflowSnapshot.submissionRequirements?.minSummaryLength || 0}+ chars)`
                    : ' Summary optional'}
                  {submitTaskTarget.workflowSnapshot.submissionRequirements?.requireAttachment
                    ? ' • File attachment required'
                    : ''}
                  {submitTaskTarget.workflowSnapshot.submissionRequirements?.requireExternalLink
                    ? ' • External link required'
                    : ''}
                </p>
              </div>
            )}

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Work Summary &amp; Deliverables
              </label>
              <textarea
                required={submitTaskTarget.workflowSnapshot?.submissionRequirements?.requireSummary !== false}
                minLength={submitTaskTarget.workflowSnapshot?.submissionRequirements?.minSummaryLength || 0}
                rows={4}
                value={submissionSummary}
                onChange={(e) => setSubmissionSummary(e.target.value)}
                className="input-field mt-1"
                placeholder="Describe completed work, changes made, and verification notes..."
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Reference Links{' '}
                {submitTaskTarget.workflowSnapshot?.submissionRequirements?.requireExternalLink
                  ? '(Required)'
                  : '(Optional, one URL per line)'}
              </label>
              <textarea
                required={Boolean(submitTaskTarget.workflowSnapshot?.submissionRequirements?.requireExternalLink)}
                rows={2}
                value={submissionLinks}
                onChange={(e) => setSubmissionLinks(e.target.value)}
                className="input-field mt-1"
                placeholder="https://..."
              />
            </div>

            {submitTaskTarget.workflowSnapshot?.submissionRequirements?.checklistPrompt && (
              <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
                <input
                  type="checkbox"
                  required
                  checked={checklistAcknowledged}
                  onChange={(e) => setChecklistAcknowledged(e.target.checked)}
                  className="mt-0.5"
                />
                <span>{submitTaskTarget.workflowSnapshot.submissionRequirements.checklistPrompt}</span>
              </label>
            )}

            {!uploads.enabled && !uploads.files.length && (
            <div>
              <label
                className={`btn-secondary text-xs ${
                  STORAGE_UPLOADS_ENABLED ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                }`}
              >
                <FileUp className="h-4 w-4" />
                {STORAGE_UPLOADS_ENABLED
                  ? `Upload Supporting Files (${submissionFiles.length})`
                  : 'File Upload Disabled on Spark (Use Reference Links Above)'}
                <input
                  type="file"
                  className="hidden"
                  disabled={!STORAGE_UPLOADS_ENABLED}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadFile(f);
                  }}
                />
              </label>
              {submissionFiles.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {submissionFiles.map((f, i) => (
                    <li key={i}>• {f.name}</li>
                  ))}
                </ul>
              )}
            </div>
            )}

            <SubmissionUploadControls uploads={uploads} disabled={submitting} />
            <SubmissionDraftControls
              key={`${uid}:${submitTaskTarget.id}`}
              uid={uid}
              taskId={submitTaskTarget.id}
              value={{ summary: submissionSummary, links: submissionLinks, checklistAcknowledged: checklistAcknowledged }}
              onRestore={(draft) => {
                setSubmissionSummary(draft.summary);
                setSubmissionLinks(draft.links);
                setChecklistAcknowledged(draft.checklistAcknowledged);
              }}
              disabled={submitting}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubmitTaskTarget(null)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting || uploads.blocked} className="btn-primary text-xs">
                <ClipboardCheck className="h-4 w-4" />{' '}
                {submitting ? 'Submitting...' : 'Submit for Review'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
