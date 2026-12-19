import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  CalendarDays,
  CheckCheck,
  CheckSquare,
  ClipboardCheck,
  FileText,
  FolderKanban,
  Gavel,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Megaphone,
  Menu,
  Settings,
  Shield,
  Trophy,
  UserCircle,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { markAllNotificationsRead, markNotificationRead } from '@/services/db/notifications.repo';
import { inferNotificationPriority } from '@/utils/notificationEngine';
import { formatDisplayDate } from '@/utils/dateFormat';
import { MemberAvatar, RoleBadge } from '@/components/ui/Badges';
import {
  getPendingReviewSubmissionsForCaller,
  hasAnyReviewResponsibility,
  resolvePreferredDisplayName,
} from '@/utils/workspaceHelpers';
import type { PortalModuleKey, UserRole } from '@/types/domain';

const MODULE_ICONS: Record<PortalModuleKey, React.ReactNode> = {
  dashboard: <LayoutDashboard className="h-4 w-4" />,
  my_work: <ListChecks className="h-4 w-4" />,
  reviews: <ClipboardCheck className="h-4 w-4" />,
  events: <CalendarDays className="h-4 w-4" />,
  tasks: <CheckSquare className="h-4 w-4" />,
  projects: <FolderKanban className="h-4 w-4" />,
  calendar: <CalendarDays className="h-4 w-4" />,
  meetings: <Gavel className="h-4 w-4" />,
  leadership: <BarChart3 className="h-4 w-4" />,
  contributions: <Award className="h-4 w-4" />,
  reports: <ClipboardCheck className="h-4 w-4" />,
  members: <Users className="h-4 w-4" />,
  profile: <UserCircle className="h-4 w-4" />,
  credits: <Award className="h-4 w-4" />,
  leaderboard: <Trophy className="h-4 w-4" />,
  announcements: <Megaphone className="h-4 w-4" />,
  notifications: <Bell className="h-4 w-4" />,
  documents: <FileText className="h-4 w-4" />,
  recognition: <Trophy className="h-4 w-4" />,
  letters: <FileText className="h-4 w-4" />,
  admin: <Settings className="h-4 w-4" />,
};

const TIER_RANK: Record<UserRole, number> = {
  member: 1,
  secretary: 2,
  super_admin: 3,
};

