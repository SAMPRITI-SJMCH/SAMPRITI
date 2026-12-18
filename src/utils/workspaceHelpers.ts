import { isTaskDependencyBlocked, isTaskFullyApproved } from '@/services/db/projects.repo';
import {
  evaluateReviewAttentionStatus,
  evaluateTaskDeadlineStatus,
  resolveOperationalTimezone,
  type DeadlineEvaluation,
} from '@/utils/deadlineEngine';
import type {
  CreditTransaction,
  MemberProfile,
  PersonalReminder,
  SocietyEvent,
  SocietyProject,
  SocietyTask,
  TaskSubmission,
  TaskWorkflowStatus,
  UserRole,
} from '@/types/domain';

export function resolvePreferredDisplayName(
  profile?: Pick<MemberProfile, 'name' | 'preferredName'> | null,
): string {
  const preferred = profile?.preferredName?.trim();
  if (preferred) return preferred;
  const full = profile?.name?.trim();
  return full || 'Member';
}

export function canCallerReviewTask(
  task: Pick<SocietyTask, 'reviewerUids'> | undefined,
  callerUid: string,
  effectiveRole: UserRole,
  hasGlobalReviewPerm: boolean,
): boolean {
  if (!callerUid) return false;
  if (effectiveRole === 'super_admin') return true;
  if (task?.reviewerUids && task.reviewerUids.length > 0) {
    return task.reviewerUids.includes(callerUid);
  }
  return hasGlobalReviewPerm;
}

export function canCallerReviewSubmission(
  sub: Pick<TaskSubmission, 'taskId' | 'memberUid' | 'status' | 'taskReviewerUids'>,
  task: Pick<SocietyTask, 'reviewerUids'> | undefined,
  callerUid: string,
  effectiveRole: UserRole,
  hasGlobalReviewPerm: boolean,
): boolean {
  if (!callerUid || sub.memberUid === callerUid) return false;
  if (sub.status !== 'submitted' && sub.status !== 'under_review') return false;
  const scopedReviewers =
    task?.reviewerUids && task.reviewerUids.length > 0
      ? task.reviewerUids
      : sub.taskReviewerUids && sub.taskReviewerUids.length > 0
        ? sub.taskReviewerUids
        : undefined;
  if (scopedReviewers && scopedReviewers.length > 0) {
    return effectiveRole === 'super_admin' || scopedReviewers.includes(callerUid);
  }
  return effectiveRole === 'super_admin' || hasGlobalReviewPerm;
}

/**
 * Shared authoritative selector for actionable pending submissions awaiting review by the caller.
 * Scoped consistently across Sidebar badges, Welcome summary, My Day, and Review Inbox.
 */
export function getPendingReviewSubmissionsForCaller(params: {
  submissions: TaskSubmission[];
  tasks: SocietyTask[];
  uid: string;
  effectiveRole: UserRole;
  hasGlobalReviewPerm: boolean;
}): TaskSubmission[] {
  const { submissions, tasks, uid, effectiveRole, hasGlobalReviewPerm } = params;
  if (!uid) return [];
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  return submissions.filter((sub) =>
    canCallerReviewSubmission(sub, taskById.get(sub.taskId), uid, effectiveRole, hasGlobalReviewPerm),
  );
}

export function hasAnyReviewResponsibility(
  tasks: Array<Pick<SocietyTask, 'reviewerUids'>>,
  callerUid: string,
  effectiveRole: UserRole,
  hasGlobalReviewPerm: boolean,
): boolean {
  if (!callerUid) return false;
  if (effectiveRole === 'super_admin' || hasGlobalReviewPerm) return true;
  return tasks.some((t) => Boolean(t.reviewerUids?.includes(callerUid)));
}

export type MyDayCategory =
  | 'overdue'
  | 'revision_requested'
  | 'due_today'
  | 'due_soon'
  | 'pending_review'
  | 'blocked'
  | 'newly_assigned'
  | 'upcoming_event';

export interface MyDayItem {
  id: string;
  category: MyDayCategory;
  categoryLabel: string;
  title: string;
  contextLabel: string;
  teamLabel?: string;
  deadlineLabel: string;
  deadlineTone: DeadlineEvaluation['tone'];
  formattedDate: string;
  statusLabel: string;
  priority?: SocietyTask['priority'];
  actionLabel: string;
  actionRoute: string;
}

export interface PersonalWorkspaceStats {
  activeAssignments: number;
  completedAssignments: number;
  pendingRevisions: number;
  upcomingDeadlines: number;
  overdueAssignments: number;
  activeProjectsCount: number;
  sessionCredits: number;
  lifetimeCredits: number;
}

