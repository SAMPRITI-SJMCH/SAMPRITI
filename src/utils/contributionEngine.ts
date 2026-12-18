import type {
  AnnouncementAcknowledgement,
  ContributionClaimRecord,
  CreditTransaction,
  InstitutionalReportType,
  MeetingActionItemRecord,
  MeetingRecord,
  MeetingResolutionRecord,
  MemberProfile,
  ReportSectionContent,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyProject,
  SocietyPublication,
  SocietyTask,
  SocietyTeam,
  TaskSubmission,
} from '@/types/domain';

export function validateEvidenceHttpsLinks(rawLinks: string[]): { valid: string[]; rejected: string[] } {
  const valid: string[] = [];
  const rejected: string[] = [];
  for (const raw of rawLinks) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:') {
        valid.push(parsed.toString());
      } else {
        rejected.push(trimmed);
      }
    } catch {
      rejected.push(trimmed);
    }
  }
  return { valid, rejected };
}

export function detectDuplicateClaims(params: {
  candidate: {
    memberUid: string;
    title: string;
    description: string;
    startDate: string;
    projectId?: string;
    eventId?: string;
  };
  existingClaims: ContributionClaimRecord[];
  existingTasks: SocietyTask[];
  ignoreClaimId?: string;
}): string[] {
  const warnings: string[] = [];
  const normTitle = params.candidate.title.trim().toLowerCase();
  const candWords = new Set(
    `${params.candidate.title} ${params.candidate.description}`
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4),
  );

  for (const c of params.existingClaims) {
    if (c.id === params.ignoreClaimId || c.status === 'withdrawn' || c.status === 'revoked') continue;
    if (c.memberUid !== params.candidate.memberUid) continue;
    if (c.title.trim().toLowerCase() === normTitle) {
      warnings.push(`Matches existing claim "${c.title}" (${c.status}).`);
      continue;
    }
    const sameDate = c.startDate && params.candidate.startDate && c.startDate.slice(0, 10) === params.candidate.startDate.slice(0, 10);
    const sameLink =
      (params.candidate.projectId && c.projectId === params.candidate.projectId) ||
      (params.candidate.eventId && c.eventId === params.candidate.eventId);
    if (sameDate && sameLink) {
      warnings.push(`Overlaps date and project/event with claim "${c.title}" (${c.status}).`);
    }
  }

  for (const t of params.existingTasks) {
    if (!(t.assignedTo || []).includes(params.candidate.memberUid)) continue;
    const tWords = `${t.title} ${t.description}`.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    const overlap = tWords.filter((w) => candWords.has(w)).length;
    if (t.title.trim().toLowerCase() === normTitle || overlap >= 3) {
      warnings.push(`Similar to existing assigned portal task "${t.title}".`);
    }
  }

  return Array.from(new Set(warnings));
}

export interface MemberPortfolioSummary {
  memberUid: string;
  sessionFilter: string;
  completedTasks: SocietyTask[];
  approvedSubmissions: TaskSubmission[];
  projects: SocietyProject[];
  publications: SocietyPublication[];
  events: SocietyEvent[];
  meetingsAttended: MeetingRecord[];
  approvedManualClaims: ContributionClaimRecord[];
  pendingManualClaims: ContributionClaimRecord[];
  totalVerifiedCredits: number;
  timeline: Array<{
    id: string;
    date: string;
    source: 'system' | 'manual_claim' | 'organizational';
    title: string;
    category: string;
    status: string;
    credits: number;
  }>;
}

