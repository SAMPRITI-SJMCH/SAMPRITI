import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Award,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  Lock,
  Medal,
  Save,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import { uploadProfileAvatar } from '@/services/storage/storage.service';
import { subscribeCreditTransactions } from '@/services/db/credits.repo';
import { computeMemberTaskMetrics } from '@/services/db/tasks.repo';
import { subscribeMemberPrivateContact } from '@/services/db/members.repo';
import { MemberAvatar, RoleBadge, TaskStatusBadge } from '@/components/ui/Badges';
import { resolveNotificationPrefs } from '@/utils/notificationEngine';
import type { CreditTransaction, MemberNotificationPreferences, PrivateContactInfo } from '@/types/domain';

export const MemberProfilePage: React.FC = () => {
  const { uid: routeUid } = useParams();
  const { identity, effectiveRole } = useAuth();
  const { members, tasks, events, portalConfig } = usePortalData();

  const targetUid = routeUid || identity?.uid || '';
  const member = members.find((m) => m.uid === targetUid);
  const isSelf = identity?.uid === targetUid;
  const isStaff = effectiveRole === 'super_admin' || effectiveRole === 'secretary';
  const canViewPrivateContact = isSelf || isStaff;
  const canEdit = isSelf && portalConfig.allowSelfProfileEdit;

  const [memberTransactions, setMemberTransactions] = useState<CreditTransaction[]>([]);
  const [privateContact, setPrivateContact] = useState<PrivateContactInfo | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [preferredName, setPreferredName] = useState('');
  const [designation, setDesignation] = useState('');
  const [batchOrDepartment, setBatchOrDepartment] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<MemberNotificationPreferences>(() =>
    resolveNotificationPrefs(member?.notificationPrefs),
  );
  const [prefBusy, setPrefBusy] = useState(false);
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!targetUid) return;
    if (effectiveRole === 'member' && !isSelf) {
      setMemberTransactions([]);
      return;
    }
    return subscribeCreditTransactions({ memberUid: targetUid, maxItems: 50 }, setMemberTransactions);
  }, [targetUid, effectiveRole, isSelf]);

  useEffect(() => {
    if (!targetUid || !canViewPrivateContact) {
      setPrivateContact(null);
      return;
    }
    return subscribeMemberPrivateContact(targetUid, setPrivateContact);
  }, [targetUid, canViewPrivateContact]);

  useEffect(() => {
    if (!member) return;
    setName(member.name);
    setPreferredName(member.preferredName || '');
    setDesignation(member.designation);
    setBatchOrDepartment(member.batchOrDepartment || '');
    setPhone(privateContact?.phone ?? member.phone ?? '');
    setBio(member.bio || '');
    setNotifPrefs(resolveNotificationPrefs(member.notificationPrefs));
  }, [member, privateContact]);

  const memberTasks = useMemo(
    () => tasks.filter((t) => t.assignedTo.includes(targetUid)),
    [tasks, targetUid],
  );
  const memberTaskMetrics = useMemo(
    () => computeMemberTaskMetrics(memberTasks, targetUid),
    [memberTasks, targetUid],
  );

  const memberEvents = useMemo(
    () => events.filter((e) => e.organizerUids.includes(targetUid)),
    [events, targetUid],
  );

  if (!member) {
    return (
      <div className="portal-card p-10 text-center text-sm text-slate-500">
        Member profile not found or still loading.
      </div>
    );
  }

  const handleAvatarUpload = async (file: File) => {
    if (!identity) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await uploadProfileAvatar(identity.uid, file);
      await backendApi.syncSelfMemberProfile({
        avatarUrl: uploaded.url,
        avatarStoragePath: uploaded.storagePath,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Avatar upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await backendApi.syncSelfMemberProfile({
        name,
        preferredName,
        designation,
        batchOrDepartment,
        phone,
        bio,
      });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="portal-card overflow-hidden">
        <div className="relative h-28 sm:h-32 bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 px-6 sm:px-8 flex items-start justify-end pt-4">
          <span className="rounded-full border border-beige-300/25 bg-navy-800/80 px-3 py-1 text-[11px] font-semibold uppercase tracking-widest text-beige-200">
            SAMPRITI • SJMCH Puri
          </span>
        </div>
        <div className="px-6 pb-6 sm:px-8 sm:pb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
              <div className="relative -mt-12 sm:-mt-14 w-fit shrink-0">
                <MemberAvatar
                  name={member.name}
                  avatarUrl={member.avatarUrl}
                  size="xl"
                  className="ring-4 ring-white shadow-md"
                />
                {canEdit && STORAGE_UPLOADS_ENABLED && (
                  <label
                    title="Upload Profile Photo"
                    className="absolute bottom-0 right-0 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-beige-300 bg-white text-navy-900 shadow-md hover:bg-beige-100"
                  >
                    <Camera className="h-4 w-4" />
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleAvatarUpload(f);
                      }}
                    />
                  </label>
                )}
              </div>
              <div className="pt-1 sm:pt-3 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-navy-900 break-words">
                    {member.name}
                  </h1>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm">
                  <p className="font-medium text-navy-800">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1.5">
                      Designation:
                    </span>
                    {member.designation}
                  </p>
                  <div className="inline-flex items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Authority:
                    </span>
                    <RoleBadge role={member.role} />
                  </div>
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {member.batchOrDepartment || 'SJMCH, Puri'} • Joined{' '}
                  {new Date(member.joinedAt).toLocaleDateString('en-IN')}
                </p>
                {canViewPrivateContact && (privateContact?.phone || member.phone) && (
                  <p className="mt-1 text-xs text-navy-700">
                    Private Contact: <span className="font-mono">{privateContact?.phone || member.phone}</span>{' '}
                    <span className="text-[10px] text-slate-400">(visible only to you &amp; staff)</span>
                  </p>
                )}
              </div>
            </div>

            {canEdit && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="btn-secondary shrink-0 self-start sm:self-center"
              >
                <Edit3 className="h-4 w-4" />
                {editing ? 'Close Editor' : 'Edit Profile'}
              </button>
            )}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {error}
            </div>
          )}

          {editing ? (
            <form onSubmit={handleSaveProfile} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-beige-200 pt-5">
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Preferred Greeting Name (Optional)
                </label>
                <input
                  value={preferredName}
                  onChange={(e) => setPreferredName(e.target.value)}
                  placeholder="Shown in Daily Workspace greeting (e.g., Milan)"
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Institutional Designation (Display Only)
                </label>
                <input
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className="input-field mt-1"
                />
                <p className="mt-1 text-[10px] text-slate-500">
                  Display title only — separate from database security authority ({member.role.replace('_', ' ')}).
                </p>
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Batch / Department
                </label>
                <input
                  value={batchOrDepartment}
                  onChange={(e) => setBatchOrDepartment(e.target.value)}
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Private Phone (Staff &amp; Self Only)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Stored securely outside public directory"
                  className="input-field mt-1"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold uppercase text-navy-800">Bio</label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="input-field mt-1"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <button type="submit" disabled={busy} className="btn-primary">
                  <Save className="h-4 w-4" />
                  {busy ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          ) : (
            member.bio && <p className="mt-5 text-sm text-slate-700">{member.bio}</p>
          )}
        </div>
      </div>

      {/* Verified Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="portal-card-warm p-4 text-center">
          <Award className="mx-auto h-5 w-5 text-navy-800" />
          <p className="mt-2 text-2xl font-bold text-navy-900">{member.stats.totalCredits}</p>
          <p className="text-xs text-slate-600">Total Credits</p>
        </div>
        <div className="portal-card p-4 text-center">
          <CheckCircle2 className="mx-auto h-5 w-5 text-emerald-700" />
          <p className="mt-2 text-2xl font-bold text-navy-900">
            {isSelf ? memberTaskMetrics.completedTasks : member.stats.completedTasks}
          </p>
          <p className="text-xs text-slate-600">Completed Tasks</p>
        </div>
        <div className="portal-card p-4 text-center">
          <Clock className="mx-auto h-5 w-5 text-navy-700" />
          <p className="mt-2 text-2xl font-bold text-navy-900">
            {isSelf ? memberTaskMetrics.pendingTasks : member.stats.pendingTasks}
          </p>
          <p className="text-xs text-slate-600">Ongoing Tasks</p>
        </div>
        <div className="portal-card p-4 text-center">
          <Medal className="mx-auto h-5 w-5 text-amber-700" />
          <p className="mt-2 text-2xl font-bold text-navy-900">
            {isSelf ? memberTaskMetrics.completionRate : member.stats.completionRate}%
          </p>
          <p className="text-xs text-slate-600">Completion Rate</p>
        </div>
        <div className="portal-card p-4 text-center">
          <Calendar className="mx-auto h-5 w-5 text-navy-700" />
          <p className="mt-2 text-2xl font-bold text-navy-900">{member.stats.eventsParticipated}</p>
          <p className="text-xs text-slate-600">Events Organised</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Achievements */}
        <div className="portal-card p-6">
          <h2 className="font-serif text-xl font-bold text-navy-900">Achievements &amp; Honours</h2>
          <div className="mt-4 space-y-3">
            {member.achievements.map((ach) => (
              <div
                key={ach.id}
                className="rounded-xl border border-beige-300 bg-beige-50 p-3.5 flex items-start gap-3"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-800 text-beige-100">
                  <Medal className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-sm font-bold text-navy-900">{ach.title}</p>
                  <p className="text-xs text-slate-600">{ach.description}</p>
                </div>
              </div>
            ))}
            {member.achievements.length === 0 && (
              <p className="text-sm text-slate-500">
                Achievements unlock automatically as verified tasks and credits accumulate.
              </p>
            )}
          </div>
        </div>

        {/* Event Participation */}
        <div className="portal-card p-6">
          <h2 className="font-serif text-xl font-bold text-navy-900">Event Participation</h2>
          <div className="mt-4 space-y-3">
            {memberEvents.map((ev) => (
              <div key={ev.id} className="rounded-xl border border-beige-200 p-3.5">
                <p className="text-sm font-semibold text-navy-900">{ev.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {ev.venue} • {new Date(ev.startAt).toLocaleDateString('en-IN')}
                </p>
              </div>
            ))}
            {memberEvents.length === 0 && (
              <p className="text-sm text-slate-500">No organising event records yet.</p>
            )}
          </div>
        </div>
      </div>

      {/* Personal Notification Preferences (Self Only) */}
      {isSelf && (
        <div className="portal-card p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                <Bell className="h-5 w-5 text-navy-800" />
                Personal Notification Preferences
              </h2>
              <p className="text-xs text-slate-600">
                Choose which optional updates appear in your notification feed. Muting alerts never removes assignments, review duties, or permissions.
              </p>
            </div>
            <button
              type="button"
              disabled={prefBusy}
              onClick={async () => {
                setPrefBusy(true);
                setPrefSavedMsg(null);
                setError(null);
                try {
                  await backendApi.saveNotificationPreferences({
                    taskUpdates: notifPrefs.taskUpdates,
                    projectDiscussions: notifPrefs.projectDiscussions,
                    mentions: notifPrefs.mentions,
                    eventUpdates: notifPrefs.eventUpdates,
                    creditUpdates: notifPrefs.creditUpdates,
                    generalAnnouncements: notifPrefs.generalAnnouncements,
                  });
                  setPrefSavedMsg('Notification preferences updated.');
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : 'Unable to save notification preferences.',
                  );
                } finally {
                  setPrefBusy(false);
                }
              }}
              className="btn-primary text-xs shrink-0"
            >
              <Save className="h-3.5 w-3.5" />
              {prefBusy ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>

          {prefSavedMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
              {prefSavedMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {(
              [
                ['taskUpdates', 'Task Assignments & Reminders', 'New tasks, reassignments, and deadline adjustments.'],
                ['projectDiscussions', 'Project Discussions & Milestones', 'Project updates, blockers, and milestone completions.'],
                ['mentions', '@Mentions in Discussions', 'Direct @name highlights in project comment threads.'],
                ['eventUpdates', 'Events & Competitions', 'Event schedule changes and official result notices.'],
                ['creditUpdates', 'Credit Ledger Updates', 'Verified credit awards and administrative adjustments.'],
                ['generalAnnouncements', 'General Announcements', 'Standard society circulars (mandatory notices stay enabled).'],
              ] as const
            ).map(([fieldKey, label, desc]) => (
              <label
                key={fieldKey}
                className="flex items-start gap-2.5 rounded-xl border border-beige-200 bg-beige-50/70 p-3 cursor-pointer hover:bg-beige-100/70"
              >
                <input
                  type="checkbox"
                  checked={Boolean(notifPrefs[fieldKey])}
                  onChange={(e) =>
                    setNotifPrefs((prev) => ({ ...prev, [fieldKey]: e.target.checked }))
                  }
                  className="mt-0.5"
                />
                <span>
                  <strong className="block text-navy-900">{label}</strong>
                  <span className="block text-[11px] text-slate-600 mt-0.5">{desc}</span>
                </span>
              </label>
            ))}
          </div>

          <div className="rounded-xl border border-navy-200 bg-navy-50/60 p-3 flex items-start gap-2.5 text-[11px] text-navy-900">
            <Lock className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
            <span>
              <strong>Always Active (Mandatory Categories):</strong> Security &amp; role governance notices, revision requests, aged review escalations, and required acknowledgement announcements cannot be disabled.
            </span>
          </div>
        </div>
      )}

      {/* Ongoing Tasks & Contribution History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="portal-card p-6">
          <h2 className="font-serif text-xl font-bold text-navy-900">Assignments</h2>
          <div className="mt-4 divide-y divide-beige-200">
            {memberTasks.map((t) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-navy-900">{t.title}</p>
                  <p className="text-xs text-slate-500">
                    Due {new Date(t.deadline).toLocaleDateString('en-IN')}
                  </p>
                </div>
                <TaskStatusBadge status={t.assigneeStates[targetUid]?.status || 'assigned'} />
              </div>
            ))}
            {memberTasks.length === 0 && (
              <p className="py-4 text-sm text-slate-500">No visible task assignments.</p>
            )}
          </div>
        </div>

        <div className="portal-card p-6">
          <h2 className="font-serif text-xl font-bold text-navy-900">Contribution History</h2>
          <div className="mt-4 divide-y divide-beige-200">
            {memberTransactions.map((tx) => (
              <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-navy-900">{tx.reason}</p>
                  <p className="text-xs text-slate-500 font-mono">
                    {new Date(tx.createdAt).toLocaleDateString('en-IN')}
                  </p>
                </div>
                <span
                  className={`font-mono text-sm font-bold ${
                    tx.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                </span>
              </div>
            ))}
            {memberTransactions.length === 0 && (
              <p className="py-4 text-sm text-slate-500">
                {effectiveRole === 'member' && !isSelf
                  ? 'Detailed credit ledger entries are private to the member and administrators.'
                  : 'No credit transactions recorded yet.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