export function computePersonalWorkspaceStats(params: {
  uid: string;
  myTasks: SocietyTask[];
  allTasks: SocietyTask[];
  projects: SocietyProject[];
  scopedCreditTransactions: CreditTransaction[];
  lifetimeCredits: number;
  timeZone?: string | null;
  upcomingWindowDays?: number;
  nowMs?: number;
}): PersonalWorkspaceStats {
  const { uid, myTasks, allTasks, projects, scopedCreditTransactions, lifetimeCredits } = params;
  const tz = resolveOperationalTimezone(params.timeZone);
  const windowDays = Math.max(1, params.upcomingWindowDays ?? 7);
  const nowMs = params.nowMs ?? Date.now();

  let activeAssignments = 0;
  let completedAssignments = 0;
  let pendingRevisions = 0;
  let upcomingDeadlines = 0;
  let overdueAssignments = 0;

  for (const task of myTasks) {
    const state = task.assigneeStates?.[uid];
    const status: TaskWorkflowStatus = state?.status || 'assigned';
    const siblings = task.projectId
      ? allTasks.filter((x) => x.projectId === task.projectId)
      : allTasks;
    const depCheck = isTaskDependencyBlocked(task, siblings);
    const dl = evaluateTaskDeadlineStatus({
      deadline: task.deadline,
      status,
      blockedByDependencies: depCheck.blocked,
      completedAt: state?.reviewedAt || state?.updatedAt,
      timeZone: tz,
      upcomingWindowDays: windowDays,
      nowMs,
    });

    if (status === 'approved') {
      completedAssignments += 1;
    } else if (status !== 'rejected') {
      activeAssignments += 1;
      if (status === 'revision_required') pendingRevisions += 1;
      if (dl.isOverdueForMember) overdueAssignments += 1;
      if (dl.isDueSoon) upcomingDeadlines += 1;
    }
  }

  const activeProjectsCount = projects.filter(
    (p) =>
      p.status !== 'archived' &&
      p.status !== 'completed' &&
      (p.participantMemberUids.includes(uid) || p.coordinatorUids.includes(uid)),
  ).length;

  const sessionCredits = scopedCreditTransactions
    .filter((tx) => tx.memberUid === uid)
    .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

  return {
    activeAssignments,
    completedAssignments,
    pendingRevisions,
    upcomingDeadlines,
    overdueAssignments,
    activeProjectsCount,
    sessionCredits,
    lifetimeCredits,
  };
}

/**
 * Builds a strictly deduplicated prioritized "My Day" queue:
 * Overdue -> Revision Requested -> Due Today -> Due Within Window -> Pending Reviews -> Blocked -> Newly Assigned -> Upcoming Events.
 * Never duplicates the same task across multiple categories.
 */