export function buildMemberPortfolio(params: {
  member: MemberProfile;
  sessionFilter: string;
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  projects: SocietyProject[];
  publications: SocietyPublication[];
  events: SocietyEvent[];
  meetings: MeetingRecord[];
  claims: ContributionClaimRecord[];
  creditTransactions: CreditTransaction[];
}): MemberPortfolioSummary {
  const uid = params.member.uid;
  const matchSession = (sid?: string) => params.sessionFilter === 'all' || !sid || sid === params.sessionFilter;

  const completedTasks = params.tasks.filter(
    (t) =>
      matchSession(t.sessionId) &&
      (t.assignedTo || []).includes(uid) &&
      t.assigneeStates?.[uid]?.status === 'approved',
  );
  const approvedSubmissions = params.submissions.filter(
    (s) => s.memberUid === uid && s.status === 'approved',
  );
  const projects = params.projects.filter(
    (p) =>
      matchSession(p.sessionId) &&
      ((p.participantMemberUids || []).includes(uid) ||
        (p.coordinatorUids || []).includes(uid) ||
        (p.leaderUids || []).includes(uid)),
  );
  const publications = params.publications.filter(
    (pub) => matchSession(pub.sessionId),
  );
  const events = params.events.filter(
    (ev) => matchSession(ev.sessionId) && ev.createdByUid === uid,
  );
  const meetingsAttended = params.meetings.filter(
    (m) => matchSession(m.sessionId) && ((m.invitedUids || []).includes(uid) || m.organizerUid === uid),
  );
  const myClaims = params.claims.filter((c) => c.memberUid === uid && matchSession(c.sessionId));
  const approvedManualClaims = myClaims.filter((c) => c.status === 'approved');
  const pendingManualClaims = myClaims.filter((c) =>
    ['draft', 'submitted', 'under_review', 'clarification_requested', 'resubmitted'].includes(c.status),
  );

  const memberTxs = params.creditTransactions.filter(
    (tx) => tx.memberUid === uid && matchSession(tx.sessionId),
  );
  const totalVerifiedCredits =
    params.sessionFilter === 'all'
      ? Number(params.member.stats?.totalCredits || 0)
      : memberTxs.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

  const timeline: MemberPortfolioSummary['timeline'] = [
    ...completedTasks.map((t) => ({
      id: `tsk_${t.id}`,
      date: t.updatedAt || t.deadline,
      source: 'system' as const,
      title: t.title,
      category: 'Assigned Task',
      status: 'Approved',
      credits: Number(t.assigneeStates?.[uid]?.creditsAwarded || 0),
    })),
    ...approvedManualClaims.map((c) => ({
      id: `clm_${c.id}`,
      date: c.startDate,
      source: 'manual_claim' as const,
      title: c.title,
      category: c.categoryLabel,
      status: 'Approved Claim',
      credits: c.creditsAwarded,
    })),
    ...projects.map((p) => ({
      id: `prj_${p.id}`,
      date: p.startDate,
      source: 'organizational' as const,
      title: p.title,
      category: 'Project Participation',
      status: p.status,
      credits: 0,
    })),
  ].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  return {
    memberUid: uid,
    sessionFilter: params.sessionFilter,
    completedTasks,
    approvedSubmissions,
    projects,
    publications,
    events,
    meetingsAttended,
    approvedManualClaims,
    pendingManualClaims,
    totalVerifiedCredits,
    timeline,
  };
}

export const REPORT_TYPE_CATALOG: Array<{
  type: InstitutionalReportType;
  label: string;
  description: string;
}> = [
  { type: 'individual_contribution', label: 'Individual Contribution Report', description: 'Personal or authorized member contribution portfolio summary.' },
  { type: 'team_performance', label: 'Team Performance Report', description: 'Team responsibilities, completions, and workload breakdown.' },
  { type: 'project_completion', label: 'Project Completion Report', description: 'Interim or final project outcomes, milestones, and deliverables.' },
  { type: 'weekly_briefing', label: 'Weekly Leadership Briefing', description: 'Deterministic operational snapshot with editorial notes.' },
  { type: 'monthly_activity', label: 'Monthly Society Activity Report', description: 'Monthly summary across tasks, projects, meetings, and events.' },
  { type: 'meeting_attendance', label: 'Meeting & Attendance Report', description: 'Meetings conducted, attendance verification, and resolutions.' },
  { type: 'event_competition', label: 'Event & Competition Report', description: 'Society events, schedules, and authorized outcomes.' },
  { type: 'publication_activity', label: 'Publication Activity Report', description: 'Journals, newsletters, magazines, and editorial status.' },
  { type: 'credit_recognition', label: 'Credit & Recognition Report', description: 'Immutable credit ledger summary and approved claims.' },
  { type: 'annual_society', label: 'Annual Society Report', description: 'Comprehensive academic-session report for Dean & Faculty Advisors.' },
  { type: 'institutional_handover', label: 'Institutional Handover Report', description: 'Outgoing/incoming continuity summary (no secrets or keys).' },
];

