import React, { useState } from 'react';
import { Megaphone, Pin, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import type { SocietyAnnouncement } from '@/types/domain';

export const AnnouncementsPage: React.FC = () => {
  const { effectiveRole, identity } = useAuth();
  const {
    scopedAnnouncements: announcements,
    scopedEvents: events,
    isViewingHistoricalSession,
    selectedSession,
  } = usePortalData();
  const { config } = useConfiguration();
  const isStaff = effectiveRole === 'super_admin' || effectiveRole === 'secretary';
  const enabledAnnouncementCategories = config.taxonomy.announcementCategories
    .filter((c) => c.enabled)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const [showModal, setShowModal] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<SocietyAnnouncement['category']>(
    enabledAnnouncementCategories[0]?.id || 'general',
  );
  const [eventId, setEventId] = useState('');
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await backendApi.publishAnnouncement({
        title,
        body,
        category,
        eventId: eventId || undefined,
        pinned,
      });
      setShowModal(false);
      setTitle('');
      setBody('');
      setPinned(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to publish announcement.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (announcementId: string) => {
    if (!window.confirm('Delete this announcement?')) return;
    await backendApi.deleteAnnouncement({ announcementId });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-navy-900">Announcements</h1>
          <p className="text-sm text-slate-600">
            Official editorial circulars, deadlines, and SAMPRITI society notices
            {selectedSession ? ` (${selectedSession.label})` : ''}.
          </p>
        </div>
        {isStaff && !isViewingHistoricalSession && (
          <button type="button" onClick={() => setShowModal(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            Publish Announcement
          </button>
        )}
      </div>

      <div className="space-y-4">
        {announcements.map((a) => {
          const canDelete =
            effectiveRole === 'super_admin' ||
            (effectiveRole === 'secretary' && a.authorUid === identity?.uid);
          return (
            <article
              key={a.id}
              className={`portal-card p-6 ${a.pinned ? 'border-navy-700 bg-beige-50/70' : ''}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {a.pinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-navy-900 px-2.5 py-0.5 text-[11px] font-semibold text-beige-100">
                        <Pin className="h-3 w-3" />
                        Pinned
                      </span>
                    )}
                    <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-navy-900">
                      {a.category}
                    </span>
                    <span className="text-xs text-slate-500">
                      {new Date(a.publishedAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <h2 className="mt-2 font-serif text-2xl font-bold text-navy-900">{a.title}</h2>
                </div>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(a.id)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                    aria-label="Delete announcement"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <p className="mt-3 text-sm text-slate-700 whitespace-pre-line">{a.body}</p>
              <p className="mt-4 text-xs text-slate-500">
                Published by <span className="font-semibold text-navy-800">{a.authorName}</span>
              </p>
            </article>
          );
        })}

        {announcements.length === 0 && (
          <div className="portal-card p-10 text-center text-sm text-slate-500">
            <Megaphone className="mx-auto h-7 w-7 text-slate-300 mb-2" />
            No announcements published yet.
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handlePublish}
            className="portal-card max-w-lg w-full p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                Publish Announcement
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Title</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="input-field mt-1"
                >
                  {enabledAnnouncementCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Linked Event
                </label>
                <select
                  value={eventId}
                  onChange={(e) => setEventId(e.target.value)}
                  className="input-field mt-1"
                >
                  <option value="">None</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Message</label>
              <textarea
                required
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="input-field mt-1"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold text-navy-800">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
              />
              Pin announcement to top
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowModal(false)} className="btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? 'Publishing...' : 'Publish & Notify Members'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
