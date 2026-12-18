import { sanitizeCsvCell } from '@/utils/meetingEngine';
import type {
  AcademicSession,
  AnnouncementAcknowledgement,
  BackupRecord,
  CreditTransaction,
  EnrollmentRequest,
  LeadershipConfigSettings,
  LeadershipReportingPeriod,
  MeetingActionItemRecord,
  MeetingAttendanceRecord,
  MeetingRecord,
  MeetingResolutionRecord,
  MeetingRsvpRecord,
  MemberProfile,
  ProjectMilestone,
  RoomBookingSlotRecord,
  SocietyAnnouncement,
  SocietyProject,
  SocietyTask,
  SocietyTeam,
  TaskSubmission,
} from '@/types/domain';

export type AnalyticsCompleteness = 'complete' | 'partial' | 'scoped' | 'unavailable';
export type LeadershipAccessScope = 'society_wide' | 'project_coordinator' | 'team_leader' | 'none';
export type ProjectHealthStatus =
  | 'on_track'
  | 'attention_required'
  | 'at_risk'
  | 'delayed'
  | 'on_hold'
  | 'completed'
  | 'insufficient_data';
export type WorkloadLevel = 'balanced' | 'moderate' | 'heavy';

export interface MeetingAttendanceFunnel {
  invited: number;
  rsvpConfirmed: number;
  verifiedPresent: number;
  late: number;
  excused: number;
  absent: number;
  unverifiedPending: number;
  isAuthoritativeFinalized: boolean;
  meetingId: string;
  meetingRef: string;
  meetingTitle: string;
}

export interface ProjectHealthRow {
  projectId: string;
  title: string;
  status: string;
  health: ProjectHealthStatus;
  reasons: string[];
  overallProgressPct: number | null;
  requiredTasksTotal: number;
  requiredTasksCompleted: number;
  pendingResponsibilities: number;
  blockedTasks: number;
  overdueResponsibilities: number;
  pendingReviews: number;
  nextMilestoneTitle: string | null;
  nextMilestoneDate: string | null;
  targetDeadline: string;
  coordinatorNames: string[];
}

export interface TeamWorkloadRow {
  teamId: string;
  teamName: string;
  leaderUid: string | null;
  leaderName: string;
  activeMembers: number;
  assignedTasks: number;
  completedTasks: number;
  overdueTasks: number;
  pendingReviews: number;
  blockedAssignments: number;
  upcomingResponsibilities: number;
}

export interface MemberWorkloadRow {
  uid: string;
  name: string;
  designation: string;
  activeAssignments: number;
  waitingOnReviewer: number;
  blockedAssignments: number;
  completedTasks: number;
  overdueTasks: number;
  workloadLevel: WorkloadLevel;
}

export interface ReviewBottleneckSummary {
  pendingReviews: number;
  delayedReviews: number;
  resubmittedCount: number;
  outstandingRevisionRequests: number;
  averageTurnaroundHours: number | null;
  medianTurnaroundHours: number | null;
  turnaroundSampleSize: number;
  stageDistribution: Array<{ stage: string; count: number }>;
  reviewerQueue: Array<{ uid: string; name: string; pendingCount: number; isHighQueue: boolean }>;
}

export interface AttentionRequiredItem {
  id: string;
  category:
    | 'project_health'
    | 'blocker'
    | 'overdue_task'
    | 'pending_review'
    | 'meeting_proposal'
    | 'minutes_approval'
    | 'open_resolution'
    | 'overdue_action'
    | 'acknowledgement'
    | 'institutional';
  severity: 'critical' | 'warning' | 'info';
  title: string;
  reason: string;
  responsibleLabel: string;
  deadline: string | null;
  recommendedAction: string;
  route: string;
}

export interface TrendBucket {
  period: string;
  completedTasks: number;
  resolutionsCompleted: number;
  meetingsCompleted: number;
}

export interface LeadershipAnalyticsInput {
  members: MemberProfile[];
  enrollmentRequests: EnrollmentRequest[];
  projects: SocietyProject[];
  milestones?: ProjectMilestone[];
  teams?: SocietyTeam[];
  tasks: SocietyTask[];
  submissions?: TaskSubmission[];
  announcements?: SocietyAnnouncement[];
  acknowledgements?: AnnouncementAcknowledgement[];
  meetings: MeetingRecord[];
  meetingsHasMore: boolean;
  meetingResolutions: MeetingResolutionRecord[];
  meetingActionItems: MeetingActionItemRecord[];
  roomBookings: RoomBookingSlotRecord[];
  creditTransactions: CreditTransaction[];
  backupRecords: BackupRecord[];
  activeSession: AcademicSession | null;
  canViewAllTasks: boolean;
  canReadExecutiveMeetings: boolean;
  canApproveMembership: boolean;
  hasUnpublishedConfigDraft: boolean;
  hasUnpublishedWebsiteDraft: boolean;
  leadershipConfig?: LeadershipConfigSettings;
  now?: Date;
}

