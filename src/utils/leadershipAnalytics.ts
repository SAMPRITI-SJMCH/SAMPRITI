import { sanitizeCsvCell } from '@/utils/meetingEngine';
import type {
  AcademicSession,
  BackupRecord,
  CreditTransaction,
  EnrollmentRequest,
  MeetingActionItemRecord,
  MeetingAttendanceRecord,
  MeetingRecord,
  MeetingResolutionRecord,
  MeetingRsvpRecord,
  MemberProfile,
  RoomBookingSlotRecord,
  SocietyProject,
  SocietyTask,
} from '@/types/domain';

export type AnalyticsCompleteness = 'complete' | 'partial' | 'scoped' | 'unavailable';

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

export interface LeadershipAnalyticsInput {
  members: MemberProfile[];
  enrollmentRequests: EnrollmentRequest[];
  projects: SocietyProject[];
  tasks: SocietyTask[];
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
  continuitySignals: {
    activeSessionLabel: string;
    latestBackupAt: string | null;
    latestBackupCategories: number;
    totalBackupRecords: number;
    hasUnpublishedConfigDraft: boolean;
    hasUnpublishedWebsiteDraft: boolean;
  };
}

export function computeMeetingAttendanceFunnel(params: {
  meeting: MeetingRecord;
  rsvps: MeetingRsvpRecord[];
  attendance: MeetingAttendanceRecord[];
}): MeetingAttendanceFunnel {
  const { meeting, rsvps, attendance } = params;
  const rsvpConfirmed = rsvps.filter((r) => r.response === 'attending').length;
  const verifiedPresent = attendance.filter(
    (a) => a.verificationStatus === 'verified' && a.status === 'present',
  ).length;
  const late = attendance.filter(
    (a) => a.verificationStatus === 'verified' && a.status === 'late',
  ).length;
  const excused = attendance.filter(
    (a) => a.verificationStatus === 'verified' && a.status === 'excused',
  ).length;
  const absent = attendance.filter((a) => a.status === 'absent').length;
  const unverifiedPending = attendance.filter(
    (a) => a.verificationStatus === 'pending_verification',
  ).length;

  return {
    invited: meeting.invitedUids.length,
    rsvpConfirmed,
    verifiedPresent,
    late,
    excused,
    absent,
    unverifiedPending,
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
