import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Megaphone,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '@/contexts/AuthContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { isTaskOverdueForMember } from '@/services/db/tasks.repo';
import { computeSessionLeaderboard } from '@/services/db/sessions.repo';
import { formatAuditLogEntry } from '@/utils/auditFormatter';
import {
  EventStatusBadge,
  MemberAvatar,
  PriorityBadge,
  RoleBadge,
  StatCard,
  TaskStatusBadge,
} from '@/components/ui/Badges';

const CHART_COLORS = ['#1B365D', '#395F95', '#BC9E6F', '#059669', '#D97706', '#DC2626'];

function shortContributorLabel(fullName: string): string {
  const cleaned = fullName.replace(/^(Dr\.|Prof\.|Mr\.|Ms\.|Mrs\.)\s+/i, '').trim();
  if (cleaned.length <= 14) return cleaned;
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}. ${parts.slice(1).join(' ')}`.slice(0, 14);
  }
  return cleaned.slice(0, 14);
}

export const DashboardOverviewPage: React.FC = () => {
  const { profile, effectiveRole } = useAuth();
  const {
    members,
    scopedEvents: events,
    scopedTasks: tasks,
    submissions,
    scopedCreditTransactions: creditTransactions,
    scopedAnnouncements: announcements,
    auditLogs,
    selectedSession,
    selectedSessionId,
    legacyBaselineSessionId,
  } = usePortalData();

  const uid = profile?.uid || '';

  const myTasks = useMemo(
    () => tasks.filter((t) => t.assignedTo.includes(uid)),
    [tasks, uid],
  );

  const myOverdueCount = useMemo(
    () => myTasks.filter((t) => isTaskOverdueForMember(t, uid)).length,
    [myTasks, uid],
  );

  const pendingReviews = useMemo(
    () => submissions.filter((s) => s.status === 'submitted' || s.status === 'under_review'),
    [submissions],
  );

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );

  const ledgerVerifiedCredits = useMemo(
    () => creditTransactions.reduce((sum, tx) => sum + (tx.amount || 0), 0),
    [creditTransactions],
  );

  const lifetimeMembersCredits = useMemo(
    () => activeMembers.reduce((sum, m) => sum + (m.stats.totalCredits || 0), 0),
    [activeMembers],
  );

  const totalOverdueAssignments = useMemo(() => {
    let count = 0;
    for (const t of tasks) {
      for (const assigneeUid of t.assignedTo) {
        if (isTaskOverdueForMember(t, assigneeUid)) count += 1;
      }
    }
    return count;
  }, [tasks]);

  const taskStatusChartData = useMemo(() => {
    const counts: Record<string, number> = {
      Assigned: 0,
      'In Progress': 0,
      'In Review': 0,
      Approved: 0,
      Overdue: 0,
    };

    const sourceTasks = effectiveRole === 'member' ? myTasks : tasks;
    for (const t of sourceTasks) {
      const targetUids = effectiveRole === 'member' ? [uid] : t.assignedTo;
      for (const mUid of targetUids) {
        const st = t.assigneeStates[mUid]?.status || 'assigned';
        if (isTaskOverdueForMember(t, mUid)) {
          counts.Overdue += 1;
        } else if (st === 'approved') {
          counts.Approved += 1;
        } else if (st === 'submitted' || st === 'under_review') {
          counts['In Review'] += 1;
        } else if (st === 'in_progress') {
          counts['In Progress'] += 1;
        } else {
          counts.Assigned += 1;
        }
      }
    }

    return Object.entries(counts)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
  }, [effectiveRole, myTasks, tasks, uid]);

  const topContributorsChart = useMemo(() => {
    if (
      selectedSession?.status === 'archived' &&
      selectedSession.leaderboardSnapshot &&
      selectedSession.leaderboardSnapshot.length > 0
    ) {
      return selectedSession.leaderboardSnapshot.slice(0, 6).map((s) => ({
        name: shortContributorLabel(s.name),
        fullName: s.name,
        designation: s.designation,
        credits: s.sessionCredits,
        lifetimeCredits: s.lifetimeCredits,
      }));
    }

    if (selectedSessionId && selectedSessionId !== 'all') {
      return computeSessionLeaderboard({
        members,
        creditTransactions,
        tasks,
        sessionId: selectedSessionId,
        legacyBaselineSessionId,
      })
        .slice(0, 6)
        .map((s) => ({
          name: shortContributorLabel(s.name),
          fullName: s.name,
          designation: s.designation,
          credits: s.sessionCredits,
          lifetimeCredits: s.lifetimeCredits,
        }));
    }

    return [...activeMembers]
      .sort((a, b) => b.stats.totalCredits - a.stats.totalCredits)
      .slice(0, 6)
      .map((m) => ({
        name: shortContributorLabel(m.name),
        fullName: m.name,
        designation: m.designation,
        credits: m.stats.totalCredits,
        lifetimeCredits: m.stats.totalCredits,
      }));
  }, [
    selectedSession,
    selectedSessionId,
    members,
    activeMembers,
    creditTransactions,
    tasks,
    legacyBaselineSessionId,
  ]);

  const upcomingEvents = useMemo(
    () => events.filter((e) => e.status === 'upcoming' || e.status === 'ongoing').slice(0, 4),
    [events],
  );

  const recentAnnouncements = useMemo(() => announcements.slice(0, 4), [announcements]);

  return (
    <div className="space-y-8">
      {/* Welcome Masthead */}
      <div className="portal-card-warm p-6 sm:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <RoleBadge role={effectiveRole} />
            <span className="text-xs font-medium text-slate-600">
              {profile?.designation}
            </span>
          </div>
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-bold text-navy-900">
            Welcome back, {profile?.name}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            {effectiveRole === 'super_admin' &&
              'Full governance view across SAMPRITI members, editorial operations, verified credit ledger, and audit trails.'}
            {effectiveRole === 'secretary' &&
              'Operational command view for managing events, assigning tasks, reviewing member submissions, and publishing updates.'}
            {effectiveRole === 'member' &&
              'Your personalised SAMPRITI workspace for active assignments, verified contribution credits, events, and society milestones.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          {effectiveRole !== 'member' ? (
            <>
              <Link to="/tasks" className="btn-primary">
                <ClipboardCheck className="h-4 w-4" />
                Review Queue ({pendingReviews.length})
              </Link>
              <Link to="/events" className="btn-secondary">
                <CalendarDays className="h-4 w-4" />
                Manage Events
              </Link>
            </>
          ) : (
            <>
              <Link to="/tasks" className="btn-primary">
                <Clock className="h-4 w-4" />
                My Tasks ({myTasks.length})
              </Link>
              <Link to="/leaderboard" className="btn-secondary">
                <TrendingUp className="h-4 w-4" />
                Leaderboard
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Role-Specific KPI Cards */}
      {effectiveRole === 'super_admin' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <StatCard
            label="Active Members"
            value={activeMembers.length}
            sublabel={`${activeMembers.filter((m) => m.role === 'secretary').length} secretaries • ${members.length} directory records`}
            icon={<Users className="h-5 w-5" />}
            accent="navy"
          />
          <StatCard
            label="Pending Reviews"
            value={pendingReviews.length}
            sublabel="Awaiting approval or feedback"
            icon={<ClipboardCheck className="h-5 w-5" />}
            accent="amber"
          />
          <StatCard
            label="Overdue Assignments"
            value={totalOverdueAssignments}
            sublabel={selectedSession ? `In ${selectedSession.label}` : 'Across active tasks'}
            icon={<AlertTriangle className="h-5 w-5" />}
            accent="rose"
          />
          <StatCard
            label={selectedSessionId === 'all' ? 'Verified Society Credits' : `${selectedSession?.label || 'Session'} Credits`}
            value={ledgerVerifiedCredits}
            sublabel={`${creditTransactions.length} ledger entries (${lifetimeMembersCredits} lifetime)`}
            icon={<Award className="h-5 w-5" />}
            accent="beige"
          />
        </div>
      )}

      {effectiveRole === 'secretary' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <StatCard
            label="Active Tasks"
            value={tasks.length}
            sublabel="Society-wide assignments"
            icon={<ClipboardCheck className="h-5 w-5" />}
            accent="navy"
          />
          <StatCard
            label="Submissions to Review"
            value={pendingReviews.length}
            sublabel="Ready for verification"
            icon={<Clock className="h-5 w-5" />}
            accent="amber"
          />
          <StatCard
            label="Overdue Assignments"
            value={totalOverdueAssignments}
            sublabel="Require member follow-up"
            icon={<AlertTriangle className="h-5 w-5" />}
            accent="rose"
          />
          <StatCard
            label="Upcoming & Live Events"
            value={upcomingEvents.length}
            sublabel={`${events.length} total society events`}
            icon={<CalendarDays className="h-5 w-5" />}
            accent="emerald"
          />
        </div>
      )}

      {effectiveRole === 'member' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
          <StatCard
            label="Earned Credits"
            value={profile?.stats.totalCredits ?? 0}
            sublabel={`${profile?.achievements.length ?? 0} achievements unlocked`}
            icon={<Award className="h-5 w-5" />}
            accent="beige"
          />
          <StatCard
            label="Completed Tasks"
            value={profile?.stats.completedTasks ?? 0}
            sublabel={`${profile?.stats.completionRate ?? 0}% completion rate`}
            icon={<CheckCircle2 className="h-5 w-5" />}
            accent="emerald"
          />
          <StatCard
            label="Pending Tasks"
            value={profile?.stats.pendingTasks ?? 0}
            sublabel="In progress or assigned"
            icon={<Clock className="h-5 w-5" />}
            accent="navy"
          />
          <StatCard
            label="Overdue Tasks"
            value={myOverdueCount}
            sublabel={myOverdueCount > 0 ? 'Attention required' : 'All deadlines on track'}
            icon={<AlertTriangle className="h-5 w-5" />}
            accent={myOverdueCount > 0 ? 'rose' : 'emerald'}
          />
        </div>
      )}

      {/* Analytics Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="portal-card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Top Credit Contributors
              </h2>
              <p className="text-xs text-slate-500">Based on verified backend credit ledger</p>
            </div>
            <Link to="/leaderboard" className="text-xs font-semibold text-navy-700 hover:underline">
              Full Leaderboard
            </Link>
          </div>
          <div className="mt-4">
            {topContributorsChart.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={topContributorsChart} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE7D8" />
                    <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#1B365D' }} interval={0} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} allowDecimals={false} />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload[0]) return null;
                        const row = payload[0].payload as {
                          fullName: string;
                          designation: string;
                          credits: number;
                          lifetimeCredits: number;
                        };
                        return (
                          <div className="rounded-xl border border-beige-300 bg-white px-3 py-2 text-xs shadow-lg">
                            <p className="font-semibold text-navy-900">{row.fullName}</p>
                            <p className="text-[11px] text-slate-500">{row.designation}</p>
                            <p className="mt-1 font-mono font-bold text-navy-800">
                              {selectedSessionId === 'all' ? 'Lifetime' : 'Session'} Credits:{' '}
                              {row.credits}
                            </p>
                            {selectedSessionId !== 'all' && (
                              <p className="font-mono text-[11px] text-slate-600">
                                Lifetime Total: {row.lifetimeCredits}
                              </p>
                            )}
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="credits" fill="#1B365D" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-beige-200 bg-beige-50/70 px-4 py-6 text-center text-xs text-slate-500">
                Contributor rankings will appear once verified credits are recorded in this view.
              </div>
            )}
          </div>
        </div>

        <div className="portal-card p-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Task Workflow Distribution
              </h2>
              <p className="text-xs text-slate-500">
                {effectiveRole === 'member' ? 'Your assignment pipeline' : 'Society-wide assignment pipeline'}
              </p>
            </div>
            <Link to="/tasks" className="text-xs font-semibold text-navy-700 hover:underline">
              Open Tasks
            </Link>
          </div>
          <div className="mt-4">
            {taskStatusChartData.length > 0 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={taskStatusChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="45%"
                      outerRadius={74}
                    >
                      {taskStatusChartData.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value: unknown, name: unknown) => [
                        `${String(value)} assignments`,
                        String(name),
                      ]}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-beige-200 bg-beige-50/70 px-4 py-6 text-center text-xs text-slate-500">
                No tasks recorded in this academic session yet.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Role-Tailored Operational Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Column 1: My Tasks OR Pending Review Queue */}
        <div className="portal-card p-6 lg:col-span-2">
          {effectiveRole !== 'member' ? (
            <>
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-bold text-navy-900">
                  Submissions Awaiting Review
                </h2>
                <Link to="/tasks" className="text-xs font-semibold text-navy-700 hover:underline">
                  Manage All
                </Link>
              </div>
              <div className="mt-4 divide-y divide-beige-200">
                {pendingReviews.slice(0, 5).map((sub) => (
                  <div key={sub.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-navy-900 truncate">
                        {sub.taskTitle}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Submitted by <span className="font-medium text-navy-800">{sub.memberName}</span> •{' '}
                        {new Date(sub.submittedAt).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                    <TaskStatusBadge status={sub.status} />
                  </div>
                ))}
                {pendingReviews.length === 0 && (
                  <p className="py-6 text-sm text-slate-500">
                    All member submissions have been reviewed.
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-bold text-navy-900">
                  My Assigned Tasks
                </h2>
                <Link to="/tasks" className="text-xs font-semibold text-navy-700 hover:underline">
                  View Workspace
                </Link>
              </div>
              <div className="mt-4 divide-y divide-beige-200">
                {myTasks.slice(0, 5).map((task) => {
                  const st = task.assigneeStates[uid]?.status || 'assigned';
                  const overdue = isTaskOverdueForMember(task, uid);
                  return (
                    <div key={task.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <PriorityBadge priority={task.priority} />
                          {task.teamName && (
                            <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[10px] font-semibold text-beige-100">
                              {task.teamName}
                            </span>
                          )}
                          {task.leaderUid === uid && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                              Team Leader
                            </span>
                          )}
                          <p className="font-semibold text-sm text-navy-900 truncate">
                            {task.title}
                          </p>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          Due {new Date(task.deadline).toLocaleDateString('en-IN')} •{' '}
                          {task.creditValue} credits
                        </p>
                      </div>
                      <TaskStatusBadge status={st} overdue={overdue} />
                    </div>
                  );
                })}
                {myTasks.length === 0 && (
                  <p className="py-6 text-sm text-slate-500">
                    No tasks are currently assigned to you.
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        {/* Column 2: Upcoming Events & Announcements */}
        <div className="space-y-6">
          <div className="portal-card p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold text-navy-900">Upcoming Events</h2>
              <Link to="/events" className="text-xs font-semibold text-navy-700 hover:underline">
                All Events
              </Link>
            </div>
            <div className="mt-4 space-y-3">
              {upcomingEvents.map((ev) => (
                <div key={ev.id} className="rounded-xl border border-beige-200 bg-beige-50 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-sm text-navy-900 truncate">{ev.title}</p>
                    <EventStatusBadge status={ev.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {ev.venue} • {new Date(ev.startAt).toLocaleDateString('en-IN')}
                  </p>
                </div>
              ))}
              {upcomingEvents.length === 0 && (
                <p className="text-sm text-slate-500">No upcoming events scheduled.</p>
              )}
            </div>
          </div>

          <div className="portal-card p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-navy-700" />
                Announcements
              </h2>
              <Link
                to="/announcements"
                className="text-xs font-semibold text-navy-700 hover:underline"
              >
                View All
              </Link>
            </div>
            <div className="mt-4 space-y-3">
              {recentAnnouncements.map((a) => (
                <div key={a.id} className="border-l-2 border-navy-700 pl-3">
                  <p className="text-sm font-semibold text-navy-900">{a.title}</p>
                  <p className="text-xs text-slate-600 line-clamp-2 mt-0.5">{a.body}</p>
                </div>
              ))}
              {recentAnnouncements.length === 0 && (
                <p className="text-sm text-slate-500">No announcements posted yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Super Admin Audit Preview */}
      {effectiveRole === 'super_admin' && (
        <div className="portal-card p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-navy-800" />
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Recent Administrative Audit Trail
              </h2>
            </div>
            <Link to="/admin/system" className="text-xs font-semibold text-navy-700 hover:underline">
              Open System &amp; Recovery
            </Link>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-beige-200 text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 pr-4">Timestamp</th>
                  <th className="py-2.5 pr-4">Actor</th>
                  <th className="py-2.5 pr-4">Activity</th>
                  <th className="py-2.5">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige-100">
                {auditLogs.slice(0, 6).map((log) => {
                  const formatted = formatAuditLogEntry(log);
                  return (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-4 font-mono text-slate-600">
                        {new Date(log.createdAt).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-navy-900">
                        <div className="flex items-center gap-2">
                          <MemberAvatar name={log.actorEmail || log.actorUid} size="sm" />
                          <span>{log.actorEmail || log.actorUid}</span>
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-navy-800">{formatted.headline}</td>
                      <td className="py-2.5 font-mono text-slate-500">
                        {log.targetType}:{log.targetId}
                      </td>
                    </tr>
                  );
                })}
                {auditLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-4 text-slate-500">
                      No audit events recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