export interface LeadershipAnalyticsSnapshot {
  generatedAt: string;
  completeness: {
    meetings: AnalyticsCompleteness;
    tasks: AnalyticsCompleteness;
    credits: AnalyticsCompleteness;
    members: AnalyticsCompleteness;
  };
  kpis: {
    activeMembers: number;
    pendingApprovals: number | null;
    activeProjects: number;
    projectsWithSummary: number;
    averageProjectProgressPct: number | null;
    tasksInScope: number;
    overdueTasksInScope: number;
    meetingsInScope: number;
    finalizedAttendanceMeetings: number;
    proposalsAwaitingApproval: number;
    minutesAwaitingApproval: number;
    openResolutions: number;
    overdueActionItems: number;
    confirmedRoomSlots: number;
  };
  projectStatusBreakdown: Array<{ status: string; label: string; count: number }>;
  meetingStatusBreakdown: Array<{ status: string; label: string; count: number }>;
  creditBySource: Array<{ type: string; label: string; totalCredits: number; txCount: number }>;
  projectHealthRows: ProjectHealthRow[];
  teamWorkloadRows: TeamWorkloadRow[];
  memberWorkloadRows: MemberWorkloadRow[];
  reviewBottlenecks: ReviewBottleneckSummary;
  attentionQueue: AttentionRequiredItem[];
  trends: TrendBucket[];
  continuitySignals: {
    activeSessionLabel: string;
    latestBackupAt: string | null;
    latestBackupCategories: number;
    totalBackupRecords: number;
    hasUnpublishedConfigDraft: boolean;
    hasUnpublishedWebsiteDraft: boolean;
  };
}

export function resolveLeadershipAccessScope(params: {
  uid: string;
  hasSocietyLeadership: boolean;
  coordinatedProjectIds: string[];
  ledTeamIds: string[];
  allowCoordinatorScopedView?: boolean;
  allowTeamLeaderScopedView?: boolean;
}): LeadershipAccessScope {
  if (params.hasSocietyLeadership) return 'society_wide';
  if ((params.allowCoordinatorScopedView ?? true) && params.coordinatedProjectIds.length > 0) {
    return 'project_coordinator';
  }
  if ((params.allowTeamLeaderScopedView ?? true) && params.ledTeamIds.length > 0) {
    return 'team_leader';
  }
  return 'none';
}

export function resolveDateRangeWindow(
  period: LeadershipReportingPeriod,
  now: Date = new Date(),
  customStart?: string,
  customEnd?: string,
): { startIso: string | null; endIso: string | null } {
  const end = new Date(now);
  end.setUTCHours(23, 59, 59, 999);
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);

  switch (period) {
    case 'today':
      return { startIso: start.toISOString(), endIso: end.toISOString() };
    case 'this_week': {
      const day = start.getUTCDay();
      const diff = day === 0 ? 6 : day - 1;
      start.setUTCDate(start.getUTCDate() - diff);
      return { startIso: start.toISOString(), endIso: end.toISOString() };
    }
    case 'last_7_days':
      start.setUTCDate(start.getUTCDate() - 6);
      return { startIso: start.toISOString(), endIso: end.toISOString() };
    case 'this_month':
      start.setUTCDate(1);
      return { startIso: start.toISOString(), endIso: end.toISOString() };
    case 'last_30_days':
      start.setUTCDate(start.getUTCDate() - 29);
      return { startIso: start.toISOString(), endIso: end.toISOString() };
    case 'custom':
      return {
        startIso: customStart ? new Date(`${customStart}T00:00:00Z`).toISOString() : null,
        endIso: customEnd ? new Date(`${customEnd}T23:59:59Z`).toISOString() : null,
      };
    case 'current_session':
    default:
      return { startIso: null, endIso: null };
  }
}

export function computeMeetingAttendanceFunnel(params: {
  meeting: MeetingRecord;
  rsvps: MeetingRsvpRecord[];
  attendance: MeetingAttendanceRecord[];
}): MeetingAttendanceFunnel {
  const { meeting, rsvps, attendance } = params;
  return {
    invited: meeting.invitedUids.length,
    rsvpConfirmed: rsvps.filter((r) => r.response === 'attending').length,
    verifiedPresent: attendance.filter(
      (a) => a.verificationStatus === 'verified' && a.status === 'present',
    ).length,
    late: attendance.filter(
      (a) => a.verificationStatus === 'verified' && a.status === 'late',
    ).length,
    excused: attendance.filter(
      (a) => a.verificationStatus === 'verified' && a.status === 'excused',
    ).length,
    absent: attendance.filter((a) => a.status === 'absent').length,
    unverifiedPending: attendance.filter(
      (a) => a.verificationStatus === 'pending_verification',
    ).length,
    isAuthoritativeFinalized: meeting.attendanceStatus === 'finalized',
    meetingId: meeting.id,
    meetingRef: meeting.referenceNumber,
    meetingTitle: meeting.title,
  };
}