export const PortalShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    profile,
    effectiveRole,
    pendingVerifiedRole,
    sendVerificationEmail,
    refreshSession,
    signOut,
  } = useAuth();
  const {
    notifications,
    persistedNotifications,
    unreadNotificationsCount,
    portalConfig,
    dataErrorDetails,
    retrySync,
    sessions,
    activeSession,
    selectedSessionId,
    setSelectedSessionId,
    selectedSession,
    isViewingHistoricalSession,
    hasPermission,
    tasks,
    scopedTasks,
    projects,
    teams,
    submissions,
  } = usePortalData();
  const { config, isPreviewingDraft, setPreviewMode } = useConfiguration();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [bellBusy, setBellBusy] = useState(false);
  const bellRef = useRef<HTMLDivElement | null>(null);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const navigate = useNavigate();

  const uid = profile?.uid || '';

  useEffect(() => {
    setBellOpen(false);
  }, [uid]);

  useEffect(() => {
    if (!bellOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBellOpen(false);
    };
    const handleClick = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handleClick);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handleClick);
    };
  }, [bellOpen]);
  const hasGlobalReviewPerm = hasPermission('submissions.review');
  const hasReviewAccess = hasAnyReviewResponsibility(tasks, uid, effectiveRole, hasGlobalReviewPerm);
  const pendingReviewBadge = hasReviewAccess
    ? getPendingReviewSubmissionsForCaller({
      submissions,
      tasks: scopedTasks,
      uid,
      effectiveRole,
      hasGlobalReviewPerm,
    }).filter((s) => scopedTasks.some((t) => t.id === s.taskId) || !s.projectId).length
    : 0;

  useEffect(() => {
    if (!mobileOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [mobileOpen]);

  const visibleNav = [...config.navigation.items]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((item) => {
      if (!item.visible) return false;
      if (item.moduleKey === 'reviews') return hasReviewAccess;
      if (item.moduleKey === 'leadership') {
        if (hasPermission('leadership.view') || effectiveRole === 'super_admin' || effectiveRole === 'secretary') return true;
        const lCfg = config.leadershipConfig;
        const isCoordinator =
          (lCfg?.allowCoordinatorScopedView ?? true) &&
          projects.some((p) => Array.isArray(p.coordinatorUids) && p.coordinatorUids.includes(uid));
        const isTeamLeader =
          (lCfg?.allowTeamLeaderScopedView ?? true) &&
          teams.some((t) => t.leaderUid === uid);
        return isCoordinator || isTeamLeader;
      }
      if (item.moduleKey === 'reports') {
        return (
          hasPermission('reports.institutional') ||
          hasPermission('reports.approve') ||
          hasPermission('reports.export') ||
          effectiveRole === 'super_admin' ||
          effectiveRole === 'secretary'
        );
      }
      if (TIER_RANK[effectiveRole] >= TIER_RANK[item.minTier]) return true;
      if (item.moduleKey === 'admin' && (hasPermission('config.edit_draft') || hasPermission('events.manage'))) return true;
      return false;
    })
    .map((item) => ({
      to: item.route.replace('__self__', uid),
      label: item.label,
      icon: MODULE_ICONS[item.moduleKey],
      badge:
        item.moduleKey === 'notifications'
          ? unreadNotificationsCount
          : item.moduleKey === 'reviews'
            ? pendingReviewBadge
            : undefined,
      moduleKey: item.moduleKey,
    }));

  const SidebarContent = () => (
    <div
      className="flex h-full flex-col overflow-hidden text-beige-100"
      style={{ backgroundColor: config.branding.theme.primaryColor || '#102542' }}
    >
      {/* Masthead */}
      <div className="border-b border-navy-800 px-5 py-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {config.branding.logoUrl && (
              <img
                src={config.branding.logoUrl}
                alt={config.branding.shortName || config.branding.societyName}
                className="h-9 w-9 rounded-lg object-cover border border-beige-300/30 bg-white/10 shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="font-serif text-2xl font-bold tracking-wide text-white truncate">
                {config.branding.shortName || config.branding.societyName}
              </p>
              <p className="text-[11px] font-medium uppercase tracking-widest text-beige-300 truncate">
                {config.branding.subtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-beige-200 hover:bg-navy-800 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-3 space-y-2 rounded-lg bg-navy-800/80 px-3 py-2 text-[11px] text-beige-200">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-medium">
              Cycle: {activeSession?.label || config.session.academicCycle}
            </span>
            <Shield className="h-3.5 w-3.5 text-beige-300 shrink-0" />
          </div>
          {sessions.length > 0 && (
            <label className="block">
              <span className="sr-only">Browse academic session</span>
              <select
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                aria-label="Browse academic session"
                className="w-full rounded-md border border-navy-700 bg-navy-900/90 px-2 py-1 text-[11px] font-medium text-beige-100 focus:border-beige-300 focus:outline-none"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.status === 'active' ? 'Active' : s.status === 'archived' ? 'Archived' : 'Upcoming'})
                  </option>
                ))}
                <option value="all">All Sessions (Combined)</option>
              </select>
            </label>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav aria-label="Primary portal navigation" className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-4 space-y-1">
        {visibleNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${isActive
                ? 'bg-beige-200 text-navy-950 font-semibold shadow-sm'
                : 'text-navy-100 hover:bg-navy-800/90 hover:text-white'
              }`
            }
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="shrink-0">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge !== undefined && item.badge > 0 && (
              <span className="ml-2 shrink-0 min-w-[1.5rem] text-center whitespace-nowrap rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white">
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Member Footer */}
      <div className="border-t border-white/15 bg-navy-950/35 p-4">
        <div className="flex items-center gap-3">
          <MemberAvatar
            name={resolvePreferredDisplayName(profile)}
            avatarUrl={profile?.avatarUrl}
            size="md"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">
              {resolvePreferredDisplayName(profile)}
            </p>
            <p
              title={`Institutional Designation (display title): ${profile?.designation || 'Unassigned'}`}
              className="truncate text-[11px] text-beige-100"
            >
              <span className="font-medium text-beige-200">Designation:</span>{' '}
              <span className="font-semibold text-white">{profile?.designation || 'Unassigned'}</span>
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-beige-200 shrink-0">
              Authority:
            </span>
            <RoleBadge role={effectiveRole} variant="sidebar" />
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/20 px-2.5 py-1 text-xs font-medium text-beige-100 hover:bg-white/10 hover:text-white shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-beige-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-72 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-beige-200 bg-white/95 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between px-4 sm:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="rounded-xl border border-beige-200 p-2 text-navy-800 hover:bg-beige-100 lg:hidden"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-navy-600">
                  {portalConfig.societyName}
                </p>
                <p className="hidden sm:block text-xs text-slate-500">
                  {portalConfig.institutionName}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex items-center gap-2 rounded-xl border border-beige-300 bg-beige-100 px-3 py-1.5 text-xs font-semibold text-navy-900">
                <Award className="h-4 w-4 text-navy-700" />
                <span>{profile?.stats.totalCredits ?? 0} Credits</span>
              </div>

              <div className="relative" ref={bellRef}>
                <button
                  type="button"
                  onClick={() => setBellOpen((prev) => !prev)}
                  aria-expanded={bellOpen}
                  aria-haspopup="menu"
                  aria-label="Notifications"
                  className="relative rounded-xl border border-beige-200 bg-white p-2 text-navy-800 hover:bg-beige-100"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotificationsCount > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div
                    role="menu"
                    aria-label="Recent notifications"
                    className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-beige-300 bg-white shadow-xl z-50 overflow-hidden"
                  >
                    <div className="flex items-center justify-between border-b border-beige-200 bg-beige-50/90 px-4 py-3">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-navy-900">
                          Notifications ({unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount} unread)
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={
                          bellBusy ||
                          persistedNotifications.filter((n) => !n.archived && !n.read).length === 0
                        }
                        onClick={async () => {
                          const ids = persistedNotifications
                            .filter((n) => !n.archived && !n.read)
                            .map((n) => n.id);
                          if (ids.length === 0) return;
                          setBellBusy(true);
                          await markAllNotificationsRead(ids).catch(() => {});
                          setBellBusy(false);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-700 hover:underline disabled:opacity-40"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-beige-100">
                      {notifications.slice(0, 6).map((n) => {
                        const prio = inferNotificationPriority(n);
                        return (
                          <button
                            key={n.id}
                            type="button"
                            role="menuitem"
                            onClick={async () => {
                              setBellOpen(false);
                              if (!n.derived && !n.read) {
                                await markNotificationRead(n.id).catch(() => {});
                              }
                              navigate(n.actionRoute || '/notifications');
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-beige-50 transition space-y-1 ${
                              !n.read ? 'bg-navy-50/40' : ''
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  prio === 'urgent'
                                    ? 'bg-rose-100 text-rose-800'
                                    : prio === 'high'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-beige-100 text-navy-800'
                                }`}
                              >
                                {prio}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {formatDisplayDate(n.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs font-bold text-navy-900 line-clamp-1">{n.title}</p>
                            <p className="text-[11px] text-slate-600 line-clamp-2">{n.body}</p>
                          </button>
                        );
                      })}
                      {notifications.length === 0 && (
                        <p className="px-4 py-6 text-center text-xs text-slate-500">
                          You are caught up — no unread or recent alerts.
                        </p>
                      )}
                    </div>

                    <div className="border-t border-beige-200 bg-beige-50/60 px-4 py-2.5 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setBellOpen(false);
                          navigate('/notifications');
                        }}
                        className="text-xs font-bold text-navy-900 hover:underline w-full text-center"
                      >
                        View all notifications →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
          {isViewingHistoricalSession && selectedSession && (
            <div className="border-t border-navy-200 bg-navy-900 px-4 py-2 text-xs text-beige-100 sm:px-8 flex flex-wrap items-center justify-between gap-2">
              <span>
                <strong>Historical Archive View:</strong> Browsing archived session{' '}
                <strong>{selectedSession.title}</strong> ({selectedSession.label}). Lifetime
                member credits remain intact; switch to the active session to record new work.
              </span>
              {activeSession && (
                <button
                  type="button"
                  onClick={() => setSelectedSessionId(activeSession.id)}
                  className="rounded-lg bg-beige-200 px-2.5 py-1 text-xs font-semibold text-navy-950 hover:bg-beige-100"
                >
                  Return to {activeSession.label}
                </button>
              )}
            </div>
          )}
          {isPreviewingDraft && (
            <div className="border-t border-amber-300 bg-amber-100 px-4 py-2 text-xs text-amber-950 sm:px-8 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                Isolated Live Draft Preview Active — changes are visible only in your browser session until published.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/admin')}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  Open Studio
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode(false)}
                  className="btn-primary py-1 px-2.5 text-xs"
                >
                  Exit Preview
                </button>
              </div>
            </div>
          )}
          {pendingVerifiedRole && (
            <div className="border-t border-beige-300 bg-beige-100 px-4 py-2.5 text-xs text-navy-900 sm:px-8 flex flex-wrap items-center justify-between gap-2">
              <span>
                Your email matches a pre-assigned{' '}
                <strong>{pendingVerifiedRole.replace('_', ' ')}</strong> role. Verify your email
                address (or sign in with Google) to activate it.
                {verifyMsg && <span className="ml-2 font-semibold text-emerald-700">{verifyMsg}</span>}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void sendVerificationEmail().then(() =>
                      setVerifyMsg('Verification link sent!'),
                    )
                  }
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  Resend Verification
                </button>
                <button
                  type="button"
                  onClick={() => void refreshSession()}
                  className="btn-primary py-1 px-2.5 text-xs"
                >
                  I&apos;ve Verified — Activate
                </button>
              </div>
            </div>
          )}
          {dataErrorDetails.length > 0 && (
            <div className="border-t border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 sm:px-8 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="font-semibold">
                  {dataErrorDetails[dataErrorDetails.length - 1].friendlyMessage}
                </p>
                <details className="text-[11px] text-amber-800">
                  <summary className="cursor-pointer font-medium hover:underline">
                    Developer technical details
                  </summary>
                  <p className="mt-1 font-mono break-all">
                    {dataErrorDetails[dataErrorDetails.length - 1].technicalDetails}
                  </p>
                </details>
              </div>
              <button
                type="button"
                onClick={retrySync}
                className="btn-secondary py-1 px-3 text-xs shrink-0"
              >
                Retry Sync
              </button>
            </div>
          )}
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
