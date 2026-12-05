import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCheck } from 'lucide-react';
import { usePortalData } from '@/contexts/PortalDataContext';
import {
  markAllNotificationsRead,
  markNotificationRead,
} from '@/services/db/notifications.repo';
import {
  enableBrowserPushNotifications,
  getPushNotificationState,
  type PushSupportState,
} from '@/services/messaging/fcm.service';

export const NotificationsPage: React.FC = () => {
  const { notifications, unreadNotificationsCount } = usePortalData();
  const navigate = useNavigate();

  const [pushState, setPushState] = useState<PushSupportState>('default');
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getPushNotificationState().then(setPushState);
  }, []);

  const handleEnablePush = async () => {
    setBusy(true);
    setPushStatusMsg(null);
    try {
      const token = await enableBrowserPushNotifications();
      const next = await getPushNotificationState();
      setPushState(next);
      setPushStatusMsg(
        token
          ? 'Browser push notifications are enabled for this device.'
          : 'Push permission was not granted or VAPID key is not configured.',
      );
    } catch (err) {
      setPushStatusMsg(err instanceof Error ? err.message : 'Unable to register browser push.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-navy-900">Notifications</h1>
          <p className="text-sm text-slate-600">
            In-app notification centre for tasks, deadlines, approvals, events, and announcements.
          </p>
        </div>
        {unreadNotificationsCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllNotificationsRead(notifications)}
            className="btn-secondary"
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read ({unreadNotificationsCount})
          </button>
        )}
      </div>

      {/* FCM Web Push Card */}
      <div className="portal-card-warm p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy-800 text-beige-100">
            <BellRing className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-navy-900">Firebase Cloud Messaging (Browser Push)</p>
            <p className="text-xs text-slate-600 mt-0.5">
              {pushState === 'granted' && 'Push alerts are active on this browser.'}
              {pushState === 'default' &&
                'Enable browser push notifications to receive instant deadline & approval alerts.'}
              {pushState === 'denied' &&
                'Notifications are blocked in your browser site settings. In-app alerts remain active.'}
              {pushState === 'missing_vapid' &&
                'Set VITE_FIREBASE_VAPID_KEY in .env.local to activate browser push notifications.'}
              {pushState === 'unsupported' &&
                'This browser does not support Web Push. In-app notification centre remains active.'}
            </p>
            {pushStatusMsg && (
              <p className="mt-1 text-xs font-semibold text-navy-800">{pushStatusMsg}</p>
            )}
          </div>
        </div>

        {(pushState === 'default' || pushState === 'granted') && (
          <button
            type="button"
            disabled={busy || pushState === 'granted'}
            onClick={() => void handleEnablePush()}
            className="btn-primary shrink-0"
          >
            {pushState === 'granted' ? 'Push Enabled' : busy ? 'Enabling...' : 'Enable Push Alerts'}
          </button>
        )}
      </div>

      {/* Notifications List */}
      <div className="portal-card divide-y divide-beige-200">
        {notifications.map((n) => (
          <div
            key={n.id}
            onClick={() => {
              if (!n.read) void markNotificationRead(n.id);
              navigate(n.actionRoute || '/');
            }}
            className={`cursor-pointer p-5 transition hover:bg-beige-50 flex items-start justify-between gap-4 ${
              !n.read ? 'bg-navy-50/40' : ''
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`mt-1 h-2.5 w-2.5 rounded-full shrink-0 ${
                  n.read ? 'bg-slate-300' : 'bg-navy-800'
                }`}
              />
              <div>
                <p className="text-sm font-bold text-navy-900">{n.title}</p>
                <p className="text-xs text-slate-600 mt-0.5">{n.body}</p>
                <p className="text-[11px] font-mono text-slate-400 mt-1.5">
                  {new Date(n.createdAt).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
            {!n.read && (
              <span className="rounded-full bg-navy-800 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                New
              </span>
            )}
          </div>
        ))}

        {notifications.length === 0 && (
          <div className="p-10 text-center text-sm text-slate-500">
            <Bell className="mx-auto h-7 w-7 text-slate-300 mb-2" />
            You have no notifications yet.
          </div>
        )}
      </div>
    </div>
  );
};
