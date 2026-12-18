import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Download,
  FolderKanban,
  Gavel,
  Lock,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { fetchAllMeetingAttendance, fetchAllMeetingRsvps } from '@/services/db/meetings.repo';
import {
  buildLeadershipSummaryCsv,
  computeLeadershipAnalytics,
  computeMeetingAttendanceFunnel,
  type MeetingAttendanceFunnel,
} from '@/utils/leadershipAnalytics';
import { formatDateInTimezone, resolveOperationalTimezone } from '@/utils/deadlineEngine';
import { formatFriendlyError } from '@/utils/errorMessages';

const CHART_COLORS = ['#0f2942', '#1d4e89', '#0f766e', '#b45309', '#6d28d9', '#be123c'];

export const LeadershipDashboardPage: React.FC = () => {
  const { gateState, effectiveRole } = useAuth();
  const { config, hasUnpublishedChanges } = useConfiguration();
  const {
    members,
    enrollmentRequests,
    scopedProjects,
    scopedTasks,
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

  const timeZone = resolveOperationalTimezone(config.dashboardPreferences?.operationalTimezone);
  const canViewLeadership =
    hasPermission('leadership.view') || effectiveRole === 'super_admin' || effectiveRole === 'secretary';
  const canViewAllTasks = hasPermission('tasks.view_all');
  const canApproveMembership = hasPermission('membership.approve');
  const canReadExecutiveMeetings = effectiveRole === 'super_admin' || effectiveRole === 'secretary';
  const canLoadAttendanceFunnel =
    hasPermission('meetings.attendance') ||
    hasPermission('meetings.manage') ||
    effectiveRole === 'super_admin' ||
    effectiveRole === 'secretary';

  const [selectedMeetingId, setSelectedMeetingId] = useState<string>('');
  const [funnel, setFunnel] = useState<MeetingAttendanceFunnel | null>(null);
  const [funnelLoading, setFunnelLoading] = useState(false);
  const [funnelError, setFunnelError] = useState<string | null>(null);

  const visibleMeetings = useMemo(
    () =>
      canReadExecutiveMeetings
        ? meetings
        : meetings.filter((m) => m.visibility !== 'executive_only'),
    [meetings, canReadExecutiveMeetings],
  );

  const activeMeetingId =
    selectedMeetingId && visibleMeetings.some((m) => m.id === selectedMeetingId)
      ? selectedMeetingId
      : visibleMeetings.find((m) => m.attendanceStatus === 'finalized')?.id ||
        visibleMeetings[0]?.id ||
        '';

  const snapshot = useMemo(
    () =>
      computeLeadershipAnalytics({
        members,
        enrollmentRequests,
        projects: scopedProjects,
        tasks: scopedTasks,
        meetings: visibleMeetings,
        meetingsHasMore: meetingsMeta.hasMore,
        meetingResolutions,
        meetingActionItems,
        roomBookings,
        creditTransactions: scopedCreditTransactions,
        backupRecords,
        activeSession,
        canViewAllTasks,
        canReadExecutiveMeetings,
        canApproveMembership,
        hasUnpublishedConfigDraft: hasUnpublishedChanges,
        hasUnpublishedWebsiteDraft: Boolean(websiteDraft && websiteDraft.draftRevision > 0),
      }),
    [
      members,
      enrollmentRequests,
      scopedProjects,
      scopedTasks,
      visibleMeetings,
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
    ],
  );

  const handleLoadFunnel = async () => {
    const mtg = visibleMeetings.find((m) => m.id === activeMeetingId);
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

  if (!canViewLeadership) {
    return (
      <div className="portal-card p-8 max-w-2xl mx-auto text-center space-y-3">
        <Lock className="h-8 w-8 mx-auto text-navy-800" />
        <h1 className="font-serif text-2xl font-bold text-navy-900">
          Leadership Intelligence Restricted
        </h1>
        <p className="text-sm text-slate-600">
          This dashboard requires the <code>leadership.view</code> permission (or Secretary / Super Admin authority).
        </p>
        <Link to="/" className="btn-secondary inline-flex items-center gap-1.5 text-xs">
          Return to Dashboard
        </Link>
      </div>
    );
  }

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700">
            Operational Intelligence &amp; Oversight
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900 flex items-center gap-2.5">
            <BarChart3 className="h-7 w-7 text-navy-800" />
            Leadership Dashboard
          </h1>
          <p className="text-sm text-slate-600">
            Read-only, pagination-honest society metrics derived from your authorized scope. Does not grant <code>tasks.view_all</code>, private contact access, or personal reminder visibility.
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

      {/* Pagination & Scope Honesty Banners */}
      <div className="space-y-2">
        {snapshot.completeness.meetings === 'partial' && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Partial Meetings Dataset:</strong> Showing {meetingsMeta.loadedCount} loaded meetings (page limit reached). Do not treat these counts as complete society-wide totals.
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

      {/* Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="portal-card p-5 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold uppercase">
            <span>Active Members</span>
            <Users className="h-4 w-4 text-navy-700" />
          </div>
          <p className="text-3xl font-bold text-navy-900">{snapshot.kpis.activeMembers}</p>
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
              : 'No authoritative progress summaries yet'}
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

      {/* Authoritative 6-State Meeting Attendance Funnel */}
      <div className="portal-card p-6 space-y-4">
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
              {visibleMeetings.map((m) => (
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
                {funnel.isAuthoritativeFinalized
                  ? 'Authoritative Finalized Attendance'
                  : 'Unfinalized / In Progress'}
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
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-beige-300 p-6 text-center text-xs text-slate-500">
            Select a meeting and click <strong>Load Attendance Funnel</strong> to fetch complete paginated RSVP and attendance records on demand.
          </div>
        )}
      </div>

      {/* Project Status & Credit Breakdown Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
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
      </div>

      {/* Governance & Continuity Signals */}
      <div className="portal-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Governance, Room &amp; Continuity Signals
          </h2>
          <Link to="/admin/system" className="btn-secondary text-xs">
            Open System &amp; Recovery
          </Link>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
            <p className="font-semibold uppercase text-slate-500">Active Session</p>
            <p className="text-sm font-bold text-navy-900 mt-1">
              {snapshot.continuitySignals.activeSessionLabel}
            </p>
          </div>
          <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
            <p className="font-semibold uppercase text-slate-500">Open Resolutions / Actions</p>
            <p className="text-sm font-bold text-navy-900 mt-1">
              {snapshot.kpis.openResolutions} open • {snapshot.kpis.overdueActionItems} overdue
            </p>
          </div>
          <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3">
            <p className="font-semibold uppercase text-slate-500">Confirmed Room Slots</p>
            <p className="text-sm font-bold text-navy-900 mt-1">
              {snapshot.kpis.confirmedRoomSlots} reserved slots
            </p>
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
        {(snapshot.continuitySignals.hasUnpublishedConfigDraft ||
          snapshot.continuitySignals.hasUnpublishedWebsiteDraft) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Unpublished drafts detected:{' '}
            {snapshot.continuitySignals.hasUnpublishedConfigDraft ? 'Portal Configuration ' : ''}
            {snapshot.continuitySignals.hasUnpublishedWebsiteDraft ? 'Website CMS' : ''}
          </div>
        )}
      </div>
    </div>
  );
};
