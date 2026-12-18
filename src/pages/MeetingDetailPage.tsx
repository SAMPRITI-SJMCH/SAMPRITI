import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Award,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  Gavel,
  ListChecks,
  Lock,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_MEETING_CONFIG } from '@/config/defaultPortalConfig';
import { subscribeMeetingDetailBundle } from '@/services/db/meetings.repo';
import { backendApi } from '@/services/functions/backendApi';
import { formatDateInTimezone, resolveOperationalTimezone } from '@/utils/deadlineEngine';
import {
  computeAgendaDurationSummary,
  computeAttendanceCreditPreview,
  computeRsvpSummary,
  formatDateTimeInTimezone,
  getMeetingStatusTone,
} from '@/utils/meetingEngine';
import {
  buildMeetingAttendanceCsv,
  buildMeetingResolutionsCsv,
  exportOfficialMeetingPdf,
  generateMeetingQrDataUrl,
  type OfficialMeetingDocumentType,
} from '@/utils/meetingDocumentExport';
import { formatFriendlyError } from '@/utils/errorMessages';
import type {
  MeetingAgendaItem,
  MeetingAttendanceRecord,
  MeetingAttendanceStatus,
  MeetingMinutesRecord,
  MeetingMinutesVersion,
  MeetingQrChallenge,
  MeetingResolutionStatus,
  MeetingRsvpRecord,
  MeetingRsvpResponse,
  RoomUsageRegisterRecord,
  TaskPriority,
} from '@/types/domain';

type DetailTab =
  | 'overview'
  | 'rsvp'
  | 'agenda'
  | 'room'
  | 'attendance'
  | 'minutes'
  | 'resolutions'
  | 'documents';