export function buildMyDayFeed(params: {
  uid: string;
  myTasks: SocietyTask[];
  allTasks: SocietyTask[];
  submissions: TaskSubmission[];
  projects: SocietyProject[];
  events: SocietyEvent[];
  personalReminders?: PersonalReminder[];
  effectiveRole: UserRole;
  hasGlobalReviewPerm: boolean;
  timeZone?: string | null;
  upcomingWindowDays?: number;
  nowMs?: number;
}): MyDayItem[] {
  const {
    uid,
    myTasks,
    allTasks,
    submissions,
    projects,
    events,
    personalReminders = [],
    effectiveRole,
    hasGlobalReviewPerm,
  } = params;
  const tz = resolveOperationalTimezone(params.timeZone);
  const windowDays = Math.max(1, params.upcomingWindowDays ?? 7);
  const nowMs = params.nowMs ?? Date.now();

  const buckets: Record<MyDayCategory, MyDayItem[]> = {
    overdue: [],
    revision_requested: [],
    due_today: [],
    due_soon: [],
    pending_review: [],
    blocked: [],
    newly_assigned: [],
    upcoming_event: [],
  };
  const seenTaskIds = new Set<string>();

  for (const task of myTasks) {
    if (seenTaskIds.has(task.id)) continue;
    const state = task.assigneeStates?.[uid];
    const status: TaskWorkflowStatus = state?.status || 'assigned';
    if (status === 'approved' || status === 'rejected' || status === 'submitted' || status === 'under_review') {
      continue;
    }

    const siblings = task.projectId
      ? allTasks.filter((x) => x.projectId === task.projectId)
      : allTasks;
    const depCheck = isTaskDependencyBlocked(task, siblings);
    const projectTitle = task.projectId
      ? projects.find((p) => p.id === task.projectId)?.title || 'Project Task'
      : task.eventId
        ? events.find((e) => e.id === task.eventId)?.title || 'Event Task'
        : 'Standalone Task';
    const dl = evaluateTaskDeadlineStatus({
      deadline: task.deadline,
      status,
      blockedByDependencies: depCheck.blocked,
      timeZone: tz,
      upcomingWindowDays: windowDays,
      nowMs,
    });

    const baseItem = {
      id: `task_${task.id}`,
      title: task.title,
      contextLabel: projectTitle,
      teamLabel: task.teamName,
      deadlineLabel: dl.label,
      deadlineTone: dl.tone,
      formattedDate: dl.formattedDate,
      statusLabel: state?.currentStageLabel || status.replace(/_/g, ' '),
      priority: task.priority,
      actionRoute: `/my-work?task=${encodeURIComponent(task.id)}`,
    };

    seenTaskIds.add(task.id);
    if (depCheck.blocked) {
      const prereqNames = depCheck.unmetPrerequisites.map((p) => p.title).join(', ');
      buckets.blocked.push({
        ...baseItem,
        category: 'blocked',
        categoryLabel: 'Blocked Prerequisite',
        statusLabel: prereqNames ? `Waiting: ${prereqNames}` : 'Waiting Prerequisite',
        actionLabel: 'Inspect Blockers',
      });
    } else if (dl.isOverdueForMember) {
      buckets.overdue.push({
        ...baseItem,
        category: 'overdue',
        categoryLabel: 'Overdue Task',
        actionLabel: status === 'revision_required' ? 'Resubmit Work' : 'Complete & Submit',
      });
    } else if (status === 'revision_required') {
      buckets.revision_requested.push({
        ...baseItem,
        category: 'revision_requested',
        categoryLabel: 'Revision Requested',
        actionLabel: 'Review Feedback & Resubmit',
      });
    } else if (dl.isDueToday) {
      buckets.due_today.push({
        ...baseItem,
        category: 'due_today',
        categoryLabel: 'Due Today',
        actionLabel: status === 'assigned' ? 'Start Work' : 'Submit Work',
      });
    } else if (dl.isDueSoon) {
      buckets.due_soon.push({
        ...baseItem,
        category: 'due_soon',
        categoryLabel: `Due Within ${windowDays} Days`,
        actionLabel: status === 'assigned' ? 'Start Work' : 'Continue Work',
      });
    } else if (status === 'assigned') {
      buckets.newly_assigned.push({
        ...baseItem,
        category: 'newly_assigned',
        categoryLabel: 'Newly Assigned',
        actionLabel: 'Start Work',
      });
    }
  }

  // Pending review responsibilities (strictly distinct from member's own submissions)
  const escalatedReviewItems: Array<{ item: MyDayItem; ageDays: number }> = [];
  const regularReviewItems: Array<{ item: MyDayItem; ageDays: number }> = [];
  for (const sub of submissions) {
    if (sub.status !== 'submitted' && sub.status !== 'under_review') continue;
    const parentTask = allTasks.find((t) => t.id === sub.taskId);
    if (!canCallerReviewSubmission(sub, parentTask, uid, effectiveRole, hasGlobalReviewPerm)) {
      continue;
    }
    const projName = sub.projectId
      ? projects.find((p) => p.id === sub.projectId)?.title || 'Project Submission'
      : 'Society Review';
    const attn = evaluateReviewAttentionStatus({
      submittedAt: sub.submittedAt,
      timeZone: tz,
      nowMs,
    });
    const reviewItem: MyDayItem = {
      id: `review_${sub.id}`,
      category: 'pending_review',
      categoryLabel: attn.isEscalated ? 'Overdue Review' : 'Pending My Review',
      title: `Review: ${sub.taskTitle}`,
      contextLabel: `${projName} • Submitted by ${sub.memberName}`,
      teamLabel: sub.teamName,
      deadlineLabel: attn.label,
      deadlineTone: attn.tone,
      formattedDate: attn.formattedSubmittedDate,
      statusLabel: sub.stageLabel || sub.status.replace(/_/g, ' '),
      priority: parentTask?.priority,
      actionLabel: 'Open Review',
      actionRoute: `/reviews?submission=${encodeURIComponent(sub.id)}`,
    };
    if (attn.isEscalated) {
      escalatedReviewItems.push({ item: reviewItem, ageDays: attn.ageDays });
    } else {
      regularReviewItems.push({ item: reviewItem, ageDays: attn.ageDays });
    }
  }
  escalatedReviewItems.sort((a, b) => b.ageDays - a.ageDays);
  regularReviewItems.sort((a, b) => b.ageDays - a.ageDays);
  buckets.pending_review.push(
    ...escalatedReviewItems.map((x) => x.item),
    ...regularReviewItems.map((x) => x.item),
  );

  // Upcoming society events (active/upcoming within upcoming window or next 14 days)
  const sortedUpcomingEvents = events
    .filter((e) => e.status === 'upcoming' || e.status === 'ongoing')
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    .slice(0, 3);
  for (const evt of sortedUpcomingEvents) {
    const dl = evaluateTaskDeadlineStatus({
      deadline: evt.startAt,
      status: 'assigned',
      timeZone: tz,
      upcomingWindowDays: windowDays,
      nowMs,
    });
    buckets.upcoming_event.push({
      id: `event_${evt.id}`,
      category: 'upcoming_event',
      categoryLabel: evt.status === 'ongoing' ? 'Ongoing Event' : 'Upcoming Event',
      title: evt.title,
      contextLabel: evt.venue || evt.category,
      deadlineLabel: evt.status === 'ongoing' ? 'Happening Now' : dl.label,
      deadlineTone: evt.status === 'ongoing' ? 'emerald' : dl.tone,
      formattedDate: dl.formattedDate,
      statusLabel: evt.status === 'ongoing' ? 'Ongoing' : 'Upcoming',
      actionLabel: 'View Event',
      actionRoute: `/events?event=${encodeURIComponent(evt.id)}`,
    });
  }

  // Personal Reminders owned exclusively by uid
  for (const rem of personalReminders) {
    if (rem.ownerUid !== uid || rem.completed) continue;
    if (rem.snoozedUntil && new Date(rem.snoozedUntil).getTime() > nowMs) continue;
    const dl = evaluateTaskDeadlineStatus({
      deadline: rem.startAt,
      status: 'assigned',
      timeZone: tz,
      upcomingWindowDays: windowDays,
      nowMs,
    });
    if (!dl.isOverdueForMember && !dl.isDueToday && !dl.isDueSoon) continue;
    const targetBucket: MyDayCategory = dl.isOverdueForMember
      ? 'overdue'
      : dl.isDueToday
        ? 'due_today'
        : 'due_soon';
    buckets[targetBucket].push({
      id: `rem_${rem.id}`,
      category: targetBucket,
      categoryLabel: 'Personal Reminder',
      title: rem.title,
      contextLabel: rem.notes ? `Private Note: ${rem.notes.slice(0, 60)}` : 'Private Personal Reminder',
      deadlineLabel: dl.label,
      deadlineTone: dl.tone,
      formattedDate: dl.formattedDate,
      statusLabel: rem.allDay ? 'All Day' : rem.dueTime || 'Scheduled',
      priority: rem.priority,
      actionLabel: 'Open Calendar',
      actionRoute: '/calendar',
    });
  }

  return [
    ...buckets.overdue,
    ...buckets.pending_review.filter((r) => r.categoryLabel === 'Overdue Review'),
    ...buckets.revision_requested,
    ...buckets.due_today,
    ...buckets.due_soon,
    ...buckets.pending_review.filter((r) => r.categoryLabel !== 'Overdue Review'),
    ...buckets.blocked,
    ...buckets.newly_assigned,
    ...buckets.upcoming_event,
  ];
}

export function deriveMemberProjectResponsibility(project: SocietyProject, uid: string): string[] {
  const tags: string[] = [];
  if (project.coordinatorUids.includes(uid)) tags.push('Project Coordinator');
  const ledTeams = project.teams.filter((t) => t.leaderUid === uid);
  if (ledTeams.length > 0) {
    tags.push(`Team Leader (${ledTeams.map((t) => t.teamName).join(', ')})`);
  }
  const memberTeams = project.teams.filter((t) => t.leaderUid !== uid && t.memberUids.includes(uid));
  if (memberTeams.length > 0) {
    tags.push(`Contributor (${memberTeams.map((t) => t.teamName).join(', ')})`);
  }
  return tags;
}

export function isProjectActiveForDashboard(project: SocietyProject, uid: string): boolean {
  return (
    project.status !== 'archived' &&
    project.status !== 'completed' &&
    (project.coordinatorUids.includes(uid) || project.participantMemberUids.includes(uid))
  );
}

export function isTaskCompletedAll(task: SocietyTask): boolean {
  return isTaskFullyApproved(task);
}
