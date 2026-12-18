import React from 'react';
import {
  Activity,
  AlertTriangle,
  AtSign,
  Award,
  CheckCircle2,
  CheckSquare,
  Circle,
  ClipboardCheck,
  Clock,
  Crown,
  Edit3,
  GitBranch,
  Lock,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { MemberAvatar, PriorityBadge, TaskStatusBadge } from '@/components/ui/Badges';
import { formatDisplayDate, formatDisplayDateTime } from '@/utils/dateFormat';
import { emptyPermissionMap, type EffectivePermissionMap } from '@/config/permissionCatalog';
import {
  buildPersonalizedActivityFeed,
  extractMentionedUidsFromBody,
  getEligibleMentionMembers,
} from '@/utils/notificationEngine';
import {
  isTaskDependencyBlocked,
  isTaskFullyApproved,
  isTaskOverdueOverall,
  type ProjectProgressReport,
} from '@/services/db/projects.repo';
import type {
  CreditTransaction,
  MemberProfile,
  ProjectMilestone,
  ProjectUpdate,
  ProjectUpdateKind,
  ProjectUpdateVisibility,
  SocietyProject,
  SocietyTask,
  TaskSubmission,
  TaskWorkflowStatus,
} from '@/types/domain';

export function ProjectStatusBadge({ status }: { status: SocietyProject['status'] }) {
  const styles: Record<SocietyProject['status'], string> = {
    draft: 'bg-slate-100 text-slate-700 border-slate-200',
    planned: 'bg-sky-50 text-sky-800 border-sky-200',
    active: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    on_hold: 'bg-amber-50 text-amber-800 border-amber-200',
    under_final_review: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    completed: 'bg-navy-900 text-beige-100 border-navy-900',
    archived: 'bg-beige-200 text-navy-900 border-beige-300',
  };
  const label = status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles[status]}`}>
      {status === 'archived' && <Lock className="h-3 w-3" />}
      {label}
    </span>
  );
}

export const ProjectOverviewTab: React.FC<{
  project: SocietyProject;
  report: ProjectProgressReport;
  milestones: ProjectMilestone[];
  updates: ProjectUpdate[];
  members: MemberProfile[];
  currentUid?: string;
  myPermissions?: EffectivePermissionMap;
  canCoordinate?: boolean;
  busy?: boolean;
  onToggleObjective?: (objectiveIndex: number) => void;
  onSwitchTab: (tab: string) => void;
}> = ({
  project,
  report,
  milestones,
  updates,
  members,
  currentUid = '',
  myPermissions,
  canCoordinate = false,
  busy = false,
  onToggleObjective,
  onSwitchTab,
}) => {
  const coordinators = project.coordinatorUids
    .map((u) => members.find((m) => m.uid === u))
    .filter((m): m is MemberProfile => Boolean(m));
  const completedObjectiveSet = new Set(project.completedObjectiveIndices || []);
  const projectActivityFeed = React.useMemo(
    () =>
      buildPersonalizedActivityFeed({
        uid: currentUid,
        permissions: myPermissions || emptyPermissionMap(),
        projects: [project],
        tasks: [...report.requiredTasks, ...report.optionalTasks],
        milestones,
        updates,
        announcements: [],
        events: [],
        creditTransactions: [],
        scopeProjectId: project.id,
        limit: 6,
      }),
    [currentUid, myPermissions, project, report.requiredTasks, report.optionalTasks, milestones, updates],
  );
  const upcomingDeadlines = report.requiredTasks
    .filter((t) => !isTaskFullyApproved(t))
    .slice()
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="portal-card p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Overall Project Progress
          </p>
          {report.overallAvailable ? (
            <>
              <p className="mt-1 font-serif text-3xl font-bold text-navy-900">
                {report.overallPercent}%
              </p>
              <div className="mt-2 h-2 w-full rounded-full bg-beige-200 overflow-hidden">
                <div
                  className="h-full bg-navy-800 transition-all"
                  style={{ width: `${report.overallPercent}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-600">
                {report.overallCompletedRequiredCount} of {report.overallRequiredCount} required tasks completed
              </p>
              {report.overallStale && report.staleReason && (
                <p className="mt-1 text-[10px] font-medium text-amber-800">
                  Sync pending{report.aggregateUpdatedAt ? ` (${formatDisplayDate(report.aggregateUpdatedAt)})` : ''}
                </p>
              )}
            </>
          ) : (
            <div className="mt-2 space-y-1">
              <p className="font-serif text-lg font-bold text-slate-700">Scoped View</p>
              <p className="text-[11px] text-slate-500">
                Project-wide summary will appear once an administrator syncs project aggregates.
              </p>
            </div>
          )}
        </div>

        <div className="portal-card p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            My Assigned Work
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-navy-900">
            {report.myWork.assignedCount > 0 ? `${report.myWork.percent}%` : '—'}
          </p>
          <div className="mt-2 h-2 w-full rounded-full bg-beige-200 overflow-hidden">
            <div
              className="h-full bg-emerald-600 transition-all"
              style={{ width: `${report.myWork.percent}%` }}
            />
          </div>
          <p className="mt-1.5 text-[11px] text-slate-600">
            {report.myWork.assignedCount > 0
              ? `${report.myWork.completedCount} of ${report.myWork.assignedCount} assigned tasks approved`
              : 'No tasks assigned directly to you'}
          </p>
        </div>

        <div className="portal-card p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Teams &amp; Milestones
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-navy-900">
            {project.teams.length} Teams
          </p>
          <p className="mt-1.5 text-xs text-slate-600">
            {milestones.filter((m) => m.status === 'completed').length} of {milestones.length} milestones completed
          </p>
        </div>

        <div className="portal-card p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Blocked / Overdue
          </p>
          <p className="mt-1 font-serif text-3xl font-bold text-amber-700">
            {report.overallAvailable ? report.overallBlockedCount : report.blockedTasks.length} Blocked
          </p>
          <p className="mt-1.5 text-xs text-rose-700 font-semibold">
            {report.overdueTasks.length} overdue in my view
          </p>
        </div>

        <div className="portal-card p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Target Deadline
          </p>
          <p className="mt-1 font-serif text-xl font-bold text-navy-900">
            {formatDisplayDate(project.deadline)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600">
            Started {formatDisplayDate(project.startDate)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="portal-card p-6 lg:col-span-2 space-y-5">
          <div>
            <h2 className="scroll-mt-28 font-serif text-xl font-bold text-navy-900">Project Objectives</h2>
            <p className="mt-1 text-sm text-slate-600 whitespace-pre-line">{project.description}</p>
            {project.objectives.length > 0 && (
              <ul className="mt-3 space-y-2">
                {project.objectives.map((obj, idx) => {
                  const isCompleted =
                    project.status === 'completed' || completedObjectiveSet.has(idx);
                  const canToggle = Boolean(
                    canCoordinate && project.status !== 'archived' && project.status !== 'completed' && onToggleObjective,
                  );
                  return (
                    <li
                      key={idx}
                      className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-xs ${
                        isCompleted
                          ? 'border-emerald-200 bg-emerald-50/70 text-navy-900'
                          : 'border-beige-200 bg-beige-50/60 text-navy-900'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {canToggle ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => onToggleObjective?.(idx)}
                            aria-label={isCompleted ? `Mark objective ${idx + 1} incomplete` : `Mark objective ${idx + 1} completed`}
                            className="shrink-0 mt-0.5 focus:outline-none"
                          >
                            {isCompleted ? (
                              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Circle className="h-4 w-4 text-slate-400 hover:text-navy-700" />
                            )}
                          </button>
                        ) : isCompleted ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Circle className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <span className={isCompleted ? 'font-medium text-navy-900' : 'text-slate-700'}>
                          {obj}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          isCompleted
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200/80 text-slate-700'
                        }`}
                      >
                        {isCompleted ? 'Completed' : 'In Progress'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="scroll-mt-28 font-serif text-lg font-bold text-navy-900">Team-Wise Progress</h3>
              <button
                type="button"
                onClick={() => onSwitchTab('teams')}
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                Inspect Teams →
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {report.teamProgress.map((tp) => {
                const lead = members.find((m) => m.uid === tp.leaderUid);
                return (
                  <div key={tp.teamId} className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-navy-900">{tp.teamName}</p>
                        <p className="text-[11px] text-slate-600">
                          Lead: {lead?.name || tp.leaderUid} • {tp.memberCount} members
                        </p>
                      </div>
                      <span className="font-mono text-xs font-bold text-navy-900">
                        {tp.isAggregateAvailable ? `${tp.percent}%` : 'Scoped'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-beige-200 overflow-hidden">
                      <div
                        className="h-full bg-navy-800"
                        style={{ width: `${tp.isAggregateAvailable ? tp.percent : 0}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {tp.isAggregateAvailable
                        ? `${tp.completedRequiredTasks} of ${tp.requiredTasks} required tasks completed${
                            tp.blockedTasks > 0 ? ` • ${tp.blockedTasks} blocked` : ''
                          }${tp.overdueTasks > 0 ? ` • ${tp.overdueTasks} overdue` : ''}`
                        : 'Team-wide aggregate not synced yet'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <div className="portal-card p-5 space-y-3">
            <h3 className="scroll-mt-28 font-serif text-lg font-bold text-navy-900 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-navy-800" />
              Project Coordinators
            </h3>
            <div className="space-y-2">
              {coordinators.map((c) => (
                <div key={c.uid} className="flex items-center gap-2.5 text-xs">
                  <MemberAvatar name={c.name} avatarUrl={c.avatarUrl} size="sm" />
                  <div className="min-w-0">
                    <p className="font-semibold text-navy-900 truncate">{c.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{c.designation}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 border-t border-beige-200 pt-2">
              Overall progress reflects how many required project tasks have received final approval. Personal assigned work is tracked separately above, and optional tasks never hold back completion.
            </p>
          </div>

          <div className="portal-card p-5 space-y-3">
            <h3 className="scroll-mt-28 font-serif text-lg font-bold text-navy-900 flex items-center gap-2">
              <Clock className="h-4 w-4 text-amber-700" />
              Upcoming &amp; Overdue Deadlines
            </h3>
            {upcomingDeadlines.length === 0 ? (
              <p className="text-xs text-slate-500">All visible assigned tasks are completed cleanly.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {upcomingDeadlines.map((t) => {
                  const overdue = isTaskOverdueOverall(t);
                  const blocked = isTaskDependencyBlocked(t, [...report.requiredTasks, ...report.optionalTasks]);
                  return (
                    <li key={t.id} className="rounded-lg border border-beige-200 bg-beige-50/60 p-2.5">
                      <p className="font-semibold text-navy-900">{t.title}</p>
                      <p className="text-[11px] text-slate-500 flex flex-wrap gap-2 mt-0.5">
                        <span className={overdue ? 'text-rose-700 font-bold' : ''}>
                          Due {formatDisplayDate(t.deadline)}
                          {overdue ? ' (Overdue)' : ''}
                        </span>
                        {blocked.blocked && (
                          <span className="text-amber-700 font-semibold">• Waiting prerequisite</span>
                        )}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="portal-card p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-navy-900">Recent Discussions</h3>
              <button
                type="button"
                onClick={() => onSwitchTab('discussions')}
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                Open Feed
              </button>
            </div>
            {updates.slice(0, 3).map((u) => (
              <div key={u.id} className="text-xs border-b border-beige-100 pb-2 last:border-b-0">
                <p className="font-semibold text-navy-900">{u.authorName}</p>
                <p className="text-slate-600 line-clamp-2">{u.body}</p>
              </div>
            ))}
            {updates.length === 0 && (
              <p className="text-xs text-slate-500">No project updates posted yet.</p>
            )}
          </div>

          <div className="portal-card p-5 space-y-2">
            <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-navy-700" />
              Project Recent Activity
            </h3>
            {projectActivityFeed.length === 0 ? (
              <p className="text-xs text-slate-500">No recent workspace activity recorded yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {projectActivityFeed.map((item) => (
                  <li key={item.id} className="border-b border-beige-100 pb-2 last:border-b-0">
                    <p className="font-semibold text-navy-900">{item.title}</p>
                    <p className="text-[11px] text-slate-600 line-clamp-1">{item.description}</p>
                    <p className="text-[10px] text-slate-400">{formatDisplayDate(item.timestamp)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export const ProjectTeamsTab: React.FC<{
  project: SocietyProject;
  report: ProjectProgressReport;
  members: MemberProfile[];
  canEditProject: boolean;
  onEditTeams: () => void;
}> = ({ project, report, members, canEditProject, onEditTeams }) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-serif text-xl font-bold text-navy-900">Project Teams &amp; Workstreams</h2>
        <p className="text-xs text-slate-600">
          Multiple specialized teams collaborate independently inside this project.
        </p>
      </div>
      {canEditProject && project.status !== 'archived' && (
        <button type="button" onClick={onEditTeams} className="btn-secondary text-xs">
          Edit Teams &amp; Members
        </button>
      )}
    </div>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {project.teams.map((team) => {
        const tp = report.teamProgress.find((x) => x.teamId === team.teamId);
        const leader = members.find((m) => m.uid === team.leaderUid);
        return (
          <div key={team.teamId} className="portal-card p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-xl font-bold text-navy-900">{team.teamName}</h3>
                {team.roleDescription && (
                  <p className="text-xs text-slate-600 mt-1">{team.roleDescription}</p>
                )}
              </div>
              <span className="rounded-full bg-navy-900 text-beige-100 px-3 py-1 text-xs font-bold">
                {tp?.isAggregateAvailable ? `${tp.percent}%` : 'Scoped'}
              </span>
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 flex items-center gap-3">
              <Crown className="h-4 w-4 text-amber-700 shrink-0" />
              <div className="min-w-0 text-xs">
                <p className="font-bold uppercase tracking-wider text-amber-900">Team Leader</p>
                <p className="font-semibold text-navy-900 truncate">
                  {leader?.name || team.leaderUid} ({leader?.designation || 'Member'})
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {team.memberUids.map((mUid) => {
                const m = members.find((x) => x.uid === mUid);
                return (
                  <span
                    key={mUid}
                    className="inline-flex items-center gap-1.5 rounded-full border border-beige-200 bg-beige-50 px-2.5 py-1 text-xs text-navy-900"
                  >
                    {m?.name || mUid}
                  </span>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

export const ProjectKanbanTab: React.FC<{
  project: SocietyProject;
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  uid: string;
  canReviewGlobal: boolean;
  onMoveStage: (task: SocietyTask, targetStatus: TaskWorkflowStatus, submissionId?: string) => void;
  onOpenSubmit: (task: SocietyTask) => void;
  busy: boolean;
}> = ({ project, tasks, submissions, uid, canReviewGlobal, onMoveStage, onOpenSubmit, busy }) => {
  const columns: Array<{ status: TaskWorkflowStatus; title: string; tone: string }> = [
    { status: 'assigned', title: 'Assigned / Queued', tone: 'border-slate-300' },
    { status: 'in_progress', title: 'In Progress', tone: 'border-sky-300' },
    { status: 'submitted', title: 'Submitted', tone: 'border-amber-300' },
    { status: 'under_review', title: 'Under Review', tone: 'border-indigo-300' },
    { status: 'revision_required', title: 'Revision Loop', tone: 'border-rose-300' },
    { status: 'approved', title: 'Approved', tone: 'border-emerald-300' },
  ];

  const deriveKanbanBucket = (task: SocietyTask): TaskWorkflowStatus => {
    if (isTaskFullyApproved(task)) return 'approved';
    const states = Object.values(task.assigneeStates || {});
    if (states.some((s) => s.status === 'revision_required')) return 'revision_required';
    if (states.some((s) => s.status === 'under_review')) return 'under_review';
    if (states.some((s) => s.status === 'submitted')) return 'submitted';
    if (states.some((s) => s.status === 'in_progress')) return 'in_progress';
    return 'assigned';
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-beige-300 bg-beige-50 p-3 text-xs text-navy-900">
        Stage moves automatically follow your project&apos;s published review workflow, prerequisite task order, and assigned reviewer permissions.
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {columns.map((col) => {
          const colTasks = tasks.filter((t) => deriveKanbanBucket(t) === col.status);
          return (
            <div key={col.status} className={`portal-card p-4 border-t-4 ${col.tone} space-y-3`}>
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-base font-bold text-navy-900">{col.title}</h3>
                <span className="rounded-full bg-beige-200 px-2 py-0.5 text-xs font-bold text-navy-900">
                  {colTasks.length}
                </span>
              </div>
              <div className="space-y-3">
                {colTasks.map((task) => {
                  const depCheck = isTaskDependencyBlocked(task, tasks);
                  const amAssigned = task.assignedTo.includes(uid);
                  const myStatus = task.assigneeStates?.[uid]?.status;
                  const latestPendingSub = submissions.find(
                    (s) =>
                      s.taskId === task.id &&
                      s.memberUid !== uid &&
                      s.status !== 'approved' &&
                      (!task.reviewerUids?.length || task.reviewerUids.includes(uid) || canReviewGlobal),
                  );
                  const isScopedRev = Boolean(
                    task.reviewerUids?.length ? task.reviewerUids.includes(uid) : canReviewGlobal,
                  );

                  return (
                    <div key={task.id} className="rounded-xl border border-beige-200 bg-beige-50/70 p-3.5 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PriorityBadge priority={task.priority} />
                        {task.teamName && (
                          <span className="rounded-full bg-navy-900 text-beige-100 px-2 py-0.5 text-[10px] font-semibold">
                            {task.teamName}
                          </span>
                        )}
                        {depCheck.blocked && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-bold">
                            <Lock className="h-2.5 w-2.5" />
                            Blocked
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-navy-900">{task.title}</p>
                      <p className="text-[11px] text-slate-500">
                        Due {formatDisplayDate(task.deadline)} • {task.creditValue} credits
                      </p>

                      {project.status !== 'archived' && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {amAssigned && myStatus === 'assigned' && !depCheck.blocked && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onMoveStage(task, 'in_progress')}
                              className="rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-sky-900 hover:bg-sky-100"
                            >
                              Move → In Progress
                            </button>
                          )}
                          {amAssigned &&
                            (myStatus === 'assigned' || myStatus === 'in_progress' || myStatus === 'revision_required') &&
                            !depCheck.blocked && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onOpenSubmit(task)}
                                className="rounded-lg bg-navy-800 px-2 py-1 text-[11px] font-semibold text-white hover:bg-navy-900"
                              >
                                Submit Deliverable
                              </button>
                            )}
                          {isScopedRev && latestPendingSub && col.status === 'submitted' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onMoveStage(task, 'under_review', latestPendingSub.id)}
                              className="rounded-lg border border-indigo-300 bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100"
                            >
                              Move → Under Review
                            </button>
                          )}
                          {isScopedRev &&
                            latestPendingSub &&
                            (col.status === 'submitted' || col.status === 'under_review') && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onMoveStage(task, 'approved', latestPendingSub.id)}
                                className="rounded-lg bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800"
                              >
                                Approve
                              </button>
                            )}
                        </div>
                      )}
                    </div>
                  );
                })}
                {colTasks.length === 0 && (
                  <p className="text-xs italic text-slate-400 py-4 text-center">No tasks in this column</p>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const ProjectMilestonesTab: React.FC<{
  project: SocietyProject;
  report: ProjectProgressReport;
  milestones: ProjectMilestone[];
  canCoordinate: boolean;
  onAddMilestone: () => void;
  onUpdateMilestoneStatus: (m: ProjectMilestone, nextStatus: ProjectMilestone['status']) => void;
  busy: boolean;
}> = ({ project, report, milestones, canCoordinate, onAddMilestone, onUpdateMilestoneStatus, busy }) => (
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-serif text-xl font-bold text-navy-900">Timeline &amp; Sequential / Parallel Milestones</h2>
        <p className="text-xs text-slate-600">
          Parallel phases unlock concurrently while dependent phases track prerequisite milestone completion.
        </p>
      </div>
      {canCoordinate && project.status !== 'archived' && (
        <button type="button" onClick={onAddMilestone} className="btn-primary text-xs">
          <Plus className="h-3.5 w-3.5" />
          Add Milestone
        </button>
      )}
    </div>

    <div className="space-y-4">
      {report.milestoneProgress.map((mp) => {
        const m = mp.milestone;
        const deps = m.dependsOnMilestoneIds
          .map((id) => milestones.find((x) => x.id === id)?.title || id);
        return (
          <div key={m.id} className="portal-card p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-[11px] font-bold text-navy-900">
                    Phase {m.sortOrder}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      m.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : m.status === 'in_progress'
                          ? 'bg-sky-50 text-sky-800 border border-sky-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {m.status.replace('_', ' ').toUpperCase()}
                  </span>
                  {mp.blockedByMilestone && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      <AlertTriangle className="h-3 w-3" />
                      Waiting Prerequisite Milestone
                    </span>
                  )}
                  <span className="text-xs text-slate-500">
                    Due {formatDisplayDate(m.dueDate)}
                  </span>
                </div>
                <h3 className="mt-2 font-serif text-lg font-bold text-navy-900">{m.title}</h3>
                {m.description && <p className="text-xs text-slate-600 mt-1">{m.description}</p>}
                {deps.length > 0 && (
                  <p className="text-[11px] text-amber-900 mt-1 flex items-center gap-1">
                    <GitBranch className="h-3 w-3" />
                    Sequential after: {deps.join(', ')}
                  </p>
                )}
              </div>

              <div className="flex flex-col items-end gap-2 shrink-0">
                <span className="font-mono text-sm font-bold text-navy-900">
                  {mp.percent}% ({mp.completedRequiredTasks}/{mp.requiredTasks} tasks)
                </span>
                {canCoordinate && project.status !== 'archived' && (
                  <div className="flex gap-1.5">
                    {(['planned', 'in_progress', 'completed'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busy || m.status === st}
                        onClick={() => onUpdateMilestoneStatus(m, st)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border ${
                          m.status === st
                            ? 'bg-navy-900 text-white border-navy-900'
                            : 'bg-white text-navy-800 border-beige-300 hover:bg-beige-100'
                        }`}
                      >
                        {st.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
      {report.milestoneProgress.length === 0 && (
        <div className="portal-card p-8 text-center text-xs text-slate-500">
          No milestones defined yet for this project.
        </div>
      )}
    </div>
  </div>
);

function renderHighlightedMentions(
  body: string,
  mentionedUids: string[] | undefined,
  members: MemberProfile[],
): React.ReactNode {
  if (!mentionedUids || mentionedUids.length === 0) return body;
  const names = mentionedUids
    .map((u) => {
      const m = members.find((x) => x.uid === u);
      return m ? m.preferredName || m.name : '';
    })
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  if (names.length === 0) return body;

  const escaped = names.map((n) => `@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = body.split(regex);
  return parts.map((part, idx) =>
    part.startsWith('@') && names.some((n) => `@${n}`.toLowerCase() === part.toLowerCase()) ? (
      <span
        key={idx}
        className="inline-block rounded bg-navy-100 px-1.5 py-0.5 text-xs font-bold text-navy-900 border border-navy-200"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    ),
  );
}

export const ProjectDiscussionsTab: React.FC<{
  project: SocietyProject;
  updates: ProjectUpdate[];
  members?: MemberProfile[];
  currentUid?: string;
  canPostRestricted: boolean;
  canPostAnnouncement: boolean;
  onPostUpdate: (payload: {
    kind: ProjectUpdateKind;
    visibility: ProjectUpdateVisibility;
    teamId?: string;
    title?: string;
    body: string;
    mentionedUids?: string[];
  }) => Promise<void>;
  onEditUpdate?: (payload: {
    updateId: string;
    body: string;
    mentionedUids?: string[];
  }) => Promise<void>;
  busy: boolean;
}> = ({
  project,
  updates,
  members = [],
  currentUid = '',
  canPostRestricted,
  canPostAnnouncement,
  onPostUpdate,
  onEditUpdate,
  busy,
}) => {
  const [kind, setKind] = React.useState<ProjectUpdateKind>('update');
  const [visibility, setVisibility] = React.useState<ProjectUpdateVisibility>('all_participants');
  const [teamId, setTeamId] = React.useState('');
  const [title, setTitle] = React.useState('');
  const [body, setBody] = React.useState('');
  const [filterKind, setFilterKind] = React.useState<string>('all');
  const [mentionQuery, setMentionQuery] = React.useState<string | null>(null);
  const [mentionStartIndex, setMentionStartIndex] = React.useState<number>(0);
  const [mentionCursor, setMentionCursor] = React.useState<number>(0);
  const [activeMentionIdx, setActiveMentionIdx] = React.useState<number>(0);
  const bodyRef = React.useRef<HTMLTextAreaElement | null>(null);

  const [editingUpdateId, setEditingUpdateId] = React.useState<string | null>(null);
  const [editingBody, setEditingBody] = React.useState<string>('');

  const effectiveVisibility: ProjectUpdateVisibility = canPostRestricted ? visibility : 'all_participants';
  const eligibleMentionMembers = React.useMemo(
    () => getEligibleMentionMembers(project, members, effectiveVisibility, currentUid),
    [project, members, effectiveVisibility, currentUid],
  );

  const mentionSuggestions = React.useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return eligibleMentionMembers
      .filter((m) => `${m.preferredName || ''} ${m.name} ${m.designation}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [mentionQuery, eligibleMentionMembers]);

  const detectedMentionUids = React.useMemo(
    () => extractMentionedUidsFromBody(body, eligibleMentionMembers),
    [body, eligibleMentionMembers],
  );

  const detectMentionTrigger = (nextText: string, cursorPos: number) => {
    const before = nextText.slice(0, cursorPos);
    const match = before.match(/(?:^|\s)@([a-zA-Z0-9 ._-]{0,30})$/);
    if (match) {
      const atIdx = before.lastIndexOf('@');
      setMentionQuery(match[1]);
      setMentionStartIndex(atIdx);
      setMentionCursor(cursorPos);
      setActiveMentionIdx(0);
    } else {
      setMentionQuery(null);
    }
  };

  const applyMentionSelection = (member: MemberProfile) => {
    const displayTag = `@${member.preferredName || member.name} `;
    const nextText =
      body.slice(0, mentionStartIndex) + displayTag + body.slice(mentionCursor);
    setBody(nextText);
    setMentionQuery(null);
    window.setTimeout(() => {
      if (bodyRef.current) {
        const nextPos = mentionStartIndex + displayTag.length;
        bodyRef.current.focus();
        bodyRef.current.setSelectionRange(nextPos, nextPos);
      }
    }, 0);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    await onPostUpdate({
      kind,
      visibility: effectiveVisibility,
      teamId: teamId || undefined,
      title: title.trim() || undefined,
      body: body.trim(),
      mentionedUids: detectedMentionUids,
    });
    setTitle('');
    setBody('');
    setMentionQuery(null);
  };

  const visibleUpdates = updates.filter((u) => filterKind === 'all' || u.kind === filterKind);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {project.status !== 'archived' && (
        <form onSubmit={submit} className="portal-card p-5 space-y-3 h-fit">
          <h2 className="font-serif text-lg font-bold text-navy-900 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-navy-800" />
            Post Project Update / Note
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-bold uppercase text-navy-800">Kind</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as ProjectUpdateKind)}
                className="input-field mt-1 text-xs"
              >
                <option value="update">Status Update</option>
                <option value="comment">Comment</option>
                <option value="handoff">Team Handoff</option>
                <option value="blocker">Blocker Alert</option>
                {canPostAnnouncement && <option value="announcement">Project Announcement</option>}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase text-navy-800">Visibility</label>
              <select
                value={visibility}
                disabled={!canPostRestricted}
                onChange={(e) => setVisibility(e.target.value as ProjectUpdateVisibility)}
                className="input-field mt-1 text-xs disabled:opacity-60"
              >
                <option value="all_participants">All Project Members</option>
                {canPostRestricted && (
                  <option value="coordinators_and_leaders">Coordinators &amp; Team Leaders</option>
                )}
              </select>
            </div>
          </div>
          <div>
            <label className="text-[11px] font-bold uppercase text-navy-800">Team Tag (Optional)</label>
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="input-field mt-1 text-xs"
            >
              <option value="">General Project</option>
              {project.teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.teamName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-[11px] font-bold uppercase text-navy-800">Headline (Optional)</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input-field mt-1 text-xs"
              placeholder="e.g., Cover photo proofs uploaded"
            />
          </div>
          <div className="relative">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase text-navy-800">Message</label>
              <span className="text-[10px] text-slate-500 flex items-center gap-1">
                <AtSign className="h-3 w-3" /> Type @ to mention teammates
              </span>
            </div>
            <textarea
              ref={bodyRef}
              rows={3}
              required
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                detectMentionTrigger(e.target.value, e.target.selectionStart ?? e.target.value.length);
              }}
              onKeyDown={(e) => {
                if (mentionQuery === null || mentionSuggestions.length === 0) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setActiveMentionIdx((prev) => (prev + 1) % mentionSuggestions.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setActiveMentionIdx((prev) => (prev - 1 + mentionSuggestions.length) % mentionSuggestions.length);
                } else if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  applyMentionSelection(mentionSuggestions[activeMentionIdx] || mentionSuggestions[0]);
                } else if (e.key === 'Escape') {
                  setMentionQuery(null);
                }
              }}
              className="input-field mt-1 text-xs"
              placeholder="Share feedback, handoff readiness, or @mention a project teammate..."
            />

            {mentionQuery !== null && mentionSuggestions.length > 0 && (
              <div
                role="listbox"
                aria-label="Project teammate suggestions"
                className="absolute left-0 right-0 z-30 mt-1 rounded-xl border border-beige-300 bg-white shadow-lg overflow-hidden divide-y divide-beige-100"
              >
                {mentionSuggestions.map((m, idx) => (
                  <button
                    key={m.uid}
                    type="button"
                    role="option"
                    aria-selected={idx === activeMentionIdx}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyMentionSelection(m);
                    }}
                    className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 ${
                      idx === activeMentionIdx ? 'bg-navy-50 text-navy-950' : 'hover:bg-beige-50'
                    }`}
                  >
                    <span className="font-semibold text-navy-900">
                      @{m.preferredName || m.name}
                    </span>
                    <span className="text-[10px] text-slate-500 truncate">{m.designation}</span>
                  </button>
                ))}
              </div>
            )}

            {detectedMentionUids.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1 items-center text-[10px]">
                <span className="font-semibold text-navy-700">Notifying:</span>
                {detectedMentionUids.map((u) => {
                  const m = members.find((x) => x.uid === u);
                  return (
                    <span
                      key={u}
                      className="rounded-full bg-navy-100 border border-navy-200 px-2 py-0.5 font-semibold text-navy-900"
                    >
                      @{m?.preferredName || m?.name || u}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full text-xs">
            <Send className="h-3.5 w-3.5" />
            {busy ? 'Posting...' : 'Post to Project Feed'}
          </button>
        </form>
      )}

      <div className="lg:col-span-2 space-y-4">
        <div className="flex flex-wrap gap-2">
          {['all', 'announcement', 'handoff', 'blocker', 'update', 'comment'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilterKind(k)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                filterKind === k
                  ? 'bg-navy-900 text-white'
                  : 'border border-beige-300 bg-white text-navy-800'
              }`}
            >
              {k.charAt(0).toUpperCase() + k.slice(1)}
            </button>
          ))}
        </div>

        {visibleUpdates.map((u) => {
          const isEditingThis = editingUpdateId === u.id;
          const canAuthorEdit = Boolean(
            onEditUpdate && project.status !== 'archived' && currentUid && u.authorUid === currentUid,
          );
          const editEligible = getEligibleMentionMembers(project, members, u.visibility, currentUid);

          return (
            <div key={u.id} className="portal-card p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-navy-50 border border-navy-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-navy-900">
                    {u.kind}
                  </span>
                  {u.visibility === 'coordinators_and_leaders' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                      <Lock className="h-2.5 w-2.5" />
                      Coordinators &amp; Leaders Only
                    </span>
                  )}
                  {u.teamName && (
                    <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-[10px] font-semibold text-navy-900">
                      {u.teamName}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">
                    {formatDisplayDateTime(u.createdAt)}
                    {u.editedAt ? ' (edited)' : ''}
                  </span>
                  {canAuthorEdit && !isEditingThis && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingUpdateId(u.id);
                        setEditingBody(u.body);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-beige-200 px-2 py-0.5 text-[10px] font-semibold text-navy-800 hover:bg-beige-100"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                  )}
                </div>
              </div>
              {u.title && <h3 className="font-serif text-base font-bold text-navy-900">{u.title}</h3>}
              {isEditingThis ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={editingBody}
                    onChange={(e) => setEditingBody(e.target.value)}
                    className="input-field text-xs"
                  />
                  <div className="flex items-center gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setEditingUpdateId(null)}
                      className="btn-secondary text-xs px-2.5 py-1"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy || !editingBody.trim()}
                      onClick={async () => {
                        if (!onEditUpdate) return;
                        const nextMentions = extractMentionedUidsFromBody(editingBody, editEligible);
                        await onEditUpdate({
                          updateId: u.id,
                          body: editingBody.trim(),
                          mentionedUids: nextMentions,
                        });
                        setEditingUpdateId(null);
                      }}
                      className="btn-primary text-xs px-2.5 py-1"
                    >
                      Save Update
                    </button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-700 whitespace-pre-line">
                  {renderHighlightedMentions(u.body, u.mentionedUids, members)}
                </p>
              )}
              <p className="text-[11px] text-slate-500">
                Posted by <strong className="text-navy-900">{u.authorName}</strong>
                {u.authorDesignation ? ` • ${u.authorDesignation}` : ''}
              </p>
            </div>
          );
        })}
        {visibleUpdates.length === 0 && (
          <div className="portal-card p-8 text-center text-xs text-slate-500">
            No matching project discussions or updates yet.
          </div>
        )}
      </div>
    </div>
  );
};

export const ProjectContributionsTab: React.FC<{
  project: SocietyProject;
  report: ProjectProgressReport;
  projectCredits: CreditTransaction[];
  members: MemberProfile[];
}> = ({ project, report, projectCredits, members }) => (
  <div className="space-y-6">
    <div className="portal-card p-6 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
            <Award className="h-5 w-5 text-navy-800" />
            Project Contributions &amp; Credits ({project.title})
          </h2>
          <p className="text-xs text-slate-600">
            Tracks deliverables and verified credit ledger awards specifically scoped to this project.
          </p>
        </div>
        <span className="rounded-xl bg-beige-100 border border-beige-300 px-3 py-1.5 text-xs font-bold text-navy-900">
          Total Project Credits Issued: {projectCredits.reduce((s, c) => s + Number(c.amount || 0), 0)}
        </span>
      </div>

      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-beige-200 uppercase tracking-wider text-slate-500">
            <th className="py-2.5 pr-4">Member &amp; Designation</th>
            <th className="py-2.5 pr-4">Assigned</th>
            <th className="py-2.5 pr-4">Approved</th>
            <th className="py-2.5 pr-4">In Review</th>
            <th className="py-2.5 pr-4">Overdue</th>
            <th className="py-2.5">Project Credits</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-beige-100">
          {report.memberContributions.map((mc) => {
            const m = members.find((x) => x.uid === mc.uid);
            return (
              <tr key={mc.uid}>
                <td className="py-3 pr-4">
                  <p className="font-semibold text-navy-900">{m?.name || mc.uid}</p>
                  <p className="text-[11px] text-slate-500">{m?.designation || 'Member'}</p>
                </td>
                <td className="py-3 pr-4 font-mono">{mc.tasksAssigned}</td>
                <td className="py-3 pr-4 font-mono text-emerald-700 font-bold">{mc.tasksCompleted}</td>
                <td className="py-3 pr-4 font-mono text-indigo-700">{mc.tasksSubmittedOrReview}</td>
                <td className="py-3 pr-4 font-mono text-rose-700">{mc.tasksOverdue}</td>
                <td className="py-3 font-mono font-bold text-navy-900">+{mc.creditsEarnedInProject}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

export { CheckSquare, ClipboardCheck, TaskStatusBadge, Users };