function titleCase(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function computeProjectHealthRows(params: {
  projects: SocietyProject[];
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  milestones: ProjectMilestone[];
  members: MemberProfile[];
  thresholds: {
    delayedDaysPastDeadline: number;
    atRiskProgressGapPct: number;
    attentionBlockedTasks: number;
    attentionOverdueTasks: number;
  };
  now: Date;
}): ProjectHealthRow[] {
  const nowIso = params.now.toISOString();
  const memberNameMap = new Map(params.members.map((m) => [m.uid, m.name]));

  return params.projects.map((p) => {
    const pTasks = params.tasks.filter((t) => t.projectId === p.id);
    const pTaskIds = new Set(pTasks.map((t) => t.id));
    const pendingReviews = params.submissions.filter(
      (s) => pTaskIds.has(s.taskId) && (s.status === 'submitted' || s.status === 'under_review'),
    ).length;

    const reqTotal = p.progressSummary?.requiredTasks ?? 0;
    const reqDone = p.progressSummary?.completedRequiredTasks ?? 0;
    const blockedTasks =
      p.progressSummary?.blockedTasks ??
      pTasks.filter((t) => Boolean(t.dependsOnTaskIds?.length) && Object.values(t.assigneeStates || {}).some((s) => s.status !== 'approved')).length;
    const overallProgressPct =
      p.progressSummary && reqTotal > 0 ? Math.round((reqDone / reqTotal) * 100) : null;

    const overdueResponsibilities = pTasks.filter((t) => {
      if (!t.deadline || t.deadline >= nowIso) return false;
      return Object.values(t.assigneeStates || {}).some((s) => s.status !== 'approved');
    }).length;

    const pendingResponsibilities = pTasks.filter((t) =>
      Object.values(t.assigneeStates || {}).some((s) => s.status !== 'approved'),
    ).length;

    const nextMs = params.milestones
      .filter((m) => m.projectId === p.id && m.status !== 'completed')
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0];

    const reasons: string[] = [];
    let health: ProjectHealthStatus = 'on_track';

    if (p.status === 'completed' || p.status === 'archived') {
      health = 'completed';
      reasons.push('Project is marked completed/archived.');
    } else if (p.status === 'on_hold') {
      health = 'on_hold';
      reasons.push('Project is currently placed on hold.');
    } else if (!p.progressSummary || reqTotal === 0) {
      health = 'insufficient_data';
      reasons.push('No authoritative required-task progress summary recorded yet.');
    } else {
      const deadlineMs = p.deadline ? Date.parse(p.deadline) : NaN;
      const startMs = p.startDate ? Date.parse(p.startDate) : NaN;
      const daysPast = Number.isFinite(deadlineMs)
        ? (params.now.getTime() - deadlineMs) / 86_400_000
        : 0;

      if (daysPast >= params.thresholds.delayedDaysPastDeadline && overallProgressPct !== 100) {
        health = 'delayed';
        reasons.push(`Past target deadline by ${Math.floor(daysPast)} day(s) with incomplete required tasks.`);
      } else {
        let gapHigh = false;
        if (Number.isFinite(startMs) && Number.isFinite(deadlineMs) && deadlineMs > startMs) {
          const elapsedPct = Math.min(
            100,
            Math.max(0, ((params.now.getTime() - startMs) / (deadlineMs - startMs)) * 100),
          );
          const gap = elapsedPct - (overallProgressPct ?? 0);
          if (gap >= params.thresholds.atRiskProgressGapPct) {
            gapHigh = true;
            reasons.push(`Progress (${overallProgressPct}%) trails schedule elapsed (${Math.round(elapsedPct)}%) by ${Math.round(gap)}%.`);
          }
        }
        if (gapHigh) {
          health = 'at_risk';
        } else if (
          blockedTasks >= params.thresholds.attentionBlockedTasks ||
          overdueResponsibilities >= params.thresholds.attentionOverdueTasks
        ) {
          health = 'attention_required';
          if (blockedTasks > 0) reasons.push(`${blockedTasks} blocked task(s).`);
          if (overdueResponsibilities > 0) reasons.push(`${overdueResponsibilities} overdue responsibility/ies.`);
        } else {
          health = 'on_track';
          reasons.push('Schedule and required tasks are within configured thresholds.');
        }
      }
    }

    return {
      projectId: p.id,
      title: p.title,
      status: p.status,
      health,
      reasons,
      overallProgressPct,
      requiredTasksTotal: reqTotal,
      requiredTasksCompleted: reqDone,
      pendingResponsibilities,
      blockedTasks,
      overdueResponsibilities,
      pendingReviews,
      nextMilestoneTitle: nextMs?.title || null,
      nextMilestoneDate: nextMs?.dueDate || null,
      targetDeadline: p.deadline || '',
      coordinatorNames: (p.coordinatorUids || []).map((uid) => memberNameMap.get(uid) || uid),
    };
  });
}

