import { SubmissionUploadControls, useSubmissionUploads } from '@/components/tasks/SubmissionUploads';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Lock,
  Plus,
  Save,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import {
  computeProjectProgress,
  isTaskDependencyBlocked,
  subscribeProjectMilestonesForProject,
  subscribeProjectUpdatesForProject,
} from '@/services/db/projects.repo';
import { backendApi } from '@/services/functions/backendApi';
import { SubmissionDraftControls } from '@/components/tasks/SubmissionDraftControls';
import { SubmissionResources } from '@/components/tasks/SubmissionResources';
import {
  ProjectContributionsTab,
  ProjectDiscussionsTab,
  ProjectKanbanTab,
  ProjectMilestonesTab,
  ProjectOverviewTab,
  ProjectStatusBadge,
  ProjectTeamsTab,
} from '@/components/projects/ProjectWorkspaceTabs';
import { PriorityBadge, TaskStatusBadge } from '@/components/ui/Badges';
import { ConfirmActionModal } from '@/components/admin/ConfirmActionModal';
import { SaveFeedback, type SaveFeedbackMessage } from '@/components/ui/SaveFeedback';
import { formatDisplayDateTime } from '@/utils/dateFormat';
import { formatFriendlyError, type FormattedErrorDetail } from '@/utils/errorMessages';
import type {
  ProjectLifecycleStatus,
  ProjectMilestone,
  ProjectTeamAllocation,
  ProjectUpdate,
  SocietyTask,
  TaskPriority,
  TaskSubmission,
  TaskWorkflowStatus,
} from '@/types/domain';

type WorkspaceTab =
  | 'overview'
  | 'teams'
  | 'tasks'
  | 'kanban'
  | 'timeline'
  | 'submissions'
  | 'discussions'
  | 'contributions'
  | 'settings';

