import { resolveEffectivePermissions } from '@/config/permissionCatalog';
import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Building2,
  Calendar,
  ChevronRight,
  Clock,
  FileText,
  Filter,
  Gavel,
  History,
  ListChecks,
  MapPin,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_MEETING_CONFIG } from '@/config/defaultPortalConfig';
import { backendApi } from '@/services/functions/backendApi';
import { formatDateInTimezone, resolveOperationalTimezone } from '@/utils/deadlineEngine';
import {
  buildMeetingContinuitySuggestions,
  computeDeterministicRoomSlots,
  getMeetingStatusTone,
} from '@/utils/meetingEngine';
import { zonedDateTimeToIso } from '@/utils/calendarEngine';
import { formatFriendlyError } from '@/utils/errorMessages';
import type {
  MeetingAgendaItem,
  MeetingAudienceType,
  MeetingFormat,
  MeetingVisibility,
  MinutesApprovalWorkflowMode,
} from '@/types/domain';

type DirectoryTab =
  | 'upcoming'
  | 'my_meetings'
  | 'proposals'
  | 'awaiting_approval'
  | 'ongoing'
  | 'completed'
  | 'pending_minutes'
  | 'followup_actions'
  | 'resolutions'
  | 'archived';

const DIRECTORY_TABS: Array<{ id: DirectoryTab; label: string }> = [
  { id: 'upcoming', label: 'Upcoming Meetings' },
  { id: 'my_meetings', label: 'My Meetings' },
  { id: 'proposals', label: 'Meeting Proposals' },
  { id: 'awaiting_approval', label: 'Awaiting Approval' },
  { id: 'ongoing', label: 'Ongoing Meetings' },
  { id: 'completed', label: 'Completed' },
  { id: 'pending_minutes', label: 'Pending Minutes' },
  { id: 'followup_actions', label: 'Follow-up Actions' },
  { id: 'resolutions', label: 'Resolution Register' },
  { id: 'archived', label: 'Archived' },
];