export const MeetingDetailPage: React.FC = () => {
  const { meetingId = '' } = useParams<{ meetingId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { gateState, profile, effectiveRole } = useAuth();
  const { config, creditPolicy } = useConfiguration();
  const {
    meetings,
    meetingResolutions,
    meetingActionItems,
    members,
    hasPermission,
    isViewingHistoricalSession,
  } = usePortalData();

  const uid = profile?.uid || '';
  const mtgCfg = config.meetingConfig || DEFAULT_MEETING_CONFIG;
  const timeZone = resolveOperationalTimezone(config.dashboardPreferences?.operationalTimezone);

  const meeting = useMemo(() => meetings.find((m) => m.id === meetingId) || null, [meetings, meetingId]);

  const [tab, setTab] = useState<DetailTab>('overview');
  const [rsvps, setRsvps] = useState<MeetingRsvpRecord[]>([]);
  const [attendance, setAttendance] = useState<MeetingAttendanceRecord[]>([]);
  const [minutes, setMinutes] = useState<MeetingMinutesRecord | null>(null);
  const [minutesVersions, setMinutesVersions] = useState<MeetingMinutesVersion[]>([]);
  const [qrChallenge, setQrChallenge] = useState<MeetingQrChallenge | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [roomRegister, setRoomRegister] = useState<RoomUsageRegisterRecord | null>(null);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Proposal / Lifecycle / Reschedule inputs
  const [decisionNote, setDecisionNote] = useState('');
  const [reschedDate, setReschedDate] = useState('');
  const [reschedStart, setReschedStart] = useState('15:00');
  const [reschedEnd, setReschedEnd] = useState('16:30');

  // RSVP inputs
  const [rsvpResp, setRsvpResp] = useState<MeetingRsvpResponse>('attending');
  const [absenceReason, setAbsenceReason] = useState('');

  // Agenda item inputs
  const [agTitle, setAgTitle] = useState('');
  const [agDesc, setAgDesc] = useState('');
  const [agMins, setAgMins] = useState(15);
  const [agPriority, setAgPriority] = useState<TaskPriority>('medium');
  const [agDecisionReq, setAgDecisionReq] = useState(false);

  // QR Check-in input
  const [qrTokenInput, setQrTokenInput] = useState(() => searchParams.get('qr') || '');

  // Minutes Editor inputs
  const [minSummary, setMinSummary] = useState('');
  const [minDiscussion, setMinDiscussion] = useState('');
  const [minDecisions, setMinDecisions] = useState('');
  const [minDeferred, setMinDeferred] = useState('');
  const [minNext, setMinNext] = useState('');
  const [minAmendReason, setMinAmendReason] = useState('');
  const [minApprovalNote, setMinApprovalNote] = useState('');
  const [publishOnFinal, setPublishOnFinal] = useState(true);

  // Resolution + Action Item inputs
  const [resTitle, setResTitle] = useState('');
  const [resDecision, setResDecision] = useState('');
  const [resStatus, setResStatus] = useState<MeetingResolutionStatus>('approved');
  const [resRespUid, setResRespUid] = useState('');
  const [resDeadline, setResDeadline] = useState('');

  const [actTitle, setActTitle] = useState('');
  const [actRespUid, setActRespUid] = useState('');
  const [actDue, setActDue] = useState(() => new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  const [actPriority] = useState<TaskPriority>('medium');
  const [actCredits, setActCredits] = useState(10);

  // Room Register inputs
  const [regLibInformed, setRegLibInformed] = useState(false);
  const [regPhysicalDone, setRegPhysicalDone] = useState(false);
  const [regKeyCollected, setRegKeyCollected] = useState(false);
  const [regKeyReturned, setRegKeyReturned] = useState(false);
  const [regConditionOk, setRegConditionOk] = useState(false);
  const [regExecPresent, setRegExecPresent] = useState(false);
  const [regActualCount, setRegActualCount] = useState(0);
  const [regRemarks, setRegRemarks] = useState('');

  const isOrganizer = Boolean(meeting && meeting.organizerUid === uid);
  const canManage = hasPermission('meetings.manage') || hasPermission('meetings.schedule') || isOrganizer;
  const canApproveProposal = hasPermission('meetings.approve') || hasPermission('meetings.manage');
  const canManageAttendance = hasPermission('meetings.attendance') || hasPermission('meetings.manage') || isOrganizer;
  const canPrepareMinutes = hasPermission('meetings.minutes.prepare') || hasPermission('meetings.manage') || isOrganizer;
  const canApproveMinutes = hasPermission('meetings.minutes.approve') || hasPermission('meetings.manage');
  const canSelfApprove = effectiveRole === 'super_admin' && mtgCfg.allowProposalSelfApproval;
  const canExport = hasPermission('meetings.records.export');
  const canManageRooms = hasPermission('meetings.rooms.manage') || hasPermission('meetings.manage') || isOrganizer;

  useEffect(() => {
    if (gateState !== 'authenticated' || !meeting?.id || !uid) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      unsub = subscribeMeetingDetailBundle({
        meetingId: meeting.id,
        uid,
        canSeeAllRsvps: canManage,
        canSeeAllAttendance: canManageAttendance,
        canSeeQrChallenge: canManageAttendance,
        canSeeRoomRegister: canManageRooms,
        onRsvps: setRsvps,
        onAttendance: setAttendance,
        onMinutes: setMinutes,
        onMinutesVersions: setMinutesVersions,
        onQrChallenge: setQrChallenge,
        onRoomRegister: setRoomRegister,
      });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsub?.();
    };
  }, [gateState, meeting?.id, uid, canManage, canManageAttendance, canManageRooms]);

  useEffect(() => {
    if (qrChallenge?.active && qrChallenge.token) {
      const payload = `${window.location.origin}/meetings/${meetingId}?qr=${encodeURIComponent(qrChallenge.token)}`;
      void generateMeetingQrDataUrl(payload).then(setQrDataUrl).catch(() => setQrDataUrl(''));
    } else {
      setQrDataUrl('');
    }
  }, [qrChallenge?.active, qrChallenge?.token, meetingId]);

  useEffect(() => {
    if (minutes) {
      setMinSummary(minutes.summary || '');
      setMinDiscussion(minutes.discussionNotes || '');
      setMinDecisions(minutes.decisionsTaken || '');
      setMinDeferred(minutes.deferredMatters || '');
      setMinNext(minutes.nextMeetingNotes || '');
    }
  }, [minutes?.id, minutes?.revisionToken]);

  useEffect(() => {
    if (roomRegister) {
      setRegLibInformed(roomRegister.libraryAssistantInformed);
      setRegPhysicalDone(roomRegister.physicalRegisterCompleted);
      setRegKeyCollected(roomRegister.keyCollected);
      setRegKeyReturned(roomRegister.keyReturned);
      setRegConditionOk(roomRegister.roomConditionConfirmed);
      setRegExecPresent(roomRegister.executivePresenceConfirmed);
      setRegActualCount(roomRegister.actualAttendanceCount);
      setRegRemarks(roomRegister.remarks || '');
    }
  }, [roomRegister?.id, roomRegister?.updatedAt]);

  useEffect(() => {
    if (searchParams.get('qr')) {
      setTab('attendance');
    }
  }, [searchParams]);

  const scopedResolutions = useMemo(
    () => meetingResolutions.filter((r) => r.meetingId === meetingId),
    [meetingResolutions, meetingId],
  );
  const scopedActionItems = useMemo(
    () => meetingActionItems.filter((a) => a.meetingId === meetingId),
    [meetingActionItems, meetingId],
  );

  const myRsvp = useMemo(() => rsvps.find((r) => r.uid === uid), [rsvps, uid]);
  const myAttendance = useMemo(() => attendance.find((a) => a.uid === uid), [attendance, uid]);

  const rsvpSummary = useMemo(
    () => computeRsvpSummary(rsvps, meeting?.invitedUids || []),
    [rsvps, meeting?.invitedUids],
  );

  const agendaSummary = useMemo(
    () =>
      meeting
        ? computeAgendaDurationSummary(meeting.agendaItems || [], meeting.startAt, meeting.endAt)
        : { totalAgendaMinutes: 0, scheduledMinutes: 60, exceedsScheduled: false, approvedItemCount: 0, suggestedItemCount: 0 },
    [meeting],
  );

  const creditPreview = useMemo(
    () =>
      meeting
        ? computeAttendanceCreditPreview({
            meeting,
            attendanceRecords: attendance,
            approverUid: uid,
            secretaryCap: creditPolicy.secretaryMaxAwardPerAction,
            isSuperAdmin: effectiveRole === 'super_admin',
          })
        : [],
    [meeting, attendance, uid, creditPolicy.secretaryMaxAwardPerAction, effectiveRole],
  );

  if (gateState !== 'authenticated') return null;

  if (!meeting) {
    return (
      <div className="portal-card p-8 text-center space-y-3 text-xs">
        <Lock className="mx-auto h-8 w-8 text-slate-400" />
        <p className="font-serif text-xl font-bold text-navy-900">Meeting Record Unavailable</p>
        <p className="text-slate-600">
          This meeting does not exist or is restricted to authorized executive/invited participants.
        </p>
        <button type="button" onClick={() => navigate('/meetings')} className="btn-secondary">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Meetings
        </button>
      </div>
    );
  }

  const runOp = async (fn: () => Promise<void>, okText: string) => {
    setBusy(true);
    setBanner(null);
    try {
      await fn();
      setBanner({ type: 'ok', text: okText });
    } catch (err) {
      setBanner({ type: 'err', text: formatFriendlyError(err, 'Operation failed.').friendlyMessage });
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = (
    nextStatus: typeof meeting.status,
    resched?: { start: string; end: string },
  ) =>
    runOp(
      () =>
        backendApi.transitionMeetingLifecycleSpark({
          meetingId: meeting.id,
          nextStatus,
          actorName: profile?.name || 'Officer',
          note: decisionNote,
          rescheduleStartAt: resched?.start,
          rescheduleEndAt: resched?.end,
          allowSelfApproval: canSelfApprove,
        }),
      `Meeting updated to ${nextStatus.replace(/_/g, ' ')}.`,
    );

  const handleAddAgendaItem = (suggestOnly: boolean) => {
    if (!agTitle.trim()) return;
    const nextItem: MeetingAgendaItem = {
      id: `ag_${Date.now()}`,
      title: agTitle.trim(),
      description: agDesc.trim() || undefined,
      estimatedMinutes: Math.max(5, agMins),
      priority: agPriority,
      supportingLinks: [],
      decisionRequired: agDecisionReq,
      status: 'pending',
      suggestedByUid: suggestOnly ? uid : undefined,
      suggestedByName: suggestOnly ? profile?.name : undefined,
      approvalState: suggestOnly ? 'suggested' : 'approved',
      sortOrder: (meeting.agendaItems?.length || 0) + 1,
    };
    setAgTitle('');
    setAgDesc('');
    void runOp(
      () =>
        backendApi.saveMeetingAgendaSpark({
          meetingId: meeting.id,
          agendaItems: [...(meeting.agendaItems || []), nextItem],
          actorName: profile?.name || 'Member',
        }),
      suggestOnly ? 'Agenda suggestion submitted for organizer review.' : 'Agenda item added.',
    );
  };

  const handleDownloadCsv = (filename: string, csv: string) => {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const isLocked = meeting.status === 'archived' || isViewingHistoricalSession;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => navigate('/meetings')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-navy-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> All Meetings
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-bold text-navy-800 bg-beige-100 px-2.5 py-1 rounded-lg">
              {meeting.referenceNumber}
            </span>
            <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase ${getMeetingStatusTone(meeting.status)}`}>
              {meeting.status.replace(/_/g, ' ')}
            </span>
            <span className="rounded-full bg-navy-50 border border-navy-200 px-2.5 py-0.5 text-[10px] font-bold uppercase text-navy-800">
              {meeting.categoryLabel}
            </span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-navy-900">{meeting.title}</h1>
          <p className="text-xs text-slate-600">
            {formatDateTimeInTimezone(meeting.startAt, timeZone)} – {formatDateTimeInTimezone(meeting.endAt, timeZone)} •{' '}
            {meeting.venueName} • Organizer: {meeting.organizerName}
          </p>
        </div>

        {canExport && <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              exportOfficialMeetingPdf({
                docType: 'minutes_of_meeting',
                meeting,
                config: mtgCfg,
                attendance,
                minutes,
                resolutions: scopedResolutions,
                actionItems: scopedActionItems,
                roomRegister,
              })
            }
            className="btn-secondary text-xs"
          >
            <Download className="h-3.5 w-3.5" /> Minutes PDF
          </button>
          <button type="button" onClick={() => window.print()} className="btn-secondary text-xs">
            <Printer className="h-3.5 w-3.5" /> Print A4
          </button>
        </div>}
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

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist">
        {(
          [
            { id: 'overview', label: '1. Overview & Lifecycle' },
            { id: 'rsvp', label: '2. Invitations & RSVP' },
            { id: 'agenda', label: '3. Agenda' },
            { id: 'room', label: '4. Room & Register' },
            { id: 'attendance', label: '5. Attendance & Credits' },
            { id: 'minutes', label: '6. Minutes & Approval' },
            { id: 'resolutions', label: '7. Resolutions & Actions' },
            { id: 'documents', label: '8. Official Documents' },
          ] as Array<{ id: DetailTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition ${
              tab === t.id
                ? 'bg-navy-900 border-navy-900 text-white'
                : 'bg-white border-beige-300 text-navy-800 hover:bg-beige-100'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: OVERVIEW & PROPOSAL APPROVAL */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-7 portal-card p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-navy-900">Meeting Brief &amp; Governance Controls</h2>
            <p className="text-sm text-slate-700 whitespace-pre-line">{meeting.purpose}</p>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-beige-50/80 border border-beige-200 p-3.5">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500">Attendance Session</span>
                <p className="font-bold text-navy-900 capitalize">{meeting.attendanceStatus.replace(/_/g, ' ')}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500">Minutes Status</span>
                <p className="font-bold text-navy-900 capitalize">{meeting.minutesStatus.replace(/_/g, ' ')}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500">Approval Workflow</span>
                <p className="font-bold text-navy-900 capitalize">{meeting.minutesApprovalMode.replace(/_/g, ' ')}</p>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500">Attendance Credits</span>
                <p className="font-bold text-navy-900">
                  {meeting.attendanceCreditPolicy.enabled
                    ? `Enabled (${meeting.attendanceCreditPolicy.presentCredits} cr / cap ${meeting.attendanceCreditPolicy.maxCredits})`
                    : 'Disabled'}
                </p>
              </div>
            </div>

            {!isLocked && (
              <div className="space-y-3 pt-2 border-t border-beige-200">
                <input
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  placeholder="Optional approval / rejection / reschedule note..."
                  className="input-field"
                />
                <div className="flex flex-wrap gap-2">
                  {(meeting.status === 'proposed' ||
                    meeting.status === 'awaiting_approval' ||
                    meeting.status === 'changes_requested') &&
                    canApproveProposal && (
                      <>
                        <button
                          type="button"
                          disabled={busy || (meeting.proposedByUid === uid && !canSelfApprove)}
                          onClick={() => handleTransition('scheduled')}
                          className="btn-primary disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve &amp; Schedule
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleTransition('changes_requested')}
                          className="btn-secondary"
                        >
                          Request Modifications
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleTransition('rejected')}
                          className="btn-secondary text-rose-700"
                        >
                          Reject Proposal
                        </button>
                      </>
                    )}
                  {meeting.status === 'scheduled' && canManage && (
                    <button type="button" disabled={busy} onClick={() => handleTransition('in_progress')} className="btn-primary">
                      Start Meeting
                    </button>
                  )}
                  {meeting.status === 'in_progress' && canManage && (
                    <button type="button" disabled={busy} onClick={() => handleTransition('completed')} className="btn-primary">
                      Mark Completed
                    </button>
                  )}
                  {(meeting.status === 'scheduled' || meeting.status === 'approved') && canManage && (
                    <button type="button" disabled={busy} onClick={() => handleTransition('cancelled')} className="btn-secondary text-rose-700">
                      Cancel Meeting
                    </button>
                  )}
                  {meeting.status === 'finalized' && effectiveRole === 'super_admin' && (
                    <button type="button" disabled={busy} onClick={() => handleTransition('archived')} className="btn-secondary">
                      Archive Finalized Record
                    </button>
                  )}
                </div>
                {meeting.proposedByUid === uid &&
                  (meeting.status === 'proposed' || meeting.status === 'awaiting_approval') &&
                  !canSelfApprove && (
                    <p className="text-[11px] text-amber-800">
                      Governance guard: Proposers cannot self-approve their own meeting proposal. Another authorized approver must sign off.
                    </p>
                  )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-4">
            {canManage && !isLocked && ['scheduled', 'approved'].includes(meeting.status) && (
              <div className="portal-card p-5 space-y-3">
                <h3 className="font-serif text-lg font-bold text-navy-900">Reschedule Meeting</h3>
                <div className="grid grid-cols-3 gap-2">
                  <input type="date" value={reschedDate} onChange={(e) => setReschedDate(e.target.value)} className="input-field" />
                  <input type="time" value={reschedStart} onChange={(e) => setReschedStart(e.target.value)} className="input-field" />
                  <input type="time" value={reschedEnd} onChange={(e) => setReschedEnd(e.target.value)} className="input-field" />
                </div>
                <button
                  type="button"
                  disabled={busy || !reschedDate}
                  onClick={() =>
                    handleTransition('scheduled', {
                      start: new Date(`${reschedDate}T${reschedStart}:00`).toISOString(),
                      end: new Date(`${reschedDate}T${reschedEnd}:00`).toISOString(),
                    })
                  }
                  className="btn-secondary w-full"
                >
                  Apply Reschedule &amp; Notify Invitees
                </button>
              </div>
            )}

            <div className="portal-card p-5 space-y-2">
              <h3 className="font-serif text-lg font-bold text-navy-900">Audit &amp; Lifecycle History</h3>
              <ul className="space-y-2 max-h-64 overflow-y-auto">
                {(meeting.history || []).map((h, i) => (
                  <li key={i} className="border-l-2 border-navy-300 pl-2.5 text-[11px]">
                    <p className="font-bold text-navy-900 capitalize">
                      {h.action.replace(/_/g, ' ')} • {h.actorName}
                    </p>
                    <p className="text-slate-500">{formatDateTimeInTimezone(h.timestamp, timeZone)}</p>
                    {h.note && <p className="text-slate-700">{h.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INVITATIONS & RSVP */}
      {tab === 'rsvp' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-5 portal-card p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-navy-900">My RSVP Response</h2>
            <p className="text-slate-600">
              Current status: <strong className="uppercase text-navy-900">{myRsvp?.response || 'awaiting'}</strong>
            </p>
            <div className="flex flex-wrap gap-2">
              {(['attending', 'tentative', 'unable'] as MeetingRsvpResponse[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRsvpResp(r)}
                  className={`rounded-lg border px-3 py-1.5 font-semibold capitalize ${
                    rsvpResp === r ? 'border-navy-900 bg-navy-900 text-white' : 'border-beige-300 bg-white'
                  }`}
                >
                  {r.replace(/_/g, ' ')}
                </button>
              ))}
            </div>
            {rsvpResp === 'unable' && (
              <div>
                <label className="font-semibold uppercase text-navy-800">
                  Private Absence Explanation (Visible only to you &amp; organizer)
                </label>
                <textarea
                  rows={2}
                  value={absenceReason}
                  onChange={(e) => setAbsenceReason(e.target.value)}
                  className="input-field mt-1"
                  placeholder="Optional reason..."
                />
              </div>
            )}
            <button
              type="button"
              disabled={busy || isLocked}
              onClick={() =>
                runOp(
                  () =>
                    backendApi.submitMeetingRsvpSpark({
                      meetingId: meeting.id,
                      memberName: profile?.name || 'Member',
                      memberDesignation: profile?.designation,
                      required: meeting.requiredUids.includes(uid),
                      response: rsvpResp,
                      absenceReason,
                    }),
                  'RSVP recorded. Note: RSVP does not count as actual attendance.',
                )
              }
              className="btn-primary w-full"
            >
              Save RSVP
            </button>
            <p className="text-[11px] text-slate-500">
              RSVP confirms intended availability only; physical/verified presence is recorded separately under Attendance.
            </p>
          </div>

          <div className="lg:col-span-7 portal-card p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-navy-900">Organizer RSVP Summary</h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              {[
                { label: 'Invited', val: rsvpSummary.totalInvited },
                { label: 'Attending', val: rsvpSummary.attending },
                { label: 'Tentative', val: rsvpSummary.tentative },
                { label: 'Unable', val: rsvpSummary.unable },
                { label: 'Awaiting', val: rsvpSummary.awaiting },
              ].map((s) => (
                <div key={s.label} className="rounded-xl border border-beige-200 bg-beige-50 p-2.5">
                  <p className="text-lg font-bold text-navy-900">{s.val}</p>
                  <p className="text-[10px] font-semibold uppercase text-slate-500">{s.label}</p>
                </div>
              ))}
            </div>
            {canManage && rsvps.length > 0 && (
              <div className="divide-y divide-beige-100 max-h-60 overflow-y-auto">
                {rsvps.map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-navy-900">{r.memberName}</p>
                      {r.absenceReason && (
                        <p className="text-[11px] text-slate-500 italic">Private note: {r.absenceReason}</p>
                      )}
                    </div>
                    <span className="rounded-full bg-beige-100 px-2.5 py-0.5 font-semibold capitalize">
                      {r.response}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: AGENDA BUILDER */}
      {tab === 'agenda' && (
        <div className="portal-card p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Structured Meeting Agenda ({agendaSummary.approvedItemCount} items • {agendaSummary.totalAgendaMinutes} / {agendaSummary.scheduledMinutes} min)
              </h2>
              {agendaSummary.exceedsScheduled && (
                <p className="text-amber-800 font-semibold flex items-center gap-1 mt-1">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Total estimated agenda duration exceeds scheduled meeting time.
                </p>
              )}
            </div>
            {canManage && !isLocked && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runOp(
                    () =>
                      backendApi.saveMeetingAgendaSpark({
                        meetingId: meeting.id,
                        agendaItems: meeting.agendaItems,
                        publishAgenda: true,
                        actorName: profile?.name || 'Organizer',
                      }),
                    'Finalized agenda published and invitees notified.',
                  )
                }
                className="btn-primary"
              >
                {meeting.agendaPublished ? 'Republish Agenda' : 'Publish Agenda'}
              </button>
            )}
          </div>

          <div className="space-y-2">
            {(meeting.agendaItems || []).map((item, idx) => (
              <div key={item.id} className="rounded-xl border border-beige-200 bg-beige-50/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-navy-800">#{idx + 1}</span>
                    <span className="font-bold text-navy-900 text-sm">{item.title}</span>
                    <span className="rounded-full bg-white border border-beige-300 px-2 py-0.5 text-[10px] font-bold">
                      {item.estimatedMinutes} min
                    </span>
                    {item.approvalState === 'suggested' && (
                      <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 text-[10px] font-bold">
                        Suggested by {item.suggestedByName}
                      </span>
                    )}
                    {item.status === 'deferred' && (
                      <span className="rounded-full bg-slate-200 text-slate-800 px-2 py-0.5 text-[10px] font-bold">
                        Deferred
                      </span>
                    )}
                  </div>
                  {item.description && <p className="text-slate-600 mt-0.5">{item.description}</p>}
                </div>

                {canManage && !isLocked && (
                  <div className="flex flex-wrap gap-1.5">
                    {item.approvalState === 'suggested' && (
                      <button
                        type="button"
                        onClick={() =>
                          runOp(
                            () =>
                              backendApi.saveMeetingAgendaSpark({
                                meetingId: meeting.id,
                                agendaItems: meeting.agendaItems.map((x) =>
                                  x.id === item.id ? { ...x, approvalState: 'approved' } : x,
                                ),
                                actorName: profile?.name || 'Organizer',
                              }),
                            'Suggested item approved into agenda.',
                          )
                        }
                        className="btn-secondary text-[11px] px-2 py-1"
                      >
                        Approve
                      </button>
                    )}
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const arr = [...meeting.agendaItems];
                          [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                          void runOp(
                            () =>
                              backendApi.saveMeetingAgendaSpark({
                                meetingId: meeting.id,
                                agendaItems: arr,
                                actorName: profile?.name || 'Organizer',
                              }),
                            'Agenda reordered.',
                          );
                        }}
                        className="btn-secondary text-[11px] px-2 py-1"
                      >
                        <ArrowUpDown className="h-3 w-3" /> Up
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.saveMeetingAgendaSpark({
                              meetingId: meeting.id,
                              agendaItems: meeting.agendaItems.map((x) =>
                                x.id === item.id ? { ...x, status: x.status === 'completed' ? 'pending' : 'completed' } : x,
                              ),
                              actorName: profile?.name || 'Organizer',
                            }),
                          'Agenda item updated.',
                        )
                      }
                      className="btn-secondary text-[11px] px-2 py-1"
                    >
                      {item.status === 'completed' ? 'Reopen' : 'Done'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.saveMeetingAgendaSpark({
                              meetingId: meeting.id,
                              agendaItems: meeting.agendaItems.map((x) =>
                                x.id === item.id ? { ...x, status: 'deferred' } : x,
                              ),
                              actorName: profile?.name || 'Organizer',
                            }),
                          'Agenda item deferred for future continuity.',
                        )
                      }
                      className="btn-secondary text-[11px] px-2 py-1"
                    >
                      Defer
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.saveMeetingAgendaSpark({
                              meetingId: meeting.id,
                              agendaItems: meeting.agendaItems.filter((x) => x.id !== item.id),
                              actorName: profile?.name || 'Organizer',
                            }),
                          'Agenda item removed.',
                        )
                      }
                      className="rounded-lg p-1 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {!isLocked && (canManage || !meeting.agendaPublished) && (
            <div className="rounded-xl border border-beige-200 bg-white p-4 space-y-2">
              <p className="font-bold text-navy-900">
                {canManage ? 'Add Agenda Item' : 'Suggest Agenda Item for Organizer Approval'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  value={agTitle}
                  onChange={(e) => setAgTitle(e.target.value)}
                  placeholder="Topic title..."
                  className="input-field sm:col-span-2"
                />
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={agMins}
                  onChange={(e) => setAgMins(Number(e.target.value) || 15)}
                  className="input-field"
                  placeholder="Minutes"
                />
                <select value={agPriority} onChange={(e) => setAgPriority(e.target.value as TaskPriority)} className="input-field">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <input
                value={agDesc}
                onChange={(e) => setAgDesc(e.target.value)}
                placeholder="Brief notes / context..."
                className="input-field"
              />
              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-1.5 font-semibold">
                  <input type="checkbox" checked={agDecisionReq} onChange={(e) => setAgDecisionReq(e.target.checked)} />
                  Decision Required
                </label>
                <button
                  type="button"
                  disabled={busy || !agTitle.trim()}
                  onClick={() => handleAddAgendaItem(!canManage)}
                  className="btn-secondary"
                >
                  <Plus className="h-3.5 w-3.5" /> {canManage ? 'Add to Agenda' : 'Submit Suggestion'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ROOM USAGE REGISTER */}
      {tab === 'room' && (
        <div className="portal-card p-6 space-y-4 text-xs">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-navy-800" />
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Room Coordination &amp; Usage Register — {meeting.venueName}
            </h2>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <strong>Institutional Notice:</strong> {mtgCfg.roomPolicyNotes}
          </div>

          {canManageRooms ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={regLibInformed} onChange={(e) => setRegLibInformed(e.target.checked)} />
                  College Library Assistant Informed
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={regExecPresent} onChange={(e) => setRegExecPresent(e.target.checked)} />
                  Secretary / Assistant Secretary Presence Confirmed
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={regPhysicalDone} onChange={(e) => setRegPhysicalDone(e.target.checked)} />
                  Physical Library Register Completed
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={regKeyCollected} onChange={(e) => setRegKeyCollected(e.target.checked)} />
                  Room Key Collected
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={regKeyReturned} onChange={(e) => setRegKeyReturned(e.target.checked)} />
                  Room Key Returned
                </label>
                <label className="inline-flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={regConditionOk} onChange={(e) => setRegConditionOk(e.target.checked)} />
                  Room Condition Confirmed Clean &amp; Locked
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold uppercase text-navy-800">Actual Attendance Count</label>
                  <input
                    type="number"
                    min={0}
                    value={regActualCount}
                    onChange={(e) => setRegActualCount(Number(e.target.value) || 0)}
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Additional Remarks</label>
                  <input value={regRemarks} onChange={(e) => setRegRemarks(e.target.value)} className="input-field mt-1" />
                </div>
              </div>
              <button
                type="button"
                disabled={busy || isLocked}
                onClick={() =>
                  runOp(
                    () =>
                      backendApi.saveRoomUsageRegisterSpark({
                        meeting,
                        actualAttendanceCount: regActualCount,
                        libraryAssistantInformed: regLibInformed,
                        physicalRegisterCompleted: regPhysicalDone,
                        keyCollected: regKeyCollected,
                        keyReturned: regKeyReturned,
                        roomConditionConfirmed: regConditionOk,
                        executivePresenceConfirmed: regExecPresent,
                        remarks: regRemarks,
                        actorName: profile?.name || 'Officer',
                      }),
                    'Room Usage Register updated cleanly.',
                  )
                }
                className="btn-primary"
              >
                Save Room Usage Register
              </button>
            </div>
          ) : (
            <p className="text-slate-600">
              Room register details are restricted to authorized officers (`meetings.rooms.manage`) and the meeting organizer.
            </p>
          )}
        </div>
      )}

      {/* TAB 5: ATTENDANCE, QR CHECK-IN & CREDITS */}
      {tab === 'attendance' && (
        <div className="space-y-6 text-xs">
          {/* Member Self Check-in */}
          <div className="portal-card p-6 space-y-3">
            <h2 className="font-serif text-xl font-bold text-navy-900">Member Attendance Check-In</h2>
            <p className="text-slate-600">
              Attendance window: <strong className="uppercase">{meeting.attendanceStatus.replace(/_/g, ' ')}</strong> • Your status:{' '}
              <strong className="uppercase">{myAttendance?.status.replace(/_/g, ' ') || 'not recorded'}</strong>
            </p>
            {meeting.attendanceStatus === 'open' && !isLocked && (
              <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-end">
                <div className="flex-1 w-full">
                  <label className="font-semibold uppercase text-navy-800">Temporary QR Token (from organizer screen)</label>
                  <input
                    value={qrTokenInput}
                    onChange={(e) => setQrTokenInput(e.target.value)}
                    placeholder="Paste temporary check-in token..."
                    className="input-field mt-1"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || !qrTokenInput.trim()}
                  onClick={() =>
                    runOp(
                      () =>
                        backendApi.recordMemberCheckInSpark({
                          meetingId: meeting.id,
                          memberName: profile?.name || 'Member',
                          memberDesignation: profile?.designation,
                          method: 'qr_checkin',
                          submittedQrToken: qrTokenInput.trim(),
                        }),
                      'QR check-in submitted (Pending Verification by organizer).',
                    )
                  }
                  className="btn-primary"
                >
                  <QrCode className="h-3.5 w-3.5" /> Submit QR Check-In
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runOp(
                      () =>
                        backendApi.recordMemberCheckInSpark({
                          meetingId: meeting.id,
                          memberName: profile?.name || 'Member',
                          memberDesignation: profile?.designation,
                          method: 'organizer_verified',
                        }),
                      'Organizer-verified check-in requested (Pending Verification).',
                    )
                  }
                  className="btn-secondary"
                >
                  Request Organizer Verification
                </button>
              </div>
            )}
            <p className="text-[11px] text-slate-500">
              QR scanning alone records Pending Verification and never awards credits automatically; organizer verification and finalization are required.
            </p>
          </div>

          {/* Organizer Attendance Controls & QR */}
          {canManageAttendance && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-4 portal-card p-5 space-y-3">
                <h3 className="font-serif text-lg font-bold text-navy-900">Attendance &amp; Temporary QR</h3>
                <div className="flex flex-wrap gap-2">
                  {meeting.attendanceStatus !== 'open' && meeting.attendanceStatus !== 'finalized' && (
                    <button
                      type="button"
                      disabled={busy || isLocked}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.setAttendanceSessionStatusSpark({
                              meetingId: meeting.id,
                              nextAttendanceStatus: 'open',
                              actorName: profile?.name || 'Organizer',
                            }),
                          'Attendance opened.',
                        )
                      }
                      className="btn-primary"
                    >
                      Open Attendance
                    </button>
                  )}
                  {meeting.attendanceStatus === 'open' && (
                    <button
                      type="button"
                      disabled={busy || isLocked}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.setAttendanceSessionStatusSpark({
                              meetingId: meeting.id,
                              nextAttendanceStatus: 'closed',
                              actorName: profile?.name || 'Organizer',
                            }),
                          'Attendance closed.',
                        )
                      }
                      className="btn-secondary"
                    >
                      Close Window
                    </button>
                  )}
                  {['open','closed'].includes(meeting.attendanceStatus) && (
                    <button
                      type="button"
                      disabled={busy || isLocked}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.setAttendanceSessionStatusSpark({
                              meetingId: meeting.id,
                              nextAttendanceStatus: 'finalized',
                              actorName: profile?.name || 'Organizer',
                            }),
                          'Attendance finalized.',
                        )
                      }
                      className="btn-secondary"
                    >
                      Finalize Attendance
                    </button>
                  )}
                </div>

                {meeting.attendanceStatus === 'open' && (
                  <div className="pt-2 border-t border-beige-200 space-y-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi
                              .generateOrRotateQrChallengeSpark({
                                meetingId: meeting.id,
                                windowMinutes: mtgCfg.qrWindowMinutes,
                              })
                              .then(() => undefined),
                          'Opaque QR challenge generated/rotated.',
                        )
                      }
                      className="btn-secondary w-full"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {qrChallenge?.active ? 'Rotate Temporary QR' : 'Generate Temporary QR'}
                    </button>
                    {qrChallenge?.active && qrDataUrl && (
                      <div className="rounded-xl border border-beige-200 bg-white p-3 text-center space-y-1">
                        <img src={qrDataUrl} alt="Temporary Meeting Check-In QR" className="mx-auto h-40 w-40" />
                        <p className="font-mono text-[10px] text-slate-600 break-all">Token: {qrChallenge.token}</p>
                        <p className="text-[10px] text-slate-500">
                          Expires: {formatDateTimeInTimezone(qrChallenge.expiresAt, timeZone)}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="lg:col-span-8 portal-card p-5 space-y-4">
                <h3 className="font-serif text-lg font-bold text-navy-900">Participant Attendance Roster</h3>
                <div className="divide-y divide-beige-100 max-h-72 overflow-y-auto">
                  {meeting.invitedUids.map((mUid) => {
                    const m = members.find((x) => x.uid === mUid);
                    const rec = attendance.find((a) => a.uid === mUid);
                    return (
                      <div key={mUid} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="font-bold text-navy-900">{m?.name || rec?.memberName || mUid}</p>
                          <p className="text-[11px] text-slate-500">
                            {rec ? `${rec.status.replace(/_/g, ' ')} • ${rec.verificationStatus.replace(/_/g, ' ')}` : 'Not marked'}
                            {rec?.creditsAwarded ? ` • +${rec.creditsAwarded} cr` : ''}
                          </p>
                        </div>
                        {!isLocked && (
                          <div className="flex flex-wrap gap-1">
                            {(['present', 'late', 'excused', 'absent'] as MeetingAttendanceStatus[]).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runOp(
                                    () =>
                                      backendApi.markOrganizerAttendanceSpark({
                                        meetingId: meeting.id,
                                        targetUid: mUid,
                                        memberName: m?.name || mUid,
                                        memberDesignation: m?.designation,
                                        status: st,
                                        verificationStatus: 'verified',
                                        correctionReason: meeting.attendanceStatus === 'finalized' ? 'Authorized post-finalization correction' : undefined,
                                        actorName: profile?.name || 'Organizer',
                                      }),
                                    `Marked ${m?.name || mUid} as ${st}.`,
                                  )
                                }
                                className={`rounded-lg border px-2 py-1 text-[10px] font-bold uppercase ${
                                  rec?.status === st && rec.verificationStatus === 'verified'
                                    ? 'border-navy-900 bg-navy-900 text-white'
                                    : 'border-beige-200 bg-white hover:bg-beige-50'
                                }`}
                              >
                                {st}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Attendance Credit Preview & Release (Part I) */}
                {meeting.attendanceCreditPolicy.enabled && (hasPermission('credits.award') || effectiveRole === 'super_admin') && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-emerald-950 flex items-center gap-1.5">
                        <Award className="h-4 w-4 text-emerald-700" />
                        Attendance Credit Release Preview (retry skips saved awards)
                      </p>
                      <button
                        type="button"
                        disabled={
                          busy ||
                          meeting.attendanceStatus !== 'finalized' ||
                          creditPreview.filter((c) => c.eligible).length === 0
                        }
                        onClick={() =>
                          runOp(
                            () =>
                              backendApi
                                .releaseMeetingAttendanceCreditsSpark({
                                  meetingId: meeting.id,
                                  awards: creditPreview
                                    .filter((c) => c.eligible)
                                    .map((c) => ({
                                      uid: c.uid,
                                      memberName: c.memberName,
                                      amount: c.proposedCredits,
                                    })),
                                  actorRole: effectiveRole,
                                  actorName: profile?.name || 'Approver',
                                })
                                .then(() => undefined),
                            'Verified awards saved. Each recipient is committed separately.',
                          )
                        }
                        className="btn-primary disabled:opacity-50"
                      >
                        Approve &amp; Release Credits ({creditPreview.filter((c) => c.eligible).length})
                      </button>
                    </div>
                    {meeting.attendanceStatus !== 'finalized' && (
                      <p className="text-[11px] text-amber-800">
                        Finalize attendance first before releasing credits.
                      </p>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {creditPreview.map((row) => (
                        <div key={row.uid} className="rounded-lg bg-white border border-emerald-100 px-2.5 py-1.5 flex justify-between">
                          <span>{row.memberName}</span>
                          <span className="font-semibold">
                            {row.eligible ? `+${row.proposedCredits} cr` : row.skipReason}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: MINUTES OF MEETING & CONFIGURABLE APPROVAL */}
      {tab === 'minutes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-8 portal-card p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold text-navy-900">
                Minutes of Meeting {minutes ? `(v${minutes.currentVersion} • ${minutes.status.replace(/_/g, ' ')})` : '(New Draft)'}
              </h2>
            </div>

            {minutes?.status === 'finalized' ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
                  <strong>Finalized Institutional Record (v{minutes.currentVersion}):</strong> Historical approved minutes cannot be overwritten. Use an authorized amendment to create v{minutes.currentVersion + 1}.
                </div>
                <div>
                  <p className="font-bold uppercase text-navy-800">Summary</p>
                  <p className="whitespace-pre-line text-slate-700 mt-1">{minutes.summary}</p>
                </div>
                <div>
                  <p className="font-bold uppercase text-navy-800">Discussion</p>
                  <p className="whitespace-pre-line text-slate-700 mt-1">{minutes.discussionNotes}</p>
                </div>
                <div>
                  <p className="font-bold uppercase text-navy-800">Decisions Taken</p>
                  <p className="whitespace-pre-line text-slate-700 mt-1">{minutes.decisionsTaken}</p>
                </div>

                {canApproveMinutes && !isLocked && (
                  <div className="pt-3 border-t border-beige-200 space-y-2">
                    <input
                      value={minAmendReason}
                      onChange={(e) => setMinAmendReason(e.target.value)}
                      placeholder="Amendment reason (min 5 chars)..."
                      className="input-field"
                    />
                    <button
                      type="button"
                      disabled={busy || minAmendReason.trim().length < 5}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.amendFinalizedMinutesSpark({
                              meeting,
                              minutes,
                              amendmentReason: minAmendReason,
                              summary: minSummary,
                              discussionNotes: minDiscussion,
                              decisionsTaken: minDecisions,
                              deferredMatters: minDeferred,
                              actorName: profile?.name || 'Officer',
                            }),
                          `Created Minutes amendment v${minutes.currentVersion + 1} for review.`,
                        )
                      }
                      className="btn-secondary"
                    >
                      Open Amendment Version v{minutes.currentVersion + 1}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="font-semibold uppercase text-navy-800">Executive Summary</label>
                  <textarea rows={2} value={minSummary} onChange={(e) => setMinSummary(e.target.value)} className="input-field mt-1" />
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Discussion Summaries</label>
                  <textarea rows={4} value={minDiscussion} onChange={(e) => setMinDiscussion(e.target.value)} className="input-field mt-1" />
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Decisions &amp; Key Outcomes</label>
                  <textarea rows={3} value={minDecisions} onChange={(e) => setMinDecisions(e.target.value)} className="input-field mt-1" />
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">Matters Deferred</label>
                  <textarea rows={2} value={minDeferred} onChange={(e) => setMinDeferred(e.target.value)} className="input-field mt-1" />
                </div>
                {canPrepareMinutes && !isLocked && minutes?.status !== 'under_review' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.saveMeetingMinutesDraftSpark({
                              meeting,
                              existingMinutes: minutes,
                              expectedRevisionToken: minutes?.revisionToken,
                              summary: minSummary,
                              discussionNotes: minDiscussion,
                              decisionsTaken: minDecisions,
                              deferredMatters: minDeferred,
                              nextMeetingNotes: minNext,
                              submitForReview: false,
                              actorName: profile?.name || 'Minutes Preparer',
                            }),
                          'Minutes draft saved cleanly.',
                        )
                      }
                      className="btn-secondary"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi.saveMeetingMinutesDraftSpark({
                              meeting,
                              existingMinutes: minutes,
                              expectedRevisionToken: minutes?.revisionToken,
                              summary: minSummary,
                              discussionNotes: minDiscussion,
                              decisionsTaken: minDecisions,
                              deferredMatters: minDeferred,
                              nextMeetingNotes: minNext,
                              submitForReview: true,
                              actorName: profile?.name || 'Minutes Preparer',
                            }),
                          'Minutes submitted for configured approval workflow.',
                        )
                      }
                      className="btn-primary"
                    >
                      Submit for Approval
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-4">
            <div className="portal-card p-5 space-y-3">
              <h3 className="font-serif text-lg font-bold text-navy-900 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-navy-800" />
                Approval Workflow ({meeting.minutesApprovalMode.replace(/_/g, ' ')})
              </h3>
              <p className="text-[11px] text-slate-500">
                Account sign-offs represent internal governance approval, not legally certified cryptographic signatures.
              </p>
              {minutes?.approvalSlots?.map((slot) => (
                <div key={slot.slotId} className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-navy-900">{slot.label}</span>
                    <span className="uppercase text-[10px] font-bold">{slot.status}</span>
                  </div>
                  {slot.actorName && (
                    <p className="text-[11px] text-slate-600">
                      Signed by {slot.actorName} ({formatDateInTimezone(slot.actedAt, timeZone)})
                    </p>
                  )}
                  {slot.status === 'pending' && minutes.status === 'under_review' && canApproveMinutes && !isLocked
                    && (!slot.assignedUid || slot.assignedUid === uid)
                    && (slot.requiredRole === 'any_approver' || slot.requiredRole === effectiveRole)
                    && (minutes.workflowMode !== 'sequential' || minutes.approvalSlots.find(s => s.status === 'pending') === slot) && (
                    <div className="space-y-1.5">
                      <input
                        value={minApprovalNote}
                        onChange={(e) => setMinApprovalNote(e.target.value)}
                        placeholder="Approval / revision note..."
                        className="input-field"
                      />
                      <label className="inline-flex items-center gap-1.5 text-[11px]">
                        <input type="checkbox" checked={publishOnFinal} onChange={(e) => setPublishOnFinal(e.target.checked)} />
                        Publish to audience on final approval
                      </label>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runOp(
                              () =>
                                backendApi.decideMeetingMinutesApprovalSpark({
                                  meeting,
                                  minutes,
                                  slotId: slot.slotId,
                                  decision: 'approved',
                                  actorRole: effectiveRole,
                                  actorName: profile?.name || 'Approver',
                                  note: minApprovalNote,
                                  publishToAudience: publishOnFinal,
                                }),
                              'Approval slot recorded.',
                            )
                          }
                          className="btn-primary text-[11px] px-2.5 py-1"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            runOp(
                              () =>
                                backendApi.decideMeetingMinutesApprovalSpark({
                                  meeting,
                                  minutes,
                                  slotId: slot.slotId,
                                  decision: 'revision_requested',
                                  actorRole: effectiveRole,
                                  actorName: profile?.name || 'Approver',
                                  note: minApprovalNote,
                                }),
                              'Revision requested.',
                            )
                          }
                          className="btn-secondary text-[11px] px-2.5 py-1"
                        >
                          Request Revision
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {minutesVersions.length > 0 && (
              <div className="portal-card p-5 space-y-2">
                <h3 className="font-serif text-lg font-bold text-navy-900">Immutable Version History</h3>
                {minutesVersions.map((v) => (
                  <div key={v.id} className="rounded-lg border border-beige-200 p-2.5 text-[11px]">
                    <p className="font-bold text-navy-900">
                      Version v{v.versionNumber} ({v.status})
                    </p>
                    <p className="text-slate-500">{formatDateTimeInTimezone(v.createdAt, timeZone)}</p>
                    {v.amendmentReason && <p className="text-slate-700">Reason: {v.amendmentReason}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: RESOLUTIONS & ACTION ITEMS */}
      {tab === 'resolutions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
          <div className="lg:col-span-6 portal-card p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <Gavel className="h-5 w-5 text-navy-700" />
              Resolutions ({scopedResolutions.length})
            </h2>
            {scopedResolutions.map((r) => (
              <div key={r.id} className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="font-mono font-bold text-navy-800">{r.referenceNumber}</span>
                  <span className="uppercase text-[10px] font-bold">{r.status}</span>
                </div>
                <p className="font-bold text-navy-900">{r.title}</p>
                <p className="text-slate-700">{r.decisionText}</p>
              </div>
            ))}
            {canManage && !isLocked && (
              <div className="space-y-2 pt-2 border-t border-beige-200">
                <p className="font-bold text-navy-900">Record Resolution</p>
                <input value={resTitle} onChange={(e) => setResTitle(e.target.value)} placeholder="Resolution title..." className="input-field" />
                <textarea rows={2} value={resDecision} onChange={(e) => setResDecision(e.target.value)} placeholder="Full decision text..." className="input-field" />
                <div className="grid grid-cols-3 gap-2">
                  <select value={resStatus} onChange={(e) => setResStatus(e.target.value as MeetingResolutionStatus)} className="input-field">
                    <option value="approved">Approved</option>
                    <option value="proposed">Proposed</option>
                    <option value="deferred">Deferred</option>
                    <option value="in_progress">In Progress</option>
                    <option value="implemented">Implemented</option>
                  </select>
                  <select value={resRespUid} onChange={(e) => setResRespUid(e.target.value)} className="input-field">
                    <option value="">Responsible...</option>
                    {members.filter((m) => m.status === 'active').map((m) => (
                      <option key={m.uid} value={m.uid}>{m.name}</option>
                    ))}
                  </select>
                  <input type="date" value={resDeadline} onChange={(e) => setResDeadline(e.target.value)} className="input-field" />
                </div>
                <button
                  type="button"
                  disabled={busy || !resTitle.trim() || !resDecision.trim()}
                  onClick={() => {
                    const rm = members.find((x) => x.uid === resRespUid);
                    void runOp(
                      () =>
                        backendApi
                          .saveMeetingResolutionSpark({
                            meeting,
                            title: resTitle,
                            decisionText: resDecision,
                            status: resStatus,
                            responsibleUid: rm?.uid,
                            responsibleName: rm?.name,
                            deadline: resDeadline || undefined,
                            actorName: profile?.name || 'Officer',
                          })
                          .then(() => {
                            setResTitle('');
                            setResDecision('');
                          }),
                      'Resolution recorded.',
                    );
                  }}
                  className="btn-secondary"
                >
                  <Plus className="h-3.5 w-3.5" /> Save Resolution
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-6 portal-card p-6 space-y-4">
            <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <ListChecks className="h-5 w-5 text-navy-700" />
              Action Items ({scopedActionItems.length})
            </h2>
            {scopedActionItems.map((act) => (
              <div key={act.id} className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-navy-900">{act.title}</p>
                  <p className="text-slate-600">
                    {act.responsibleName} • Due {formatDateInTimezone(act.dueDate, timeZone)} • {act.status.replace(/_/g, ' ')}
                  </p>
                </div>
                {act.linkedTaskId ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/tasks`)}
                    className="btn-secondary text-[11px] px-2.5 py-1"
                  >
                    Task Linked ({act.linkedTaskId.slice(0, 12)})
                  </button>
                ) : (
                  canManage &&
                  !isLocked && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runOp(
                          () =>
                            backendApi
                              .convertActionItemToTaskSpark({
                                actionItem: act,
                                actorName: profile?.name || 'Organizer',
                              })
                              .then(() => undefined),
                          'Action item converted into an assigned workflow task.',
                        )
                      }
                      className="btn-primary text-[11px] px-2.5 py-1"
                    >
                      Convert to Task
                    </button>
                  )
                )}
              </div>
            ))}

            {canManage && !isLocked && (
              <div className="space-y-2 pt-2 border-t border-beige-200">
                <p className="font-bold text-navy-900">Create Action Item</p>
                <input value={actTitle} onChange={(e) => setActTitle(e.target.value)} placeholder="Action item title..." className="input-field" />
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select value={actRespUid} onChange={(e) => setActRespUid(e.target.value)} className="input-field sm:col-span-2">
                    <option value="">Assignee...</option>
                    {members.filter((m) => m.status === 'active').map((m) => (
                      <option key={m.uid} value={m.uid}>{m.name}</option>
                    ))}
                  </select>
                  <input type="date" value={actDue} onChange={(e) => setActDue(e.target.value)} className="input-field" />
                  <input
                    type="number"
                    min={0}
                    max={50}
                    value={actCredits}
                    onChange={(e) => setActCredits(Number(e.target.value) || 0)}
                    className="input-field"
                    placeholder="Credits"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || !actTitle.trim() || !actRespUid}
                  onClick={() => {
                    const rm = members.find((x) => x.uid === actRespUid);
                    if (!rm) return;
                    void runOp(
                      () =>
                        backendApi
                          .createMeetingActionItemSpark({
                            meeting,
                            title: actTitle,
                            responsibleUid: rm.uid,
                            responsibleName: rm.name,
                            dueDate: actDue,
                            priority: actPriority,
                            reviewerUids: [uid],
                            creditValue: actCredits,
                          })
                          .then(() => setActTitle('')),
                      'Action item created and assignee notified.',
                    );
                  }}
                  className="btn-secondary"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Action Item
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 8: OFFICIAL DOCUMENTS & CSV */}
      {tab === 'documents' && !canExport && <p role="status">Official exports require meeting record export permission.</p>}
      {tab === 'documents' && canExport && (
        <div className="portal-card p-6 space-y-4 text-xs">
          <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
            <FileText className="h-5 w-5 text-navy-800" />
            Official Institutional PDF &amp; CSV Documents
          </h2>
          <p className="text-slate-600">
            Generated client-side using free `jsPDF` with configured SJMCH Puri branding, draft watermarks where unapproved, and formula-safe CSV exports (private absence explanations excluded).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(
              [
                { type: 'meeting_notice', label: '1. Meeting Notice PDF' },
                { type: 'meeting_agenda', label: '2. Meeting Agenda PDF' },
                { type: 'attendance_sheet', label: '3. Attendance Sheet PDF' },
                { type: 'minutes_of_meeting', label: '4. Minutes of Meeting PDF' },
                { type: 'resolution_summary', label: '5. Resolution Summary PDF' },
                { type: 'followup_action_report', label: '6. Follow-Up Report PDF' },
                { type: 'room_usage_register', label: '7. Room Usage Register PDF' },
                { type: 'participation_report', label: '8. Participation Report PDF' },
              ] as Array<{ type: OfficialMeetingDocumentType; label: string }>
            ).filter(d => {
              if (['attendance_sheet','participation_report'].includes(d.type)) return canManageAttendance;
              if (d.type === 'room_usage_register') return canManageRooms;
              return true;
            }).map((d) => (
              <button
                key={d.type}
                type="button"
                onClick={() =>
                  exportOfficialMeetingPdf({
                    docType: d.type,
                    meeting,
                    config: mtgCfg,
                    attendance,
                    minutes,
                    resolutions: scopedResolutions,
                    actionItems: scopedActionItems,
                    roomRegister,
                  })
                }
                className="btn-secondary justify-start"
              >
                <Download className="h-3.5 w-3.5 shrink-0" />
                {d.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-2 border-t border-beige-200">
            {canManageAttendance && <button
              type="button"
              onClick={() =>
                handleDownloadCsv(
                  `${meeting.referenceNumber.replace(/[/\\]/g, '-')}-attendance.csv`,
                  buildMeetingAttendanceCsv(meeting, attendance),
                )
              }
              className="btn-secondary"
            >
              Export Attendance CSV
            </button>}
            <button
              type="button"
              onClick={() =>
                handleDownloadCsv(
                  `${meeting.referenceNumber.replace(/[/\\]/g, '-')}-resolutions.csv`,
                  buildMeetingResolutionsCsv(scopedResolutions),
                )
              }
              className="btn-secondary"
            >
              Export Resolutions CSV
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