export function computeTeamAndMemberWorkload(params: {
  teams: SocietyTeam[];
  members: MemberProfile[];
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  thresholds: { heavyActiveTaskCount: number; moderateActiveTaskCount: number };
  now: Date;
}): { teamRows: TeamWorkloadRow[]; memberRows: MemberWorkloadRow[] } {
  const nowIso = params.now.toISOString();
  const soonIso = new Date(params.now.getTime() + 7 * 86_400_000).toISOString();
  const memberMap = new Map(params.members.map((m) => [m.uid, m]));

  const teamRows: TeamWorkloadRow[] = params.teams.map((team) => {
    const tMembers = new Set(team.memberUids || []);
    const tTasks = params.tasks.filter(
      (t) => t.teamId === team.id || (t.assignedTo || []).some((u) => tMembers.has(u)),
    );
    const tTaskIds = new Set(tTasks.map((t) => t.id));
    const completedTasks = tTasks.filter((t) => {
      const states = Object.values(t.assigneeStates || {});
      return states.length > 0 && states.every((s) => s.status === 'approved');
    }).length;
    const overdueTasks = tTasks.filter(
      (t) =>
        Boolean(t.deadline && t.deadline < nowIso) &&
        Object.values(t.assigneeStates || {}).some((s) => s.status !== 'approved'),
    ).length;
    const blockedAssignments = tTasks.filter((t) =>
      Object.values(t.assigneeStates || {}).some((s) => String(s.status) === 'blocked'),
    ).length;
    const upcomingResponsibilities = tTasks.filter(
      (t) =>
        Boolean(t.deadline && t.deadline >= nowIso && t.deadline <= soonIso) &&
        Object.values(t.assigneeStates || {}).some((s) => s.status !== 'approved'),
    ).length;
    const pendingReviews = params.submissions.filter(
      (s) => tTaskIds.has(s.taskId) && (s.status === 'submitted' || s.status === 'under_review'),
    ).length;

    return {
      teamId: team.id,
      teamName: team.name,
      leaderUid: team.leaderUid || null,
      leaderName: (team.leaderUid && memberMap.get(team.leaderUid)?.name) || 'Unassigned',
      activeMembers: Array.from(tMembers).filter((u) => memberMap.get(u)?.status !== 'suspended').length,
      assignedTasks: tTasks.length,
      completedTasks,
      overdueTasks,
      pendingReviews,
      blockedAssignments,
      upcomingResponsibilities,
    };
  });

  const memberStats = new Map<string, MemberWorkloadRow>();
  for (const t of params.tasks) {
    for (const uid of t.assignedTo || []) {
      const mem = memberMap.get(uid);
      const row = memberStats.get(uid) || {
        uid,
        name: mem?.name || uid,
        designation: mem?.designation || 'Member',
        activeAssignments: 0,
        waitingOnReviewer: 0,
        blockedAssignments: 0,
        completedTasks: 0,
        overdueTasks: 0,
        workloadLevel: 'balanced' as WorkloadLevel,
      };
      const st = t.assigneeStates?.[uid]?.status || 'assigned';
      if (st === 'approved') {
        row.completedTasks += 1;
      } else if (st === 'submitted' || st === 'under_review') {
        row.waitingOnReviewer += 1;
      } else if (String(st) === 'blocked') {
        row.blockedAssignments += 1;
      } else {
        row.activeAssignments += 1;
        if (t.deadline && t.deadline < nowIso) row.overdueTasks += 1;
      }
      memberStats.set(uid, row);
    }
  }

  const memberRows = Array.from(memberStats.values())
    .map((r) => ({
      ...r,
      workloadLevel:
        r.activeAssignments >= params.thresholds.heavyActiveTaskCount
          ? ('heavy' as WorkloadLevel)
          : r.activeAssignments >= params.thresholds.moderateActiveTaskCount
            ? ('moderate' as WorkloadLevel)
            : ('balanced' as WorkloadLevel),
    }))
    .sort((a, b) => b.activeAssignments - a.activeAssignments);

  return { teamRows, memberRows };
}

export function computeReviewBottlenecks(params: {
  submissions: TaskSubmission[];
  tasks: SocietyTask[];
  members: MemberProfile[];
  thresholds: { delayedReviewHours: number; highReviewerQueueCount: number };
  now: Date;
}): ReviewBottleneckSummary {
  const memberNameMap = new Map(params.members.map((m) => [m.uid, m.name]));
  const taskMap = new Map(params.tasks.map((t) => [t.id, t]));
  const pendingSubs = params.submissions.filter(
    (s) => s.status === 'submitted' || s.status === 'under_review',
  );
  const delayedReviews = pendingSubs.filter((s) => {
    const subMs = Date.parse(s.submittedAt);
    return Number.isFinite(subMs) && (params.now.getTime() - subMs) / 3_600_000 >= params.thresholds.delayedReviewHours;
  }).length;
  const resubmittedCount = params.submissions.filter(
    (s) => Boolean((s as { isResubmission?: boolean; version?: number }).isResubmission) || Number((s as { version?: number }).version || 1) > 1,
  ).length;
  const outstandingRevisionRequests = params.submissions.filter(
    (s) => s.status === 'revision_required',
  ).length;

  const turnarounds: number[] = [];
  for (const s of params.submissions) {
    if (!s.submittedAt || !s.reviewedAt) continue;
    const diffHrs = (Date.parse(s.reviewedAt) - Date.parse(s.submittedAt)) / 3_600_000;
    if (Number.isFinite(diffHrs) && diffHrs >= 0) turnarounds.push(diffHrs);
  }
  turnarounds.sort((a, b) => a - b);
  const averageTurnaroundHours =
    turnarounds.length > 0
      ? Math.round((turnarounds.reduce((sum, h) => sum + h, 0) / turnarounds.length) * 10) / 10
      : null;
  const medianTurnaroundHours =
    turnarounds.length > 0
      ? Math.round(
          (turnarounds.length % 2 === 1
            ? turnarounds[Math.floor(turnarounds.length / 2)]
            : (turnarounds[turnarounds.length / 2 - 1] + turnarounds[turnarounds.length / 2]) / 2) * 10,
        ) / 10
      : null;

  const stageCounts = new Map<string, number>();
  for (const s of pendingSubs) {
    const stage = s.stageLabel || titleCase(s.status);
    stageCounts.set(stage, (stageCounts.get(stage) || 0) + 1);
  }

  const reviewerCounts = new Map<string, number>();
  for (const s of pendingSubs) {
    const task = taskMap.get(s.taskId);
    const assigned = task?.reviewerUids || [];
    if (assigned.length === 0) {
      reviewerCounts.set('unassigned', (reviewerCounts.get('unassigned') || 0) + 1);
    } else {
      for (const rUid of assigned) {
        reviewerCounts.set(rUid, (reviewerCounts.get(rUid) || 0) + 1);
      }
    }
  }

  return {
    pendingReviews: pendingSubs.length,
    delayedReviews,
    resubmittedCount,
    outstandingRevisionRequests,
    averageTurnaroundHours,
    medianTurnaroundHours,
    turnaroundSampleSize: turnarounds.length,
    stageDistribution: Array.from(stageCounts.entries()).map(([stage, count]) => ({ stage, count })),
    reviewerQueue: Array.from(reviewerCounts.entries()).map(([uid, pendingCount]) => ({
      uid,
      name: uid === 'unassigned' ? 'Unassigned Reviewer' : memberNameMap.get(uid) || uid,
      pendingCount,
      isHighQueue: pendingCount >= params.thresholds.highReviewerQueueCount,
    })),
  };
}