export const MeetingsPage: React.FC = () => {
  const navigate = useNavigate();
  const { gateState, profile } = useAuth();
  const { config } = useConfiguration();
  const {
    meetings,
    meetingsMeta,
    loadMoreMeetings,
    meetingResolutions,
    meetingActionItems,
    roomBookings,
    roleDefinitions,
    members,
    projects,
    teams,
    sessions,
    activeSession,
    selectedSessionId,
    hasPermission,
    isViewingHistoricalSession,
  } = usePortalData();

  const uid = profile?.uid || '';
  const mtgCfg = config.meetingConfig || DEFAULT_MEETING_CONFIG;
  const timeZone = resolveOperationalTimezone(config.dashboardPreferences?.operationalTimezone);
  const canDirectSchedule = hasPermission('meetings.schedule') || hasPermission('meetings.manage');
  const canApproveProposals = hasPermission('meetings.approve') || hasPermission('meetings.manage');
  const canPropose = mtgCfg.allowMemberProposals && hasPermission('meetings.propose');

  const [tab, setTab] = useState<DirectoryTab>('upcoming');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showFilters, setShowFilters] = useState(false);

  // Proposal / Schedule Modal
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState<'propose' | 'schedule'>('propose');
  const [title, setTitle] = useState('');
  const [purpose, setPurpose] = useState('');
  const [categoryId, setCategoryId] = useState(mtgCfg.categories[0]?.id || 'editorial');
  const [format, setFormat] = useState<MeetingFormat>('physical');
  const [visibility, setVisibility] = useState<MeetingVisibility>('all_members');
  const [dateKey, setDateKey] = useState(() => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState('15:00');
  const [endTime, setEndTime] = useState('16:30');
  const [roomId, setRoomId] = useState(mtgCfg.rooms[0]?.id || '');
  const [customVenue, setCustomVenue] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [audienceType, setAudienceType] = useState<MeetingAudienceType>('entire_society');
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedMemberUids, setSelectedMemberUids] = useState<string[]>([]);
  const [committee, setCommittee] = useState<string[]>([]);
  const [minutesMode, setMinutesMode] = useState<MinutesApprovalWorkflowMode>(mtgCfg.defaultMinutesApprovalMode);
  const [creditsEnabled, setCreditsEnabled] = useState(false);
  const [presentCredits, setPresentCredits] = useState(mtgCfg.defaultPresentCredits);
  const [maxCredits, setMaxCredits] = useState(mtgCfg.defaultMaxAttendanceCredits);
  const [supportingNotes, setSupportingNotes] = useState('');
  const [initialAgenda, setInitialAgenda] = useState<MeetingAgendaItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const continuity = useMemo(
    () =>
      buildMeetingContinuitySuggestions({
        meetings,
        resolutions: meetingResolutions,
        actionItems: meetingActionItems,
      }),
    [meetings, meetingResolutions, meetingActionItems],
  );

  const roomConflictSlots = useMemo(() => {
    if (!roomId || format === 'online') return [];
    const startIso = zonedDateTimeToIso(dateKey, startTime, timeZone);
    const endIso = zonedDateTimeToIso(dateKey, endTime, timeZone);
    const wanted = computeDeterministicRoomSlots(startIso, endIso, timeZone).map((s) => `${roomId}__${s.slotKey}`);
    return roomBookings.filter((b) => b.status === 'confirmed' && wanted.includes(b.id));
  }, [roomId, format, dateKey, startTime, endTime, timeZone, roomBookings]);

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return meetings.filter((m) => {
      if (selectedSessionId && selectedSessionId !== 'all' && m.sessionId && m.sessionId !== selectedSessionId) {
        return false;
      }
      if (tab === 'upcoming' && !['scheduled', 'approved', 'in_progress'].includes(m.status)) return false;
      if (
        tab === 'my_meetings' &&
        !m.invitedUids.includes(uid) &&
        m.organizerUid !== uid &&
        m.proposedByUid !== uid &&
        m.chairpersonUid !== uid
      ) {
        return false;
      }
      if (tab === 'proposals' && !['proposed', 'awaiting_approval', 'changes_requested', 'rejected'].includes(m.status)) {
        return false;
      }
      if (tab === 'awaiting_approval' && !['proposed', 'awaiting_approval', 'changes_requested'].includes(m.status)) {
        return false;
      }
      if (tab === 'ongoing' && m.status !== 'in_progress') return false;
      if (tab === 'completed' && !['completed', 'finalized'].includes(m.status)) return false;
      if (
        tab === 'pending_minutes' &&
        !['completed', 'minutes_pending', 'minutes_under_review'].includes(m.status) &&
        m.minutesStatus !== 'under_review' &&
        m.minutesStatus !== 'draft'
      ) {
        return false;
      }
      if (tab === 'archived' && m.status !== 'archived') return false;

      if (categoryFilter !== 'all' && m.categoryId !== categoryFilter) return false;
      if (projectFilter !== 'all' && m.projectId !== projectFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (q) {
        const hay = `${m.referenceNumber} ${m.title} ${m.purpose} ${m.venueName} ${m.organizerName} ${m.categoryLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [meetings, selectedSessionId, tab, uid, categoryFilter, projectFilter, statusFilter, search]);

  const openCreator = (mode: 'propose' | 'schedule') => {
    setModalMode(mode);
    setTitle('');
    setPurpose('');
    setInitialAgenda([]);
    setCreditsEnabled(false);
    setBanner(null);
    setShowModal(true);
  };

  const resolveInvitedUids = (): string[] => {
    const activeUids = members.filter((m) => m.status === 'active').map((m) => m.uid);
    if (audienceType === 'entire_society') return activeUids;
    if (audienceType === 'office_bearers') {
      return members
        .filter((m) => m.status === 'active' && (m.role === 'super_admin' || m.role === 'secretary' || Boolean(m.customRoleId)))
        .map((m) => m.uid);
    }
    if (audienceType === 'project_participants' && selectedProjectId) {
      const p = projects.find((x) => x.id === selectedProjectId);
      return p ? Array.from(new Set([...p.participantMemberUids, uid])) : [uid];
    }
    if (audienceType === 'selected_teams') {
      const tUids = teams
        .filter((t) => selectedTeamIds.includes(t.id))
        .flatMap((t) => [t.leaderUid, ...(t.memberUids || [])].filter(Boolean) as string[]);
      return Array.from(new Set([...tUids, uid]));
    }
    return Array.from(new Set([...selectedMemberUids, uid]));
  };

  const handleSubmitMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const startAt = zonedDateTimeToIso(dateKey, startTime, timeZone);
      const endAt = zonedDateTimeToIso(dateKey, endTime, timeZone);
      const cat = mtgCfg.categories.find((c) => c.id === categoryId) || mtgCfg.categories[0];
      const room = mtgCfg.rooms.find((r) => r.id === roomId);
      const proj = projects.find((p) => p.id === selectedProjectId);
      const invited = resolveInvitedUids();

      const res = await backendApi.createOrProposeMeetingSpark({
        title,
        purpose,
        categoryId: cat?.id || 'other',
        categoryLabel: cat?.label || 'Other',
        mode: modalMode,
        format,
        visibility: modalMode === 'propose' ? (visibility === 'executive_only' ? 'all_members' : visibility) : visibility,
        startAt,
        endAt,
        timezone: timeZone,
        roomId: format !== 'online' ? room?.id : undefined,
        venueName: format === 'online' ? 'Online Meeting' : room?.name || customVenue || 'TBD',
        meetingUrl: meetingUrl.trim() || undefined,
        audienceType,
        invitedUids: invited,
        requiredUids: invited,
        optionalUids: [],
        teamIds: selectedTeamIds,
        projectId: proj?.id,
        projectTitle: proj?.title,
        sessionId: activeSession?.id || sessions.find((s) => s.status === 'active')?.id,
        sessionLabel: activeSession?.label,
        agendaItems: initialAgenda,
        minutesApprovalMode: modalMode === 'schedule' ? minutesMode : mtgCfg.defaultMinutesApprovalMode,
        minutesCommitteeUids: (modalMode === 'schedule' ? minutesMode : mtgCfg.defaultMinutesApprovalMode) === 'committee' ? committee : undefined,
        attendanceCreditPolicy: {
          enabled: modalMode === 'schedule' ? creditsEnabled : false,
          maxCredits,
          presentCredits,
          lateCredits: mtgCfg.defaultLateCredits,
          excusedCredits: 0,
          approverRole: 'super_admin',
        },
        allowedAttendanceMethods: mtgCfg.defaultAllowedAttendanceMethods,
        supportingNotes,
        referenceFormat: mtgCfg.referenceFormat,
        organizerName: profile?.name || 'Member',
      });

      setShowModal(false);
      setBanner({
        type: 'ok',
        text:
          modalMode === 'propose'
            ? `Meeting proposal ${res.referenceNumber} submitted for authorized approval.`
            : `Meeting ${res.referenceNumber} scheduled cleanly.`,
      });
      navigate(`/meetings/${res.id}`);
    } catch (err) {
      setBanner({ type: 'err', text: formatFriendlyError(err, 'Unable to save meeting.').friendlyMessage });
    } finally {
      setBusy(false);
    }
  };

  if (gateState !== 'authenticated') return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-navy-700">
            Institutional Governance &amp; Records
          </p>
          <h1 className="font-serif text-3xl font-bold text-navy-900">
            Meetings, Attendance &amp; Resolutions
          </h1>
          <p className="text-sm text-slate-600">
            Propose and schedule SAMPRITI meetings, reserve the Journal Society Room, record verified attendance, and approve official Minutes.
          </p>
        </div>

        {!isViewingHistoricalSession && (
          <div className="flex flex-wrap gap-2">
            {canPropose && (
              <button type="button" onClick={() => openCreator('propose')} className="btn-secondary text-xs">
                <Plus className="h-4 w-4" />
                Propose Meeting
              </button>
            )}
            {canDirectSchedule && (
              <button type="button" onClick={() => openCreator('schedule')} className="btn-primary text-xs">
                <Calendar className="h-4 w-4" />
                Schedule Meeting
              </button>
            )}
          </div>
        )}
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Meeting directory views">
        {DIRECTORY_TABS.filter((t) => t.id !== 'awaiting_approval' || canApproveProposals).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition ${
                active
                  ? 'bg-navy-900 border-navy-900 text-white'
                  : 'bg-white border-beige-300 text-navy-800 hover:bg-beige-100'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Search & Filters */}
      {tab !== 'followup_actions' && tab !== 'resolutions' && (
        <div className="portal-card p-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="md:col-span-5 relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by ref (SMP/...), title, venue, organizer..."
                className="input-field pl-8"
              />
            </div>
            <div className="md:col-span-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="input-field"
              >
                <option value="all">All Categories</option>
                {mtgCfg.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <select
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                className="input-field"
              >
                <option value="all">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowFilters((p) => !p)}
                className="btn-secondary"
              >
                <Filter className="h-3.5 w-3.5" /> Status
              </button>
            </div>
          </div>
          {showFilters && (
            <div className="pt-2 border-t border-beige-200 flex flex-wrap gap-2 items-center">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="input-field w-48"
              >
                <option value="all">All Statuses</option>
                <option value="proposed">Proposed</option>
                <option value="scheduled">Scheduled</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="minutes_under_review">Minutes Under Review</option>
                <option value="finalized">Finalized</option>
                <option value="cancelled">Cancelled</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          )}
        </div>
      )}

      {/* Follow-up Actions View */}
      {tab === 'followup_actions' && (
        <div className="portal-card p-5 space-y-3">
          <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-navy-700" />
            Meeting Follow-Up Action Items ({meetingActionItems.length})
          </h2>
          {meetingActionItems.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No follow-up action items assigned in your scope.</p>
          ) : (
            <div className="divide-y divide-beige-100 text-xs">
              {meetingActionItems.map((act) => (
                <div key={act.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-navy-900">{act.title}</p>
                    <p className="text-slate-600">
                      {act.meetingRef} • Assignee: {act.responsibleName} • Due: {formatDateInTimezone(act.dueDate, timeZone)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full border border-beige-300 bg-beige-50 px-2.5 py-0.5 text-[10px] font-bold uppercase text-navy-800">
                      {act.status.replace(/_/g, ' ')}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/meetings/${act.meetingId}`)}
                      className="btn-secondary text-[11px] px-2.5 py-1"
                    >
                      Open Meeting
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Resolution Register View */}
      {tab === 'resolutions' && (
        <div className="portal-card p-5 space-y-3">
          <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
            <Gavel className="h-5 w-5 text-navy-700" />
            Institutional Resolution Register ({meetingResolutions.length})
          </h2>
          {meetingResolutions.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No resolutions recorded yet.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {meetingResolutions.map((res) => (
                <div key={res.id} className="rounded-xl border border-beige-200 bg-beige-50/50 p-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-bold text-navy-900">
                      {res.referenceNumber} • {res.meetingRef}
                    </span>
                    <span className="rounded-full border border-navy-200 bg-white px-2.5 py-0.5 text-[10px] font-bold uppercase text-navy-800">
                      {res.status}
                    </span>
                  </div>
                  <p className="font-bold text-sm text-navy-900">{res.title}</p>
                  <p className="text-slate-700">{res.decisionText}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                    <span>
                      Authority: {res.approvedAuthority} • Date: {formatDateInTimezone(res.decisionDate, timeZone)}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate(`/meetings/${res.meetingId}`)}
                      className="text-navy-800 font-semibold hover:underline"
                    >
                      View Meeting →
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Meetings List */}
      {tab !== 'followup_actions' && tab !== 'resolutions' && (
        <div className="space-y-3">
          {filteredMeetings.length === 0 ? (
            <div className="portal-card p-10 text-center text-xs text-slate-500 space-y-2">
              <FileText className="mx-auto h-8 w-8 text-slate-400" />
              <p className="font-semibold text-navy-900">No meetings match this view.</p>
              <p>Try switching tabs or proposing/scheduling a new society meeting.</p>
            </div>
          ) : (
            filteredMeetings.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => navigate(`/meetings/${m.id}`)}
                className="w-full text-left portal-card p-4 sm:p-5 hover:border-navy-400 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase">
                    <span className="font-mono text-navy-800">{m.referenceNumber}</span>
                    <span className={`rounded-full border px-2 py-0.5 ${getMeetingStatusTone(m.status)}`}>
                      {m.status.replace(/_/g, ' ')}
                    </span>
                    <span className="rounded-full bg-beige-100 px-2 py-0.5 text-navy-800">
                      {m.categoryLabel}
                    </span>
                    {m.visibility === 'executive_only' && (
                      <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-rose-800">
                        Executive Only
                      </span>
                    )}
                    {m.attendanceCreditPolicy.enabled && (
                      <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-emerald-800">
                        Attendance Credits ({m.attendanceCreditPolicy.presentCredits} cr)
                      </span>
                    )}
                  </div>
                  <h3 className="font-serif text-lg font-bold text-navy-900 truncate">{m.title}</h3>
                  <p className="text-xs text-slate-600 line-clamp-1">{m.purpose}</p>
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDateInTimezone(m.startAt, timeZone)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {m.venueName}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {m.invitedUids.length} invited • Organizer: {m.organizerName}
                    </span>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-slate-400 shrink-0 self-end sm:self-center" />
              </button>
            ))
          )}
          {meetingsMeta.hasMore && (
            <div className="portal-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-amber-200 bg-amber-50/70">
              <p className="text-xs text-amber-900">
                Showing {meetingsMeta.loadedCount} loaded meetings (page limit reached; additional records exist).
              </p>
              <button type="button" onClick={loadMoreMeetings} className="btn-secondary text-xs shrink-0">
                Load More Meetings
              </button>
            </div>
          )}
        </div>
      )}

      {/* Propose / Schedule Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 overflow-y-auto">
          <div className="portal-card w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold text-navy-900">
                {modalMode === 'propose' ? 'Propose a Society Meeting' : 'Schedule Authorized Meeting'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-beige-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {roomConflictSlots.length > 0 && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
                <strong>Room Reservation Conflict:</strong> Confirmed reservation exists for{' '}
                {roomConflictSlots.map((c) => c.meetingRef).join(', ')}. Choose another time or venue.
              </div>
            )}

            <form onSubmit={handleSubmitMeeting} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="font-semibold uppercase text-navy-800">Meeting Title</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="input-field mt-1"
                    placeholder="e.g., Winter Edition Editorial Alignment"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold uppercase text-navy-800">Purpose &amp; Objectives</label>
                  <textarea
                    required
                    rows={2}
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="input-field mt-1"
                    placeholder="Concise meeting purpose and expected outcomes..."
                  />
                </div>

                <div>
                  <label className="font-semibold uppercase text-navy-800">Category</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input-field mt-1">
                    {mtgCfg.categories.filter((c) => c.enabled).map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold uppercase text-navy-800">Format</label>
                  <select value={format} onChange={(e) => setFormat(e.target.value as MeetingFormat)} className="input-field mt-1">
                    <option value="physical">Physical</option>
                    <option value="online">Online</option>
                    <option value="hybrid">Hybrid</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold uppercase text-navy-800">Date</label>
                  <input type="date" required value={dateKey} onChange={(e) => setDateKey(e.target.value)} className="input-field mt-1" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="font-semibold uppercase text-navy-800">Start</label>
                    <input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className="input-field mt-1" />
                  </div>
                  <div>
                    <label className="font-semibold uppercase text-navy-800">End</label>
                    <input type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} className="input-field mt-1" />
                  </div>
                </div>

                {format !== 'online' && (
                  <>
                    <div>
                      <label className="font-semibold uppercase text-navy-800">Society Room</label>
                      <select value={roomId} onChange={(e) => setRoomId(e.target.value)} className="input-field mt-1">
                        {mtgCfg.rooms.filter((r) => r.available).map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.capacity} seats)
                          </option>
                        ))}
                        <option value="">Other Custom Venue</option>
                      </select>
                    </div>
                    {!roomId && (
                      <div>
                        <label className="font-semibold uppercase text-navy-800">Custom Venue</label>
                        <input value={customVenue} onChange={(e) => setCustomVenue(e.target.value)} className="input-field mt-1" />
                      </div>
                    )}
                  </>
                )}

                {format !== 'physical' && (
                  <div>
                    <label className="font-semibold uppercase text-navy-800">Meeting Link (https://...)</label>
                    <input value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} className="input-field mt-1" placeholder="https://..." />
                  </div>
                )}

                <div>
                  <label className="font-semibold uppercase text-navy-800">Audience</label>
                  <select value={audienceType} onChange={(e) => setAudienceType(e.target.value as MeetingAudienceType)} className="input-field mt-1">
                    <option value="entire_society">Entire Active Society</option>
                    <option value="office_bearers">Office Bearers</option>
                    <option value="project_participants">Project Participants</option>
                    <option value="selected_teams">Selected Teams</option>
                    <option value="individual_members">Individual Members</option>
                  </select>
                </div>

                {modalMode === 'schedule' && (
                  <div>
                    <label className="font-semibold uppercase text-navy-800">Visibility</label>
                    <select value={visibility} onChange={(e) => setVisibility(e.target.value as MeetingVisibility)} className="input-field mt-1">
                      <option value="all_members">All Active Members</option>
                      <option value="invited_only">Invited Participants Only</option>
                      <option value="project_and_team">Project &amp; Team Scope</option>
                      <option value="executive_only">Executive Only (Restricted)</option>
                    </select>
                  </div>
                )}
              </div>

              {(audienceType === 'project_participants' || visibility === 'project_and_team') && (
                <div>
                  <label className="font-semibold uppercase text-navy-800">Linked Project</label>
                  <select value={selectedProjectId} onChange={(e) => setSelectedProjectId(e.target.value)} className="input-field mt-1">
                    <option value="">Select project...</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>{p.title}</option>
                    ))}
                  </select>
                </div>
              )}

              {audienceType === 'selected_teams' && (
                <div className="rounded-xl border border-beige-200 p-2.5 flex flex-wrap gap-2">
                  {teams.map((t) => (
                    <label key={t.id} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={selectedTeamIds.includes(t.id)}
                        onChange={(e) =>
                          setSelectedTeamIds((prev) =>
                            e.target.checked ? [...prev, t.id] : prev.filter((x) => x !== t.id),
                          )
                        }
                      />
                      {t.name}
                    </label>
                  ))}
                </div>
              )}

              {audienceType === 'individual_members' && (
                <div className="rounded-xl border border-beige-200 p-2.5 max-h-28 overflow-y-auto grid grid-cols-2 gap-1.5">
                  {members.filter((m) => m.status === 'active').map((m) => (
                    <label key={m.uid} className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={selectedMemberUids.includes(m.uid)}
                        onChange={(e) =>
                          setSelectedMemberUids((prev) =>
                            e.target.checked ? [...prev, m.uid] : prev.filter((x) => x !== m.uid),
                          )
                        }
                      />
                      {m.name}
                    </label>
                  ))}
                </div>
              )}

              {(modalMode === 'schedule' ? minutesMode : mtgCfg.defaultMinutesApprovalMode) === 'committee' && (
                <label className="block">Committee — select 2 or 3 authorized approvers (all must sign)
                  <select multiple className="input-field" value={committee}
                    onChange={e => setCommittee(Array.from(e.target.selectedOptions, o => o.value))}>
                    {members.filter(m => m.status === 'active' && resolveEffectivePermissions(m,roleDefinitions)['meetings.minutes.approve'])
                      .map(m => <option key={m.uid} value={m.uid}>{m.name}</option>)}
                  </select>
                </label>
              )}
              {modalMode === 'schedule' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-beige-200 bg-beige-50/70 p-3">
                  <div>
                    <label className="font-semibold uppercase text-navy-800">Minutes Approval Workflow</label>
                    <select value={minutesMode} onChange={(e) => setMinutesMode(e.target.value as MinutesApprovalWorkflowMode)} className="input-field mt-1">
                      <option value="joint_secretary_super_admin">Joint (Secretary + Super Admin)</option>
                      <option value="sequential">Sequential</option>
                      <option value="single_approver">Single Approver</option>
                      <option value="committee">Committee (unanimous)</option>
                      <option value="secretary_only">Secretary Only</option>
                      <option value="super_admin_only">Super Admin Only</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="inline-flex items-center gap-2 font-bold text-navy-900">
                      <input
                        type="checkbox"
                        checked={creditsEnabled}
                        onChange={(e) => setCreditsEnabled(e.target.checked)}
                      />
                      Enable Per-Meeting Attendance Credits (Default Off)
                    </label>
                    {creditsEnabled && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={presentCredits}
                          onChange={(e) => setPresentCredits(Number(e.target.value) || 0)}
                          className="input-field"
                          placeholder="Present credits"
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={maxCredits}
                          onChange={(e) => setMaxCredits(Number(e.target.value) || 25)}
                          className="input-field"
                          placeholder="Max cap"
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Continuity Assistant (Part N) */}
              {(continuity.unresolvedResolutions.length > 0 ||
                continuity.pendingActionItems.length > 0 ||
                continuity.deferredAgendaItems.length > 0) && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2">
                  <p className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <History className="h-4 w-4 text-indigo-700" />
                    Meeting Continuity Suggestions ({initialAgenda.length} selected for Agenda)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {continuity.unresolvedResolutions.slice(0, 3).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() =>
                          setInitialAgenda((prev) =>
                            prev.some((a) => a.linkedResolutionId === r.id)
                              ? prev
                              : [
                                  ...prev,
                                  {
                                    id: `ag_${Date.now()}_${prev.length}`,
                                    title: `Follow-up: ${r.referenceNumber} — ${r.title}`,
                                    estimatedMinutes: 10,
                                    priority: 'high',
                                    supportingLinks: [],
                                    decisionRequired: true,
                                    linkedResolutionId: r.id,
                                    linkedResolutionRef: r.referenceNumber,
                                    status: 'pending',
                                    approvalState: 'approved',
                                    sortOrder: prev.length + 1,
                                  },
                                ],
                          )
                        }
                        className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100"
                      >
                        + {r.referenceNumber}: {r.title}
                      </button>
                    ))}
                    {continuity.deferredAgendaItems.slice(0, 2).map((d) => (
                      <button
                        key={`${d.meetingId}_${d.item.id}`}
                        type="button"
                        onClick={() =>
                          setInitialAgenda((prev) => [
                            ...prev,
                            {
                              ...d.item,
                              id: `ag_def_${Date.now()}_${prev.length}`,
                              status: 'pending',
                              approvalState: 'approved',
                              sortOrder: prev.length + 1,
                            },
                          ])
                        }
                        className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100"
                      >
                        + Deferred ({d.meetingRef}): {d.item.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="font-semibold uppercase text-navy-800">Supporting Notes (Optional)</label>
                <textarea rows={2} value={supportingNotes} onChange={(e) => setSupportingNotes(e.target.value)} className="input-field mt-1" />
              </div>

              <div className="rounded-xl border border-beige-200 bg-beige-50 p-2.5 text-[11px] text-slate-600 flex items-start gap-2">
                <Building2 className="h-4 w-4 text-navy-700 shrink-0 mt-0.5" />
                <span>{mtgCfg.roomPolicyNotes}</span>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowModal(false)} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={busy || roomConflictSlots.length > 0} className="btn-primary">
                  {busy ? 'Saving...' : modalMode === 'propose' ? 'Submit Proposal' : 'Schedule Meeting'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
