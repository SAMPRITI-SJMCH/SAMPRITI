import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  ArchiveRestore,
  ArrowRight,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  Inbox,
  MailOpen,
  RotateCcw,
  Search,
  Smartphone,
} from 'lucide-react';
import { usePortalData } from '@/contexts/PortalDataContext';
import { useAuth } from '@/contexts/AuthContext';
import {
  archiveNotification,
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
  restoreNotification,
} from '@/services/db/notifications.repo';
import { enableBrowserPushNotifications, getPushNotificationState } from '@/services/messaging/fcm.service';
import {
  groupNotificationsChronologically,
  inferNotificationCategory,
  inferNotificationPriority,
} from '@/utils/notificationEngine';
import { formatDisplayDate } from '@/utils/dateFormat';
import type { NotificationCategory, PortalNotification } from '@/types/domain';

type CategoryTab = 'all' | 'unread' | 'archived' | NotificationCategory;

const CATEGORY_TABS: Array<{ id: CategoryTab; label: string }> = [
  { id: 'all', label: 'All Notifications' },
  { id: 'unread', label: 'Unread' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'projects', label: 'Projects' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'announcements', label: 'Announcements' },
  { id: 'events', label: 'Events' },
  { id: 'mentions', label: 'Mentions' },
  { id: 'credits', label: 'Credits' },
  { id: 'administration', label: 'Administration' },
  { id: 'archived', label: 'Archived' },
];

const PRIORITY_STYLE: Record<string, string> = {
  urgent: 'border-rose-300 bg-rose-50 text-rose-800',
  high: 'border-amber-300 bg-amber-50 text-amber-900',
  normal: 'border-beige-300 bg-beige-100 text-navy-800',
  low: 'border-slate-200 bg-slate-100 text-slate-600',
};

const CATEGORY_LABEL: Record<NotificationCategory, string> = {
  tasks: 'Tasks',
  projects: 'Projects',
  reviews: 'Reviews',
  announcements: 'Announcements',
  events: 'Events',
  mentions: 'Mentions',
  credits: 'Credits',
  administration: 'Administration',
};

const PAGE_SIZE = 20;