export function buildAttentionRequiredQueue(params: {
  projectHealthRows: ProjectHealthRow[];
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  meetings: MeetingRecord[];
  meetingResolutions: MeetingResolutionRecord[];
  meetingActionItems: MeetingActionItemRecord[];
  announcements: SocietyAnnouncement[];
  acknowledgements: AnnouncementAcknowledgement[];
  hasUnpublishedConfigDraft: boolean;
  hasUnpublishedWebsiteDraft: boolean;
  now: Date;
}): AttentionRequiredItem[] {
  const seen = new Set<string>();
  const items: AttentionRequiredItem[] = [];
  const push = (item: AttentionRequiredItem) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };
  const nowIso = params.now.toISOString();
  const todayKey = nowIso.slice(0, 10);

  for (const p of params.projectHealthRows) {
    if (p.health === 'delayed' || p.health === 'at_risk' || p.health === 'attention_required') {
      push({
        id: `proj_${p.projectId}`,
        category: 'project_health',
        severity: p.health === 'delayed' ? 'critical' : 'warning',
        title: `Project ${titleCase(p.health)}: ${p.title}`,
        reason: p.reasons.join(' '),
        responsibleLabel: p.coordinatorNames.join(', ') || 'Coordinators',
        deadline: p.targetDeadline || null,
        recommendedAction: 'Inspect milestones and blocked responsibilities.',
        route: `/projects/${p.projectId}`,
      });
    }
  }

  for (const t of params.tasks) {
    const states = Object.values(t.assigneeStates || {});
    if (states.some((s) => String(s.status) === 'blocked')) {
      push({
        id: `blk_${t.id}`,
        category: 'blocker',
        severity: 'critical',
        title: `Blocked Task: ${t.title}`,
        reason: 'At least one assignee marked this task as blocked.',
        responsibleLabel: `${(t.assignedTo || []).length} assignee(s)`,
        deadline: t.deadline || null,
        recommendedAction: 'Unblock prerequisite or reassign responsibility.',
        route: t.projectId ? `/projects/${t.projectId}` : '/tasks',
      });
    } else if (t.deadline && t.deadline < nowIso && states.some((s) => s.status !== 'approved')) {
      push({
        id: `ovd_${t.id}`,
        category: 'overdue_task',
        severity: 'warning',
        title: `Overdue Task: ${t.title}`,
        reason: 'Task deadline has passed with incomplete assignee states.',
        responsibleLabel: `${(t.assignedTo || []).length} assignee(s)`,
        deadline: t.deadline,
        recommendedAction: 'Follow up with assignees or adjust deadline.',
        route: t.projectId ? `/projects/${t.projectId}` : '/tasks',
      });
    }
  }

  for (const s of params.submissions) {
    if (s.status === 'submitted' || s.status === 'under_review') {
      push({
        id: `rev_${s.id}`,
        category: 'pending_review',
        severity: 'info',
        title: `Pending Review: ${s.taskTitle || s.taskId}`,
        reason: 'Submitted work awaits authorized reviewer decision.',
        responsibleLabel: 'Assigned Reviewer',
        deadline: null,
        recommendedAction: 'Open Review Inbox to evaluate submission.',
        route: '/reviews',
      });
    }
  }

  for (const m of params.meetings) {
    if (m.status === 'proposed' || m.status === 'awaiting_approval') {
      push({
        id: `mtg_prop_${m.id}`,
        category: 'meeting_proposal',
        severity: 'warning',
        title: `Meeting Proposal: ${m.title}`,
        reason: 'Awaiting authorized approval (non-self-approval enforced).',
        responsibleLabel: m.proposedByName || 'Proposer',
        deadline: m.startAt || null,
        recommendedAction: 'Review proposal, room availability, and approve or request edits.',
        route: `/meetings/${m.id}`,
      });
    } else if (m.minutesStatus === 'under_review' || m.status === 'minutes_under_review') {
      push({
        id: `mtg_min_${m.id}`,
        category: 'minutes_approval',
        severity: 'warning',
        title: `Minutes Pending Sign-Off: ${m.referenceNumber}`,
        reason: 'Draft Minutes await configured approval slot signatures.',
        responsibleLabel: m.organizerName || 'Approvers',
        deadline: null,
        recommendedAction: 'Inspect Minutes draft and complete sign-off.',
        route: `/meetings/${m.id}`,
      });
    }
  }

  for (const r of params.meetingResolutions) {
    if (r.status === 'proposed' || r.status === 'deferred') {
      push({
        id: `res_${r.id}`,
        category: 'open_resolution',
        severity: 'info',
        title: `Unresolved Resolution: ${r.referenceNumber}`,
        reason: `Status is ${titleCase(r.status)}.`,
        responsibleLabel: r.responsibleName || 'Society Officer',
        deadline: r.deadline || null,
        recommendedAction: 'Carry forward to next agenda or update status.',
        route: `/meetings/${r.meetingId}`,
      });
    }
  }

  for (const a of params.meetingActionItems) {
    if (a.status !== 'completed' && (a.status === 'overdue' || (a.dueDate && a.dueDate < todayKey))) {
      push({
        id: `act_${a.id}`,
        category: 'overdue_action',
        severity: 'warning',
        title: `Overdue Meeting Action: ${a.title}`,
        reason: 'Follow-up action item from meeting is past due date.',
        responsibleLabel: a.responsibleName || 'Assignee',
        deadline: a.dueDate || null,
        recommendedAction: 'Convert to task or follow up with assignee.',
        route: `/meetings/${a.meetingId}`,
      });
    }
  }

  for (const ann of params.announcements) {
    if (!ann.requireAcknowledgement) continue;
    const ackCount = params.acknowledgements.filter(
      (ack) => ack.announcementId === ann.id && ack.announcementVersion === (ann.announcementVersion || 1),
    ).length;
    if (ackCount === 0) {
      push({
        id: `ack_${ann.id}`,
        category: 'acknowledgement',
        severity: 'info',
        title: `Mandatory Acknowledgement: ${ann.title}`,
        reason: 'No acknowledgements recorded yet for this version.',
        responsibleLabel: 'Intended Audience',
        deadline: ann.acknowledgementDeadline || null,
        recommendedAction: 'Review announcement acknowledgement status.',
        route: '/announcements',
      });
    }
  }

  if (params.hasUnpublishedConfigDraft) {
    push({
      id: 'inst_cfg_draft',
      category: 'institutional',
      severity: 'info',
      title: 'Unpublished Portal Configuration Draft',
      reason: 'Changes exist in config_drafts/sampriti that are not yet live.',
      responsibleLabel: 'Super Admin',
      deadline: null,
      recommendedAction: 'Preview and publish or discard draft in Admin Studio.',
      route: '/admin',
    });
  }
  if (params.hasUnpublishedWebsiteDraft) {
    push({
      id: 'inst_web_draft',
      category: 'institutional',
      severity: 'info',
      title: 'Unpublished Website CMS Draft',
      reason: 'CMS draft edits are isolated from public projections.',
      responsibleLabel: 'CMS Publisher',
      deadline: null,
      recommendedAction: 'Review preview and publish in Website Studio.',
      route: '/admin/website',
    });
  }

  const order = { critical: 0, warning: 1, info: 2 };
  return items.sort((a, b) => order[a.severity] - order[b.severity]);
}

