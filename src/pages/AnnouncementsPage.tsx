import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Lock,
  Megaphone,
  Pin,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { usePortalData } from '@/contexts/PortalDataContext';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { backendApi } from '@/services/functions/backendApi';
import { formatFriendlyError } from '@/utils/errorMessages';
import { buildAnnouncementComplianceCsv } from '@/utils/notificationEngine';
import { formatDisplayDate, formatDisplayDateTime } from '@/utils/dateFormat';
import type {
  AnnouncementAudienceScope,
  AnnouncementPriority,
  MemberProfile,
  SocietyAnnouncement,
} from '@/types/domain';

const PRIORITY_BADGE: Record<AnnouncementPriority, { label: string; className: string }> = {
  urgent: {
    label: 'Urgent',
    className: 'border-rose-300 bg-rose-50 text-rose-800',
  },
  important: {
    label: 'Important',
    className: 'border-amber-300 bg-amber-50 text-amber-900',
  },
  general: {
    label: 'General',
    className: 'border-beige-300 bg-beige-100 text-navy-800',
  },
};

export const AnnouncementsPage: React.FC = () => {
  const {
    scopedAnnouncements: announcements,
    announcementAcknowledgements,
    members,
    projects,
    scopedEvents: events,
    hasPermission,
    isViewingHistoricalSession,
    selectedSession,
  } = usePortalData();
  const { profile, effectiveRole } = useAuth();
  const { config } = useConfiguration();

  const canManageAnnouncements =
    hasPermission('announcements.manage') && !isViewingHistoricalSession;
  const uid = profile?.uid || '';
  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members],
  );
  const categories = config.taxonomy.announcementCategories;

  const [priorityFilter, setPriorityFilter] = useState<'all' | AnnouncementPriority>('all');
  const [ackFilter, setAckFilter] = useState<'all' | 'pending_mine'>('all');

  const [showModal, setShowModal] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] = useState<SocietyAnnouncement | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<SocietyAnnouncement['category']>(
    categories[0]?.id || 'general',
  );
  const [priority, setPriority] = useState<AnnouncementPriority>('general');
  const [audienceScope, setAudienceScope] = useState<AnnouncementAudienceScope>('all_members');
  const [audienceProjectId, setAudienceProjectId] = useState('');
  const [requireAcknowledgement, setRequireAcknowledgement] = useState(false);
  const [acknowledgementDeadline, setAcknowledgementDeadline] = useState('');
  const [bumpRevision, setBumpRevision] = useState(false);
  const [eventId, setEventId] = useState('');
  const [pinned, setPinned] = useState(false);

  const [expandedComplianceId, setExpandedComplianceId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const openCreateModal = () => {
    setEditingAnnouncement(null);
    setTitle('');
    setBody('');
    setCategory(categories[0]?.id || 'general');
    setPriority('general');
    setAudienceScope('all_members');
    setAudienceProjectId(projects[0]?.id || '');
    setRequireAcknowledgement(false);
    setAcknowledgementDeadline('');
    setBumpRevision(false);
    setEventId('');
    setPinned(false);
    setShowModal(true);
  };

  const openEditModal = (ann: SocietyAnnouncement) => {
    setEditingAnnouncement(ann);
    setTitle(ann.title);
    setBody(ann.body);
    setCategory(ann.category);
    setPriority(ann.priority || 'general');
    setAudienceScope(ann.audienceScope || 'all_members');
    setAudienceProjectId(ann.audienceProjectId || projects[0]?.id || '');
    setRequireAcknowledgement(Boolean(ann.requireAcknowledgement));
    setAcknowledgementDeadline(
      ann.acknowledgementDeadline ? ann.acknowledgementDeadline.slice(0, 16) : '',
    );
    setBumpRevision(false);
    setEventId(ann.eventId || '');
    setPinned(ann.pinned);
    setShowModal(true);
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const targetProj = projects.find((p) => p.id === audienceProjectId);
      await backendApi.publishAnnouncement({
        announcementId: editingAnnouncement?.id,
        title,
        body,
        category,
        eventId: eventId || undefined,
        pinned,
        priority,
        audienceScope,
        audienceProjectId: audienceScope === 'project_participants' ? audienceProjectId : undefined,
        audienceProjectTitle:
          audienceScope === 'project_participants' ? targetProj?.title : undefined,
        requireAcknowledgement,
        acknowledgementDeadline:
          requireAcknowledgement && acknowledgementDeadline
            ? new Date(acknowledgementDeadline).toISOString()
            : undefined,
        bumpRevision: editingAnnouncement ? bumpRevision : false,
      });
      setShowModal(false);
      setMessage({
        type: 'ok',
        text: editingAnnouncement
          ? bumpRevision
            ? 'Revised announcement published with incremented version and fresh notification.'
            : 'Announcement updated cleanly.'
          : 'Announcement published to target audience.',
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text: formatFriendlyError(err, 'Unable to publish announcement.', 'Announcements.publish').friendlyMessage,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAcknowledge = async (ann: SocietyAnnouncement) => {
    setAckingId(ann.id);
    setMessage(null);
    try {
      await backendApi.acknowledgeAnnouncement({ announcementId: ann.id });
      setMessage({
        type: 'ok',
        text: `Explicit acknowledgement recorded for "${ann.title}" (v${ann.announcementVersion || 1}).`,
      });
    } catch (err) {
      setMessage({
        type: 'err',
        text: formatFriendlyError(err, 'Could not record acknowledgement.', 'Announcements.ack').friendlyMessage,
      });
    } finally {
      setAckingId(null);
    }
  };

  const handleDelete = async (announcementId: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await backendApi.deleteAnnouncement({ announcementId });
      setMessage({ type: 'ok', text: 'Announcement deleted.' });
    } catch (err) {
      setMessage({
        type: 'err',
        text: formatFriendlyError(err, 'Unable to delete announcement.', 'Announcements.delete').friendlyMessage,
      });
    } finally {
      setBusy(false);
    }
  };

  const getAudienceMembersForAnnouncement = (ann: SocietyAnnouncement): MemberProfile[] => {
    const scope = ann.audienceScope || 'all_members';
    if (scope === 'staff_only') {
      return activeMembers.filter(
        (m) => m.role === 'super_admin' || m.role === 'secretary',
      );
    }
    if (scope === 'project_participants' && ann.audienceProjectId) {
      const proj = projects.find((p) => p.id === ann.audienceProjectId);
      if (!proj) return [];
      const set = new Set([...proj.coordinatorUids, ...proj.participantMemberUids]);
      return activeMembers.filter((m) => set.has(m.uid));
    }
    return activeMembers;
  };

  const handleDownloadCsv = (ann: SocietyAnnouncement) => {
    const audienceMembers = getAudienceMembersForAnnouncement(ann);
    const csv = buildAnnouncementComplianceCsv({
      announcement: ann,
      audienceMembers,
      acknowledgements: announcementAcknowledgements,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sampriti_ack_${ann.id}_v${ann.announcementVersion || 1}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const visibleAnnouncements = useMemo(() => {
    return announcements.filter((a) => {
      if (priorityFilter !== 'all' && (a.priority || 'general') !== priorityFilter) {
        return false;
      }
      if (ackFilter === 'pending_mine') {
        if (!a.requireAcknowledgement) return false;
        const ver = a.announcementVersion || 1;
        const acked = announcementAcknowledgements.some(
          (ack) => ack.announcementId === a.id && ack.announcementVersion === ver && ack.uid === uid,
        );
        if (acked) return false;
      }
      return true;
    });
  }, [announcements, priorityFilter, ackFilter, announcementAcknowledgements, uid]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700">
            Official Notice Board
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900">
            Announcements &amp; Circulars
          </h1>
          <p className="text-sm text-slate-600">
            Audience-scoped society circulars with priority banners and versioned acknowledgement receipts.
          </p>
        </div>

        {canManageAnnouncements && (
          <button type="button" onClick={openCreateModal} className="btn-primary">
            <Plus className="h-4 w-4" />
            Publish Notice
          </button>
        )}
      </div>

      {isViewingHistoricalSession && selectedSession && (
        <div className="rounded-xl border border-navy-200 bg-navy-50 px-4 py-3 text-xs text-navy-900 flex items-center gap-2">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            Historical session archive (<strong>{selectedSession.label}</strong>): announcements shown below belong to that academic cycle and are read-only.
          </span>
        </div>
      )}

      {message && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            message.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {message.text}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'urgent', 'important', 'general'] as const).map((pf) => (
          <button
            key={pf}
            type="button"
            onClick={() => setPriorityFilter(pf)}
            className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
              priorityFilter === pf
                ? 'bg-navy-900 border-navy-900 text-white'
                : 'bg-white border-beige-300 text-navy-800 hover:bg-beige-100'
            }`}
          >
            {pf === 'all' ? 'All Priorities' : PRIORITY_BADGE[pf].label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setAckFilter((prev) => (prev === 'all' ? 'pending_mine' : 'all'))}
          className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${
            ackFilter === 'pending_mine'
              ? 'bg-amber-700 border-amber-700 text-white'
              : 'bg-white border-beige-300 text-navy-800 hover:bg-beige-100'
          }`}
        >
          Pending My Acknowledgement
        </button>
      </div>

      {/* Announcements List */}
      <div className="space-y-4">
        {visibleAnnouncements.map((a) => {
          const prio: AnnouncementPriority = a.priority || 'general';
          const prioMeta = PRIORITY_BADGE[prio];
          const ver = a.announcementVersion || 1;
          const myCurrentAck = announcementAcknowledgements.find(
            (ack) => ack.announcementId === a.id && ack.announcementVersion === ver && ack.uid === uid,
          );
          const myEarlierAck = !myCurrentAck
            ? announcementAcknowledgements
              .filter((ack) => ack.announcementId === a.id && ack.uid === uid)
              .sort((x, y) => y.announcementVersion - x.announcementVersion)[0]
            : undefined;

          const audienceMembers = canManageAnnouncements ? getAudienceMembersForAnnouncement(a) : [];
          const ackedForCurrentVer = canManageAnnouncements
            ? announcementAcknowledgements.filter(
              (ack) => ack.announcementId === a.id && ack.announcementVersion === ver,
            )
            : [];
          const ackedUidSet = new Set(ackedForCurrentVer.map((x) => x.uid));
          const ackPct =
            audienceMembers.length > 0
              ? Math.round((ackedUidSet.size / audienceMembers.length) * 100)
              : 0;
          const isExpanded = expandedComplianceId === a.id;

          return (
            <article
              key={a.id}
              className={`portal-card p-6 space-y-4 ${
                prio === 'urgent'
                  ? 'border-l-4 border-l-rose-700'
                  : a.pinned
                    ? 'border-l-4 border-l-navy-800'
                    : ''
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase ${prioMeta.className}`}
                    >
                      {prio === 'urgent' && <AlertTriangle className="h-3 w-3" />}
                      {prioMeta.label}
                    </span>
                    {a.pinned && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-navy-800 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        <Pin className="h-3 w-3" />
                        Pinned
                      </span>
                    )}
                    <span className="rounded-full bg-beige-200 px-2.5 py-0.5 text-[11px] font-semibold text-navy-900">
                      {a.category}
                    </span>
                    <span className="rounded-full border border-beige-300 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700">
                      {a.audienceScope === 'staff_only'
                        ? 'Administrative Staff'
                        : a.audienceScope === 'project_participants'
                          ? `Project: ${a.audienceProjectTitle || a.audienceProjectId || 'Team'}`
                          : 'All Society Members'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">v{ver}</span>
                    {a.requireAcknowledgement && (
                      <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                        Acknowledgement Required
                        {a.acknowledgementDeadline ? ` by ${formatDisplayDate(a.acknowledgementDeadline)}` : ''}
                      </span>
                    )}
                  </div>
                  <h2 className="font-serif text-xl font-bold text-navy-900">{a.title}</h2>
                </div>

                {canManageAnnouncements && (
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {a.requireAcknowledgement && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedComplianceId((prev) => (prev === a.id ? null : a.id))
                        }
                        className="btn-secondary text-xs px-2.5 py-1.5"
                      >
                        <Users className="h-3.5 w-3.5" />
                        {isExpanded ? 'Hide Tracking' : `Receipts (${ackedUidSet.size}/${audienceMembers.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openEditModal(a)}
                      className="rounded-lg border border-beige-200 p-2 text-navy-800 hover:bg-beige-100"
                      title="Edit or issue revised notice"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    {(effectiveRole === 'super_admin' || a.authorUid === profile?.uid) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(a.id)}
                        className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50"
                        title="Delete announcement"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">{a.body}</p>

              {/* Explicit Member Acknowledgement Bar (Never Auto-Acknowledges on View) */}
              {a.requireAcknowledgement && (
                <div className="rounded-xl border border-beige-200 bg-beige-50/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  {myCurrentAck ? (
                    <div className="flex items-center gap-2 text-xs text-emerald-800 font-semibold">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                      <span>
                        Acknowledged (v{ver}) on {formatDisplayDateTime(myCurrentAck.acknowledgedAt)}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-0.5 text-xs">
                        <p className="font-semibold text-navy-900 flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-amber-700" />
                          Explicit confirmation requested
                          {a.acknowledgementDeadline
                            ? ` before ${formatDisplayDate(a.acknowledgementDeadline)}`
                            : ''}
                        </p>
                        {myEarlierAck && (
                          <p className="text-[11px] text-amber-900">
                            Notice revised to v{ver}. Your earlier v{myEarlierAck.announcementVersion} confirmation remains archived; please confirm the latest revision.
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={ackingId === a.id || isViewingHistoricalSession}
                        onClick={() => void handleAcknowledge(a)}
                        className="btn-primary text-xs shrink-0"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {ackingId === a.id ? 'Recording...' : 'Acknowledge Notice'}
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Admin Compliance Metrics & Export */}
              {canManageAnnouncements && a.requireAcknowledgement && isExpanded && (
                <div className="rounded-xl border border-navy-200 bg-navy-50/50 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span>
                        <strong>Audience:</strong> {audienceMembers.length}
                      </span>
                      <span className="text-emerald-800">
                        <strong>Acknowledged (v{ver}):</strong> {ackedUidSet.size}
                      </span>
                      <span className="text-amber-900">
                        <strong>Pending:</strong> {Math.max(0, audienceMembers.length - ackedUidSet.size)}
                      </span>
                      <span className="font-mono font-bold text-navy-900">{ackPct}% complete</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadCsv(a)}
                      className="btn-secondary text-xs px-2.5 py-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Compliance CSV
                    </button>
                  </div>

                  <div className="max-h-56 overflow-y-auto rounded-lg border border-beige-200 bg-white">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-beige-200 bg-beige-50 text-[10px] uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="py-2 px-3">Member</th>
                          <th className="py-2 px-3">Designation</th>
                          <th className="py-2 px-3">Status (v{ver})</th>
                          <th className="py-2 px-3">Recorded At</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-beige-100">
                        {audienceMembers.map((m) => {
                          const receipt = ackedForCurrentVer.find((r) => r.uid === m.uid);
                          return (
                            <tr key={m.uid}>
                              <td className="py-2 px-3 font-semibold text-navy-900">{m.name}</td>
                              <td className="py-2 px-3 text-slate-600">{m.designation}</td>
                              <td className="py-2 px-3">
                                {receipt ? (
                                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                    Acknowledged
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                    Pending
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                                {receipt ? formatDisplayDateTime(receipt.acknowledgedAt) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                <span>
                  Published by <strong className="text-navy-900">{a.authorName}</strong>
                </span>
                <span>• {formatDisplayDate(a.publishedAt)}</span>
                {a.lastRevisedAt && <span>• Revised {formatDisplayDate(a.lastRevisedAt)}</span>}
              </div>
            </article>
          );
        })}

        {visibleAnnouncements.length === 0 && (
          <div className="portal-card p-10 text-center text-slate-500">
            <Megaphone className="mx-auto h-8 w-8 mb-2 opacity-60" />
            {ackFilter === 'pending_mine'
              ? 'No announcements are waiting for your acknowledgement.'
              : 'No announcements match the selected filters.'}
          </div>
        )}
      </div>

      {/* Create / Revise Announcement Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 overflow-y-auto">
          <div className="portal-card w-full max-w-xl p-6 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {editingAnnouncement ? 'Update / Revise Notice' : 'Publish Official Notice'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-beige-100"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handlePublish} className="space-y-4">
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Headline</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="input-field mt-1"
                  placeholder="Call for Manuscript Submissions — Winter Issue"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="input-field mt-1"
                  >
                    {categories
                      .filter((c) => c.enabled)
                      .map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                    className="input-field mt-1"
                  >
                    <option value="general">General</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">Audience</label>
                  <select
                    value={audienceScope}
                    onChange={(e) =>
                      setAudienceScope(e.target.value as AnnouncementAudienceScope)
                    }
                    className="input-field mt-1"
                  >
                    <option value="all_members">All Active Members</option>
                    <option value="staff_only">Staff Only (Sec / Admin)</option>
                    <option value="project_participants">Project Participants</option>
                  </select>
                </div>
              </div>

              {audienceScope === 'project_participants' && (
                <div>
                  <label className="text-xs font-semibold uppercase text-navy-800">
                    Target Project
                  </label>
                  <select
                    required
                    value={audienceProjectId}
                    onChange={(e) => setAudienceProjectId(e.target.value)}
                    className="input-field mt-1"
                  >
                    <option value="">Select project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">
                  Linked Event (Optional)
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

              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Notice Body</label>
                <textarea
                  rows={5}
                  required
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="input-field mt-1"
                />
              </div>

              <div className="space-y-2 rounded-xl border border-beige-200 bg-beige-50/70 p-3.5 text-xs">
                <label className="flex items-center gap-2 font-semibold text-navy-900">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                  />
                  Pin this notice to the top of Announcements
                </label>
                <label className="flex items-center gap-2 font-semibold text-navy-900">
                  <input
                    type="checkbox"
                    checked={requireAcknowledgement}
                    onChange={(e) => setRequireAcknowledgement(e.target.checked)}
                  />
                  Require explicit member acknowledgement receipt
                </label>
                {requireAcknowledgement && (
                  <div className="pt-1">
                    <label className="text-[11px] font-semibold uppercase text-navy-800">
                      Acknowledgement Deadline (Optional)
                    </label>
                    <input
                      type="datetime-local"
                      value={acknowledgementDeadline}
                      onChange={(e) => setAcknowledgementDeadline(e.target.value)}
                      className="input-field mt-1 text-xs"
                    />
                  </div>
                )}
                {editingAnnouncement && (
                  <label className="flex items-center gap-2 font-semibold text-amber-900 pt-1">
                    <input
                      type="checkbox"
                      checked={bumpRevision}
                      onChange={(e) => setBumpRevision(e.target.checked)}
                    />
                    Material Revision: bump version to v{(editingAnnouncement.announcementVersion || 1) + 1} (preserves v{editingAnnouncement.announcementVersion || 1} receipts and requests fresh acknowledgement)
                  </label>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">
                  Cancel
                </button>
                <button type="submit" disabled={busy} className="btn-primary">
                  {busy ? 'Publishing...' : editingAnnouncement ? 'Save & Publish' : 'Publish Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
