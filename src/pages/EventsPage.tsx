import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  FileText,
  Image as ImageIcon,
  MapPin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { backendApi } from '@/services/functions/backendApi';
import { uploadEventAsset } from '@/services/storage/storage.service';
import { EventStatusBadge, MemberAvatar } from '@/components/ui/Badges';
import { JudgeEvaluationDesk } from '@/components/events/JudgeEvaluationDesk';
import { EventParticipationSection } from '@/components/events/EventParticipationSection';
import type { AttachmentRef, EventScheduleItem, EventStatus, SocietyEvent } from '@/types/domain';

export const EventsPage: React.FC = () => {
  const { effectiveRole, identity, profile } = useAuth();
  const {
    scopedEvents: events,
    members,
    scopedTasks: tasks,
    eventRegistrations,
    competitionEntries,
    judgeScores,
    formDefinitions,
    competitionResults,
    isViewingHistoricalSession,
    selectedSession,
    hasPermission,
  } = usePortalData();
  const { config } = useConfiguration();
  const canManage = hasPermission('events.manage');
  const enabledEventCategories = config.taxonomy.eventCategories
    .filter((c) => c.enabled)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const categoryLabelMap = useMemo(
    () => new Map(config.taxonomy.eventCategories.map((c) => [c.id, c.label])),
    [config.taxonomy.eventCategories],
  );

  const [filter, setFilter] = useState<'all' | EventStatus>('all');
  const [selectedEvent, setSelectedEvent] = useState<SocietyEvent | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<SocietyEvent['category']>('journal_release');
  const [venue, setVenue] = useState('');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [manualOverride, setManualOverride] = useState(false);
  const [status, setStatus] = useState<EventStatus>('upcoming');
  const [organizerUids, setOrganizerUids] = useState<string[]>([]);
  const [schedule, setSchedule] = useState<EventScheduleItem[]>([]);
  const [attachments, setAttachments] = useState<AttachmentRef[]>([]);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [typeFilter, setTypeFilter] = useState<'all' | 'events' | 'competitions'>('all');

  const filteredEvents = useMemo(
    () =>
      events.filter((e) => {
        if (!canManage && e.publicationStatus === 'draft') return false;
        if (filter !== 'all' && e.status !== filter) return false;
        if (typeFilter === 'competitions' && !e.isCompetition) return false;
        if (typeFilter === 'events' && e.isCompetition) return false;
        return true;
      }),
    [events, filter, typeFilter, canManage],
  );

  const openCreateModal = () => {
    setEditingId(undefined);
    setTitle('');
    setDescription('');
    setCategory(enabledEventCategories[0]?.id || 'journal_release');
    setVenue(config.taxonomy.defaultVenues[0] || 'SJMCH Auditorium, Puri');
    setStartAt('');
    setEndAt('');
    setManualOverride(false);
    setStatus('upcoming');
    setOrganizerUids(identity ? [identity.uid] : []);
    setSchedule([]);
    setAttachments([]);
    setPhotoUrls([]);
    setError(null);
    setShowEditor(true);
  };

  const openEditModal = (ev: SocietyEvent) => {
    setEditingId(ev.id);
    setTitle(ev.title);
    setDescription(ev.description);
    setCategory(ev.category);
    setVenue(ev.venue);
    setStartAt(ev.startAt.slice(0, 16));
    setEndAt(ev.endAt.slice(0, 16));
    setManualOverride(ev.manualStatusOverride);
    setStatus(ev.status);
    setOrganizerUids(ev.organizerUids);
    setSchedule(ev.schedule);
    setAttachments(ev.attachments);
    setPhotoUrls(ev.photoUrls);
    setError(null);
    setShowEditor(true);
  };

  const handleUploadAsset = async (file: File, isPhoto: boolean) => {
    if (!identity) return;
    setError(null);
    setBusy(true);
    try {
      const targetId = editingId || `draft_${Date.now()}`;
      const uploaded = await uploadEventAsset(targetId, identity.uid, file, isPhoto);
      if (isPhoto) {
        setPhotoUrls((prev) => [...prev, uploaded.url]);
      } else {
        setAttachments((prev) => [...prev, uploaded]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await backendApi.createOrUpdateEvent({
        eventId: editingId,
        title,
        description,
        category,
        venue,
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
        manualStatusOverride: manualOverride,
        status,
        schedule,
        organizerUids,
        attachments,
        photoUrls,
      });
      setShowEditor(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save event.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (eventId: string) => {
    if (!window.confirm('Delete this society event permanently?')) return;
    await backendApi.deleteEvent({ eventId });
    setSelectedEvent(null);
  };

  const addScheduleRow = () => {
    setSchedule((prev) => [
      ...prev,
      { id: `${Date.now()}`, timeLabel: '10:00 AM', title: '', speakerOrLead: '' },
    ]);
  };

  const toggleOrganizer = (uid: string) => {
    setOrganizerUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-navy-900">Events &amp; Activities</h1>
          <p className="text-sm text-slate-600">
            Journal releases, editorial symposiums, workshops, schedules, and activity records
            {selectedSession ? ` for ${selectedSession.label}` : ''}.
          </p>
        </div>
        {canManage && !isViewingHistoricalSession && (
          <button type="button" onClick={openCreateModal} className="btn-primary">
            <Plus className="h-4 w-4" />
            Create Event
          </button>
        )}
      </div>

      {/* Judge Evaluation Desk (shown only to assigned competition judges) */}
      {identity && (
        <JudgeEvaluationDesk
          uid={identity.uid}
          events={events}
          competitionEntries={competitionEntries}
          judgeScores={judgeScores}
        />
      )}

      {/* Status & Type Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['all', 'upcoming', 'ongoing', 'completed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold uppercase tracking-wider transition ${
                filter === tab
                  ? 'bg-navy-800 text-white'
                  : 'bg-white border border-beige-200 text-navy-700 hover:bg-beige-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          {(['all', 'events', 'competitions'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTypeFilter(tf)}
              className={`rounded-lg px-3 py-1.5 text-[11px] font-semibold capitalize ${
                typeFilter === tf ? 'bg-navy-900 text-white' : 'border border-beige-300 bg-white text-navy-800'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      {/* Events Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
        {filteredEvents.map((ev) => {
          const eventTasks = tasks.filter((t) => t.eventId === ev.id);
          return (
            <div
              key={ev.id}
              className="portal-card overflow-hidden flex flex-col justify-between hover:shadow-elevated transition"
            >
              {ev.photoUrls[0] && (
                <img
                  src={ev.photoUrls[0]}
                  alt={ev.title}
                  className="h-40 w-full object-cover border-b border-beige-200"
                />
              )}
              <div className="p-5 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-navy-600">
                    {categoryLabelMap.get(ev.category) || ev.category.replace('_', ' ')}
                  </span>
                  <EventStatusBadge status={ev.status} />
                </div>
                <h3 className="mt-2 font-serif text-xl font-bold text-navy-900">{ev.title}</h3>
                <p className="mt-1.5 text-xs text-slate-600 line-clamp-3">{ev.description}</p>

                <div className="mt-4 space-y-1.5 text-xs text-slate-600">
                  <p className="flex items-center gap-2">
                    <CalendarDays className="h-3.5 w-3.5 text-navy-700" />
                    {new Date(ev.startAt).toLocaleString('en-IN', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                  <p className="flex items-center gap-2">
                    <MapPin className="h-3.5 w-3.5 text-navy-700" />
                    {ev.venue}
                  </p>
                  <p className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 text-navy-700" />
                    {ev.organizerUids.length} organising members • {eventTasks.length} linked tasks
                  </p>
                </div>
              </div>

              <div className="border-t border-beige-200 bg-beige-50/70 px-5 py-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setSelectedEvent(ev)}
                  className="text-xs font-semibold text-navy-800 hover:underline"
                >
                  View Schedule &amp; Files
                </button>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => openEditModal(ev)}
                    className="text-xs font-semibold text-slate-600 hover:text-navy-900"
                  >
                    Edit
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {filteredEvents.length === 0 && (
          <div className="portal-card p-10 text-center col-span-full text-sm text-slate-500">
            No events match this filter yet.
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="portal-card max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <EventStatusBadge status={selectedEvent.status} />
                <h2 className="mt-2 font-serif text-2xl font-bold text-navy-900">
                  {selectedEvent.title}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {selectedEvent.venue} • {new Date(selectedEvent.startAt).toLocaleString('en-IN')}{' '}
                  to {new Date(selectedEvent.endAt).toLocaleString('en-IN')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-4 text-sm text-slate-700 whitespace-pre-line">
              {selectedEvent.description}
            </p>

            {/* Organizers */}
            <div className="mt-6">
              <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                Organising Members
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {selectedEvent.organizerUids.map((uid) => {
                  const m = members.find((x) => x.uid === uid);
                  return (
                    <div
                      key={uid}
                      className="inline-flex items-center gap-2 rounded-full border border-beige-200 bg-beige-50 px-3 py-1 text-xs"
                    >
                      <MemberAvatar name={m?.name || uid} avatarUrl={m?.avatarUrl} size="sm" />
                      <span className="font-medium text-navy-900">{m?.name || uid}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Schedule */}
            {selectedEvent.schedule.length > 0 && (
              <div className="mt-6">
                <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                  Event Schedule
                </h3>
                <div className="mt-2 space-y-2">
                  {selectedEvent.schedule.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-beige-200 bg-beige-50 px-4 py-2.5 flex flex-wrap justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold text-navy-800 mr-2">
                          {item.timeLabel}
                        </span>
                        <span className="font-semibold text-navy-900">{item.title}</span>
                      </div>
                      {item.speakerOrLead && (
                        <span className="text-slate-600">{item.speakerOrLead}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Attachments */}
            {selectedEvent.attachments.length > 0 && (
              <div className="mt-6">
                <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                  Documents &amp; Circulars
                </h3>
                <div className="mt-2 space-y-1.5">
                  {selectedEvent.attachments.map((att, idx) => (
                    <a
                      key={idx}
                      href={att.url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-2 rounded-lg border border-beige-200 px-3 py-2 text-xs font-medium text-navy-800 hover:bg-beige-100"
                    >
                      <FileText className="h-4 w-4" />
                      {att.name}
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Photos */}
            {selectedEvent.photoUrls.length > 0 && (
              <div className="mt-6">
                <h3 className="text-xs font-bold uppercase tracking-wider text-navy-800">
                  Event Photographs
                </h3>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {selectedEvent.photoUrls.map((url, idx) => (
                    <a key={idx} href={url} target="_blank" rel="noreferrer">
                      <img
                        src={url}
                        alt={`Event asset ${idx + 1}`}
                        className="h-24 w-full rounded-xl object-cover border border-beige-200"
                      />
                    </a>
                  ))}
                </div>
              </div>
            )}

            {/* Participation, Team/Individual Registration, Round Submission & Results */}
            {identity && (
              <EventParticipationSection
                event={selectedEvent}
                uid={identity.uid}
                userName={profile?.name || identity.email || 'Member'}
                userEmail={identity.email || ''}
                myRegistration={
                  eventRegistrations.find(
                    (r) => r.eventId === selectedEvent.id && r.uid === identity.uid,
                  ) || null
                }
                formDefinitions={formDefinitions}
                publishedResults={competitionResults}
              />
            )}

            {effectiveRole === 'super_admin' && (
              <div className="mt-6 border-t border-beige-200 pt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleDelete(selectedEvent.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Event
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Event Editor Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <form
            onSubmit={handleSave}
            className="portal-card max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {editingId ? 'Edit Event' : 'Create Society Event'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="text-xs font-semibold uppercase text-navy-800">Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="input-field mt-1"
                  placeholder="Annual Medical Humanities Symposium"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="input-field mt-1"
                >
                  {enabledEventCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                  {!enabledEventCategories.some((c) => c.id === category) && (
                    <option value={category}>{categoryLabelMap.get(category) || category}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Venue</label>
                <input
                  required
                  list="sampriti-venues"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  className="input-field mt-1"
                />
                <datalist id="sampriti-venues">
                  {config.taxonomy.defaultVenues.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Start</label>
                <input
                  type="datetime-local"
                  required
                  value={startAt}
                  onChange={(e) => setStartAt(e.target.value)}
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">End</label>
                <input
                  type="datetime-local"
                  required
                  value={endAt}
                  onChange={(e) => setEndAt(e.target.value)}
                  className="input-field mt-1"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Description</label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="input-field mt-1"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-beige-200 bg-beige-50 p-3 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-navy-800">
                <input
                  type="checkbox"
                  checked={manualOverride}
                  onChange={(e) => setManualOverride(e.target.checked)}
                />
                Manual Status Override
              </label>
              {manualOverride && (
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as EventStatus)}
                  className="input-field w-40 py-1.5"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="ongoing">Ongoing</option>
                  <option value="completed">Completed</option>
                </select>
              )}
            </div>

            {/* Organizers */}
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">
                Organising Members
              </label>
              <div className="mt-1.5 max-h-32 overflow-y-auto rounded-xl border border-beige-200 p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {members.map((m) => (
                  <label key={m.uid} className="flex items-center gap-2 text-xs p-1 rounded hover:bg-beige-50">
                    <input
                      type="checkbox"
                      checked={organizerUids.includes(m.uid)}
                      onChange={() => toggleOrganizer(m.uid)}
                    />
                    <span className="truncate font-medium text-navy-900">{m.name}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Schedule */}
            <div>
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold uppercase text-navy-800">Schedule</label>
                <button type="button" onClick={addScheduleRow} className="text-xs font-semibold text-navy-700 hover:underline">
                  + Add Slot
                </button>
              </div>
              <div className="mt-1.5 space-y-2">
                {schedule.map((item, idx) => (
                  <div key={item.id} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      placeholder="10:00 AM"
                      value={item.timeLabel}
                      onChange={(e) =>
                        setSchedule((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, timeLabel: e.target.value } : s)),
                        )
                      }
                      className="input-field py-1.5 text-xs"
                    />
                    <input
                      placeholder="Session title"
                      value={item.title}
                      onChange={(e) =>
                        setSchedule((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, title: e.target.value } : s)),
                        )
                      }
                      className="input-field py-1.5 text-xs"
                    />
                    <input
                      placeholder="Speaker / Lead"
                      value={item.speakerOrLead || ''}
                      onChange={(e) =>
                        setSchedule((prev) =>
                          prev.map((s, i) =>
                            i === idx ? { ...s, speakerOrLead: e.target.value } : s,
                          ),
                        )
                      }
                      className="input-field py-1.5 text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="btn-secondary cursor-pointer text-xs justify-center">
                <FileText className="h-4 w-4" />
                Attach Document
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadAsset(f, false);
                  }}
                />
              </label>
              <label className="btn-secondary cursor-pointer text-xs justify-center">
                <ImageIcon className="h-4 w-4" />
                Upload Photo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadAsset(f, true);
                  }}
                />
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button type="button" onClick={() => setShowEditor(false)} className="btn-ghost">
                Cancel
              </button>
              <button type="submit" disabled={busy} className="btn-primary">
                {busy ? 'Saving...' : 'Save Event'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