export function computeCompletionTrends(params: {
  tasks: SocietyTask[];
  meetings: MeetingRecord[];
  meetingResolutions: MeetingResolutionRecord[];
}): TrendBucket[] {
  const buckets = new Map<string, TrendBucket>();
  const touch = (dateStr?: string) => {
    if (!dateStr || dateStr.length < 7) return null;
    const key = dateStr.slice(0, 7);
    if (!buckets.has(key)) {
      buckets.set(key, { period: key, completedTasks: 0, resolutionsCompleted: 0, meetingsCompleted: 0 });
    }
    return buckets.get(key)!;
  };
  for (const t of params.tasks) {
    const allApproved =
      Object.values(t.assigneeStates || {}).length > 0 &&
      Object.values(t.assigneeStates || {}).every((s) => s.status === 'approved');
    if (allApproved) {
      const b = touch(t.updatedAt || t.deadline);
      if (b) b.completedTasks += 1;
    }
  }
  for (const m of params.meetings) {
    if (m.status === 'completed' || m.status === 'finalized' || m.status === 'archived') {
      const b = touch(m.startAt);
      if (b) b.meetingsCompleted += 1;
    }
  }
  for (const r of params.meetingResolutions) {
    if (r.status === 'implemented') {
      const b = touch(r.createdAt);
      if (b) b.resolutionsCompleted += 1;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.period.localeCompare(b.period)).slice(-6);
}

export function computeLeadershipAnalytics(input: LeadershipAnalyticsInput): LeadershipAnalyticsSnapshot {
  const now = input.now || new Date();
  const nowIso = now.toISOString();
  const todayKey = nowIso.slice(0, 10);

  const visibleMeetings = input.canReadExecutiveMeetings
    ? input.meetings
    : input.meetings.filter((m) => m.visibility !== 'executive_only');

  const activeMembers = input.members.filter((m) => m.status === 'active').length;
  const pendingApprovals = input.canApproveMembership
    ? input.enrollmentRequests.filter((r) => r.status === 'pending').length
    : null;

  const activeProjects = input.projects.filter(
    (p) => p.status === 'active' || p.status === 'under_final_review',
  ).length;

  const projectsWithSummaryArr = input.projects.filter(
    (p) => p.progressSummary && typeof p.progressSummary.requiredTasks === 'number' && p.progressSummary.requiredTasks > 0,
  );
  const averageProjectProgressPct =
    projectsWithSummaryArr.length > 0
      ? Math.round(
          projectsWithSummaryArr.reduce((sum, p) => {
            const req = Number(p.progressSummary?.requiredTasks || 0);
            const done = Number(p.progressSummary?.completedRequiredTasks || 0);
            return sum + (req > 0 ? (done / req) * 100 : 0);
          }, 0) / projectsWithSummaryArr.length,
        )
      : null;

  const overdueTasksInScope = input.tasks.filter((t) => {
    if (!t.deadline || t.deadline >= nowIso) return false;
    const states = Object.values(t.assigneeStates || {});
    if (states.length === 0) return false;
    return states.some((s) => s.status !== 'approved');
  }).length;

  const finalizedAttendanceMeetings = visibleMeetings.filter(
    (m) => m.attendanceStatus === 'finalized',
  ).length;

  const proposalsAwaitingApproval = visibleMeetings.filter(
    (m) => m.status === 'proposed' || m.status === 'awaiting_approval',
  ).length;

  const minutesAwaitingApproval = visibleMeetings.filter(
    (m) => m.minutesStatus === 'under_review' || m.status === 'minutes_under_review',
  ).length;

  const openResolutions = input.meetingResolutions.filter(
    (r) => r.status === 'proposed' || r.status === 'in_progress' || r.status === 'deferred',
  ).length;

  const overdueActionItems = input.meetingActionItems.filter(
    (a) => a.status !== 'completed' && (a.status === 'overdue' || Boolean(a.dueDate && a.dueDate < todayKey)),
  ).length;

  const confirmedRoomSlots = input.roomBookings.filter((b) => b.status === 'confirmed').length;

  const projStatusMap = new Map<string, number>();
  for (const p of input.projects) {
    projStatusMap.set(p.status, (projStatusMap.get(p.status) || 0) + 1);
  }

  const mtgStatusMap = new Map<string, number>();
  for (const m of visibleMeetings) {
    mtgStatusMap.set(m.status, (mtgStatusMap.get(m.status) || 0) + 1);
  }

  const creditMap = new Map<string, { totalCredits: number; txCount: number }>();
  for (const tx of input.creditTransactions) {
    const key = String(tx.type || 'other');
    const prev = creditMap.get(key) || { totalCredits: 0, txCount: 0 };
    creditMap.set(key, {
      totalCredits: prev.totalCredits + Number(tx.amount || 0),
      txCount: prev.txCount + 1,
    });
  }

  const sortedBackups = [...input.backupRecords].sort((a, b) =>
    String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
  );
  const latestBackup = sortedBackups[0] || null;

  const lCfg = input.leadershipConfig;
  const projectHealthRows = computeProjectHealthRows({
    projects: input.projects,
    tasks: input.tasks,
    submissions: input.submissions || [],
    milestones: input.milestones || [],
    members: input.members,
    thresholds: lCfg?.projectRiskThresholds || {
      delayedDaysPastDeadline: 1,
      atRiskProgressGapPct: 25,
      attentionBlockedTasks: 1,
      attentionOverdueTasks: 1,
    },
    now,
  });

  const { teamRows, memberRows } = computeTeamAndMemberWorkload({
    teams: input.teams || [],
    members: input.members,
    tasks: input.tasks,
    submissions: input.submissions || [],
    thresholds: lCfg?.workloadThresholds || {
      heavyActiveTaskCount: 6,
      moderateActiveTaskCount: 3,
    },
    now,
  });

  const reviewBottlenecks = computeReviewBottlenecks({
    submissions: input.submissions || [],
    tasks: input.tasks,
    members: input.members,
    thresholds: lCfg?.reviewEscalationThresholds || {
      delayedReviewHours: 72,
      highReviewerQueueCount: 5,
    },
    now,
  });

  const attentionQueue = buildAttentionRequiredQueue({
    projectHealthRows,
    tasks: input.tasks,
    submissions: input.submissions || [],
    meetings: visibleMeetings,
    meetingResolutions: input.meetingResolutions,
    meetingActionItems: input.meetingActionItems,
    announcements: input.announcements || [],
    acknowledgements: input.acknowledgements || [],
    hasUnpublishedConfigDraft: input.hasUnpublishedConfigDraft,
    hasUnpublishedWebsiteDraft: input.hasUnpublishedWebsiteDraft,
    now,
  });

  const trends = computeCompletionTrends({
    tasks: input.tasks,
    meetings: visibleMeetings,
    meetingResolutions: input.meetingResolutions,
  });

  return {
    generatedAt: nowIso,
    completeness: {
      meetings: input.meetingsHasMore ? 'partial' : 'complete',
      tasks: input.canViewAllTasks ? 'complete' : 'scoped',
      credits: 'complete',
      members: 'complete',
    },
    kpis: {
      activeMembers,
      pendingApprovals,
      activeProjects,
      projectsWithSummary: projectsWithSummaryArr.length,
      averageProjectProgressPct,
      tasksInScope: input.tasks.length,
      overdueTasksInScope,
      meetingsInScope: visibleMeetings.length,
      finalizedAttendanceMeetings,
      proposalsAwaitingApproval,
      minutesAwaitingApproval,
      openResolutions,
      overdueActionItems,
      confirmedRoomSlots,
    },
    projectStatusBreakdown: Array.from(projStatusMap.entries()).map(([status, count]) => ({
      status,
      label: titleCase(status),
      count,
    })),
    meetingStatusBreakdown: Array.from(mtgStatusMap.entries()).map(([status, count]) => ({
      status,
      label: titleCase(status),
      count,
    })),
    creditBySource: Array.from(creditMap.entries()).map(([type, data]) => ({
      type,
      label: titleCase(type),
      totalCredits: data.totalCredits,
      txCount: data.txCount,
    })),
    projectHealthRows,
    teamWorkloadRows: teamRows,
    memberWorkloadRows: memberRows,
    reviewBottlenecks,
    attentionQueue,
    trends,
    continuitySignals: {
      activeSessionLabel: input.activeSession?.label || 'Unset',
      latestBackupAt: latestBackup?.createdAt || null,
      latestBackupCategories: latestBackup?.categories?.length || 0,
      totalBackupRecords: input.backupRecords.length,
      hasUnpublishedConfigDraft: input.hasUnpublishedConfigDraft,
      hasUnpublishedWebsiteDraft: input.hasUnpublishedWebsiteDraft,
    },
  };
}

export function buildLeadershipSummaryCsv(
  snapshot: LeadershipAnalyticsSnapshot,
  selectedFunnel?: MeetingAttendanceFunnel | null,
): string {
  const rows: string[][] = [
    ['Metric', 'Value', 'Completeness / Scope'],
    ['Generated At', snapshot.generatedAt, 'Read-only snapshot'],
    ['Active Session', snapshot.continuitySignals.activeSessionLabel, 'authoritative'],
    ['Active Members', String(snapshot.kpis.activeMembers), snapshot.completeness.members],
    ['Pending Approvals', snapshot.kpis.pendingApprovals === null ? 'Restricted' : String(snapshot.kpis.pendingApprovals), 'membership.approve'],
    ['Active Projects', String(snapshot.kpis.activeProjects), 'in scope'],
    ['Tasks In Scope', String(snapshot.kpis.tasksInScope), snapshot.completeness.tasks],
    ['Overdue Tasks In Scope', String(snapshot.kpis.overdueTasksInScope), snapshot.completeness.tasks],
    ['Meetings In Scope', String(snapshot.kpis.meetingsInScope), snapshot.completeness.meetings],
    ['Meetings With Finalized Attendance', String(snapshot.kpis.finalizedAttendanceMeetings), snapshot.completeness.meetings],
    ['Proposals Awaiting Approval', String(snapshot.kpis.proposalsAwaitingApproval), snapshot.completeness.meetings],
    ['Minutes Awaiting Approval', String(snapshot.kpis.minutesAwaitingApproval), snapshot.completeness.meetings],
    ['Open Resolutions', String(snapshot.kpis.openResolutions), 'in scope'],
    ['Overdue Action Items', String(snapshot.kpis.overdueActionItems), 'in scope'],
    ['Confirmed Room Slots', String(snapshot.kpis.confirmedRoomSlots), 'in scope'],
    ['Pending Reviews', String(snapshot.reviewBottlenecks.pendingReviews), `sample n=${snapshot.reviewBottlenecks.turnaroundSampleSize}`],
    ['Attention Queue Items', String(snapshot.attentionQueue.length), 'deduplicated'],
    ['Latest Backup Timestamp', snapshot.continuitySignals.latestBackupAt || 'None', '13-category catalogue'],
  ];

  if (selectedFunnel) {
    const label = selectedFunnel.isAuthoritativeFinalized ? 'finalized' : 'in-progress';
    rows.push(
      ['', '', ''],
      [`Meeting Funnel (${selectedFunnel.meetingRef})`, selectedFunnel.meetingTitle, label],
      ['Invited', String(selectedFunnel.invited), label],
      ['RSVP Confirmed', String(selectedFunnel.rsvpConfirmed), label],
      ['Verified Present', String(selectedFunnel.verifiedPresent), label],
      ['Late', String(selectedFunnel.late), label],
      ['Excused', String(selectedFunnel.excused), label],
      ['Absent', String(selectedFunnel.absent), label],
    );
  }

  return rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
}
