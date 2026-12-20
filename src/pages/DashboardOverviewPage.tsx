import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  Briefcase,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Crown,
  FolderKanban,
  ListChecks,
  Megaphone,
  PlusCircle,
  Settings,
  ShieldCheck,
  Sparkles,
  SunMedium,
  Users,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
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
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import { computeProjectProgress } from '@/services/db/projects.repo';
import { deriveMeetingCalendarItems } from '@/utils/meetingEngine';
import {
  computeSessionLeaderboard,
} from '@/services/db/sessions.repo';
import { buildPersonalizedActivityFeed } from '@/utils/notificationEngine';
import { computeMemberTaskMetrics, isTaskOverdueForMember } from '@/services/db/tasks.repo';
import { formatAuditLogEntry } from '@/utils/auditFormatter';
import {
  formatDateInTimezone,
  getTimeAppropriateGreeting,
  resolveOperationalTimezone,
} from '@/utils/deadlineEngine';
import {
  buildMyDayFeed,
  computePersonalWorkspaceStats,
  deriveMemberProjectResponsibility,
  getPendingReviewSubmissionsForCaller,
  hasAnyReviewResponsibility,
  isProjectActiveForDashboard,
  resolvePreferredDisplayName,
  type MyDayCategory,
} from '@/utils/workspaceHelpers';
import {
  DEFAULT_CALENDAR_CONFIG,
  DEFAULT_DASHBOARD_PREFERENCES,
} from '@/config/defaultPortalConfig';
import {
  deriveUnifiedCalendarItems,
  getDateKeyInTimezone,
  shiftDateKeyDays,
} from '@/utils/calendarEngine';
import { backendApi } from '@/services/functions/backendApi';
import { ProjectStatusBadge } from '@/components/projects/ProjectWorkspaceTabs';
import {
  EventStatusBadge,
  MemberAvatar,
  PriorityBadge,
  RoleBadge,
  StatCard,
} from '@/components/ui/Badges';
import type { DashboardSectionKey, ProjectMilestone } from '@/types/domain';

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
  const { config } = useConfiguration();
  const {
    members,
    scopedEvents: events,
    scopedTasks: tasks,
    tasksLoading,
    scopedProjects: projects,
    submissions,
    scopedCreditTransactions: creditTransactions,
    scopedAnnouncements: announcements,
    announcementAcknowledgements,
    visibleMilestones,
    publications,
    sessions,
    teams,
    calendarEvents,
    personalReminders,
    meetings,
    myPermissions,
    auditLogs,
    selectedSession,
    selectedSessionId,
    activeSession,
    legacyBaselineSessionId,
    hasPermission,
  } = usePortalData();

  const uid = profile?.uid || '';
  const dashPrefs = useMemo(
    () => ({
      ...DEFAULT_DASHBOARD_PREFERENCES,
      ...(config.dashboardPreferences || {}),
      visibleSections: {
        ...DEFAULT_DASHBOARD_PREFERENCES.visibleSections,
        ...(config.dashboardPreferences?.visibleSections || {}),
      },
      quickActions: {
        ...DEFAULT_DASHBOARD_PREFERENCES.quickActions,
        ...(config.dashboardPreferences?.quickActions || {}),
      },
    }),
    [config.dashboardPreferences],
  );
  const timeZone = resolveOperationalTimezone(dashPrefs.operationalTimezone);

  const [dashboardTab, setDashboardTab] = useState<'daily' | 'society'>(
    () => profile?.workspacePrefs?.preferredDashboardTab || 'daily',
  );
  const [myDayFilter, setMyDayFilter] = useState<'all' | 'tasks' | 'reviews' | 'events'>('all');
  const [activeMilestonesByProject, setActiveMilestonesByProject] = useState<
    Record<string, ProjectMilestone>
  >({});

  const activeProjects = useMemo(
    () => projects.filter((p) => isProjectActiveForDashboard(p, uid)),
    [projects, uid],
  );

  // Single batched milestone subscription scoped strictly to caller's accessible active projects (max 10 per Firestore `in` rule)
  const activeProjectIdsKey = useMemo(
    () =>
      activeProjects
        .slice(0, 10)
        .map((p) => p.id)
        .sort()
        .join(','),
    [activeProjects],
  );

  useEffect(() => {
    if (!uid || !activeProjectIdsKey) {
      setActiveMilestonesByProject({});
      return;
    }
    const ids = activeProjectIdsKey.split(',').filter(Boolean);
    if (ids.length === 0) return;
    const { db } = getFirebaseClient();
    const q = query(collection(db, COLLECTIONS.PROJECT_MILESTONES), where('projectId', 'in', ids));
    return onSnapshot(
      q,
      (snap) => {
        const nextMap: Record<string, ProjectMilestone> = {};
        const all = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, unknown>;
            return {
              id: d.id,
              projectId: String(data.projectId || ''),
              title: String(data.title || ''),
              description: data.description ? String(data.description) : undefined,
              sortOrder: Number(data.sortOrder || 0),
              startDate: data.startDate ? toIsoString(data.startDate) : undefined,
              dueDate: toIsoString(data.dueDate),
              status: (data.status as ProjectMilestone['status']) || 'planned',
              teamIds: Array.isArray(data.teamIds) ? (data.teamIds as string[]) : [],
              dependsOnMilestoneIds: Array.isArray(data.dependsOnMilestoneIds)
                ? (data.dependsOnMilestoneIds as string[])
                : [],
              sessionId: data.sessionId ? String(data.sessionId) : undefined,
              createdAt: toIsoString(data.createdAt),
              updatedAt: toIsoString(data.updatedAt),
            } satisfies ProjectMilestone;
          })
          .filter((m) => m.status !== 'completed')
          .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());

        for (const m of all) {
          if (!nextMap[m.projectId]) nextMap[m.projectId] = m;
        }
        setActiveMilestonesByProject(nextMap);
      },
      () => {
        setActiveMilestonesByProject({});
      },
    );
  }, [uid, activeProjectIdsKey]);

  const myTasks = useMemo(() => tasks.filter((t) => t.assignedTo.includes(uid)), [tasks, uid]);
  const myTaskMetrics = useMemo(
    () => computeMemberTaskMetrics(myTasks, uid),
    [myTasks, uid],
  );
  const hasGlobalReviewPerm = hasPermission('submissions.review');
  const hasReviewAccess = useMemo(
    () => hasAnyReviewResponsibility(tasks, uid, effectiveRole, hasGlobalReviewPerm),
    [tasks, uid, effectiveRole, hasGlobalReviewPerm],
  );
  const isAnyTeamLeader = useMemo(
    () =>
      tasks.some((t) => t.leaderUid === uid) ||
      projects.some((p) => p.leaderUids.includes(uid)),
    [tasks, projects, uid],
  );
  const isAnyCoordinator = useMemo(
    () => projects.some((p) => p.coordinatorUids.includes(uid)),
    [projects, uid],
  );

  const personalStats = useMemo(
    () =>
      computePersonalWorkspaceStats({
        uid,
        myTasks,
        allTasks: tasks,
        projects,
        scopedCreditTransactions: creditTransactions,
        lifetimeCredits: profile?.stats.totalCredits ?? 0,
        timeZone,
        upcomingWindowDays: dashPrefs.upcomingDeadlineWindowDays,
      }),
    [
      uid,
      myTasks,
      tasks,
      projects,
      creditTransactions,
      profile?.stats.totalCredits,
      timeZone,
      dashPrefs.upcomingDeadlineWindowDays,
    ],
  );

  const myDayItems = useMemo(
    () =>
      buildMyDayFeed({
        uid,
        myTasks,
        allTasks: tasks,
        submissions,
        projects,
        events,
        personalReminders,
        effectiveRole,
        hasGlobalReviewPerm,
        timeZone,
        upcomingWindowDays: dashPrefs.upcomingDeadlineWindowDays,
      }),
    [
      uid,
      myTasks,
      tasks,
      submissions,
      projects,
      events,
      personalReminders,
      effectiveRole,
      hasGlobalReviewPerm,
      timeZone,
      dashPrefs.upcomingDeadlineWindowDays,
    ],
  );

  const upcomingScheduleWidget = useMemo(() => {
    const nowMs = Date.now();
    const calCfg = config.calendarConfig || DEFAULT_CALENDAR_CONFIG;
    const baseCal = deriveUnifiedCalendarItems({
      uid,
      role: effectiveRole,
      permissions: myPermissions,
      memberBatchOrDepartment: profile?.batchOrDepartment,
      tasks,
      submissions,
      projects,
      milestones: visibleMilestones,
      events,
      publications,
      announcements,
      sessions,
      teams,
      customEvents: calendarEvents,
      personalReminders,
      calendarConfig: calCfg,
      timeZone,
      rangeStartMs: nowMs - 86_400_000,
      rangeEndMs: nowMs + 8 * 86_400_000,
    });
    const mtgCal = deriveMeetingCalendarItems({
      uid,
      role: effectiveRole,
      meetings,
      timeZone,
    }).filter((m) => {
      const ms = new Date(m.startAt).getTime();
      return !Number.isNaN(ms) && ms >= nowMs - 86_400_000 && ms <= nowMs + 8 * 86_400_000;
    });
    const allCal = [...baseCal, ...mtgCal].sort((a, b) => a.startAt.localeCompare(b.startAt));
    // Exclude identical assigned task_deadline cards already surfaced in My Day to prevent clutter
    const myDayTaskIds = new Set(
      myDayItems
        .filter((i) => i.id.startsWith('task_') || i.id.startsWith('rev_'))
        .map((i) => i.id.replace(/^(task_|rev_)/, '')),
    );
    const filtered = allCal.filter(
      (item) =>
        !item.isCompleted &&
        !item.isCancelledOrArchived &&
        !(
          (item.sourceType === 'task_deadline' || item.sourceType === 'revision_deadline') &&
          myDayTaskIds.has(item.sourceId)
        ),
    );
    const todayKey = getDateKeyInTimezone(nowMs, timeZone);
    const tomorrowKey = shiftDateKeyDays(todayKey, 1);
    const todayItems = filtered.filter((i) => getDateKeyInTimezone(i.startAt, timeZone) === todayKey).slice(0, 4);
    const tomorrowItems = filtered.filter((i) => getDateKeyInTimezone(i.startAt, timeZone) === tomorrowKey).slice(0, 4);
    const next7Items = filtered
      .filter((i) => {
        const dk = getDateKeyInTimezone(i.startAt, timeZone);
        return dk > tomorrowKey && dk <= shiftDateKeyDays(todayKey, 7);
      })
      .slice(0, 6);
    const milestoneItems = filtered.filter((i) => i.sourceType === 'project_milestone').slice(0, 4);
    return { todayItems, tomorrowItems, next7Items, milestoneItems, totalCount: filtered.length };
  }, [
    uid,
    effectiveRole,
    myPermissions,
    profile?.batchOrDepartment,
    config.calendarConfig,
    tasks,
    submissions,
    projects,
    visibleMilestones,
    events,
    publications,
    announcements,
    sessions,
    teams,
    calendarEvents,
    personalReminders,
    timeZone,
    myDayItems,
  ]);

  const filteredMyDay = useMemo(() => {
    if (myDayFilter === 'all') return myDayItems;
    if (myDayFilter === 'reviews') return myDayItems.filter((i) => i.category === 'pending_review');
    if (myDayFilter === 'events') return myDayItems.filter((i) => i.category === 'upcoming_event');
    return myDayItems.filter(
      (i) => i.category !== 'pending_review' && i.category !== 'upcoming_event',
    );
  }, [myDayItems, myDayFilter]);

  const tasksAttentionCount = useMemo(
    () =>
      myDayItems.filter(
        (i) =>
          i.category === 'overdue' ||
          i.category === 'revision_requested' ||
          i.category === 'due_today' ||
          i.category === 'due_soon' ||
          i.category === 'newly_assigned',
      ).length,
    [myDayItems],
  );
  const pendingReviewActionCount = useMemo(
    () =>
      hasReviewAccess
        ? getPendingReviewSubmissionsForCaller({
            submissions,
            tasks,
            uid,
            effectiveRole,
            hasGlobalReviewPerm,
          }).filter((s) => tasks.some((t) => t.id === s.taskId) || !s.projectId).length
        : 0,
    [hasReviewAccess, submissions, tasks, uid, effectiveRole, hasGlobalReviewPerm],
  );

  // Society Overview metrics preserved cleanly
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
  const recentAnnouncements = useMemo(
    () => announcements.slice(0, dashPrefs.recentAnnouncementCount),
    [announcements, dashPrefs.recentAnnouncementCount],
  );

  const pendingAcknowledgements = useMemo(
    () =>
      announcements.filter((a) => {
        if (!a.requireAcknowledgement) return false;
        const ver = a.announcementVersion || 1;
        return !announcementAcknowledgements.some(
          (ack) => ack.announcementId === a.id && ack.announcementVersion === ver && ack.uid === uid,
        );
      }),
    [announcements, announcementAcknowledgements, uid],
  );

  const activityFeed = useMemo(
    () =>
      buildPersonalizedActivityFeed({
        uid,
        permissions: myPermissions,
        projects,
        tasks,
        announcements,
        events,
        creditTransactions,
        limit: 8,
      }),
    [uid, myPermissions, projects, tasks, announcements, events, creditTransactions],
  );

  const greeting = getTimeAppropriateGreeting(timeZone);
  const todayFormatted = formatDateInTimezone(Date.now(), timeZone);
  const firstNameOrDisplay = resolvePreferredDisplayName(profile);
  const sessionLabel = selectedSession?.label || activeSession?.label || config.session.academicCycle;

  const toneBadgeClass = (tone: 'emerald' | 'amber' | 'rose' | 'indigo' | 'navy' | 'slate') => {
    switch (tone) {
      case 'rose':
        return 'border-rose-200 bg-rose-50 text-rose-800';
      case 'amber':
        return 'border-amber-200 bg-amber-50 text-amber-900';
      case 'indigo':
        return 'border-indigo-200 bg-indigo-50 text-indigo-800';
      case 'emerald':
        return 'border-emerald-200 bg-emerald-50 text-emerald-800';
      case 'navy':
        return 'border-navy-200 bg-navy-50 text-navy-900';
      default:
        return 'border-slate-200 bg-slate-100 text-slate-700';
    }
  };

  const categoryBadgeClass = (category: MyDayCategory) => {
    switch (category) {
      case 'overdue':
        return 'bg-rose-100 text-rose-900 border-rose-200';
      case 'revision_requested':
        return 'bg-orange-100 text-orange-900 border-orange-200';
      case 'due_today':
      case 'due_soon':
        return 'bg-amber-100 text-amber-900 border-amber-200';
      case 'pending_review':
        return 'bg-indigo-100 text-indigo-900 border-indigo-200';
      case 'blocked':
        return 'bg-slate-200 text-slate-800 border-slate-300';
      case 'upcoming_event':
        return 'bg-emerald-100 text-emerald-900 border-emerald-200';
      default:
        return 'bg-navy-100 text-navy-900 border-navy-200';
    }
  };

  const handleSwitchDashboardTab = (tab: 'daily' | 'society') => {
    setDashboardTab(tab);
    void backendApi.saveMyWorkspacePrefs({ preferredDashboardTab: tab }).catch(() => {});
  };

  const renderSection = (sectionKey: DashboardSectionKey) => {
    if (!dashPrefs.visibleSections[sectionKey]) return null;

    switch (sectionKey) {
      case 'welcome':
        return (
          <section key="welcome" className="portal-card-warm p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <RoleBadge role={effectiveRole} />
                <span className="rounded-full border border-beige-300 bg-white/80 px-2.5 py-0.5 font-semibold text-navy-900">
                  {profile?.designation || 'Society Member'}
                </span>
                <span className="text-slate-600 font-medium">
                  {sessionLabel} • {todayFormatted}
                </span>
              </div>
              <h1 className="scroll-mt-28 font-serif text-2xl sm:text-3xl font-bold text-navy-900 flex items-center gap-2">
                {greeting === 'Welcome back' ? (
                  <Sparkles className="h-6 w-6 text-navy-700 shrink-0 hidden sm:inline-block" />
                ) : (
                  <SunMedium className="h-6 w-6 text-amber-600 shrink-0 hidden sm:inline-block" />
                )}
                <span>
                  {greeting}, {firstNameOrDisplay}!
                </span>
              </h1>
              <p className="text-sm text-navy-900/90 max-w-2xl leading-relaxed">
                {tasksLoading
                  ? 'Loading your current assignments and review queue...'
                  : tasksAttentionCount > 0 || pendingReviewActionCount > 0
                    ? `You have ${tasksAttentionCount} ${tasksAttentionCount === 1 ? 'task' : 'tasks'} requiring attention${
                        hasReviewAccess
                          ? ` and ${pendingReviewActionCount} ${
                              pendingReviewActionCount === 1 ? 'submission' : 'submissions'
                            } awaiting review.`
                          : '.'
                      }`
                    : 'All assigned tasks and reviews are currently up to date.'}
                {dashPrefs.welcomeMessage ? ` ${dashPrefs.welcomeMessage}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link to="/my-work" className="btn-primary text-xs sm:text-sm">
                <ListChecks className="h-4 w-4" />
                Open My Work
              </Link>
              {hasReviewAccess && (
                <Link to="/reviews" className="btn-secondary text-xs sm:text-sm">
                  <ClipboardCheck className="h-4 w-4" />
                  Review Inbox ({pendingReviewActionCount})
                </Link>
              )}
              <Link to="/projects" className="btn-secondary text-xs sm:text-sm">
                <FolderKanban className="h-4 w-4" />
                Projects
              </Link>
            </div>
          </section>
        );

      case 'stats':
        return (
          <section key="stats" aria-label="Personal Statistics" className="space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
              <Link to="/my-work?view=active" className="portal-card p-4 hover:shadow-elevated transition block">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Active Assignments
                </p>
                <p className="mt-1 font-serif text-2xl font-bold text-navy-900">
                  {personalStats.activeAssignments}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  {personalStats.overdueAssignments > 0
                    ? `${personalStats.overdueAssignments} overdue`
                    : 'All on track'}
                </p>
              </Link>

              <Link to="/my-work?view=approved" className="portal-card p-4 hover:shadow-elevated transition block">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Completed Work
                </p>
                <p className="mt-1 font-serif text-2xl font-bold text-emerald-700">
                  {personalStats.completedAssignments}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">Verified approved</p>
              </Link>

              <Link to="/my-work?view=revision_requested" className="portal-card p-4 hover:shadow-elevated transition block">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Pending Revisions
                </p>
                <p className="mt-1 font-serif text-2xl font-bold text-orange-700">
                  {personalStats.pendingRevisions}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">Needs resubmission</p>
              </Link>

              <Link to="/my-work?view=due_soon" className="portal-card p-4 hover:shadow-elevated transition block">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Upcoming Deadlines
                </p>
                <p className="mt-1 font-serif text-2xl font-bold text-amber-700">
                  {personalStats.upcomingDeadlines}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">
                  Next {dashPrefs.upcomingDeadlineWindowDays} days
                </p>
              </Link>

              <Link to="/projects" className="portal-card p-4 hover:shadow-elevated transition block">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Active Projects
                </p>
                <p className="mt-1 font-serif text-2xl font-bold text-navy-900">
                  {personalStats.activeProjectsCount}
                </p>
                <p className="mt-1 text-[11px] text-slate-600">Multi-team involvement</p>
              </Link>

              <Link to="/credits" className="portal-card p-4 hover:shadow-elevated transition block">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Session Credits
                </p>
                <p className="mt-1 font-serif text-2xl font-bold text-navy-900">
                  {personalStats.sessionCredits}
                </p>
                <p className="mt-1 text-[11px] text-slate-600 font-medium">
                  Lifetime total: {personalStats.lifetimeCredits}
                </p>
              </Link>
            </div>
          </section>
        );

      case 'my_day':
        return (
          <section key="my_day" className="portal-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="scroll-mt-28 font-serif text-2xl font-bold text-navy-900">My Day</h2>
                <p className="text-xs text-slate-600">
                  Prioritized responsibilities across your overdue items, revisions, deadlines, reviews, and events.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {(
                  [
                    ['all', `All (${myDayItems.length})`],
                    ['tasks', 'Tasks'],
                    ...(hasReviewAccess ? [['reviews', `Reviews (${pendingReviewActionCount})`]] : []),
                    ['events', 'Events'],
                  ] as Array<[typeof myDayFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setMyDayFilter(key)}
                    className={`rounded-full px-3 py-1 font-semibold transition ${
                      myDayFilter === key
                        ? 'bg-navy-900 text-white'
                        : 'border border-beige-300 bg-beige-50 text-navy-800 hover:bg-beige-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {filteredMyDay.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-beige-300 bg-beige-50/70 p-8 text-center space-y-2">
                <CheckCircle2 className="h-8 w-8 text-emerald-600 mx-auto" />
                <p className="font-serif text-lg font-bold text-navy-900">Your queue is clear</p>
                <p className="text-xs text-slate-600 max-w-md mx-auto">
                  No urgent deadlines, revisions, or reviews require action in this view. Browse My Work or Projects to inspect upcoming workstreams.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-beige-200">
                {filteredMyDay.slice(0, 10).map((item) => (
                  <div
                    key={item.id}
                    className="py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${categoryBadgeClass(
                            item.category,
                          )}`}
                        >
                          {item.categoryLabel}
                        </span>
                        {item.priority && <PriorityBadge priority={item.priority} />}
                        {item.teamLabel && (
                          <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-[10px] font-semibold text-beige-100">
                            {item.teamLabel}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${toneBadgeClass(
                            item.deadlineTone,
                          )}`}
                        >
                          {item.deadlineLabel} • {item.formattedDate}
                        </span>
                      </div>
                      <p className="font-semibold text-sm text-navy-900 truncate">{item.title}</p>
                      <p className="text-xs text-slate-600">
                        {item.contextLabel} • Stage:{' '}
                        <span className="font-medium text-navy-800">{item.statusLabel}</span>
                      </p>
                    </div>
                    <Link
                      to={item.actionRoute}
                      className="btn-secondary py-1.5 px-3 text-xs shrink-0 self-start md:self-center"
                    >
                      <span>{item.actionLabel}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'upcoming_schedule':
        return (
          <section key="upcoming_schedule" className="portal-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="scroll-mt-28 font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                  <CalendarDays className="h-5 w-5 text-navy-800" />
                  Upcoming Schedule (Next 7 Days)
                </h2>
                <p className="text-xs text-slate-600">
                  Society events, project milestones, planning sessions, academic periods, and reminders beyond your My Day task queue.
                </p>
              </div>
              <Link to="/calendar" className="btn-secondary text-xs shrink-0">
                View Full Calendar →
              </Link>
            </div>

            {upcomingScheduleWidget.totalCount === 0 ? (
              <p className="text-xs text-slate-500">
                No upcoming milestones, society schedules, or reminders inside the next 7 days.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                {(
                  [
                    ['Today', upcomingScheduleWidget.todayItems],
                    ['Tomorrow', upcomingScheduleWidget.tomorrowItems],
                    ['Next 7 Days', upcomingScheduleWidget.next7Items],
                  ] as const
                ).map(([bucketTitle, bucketItems]) => (
                  <div
                    key={bucketTitle}
                    className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 space-y-2.5"
                  >
                    <p className="font-bold uppercase tracking-wider text-navy-900 text-[11px]">
                      {bucketTitle} ({bucketItems.length})
                    </p>
                    {bucketItems.length === 0 ? (
                      <p className="text-slate-400 italic">No entries</p>
                    ) : (
                      <ul className="space-y-2">
                        {bucketItems.map((item) => (
                          <li key={item.id}>
                            <Link
                              to={item.actionRoute || '/calendar'}
                              style={{ borderLeftColor: item.color }}
                              className="block rounded-lg border border-beige-200 border-l-4 bg-white px-2.5 py-2 hover:bg-beige-50 transition"
                            >
                              <p className="font-semibold text-navy-900 truncate">{item.title}</p>
                              <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                                {formatDateInTimezone(item.startAt, timeZone)} •{' '}
                                {item.sourceType.replace(/_/g, ' ')}
                              </p>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        );

      case 'my_projects':
        return (
          <section key="my_projects" className="portal-card p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="scroll-mt-28 font-serif text-2xl font-bold text-navy-900">
                  My Active Projects
                </h2>
                <p className="text-xs text-slate-600">
                  Your multi-team initiatives, project-wide progress, personal workload, and upcoming milestones.
                </p>
              </div>
              <Link to="/projects" className="text-xs font-semibold text-navy-700 hover:underline shrink-0">
                All Projects →
              </Link>
            </div>

            {activeProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-beige-300 bg-beige-50/70 p-8 text-center space-y-2">
                <FolderKanban className="h-7 w-7 text-navy-400 mx-auto" />
                <p className="text-sm font-semibold text-navy-900">No active multi-team projects assigned</p>
                <p className="text-xs text-slate-500">
                  When you are added to a project team or coordinator roster, it will appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeProjects.map((project) => {
                  const projTasks = tasks.filter((t) => t.projectId === project.id);
                  const canViewAllProjectTasks =
                    hasPermission('projects.manage') ||
                    hasPermission('tasks.manage') ||
                    project.coordinatorUids.includes(uid);
                  const report = computeProjectProgress(project, projTasks, [], [], {
                    canViewAllProjectTasks,
                    viewerUid: uid,
                  });
                  const responsibilities = deriveMemberProjectResponsibility(project, uid);
                  const nextMs = activeMilestonesByProject[project.id];

                  return (
                    <div
                      key={project.id}
                      className="rounded-2xl border border-beige-200 bg-beige-50/70 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <ProjectStatusBadge status={project.status} />
                          <span className="text-[11px] font-semibold text-slate-600">
                            Due {formatDateInTimezone(project.deadline, timeZone)}
                          </span>
                        </div>
                        <h3 className="font-serif text-xl font-bold text-navy-900">{project.title}</h3>
                        {responsibilities.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {responsibilities.map((r) => (
                              <span
                                key={r}
                                className="rounded-full border border-navy-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-navy-900"
                              >
                                {r}
                              </span>
                            ))}
                          </div>
                        )}
                        {nextMs && (
                          <p className="text-xs text-slate-600">
                            Upcoming milestone: <strong className="text-navy-900">{nextMs.title}</strong> (
                            {formatDateInTimezone(nextMs.dueDate, timeZone)})
                          </p>
                        )}
                      </div>

                      <div className="space-y-2 border-t border-beige-200 pt-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-navy-900">
                            {report.overallAvailable
                              ? `Overall: ${report.overallCompletedRequiredCount} of ${report.overallRequiredCount} tasks`
                              : 'Overall: Sync pending'}
                          </span>
                          <span className="font-mono font-bold text-navy-900">
                            {report.overallAvailable ? `${report.overallPercent}%` : 'Scoped'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-beige-200 overflow-hidden">
                          <div
                            className="h-full bg-navy-800"
                            style={{ width: `${report.overallAvailable ? report.overallPercent : 0}%` }}
                          />
                        </div>
                        {report.myWork.assignedCount > 0 && (
                          <p className="text-[11px] font-medium text-emerald-800">
                            My assigned work: {report.myWork.completedCount} of {report.myWork.assignedCount} approved (
                            {report.myWork.percent}%)
                          </p>
                        )}
                        {report.overallStale && (
                          <p className="text-[10px] font-medium text-amber-800">
                            Sync pending{report.aggregateUpdatedAt ? ` (${formatDateInTimezone(report.aggregateUpdatedAt, timeZone)})` : ''}
                          </p>
                        )}
                        <div className="pt-1 flex justify-end">
                          <Link to={`/projects/${project.id}`} className="btn-primary py-1.5 px-3 text-xs">
                            Open Project
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );

      case 'quick_actions':
        return (
          <section key="quick_actions" className="portal-card p-6 space-y-4">
            <h2 className="scroll-mt-28 font-serif text-xl font-bold text-navy-900">
              Quick Actions
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 text-xs">
              {dashPrefs.quickActions.showMemberShortcuts && (
                <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 space-y-2.5">
                  <p className="font-bold uppercase tracking-wider text-navy-800 flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5" /> Member Workspace
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/my-work" className="btn-secondary py-1.5 px-3 text-xs">My Work</Link>
                    <Link to="/my-work?view=active" className="btn-secondary py-1.5 px-3 text-xs">Submit Work</Link>
                    <Link to="/projects" className="btn-secondary py-1.5 px-3 text-xs">View Projects</Link>
                    <Link to="/events" className="btn-secondary py-1.5 px-3 text-xs">View Events</Link>
                    <Link to="/announcements" className="btn-secondary py-1.5 px-3 text-xs">Announcements</Link>
                    <Link to="/credits" className="btn-secondary py-1.5 px-3 text-xs">My Contributions</Link>
                  </div>
                </div>
              )}

              {dashPrefs.quickActions.showReviewerShortcuts && hasReviewAccess && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2.5">
                  <p className="font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                    <ClipboardCheck className="h-3.5 w-3.5" /> Reviewer Desk
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/reviews" className="btn-secondary py-1.5 px-3 text-xs">Review Inbox</Link>
                    <Link to="/reviews?view=awaiting" className="btn-secondary py-1.5 px-3 text-xs">
                      Pending Reviews ({pendingReviewActionCount})
                    </Link>
                    <Link to="/reviews?view=revisions" className="btn-secondary py-1.5 px-3 text-xs">Revision Follow-ups</Link>
                  </div>
                </div>
              )}

              {dashPrefs.quickActions.showLeaderShortcuts && isAnyTeamLeader && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-2.5">
                  <p className="font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <Crown className="h-3.5 w-3.5" /> Team Leadership
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/projects" className="btn-secondary py-1.5 px-3 text-xs">My Teams</Link>
                    <Link to="/tasks" className="btn-secondary py-1.5 px-3 text-xs">Team Responsibilities</Link>
                    <Link to="/projects" className="btn-secondary py-1.5 px-3 text-xs">Team Progress</Link>
                  </div>
                </div>
              )}

              {dashPrefs.quickActions.showCoordinatorShortcuts && isAnyCoordinator && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
                  <p className="font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                    <FolderKanban className="h-3.5 w-3.5" /> Project Coordination
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/projects" className="btn-secondary py-1.5 px-3 text-xs">Project Workspace</Link>
                    <Link to="/projects" className="btn-secondary py-1.5 px-3 text-xs">Milestones</Link>
                    <Link to="/projects" className="btn-secondary py-1.5 px-3 text-xs">Project Updates</Link>
                  </div>
                </div>
              )}

              {dashPrefs.quickActions.showAdminShortcuts &&
                (hasPermission('tasks.manage') ||
                  hasPermission('projects.manage') ||
                  hasPermission('events.manage') ||
                  hasPermission('announcements.manage') ||
                  hasPermission('member_directory.manage')) && (
                  <div className="rounded-xl border border-navy-200 bg-navy-50/60 p-4 space-y-2.5">
                    <p className="font-bold uppercase tracking-wider text-navy-900 flex items-center gap-1.5">
                      <PlusCircle className="h-3.5 w-3.5" /> Operations &amp; Secretary
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {hasPermission('tasks.manage') && (
                        <Link to="/tasks" className="btn-secondary py-1.5 px-3 text-xs">Create Task</Link>
                      )}
                      {hasPermission('projects.manage') && (
                        <Link to="/projects" className="btn-secondary py-1.5 px-3 text-xs">Create Project</Link>
                      )}
                      {hasPermission('events.manage') && (
                        <Link to="/events" className="btn-secondary py-1.5 px-3 text-xs">Create Event</Link>
                      )}
                      {hasPermission('announcements.manage') && (
                        <Link to="/announcements" className="btn-secondary py-1.5 px-3 text-xs">Publish Announcement</Link>
                      )}
                      {hasPermission('member_directory.manage') && (
                        <Link to="/members" className="btn-secondary py-1.5 px-3 text-xs">Manage Members</Link>
                      )}
                    </div>
                  </div>
                )}

              {dashPrefs.quickActions.showAdminShortcuts && effectiveRole === 'super_admin' && (
                <div className="rounded-xl border border-beige-300 bg-beige-100/80 p-4 space-y-2.5">
                  <p className="font-bold uppercase tracking-wider text-navy-950 flex items-center gap-1.5">
                    <Settings className="h-3.5 w-3.5" /> Executive Custody
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Link to="/admin" className="btn-secondary py-1.5 px-3 text-xs">Administration Studio</Link>
                    <Link to="/admin/governance" className="btn-secondary py-1.5 px-3 text-xs">Governance</Link>
                    <Link to="/admin/system" className="btn-secondary py-1.5 px-3 text-xs">System Health</Link>
                  </div>
                </div>
              )}
            </div>
          </section>
        );

      case 'announcements':
        return (
          <section key="announcements" className="portal-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="scroll-mt-28 font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-navy-700" />
                Recent Announcements
              </h2>
              <Link to="/announcements" className="text-xs font-semibold text-navy-700 hover:underline">
                View All →
              </Link>
            </div>
            {recentAnnouncements.length === 0 ? (
              <p className="text-xs text-slate-500">No announcements published in this session yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {recentAnnouncements.map((a) => (
                  <Link
                    key={a.id}
                    to="/announcements"
                    className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 hover:shadow-sm transition block space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold uppercase ${
                          a.pinned
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-navy-100 text-navy-900'
                        }`}
                      >
                        {a.pinned ? `Pinned • ${a.category}` : a.category}
                      </span>
                      <span className="text-slate-500">{formatDateInTimezone(a.publishedAt, timeZone)}</span>
                    </div>
                    <p className="font-semibold text-sm text-navy-900">{a.title}</p>
                    <p className="text-xs text-slate-600 line-clamp-2">{a.body}</p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        );

      default:
        return null;
    }
  };

  const dailySectionKeys = dashPrefs.sectionOrder.filter((k) => k !== 'society_overview');
  const societyOverviewEnabled = dashPrefs.visibleSections.society_overview;

  return (
    <div className="space-y-6">
      {/* Switch between Personalized Daily Workspace & Society Overview Analytics */}
      {societyOverviewEnabled && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-xl border border-beige-300 bg-white p-1 shadow-sm text-xs font-semibold">
            <button
              type="button"
              onClick={() => handleSwitchDashboardTab('daily')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                dashboardTab === 'daily'
                  ? 'bg-navy-900 text-white'
                  : 'text-navy-800 hover:bg-beige-100'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              My Daily Workspace
            </button>
            <button
              type="button"
              onClick={() => handleSwitchDashboardTab('society')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${
                dashboardTab === 'society'
                  ? 'bg-navy-900 text-white'
                  : 'text-navy-800 hover:bg-beige-100'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Society Overview &amp; Analytics
            </button>
          </div>
        </div>
      )}

      {(dashboardTab === 'daily' || !societyOverviewEnabled) && (
        <div className="space-y-6">
          {pendingAcknowledgements.length > 0 && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 text-xs text-amber-950">
                <p className="font-bold flex items-center gap-1.5 text-sm">
                  <Megaphone className="h-4 w-4 text-amber-800" />
                  {pendingAcknowledgements.length} Required Announcement Acknowledgement
                  {pendingAcknowledgements.length === 1 ? '' : 's'}
                </p>
                <p>
                  {pendingAcknowledgements[0]?.title}
                  {pendingAcknowledgements.length > 1
                    ? ` (+${pendingAcknowledgements.length - 1} more)`
                    : ''}
                </p>
              </div>
              <Link to="/announcements" className="btn-primary text-xs shrink-0">
                Review &amp; Acknowledge
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {dailySectionKeys.map((key) => renderSection(key))}

          {/* Scoped Recent Operational Activity Feed (distinct from notifications and privileged audit logs) */}
          <section className="portal-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="scroll-mt-28 font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                  <Activity className="h-4 w-4 text-navy-700" />
                  Recent Activity Feed
                </h2>
                <p className="text-xs text-slate-600">
                  Live updates across your assigned tasks, project workspaces, events, and society notices.
                </p>
              </div>
              <Link to="/notifications" className="text-xs font-semibold text-navy-700 hover:underline">
                Notification Centre →
              </Link>
            </div>

            {activityFeed.length === 0 ? (
              <p className="text-xs text-slate-500">
                No recent operational activity recorded inside your workspace yet.
              </p>
            ) : (
              <div className="divide-y divide-beige-100">
                {activityFeed.map((item) => (
                  <Link
                    key={item.id}
                    to={item.actionRoute}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-beige-50/70 rounded-lg px-2 transition"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-beige-100 border border-beige-200 px-2 py-0.5 text-[10px] font-bold uppercase text-navy-800">
                          {item.category}
                        </span>
                        <p className="text-xs font-bold text-navy-900 truncate">{item.title}</p>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">
                        {item.description}
                      </p>
                    </div>
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {formatDateInTimezone(item.timestamp, timeZone)}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {societyOverviewEnabled && dashboardTab === 'society' && (
        <div className="space-y-8">
          {/* Role-Specific Society KPI Cards */}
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
                label="Lifetime Credits"
                value={profile?.stats.totalCredits ?? 0}
                sublabel={`${profile?.achievements.length ?? 0} achievements unlocked`}
                icon={<Award className="h-5 w-5" />}
                accent="beige"
              />
              <StatCard
                label="Completed Tasks"
                value={myTaskMetrics.completedTasks}
                sublabel={`${myTaskMetrics.completionRate}% of visible assignments`}
                icon={<CheckCircle2 className="h-5 w-5" />}
                accent="emerald"
              />
              <StatCard
                label="Pending Tasks"
                value={myTaskMetrics.pendingTasks}
                sublabel="Assignments in the current task view"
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

          {/* Preserved Analytics Charts Row */}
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
                                  {selectedSessionId === 'all' ? 'Lifetime' : 'Session'} Credits: {row.credits}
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

          {/* Preserved Events & Super Admin Audit Preview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="portal-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-bold text-navy-900">Upcoming Society Events</h2>
                <Link to="/events" className="text-xs font-semibold text-navy-700 hover:underline">
                  All Events
                </Link>
              </div>
              <div className="space-y-3">
                {upcomingEvents.map((ev) => (
                  <div key={ev.id} className="rounded-xl border border-beige-200 bg-beige-50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-navy-900 truncate">{ev.title}</p>
                      <EventStatusBadge status={ev.status} />
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {ev.venue} • {formatDateInTimezone(ev.startAt, timeZone)}
                    </p>
                  </div>
                ))}
                {upcomingEvents.length === 0 && (
                  <p className="text-sm text-slate-500">No upcoming events scheduled.</p>
                )}
              </div>
            </div>

            <div className="portal-card p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-serif text-xl font-bold text-navy-900">Society Announcements</h2>
                <Link to="/announcements" className="text-xs font-semibold text-navy-700 hover:underline">
                  View All
                </Link>
              </div>
              <div className="space-y-3">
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
                      <th className="py-2.5 pr-4">Date</th>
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
                            {formatDateInTimezone(log.createdAt, timeZone)}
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
      )}
    </div>
  );
};
