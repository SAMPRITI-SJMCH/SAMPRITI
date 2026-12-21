import { SubmissionUploadControls, useSubmissionUploads } from '@/components/tasks/SubmissionUploads';
import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Crown,
  Edit3,
  FileUp,
  History,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { usePortalData } from '@/contexts/PortalDataContext';
import { isTaskOverdueForMember } from '@/services/db/tasks.repo';
import { backendApi } from '@/services/functions/backendApi';
import { SubmissionDraftControls } from '@/components/tasks/SubmissionDraftControls';
import { SubmissionResources } from '@/components/tasks/SubmissionResources';
import {
  uploadTaskBriefAttachment,
  uploadTaskSubmissionAttachment,
} from '@/services/storage/storage.service';
import { MemberAvatar, PriorityBadge, TaskStatusBadge } from '@/components/ui/Badges';
import { SaveFeedback, type SaveFeedbackMessage } from '@/components/ui/SaveFeedback';
import type {
  AttachmentRef,
  SocietyTask,
  SocietyTeam,
  TaskPriority,
  TaskSubmission,
} from '@/types/domain';

function toLocalDatetimeInput(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const TasksPage: React.FC = () => {
  const { effectiveRole, identity } = useAuth();
  const {
    scopedTasks: tasks,
    teams,
    submissions,
    members,
    scopedEvents: events,
    creditPolicy,
    workflowTemplates,
    hasPermission,
    isViewingHistoricalSession,
  } = usePortalData();
  const canManageTasks = hasPermission('tasks.manage');
  const canReviewSubmissions = hasPermission('submissions.review');
  const isStaff = canManageTasks || canReviewSubmissions;
  const uid = identity?.uid || '';

  const publishedWorkflows = useMemo(
    () =>
      workflowTemplates.filter(
        (t) => t.status === 'published' && Boolean(t.latestPublishedVersionId),
      ),
    [workflowTemplates],
  );

  const [viewMode, setViewMode] = useState<'tasks' | 'teams' | 'reviews'>('tasks');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [submitTaskTarget, setSubmitTaskTarget] = useState<SocietyTask | null>(null);
  const uploads = useSubmissionUploads(submitTaskTarget?.id);
  const [reviewTarget, setReviewTarget] = useState<TaskSubmission | null>(null);
  const [historyTask, setHistoryTask] = useState<SocietyTask | null>(null);

  // Task creation / edit state (separate Leader & Member selection)
  const [editingTaskId, setEditingTaskId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructions, setInstructions] = useState('');
  const [eventId, setEventId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [deadline, setDeadline] = useState('');
  const [creditValue, setCreditValue] = useState<number>(creditPolicy.defaultMediumPriorityCredits);
  const [selectedWorkflowVersionId, setSelectedWorkflowVersionId] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [teamName, setTeamName] = useState('');
  const [leaderUid, setLeaderUid] = useState('');
  const [reviewerUids, setReviewerUids] = useState<string[]>([]);
  const [assignedTo, setAssignedTo] = useState<string[]>([]);
  const [briefAttachments, setBriefAttachments] = useState<AttachmentRef[]>([]);
  const [coordTask, setCoordTask] = useState<SocietyTask | null>(null);
  const [coordInstructions, setCoordInstructions] = useState('');
  const [coordTeamName, setCoordTeamName] = useState('');

  // Reusable Team creation/edit state (separate Leader & Member selection)
  const [editingTeamId, setEditingTeamId] = useState<string | undefined>(undefined);
  const [teamFormName, setTeamFormName] = useState('');
  const [teamFormDesc, setTeamFormDesc] = useState('');
  const [teamFormLeader, setTeamFormLeader] = useState('');
  const [teamFormMembers, setTeamFormMembers] = useState<string[]>([]);

  // Member submission state
  const [submissionSummary, setSubmissionSummary] = useState('');
  const [submissionLinks, setSubmissionLinks] = useState('');
  const [submissionFiles, setSubmissionFiles] = useState<AttachmentRef[]>([]);
  const [checklistAcknowledged, setChecklistAcknowledged] = useState(false);

  // Reviewer state
  const [reviewNotes, setReviewNotes] = useState('');
  const [creditOverride, setCreditOverride] = useState<string>('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedbackMessage | null>(null);
  const savingTask = useRef(false);

  const pendingSubmissions = useMemo(
    () => submissions.filter((s) => s.status === 'submitted' || s.status === 'under_review'),
    [submissions],
  );

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );

  const hasScopedReviewTasks = useMemo(
    () => Boolean(uid) && tasks.some((t) => Array.isArray(t.reviewerUids) && t.reviewerUids.includes(uid)),
    [tasks, uid],
  );
  const hasLedTasks = useMemo(
    () => Boolean(uid) && tasks.some((t) => t.leaderUid === uid),
    [tasks, uid],
  );
  const hasLedTeams = useMemo(
    () => Boolean(uid) && teams.some((t) => t.leaderUid === uid),
    [teams, uid],
  );
  const visibleTeams = useMemo(
    () => (canManageTasks ? teams : teams.filter((t) => t.leaderUid === uid)),
    [canManageTasks, teams, uid],
  );
  const canReviewAnySubmission = canReviewSubmissions || hasScopedReviewTasks;
  const canAccessTeamsTab = canManageTasks || hasLedTeams;
  const canAccessReviewOrTeamQueue = canReviewAnySubmission || hasLedTasks;

  const canCallerReviewSubmission = (sub: TaskSubmission) => {
    if (sub.status === 'approved' || sub.memberUid === uid || isViewingHistoricalSession) {
      return false;
    }
    const parentTask = tasks.find((t) => t.id === sub.taskId);
    if (parentTask?.reviewerUids && parentTask.reviewerUids.length > 0) {
      return effectiveRole === 'super_admin' || parentTask.reviewerUids.includes(uid);
    }
    return canReviewSubmissions;
  };

  const handlePriorityChange = (p: TaskPriority) => {
    setPriority(p);
    const defaults: Record<TaskPriority, number> = {
      low: creditPolicy.defaultLowPriorityCredits,
      medium: creditPolicy.defaultMediumPriorityCredits,
      high: creditPolicy.defaultHighPriorityCredits,
      urgent: creditPolicy.defaultUrgentPriorityCredits,
    };
    setCreditValue(defaults[p]);
  };

  const applySavedTeamToTask = (teamId: string) => {
    setSelectedTeamId(teamId);
    if (!teamId) return;
    const team = teams.find((t) => t.id === teamId);
    if (!team) return;
    setTeamName(team.name);
    setLeaderUid(team.leaderUid);
    setAssignedTo(team.memberUids.filter((id) => id !== team.leaderUid));
  };

  const toggleTaskMember = (memberUid: string) => {
    setAssignedTo((prev) =>
      prev.includes(memberUid) ? prev.filter((id) => id !== memberUid) : [...prev, memberUid],
    );
  };

  const toggleTaskReviewer = (memberUid: string) => {
    setReviewerUids((prev) =>
      prev.includes(memberUid) ? prev.filter((id) => id !== memberUid) : [...prev, memberUid],
    );
  };

  const toggleTeamFormMember = (memberUid: string) => {
    setTeamFormMembers((prev) =>
      prev.includes(memberUid) ? prev.filter((id) => id !== memberUid) : [...prev, memberUid],
    );
  };

  const openCreateTaskModal = (presetTeam?: SocietyTeam) => {
    if (busy) return;
    savingTask.current = false;
    setError(null);
    setEditingTaskId(undefined);
    setTitle('');
    setDescription('');
    setInstructions('');
    setEventId('');
    setPriority('medium');
    setDeadline('');
    setCreditValue(creditPolicy.defaultMediumPriorityCredits);
    setSelectedWorkflowVersionId(publishedWorkflows[0]?.latestPublishedVersionId || '');
    setReviewerUids([]);
    setBriefAttachments([]);
    if (presetTeam) {
      setSelectedTeamId(presetTeam.id);
      setTeamName(presetTeam.name);
      setLeaderUid(presetTeam.leaderUid);
      setAssignedTo(presetTeam.memberUids.filter((id) => id !== presetTeam.leaderUid));
    } else {
      setSelectedTeamId('');
      setTeamName('');
      setLeaderUid('');
      setAssignedTo([]);
    }
    setShowCreateModal(true);
  };

  const openEditTaskModal = (task: SocietyTask) => {
    if (busy) return;
    savingTask.current = false;
    setError(null);
    setEditingTaskId(task.id);
    setTitle(task.title);
    setDescription(task.description);
    setInstructions(task.instructions || '');
    setEventId(task.eventId || '');
    setPriority(task.priority);
    setDeadline(toLocalDatetimeInput(task.deadline));
    setCreditValue(task.creditValue);
    setSelectedWorkflowVersionId(task.workflowVersionId || '');
    setSelectedTeamId(task.teamId || '');
    setTeamName(task.teamName || '');
    setLeaderUid(task.leaderUid || '');
    setReviewerUids(Array.isArray(task.reviewerUids) ? task.reviewerUids : []);
    setAssignedTo(task.assignedTo.filter((id) => id !== task.leaderUid));
    setBriefAttachments(task.attachments);
    setShowCreateModal(true);
  };

  const openTeamEditor = (team?: SocietyTeam) => {
    setError(null);
    if (team) {
      setEditingTeamId(team.id);
      setTeamFormName(team.name);
      setTeamFormDesc(team.description || '');
      setTeamFormLeader(team.leaderUid);
      setTeamFormMembers(team.memberUids.filter((id) => id !== team.leaderUid));
    } else {
      setEditingTeamId(undefined);
      setTeamFormName('');
      setTeamFormDesc('');
      setTeamFormLeader('');
      setTeamFormMembers([]);
    }
    setShowTeamModal(true);
  };

  const handleSaveTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaveFeedback(null);
    setBusy(true);
    try {
      const result = await backendApi.createOrUpdateTeam({
        teamId: editingTeamId,
        name: teamFormName,
        description: teamFormDesc,
        leaderUid: teamFormLeader,
        memberUids: teamFormMembers,
      });
      setShowTeamModal(false);
      setSaveFeedback({ message: 'Team saved successfully.', warnings: result.warnings });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save team.');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickRemoveTeamMember = async (team: SocietyTeam, removeUid: string) => {
    setSaveFeedback(null);
    const remaining = team.memberUids.filter((id) => id !== removeUid);
    if (remaining.length === 0) {
      setError('A team must have at least one member. Delete the team instead if no longer needed.');
      return;
    }
    setError(null);
    try {
      const nextLeader = team.leaderUid === removeUid ? remaining[0] : team.leaderUid;
      const result = await backendApi.createOrUpdateTeam({
        teamId: team.id,
        name: team.name,
        description: team.description,
        leaderUid: nextLeader,
        memberUids: remaining,
      });
      setSaveFeedback({ message: 'Team roster updated successfully.', warnings: result.warnings });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove member from team.');
    }
  };

  const handleDeleteTeam = async (teamId: string) => {
    if (!window.confirm('Delete this saved team? Existing tasks will keep their assignment details.')) {
      return;
    }
    await backendApi.deleteTeam({ teamId });
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!window.confirm('Delete this task permanently?')) {
      return;
    }
    await backendApi.deleteTask({ taskId });
  };

  const handleCreateOrUpdateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingTask.current) return;
    savingTask.current = true;
    setError(null);
    setSaveFeedback(null);
    setBusy(true);
    try {
      const result = await backendApi.createOrUpdateTask({
        taskId: editingTaskId,
        title,
        description,
        instructions,
        eventId: eventId || undefined,
        teamId: selectedTeamId || undefined,
        teamName: teamName.trim() || undefined,
        leaderUid: leaderUid || undefined,
        reviewerUids,
        assignedTo,
        priority,
        deadline: new Date(deadline).toISOString(),
        creditValue,
        workflowVersionId: !editingTaskId && selectedWorkflowVersionId ? selectedWorkflowVersionId : undefined,
        attachments: briefAttachments,
      });
      setShowCreateModal(false);
      setEditingTaskId(undefined);
      setSaveFeedback({ message: 'Task saved successfully.', warnings: result.warnings });
    } catch (err) {
      savingTask.current = false;
      setError(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setBusy(false);
    }
  };

  const handleCoordinateTaskAsLeader = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coordTask) return;
    setError(null);
    setBusy(true);
    try {
      await backendApi.coordinateTaskAsLeader({
        taskId: coordTask.id,
        instructions: coordInstructions,
        teamName: coordTeamName,
      });
      setCoordTask(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save team coordination notes.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadBriefFile = async (file: File) => {
    if (!identity) return;
    setBusy(true);
    setError(null);
    try {
      const ref = await uploadTaskBriefAttachment(`draft_${Date.now()}`, identity.uid, file);
      setBriefAttachments((prev) => [...prev, ref]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadSubmissionFile = async (file: File) => {
    if (!identity || !submitTaskTarget) return;
    setBusy(true);
    setError(null);
    try {
      const ref = await uploadTaskSubmissionAttachment(submitTaskTarget.id, identity.uid, file);
      setSubmissionFiles((prev) => [...prev, ref]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleMemberStatusToggle = async (taskId: string, next: 'assigned' | 'in_progress') => {
    setError(null);
    try {
      await backendApi.updateOwnTaskStatus({ taskId, status: next });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleSubmitWork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitTaskTarget) return;
    setBusy(true);
    setError(null);
    try {
      const links = submissionLinks
        .split('\n')
        .map((l) => l.trim())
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
      setSubmitTaskTarget(null);
      setSubmissionSummary('');
      setSubmissionLinks('');
      setSubmissionFiles([]);
      setChecklistAcknowledged(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed.');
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
        awardedCreditsOverride:
          decision === 'approved' && creditOverride.trim() !== ''
            ? Number(creditOverride)
            : undefined,
      });
      setReviewTarget(null);
      setReviewNotes('');
      setCreditOverride('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review action failed.');
    } finally {
      setBusy(false);
    }
  };

  const combinedTaskParticipantsCount = useMemo(
    () => new Set([...(leaderUid ? [leaderUid] : []), ...assignedTo]).size,
    [leaderUid, assignedTo],
  );

  const combinedTeamCount = useMemo(
    () => new Set([...(teamFormLeader ? [teamFormLeader] : []), ...teamFormMembers]).size,
    [teamFormLeader, teamFormMembers],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-navy-900">Task &amp; Team Management</h1>
          <p className="text-sm text-slate-600">
            Organise task teams with designated leaders: Assigned → In Progress → Submitted → Under
            Review → Approved.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {(isStaff || canAccessTeamsTab || canAccessReviewOrTeamQueue) && (
            <>
              <div className="inline-flex rounded-xl border border-beige-300 bg-white p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('tasks')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    viewMode === 'tasks' ? 'bg-navy-800 text-white' : 'text-navy-700'
                  }`}
                >
                  All Tasks ({tasks.length})
                </button>
                {canAccessTeamsTab && (
                  <button
                    type="button"
                    onClick={() => setViewMode('teams')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      viewMode === 'teams' ? 'bg-navy-800 text-white' : 'text-navy-700'
                    }`}
                  >
                    Teams ({visibleTeams.length})
                  </button>
                )}
                {canAccessReviewOrTeamQueue && (
                  <button
                    type="button"
                    onClick={() => setViewMode('reviews')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      viewMode === 'reviews' ? 'bg-navy-800 text-white' : 'text-navy-700'
                    }`}
                  >
                    {canReviewAnySubmission
                      ? `Review Queue (${pendingSubmissions.length})`
                      : `Team Submissions (${submissions.length})`}
                  </button>
                )}
              </div>
              {viewMode === 'teams' && canManageTasks ? (
                <button
                  type="button"
                  onClick={() => openTeamEditor()}
                  className="btn-primary"
                >
                  <Plus className="h-4 w-4" />
                  Create Team
                </button>
              ) : (
                canManageTasks &&
                !isViewingHistoricalSession && (
                  <button
                    type="button"
                    onClick={() => openCreateTaskModal()}
                    className="btn-primary"
                  >
                    <Plus className="h-4 w-4" />
                    Assign Task
                  </button>
                )
              )}
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
          {error}
        </div>
      )}
      {saveFeedback && <SaveFeedback {...saveFeedback} />}

      {/* Teams Management View (Staff & Team Leaders) */}
      {viewMode === 'teams' && canAccessTeamsTab && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {visibleTeams.map((team) => {
            const leader = members.find((m) => m.uid === team.leaderUid);
            const canEditThisTeam = canManageTasks || team.leaderUid === uid;
            return (
              <div key={team.id} className="portal-card p-6 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 border border-navy-100 px-2.5 py-0.5 text-[11px] font-semibold text-navy-800">
                        <Users className="h-3 w-3" />
                        {team.memberUids.length} Members
                      </span>
                      <h2 className="mt-2 font-serif text-2xl font-bold text-navy-900">
                        {team.name}
                      </h2>
                    </div>
                    <div className="flex items-center gap-1">
                      {canEditThisTeam && (
                        <button
                          type="button"
                          onClick={() => openTeamEditor(team)}
                          className="inline-flex items-center gap-1 rounded-lg border border-beige-200 px-2.5 py-1.5 text-xs font-semibold text-navy-800 hover:bg-beige-100"
                          title="Edit Team & Members"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      )}
                      {canManageTasks && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteTeam(team.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                          title="Delete Team"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {team.description && (
                    <p className="mt-1.5 text-xs text-slate-600">{team.description}</p>
                  )}

                  <div className="mt-4 rounded-xl border border-beige-300 bg-beige-50 p-3 flex items-center gap-3">
                    <MemberAvatar
                      name={leader?.name || 'Leader'}
                      avatarUrl={leader?.avatarUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1">
                        <Crown className="h-3 w-3" />
                        Team Leader
                      </p>
                      <p className="text-sm font-semibold text-navy-900 truncate">
                        {leader?.name || team.leaderUid}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Members (click × to remove or Edit to add/change leader)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {team.memberUids.map((mUid) => {
                        const m = members.find((x) => x.uid === mUid);
                        const isLeader = mUid === team.leaderUid;
                        return (
                          <span
                            key={mUid}
                            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ${
                              isLeader
                                ? 'bg-navy-900 text-beige-100 font-semibold'
                                : 'bg-beige-100 text-navy-900 border border-beige-200'
                            }`}
                          >
                            {isLeader && <Crown className="h-3 w-3 text-beige-300" />}
                            <span>{m?.name || mUid}</span>
                            {team.memberUids.length > 1 && (
                              <button
                                type="button"
                                onClick={() => void handleQuickRemoveTeamMember(team, mUid)}
                                className={`rounded-full p-0.5 transition ${
                                  isLeader
                                    ? 'hover:bg-navy-700 text-beige-200'
                                    : 'hover:bg-rose-100 text-slate-500 hover:text-rose-700'
                                }`}
                                title={`Remove ${m?.name || mUid} from team`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="border-t border-beige-200 pt-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openTeamEditor(team)}
                    className="text-xs font-semibold text-navy-700 hover:underline"
                  >
                    + Add / Modify Members
                  </button>
                  {canManageTasks && (
                    <button
                      type="button"
                      onClick={() => openCreateTaskModal(team)}
                      className="btn-secondary py-1.5 px-3 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Assign Task to Team
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {teams.length === 0 && (
            <div className="portal-card p-10 text-center col-span-full text-sm text-slate-500">
              No saved teams yet. Create reusable teams (e.g., Editorial Board, Design &amp; Layout)
              or define a team inline when assigning a task.
            </div>
          )}
        </div>
      )}

      {/* Tasks List View */}
      {viewMode === 'tasks' && (
        <div className="space-y-4">
          {tasks.map((task) => {
            const myState = task.assigneeStates[uid];
            const myOverdue = myState ? isTaskOverdueForMember(task, uid) : false;
            const leader = task.leaderUid
              ? members.find((m) => m.uid === task.leaderUid)
              : undefined;
            const amILeader = Boolean(task.leaderUid && task.leaderUid === uid);
            const showTeamRoster = isStaff || task.assignedTo.length > 1 || Boolean(task.teamName);

            return (
              <div key={task.id} className="portal-card p-6">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                  <div className="space-y-2 max-w-3xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge priority={task.priority} />
                      <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-xs font-semibold text-navy-900">
                        {task.creditValue} Credits
                      </span>
                      {task.workflowTemplateName && (
                        <span className="rounded-full border border-navy-200 bg-navy-50 px-2.5 py-0.5 text-[11px] font-semibold text-navy-800">
                          {task.workflowTemplateName} v{task.workflowVersionNumber || 1}
                        </span>
                      )}
                      {task.teamName && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-navy-900 px-2.5 py-0.5 text-xs font-semibold text-beige-100">
                          <Users className="h-3 w-3" />
                          Team: {task.teamName}
                        </span>
                      )}
                      {leader && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          <Crown className="h-3 w-3" />
                          Lead: {leader.name}
                          {amILeader ? ' (You)' : ''}
                        </span>
                      )}
                      {Array.isArray(task.reviewerUids) && task.reviewerUids.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                          <ClipboardCheck className="h-3 w-3" />
                          Task Reviewers: {task.reviewerUids.length}
                          {task.reviewerUids.includes(uid) ? ' (Includes You)' : ''}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3.5 w-3.5" />
                        Due {new Date(task.deadline).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <h2 className="font-serif text-xl font-bold text-navy-900">{task.title}</h2>
                    <p className="text-sm text-slate-600 whitespace-pre-line">{task.description}</p>
                    {task.instructions && (
                      <div className="rounded-xl bg-beige-50 border border-beige-200 p-3 text-xs text-navy-900">
                        <span className="font-semibold">Instructions:</span> {task.instructions}
                      </div>
                    )}
                    {task.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {task.attachments.map((att, i) => (
                          <a
                            key={i}
                            href={att.url}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-xs font-medium text-navy-800 hover:bg-beige-100"
                          >
                            {att.name}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Member & Staff Action Controls */}
                  <div className="flex flex-col items-start lg:items-end gap-2 shrink-0">
                    {myState && (
                      <>
                        <TaskStatusBadge
                          status={myState.status}
                          overdue={myOverdue}
                          customLabel={myState.currentStageLabel}
                        />
                        <div className="flex flex-wrap gap-2 mt-1">
                          {myState.status === 'assigned' && !isViewingHistoricalSession && (
                            <button
                              type="button"
                              onClick={() => void handleMemberStatusToggle(task.id, 'in_progress')}
                              className="btn-secondary py-1.5 px-3 text-xs"
                            >
                              Start Work
                            </button>
                          )}
                          {!isViewingHistoricalSession &&
                            (myState.status === 'assigned' ||
                              myState.status === 'in_progress' ||
                              myState.status === 'revision_required') && (
                            <button
                              type="button"
                              onClick={() => {
                                setError(null);
                                setSubmissionSummary('');
                                setSubmissionLinks('');
                                setSubmissionFiles([]);
                                setChecklistAcknowledged(false);
                                setSubmitTaskTarget(task);
                              }}
                              className="btn-primary py-1.5 px-3 text-xs"
                            >
                              <Send className="h-3.5 w-3.5" />
                              Submit Work
                            </button>
                          )}
                        </div>
                      </>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-1">
                      {canManageTasks && !isViewingHistoricalSession && (
                        <button
                          type="button"
                          onClick={() => openEditTaskModal(task)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-navy-800 hover:underline"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Task / Team
                        </button>
                      )}
                      {!canManageTasks && amILeader && !isViewingHistoricalSession && (
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setCoordInstructions(task.instructions || '');
                            setCoordTeamName(task.teamName || '');
                            setCoordTask(task);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:underline"
                        >
                          <Crown className="h-3.5 w-3.5" />
                          Coordinate Team Brief
                        </button>
                      )}
                      {effectiveRole === 'super_admin' && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteTask(task.id)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setHistoryTask(task)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-navy-700 hover:underline"
                      >
                        <History className="h-3.5 w-3.5" />
                        Task History
                      </button>
                    </div>
                  </div>
                </div>

                {/* Team Roster & Progress (visible to Staff and Team Members) */}
                {showTeamRoster && (
                  <div className="mt-5 border-t border-beige-200 pt-4">
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      {task.teamName ? `${task.teamName} — Members Progress` : 'Assigned Members Progress'}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {task.assignedTo.map((mUid) => {
                        const member = members.find((m) => m.uid === mUid);
                        const st = task.assigneeStates[mUid]?.status || 'assigned';
                        const overdue = isTaskOverdueForMember(task, mUid);
                        const isLeader = task.leaderUid === mUid;
                        return (
                          <div
                            key={mUid}
                            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                              isLeader
                                ? 'border-amber-300 bg-amber-50/70'
                                : 'border-beige-200 bg-beige-50'
                            }`}
                          >
                            {isLeader && (
                              <span title="Team Leader">
                                <Crown className="h-3.5 w-3.5 text-amber-700" />
                              </span>
                            )}
                            <span className="font-semibold text-navy-900">
                              {member?.name || mUid}
                            </span>
                            <TaskStatusBadge status={st} overdue={overdue} />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {tasks.length === 0 && (
            <div className="portal-card p-10 text-center text-sm text-slate-500">
              No tasks found yet.
            </div>
          )}
        </div>
      )}

      {/* Submissions Review & Team Leader Queue */}
      {viewMode === 'reviews' && canAccessReviewOrTeamQueue && (
        <div className="space-y-4">
          {submissions.map((sub) => (
            <div key={sub.id} className="portal-card p-6">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <TaskStatusBadge status={sub.status} />
                    {sub.teamName && (
                      <span className="rounded-full bg-navy-50 border border-navy-100 px-2.5 py-0.5 text-xs font-semibold text-navy-800">
                        Team: {sub.teamName}
                      </span>
                    )}
                    {sub.isTeamLeaderSubmission && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                        <Crown className="h-3 w-3" />
                        Team Leader
                      </span>
                    )}
                    <span className="text-xs text-slate-500">
                      Submitted {new Date(sub.submittedAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <h3 className="mt-2 font-serif text-xl font-bold text-navy-900">
                    {sub.taskTitle}
                  </h3>
                  <p className="text-xs font-semibold text-navy-700 mt-0.5">
                    By {sub.memberName}
                  </p>
                  <p className="mt-2 text-sm text-slate-700 whitespace-pre-line">{sub.summary}</p>
                  <div className="mt-3"><SubmissionResources submission={sub} /></div>
                  {sub.reviewNotes && (
                    <p className="mt-3 text-xs text-slate-600">
                      <span className="font-semibold">Reviewer note:</span> {sub.reviewNotes}
                    </p>
                  )}
                </div>

                {canCallerReviewSubmission(sub) && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setReviewTarget(sub);
                    }}
                    className="btn-primary shrink-0"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    Inspect &amp; Review
                  </button>
                )}

                {!canCallerReviewSubmission(sub) &&
                  sub.status !== 'approved' &&
                  sub.taskLeaderUid === uid &&
                  sub.memberUid !== uid && (
                    <span className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900 shrink-0">
                      Team Leader View (Approval requires appointed Reviewer)
                    </span>
                  )}

                {sub.status === 'approved' && (
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                    <CheckCircle2 className="h-4 w-4" />+{sub.creditsAwarded ?? 0} Credits Awarded
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Saved Team Modal */}
      {showTeamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handleSaveTeam}
            className="portal-card max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {editingTeamId ? 'Modify Society Team' : 'Create Society Team'}
              </h2>
              <button
                type="button"
                onClick={() => setShowTeamModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Team Name</label>
              <input
                required
                value={teamFormName}
                onChange={(e) => setTeamFormName(e.target.value)}
                className="input-field mt-1"
                placeholder="e.g., Editorial Proofreading Team"
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Team Purpose / Scope (Optional)
              </label>
              <textarea
                rows={2}
                value={teamFormDesc}
                onChange={(e) => setTeamFormDesc(e.target.value)}
                className="input-field mt-1"
                placeholder="Handles peer review formatting and clinical case proofing..."
              />
            </div>

            {/* Option 1: Select Team Leader independently */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <label className="text-xs font-bold uppercase text-amber-900 flex items-center gap-1.5">
                <Crown className="h-3.5 w-3.5 text-amber-700" />
                Select Team Leader
              </label>
              <select
                required
                disabled={Boolean(editingTeamId && !canManageTasks)}
                value={teamFormLeader}
                onChange={(e) => setTeamFormLeader(e.target.value)}
                className="input-field mt-1.5 disabled:opacity-70"
              >
                <option value="">Choose a Team Leader...</option>
                {activeMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.name} — {m.designation}
                  </option>
                ))}
              </select>
            </div>

            {/* Option 2: Select Team Members independently (add / remove freely) */}
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Select Team Members ({teamFormMembers.filter((id) => id !== teamFormLeader).length} additional members • {combinedTeamCount} total)
              </label>
              <div className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-beige-200 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {activeMembers.map((m) => {
                  const isChosenLeader = m.uid === teamFormLeader;
                  return (
                    <label
                      key={m.uid}
                      className={`flex items-center gap-2 text-xs p-1.5 rounded ${
                        isChosenLeader ? 'bg-amber-50 text-amber-900' : 'hover:bg-beige-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChosenLeader || teamFormMembers.includes(m.uid)}
                        disabled={isChosenLeader}
                        onChange={() => toggleTeamFormMember(m.uid)}
                      />
                      <span className="truncate font-medium">
                        {m.name} {isChosenLeader ? '(Leader)' : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowTeamModal(false)} className="btn-ghost">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || combinedTeamCount === 0}
                className="btn-primary"
              >
                {busy ? 'Saving...' : editingTeamId ? 'Save Team Changes' : 'Create Team'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Assign / Edit Task Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handleCreateOrUpdateTask}
            className="portal-card max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {editingTaskId ? 'Modify Task & Team Assignment' : 'Assign Task to Team / Members'}
              </h2>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Load from Saved Team OR customize inline */}
            <div className="rounded-xl border border-beige-300 bg-beige-50 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">
                    Load Saved Team (Optional)
                  </label>
                  <select
                    value={selectedTeamId}
                    onChange={(e) => applySavedTeamToTask(e.target.value)}
                    className="input-field mt-1"
                  >
                    <option value="">Custom Team / Individual</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.memberUids.length} members)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">
                    Team Name for This Task
                  </label>
                  <input
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    className="input-field mt-1"
                    placeholder="e.g., Editorial Desk Team"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold uppercase text-navy-800">Task Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="input-field mt-1"
                  placeholder="Proofread Vol. 4 Editorial Section"
                />
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Priority</label>
                <select
                  value={priority}
                  onChange={(e) => handlePriorityChange(e.target.value as TaskPriority)}
                  className="input-field mt-1"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Credit Value
                  {effectiveRole === 'secretary' &&
                    ` (Max ${creditPolicy.secretaryMaxAwardPerAction})`}
                </label>
                <input
                  type="number"
                  min={0}
                  max={
                    effectiveRole === 'secretary'
                      ? creditPolicy.secretaryMaxAwardPerAction
                      : 1000
                  }
                  required
                  value={creditValue}
                  onChange={(e) => setCreditValue(Number(e.target.value))}
                  className="input-field mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Deadline</label>
                <input
                  type="datetime-local"
                  required
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="input-field mt-1"
                />
              </div>

              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Linked Event (Optional)
                </label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="input-field mt-1"
                >
                  <option value="">None</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Workflow Template (Immutable Upon Creation)
                </label>
                {editingTaskId ? (
                  <p className="mt-1 rounded-xl border border-beige-200 bg-beige-50 px-3 py-2 text-xs text-slate-700">
                    {tasks.find((t) => t.id === editingTaskId)?.workflowTemplateName
                      ? `${tasks.find((t) => t.id === editingTaskId)?.workflowTemplateName} (v${
                          tasks.find((t) => t.id === editingTaskId)?.workflowVersionNumber || 1
                        }) — Locked`
                      : 'Classic Standard Workflow — Locked'}
                  </p>
                ) : (
                  <select
                    value={selectedWorkflowVersionId}
                    onChange={(e) => setSelectedWorkflowVersionId(e.target.value)}
                    className="input-field mt-1"
                  >
                    <option value="">Classic Standard Task Lifecycle</option>
                    {publishedWorkflows.map((wf) => (
                      <option key={wf.id} value={wf.latestPublishedVersionId || ''}>
                        {wf.name} (v{wf.latestVersionNumber} — {wf.category})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Description</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="input-field mt-1"
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Supporting Instructions
              </label>
              <textarea
                rows={2}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                className="input-field mt-1"
              />
            </div>

            {/* Option 1: Select Team Leader independently */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
              <label className="text-xs font-bold uppercase text-amber-900 flex items-center gap-1.5">
                <Crown className="h-3.5 w-3.5 text-amber-700" />
                Select Team Leader
              </label>
              <select
                value={leaderUid}
                onChange={(e) => setLeaderUid(e.target.value)}
                className="input-field mt-1.5"
              >
                <option value="">Choose a Team Leader...</option>
                {activeMembers.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.name} — {m.designation}
                  </option>
                ))}
              </select>
            </div>

            {/* Option 2: Select Team Members independently */}
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Select Team Members ({assignedTo.filter((id) => id !== leaderUid).length} additional • {combinedTaskParticipantsCount} total)
              </label>
              <div className="mt-1.5 max-h-36 overflow-y-auto rounded-xl border border-beige-200 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {activeMembers.map((m) => {
                  const isChosenLeader = m.uid === leaderUid;
                  return (
                    <label
                      key={m.uid}
                      className={`flex items-center gap-2 text-xs p-1.5 rounded ${
                        isChosenLeader ? 'bg-amber-50 text-amber-900' : 'hover:bg-beige-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChosenLeader || assignedTo.includes(m.uid)}
                        disabled={isChosenLeader}
                        onChange={() => toggleTaskMember(m.uid)}
                      />
                      <span className="truncate font-medium">
                        {m.name} {isChosenLeader ? '(Leader)' : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Option 3: Task-Specific Reviewers (Optional Isolation) */}
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
              <label className="text-xs font-bold uppercase text-indigo-900 flex items-center gap-1.5">
                <ClipboardCheck className="h-3.5 w-3.5 text-indigo-700" />
                Appoint Task-Specific Reviewers ({reviewerUids.length} selected — Optional)
              </label>
              <p className="text-[11px] text-slate-600 mt-0.5 mb-2">
                Leave unselected to allow any Secretary or custom Reviewer role. Selecting specific reviewers isolates review &amp; approval strictly to them (plus Super Admin, excluding self-review).
              </p>
              <div className="max-h-32 overflow-y-auto rounded-lg border border-indigo-100 bg-white p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {activeMembers.map((m) => (
                  <label key={m.uid} className="flex items-center gap-2 text-xs p-1 rounded hover:bg-indigo-50/50">
                    <input
                      type="checkbox"
                      checked={reviewerUids.includes(m.uid)}
                      onChange={() => toggleTaskReviewer(m.uid)}
                    />
                    <span className="truncate font-medium">
                      {m.name} — {m.designation}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <label
                className={`btn-secondary text-xs ${
                  STORAGE_UPLOADS_ENABLED ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <FileUp className="h-4 w-4" />
                {STORAGE_UPLOADS_ENABLED ? `Attach Brief File (${briefAttachments.length})` : 'File Upload Disabled (Spark)'}
                <input
                  type="file"
                  className="hidden"
                  disabled={!STORAGE_UPLOADS_ENABLED}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadBriefFile(f);
                  }}
                />
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowCreateModal(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || combinedTaskParticipantsCount === 0}
                  className="btn-primary"
                >
                  {busy ? 'Saving...' : editingTaskId ? 'Save Changes' : 'Assign Task'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Member Submission Modal */}
      {submitTaskTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handleSubmitWork}
            className="portal-card max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">Submit Completed Work</h2>
              <button
                type="button"
                onClick={() => setSubmitTaskTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs font-semibold text-navy-700">{submitTaskTarget.title}</p>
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
                Work Summary &amp; Notes
              </label>
              <textarea
                required={submitTaskTarget.workflowSnapshot?.submissionRequirements?.requireSummary !== false}
                minLength={submitTaskTarget.workflowSnapshot?.submissionRequirements?.minSummaryLength || 0}
                rows={4}
                value={submissionSummary}
                onChange={(e) => setSubmissionSummary(e.target.value)}
                className="input-field mt-1"
                placeholder="Describe what you completed, key edits, or deliverables..."
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Reference Links{' '}
                {submitTaskTarget.workflowSnapshot?.submissionRequirements?.requireExternalLink
                  ? '(Required)'
                  : '(Optional, one per line)'}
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
              <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950 cursor-pointer">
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
                  STORAGE_UPLOADS_ENABLED ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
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
                    if (f) void handleUploadSubmissionFile(f);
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

            <SubmissionUploadControls uploads={uploads} disabled={busy} />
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
              disabled={busy}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSubmitTaskTarget(null)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button type="submit" disabled={busy || uploads.blocked} className="btn-primary">
                {busy ? 'Submitting...' : 'Submit for Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reviewer Modal */}
      {reviewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="portal-card max-w-lg w-full p-6 sm:p-8 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">Review Submission</h2>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-beige-50 border border-beige-200 p-4 text-xs space-y-1">
              <p className="font-bold text-navy-900">{reviewTarget.taskTitle}</p>
              <p className="text-slate-600">
                Member: {reviewTarget.memberName}
                {reviewTarget.teamName ? ` • Team: ${reviewTarget.teamName}` : ''}
                {reviewTarget.isTeamLeaderSubmission ? ' (Team Leader)' : ''}
              </p>
              <p className="mt-2 text-sm text-navy-900 whitespace-pre-line">{reviewTarget.summary}</p>
              <SubmissionResources submission={reviewTarget} />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Reviewer Feedback / Notes
              </label>
              <textarea
                rows={3}
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                className="input-field mt-1"
                placeholder="Provide feedback or revision instructions..."
              />
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Override Awarded Credits (Optional, leave blank for task default)
              </label>
              <input
                type="number"
                min={0}
                value={creditOverride}
                onChange={(e) => setCreditOverride(e.target.value)}
                className="input-field mt-1"
                placeholder="Default task credit value"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReviewDecision('under_review')}
                className="btn-secondary text-xs"
              >
                Mark Under Review
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReviewDecision('revision_required')}
                className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                Request Revision
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReviewDecision('rejected')}
                className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReviewDecision('approved')}
                className="btn-primary text-xs bg-emerald-700 hover:bg-emerald-800"
              >
                Approve &amp; Award Credits
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Team Leader Brief Coordination Modal */}
      {coordTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handleCoordinateTaskAsLeader}
            className="portal-card max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900 flex items-center gap-2">
                <Crown className="h-5 w-5 text-amber-700" />
                Coordinate Team Brief
              </h2>
              <button
                type="button"
                onClick={() => setCoordTask(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              As appointed Team Leader for <strong>{coordTask.title}</strong>, you can update execution instructions and team label. Credit limits, workflows, and approvals remain locked by database rules.
            </p>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Team Name</label>
              <input
                value={coordTeamName}
                onChange={(e) => setCoordTeamName(e.target.value)}
                className="input-field mt-1"
                placeholder="Optional team label"
              />
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Team Coordination Instructions</label>
              <textarea
                rows={4}
                required
                value={coordInstructions}
                onChange={(e) => setCoordInstructions(e.target.value)}
                className="input-field mt-1"
                placeholder="Share section allocation, milestones, or formatting checklist for team members..."
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCoordTask(null)} className="btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? 'Saving...' : 'Save Team Brief'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* History Modal */}
      {historyTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="portal-card max-w-lg w-full max-h-[80vh] overflow-y-auto p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-serif text-xl font-bold text-navy-900">
                History: {historyTask.title}
              </h2>
              <button
                type="button"
                onClick={() => setHistoryTask(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4">
              {Object.entries(historyTask.assigneeStates).map(([mUid, state]) => {
                const member = members.find((m) => m.uid === mUid);
                return (
                  <div key={mUid} className="rounded-xl border border-beige-200 p-3">
                    <p className="text-xs font-bold text-navy-900 mb-2 flex items-center gap-1.5">
                      {historyTask.leaderUid === mUid && (
                        <Crown className="h-3.5 w-3.5 text-amber-700" />
                      )}
                      {member?.name || mUid}
                    </p>
                    <ul className="space-y-1.5 text-xs text-slate-600">
                      {state.history.map((h, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <span>
                            <strong className="text-navy-800">{h.status}</strong>
                            {h.note ? ` — ${h.note}` : ''}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400">
                            {new Date(h.timestamp).toLocaleString('en-IN')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