export const ProjectWorkspacePage: React.FC = () => {
  const { projectId = '' } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const { effectiveRole, identity } = useAuth();
  const {
    projects,
    tasks,
    submissions,
    creditTransactions,
    workflowTemplates,
    members,
    myPermissions,
    hasPermission,
    isViewingHistoricalSession,
  } = usePortalData();

  const uid = identity?.uid || '';
  const project = useMemo(() => projects.find((p) => p.id === projectId) || null, [projects, projectId]);
  const projectTasks = useMemo(
    () => tasks.filter((t) => t.projectId === projectId),
    [tasks, projectId],
  );
  const projectSubmissions = useMemo(
    () =>
      submissions.filter(
        (s) => s.projectId === projectId || projectTasks.some((t) => t.id === s.taskId),
      ),
    [submissions, projectId, projectTasks],
  );
  const projectCredits = useMemo(
    () => creditTransactions.filter((tx) => tx.projectId === projectId),
    [creditTransactions, projectId],
  );

  const canManageProjects = hasPermission('projects.manage');
  const canReviewGlobal = hasPermission('submissions.review');
  const canViewAllProjectTasks = Boolean(
    canManageProjects ||
    hasPermission('tasks.manage') ||
    hasPermission('tasks.view_all') ||
    project?.coordinatorUids.includes(uid),
  );
  const isCoordinator = Boolean(project?.coordinatorUids.includes(uid));
  const isAnyTeamLeader = Boolean(project?.leaderUids.includes(uid));
  const canCoordinate = canManageProjects || isCoordinator;
  const canSeeRestrictedUpdates = canManageProjects || isCoordinator || isAnyTeamLeader;

  const [milestones, setMilestones] = useState<ProjectMilestone[]>([]);
  const [updates, setUpdates] = useState<ProjectUpdate[]>([]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');

  // Task filtering inside Tasks & Subtasks tab
  const [taskSearch, setTaskSearch] = useState('');
  const [taskTeamFilter, setTaskTeamFilter] = useState('all');
  const [taskMilestoneFilter, setTaskMilestoneFilter] = useState('all');
  const [taskSort, setTaskSort] = useState<'deadline' | 'priority'>('deadline');

  // Modals & action state
  const [showAddTaskModal, setShowAddTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskTeamId, setTaskTeamId] = useState('');
  const [taskMilestoneId, setTaskMilestoneId] = useState('');
  const [taskDeps, setTaskDeps] = useState<string[]>([]);
  const [taskWorkflowVerId, setTaskWorkflowVerId] = useState('');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskDeadline, setTaskDeadline] = useState('');
  const [taskCredits, setTaskCredits] = useState(20);
  const [taskReviewerUids, setTaskReviewerUids] = useState<string[]>([]);
  const [taskRequired, setTaskRequired] = useState(true);
  const [taskSubtasksText, setTaskSubtasksText] = useState('');

  const [showMilestoneModal, setShowMilestoneModal] = useState(false);
  const [msTitle, setMsTitle] = useState('');
  const [msDesc, setMsDesc] = useState('');
  const [msOrder, setMsOrder] = useState(1);
  const [msDueDate, setMsDueDate] = useState('');
  const [msDeps, setMsDeps] = useState<string[]>([]);

  const [submitTaskTarget, setSubmitTaskTarget] = useState<SocietyTask | null>(null);
  const uploads = useSubmissionUploads(submitTaskTarget?.id);
  const [subSummary, setSubSummary] = useState('');
  const [subLinks, setSubLinks] = useState('');
  const [subChecklistAck, setSubChecklistAck] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<TaskSubmission | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');

  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [dupTitle, setDupTitle] = useState('');
  const [dupStart, setDupStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [dupDeadline, setDupDeadline] = useState(() => new Date(Date.now() + 24 * 86_400_000).toISOString().slice(0, 10));
  const [dupKeepTeams, setDupKeepTeams] = useState(true);

  const [showArchiveConfirm, setShowArchiveConfirm] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [settingsTitle, setSettingsTitle] = useState('');
  const [settingsDesc, setSettingsDesc] = useState('');
  const [settingsObjectives, setSettingsObjectives] = useState('');
  const [settingsStatus, setSettingsStatus] = useState<ProjectLifecycleStatus>('active');
  const [settingsTeams, setSettingsTeams] = useState<ProjectTeamAllocation[]>([]);
  const [settingsCoordinatorUids, setSettingsCoordinatorUids] = useState<string[]>([]);
  const [templateName, setTemplateName] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<FormattedErrorDetail | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedbackMessage | null>(null);
  const setNotice = (message: string | null) => setSaveFeedback(message ? { message } : null);
  const savingTask = useRef(false);
  const [projectionReview, setProjectionReview] = useState<{
    projectTitle: string;
    coordinatorUids: string[];
    coordinatorCount: number;
    totalTaskCount: number;
    tasksNeedingUpdate: number;
    totalSubmissionCount: number;
    submissionsNeedingUpdate: number;
  } | null>(null);
  const [projectionBusy, setProjectionBusy] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setSaveFeedback(null);
  }, [projectId]);

  useEffect(() => {
    if (!state?.projectSaveFeedback) return;
    setSaveFeedback(state.projectSaveFeedback);
    navigate(pathname, { replace: true });
  }, [navigate, pathname, state]);

  useEffect(() => {
    if (!projectId) return;
    const u1 = subscribeProjectMilestonesForProject(projectId, setMilestones, () => setMilestones([]));
    const u2 = subscribeProjectUpdatesForProject(
      projectId,
      canSeeRestrictedUpdates,
      setUpdates,
      () => setUpdates([]),
    );
    return () => {
      u1();
      u2();
    };
  }, [projectId, canSeeRestrictedUpdates]);

  useEffect(() => {
    if (!project) return;
    setSettingsTitle(project.title);
    setSettingsDesc(project.description);
    setSettingsObjectives(project.objectives.join('\n'));
    setSettingsStatus(project.status);
    setSettingsTeams(project.teams.map((team) => ({ ...team, memberUids: [...team.memberUids] })));
    setSettingsCoordinatorUids([...project.coordinatorUids]);
    setDupTitle(`${project.title} (Next Edition)`);
    setTemplateName(`${project.title} Blueprint`);
  }, [project]);

  const activeMembers = useMemo(() => members.filter((m) => m.status === 'active'), [members]);
  const publishedWorkflows = useMemo(
    () => workflowTemplates.filter((w) => w.status === 'published' && Boolean(w.latestPublishedVersionId)),
    [workflowTemplates],
  );

  const report = useMemo(() => {
    if (!project) return null;
    return computeProjectProgress(project, projectTasks, milestones, projectCredits, {
      canViewAllProjectTasks,
      viewerUid: uid,
    });
  }, [project, projectTasks, milestones, projectCredits, canViewAllProjectTasks, uid]);

  const filteredTasks = useMemo(() => {
    const priorityRank: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
    return projectTasks
      .filter((t) => {
        if (taskTeamFilter !== 'all' && t.teamId !== taskTeamFilter && t.teamName !== taskTeamFilter) {
          return false;
        }
        if (taskMilestoneFilter !== 'all' && t.milestoneId !== taskMilestoneFilter) return false;
        if (taskSearch.trim()) {
          const q = taskSearch.trim().toLowerCase();
          if (!t.title.toLowerCase().includes(q) && !t.description.toLowerCase().includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        taskSort === 'priority'
          ? priorityRank[a.priority] - priorityRank[b.priority]
          : new Date(a.deadline).getTime() - new Date(b.deadline).getTime(),
      );
  }, [projectTasks, taskTeamFilter, taskMilestoneFilter, taskSearch, taskSort]);

  if (!project || !report) {
    return (
      <div className="portal-card p-8 space-y-3">
        <Link to="/projects" className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-800 hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Projects
        </Link>
        <p className="text-sm font-semibold text-navy-900">Project not found or outside your access scope.</p>
      </div>
    );
  }

  const tabs: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'overview', label: '1. Overview' },
    { id: 'teams', label: `2. Teams (${project.teams.length})` },
    { id: 'tasks', label: `3. Tasks (${projectTasks.length})` },
    { id: 'kanban', label: '4. Kanban Board' },
    { id: 'timeline', label: `5. Milestones (${milestones.length})` },
    { id: 'submissions', label: `6. Reviews (${projectSubmissions.length})` },
    { id: 'discussions', label: `7. Discussions (${updates.length})` },
    { id: 'contributions', label: '8. Contributions & Credits' },
    { id: 'settings', label: '9. Project Settings' },
  ];

  const openAddTask = () => {
    if (busy) return;
    savingTask.current = false;
    setError(null);
    setTaskTitle('');
    setTaskDesc('');
    setTaskTeamId(project.teams[0]?.teamId || '');
    setTaskMilestoneId(milestones[0]?.id || '');
    setTaskDeps([]);
    setTaskWorkflowVerId(publishedWorkflows[0]?.latestPublishedVersionId || '');
    setTaskPriority('medium');
    setTaskDeadline(project.deadline.slice(0, 16));
    setTaskCredits(20);
    setTaskReviewerUids([]);
    setTaskRequired(true);
    setTaskSubtasksText('');
    setShowAddTaskModal(true);
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTask.current) return;
    savingTask.current = true;
    setBusy(true);
    setError(null);
    setSaveFeedback(null);
    try {
      const team = project.teams.find((t) => t.teamId === taskTeamId);
      const subtasks = taskSubtasksText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 25)
        .map((label, idx) => ({ id: `sub_${Date.now()}_${idx}`, title: label, completed: false }));

      const result = await backendApi.createOrUpdateTask({
        title: taskTitle,
        description: taskDesc,
        projectId: project.id,
        milestoneId: taskMilestoneId || undefined,
        dependsOnTaskIds: taskDeps,
        isRequiredForCompletion: taskRequired,
        subtasks,
        teamId: team?.teamId,
        teamName: team?.teamName,
        leaderUid: team?.leaderUid || uid,
        reviewerUids: taskReviewerUids,
        assignedTo: team?.memberUids || [uid],
        priority: taskPriority,
        deadline: new Date(taskDeadline).toISOString(),
        creditValue: taskCredits,
        workflowVersionId: taskWorkflowVerId || undefined,
      });
      setShowAddTaskModal(false);
      setSaveFeedback({ message: 'Task linked to project successfully.', warnings: result.warnings });
    } catch (err) {
      savingTask.current = false;
      setError(formatFriendlyError(err, 'Unable to create project task.', 'ProjectWorkspace.addTask'));
    } finally {
      setBusy(false);
    }
  };

  const handleKanbanMove = async (
    task: SocietyTask,
    targetStatus: TaskWorkflowStatus,
    submissionId?: string,
  ) => {
    setBusy(true);
    setError(null);
    try {
      await backendApi.moveProjectTaskKanbanStage({
        task,
        siblingTasks: projectTasks,
        targetStatus,
        callerUid: uid,
        submissionId,
      });
      setNotice(`Task "${task.title}" moved cleanly to ${targetStatus.replace('_', ' ')}.`);
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to update task stage.', 'ProjectWorkspace.kanbanMove'));
    } finally {
      setBusy(false);
    }
  };

  const openDeliverableForm = (task: SocietyTask) => {
    setSubSummary('');
    setSubLinks('');
    setSubChecklistAck(false);
    setSubmitTaskTarget(task);
  };

  const handleSubmitDeliverable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTaskTarget) return;
    setBusy(true);
    setError(null);
    try {
      if (uploads.blocked) throw new Error('Finish uploading or clear the selected files before submitting.');
      await backendApi.submitTaskWork({
        taskId: submitTaskTarget.id,
        summary: subSummary,
        externalLinks: subLinks.split('\n').map((l) => l.trim()).filter(Boolean),
        attachments: uploads.attachments.length ? uploads.attachments : [],
        ...(uploads.attachments.length && { storageSubmissionId: uploads.version }),
        checklistAcknowledged: subChecklistAck,
      });
      setSubmitTaskTarget(null);
      setSubSummary('');
      setSubLinks('');
      setNotice('Deliverable submitted for workflow review.');
    } catch (err) {
      setError(formatFriendlyError(err, 'Deliverable submission could not be saved.', 'ProjectWorkspace.submit'));
    } finally {
      setBusy(false);
    }
  };

  const handleReviewDecision = async (
    decision: 'under_review' | 'approved' | 'revision_required' | 'rejected',
  ) => {
    if (!reviewTarget) return;
    setBusy(true);
    setError(null);
    try {
      await backendApi.reviewTaskSubmission({
        submissionId: reviewTarget.id,
        decision,
        reviewNotes,
      });
      setReviewTarget(null);
      setReviewNotes('');
      setNotice(`Submission marked ${decision.replace('_', ' ')}.`);
    } catch (err) {
      setError(formatFriendlyError(err, 'Unable to save review decision.', 'ProjectWorkspace.review'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pt-1">
        <div className="space-y-1">
          <Link to="/projects" className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-700 hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" />
            All Projects
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="scroll-mt-28 font-serif text-3xl font-bold text-navy-900">{project.title}</h1>
            <ProjectStatusBadge status={project.status} />
            <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-xs font-semibold text-navy-900">
              {project.category}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {canCoordinate && project.status !== 'archived' && !isViewingHistoricalSession && (
            <button type="button" onClick={() => setActiveTab('settings')} className="btn-secondary text-xs">
              Edit Project
            </button>
          )}
          {canCoordinate && project.status !== 'archived' && !isViewingHistoricalSession && (
            <button type="button" onClick={openAddTask} className="btn-primary text-xs">
              <Plus className="h-4 w-4" />
              Add Project Task
            </button>
          )}
        </div>
      </div>

      {project.status === 'archived' && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            This project is <strong>Archived (Read-Only)</strong>. Tasks, milestones, discussions, and credit awards are permanently preserved and locked by Firestore Rules.
          </span>
        </div>
      )}

      {saveFeedback && <SaveFeedback {...saveFeedback} />}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="font-semibold">{error.friendlyMessage}</p>
            <details className="text-[11px] text-rose-700">
              <summary className="cursor-pointer font-medium hover:underline">Developer details</summary>
              <p className="mt-1 font-mono break-all">{error.technicalDetails}</p>
            </details>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="btn-secondary py-1 px-2.5 text-xs shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 9-Tab Responsive Navigation Bar */}
      <div className="md:hidden">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
          Project Workspace Section
        </label>
        <select
          aria-label="Switch project workspace section"
          value={activeTab}
          onChange={(e) => setActiveTab(e.target.value as WorkspaceTab)}
          className="input-field text-xs font-semibold"
        >
          {tabs.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>
      <div
        role="tablist"
        aria-label="Project workspace sections"
        className="hidden md:flex flex-wrap gap-1.5 pb-2 border-b border-beige-200"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            onClick={() => setActiveTab(t.id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === t.id
                ? 'bg-navy-900 text-white shadow-sm'
                : 'bg-white border border-beige-200 text-navy-800 hover:bg-beige-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <ProjectOverviewTab
          project={project}
          report={report}
          milestones={milestones}
          updates={updates}
          members={members}
          currentUid={uid}
          myPermissions={myPermissions}
          canCoordinate={canCoordinate}
          busy={busy}
          onToggleObjective={async (objectiveIndex) => {
            setBusy(true);
            setError(null);
            try {
              await backendApi.toggleProjectObjective({
                projectId: project.id,
                objectiveIndex,
                expectedObjective: project.objectives[objectiveIndex],
              });
            } catch (err) {
              setError(
                formatFriendlyError(err, 'Unable to update objective status.', 'ProjectWorkspace.objective'),
              );
            } finally {
              setBusy(false);
            }
          }}
          onSwitchTab={(tab) => setActiveTab(tab as WorkspaceTab)}
        />
      )}

      {activeTab === 'teams' && (
        <ProjectTeamsTab
          project={project}
          report={report}
          members={members}
          canEditProject={canCoordinate}
          onEditTeams={() => setActiveTab('settings')}
        />
      )}

      {activeTab === 'tasks' && (
        <div className="space-y-4">
          <div className="portal-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                placeholder="Search project tasks..."
                className="input-field pl-9 text-xs"
              />
            </div>
            <select
              value={taskTeamFilter}
              onChange={(e) => setTaskTeamFilter(e.target.value)}
              className="input-field text-xs"
            >
              <option value="all">All Project Teams</option>
              {project.teams.map((tm) => (
                <option key={tm.teamId} value={tm.teamId}>
                  {tm.teamName}
                </option>
              ))}
            </select>
            <select
              value={taskMilestoneFilter}
              onChange={(e) => setTaskMilestoneFilter(e.target.value)}
              className="input-field text-xs"
            >
              <option value="all">All Milestones</option>
              {milestones.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <select
              value={taskSort}
              onChange={(e) => setTaskSort(e.target.value as 'deadline' | 'priority')}
              className="input-field text-xs"
            >
              <option value="deadline">Sort by Deadline</option>
              <option value="priority">Sort by Priority</option>
            </select>
          </div>

          {filteredTasks.map((task) => {
            const dep = isTaskDependencyBlocked(task, projectTasks);
            const myState = task.assigneeStates?.[uid];
            const milestone = milestones.find((m) => m.id === task.milestoneId);
            const canToggleSubtask =
              project.status !== 'archived' &&
              (task.assignedTo.includes(uid) || task.leaderUid === uid);
            return (
              <div key={task.id} className="portal-card p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge priority={task.priority} />
                      {task.teamName && (
                        <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-[11px] font-semibold text-beige-100">
                          {task.teamName}
                        </span>
                      )}
                      {milestone && (
                        <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-[11px] font-semibold text-navy-900">
                          {milestone.title}
                        </span>
                      )}
                      {dep.blocked && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                          <Lock className="h-3 w-3" />
                          Blocked by: {dep.unmetPrerequisites.map((p) => p.title).join(', ')}
                        </span>
                      )}
                    </div>
                    <h3 className="font-serif text-lg font-bold text-navy-900">{task.title}</h3>
                    <p className="text-xs text-slate-600">{task.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {myState && <TaskStatusBadge status={myState.status} customLabel={myState.currentStageLabel} />}
                    {myState &&
                      project.status !== 'archived' &&
                      !dep.blocked &&
                      (myState.status === 'assigned' ||
                        myState.status === 'in_progress' ||
                        myState.status === 'revision_required') && (
                        <button
                          type="button"
                          onClick={() => openDeliverableForm(task)}
                          className="btn-primary py-1.5 px-3 text-xs"
                        >
                          <Send className="h-3.5 w-3.5" />
                          Submit Deliverable
                        </button>
                      )}
                  </div>
                </div>

                {task.subtasks && task.subtasks.length > 0 && (
                  <div className="border-t border-beige-200 pt-3">
                    <p className="text-[11px] font-bold uppercase text-slate-500 mb-1.5">
                      Subtasks ({task.subtasks.filter((s) => s.completed).length}/{task.subtasks.length})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {task.subtasks.map((st) => (
                        <label
                          key={st.id}
                          className="flex items-center gap-2 rounded-lg border border-beige-200 bg-beige-50/70 px-2.5 py-1.5 text-xs"
                        >
                          <input
                            type="checkbox"
                            disabled={!canToggleSubtask || busy}
                            checked={st.completed}
                            onChange={() =>
                              void backendApi.toggleTaskSubtask({
                                taskId: task.id,
                                subtaskId: st.id,
                              })
                            }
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
            );
          })}
          {filteredTasks.length === 0 && (
            <div className="portal-card p-8 text-center text-xs text-slate-500">
              No tasks match this filter yet.
            </div>
          )}
        </div>
      )}

      {activeTab === 'kanban' && (
        <ProjectKanbanTab
          project={project}
          tasks={projectTasks}
          submissions={projectSubmissions}
          uid={uid}
          canReviewGlobal={canReviewGlobal}
          onMoveStage={(task, status, subId) => void handleKanbanMove(task, status, subId)}
          onOpenSubmit={openDeliverableForm}
          busy={busy}
        />
      )}

      {activeTab === 'timeline' && (
        <ProjectMilestonesTab
          project={project}
          report={report}
          milestones={milestones}
          canCoordinate={canCoordinate}
          onAddMilestone={() => {
            setMsTitle('');
            setMsDesc('');
            setMsOrder(milestones.length + 1);
            setMsDueDate(project.deadline.slice(0, 10));
            setMsDeps([]);
            setShowMilestoneModal(true);
          }}
          onUpdateMilestoneStatus={async (m, nextStatus) => {
            setBusy(true);
            try {
              await backendApi.saveProjectMilestone({
                milestoneId: m.id,
                projectId: project.id,
                title: m.title,
                description: m.description,
                sortOrder: m.sortOrder,
                startDate: m.startDate,
                dueDate: m.dueDate,
                status: nextStatus,
                teamIds: m.teamIds,
                dependsOnMilestoneIds: m.dependsOnMilestoneIds,
              });
              setNotice(`Milestone "${m.title}" marked ${nextStatus.replace('_', ' ')}.`);
            } catch (err) {
              setError(formatFriendlyError(err, 'Unable to update milestone.', 'ProjectWorkspace.milestone'));
            } finally {
              setBusy(false);
            }
          }}
          busy={busy}
        />
      )}

      {activeTab === 'submissions' && (
        <div className="space-y-4">
          {projectSubmissions.map((sub) => {
            const parentTask = projectTasks.find((t) => t.id === sub.taskId);
            const canReviewThis =
              project.status !== 'archived' &&
              sub.status !== 'approved' &&
              sub.memberUid !== uid &&
              (parentTask?.reviewerUids?.length
                ? effectiveRole === 'super_admin' || parentTask.reviewerUids.includes(uid)
                : canReviewGlobal);
            return (
              <div key={sub.id} className="portal-card p-5 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <TaskStatusBadge status={sub.status} />
                    {sub.teamName && (
                      <span className="rounded-full bg-navy-50 border border-navy-100 px-2.5 py-0.5 text-xs font-semibold text-navy-800">
                        {sub.teamName}
                      </span>
                    )}
                    <span className="text-xs text-slate-500">
                      {formatDisplayDateTime(sub.submittedAt)}
                    </span>
                  </div>
                  <h3 className="font-serif text-lg font-bold text-navy-900">{sub.taskTitle}</h3>
                  <p className="text-xs font-semibold text-navy-700">By {sub.memberName}</p>
                  <p className="text-sm text-slate-700 whitespace-pre-line">{sub.summary}</p>
                  <SubmissionResources submission={sub} />
                  {sub.reviewNotes && (
                    <p className="text-xs text-slate-600">
                      <strong>Reviewer feedback:</strong> {sub.reviewNotes}
                    </p>
                  )}
                </div>
                {canReviewThis && (
                  <button
                    type="button"
                    onClick={() => {
                      setReviewNotes('');
                      setReviewTarget(sub);
                    }}
                    className="btn-primary text-xs shrink-0"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Inspect &amp; Review
                  </button>
                )}
              </div>
            );
          })}
          {projectSubmissions.length === 0 && (
            <div className="portal-card p-8 text-center text-xs text-slate-500">
              No deliverables submitted for this project yet.
            </div>
          )}
        </div>
      )}

      {activeTab === 'discussions' && (
        <ProjectDiscussionsTab
          project={project}
          updates={updates}
          members={members}
          currentUid={uid}
          canPostRestricted={canSeeRestrictedUpdates}
          canPostAnnouncement={canCoordinate}
          onPostUpdate={async (p) => {
            setBusy(true);
            setError(null);
            try {
              const team = project.teams.find((t) => t.teamId === p.teamId);
              await backendApi.postProjectUpdate({
                projectId: project.id,
                kind: p.kind,
                visibility: p.visibility,
                teamId: team?.teamId,
                teamName: team?.teamName,
                title: p.title,
                body: p.body,
                mentionedUids: p.mentionedUids,
              });
              setNotice('Posted to project discussion stream.');
            } catch (err) {
              setError(formatFriendlyError(err, 'Unable to post discussion update.', 'ProjectWorkspace.update'));
            } finally {
              setBusy(false);
            }
          }}
          onEditUpdate={async (p) => {
            setBusy(true);
            setError(null);
            try {
              await backendApi.editProjectUpdate(p);
              setNotice('Discussion comment updated cleanly.');
            } catch (err) {
              setError(formatFriendlyError(err, 'Unable to update comment.', 'ProjectWorkspace.editUpdate'));
            } finally {
              setBusy(false);
            }
          }}
          busy={busy}
        />
      )}

      {activeTab === 'contributions' && (
        <ProjectContributionsTab
          project={project}
          report={report}
          projectCredits={projectCredits}
          members={members}
        />
      )}

      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              setSaveFeedback(null);
              try {
                const result = await backendApi.createOrUpdateProject({
                  projectId: project.id,
                  title: settingsTitle,
                  description: settingsDesc,
                  objectives: settingsObjectives.split('\n').map((s) => s.trim()).filter(Boolean),
                  category: project.category,
                  status: settingsStatus,
                  startDate: project.startDate,
                  deadline: project.deadline,
                  coordinatorUids: settingsCoordinatorUids,
                  teams: settingsTeams,
                });
                setSaveFeedback({ message: 'Project details & lifecycle status updated.', warnings: result.warnings });
              } catch (err) {
                setError(formatFriendlyError(err, 'Unable to save project settings.', 'ProjectWorkspace.settings'));
              } finally {
                setBusy(false);
              }
            }}
            className="portal-card p-6 space-y-4"
          >
            <h2 className="font-serif text-xl font-bold text-navy-900">Project Details &amp; Lifecycle</h2>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Project Title</label>
              <input
                disabled={!canCoordinate || project.status === 'archived'}
                value={settingsTitle}
                onChange={(e) => setSettingsTitle(e.target.value)}
                className="input-field mt-1 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Lifecycle Status</label>
              <select
                disabled={!canCoordinate || project.status === 'archived'}
                value={settingsStatus}
                onChange={(e) => setSettingsStatus(e.target.value as ProjectLifecycleStatus)}
                className="input-field mt-1 text-xs"
              >
                <option value="draft">Draft</option>
                <option value="planned">Planned</option>
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
                <option value="under_final_review">Under Final Review</option>
                {project.status === 'completed' && <option value="completed">Completed</option>}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Description</label>
              <textarea
                rows={3}
                disabled={!canCoordinate || project.status === 'archived'}
                value={settingsDesc}
                onChange={(e) => setSettingsDesc(e.target.value)}
                className="input-field mt-1 text-xs"
              />
            </div>
            <div>
              <label htmlFor="project-settings-objectives" className="text-xs font-bold uppercase text-navy-800">Objectives</label>
              <textarea
                id="project-settings-objectives"
                rows={3}
                disabled={!canCoordinate || project.status === 'archived'}
                value={settingsObjectives}
                onChange={(e) => setSettingsObjectives(e.target.value)}
                className="input-field mt-1 text-xs"
              />
            </div>
            <section className="space-y-3 border-t border-beige-200 pt-4" aria-labelledby="project-team-editor-heading">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 id="project-team-editor-heading" className="font-serif text-lg font-bold text-navy-900">
                    Teams &amp; Membership
                  </h3>
                  <p className="text-xs text-slate-600">
                    Open task assignments must be moved before removing their team or a member’s project access.
                  </p>
                </div>
                {canCoordinate && project.status !== 'archived' && (
                  <button
                    type="button"
                    onClick={() => {
                      const firstMemberUid = activeMembers[0]?.uid || '';
                      setSettingsTeams((current) => [
                        ...current,
                        {
                          teamId: `pteam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          teamName: `New Team ${current.length + 1}`,
                          roleDescription: '',
                          leaderUid: firstMemberUid,
                          memberUids: firstMemberUid ? [firstMemberUid] : [],
                        },
                      ]);
                    }}
                    className="btn-secondary shrink-0 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Team
                  </button>
                )}
              </div>

              {settingsTeams.map((team, index) => {
                const eligibleMembers = members.filter(
                  (member) => member.status === 'active' || team.memberUids.includes(member.uid),
                );
                return (
                  <fieldset
                    key={team.teamId}
                    data-testid={`project-team-editor-${team.teamId}`}
                    className="rounded-xl border border-beige-300 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <legend className="text-sm font-bold text-navy-900">
                        {team.teamName || `Team ${index + 1}`}
                      </legend>
                      {settingsTeams.length > 1 && canCoordinate && project.status !== 'archived' && (
                        <button
                          type="button"
                          aria-label={`Remove ${team.teamName || `team ${index + 1}`}`}
                          onClick={() =>
                            setSettingsTeams((current) => current.filter((entry) => entry.teamId !== team.teamId))
                          }
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                        >
                          Remove team
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label className="text-xs font-semibold text-slate-700">
                        Team name
                        <input
                          aria-label={`Team name ${index + 1}`}
                          disabled={!canCoordinate || project.status === 'archived'}
                          value={team.teamName}
                          onChange={(event) =>
                            setSettingsTeams((current) =>
                              current.map((entry) =>
                                entry.teamId === team.teamId ? { ...entry, teamName: event.target.value } : entry,
                              ),
                            )
                          }
                          className="input-field mt-1"
                        />
                      </label>
                      <label className="text-xs font-semibold text-slate-700">
                        Team leader
                        <select
                          aria-label={`Team leader ${index + 1}`}
                          disabled={!canCoordinate || project.status === 'archived'}
                          value={team.leaderUid}
                          onChange={(event) =>
                            setSettingsTeams((current) =>
                              current.map((entry) =>
                                entry.teamId === team.teamId
                                  ? {
                                      ...entry,
                                      leaderUid: event.target.value,
                                      memberUids: Array.from(new Set([...entry.memberUids, event.target.value])),
                                    }
                                  : entry,
                              ),
                            )
                          }
                          className="input-field mt-1"
                        >
                          <option value="">Select a leader</option>
                          {eligibleMembers.map((member) => (
                            <option key={member.uid} value={member.uid}>
                              {member.name}{member.status !== 'active' ? ' (inactive)' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Workstream description
                      <input
                        aria-label={`Workstream description ${index + 1}`}
                        disabled={!canCoordinate || project.status === 'archived'}
                        value={team.roleDescription || ''}
                        onChange={(event) =>
                          setSettingsTeams((current) =>
                            current.map((entry) =>
                              entry.teamId === team.teamId
                                ? { ...entry, roleDescription: event.target.value }
                                : entry,
                            ),
                          )
                        }
                        className="input-field mt-1"
                      />
                    </label>
                    <div>
                      <p className="mb-2 text-xs font-semibold text-slate-700">Team members</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {eligibleMembers.map((member) => (
                          <label key={member.uid} className="flex items-center gap-2 text-xs text-slate-700">
                            <input
                              type="checkbox"
                              disabled={!canCoordinate || project.status === 'archived'}
                              checked={team.memberUids.includes(member.uid)}
                              onChange={(event) =>
                                setSettingsTeams((current) =>
                                  current.map((entry) => {
                                    if (entry.teamId !== team.teamId) return entry;
                                    const memberUids = event.target.checked
                                      ? Array.from(new Set([...entry.memberUids, member.uid]))
                                      : entry.memberUids.filter((uid) => uid !== member.uid);
                                    return {
                                      ...entry,
                                      memberUids,
                                      leaderUid:
                                        !event.target.checked && entry.leaderUid === member.uid
                                          ? memberUids[0] || ''
                                          : entry.leaderUid,
                                    };
                                  }),
                                )
                              }
                              className="rounded border-slate-300 text-navy-800 focus:ring-navy-700"
                            />
                            <span>{member.name}{member.status !== 'active' ? ' (inactive)' : ''}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  </fieldset>
                );
              })}

              {effectiveRole === 'super_admin' && canManageProjects && (
                <fieldset className="rounded-xl border border-navy-200 bg-navy-50/50 p-4">
                  <legend className="px-1 text-sm font-bold text-navy-900">Project Coordinators</legend>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {members
                      .filter((member) => member.status === 'active' || settingsCoordinatorUids.includes(member.uid))
                      .map((member) => (
                      <label key={member.uid} className="flex items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          disabled={project.status === 'archived'}
                          checked={settingsCoordinatorUids.includes(member.uid)}
                          onChange={(event) =>
                            setSettingsCoordinatorUids((current) =>
                              event.target.checked
                                ? Array.from(new Set([...current, member.uid]))
                                : current.filter((uid) => uid !== member.uid),
                            )
                          }
                          className="rounded border-slate-300 text-navy-800 focus:ring-navy-700"
                        />
                        <span>{member.name}{member.status !== 'active' ? ' (inactive)' : ''}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </section>
            {canCoordinate && project.status !== 'archived' && (
              <button type="submit" disabled={busy} className="btn-primary text-xs">
                <Save className="h-3.5 w-3.5" />
                Save Project Settings
              </button>
            )}
          </form>

          <div className="space-y-4">
            {effectiveRole === 'super_admin' && canManageProjects && project.status !== 'archived' && (
              <div className="portal-card p-6 space-y-3">
                <h2 className="font-serif text-lg font-bold text-navy-900">
                  Legacy Coordinator Access Review
                </h2>
                <p className="text-xs text-slate-600">
                  Preview and repair task and submission access projections for this project. Only coordinator access fields and the project progress summary are refreshed; task assignments, submissions, approvals and credits are not changed.
                </p>
                {projectionReview && (
                  <div className="rounded-xl border border-beige-300 bg-beige-50 p-3 text-xs text-slate-700" role="status">
                    Reviewed {projectionReview.totalTaskCount} {projectionReview.totalTaskCount === 1 ? 'task' : 'tasks'} and {projectionReview.totalSubmissionCount} {projectionReview.totalSubmissionCount === 1 ? 'submission' : 'submissions'} against {projectionReview.coordinatorCount} {projectionReview.coordinatorCount === 1 ? 'current coordinator' : 'current coordinators'}. {projectionReview.tasksNeedingUpdate} task and {projectionReview.submissionsNeedingUpdate} submission access projections need repair.
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={projectionBusy || busy}
                    onClick={async () => {
                      setProjectionBusy(true);
                      setError(null);
                      setProjectionReview(null);
                      try {
                        const review = await backendApi.inspectProjectCoordinatorProjection({
                          projectId: project.id,
                        });
                        setProjectionReview(review);
                      } catch (err) {
                        setError(formatFriendlyError(err, 'Unable to review Coordinator access projections.', 'ProjectWorkspace.projectionReview'));
                      } finally {
                        setProjectionBusy(false);
                      }
                    }}
                    className="btn-secondary text-xs"
                  >
                    Review Projections
                  </button>
                  {projectionReview &&
                    (projectionReview.tasksNeedingUpdate > 0 || projectionReview.submissionsNeedingUpdate > 0) && (
                    <button
                      type="button"
                      disabled={projectionBusy || busy}
                      onClick={async () => {
                        if (
                          !window.confirm(
                            `Repair ${projectionReview.tasksNeedingUpdate} task and ${projectionReview.submissionsNeedingUpdate} submission access projections for ${projectionReview.projectTitle}? Task and reward history will remain unchanged.`,
                          )
                        ) return;
                        setProjectionBusy(true);
                        setError(null);
                        try {
                          const result = await backendApi.reconcileProjectCoordinatorProjection({
                            projectId: project.id,
                            expectedCoordinatorUids: projectionReview.coordinatorUids,
                            expectedTaskCount: projectionReview.totalTaskCount,
                            expectedUpdateCount: projectionReview.tasksNeedingUpdate,
                            expectedSubmissionCount: projectionReview.totalSubmissionCount,
                            expectedSubmissionUpdateCount: projectionReview.submissionsNeedingUpdate,
                          });
                          setNotice(
                            `Repaired ${result.updatedTaskCount} task and ${result.updatedSubmissionProjectionCount} submission access projections and refreshed project progress.`,
                          );
                          setProjectionReview(null);
                        } catch (err) {
                          setError(formatFriendlyError(err, 'Unable to reconcile Coordinator access projections.', 'ProjectWorkspace.projectionRepair'));
                        } finally {
                          setProjectionBusy(false);
                        }
                      }}
                      className="btn-primary text-xs"
                    >
                      Repair Reviewed Projections
                    </button>
                  )}
                </div>
              </div>
            )}

            {canManageProjects && project.status !== 'archived' && (
              <div className="portal-card p-6 space-y-3">
                <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-emerald-700" />
                  Final Completion Approval &amp; Archival
                </h2>
                <p className="text-xs text-slate-600">
                  Final sign-off requires all required project tasks to be approved ({report.overallCompletedRequiredCount} of {report.overallRequiredCount} completed, {report.overallPercent}%).
                </p>
                {project.status !== 'completed' && (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={approvalNotes}
                      onChange={(e) => setApprovalNotes(e.target.value)}
                      className="input-field text-xs"
                      placeholder="Final review approval notes..."
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError(null);
                        try {
                          await backendApi.approveAndCompleteProject({
                            projectId: project.id,
                            notes: approvalNotes,
                          });
                          setNotice('Project final completion approved cleanly.');
                        } catch (err) {
                          setError(formatFriendlyError(err, 'Project completion approval could not be recorded.', 'ProjectWorkspace.approve'));
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="btn-primary text-xs bg-emerald-700 hover:bg-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve Final Completion
                    </button>
                  </div>
                )}

                <div className="border-t border-beige-200 pt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDuplicateModal(true)}
                    className="btn-secondary text-xs"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Duplicate Project (Clean Copy)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowArchiveConfirm(true)}
                    className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1.5"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Archive Project Read-Only
                  </button>
                </div>
              </div>
            )}

            {canManageProjects && (
              <div className="portal-card p-6 space-y-3">
                <h3 className="font-serif text-lg font-bold text-navy-900 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-navy-800" />
                  Save Structure as Reusable Template
                </h3>
                <div className="flex gap-2">
                  <input
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    className="input-field text-xs flex-1"
                  />
                  <button
                    type="button"
                    disabled={busy || !templateName.trim()}
                    onClick={async () => {
                      setBusy(true);
                      setError(null);
                      try {
                        await backendApi.saveProjectTemplate({
                          id: `ptpl_${Date.now()}`,
                          name: templateName,
                          description: project.description,
                          category: project.category,
                          objectives: project.objectives,
                          status: 'published',
                          teamBlueprints: project.teams.map((tm, idx) => ({
                            key: tm.teamId || `t_${idx}`,
                            name: tm.teamName,
                            roleDescription: tm.roleDescription || '',
                          })),
                          milestoneBlueprints: milestones.map((m, idx) => ({
                            key: m.id,
                            title: m.title,
                            description: m.description,
                            sortOrder: m.sortOrder || idx + 1,
                            offsetStartDays: idx * 7,
                            offsetDueDays: (idx + 1) * 7,
                            teamKeys: m.teamIds,
                            dependsOnMilestoneKeys: m.dependsOnMilestoneIds,
                          })),
                          taskBlueprints: [],
                          createdByUid: uid,
                          createdAt: new Date().toISOString(),
                          updatedAt: new Date().toISOString(),
                        });
                        setNotice(`Saved reusable project template "${templateName}".`);
                      } catch (err) {
                        setError(formatFriendlyError(err, 'Unable to save reusable template.', 'ProjectWorkspace.saveTemplate'));
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="btn-secondary text-xs"
                  >
                    Save Blueprint
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Task Modal */}
      {showAddTaskModal && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-navy-950/60 p-4 py-8">
          <form
            onSubmit={handleAddTask}
            className="portal-card max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold text-navy-900">Add Project Task &amp; Subtasks</h2>
              <button type="button" disabled={busy} onClick={() => setShowAddTaskModal(false)} className="p-1 text-slate-500">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Task Title</label>
              <input required value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Description</label>
              <textarea required rows={2} value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold uppercase text-navy-800">Project Team</label>
                <select value={taskTeamId} onChange={(e) => setTaskTeamId(e.target.value)} className="input-field mt-1 text-xs">
                  {project.teams.map((t) => (
                    <option key={t.teamId} value={t.teamId}>{t.teamName}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-navy-800">Milestone</label>
                <select value={taskMilestoneId} onChange={(e) => setTaskMilestoneId(e.target.value)} className="input-field mt-1 text-xs">
                  <option value="">General Project</option>
                  {milestones.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-navy-800">Published Workflow</label>
                <select value={taskWorkflowVerId} onChange={(e) => setTaskWorkflowVerId(e.target.value)} className="input-field mt-1 text-xs">
                  <option value="">Standard Review</option>
                  {publishedWorkflows.map((w) => (
                    <option key={w.id} value={w.latestPublishedVersionId}>
                      {w.name} v{w.latestVersionNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold uppercase text-navy-800">Priority &amp; Credits</label>
                <div className="flex gap-2 mt-1">
                  <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as TaskPriority)} className="input-field text-xs">
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                  <input type="number" min={0} max={1000} value={taskCredits} onChange={(e) => setTaskCredits(Number(e.target.value))} className="input-field w-24 text-xs" />
                </div>
              </div>
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Deadline</label>
              <input type="datetime-local" required value={taskDeadline} onChange={(e) => setTaskDeadline(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Prerequisite Dependencies (Sequential Lock)</label>
              <div className="mt-1 max-h-24 overflow-y-auto border border-beige-200 rounded-lg p-2 space-y-1 text-xs">
                {projectTasks.map((pt) => (
                  <label key={pt.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={taskDeps.includes(pt.id)}
                      onChange={() =>
                        setTaskDeps((prev) =>
                          prev.includes(pt.id) ? prev.filter((x) => x !== pt.id) : [...prev, pt.id],
                        )
                      }
                    />
                    <span>{pt.title}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Task-Specific Reviewers (Optional)</label>
              <div className="mt-1 max-h-24 overflow-y-auto border border-beige-200 rounded-lg p-2 grid grid-cols-2 gap-1 text-xs">
                {activeMembers.map((m) => (
                  <label key={m.uid} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={taskReviewerUids.includes(m.uid)}
                      onChange={() =>
                        setTaskReviewerUids((prev) =>
                          prev.includes(m.uid) ? prev.filter((x) => x !== m.uid) : [...prev, m.uid],
                        )
                      }
                    />
                    <span className="truncate">{m.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-bold uppercase text-navy-800">Bounded Subtasks Checklist (1 per line, max 25)</label>
              <textarea rows={2} value={taskSubtasksText} onChange={(e) => setTaskSubtasksText(e.target.value)} className="input-field mt-1 text-xs" />
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-navy-900">
              <input type="checkbox" checked={taskRequired} onChange={(e) => setTaskRequired(e.target.checked)} />
              Required for project completion progress %
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setShowAddTaskModal(false)} className="btn-ghost text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-primary text-xs">{busy ? 'Saving...' : 'Create Task'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Milestone Modal */}
      {showMilestoneModal && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-navy-950/60 p-4 py-8">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                await backendApi.saveProjectMilestone({
                  projectId: project.id,
                  title: msTitle,
                  description: msDesc,
                  sortOrder: msOrder,
                  dueDate: msDueDate,
                  status: 'planned',
                  teamIds: project.teams.map((t) => t.teamId),
                  dependsOnMilestoneIds: msDeps,
                });
                setShowMilestoneModal(false);
                setNotice('Milestone added.');
              } catch (err) {
                setError(formatFriendlyError(err, 'Unable to save milestone.', 'ProjectWorkspace.addMilestone'));
              } finally {
                setBusy(false);
              }
            }}
            className="portal-card max-w-md w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
          >
            <h2 className="font-serif text-xl font-bold text-navy-900">Add Project Milestone</h2>
            <input required placeholder="Milestone title" value={msTitle} onChange={(e) => setMsTitle(e.target.value)} className="input-field text-xs" />
            <textarea rows={2} placeholder="Milestone scope" value={msDesc} onChange={(e) => setMsDesc(e.target.value)} className="input-field text-xs" />
            <div className="grid grid-cols-2 gap-3">
              <input type="number" min={1} value={msOrder} onChange={(e) => setMsOrder(Number(e.target.value))} className="input-field text-xs" />
              <input type="date" required value={msDueDate} onChange={(e) => setMsDueDate(e.target.value)} className="input-field text-xs" />
            </div>
            {milestones.length > 0 && (
              <div className="text-xs space-y-1">
                <p className="font-bold uppercase text-navy-800">Sequential After Milestone:</p>
                {milestones.map((m) => (
                  <label key={m.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={msDeps.includes(m.id)}
                      onChange={() =>
                        setMsDeps((prev) =>
                          prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id],
                        )
                      }
                    />
                    <span>{m.title}</span>
                  </label>
                ))}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowMilestoneModal(false)} className="btn-ghost text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-primary text-xs">Save Milestone</button>
            </div>
          </form>
        </div>
      )}

      {/* Deliverable Submission Modal */}
      {submitTaskTarget && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-navy-950/60 p-4 py-8">
          <form onSubmit={handleSubmitDeliverable} className="portal-card max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <h2 className="font-serif text-xl font-bold text-navy-900">Submit Deliverable: {submitTaskTarget.title}</h2>
            <textarea
              required
              minLength={submitTaskTarget.workflowSnapshot?.submissionRequirements.minSummaryLength || 10}
              rows={4}
              value={subSummary}
              onChange={(e) => setSubSummary(e.target.value)}
              className="input-field text-xs"
              placeholder="Summarize deliverable and reference details..."
            />
            <textarea
              rows={2}
              value={subLinks}
              onChange={(e) => setSubLinks(e.target.value)}
              className="input-field text-xs"
              placeholder="Reference URLs (one per line)"
            />
            {submitTaskTarget.workflowSnapshot?.submissionRequirements.checklistPrompt && (
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" required checked={subChecklistAck} onChange={(e) => setSubChecklistAck(e.target.checked)} />
                <span>{submitTaskTarget.workflowSnapshot.submissionRequirements.checklistPrompt}</span>
              </label>
            )}
            <SubmissionUploadControls uploads={uploads} disabled={busy} />
            <SubmissionDraftControls
              key={`${uid}:${submitTaskTarget.id}`}
              uid={uid}
              taskId={submitTaskTarget.id}
              value={{ summary: subSummary, links: subLinks, checklistAcknowledged: subChecklistAck }}
              onRestore={(draft) => {
                setSubSummary(draft.summary);
                setSubLinks(draft.links);
                setSubChecklistAck(draft.checklistAcknowledged);
              }}
              disabled={busy}
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setSubmitTaskTarget(null)} className="btn-ghost text-xs">Cancel</button>
              <button type="submit" disabled={busy || uploads.blocked} className="btn-primary text-xs">Submit for Review</button>
            </div>
          </form>
        </div>
      )}

      {/* Review Submission Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-navy-950/60 p-4 py-8">
          <div className="portal-card max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <h2 className="font-serif text-xl font-bold text-navy-900">Review: {reviewTarget.taskTitle}</h2>
            <p className="text-xs text-slate-600">By {reviewTarget.memberName}</p>
            <p className="rounded-xl bg-beige-50 border border-beige-200 p-3 text-xs text-navy-900">{reviewTarget.summary}</p>
            <SubmissionResources submission={reviewTarget} />
            <textarea
              rows={3}
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              className="input-field text-xs"
              placeholder="Reviewer feedback or revision instructions..."
            />
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => void handleReviewDecision('under_review')} className="btn-secondary text-xs">Mark Under Review</button>
              <button type="button" disabled={busy} onClick={() => void handleReviewDecision('revision_required')} className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">Request Revision</button>
              <button type="button" disabled={busy} onClick={() => void handleReviewDecision('rejected')} className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">Reject</button>
              <button type="button" disabled={busy} onClick={() => void handleReviewDecision('approved')} className="btn-primary text-xs bg-emerald-700 hover:bg-emerald-800">Approve &amp; Award Credits</button>
            </div>
            <button type="button" onClick={() => setReviewTarget(null)} className="btn-ghost w-full text-xs">Close</button>
          </div>
        </div>
      )}

      {/* Clean Duplicate Modal */}
      {showDuplicateModal && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-navy-950/60 p-4 py-8">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              try {
                const res = await backendApi.duplicateProject({
                  sourceProjectId: project.id,
                  newTitle: dupTitle,
                  startDate: dupStart,
                  deadline: dupDeadline,
                  preserveTeamRosters: dupKeepTeams,
                });
                setShowDuplicateModal(false);
                navigate(`/projects/${res.projectId}`);
              } catch (err) {
                setError(formatFriendlyError(err, 'Unable to duplicate project.', 'ProjectWorkspace.duplicate'));
              } finally {
                setBusy(false);
              }
            }}
            className="portal-card max-w-md w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
          >
            <h2 className="font-serif text-xl font-bold text-navy-900">Duplicate Project (Clean Copy)</h2>
            <p className="text-xs text-slate-600">
              Creates a fresh Draft project with remapped milestones &amp; dependencies — strictly excluding historical submissions and awarded credits.
            </p>
            <input required value={dupTitle} onChange={(e) => setDupTitle(e.target.value)} className="input-field text-xs" />
            <div className="grid grid-cols-2 gap-3">
              <input type="date" required value={dupStart} onChange={(e) => setDupStart(e.target.value)} className="input-field text-xs" />
              <input type="date" required value={dupDeadline} onChange={(e) => setDupDeadline(e.target.value)} className="input-field text-xs" />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={dupKeepTeams} onChange={(e) => setDupKeepTeams(e.target.checked)} />
              Preserve team rosters &amp; leaders (progress &amp; credits reset to 0)
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowDuplicateModal(false)} className="btn-ghost text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="btn-primary text-xs">Create Clean Duplicate</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmActionModal
        open={showArchiveConfirm}
        title="Archive Project Permanently Read-Only?"
        description={`Archiving "${project.title}" freezes the project, milestones, discussions, and all child tasks cleanly in database rules.`}
        confirmLabel="Archive Read-Only"
        tone="rose"
        busy={busy}
        onCancel={() => setShowArchiveConfirm(false)}
        onConfirm={async () => {
          setBusy(true);
          try {
            await backendApi.archiveProject({ projectId: project.id });
            setShowArchiveConfirm(false);
            setNotice('Project archived read-only.');
          } catch (err) {
            setError(formatFriendlyError(err, 'Unable to archive project.', 'ProjectWorkspace.archive'));
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
};
