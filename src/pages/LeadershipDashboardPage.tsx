import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Filter,
  FolderKanban,
  Gavel,
  Lock,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_LEADERSHIP_CONFIG } from '@/config/defaultPortalConfig';
import { fetchAllMeetingAttendance, fetchAllMeetingRsvps } from '@/services/db/meetings.repo';
import { dispatchInAppNotifications } from '@/services/functions/sparkFallback';
import {
  buildLeadershipSummaryCsv,
  computeLeadershipAnalytics,
  computeMeetingAttendanceFunnel,
  resolveDateRangeWindow,
  resolveLeadershipAccessScope,
  type MeetingAttendanceFunnel,
  type ProjectHealthStatus,
} from '@/utils/leadershipAnalytics';
import { formatDateInTimezone, resolveOperationalTimezone } from '@/utils/deadlineEngine';
import { formatFriendlyError } from '@/utils/errorMessages';
import type { LeadershipReportingPeriod, LeadershipSectionId } from '@/types/domain';

const CHART_COLORS = ['#0f2942', '#1d4e89', '#0f766e', '#b45309', '#6d28d9', '#be123c'];

const HEALTH_TONE: Record<ProjectHealthStatus, string> = {
  on_track: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  attention_required: 'border-amber-200 bg-amber-50 text-amber-900',
  at_risk: 'border-orange-300 bg-orange-50 text-orange-900',
  delayed: 'border-rose-300 bg-rose-50 text-rose-900',
  on_hold: 'border-slate-300 bg-slate-100 text-slate-800',
  completed: 'border-navy-200 bg-navy-50 text-navy-900',
  insufficient_data: 'border-beige-300 bg-beige-50 text-slate-700',
};

const WORKLOAD_TONE = {
  balanced: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  moderate: 'bg-amber-50 text-amber-900 border-amber-200',
  heavy: 'bg-rose-50 text-rose-900 border-rose-200',
};

const PERIOD_LABELS: Record<LeadershipReportingPeriod, string> = {
  today: 'Today',
  this_week: 'This Week',
  last_7_days: 'Last 7 Days',
  this_month: 'This Month',
  last_30_days: 'Last 30 Days',
  current_session: 'Current Session',
  custom: 'Custom Range',
};