export const NotificationsPage: React.FC = () => {
  const navigate = useNavigate();
  const { gateState } = useAuth();
  const {
    notifications,
    persistedNotifications,
    unreadNotificationsCount,
    dataErrorDetails,
    retrySync,
  } = usePortalData();

  const [activeTab, setActiveTab] = useState<CategoryTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'urgent' | 'high' | 'normal'>('all');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);

  const [pushBusy, setPushBusy] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const archivedNotifications = useMemo(
    () =>
      persistedNotifications
        .filter((n) => Boolean(n.archived))
        .sort((a, b) => (b.archivedAt || b.createdAt).localeCompare(a.archivedAt || a.createdAt)),
    [persistedNotifications],
  );

  const persistedUnreadIds = useMemo(
    () =>
      persistedNotifications
        .filter((n) => !n.archived && !n.read)
        .map((n) => n.id),
    [persistedNotifications],
  );

  const notificationSyncError = dataErrorDetails.find((d) => d.source === 'notifications');

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: notifications.length,
      unread: notifications.filter((n) => !n.read).length,
      archived: archivedNotifications.length,
    };
    for (const n of notifications) {
      const cat = inferNotificationCategory(n.type, n.category);
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [notifications, archivedNotifications.length]);

  const filtered = useMemo(() => {
    const sourcePool: PortalNotification[] =
      activeTab === 'archived' ? archivedNotifications : notifications;
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();
    const q = searchQuery.trim().toLowerCase();

    return sourcePool.filter((n) => {
      if (activeTab === 'unread' && n.read) return false;
      if (
        activeTab !== 'all' &&
        activeTab !== 'unread' &&
        activeTab !== 'archived' &&
        inferNotificationCategory(n.type, n.category) !== activeTab
      ) {
        return false;
      }
      if (priorityFilter !== 'all') {
        const prio = inferNotificationPriority(n);
        if (prio !== priorityFilter) return false;
      }
      if (dateFilter !== 'all') {
        const createdMs = new Date(n.createdAt).getTime();
        if (Number.isNaN(createdMs)) return false;
        if (dateFilter === 'today' && createdMs < todayMs) return false;
        if (dateFilter === '7d' && now - createdMs > 7 * 86_400_000) return false;
        if (dateFilter === '30d' && now - createdMs > 30 * 86_400_000) return false;
      }
      if (q) {
        const hay = `${n.title} ${n.body} ${n.actorName || ''} ${n.type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeTab, archivedNotifications, notifications, priorityFilter, dateFilter, searchQuery]);

  const pagedItems = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);
  const groupedBuckets = useMemo(
    () => groupNotificationsChronologically(pagedItems),
    [pagedItems],
  );

  const hasActiveFilters = Boolean(searchQuery.trim() || dateFilter !== 'all' || priorityFilter !== 'all');

  const handleEnablePush = async () => {
    setPushBusy(true);
    setBanner(null);
    try {
      const pushState = await getPushNotificationState();
      if (pushState === 'unsupported') {
        setBanner({ type: 'err', text: 'Web Push messaging is not supported in this browser environment.' });
        return;
      }
      if (pushState === 'missing_vapid') {
        setBanner({
          type: 'err',
          text: 'Browser push alerts remain deferred in Spark/local emulator mode without Web Push VAPID keys. In-app Notification Centre alerts remain active.',
        });
        return;
      }
      const token = await enableBrowserPushNotifications();
      setBanner(
        token
          ? { type: 'ok', text: 'Browser push notifications enabled for this device.' }
          : { type: 'err', text: 'Browser notification permission was not granted.' },
      );
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to register device alerts.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (persistedUnreadIds.length === 0) return;
    setActionBusyId('ALL');
    try {
      await markAllNotificationsRead(persistedUnreadIds);
      setBanner({ type: 'ok', text: 'All unread notifications marked as read.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not mark all notifications as read.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleOpenNotification = async (n: PortalNotification) => {
    if (!n.derived && !n.read) {
      await markNotificationRead(n.id).catch(() => {});
    }
    if (n.actionRoute && n.actionRoute.startsWith('/')) {
      navigate(n.actionRoute);
    }
  };

  const handleToggleRead = async (n: PortalNotification) => {
    if (n.derived) return;
    setActionBusyId(n.id);
    try {
      if (n.read) await markNotificationUnread(n.id);
      else await markNotificationRead(n.id);
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update read status.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleArchive = async (n: PortalNotification) => {
    if (n.derived) return;
    setActionBusyId(n.id);
    try {
      await archiveNotification(n.id);
      setBanner({ type: 'ok', text: 'Notification moved to archive.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to archive notification.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRestore = async (n: PortalNotification) => {
    setActionBusyId(n.id);
    try {
      await restoreNotification(n.id);
      setBanner({ type: 'ok', text: 'Notification restored from archive.' });
    } catch (err) {
      setBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to restore notification.',
      });
    } finally {
      setActionBusyId(null);
    }
  };

  if (gateState !== 'authenticated') {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700">
            Communication Hub
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900">
            Notification Centre
          </h1>
          <p className="text-sm text-slate-600">
            {unreadNotificationsCount} unread alert{unreadNotificationsCount === 1 ? '' : 's'} •{' '}
            Chronological tracking across tasks, reviews, projects, mentions, and notices.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={persistedUnreadIds.length === 0 || actionBusyId === 'ALL'}
            onClick={() => void handleMarkAllRead()}
            className="btn-secondary text-xs disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read ({persistedUnreadIds.length})
          </button>
          <button
            type="button"
            disabled={pushBusy}
            onClick={() => void handleEnablePush()}
            className="btn-primary text-xs"
          >
            <Smartphone className="h-4 w-4" />
            {pushBusy ? 'Configuring...' : 'Browser Push Alerts'}
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            banner.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      {notificationSyncError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-950">
          <div>
            <p className="font-semibold">Unable to synchronize notification feed</p>
            <p className="text-amber-900 mt-0.5">{notificationSyncError.friendlyMessage}</p>
          </div>
          <button type="button" onClick={retrySync} className="btn-secondary text-xs shrink-0">
            <RotateCcw className="h-3.5 w-3.5" />
            Retry Sync
          </button>
        </div>
      )}

      {/* Spark 3-Tier Delivery Transparency */}
      <div className="rounded-xl border border-beige-200 bg-beige-50/80 px-4 py-2.5 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-semibold text-navy-900">Delivery Model (Spark Mode):</span>
        <span>Persisted action notifications write atomically with society operations.</span>
        <span>Live deadline/escalation/acknowledgement reminders evaluate automatically in-app.</span>
        <span>Offline scheduled push digests remain deferred until Cloud Functions deployment is enabled.</span>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-beige-200 pb-3" role="tablist" aria-label="Notification categories">
        {CATEGORY_TABS.map((tab) => {
          const active = activeTab === tab.id;
          const count = categoryCounts[tab.id] || 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setVisibleLimit(PAGE_SIZE);
              }}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-navy-900 text-beige-50 shadow-sm'
                  : 'border border-beige-200 bg-white text-navy-800 hover:bg-beige-100'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                  active ? 'bg-navy-700 text-beige-50' : 'bg-beige-100 text-slate-600'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Secondary Filters */}
      <div className="portal-card p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
        <div className="md:col-span-5 relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search notifications by title, description, or actor..."
            className="input-field pl-9 text-xs"
            aria-label="Search notifications"
          />
        </div>
        <div className="md:col-span-3">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as typeof priorityFilter)}
            className="input-field text-xs"
            aria-label="Filter by priority"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent Only</option>
            <option value="high">High Priority</option>
            <option value="normal">Normal Priority</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as typeof dateFilter)}
            className="input-field text-xs"
            aria-label="Filter by date range"
          >
            <option value="all">Any Time</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
          </select>
        </div>
        <div className="md:col-span-2 flex justify-end">
          <button
            type="button"
            disabled={!hasActiveFilters}
            onClick={() => {
              setSearchQuery('');
              setDateFilter('all');
              setPriorityFilter('all');
            }}
            className="btn-secondary w-full text-xs disabled:opacity-40"
          >
            Reset Filters
          </button>
        </div>
      </div>

      {/* Grouped Chronological Notification Feed */}
      {groupedBuckets.length === 0 ? (
        <div className="portal-card p-10 text-center space-y-2">
          <Inbox className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="font-serif text-lg font-bold text-navy-900">
            {activeTab === 'archived'
              ? 'No archived notifications'
              : activeTab === 'unread'
                ? 'You are completely caught up'
                : hasActiveFilters
                  ? 'No notifications match your filters'
                  : 'No notifications in this category yet'}
          </h2>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            {hasActiveFilters
              ? 'Try clearing your search term, date window, or priority filter to inspect earlier alerts.'
              : activeTab === 'unread'
                ? 'Every actionable notice and mention has been reviewed.'
                : 'Operational updates, task assignments, @mentions, and required notices appear here automatically.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDateFilter('all');
                setPriorityFilter('all');
              }}
              className="btn-secondary text-xs mt-2"
            >
              Clear Search &amp; Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {groupedBuckets.map((group) => (
            <section key={group.bucket} className="space-y-3" aria-label={group.bucket}>
              <div className="flex items-center gap-2">
                <Clock className="h-3.5 w-3.5 text-navy-700" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                  {group.bucket}
                </h2>
                <span className="text-[11px] text-slate-500">({group.items.length})</span>
              </div>

              <div className="space-y-2.5">
                {group.items.map((n) => {
                  const category = inferNotificationCategory(n.type, n.category);
                  const priority = inferNotificationPriority(n);
                  const busy = actionBusyId === n.id;

                  return (
                    <article
                      key={n.id}
                      className={`portal-card p-4 transition flex flex-col md:flex-row md:items-start justify-between gap-4 ${
                        !n.read && !n.archived
                          ? 'border-l-4 border-l-navy-900 bg-beige-50/70'
                          : 'bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={`mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            n.read
                              ? 'bg-beige-100 text-slate-500'
                              : priority === 'urgent'
                                ? 'bg-rose-700 text-white'
                                : 'bg-navy-900 text-beige-100'
                          }`}
                        >
                          <Bell className="h-4 w-4" />
                        </span>

                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
                                PRIORITY_STYLE[priority] || PRIORITY_STYLE.normal
                              }`}
                            >
                              {priority}
                            </span>
                            <span className="rounded-full border border-navy-200 bg-navy-50 px-2 py-0.5 text-[10px] font-semibold text-navy-800">
                              {CATEGORY_LABEL[category]}
                            </span>
                            {n.derived && (
                              <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                                Live Alert
                              </span>
                            )}
                            {!n.read && !n.archived && (
                              <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Unread
                              </span>
                            )}
                          </div>

                          <h3 className="text-sm font-bold text-navy-900">{n.title}</h3>
                          <p className="text-xs text-slate-700 leading-relaxed">{n.body}</p>
                          <p className="text-[11px] text-slate-500">
                            {n.actorName ? `From ${n.actorName} • ` : ''}
                            {formatDisplayDate(n.createdAt)}{' '}
                            {new Date(n.createdAt).toLocaleTimeString('en-IN', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {n.actionRoute && (
                          <button
                            type="button"
                            onClick={() => void handleOpenNotification(n)}
                            className="btn-primary text-xs px-3 py-1.5"
                          >
                            Open
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {!n.derived && !n.archived && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleRead(n)}
                            className="btn-secondary text-xs px-2.5 py-1.5"
                            title={n.read ? 'Mark as unread' : 'Mark as read'}
                          >
                            {n.read ? (
                              <>
                                <MailOpen className="h-3.5 w-3.5" />
                                Mark Unread
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Mark Read
                              </>
                            )}
                          </button>
                        )}
                        {!n.derived && !n.archived && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleArchive(n)}
                            className="btn-secondary text-xs px-2.5 py-1.5"
                            title="Archive notification"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Archive
                          </button>
                        )}
                        {!n.derived && n.archived && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRestore(n)}
                            className="btn-secondary text-xs px-2.5 py-1.5"
                            title="Restore from archive"
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            Restore
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}

          {filtered.length > pagedItems.length && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                className="btn-secondary text-xs"
              >
                Load More ({filtered.length - pagedItems.length} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