export function buildReportSections(params: {
  reportType: InstitutionalReportType;
  sessionLabel: string;
  members: MemberProfile[];
  projects: SocietyProject[];
  tasks: SocietyTask[];
  submissions: TaskSubmission[];
  meetings: MeetingRecord[];
  resolutions: MeetingResolutionRecord[];
  actionItems: MeetingActionItemRecord[];
  events: SocietyEvent[];
  publications: SocietyPublication[];
  claims: ContributionClaimRecord[];
  creditTransactions: CreditTransaction[];
  announcements: SocietyAnnouncement[];
  acknowledgements: AnnouncementAcknowledgement[];
  teams: SocietyTeam[];
  backupCount: number;
  hasMoreMeetings: boolean;
}): { sections: ReportSectionContent[]; dataCompletenessNote: string } {
  const completeness = params.hasMoreMeetings
    ? 'Partial meetings dataset loaded; verify pagination before official distribution.'
    : 'Generated deterministically from authorized portal records currently loaded in scope.';

  const activeMembers = params.members.filter((m) => m.status === 'active').length;
  const completedTasks = params.tasks.filter((t) =>
    Object.values(t.assigneeStates || {}).length > 0 &&
    Object.values(t.assigneeStates || {}).every((s) => s.status === 'approved'),
  ).length;
  const pendingReviews = params.submissions.filter(
    (s) => s.status === 'submitted' || s.status === 'under_review',
  ).length;
  const approvedClaims = params.claims.filter((c) => c.status === 'approved').length;
  const openResolutions = params.resolutions.filter((r) =>
    ['proposed', 'in_progress', 'deferred'].includes(r.status),
  ).length;
  const totalCredits = params.creditTransactions.reduce((sum, tx) => sum + Number(tx.amount || 0), 0);

  const sections: ReportSectionContent[] = [
    {
      id: 'cover',
      title: 'Executive Summary & Scope',
      visible: true,
      sortOrder: 1,
      kind: 'derived',
      body: `Academic Session: ${params.sessionLabel}\nActive Members: ${activeMembers}\nProjects in Scope: ${params.projects.length}\nCompleted Tasks: ${completedTasks} / ${params.tasks.length}\nPending Reviews: ${pendingReviews}\nMeetings Recorded: ${params.meetings.length}\nApproved Manual Claims: ${approvedClaims}\nTotal Credits in Scope: ${totalCredits}`,
    },
    {
      id: 'projects_tasks',
      title: 'Projects, Milestones & Operational Work',
      visible: true,
      sortOrder: 2,
      kind: 'derived',
      body:
        params.projects.length === 0
          ? 'No projects recorded in current scope.'
          : params.projects
              .map((p) => `• ${p.title} (${p.status}) — Deadline: ${p.deadline?.slice(0, 10) || 'TBD'}`)
              .join('\n'),
    },
    {
      id: 'meetings_resolutions',
      title: 'Meetings, Attendance & Significant Resolutions',
      visible: true,
      sortOrder: 3,
      kind: 'derived',
      body: `Meetings Conducted/Scheduled: ${params.meetings.length}\nFinalized Attendance Meetings: ${params.meetings.filter((m) => m.attendanceStatus === 'finalized').length}\nOpen Resolutions: ${openResolutions}\nPending Action Items: ${params.actionItems.filter((a) => a.status !== 'completed').length}`,
    },
    {
      id: 'publications_events',
      title: 'Publications, Editorial & Events',
      visible: true,
      sortOrder: 4,
      kind: 'derived',
      body: `Publications Tracked: ${params.publications.length}\nEvents & Competitions: ${params.events.length}\nTeams Active: ${params.teams.length}`,
    },
  ];

  if (params.reportType === 'institutional_handover') {
    sections.push({
      id: 'handover_continuity',
      title: 'Continuity & Backup Readiness (No Secrets Included)',
      visible: true,
      sortOrder: 5,
      kind: 'derived',
      body: `Recorded Backups (14-Category Catalogue): ${params.backupCount}\nNote: Passwords, authentication tokens, API keys, service account keys, and private custody secrets are strictly excluded from all reports.`,
    });
  }

  sections.push(
    {
      id: 'editorial_notes',
      title: 'Narrative, Challenges & Recommendations',
      visible: true,
      sortOrder: 6,
      kind: 'narrative',
      body: 'Add authorized editorial commentary, key challenges encountered, and recommendations for the upcoming period.',
    },
    {
      id: 'closing',
      title: 'Closing Remarks & Verification',
      visible: true,
      sortOrder: 7,
      kind: 'narrative',
      body: 'This report distinguishes automatically derived portal statistics from manually entered narrative sections.',
    },
  );

  return { sections, dataCompletenessNote: completeness };
}