export const LeadershipDashboardPage: React.FC = () => {
  const { gateState, profile, effectiveRole } = useAuth();
  const { config, hasUnpublishedChanges } = useConfiguration();
  const {
    members,
    enrollmentRequests,
    scopedProjects,
    visibleMilestones,
    teams,
    scopedTasks,
    submissions,
    scopedAnnouncements,
    announcementAcknowledgements,
    meetings,
    meetingsMeta,
    meetingResolutions,
    meetingActionItems,
    roomBookings,
    scopedCreditTransactions,
    backupRecords,
    activeSession,
    websiteDraft,
    hasPermission,
  } = usePortalData();

  const uid = profile?.uid || '';
  const lCfg = config.leadershipConfig || DEFAULT_LEADERSHIP_CONFIG;
  const timeZone = resolveOperationalTimezone(config.dashboardPreferences?.operationalTimezone);

  const hasSocietyLeadership =
    hasPermission('leadership.view') || effectiveRole === 'super_admin' || effectiveRole === 'secretary';

  const coordinatedProjectIds = useMemo(
    () => scopedProjects.filter((p) => (p.coordinatorUids || []).includes(uid)).map((p) => p.id),
    [scopedProjects, uid],
  );
  const ledTeamIds = useMemo(
    () => teams.filter((t) => t.leaderUid === uid).map((t) => t.id),
    [teams, uid],
  );

  const accessScope = resolveLeadershipAccessScope({
    uid,
    hasSocietyLeadership,
    coordinatedProjectIds,
    ledTeamIds,
    allowCoordinatorScopedView: lCfg.allowCoordinatorScopedView,
    allowTeamLeaderScopedView: lCfg.allowTeamLeaderScopedView,
  });

  const canViewAllTasks = hasPermission('tasks.view_all');
  const canApproveMembership = hasPermission('membership.approve') && accessScope === 'society_wide';
  const canReadExecutiveMeetings =
    accessScope === 'society_wide' && (effectiveRole === 'super_admin' || effectiveRole === 'secretary');
  const canLoadAttendanceFunnel =
    hasPermission('meetings.attendance') ||
    hasPermission('meetings.manage') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'secretary';

  // Global Filters (Part H)
  const [period, setPeriod] = useState<LeadershipReportingPeriod>(lCfg.defaultPeriod);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [memberFilter, setMemberFilter] = useState('all');

  // Meeting Funnel state
  const [selectedMeetingId, setSelectedMeetingId] = useState<string>('');
  const [funnel, setFunnel] = useState<MeetingAttendanceFunnel | null>(null);
  const [funnelLoading, setFunnelLoading] = useState(false);
  const [funnelError, setFunnelError] = useState<string | null>(null);

  // Follow-up Reminder Modal state (Part G)
  const [reminderOpen, setReminderOpen] = useState(false);
  const [reminderRecipients, setReminderRecipients] = useState<string[]>([]);
  const [reminderTitle, setReminderTitle] = useState('Action Follow-Up Reminder');
  const [reminderBody, setReminderBody] = useState('');
  const [reminderBusy, setReminderBusy] = useState(false);
  const [reminderMsg, setReminderMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const dateWindow = useMemo(
    () => resolveDateRangeWindow(period, new Date(), customStart, customEnd),
    [period, customStart, customEnd],
  );

  // Strictly scope records by caller's leadership scope + active filters
  const scopeBaseProjects = useMemo(() => {
    if (accessScope === 'society_wide') return scopedProjects;
    if (accessScope === 'project_coordinator') {
      return scopedProjects.filter((p) => coordinatedProjectIds.includes(p.id));
    }
    if (accessScope === 'team_leader') {
      return scopedProjects.filter((p) =>
        (p.teams || []).some((tm) => ledTeamIds.includes(tm.teamId)),
      );
    }
    return [];
  }, [accessScope, scopedProjects, coordinatedProjectIds, ledTeamIds]);

  const scopeBaseTeams = useMemo(() => {
    if (accessScope === 'society_wide') return teams;
    if (accessScope === 'team_leader') return teams.filter((t) => ledTeamIds.includes(t.id));
    if (accessScope === 'project_coordinator') {
      const teamIdsInProj = new Set(scopeBaseProjects.flatMap((p) => (p.teams || []).map((tm) => tm.teamId)));
      return teams.filter((t) => teamIdsInProj.has(t.id) || t.leaderUid === uid);
    }
    return [];
  }, [accessScope, teams, ledTeamIds, scopeBaseProjects, uid]);

  const filteredProjects = useMemo(
    () => (projectFilter === 'all' ? scopeBaseProjects : scopeBaseProjects.filter((p) => p.id === projectFilter)),
    [scopeBaseProjects, projectFilter],
  );

  const filteredTeams = useMemo(
    () => (teamFilter === 'all' ? scopeBaseTeams : scopeBaseTeams.filter((t) => t.id === teamFilter)),
    [scopeBaseTeams, teamFilter],
  );

  const inWindow = (iso?: string) => {
    if (!dateWindow.startIso && !dateWindow.endIso) return true;
    if (!iso) return true;
    if (dateWindow.startIso && iso < dateWindow.startIso) return false;
    if (dateWindow.endIso && iso > dateWindow.endIso) return false;
    return true;
  };

  const filteredTasks = useMemo(() => {
    const allowedProjIds = new Set(filteredProjects.map((p) => p.id));
    const allowedTeamIds = new Set(filteredTeams.map((t) => t.id));
    const teamMemberSet = new Set(filteredTeams.flatMap((t) => t.memberUids || []));
    return scopedTasks.filter((t) => {
      if (accessScope !== 'society_wide') {
        const matchProj = t.projectId && allowedProjIds.has(t.projectId);
        const matchTeam = t.teamId && allowedTeamIds.has(t.teamId);
        const matchMember = (t.assignedTo || []).some((u) => teamMemberSet.has(u));
        if (!matchProj && !matchTeam && !matchMember) return false;
      }
      if (projectFilter !== 'all' && t.projectId !== projectFilter) return false;
      if (teamFilter !== 'all' && t.teamId !== teamFilter && !(t.assignedTo || []).some((u) => teamMemberSet.has(u))) return false;
      if (memberFilter !== 'all' && !(t.assignedTo || []).includes(memberFilter)) return false;
      return inWindow(t.deadline || t.createdAt);
    });
  }, [scopedTasks, accessScope, filteredProjects, filteredTeams, projectFilter, teamFilter, memberFilter, dateWindow]);

  const filteredMeetings = useMemo(() => {
    const base = canReadExecutiveMeetings
      ? meetings
      : meetings.filter((m) => m.visibility !== 'executive_only');
    return base.filter((m) => {
      if (projectFilter !== 'all' && m.projectId !== projectFilter) return false;
      return inWindow(m.startAt);
    });
  }, [meetings, canReadExecutiveMeetings, projectFilter, dateWindow]);

  const filteredSubmissions = useMemo(() => {
    const taskIds = new Set(filteredTasks.map((t) => t.id));
    return submissions.filter((s) => taskIds.has(s.taskId));
  }, [submissions, filteredTasks]);

  const activeMeetingId =
    selectedMeetingId && filteredMeetings.some((m) => m.id === selectedMeetingId)
      ? selectedMeetingId
      : filteredMeetings.find((m) => m.attendanceStatus === 'finalized')?.id ||
        filteredMeetings[0]?.id ||
        '';

  const snapshot = useMemo(
    () =>
      computeLeadershipAnalytics({
        members,
        enrollmentRequests,
        projects: filteredProjects,
        milestones: visibleMilestones,
        teams: filteredTeams,
        tasks: filteredTasks,
        submissions: filteredSubmissions,
        announcements: accessScope === 'society_wide' ? scopedAnnouncements : [],
        acknowledgements: announcementAcknowledgements,
        meetings: filteredMeetings,
        meetingsHasMore: meetingsMeta.hasMore,
        meetingResolutions,
        meetingActionItems,
        roomBookings,
        creditTransactions: accessScope === 'society_wide' ? scopedCreditTransactions : [],
        backupRecords: accessScope === 'society_wide' ? backupRecords : [],
        activeSession,
        canViewAllTasks,
        canReadExecutiveMeetings,
        canApproveMembership,
        hasUnpublishedConfigDraft: accessScope === 'society_wide' ? hasUnpublishedChanges : false,
        hasUnpublishedWebsiteDraft:
          accessScope === 'society_wide' ? Boolean(websiteDraft && websiteDraft.draftRevision > 0) : false,
        leadershipConfig: lCfg,
      }),
    [
      members,
      enrollmentRequests,
      filteredProjects,
      visibleMilestones,
      filteredTeams,
      filteredTasks,
      filteredSubmissions,
      accessScope,
      scopedAnnouncements,
      announcementAcknowledgements,
      filteredMeetings,
      meetingsMeta.hasMore,
      meetingResolutions,
      meetingActionItems,
      roomBookings,
      scopedCreditTransactions,
      backupRecords,
      activeSession,
      canViewAllTasks,
      canReadExecutiveMeetings,
      canApproveMembership,
      hasUnpublishedChanges,
      websiteDraft,
      lCfg,
    ],
  );

  const handleLoadFunnel = async () => {
    const mtg = filteredMeetings.find((m) => m.id === activeMeetingId);
    if (!mtg || !canLoadAttendanceFunnel) return;
    setFunnelLoading(true);
    setFunnelError(null);
    try {
      const [attendance, rsvps] = await Promise.all([
        fetchAllMeetingAttendance(mtg.id),
        fetchAllMeetingRsvps(mtg.id),
      ]);
      setFunnel(computeMeetingAttendanceFunnel({ meeting: mtg, rsvps, attendance }));
    } catch (err) {
      setFunnel(null);
      setFunnelError(
        formatFriendlyError(err, 'Unable to load meeting attendance funnel.').friendlyMessage,
      );
    } finally {
      setFunnelLoading(false);
    }
  };

  const handleSendReminder = async () => {
    if (reminderRecipients.length === 0 || !reminderBody.trim()) return;
    const cooldownKey = `sampriti_lead_rem_${uid}_${reminderRecipients.slice().sort().join('_')}`;
    const lastSent = Number(window.sessionStorage.getItem(cooldownKey) || 0);
    const cooldownMs = Math.max(1, lCfg.reminderCooldownMinutes) * 60_000;
    if (Date.now() - lastSent < cooldownMs) {
      setReminderMsg({
        type: 'err',
        text: `Reminder cooldown active (${lCfg.reminderCooldownMinutes} min). Please wait before reminding the same recipients.`,
      });
      return;
    }
    setReminderBusy(true);
    setReminderMsg(null);
    try {
      await dispatchInAppNotifications({
        recipientUids: reminderRecipients.slice(0, 25),
        type: 'task_assigned',
        title: reminderTitle.trim().slice(0, 90),
        body: reminderBody.trim().slice(0, 300),
        actionRoute: '/my-work',
      });
      window.sessionStorage.setItem(cooldownKey, String(Date.now()));
      setReminderMsg({
        type: 'ok',
        text: `Follow-up reminder sent to ${Math.min(25, reminderRecipients.length)} recipient(s).`,
      });
      setReminderBody('');
    } catch (err) {
      setReminderMsg({
        type: 'err',
        text: formatFriendlyError(err, 'Unable to send follow-up reminder.').friendlyMessage,
      });
    } finally {
      setReminderBusy(false);
    }
  };

  const handleExportSummary = () => {
    const csv = buildLeadershipSummaryCsv(snapshot, funnel);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sampriti-leadership-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (gateState !== 'authenticated') return null;

  if (accessScope === 'none') {
    return (
      <div className="portal-card p-8 max-w-2xl mx-auto text-center space-y-3">
        <Lock className="h-8 w-8 mx-auto text-navy-800" />
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Leadership Intelligence Restricted
        </h1>
        <p className="text-sm text-slate-600">
          This dashboard requires <code>leadership.view</code>, active Project Coordinator assignment, or active Team Leader assignment.
        </p>
        <Link to="/" className="btn-secondary inline-flex items-center gap-1.5 text-xs">
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const orderedSections = [...lCfg.sections]
    .filter((s) => s.visible)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const funnelChartData = funnel
    ? [
        { stage: 'Invited', count: funnel.invited },
        { stage: 'RSVP Confirmed', count: funnel.rsvpConfirmed },
        { stage: 'Verified Present', count: funnel.verifiedPresent },
        { stage: 'Late', count: funnel.late },
        { stage: 'Excused', count: funnel.excused },
        { stage: 'Absent', count: funnel.absent },
      ]
    : [];

  const scopeBadgeLabel =
    accessScope === 'society_wide'
      ? 'Society-Wide Scope'
      : accessScope === 'project_coordinator'
        ? 'Coordinated Projects Scope'
        : 'Led Teams Scope';

  const canSendReminders =
    accessScope === 'society_wide' || accessScope === 'project_coordinator' || accessScope === 'team_leader';

  const renderSection = (id: LeadershipSectionId) => {
    switch (id) {
      case 'kpis':
        return (
          <div key={id} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="portal-card p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold uppercase">
                <span>{accessScope === 'society_wide' ? 'Active Members' : 'Scoped Members'}</span>
                <Users className="h-4 w-4 text-navy-700" />
              </div>
              <p className="text-3xl font-bold text-navy-900">
                {accessScope === 'society_wide'
                  ? snapshot.kpis.activeMembers
                  : snapshot.memberWorkloadRows.length}
              </p>
              <p className="text-[11px] text-slate-500">
                {snapshot.kpis.pendingApprovals === null
                  ? 'Pending approvals restricted'
                  : `${snapshot.kpis.pendingApprovals} pending approval(s)`}
              </p>
            </div>

            <div className="portal-card p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold uppercase">
                <span>Active Projects</span>
                <FolderKanban className="h-4 w-4 text-navy-700" />
              </div>
              <p className="text-3xl font-bold text-navy-900">{snapshot.kpis.activeProjects}</p>
              <p className="text-[11px] text-slate-500">
                {snapshot.kpis.averageProjectProgressPct !== null
                  ? `Avg progress: ${snapshot.kpis.averageProjectProgressPct}% (${snapshot.kpis.projectsWithSummary} summaries)`
                  : 'No authoritative progress summaries'}
              </p>
            </div>

            <div className="portal-card p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold uppercase">
                <span>Tasks ({snapshot.completeness.tasks})</span>
                <CheckCircle2 className="h-4 w-4 text-navy-700" />
              </div>
              <p className="text-3xl font-bold text-navy-900">{snapshot.kpis.tasksInScope}</p>
              <p className="text-[11px] text-rose-700 font-medium">
                {snapshot.kpis.overdueTasksInScope} overdue in scope
              </p>
            </div>

            <div className="portal-card p-5 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold uppercase">
                <span>Meetings ({snapshot.completeness.meetings})</span>
                <CalendarDays className="h-4 w-4 text-navy-700" />
              </div>
              <p className="text-3xl font-bold text-navy-900">{snapshot.kpis.meetingsInScope}</p>
              <p className="text-[11px] text-slate-500">
                {snapshot.kpis.finalizedAttendanceMeetings} finalized • {snapshot.kpis.proposalsAwaitingApproval} proposal(s) • {snapshot.kpis.minutesAwaitingApproval} minutes pending
              </p>
            </div>
          </div>
        );

      case 'attention_centre':
        return (
          <div key={id} className="portal-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-amber-700" />
                  Attention Required Centre ({snapshot.attentionQueue.length})
                </h2>
                <p className="text-xs text-slate-600">
                  Deduplicated queue of projects, blockers, overdue tasks, reviews, proposals, minutes, resolutions, and institutional warnings.
                </p>
              </div>
            </div>
            {snapshot.attentionQueue.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No items currently require attention in your scope.</p>
            ) : (
              <div className="divide-y divide-beige-100 max-h-80 overflow-y-auto text-xs">
                {snapshot.attentionQueue.slice(0, 20).map((item) => (
                  <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            item.severity === 'critical'
                              ? 'bg-rose-100 text-rose-900'
                              : item.severity === 'warning'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-navy-50 text-navy-800'
                          }`}
                        >
                          {item.severity}
                        </span>
                        <span className="font-bold text-navy-900">{item.title}</span>
                      </div>
                      <p className="text-slate-600">{item.reason}</p>
                      <p className="text-[11px] text-slate-500">
                        Responsible: {item.responsibleLabel}
                        {item.deadline ? ` • Due: ${formatDateInTimezone(item.deadline, timeZone)}` : ''}
                        {' • '}Action: {item.recommendedAction}
                      </p>
                    </div>
                    <Link to={item.route} className="btn-secondary text-[11px] shrink-0 self-start sm:self-center">
                      Open
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'quick_actions':
        return (
          <div key={id} className="portal-card p-5 space-y-3">
            <h2 className="font-serif text-lg font-bold text-navy-900">Leadership Quick Actions</h2>
            <div className="flex flex-wrap gap-2 text-xs">
              {lCfg.enabledQuickActions.includes('create_project') && hasPermission('projects.manage') && (
                <Link to="/projects" className="btn-secondary"><Plus className="h-3.5 w-3.5" />Create Project</Link>
              )}
              {lCfg.enabledQuickActions.includes('assign_task') && hasPermission('tasks.manage') && (
                <Link to="/tasks" className="btn-secondary"><CheckCircle2 className="h-3.5 w-3.5" />Assign Task</Link>
              )}
              {lCfg.enabledQuickActions.includes('schedule_meeting') && (hasPermission('meetings.schedule') || hasPermission('meetings.propose')) && (
                <Link to="/meetings" className="btn-secondary"><Gavel className="h-3.5 w-3.5" />Schedule Meeting</Link>
              )}
              {lCfg.enabledQuickActions.includes('create_event') && hasPermission('events.manage') && (
                <Link to="/events" className="btn-secondary"><CalendarDays className="h-3.5 w-3.5" />Create Event</Link>
              )}
              {lCfg.enabledQuickActions.includes('publish_announcement') && hasPermission('announcements.manage') && (
                <Link to="/announcements" className="btn-secondary"><Megaphone className="h-3.5 w-3.5" />Publish Announcement</Link>
              )}
              {lCfg.enabledQuickActions.includes('review_submissions') && (
                <Link to="/reviews" className="btn-secondary"><ClipboardCheck className="h-3.5 w-3.5" />Review Submissions</Link>
              )}
              {lCfg.enabledQuickActions.includes('send_reminder') && canSendReminders && (
                <button
                  type="button"
                  onClick={() => {
                    setReminderMsg(null);
                    setReminderOpen(true);
                  }}
                  className="btn-primary"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Send Follow-up Reminder
                </button>
              )}
            </div>
          </div>
        );

      case 'project_health':
        return (
          <div key={id} className="portal-card p-6 space-y-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">Project Health Monitoring</h2>
              <p className="text-xs text-slate-600">
                Transparent rule-based classifications using configured thresholds. No fabricated predictive completion dates.
              </p>
            </div>
            {snapshot.projectHealthRows.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No projects in current scope.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-beige-200 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Project</th>
                      <th className="py-2 pr-3">Health</th>
                      <th className="py-2 pr-3">Progress</th>
                      <th className="py-2 pr-3">Blocked / Overdue / Reviews</th>
                      <th className="py-2 pr-3">Next Milestone</th>
                      <th className="py-2">Reasons</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-beige-100">
                    {snapshot.projectHealthRows.map((row) => (
                      <tr key={row.projectId}>
                        <td className="py-2.5 pr-3 font-bold text-navy-900">
                          <Link to={`/projects/${row.projectId}`} className="hover:underline">
                            {row.title}
                          </Link>
                          <p className="text-[10px] font-normal text-slate-500">
                            {row.coordinatorNames.join(', ') || 'No coordinator'}
                          </p>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${HEALTH_TONE[row.health]}`}>
                            {row.health.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 pr-3">
                          {row.overallProgressPct === null
                            ? 'Insufficient data'
                            : `${row.overallProgressPct}% (${row.requiredTasksCompleted}/${row.requiredTasksTotal})`}
                        </td>
                        <td className="py-2.5 pr-3">
                          {row.blockedTasks} blk • {row.overdueResponsibilities} ovd • {row.pendingReviews} rev
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {row.nextMilestoneTitle ? `${row.nextMilestoneTitle}` : '—'}
                        </td>
                        <td className="py-2.5 text-slate-600 max-w-xs">{row.reasons.join(' ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );

      case 'team_workload':
        return (
          <div key={id} className="portal-card p-6 space-y-5">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">Team &amp; Member Workload</h2>
              <p className="text-xs text-slate-600">
                Neutral operational workload distribution separating active work from items waiting on reviewers. Not a performance ranking.
              </p>
            </div>
            {snapshot.teamWorkloadRows.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-beige-200 text-[10px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Team</th>
                      <th className="py-2 pr-3">Leader</th>
                      <th className="py-2 pr-3">Members</th>
                      <th className="py-2 pr-3">Assigned / Done</th>
                      <th className="py-2 pr-3">Overdue / Blocked</th>
                      <th className="py-2">Pending Reviews / Upcoming</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-beige-100">
                    {snapshot.teamWorkloadRows.map((t) => (
                      <tr key={t.teamId}>
                        <td className="py-2 pr-3 font-bold text-navy-900">{t.teamName}</td>
                        <td className="py-2 pr-3">{t.leaderName}</td>
                        <td className="py-2 pr-3">{t.activeMembers}</td>
                        <td className="py-2 pr-3">{t.assignedTasks} / {t.completedTasks}</td>
                        <td className="py-2 pr-3">{t.overdueTasks} / {t.blockedAssignments}</td>
                        <td className="py-2">{t.pendingReviews} / {t.upcomingResponsibilities}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {lCfg.enabledCharts.teamWorkload && snapshot.memberWorkloadRows.length > 0 && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={snapshot.memberWorkloadRows.slice(0, 10)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5dfd3" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="activeAssignments" name="Active" fill="#0f2942" stackId="a" />
                    <Bar dataKey="waitingOnReviewer" name="Waiting on Reviewer" fill="#b45309" stackId="a" />
                    <Bar dataKey="blockedAssignments" name="Blocked" fill="#be123c" stackId="a" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            {snapshot.memberWorkloadRows.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                {snapshot.memberWorkloadRows.slice(0, 12).map((m) => (
                  <div key={m.uid} className="rounded-xl border border-beige-200 bg-beige-50/60 p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-navy-900 truncate">{m.name}</p>
                      <p className="text-[11px] text-slate-600">
                        {m.activeAssignments} active • {m.waitingOnReviewer} waiting • {m.blockedAssignments} blocked
                      </p>
                    </div>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${WORKLOAD_TONE[m.workloadLevel]}`}>
                      {m.workloadLevel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );

      case 'review_bottlenecks':
        return (
          <div key={id} className="portal-card p-6 space-y-4">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                <Clock className="h-5 w-5 text-navy-700" />
                Review Bottlenecks &amp; Turnaround
              </h2>
              <p className="text-xs text-slate-600">
                Uses authoritative submission and review timestamps. Missing historical data is reported explicitly rather than zero.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="text-xl font-bold text-navy-900">{snapshot.reviewBottlenecks.pendingReviews}</p>
                <p className="text-[11px] text-slate-600">Pending Reviews</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="text-xl font-bold text-amber-800">{snapshot.reviewBottlenecks.delayedReviews}</p>
                <p className="text-[11px] text-slate-600">Delayed (&ge;{lCfg.reviewEscalationThresholds.delayedReviewHours}h)</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="text-xl font-bold text-navy-900">{snapshot.reviewBottlenecks.resubmittedCount}</p>
                <p className="text-[11px] text-slate-600">Resubmitted Work</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="text-xl font-bold text-navy-900">{snapshot.reviewBottlenecks.outstandingRevisionRequests}</p>
                <p className="text-[11px] text-slate-600">Revision Requests</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="text-lg font-bold text-navy-900">
                  {snapshot.reviewBottlenecks.averageTurnaroundHours === null
                    ? 'Insufficient data'
                    : `${snapshot.reviewBottlenecks.averageTurnaroundHours}h`}
                </p>
                <p className="text-[11px] text-slate-600">Avg Turnaround (n={snapshot.reviewBottlenecks.turnaroundSampleSize})</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="text-lg font-bold text-navy-900">
                  {snapshot.reviewBottlenecks.medianTurnaroundHours === null
                    ? 'Insufficient data'
                    : `${snapshot.reviewBottlenecks.medianTurnaroundHours}h`}
                </p>
                <p className="text-[11px] text-slate-600">Median Turnaround (n={snapshot.reviewBottlenecks.turnaroundSampleSize})</p>
              </div>
            </div>
            {snapshot.reviewBottlenecks.reviewerQueue.length > 0 && (
              <div className="flex flex-wrap gap-2 text-xs">
                {snapshot.reviewBottlenecks.reviewerQueue.map((r) => (
                  <span
                    key={r.uid}
                    className={`rounded-full border px-3 py-1 font-semibold ${
                      r.isHighQueue
                        ? 'border-rose-300 bg-rose-50 text-rose-900'
                        : 'border-beige-300 bg-beige-50 text-navy-900'
                    }`}
                  >
                    {r.name}: {r.pendingCount} pending
                  </span>
                ))}
              </div>
            )}
          </div>
        );

      case 'meeting_analytics':
        return (
          <div key={id} className="portal-card p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-bold text-navy-900">
                  Meeting Attendance Funnel (On-Demand Authoritative Fetch)
                </h2>
                <p className="text-xs text-slate-600">
                  Explicitly distinguishes Invited, RSVP Confirmed, Verified Present, Late, Excused, and Absent using cursor-paginated fetches (zero background listeners).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Select meeting for attendance funnel"
                  value={activeMeetingId}
                  onChange={(e) => {
                    setSelectedMeetingId(e.target.value);
                    setFunnel(null);
                  }}
                  className="input-field text-xs max-w-xs"
                >
                  {filteredMeetings.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.referenceNumber} — {m.title} ({m.attendanceStatus})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!activeMeetingId || !canLoadAttendanceFunnel || funnelLoading}
                  onClick={() => void handleLoadFunnel()}
                  className="btn-primary text-xs disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${funnelLoading ? 'animate-spin' : ''}`} />
                  Load Attendance Funnel
                </button>
              </div>
            </div>

            {!canLoadAttendanceFunnel && (
              <p className="text-xs text-amber-800">
                Loading full meeting attendance funnels requires <code>meetings.attendance</code> or <code>meetings.manage</code> permission.
              </p>
            )}
            {funnelError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                {funnelError}
              </div>
            )}
            {funnel ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold text-navy-900">{funnel.meetingRef}</span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                      funnel.isAuthoritativeFinalized
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-amber-300 bg-amber-50 text-amber-900'
                    }`}
                  >
                    {funnel.isAuthoritativeFinalized ? 'Authoritative Finalized Attendance' : 'Unfinalized / In Progress'}
                  </span>
                  {funnel.unverifiedPending > 0 && (
                    <span className="rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-slate-700">
                      {funnel.unverifiedPending} pending verification (excluded from Verified Present)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                  {funnelChartData.map((row) => (
                    <div key={row.stage} className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 text-center">
                      <p className="text-xl font-bold text-navy-900">{row.count}</p>
                      <p className="text-[11px] font-semibold text-slate-600">{row.stage}</p>
                    </div>
                  ))}
                </div>

                {lCfg.enabledCharts.attendanceFunnel && (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={funnelChartData} margin={{ top: 10, right: 16, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5dfd3" />
                        <XAxis dataKey="stage" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                          {funnelChartData.map((entry, idx) => (
                            <Cell key={entry.stage} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-beige-300 p-6 text-center text-xs text-slate-500">
                Select a meeting and click <strong>Load Attendance Funnel</strong> to fetch complete paginated RSVP and attendance records on demand.
              </div>
            )}
          </div>
        );

      case 'trends_credits':
        return (
          <div key={id} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {lCfg.enabledCharts.projectStatus && (
              <div className="portal-card p-6 space-y-3">
                <h2 className="font-serif text-xl font-bold text-navy-900">Project Status Breakdown</h2>
                {snapshot.projectStatusBreakdown.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">No projects in current scope.</p>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={snapshot.projectStatusBreakdown}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5dfd3" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" fill="#0f2942" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}
            {accessScope === 'society_wide' && lCfg.enabledCharts.creditsBySource && (
              <div className="portal-card p-6 space-y-3">
                <h2 className="font-serif text-xl font-bold text-navy-900">Credits Awarded by Source</h2>
                {snapshot.creditBySource.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">No credit transactions in current scope.</p>
                ) : (
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={snapshot.creditBySource}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e5dfd3" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="totalCredits" fill="#0f766e" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            )}
            {lCfg.enabledCharts.completionTrends && snapshot.trends.length > 0 && (
              <div className="portal-card p-6 space-y-3 lg:col-span-2">
                <h2 className="font-serif text-xl font-bold text-navy-900">Operational Activity Trends (Authoritative Dates)</h2>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={snapshot.trends}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5dfd3" />
                      <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="completedTasks" name="Completed Tasks" fill="#0f2942" />
                      <Bar dataKey="meetingsCompleted" name="Completed Meetings" fill="#0f766e" />
                      <Bar dataKey="resolutionsCompleted" name="Implemented Resolutions" fill="#b45309" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        );

      case 'continuity_signals':
        if (accessScope !== 'society_wide') return null;
        return (
          <div key={id} className="portal-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-xl font-bold text-navy-900">Governance, Room &amp; Continuity Signals</h2>
              <Link to="/admin/system" className="btn-secondary text-xs">Open System &amp; Recovery</Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="font-semibold uppercase text-slate-500">Active Session</p>
                <p className="text-sm font-bold text-navy-900 mt-1">{snapshot.continuitySignals.activeSessionLabel}</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="font-semibold uppercase text-slate-500">Open Resolutions / Actions</p>
                <p className="text-sm font-bold text-navy-900 mt-1">
                  {snapshot.kpis.openResolutions} open • {snapshot.kpis.overdueActionItems} overdue
                </p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="font-semibold uppercase text-slate-500">Confirmed Room Slots</p>
                <p className="text-sm font-bold text-navy-900 mt-1">{snapshot.kpis.confirmedRoomSlots} reserved slots</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                <p className="font-semibold uppercase text-slate-500">Latest Backup (13-Category)</p>
                <p className="text-sm font-bold text-navy-900 mt-1">
                  {snapshot.continuitySignals.latestBackupAt
                    ? formatDateInTimezone(snapshot.continuitySignals.latestBackupAt, timeZone)
                    : 'No backup recorded'}
                </p>
              </div>
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700 flex items-center gap-2">
            <span>Operational Intelligence &amp; Oversight</span>
            <span className="rounded-full bg-navy-100 px-2 py-0.5 text-[10px] text-navy-900">{scopeBadgeLabel}</span>
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900 flex items-center gap-2.5">
            <BarChart3 className="h-7 w-7 text-navy-800" />
            Leadership Dashboard
          </h1>
          <p className="text-sm text-slate-600">
            Read-only, pagination-honest operational metrics within your authorized scope. Does not grant <code>tasks.view_all</code>, private contact access, or personal reminder visibility.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleExportSummary} className="btn-secondary text-xs">
            <Download className="h-3.5 w-3.5" />
            Export Summary CSV
          </button>
          <Link to="/meetings" className="btn-primary text-xs">
            <Gavel className="h-3.5 w-3.5" />
            Open Meetings
          </Link>
        </div>
      </div>

      {/* Global Filters (Part H) */}
      <div className="portal-card p-4 flex flex-wrap items-center gap-2 text-xs">
        <Filter className="h-4 w-4 text-navy-700 shrink-0" />
        <select
          aria-label="Reporting period"
          value={period}
          onChange={(e) => setPeriod(e.target.value as LeadershipReportingPeriod)}
          className="input-field w-40"
        >
          {(Object.keys(PERIOD_LABELS) as LeadershipReportingPeriod[]).map((k) => (
            <option key={k} value={k}>{PERIOD_LABELS[k]}</option>
          ))}
        </select>
        {period === 'custom' && (
          <>
            <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="input-field w-36" />
            <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="input-field w-36" />
          </>
        )}
        <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="input-field w-44">
          <option value="all">All Projects in Scope</option>
          {scopeBaseProjects.map((p) => (
            <option key={p.id} value={p.id}>{p.title}</option>
          ))}
        </select>
        <select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="input-field w-40">
          <option value="all">All Teams in Scope</option>
          {scopeBaseTeams.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
        {accessScope === 'society_wide' && (
          <select value={memberFilter} onChange={(e) => setMemberFilter(e.target.value)} className="input-field w-44">
            <option value="all">All Members</option>
            {members.filter((m) => m.status === 'active').map((m) => (
              <option key={m.uid} value={m.uid}>{m.name}</option>
            ))}
          </select>
        )}
        <button
          type="button"
          onClick={() => {
            setPeriod(lCfg.defaultPeriod);
            setCustomStart('');
            setCustomEnd('');
            setProjectFilter('all');
            setTeamFilter('all');
            setMemberFilter('all');
          }}
          className="btn-secondary text-[11px]"
        >
          Reset
        </button>
      </div>

      {/* Pagination & Scope Honesty Banners */}
      <div className="space-y-2">
        {snapshot.completeness.meetings === 'partial' && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Partial Meetings Dataset:</strong> Showing {meetingsMeta.loadedCount} loaded meetings. Do not treat these counts as complete society-wide totals.
            </span>
          </div>
        )}
        {!canViewAllTasks && (
          <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3 text-xs text-navy-900 flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-navy-700 shrink-0 mt-0.5" />
            <span>
              <strong>Scoped Task Metrics:</strong> Because <code>tasks.view_all</code> is not granted, task KPIs reflect only tasks inside your authorized scope.
            </span>
          </div>
        )}
      </div>

      {orderedSections.map((section) => renderSection(section.id))}

      {/* Follow-Up Reminder Modal (Part G) */}
      {reminderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4">
          <div className="portal-card w-full max-w-lg p-6 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-serif text-xl font-bold text-navy-900">Send Follow-up Reminder</h3>
              <button type="button" onClick={() => setReminderOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-beige-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-slate-600">
              Select up to 25 authorized members (cooldown: {lCfg.reminderCooldownMinutes} min per recipient set). Unrestricted broadcasting is disabled.
            </p>
            <div className="max-h-36 overflow-y-auto border border-beige-200 rounded-xl p-2 space-y-1">
              {snapshot.memberWorkloadRows.map((m) => (
                <label key={m.uid} className="flex items-center gap-2 px-1 py-0.5">
                  <input
                    type="checkbox"
                    checked={reminderRecipients.includes(m.uid)}
                    onChange={(e) =>
                      setReminderRecipients((prev) =>
                        e.target.checked ? [...prev, m.uid].slice(0, 25) : prev.filter((id) => id !== m.uid),
                      )
                    }
                  />
                  <span>{m.name} ({m.activeAssignments} active)</span>
                </label>
              ))}
            </div>
            <input
              value={reminderTitle}
              onChange={(e) => setReminderTitle(e.target.value)}
              placeholder="Reminder title"
              className="input-field"
            />
            <textarea
              rows={3}
              value={reminderBody}
              onChange={(e) => setReminderBody(e.target.value)}
              placeholder="Concise operational follow-up note..."
              className="input-field"
            />
            {reminderMsg && (
              <div className={`rounded-lg p-2 ${reminderMsg.type === 'ok' ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900'}`}>
                {reminderMsg.text}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReminderOpen(false)} className="btn-secondary">Close</button>
              <button
                type="button"
                disabled={reminderBusy || reminderRecipients.length === 0 || !reminderBody.trim()}
                onClick={() => void handleSendReminder()}
                className="btn-primary disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                Send to {reminderRecipients.length} Recipient(s)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
