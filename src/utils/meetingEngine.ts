import { getDateKeyInTimezone } from '@/utils/calendarEngine';
import { formatDateInTimezone, resolveOperationalTimezone } from '@/utils/deadlineEngine';

export function formatDateTimeInTimezone(isoOrMs: string | number | undefined, timeZone: string): string {
  if (!isoOrMs) return '—';
  const d = new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return '—';
  const tz = resolveOperationalTimezone(timeZone);
  return `${formatDateInTimezone(d, tz)} ${d.toLocaleTimeString('en-IN', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}
import type {
  MeetingActionItemRecord,
  MeetingAgendaItem,
  MeetingAttendanceRecord,
  MeetingConfigSettings,
  MeetingMinutesRecord,
  MeetingRecord,
  MeetingResolutionRecord,
  MeetingRsvpRecord,
  MeetingStatus,
  MinutesApprovalSlot,
  MinutesApprovalWorkflowMode,
  UnifiedCalendarItem,
  UserRole,
} from '@/types/domain';

export const ALLOWED_MEETING_TRANSITIONS: Record<MeetingStatus, MeetingStatus[]> = {
  draft: ['proposed', 'awaiting_approval', 'scheduled', 'cancelled'],
  proposed: ['awaiting_approval', 'changes_requested', 'approved', 'scheduled', 'rejected', 'cancelled'],
  awaiting_approval: ['changes_requested', 'approved', 'scheduled', 'rejected', 'cancelled'],
  changes_requested: ['proposed', 'awaiting_approval', 'approved', 'scheduled', 'rejected', 'cancelled'],
  approved: ['scheduled', 'in_progress', 'cancelled'],
  scheduled: ['in_progress', 'completed', 'cancelled', 'scheduled'],
  in_progress: ['completed', 'minutes_pending', 'cancelled'],
  completed: ['minutes_pending', 'minutes_under_review', 'finalized', 'archived'],
  minutes_pending: ['minutes_under_review', 'finalized', 'archived'],
  minutes_under_review: ['minutes_pending', 'finalized', 'archived'],
  finalized: ['archived'],
  archived: [],
  cancelled: [],
  rejected: [],
};

export function isValidMeetingTransition(from: MeetingStatus, to: MeetingStatus): boolean {
  if (from === to) return true;
  return (ALLOWED_MEETING_TRANSITIONS[from] || []).includes(to);
}

export function formatMeetingReference(
  formatPattern: string,
  academicCycle: string,
  seq: number,
  kind: 'MTG' | 'RES' = 'MTG',
): string {
  const cleanCycle = (academicCycle || '2026-27')
    .replace(/–/g, '-')
    .replace(/^(\d{4})-20(\d{2})$/, '$1-$2');
  const padded = String(Math.max(1, seq)).padStart(3, '0');
  if (kind === 'RES') {
    return `SMP/${cleanCycle}/RES/${padded}`;
  }
  return (formatPattern || 'SMP/{cycle}/MTG/{seq}')
    .replace('{cycle}', cleanCycle)
    .replace('{seq}', padded);
}

/**
 * Decomposes an arbitrary meeting window into bounded 30-minute deterministic slot keys
 * (`YYYY-MM-DD_HHMM`, max 24 slots = 12 hours) so Firestore transactions can lock
 * `room_bookings/{roomId}__{slotKey}` reliably under Spark without server functions.
 */
export function computeDeterministicRoomSlots(
  startIso: string,
  endIso: string,
  timeZone = 'Asia/Kolkata',
): Array<{ dateKey: string; slotKey: string; startAt: string; endAt: string }> {
  const startMs = new Date(startIso).getTime();
  const endMsRaw = new Date(endIso).getTime();
  if (Number.isNaN(startMs)) return [];
  const endMs = Number.isNaN(endMsRaw) || endMsRaw <= startMs ? startMs + 30 * 60_000 : endMsRaw;
  const tz = resolveOperationalTimezone(timeZone);

  const step = 30 * 60_000;
  const firstBucket = Math.floor(startMs / step) * step;
  const slots: Array<{ dateKey: string; slotKey: string; startAt: string; endAt: string }> = [];

  for (let cur = firstBucket; cur < endMs && slots.length < 24; cur += step) {
    const dk = getDateKeyInTimezone(cur, tz);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(cur));
    const hh = parts.find((p) => p.type === 'hour')?.value || '00';
    const mm = Number(parts.find((p) => p.type === 'minute')?.value || '0') < 30 ? '00' : '30';
    const slotKey = `${dk}_${hh}${mm}`;
    slots.push({
      dateKey: dk,
      slotKey,
      startAt: new Date(cur).toISOString(),
      endAt: new Date(cur + step).toISOString(),
    });
  }
  return slots;
}

export function computeAgendaDurationSummary(
  agendaItems: MeetingAgendaItem[],
  startIso: string,
  endIso: string,
): {
  totalAgendaMinutes: number;
  scheduledMinutes: number;
  exceedsScheduled: boolean;
  approvedItemCount: number;
  suggestedItemCount: number;
} {
  const approvedItems = agendaItems.filter(
    (a) => a.approvalState === 'approved' && a.status !== 'deferred',
  );
  const totalAgendaMinutes = approvedItems.reduce(
    (sum, a) => sum + Math.max(0, Number(a.estimatedMinutes || 0)),
    0,
  );
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  const scheduledMinutes =
    !Number.isNaN(s) && !Number.isNaN(e) && e > s ? Math.round((e - s) / 60_000) : 60;
  return {
    totalAgendaMinutes,
    scheduledMinutes,
    exceedsScheduled: totalAgendaMinutes > scheduledMinutes,
    approvedItemCount: approvedItems.length,
    suggestedItemCount: agendaItems.filter((a) => a.approvalState === 'suggested').length,
  };
}

export function computeRsvpSummary(
  rsvps: MeetingRsvpRecord[],
  invitedUids: string[],
): {
  totalInvited: number;
  attending: number;
  tentative: number;
  unable: number;
  awaiting: number;
} {
  const map = new Map(rsvps.map((r) => [r.uid, r.response]));
  let attending = 0;
  let tentative = 0;
  let unable = 0;
  let awaiting = 0;
  const uniqueInvited = Array.from(new Set(invitedUids));
  for (const uid of uniqueInvited) {
    const res = map.get(uid) || 'awaiting';
    if (res === 'attending') attending += 1;
    else if (res === 'tentative') tentative += 1;
    else if (res === 'unable') unable += 1;
    else awaiting += 1;
  }
  return {
    totalInvited: uniqueInvited.length,
    attending,
    tentative,
    unable,
    awaiting,
  };
}

export function buildInitialApprovalSlots(
  mode: MinutesApprovalWorkflowMode,
  committeeUids: string[] = [],
): MinutesApprovalSlot[] {
  if (mode === 'secretary_only') {
    return [{ slotId: 'slot_sec', label: 'Secretary Sign-Off', requiredRole: 'secretary', status: 'pending' }];
  }
  if (mode === 'super_admin_only') {
    return [{ slotId: 'slot_sa', label: 'Super Admin Sign-Off', requiredRole: 'super_admin', status: 'pending' }];
  }
  if (mode === 'joint_secretary_super_admin' || mode === 'sequential') {
    return [
      { slotId: 'slot_sec', label: 'Secretary Approval', requiredRole: 'secretary', status: 'pending' },
      { slotId: 'slot_sa', label: 'Super Admin Approval', requiredRole: 'super_admin', status: 'pending' },
    ];
  }
  if (mode === 'committee' && committeeUids.length > 0) {
    return Array.from(new Set(committeeUids)).map((uid, idx) => ({
      slotId: `slot_comm_${idx + 1}`,
      label: `Committee Reviewer #${idx + 1}`,
      requiredRole: 'any_approver' as const,
      assignedUid: uid,
      status: 'pending' as const,
    }));
  }
  return [{ slotId: 'slot_single', label: 'Authorized Approver', requiredRole: 'any_approver', status: 'pending' }];
}

export function applyMinutesApprovalDecision(params: {
  minutes: MeetingMinutesRecord;
  slotId: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  decision: 'approved' | 'rejected' | 'revision_requested';
  note?: string;
  nowIso: string;
}): {
  updatedSlots: MinutesApprovalSlot[];
  nextStatus: MeetingMinutesRecord['status'];
  allApproved: boolean;
} {
  const { minutes, slotId, actorUid, actorName, actorRole, decision, note, nowIso } = params;
  const targetIdx = minutes.approvalSlots.findIndex((s) => s.slotId === slotId);
  if (targetIdx < 0) {
    throw new Error('Selected approval stage does not exist.');
  }
  const slot = minutes.approvalSlots[targetIdx];
  if (slot.status === 'approved') {
    throw new Error('This approval slot has already been signed off.');
  }
  if (slot.requiredRole === 'secretary' && actorRole !== 'secretary') {
    throw new Error('Only the serving Secretary can satisfy the Secretary approval slot.');
  }
  if (slot.requiredRole === 'super_admin' && actorRole !== 'super_admin') {
    throw new Error('Only the active Super Admin can satisfy the Super Admin approval slot.');
  }
  if (slot.assignedUid && slot.assignedUid !== actorUid) {
    throw new Error('This committee approval slot is assigned to a different officer.');
  }
  if (
    minutes.workflowMode === 'sequential' &&
    targetIdx > 0 &&
    minutes.approvalSlots[targetIdx - 1].status !== 'approved'
  ) {
    throw new Error('Previous sequential approval stage must be signed off first.');
  }
  // Prevent one person holding multiple roles from satisfying two distinct slots
  if (
    decision === 'approved' &&
    minutes.approvalSlots.some((s, idx) => idx !== targetIdx && s.status === 'approved' && s.actorUid === actorUid)
  ) {
    throw new Error('Distinct-person rule: one user cannot occupy multiple approval slots on the same minutes.');
  }

  const updatedSlots = minutes.approvalSlots.map((s, idx) => {
    if (idx !== targetIdx) return s;
    const updated: MinutesApprovalSlot = {
      ...s,
      status: decision,
      actorUid,
      actorName,
      actedAt: nowIso,
    };
    if (note && note.trim()) {
      updated.note = note.trim();
    } else {
      delete updated.note;
    }
    return updated;
  });

  if (decision === 'rejected' || decision === 'revision_requested') {
    return {
      updatedSlots,
      nextStatus: decision === 'revision_requested' ? 'changes_requested' : 'draft',
      allApproved: false,
    };
  }

  const allApproved = updatedSlots.every((s) => s.status === 'approved');
  return {
    updatedSlots,
    nextStatus: allApproved ? 'finalized' : 'under_review',
    allApproved,
  };
}

export interface AttendanceCreditPreviewRow {
  uid: string;
  memberName: string;
  attendanceStatus: MeetingAttendanceRecord['status'];
  proposedCredits: number;
  eligible: boolean;
  skipReason?: string;
}

export function computeAttendanceCreditPreview(params: {
  meeting: MeetingRecord;
  attendanceRecords: MeetingAttendanceRecord[];
  approverUid: string;
  secretaryCap: number;
  isSuperAdmin: boolean;
}): AttendanceCreditPreviewRow[] {
  const { meeting, attendanceRecords, approverUid, secretaryCap, isSuperAdmin } = params;
  const pol = meeting.attendanceCreditPolicy;
  if (!pol.enabled) return [];

  return attendanceRecords.map((rec) => {
    if (rec.creditTransactionId || (rec.creditsAwarded && rec.creditsAwarded > 0)) {
      return {
        uid: rec.uid,
        memberName: rec.memberName,
        attendanceStatus: rec.status,
        proposedCredits: 0,
        eligible: false,
        skipReason: 'Already awarded',
      };
    }
    if (rec.uid === approverUid) {
      return {
        uid: rec.uid,
        memberName: rec.memberName,
        attendanceStatus: rec.status,
        proposedCredits: 0,
        eligible: false,
        skipReason: 'Self-award blocked',
      };
    }
    if (rec.verificationStatus !== 'verified') {
      return {
        uid: rec.uid,
        memberName: rec.memberName,
        attendanceStatus: rec.status,
        proposedCredits: 0,
        eligible: false,
        skipReason: 'Pending verification',
      };
    }

    let raw = 0;
    if (rec.status === 'present') raw = pol.presentCredits;
    else if (rec.status === 'late') raw = pol.lateCredits;
    else if (rec.status === 'excused') raw = pol.excusedCredits;

    const capped = Math.min(
      Math.max(0, raw),
      Math.max(0, pol.maxCredits),
      isSuperAdmin ? Number.MAX_SAFE_INTEGER : Math.max(0, secretaryCap),
    );

    if (capped <= 0) {
      return {
        uid: rec.uid,
        memberName: rec.memberName,
        attendanceStatus: rec.status,
        proposedCredits: 0,
        eligible: false,
        skipReason: 'Status carries 0 credits',
      };
    }

    return {
      uid: rec.uid,
      memberName: rec.memberName,
      attendanceStatus: rec.status,
      proposedCredits: capped,
      eligible: true,
    };
  });
}

export function buildMeetingContinuitySuggestions(params: {
  meetings: MeetingRecord[];
  resolutions: MeetingResolutionRecord[];
  actionItems: MeetingActionItemRecord[];
  currentMeetingId?: string;
}): {
  unresolvedResolutions: MeetingResolutionRecord[];
  pendingActionItems: MeetingActionItemRecord[];
  deferredAgendaItems: Array<{ meetingId: string; meetingRef: string; meetingTitle: string; item: MeetingAgendaItem }>;
} {
  const unresolvedResolutions = params.resolutions.filter(
    (r) =>
      r.meetingId !== params.currentMeetingId &&
      r.visibility !== 'executive_only' &&
      (r.status === 'proposed' || r.status === 'approved' || r.status === 'deferred' || r.status === 'in_progress'),
  );
  const pendingActionItems = params.actionItems.filter(
    (a) =>
      a.meetingId !== params.currentMeetingId &&
      a.visibility !== 'executive_only' &&
      (a.status === 'pending' || a.status === 'overdue' || a.status === 'blocked' || a.status === 'deferred'),
  );
  const deferredAgendaItems: Array<{
    meetingId: string;
    meetingRef: string;
    meetingTitle: string;
    item: MeetingAgendaItem;
  }> = [];
  for (const m of params.meetings) {
    if (m.id === params.currentMeetingId || m.visibility === 'executive_only') continue;
    for (const item of m.agendaItems || []) {
      if (item.status === 'deferred') {
        deferredAgendaItems.push({
          meetingId: m.id,
          meetingRef: m.referenceNumber,
          meetingTitle: m.title,
          item,
        });
      }
    }
  }
  return { unresolvedResolutions, pendingActionItems, deferredAgendaItems };
}

/**
 * Projects authorized MeetingRecord documents cleanly into Phase 5D.2B UnifiedCalendarItem entries
 * without duplicating custom `calendar_events` records.
 */
export function deriveMeetingCalendarItems(params: {
  uid: string;
  role: UserRole;
  meetings: MeetingRecord[];
  timeZone: string;
}): UnifiedCalendarItem[] {
  const tz = resolveOperationalTimezone(params.timeZone);
  const items: UnifiedCalendarItem[] = [];
  for (const m of params.meetings) {
    if (m.status === 'draft' || m.status === 'rejected') continue;
    if (
      m.visibility === 'executive_only' &&
      params.role !== 'super_admin' &&
      params.role !== 'secretary' &&
      !m.invitedUids.includes(params.uid) &&
      m.organizerUid !== params.uid
    ) {
      continue;
    }

    const isInvited =
      m.invitedUids.includes(params.uid) ||
      m.organizerUid === params.uid ||
      m.chairpersonUid === params.uid ||
      m.proposedByUid === params.uid;
    const scopeTags: UnifiedCalendarItem['scopeTags'] = [];
    if (isInvited) scopeTags.push('my_calendar');
    if (m.visibility === 'all_members') scopeTags.push('society_calendar');
    if (m.projectId) scopeTags.push('project_calendar');
    if (m.teamIds.length > 0 || m.projectId) scopeTags.push('team_calendar');
    if (m.visibility === 'executive_only' || m.organizerUid === params.uid) {
      scopeTags.push('leadership_calendar');
    }

    items.push({
      id: `cal_mtg_${m.id}`,
      sourceId: m.id,
      sourceType: 'custom_schedule',
      title: `${m.referenceNumber} • ${m.title}`,
      description: m.purpose,
      category: 'editorial_planning',
      color: m.status === 'cancelled' ? '#64748b' : '#102542',
      startAt: m.startAt,
      endAt: m.endAt,
      allDay: false,
      isMultiDay: false,
      timezone: tz,
      location: m.venueName,
      meetingUrl: m.meetingUrl,
      priority: m.categoryId === 'emergency' ? 'urgent' : 'high',
      statusLabel: m.status.replace(/_/g, ' '),
      isCompleted: m.status === 'finalized' || m.status === 'archived',
      isCancelledOrArchived: m.status === 'cancelled' || m.status === 'archived',
      visibilityLabel:
        m.visibility === 'executive_only'
          ? 'Executive Meeting'
          : m.visibility === 'project_and_team'
            ? `Project / Team (${m.projectTitle || 'Scoped'})`
            : m.visibility === 'invited_only'
              ? 'Invited Participants'
              : 'Society Meeting',
      scopeTags: scopeTags.length > 0 ? Array.from(new Set(scopeTags)) : ['society_calendar'],
      projectId: m.projectId,
      projectTitle: m.projectTitle,
      teamId: m.teamIds[0],
      sessionId: m.sessionId,
      sessionLabel: m.sessionLabel,
      organizerName: m.organizerName,
      participantUids: m.invitedUids,
      actionRoute: `/meetings/${m.id}`,
    });
  }
  return items;
}

export function getMeetingStatusTone(status: MeetingStatus): string {
  if (status === 'finalized' || status === 'approved' || status === 'completed') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  }
  if (status === 'scheduled' || status === 'in_progress') {
    return 'bg-navy-50 text-navy-900 border-navy-200';
  }
  if (status === 'proposed' || status === 'awaiting_approval' || status === 'minutes_pending' || status === 'minutes_under_review') {
    return 'bg-amber-50 text-amber-900 border-amber-200';
  }
  if (status === 'changes_requested' || status === 'rejected' || status === 'cancelled') {
    return 'bg-rose-50 text-rose-800 border-rose-200';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function sanitizeCsvCell(value: unknown): string {
  const raw = String(value ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function validateMeetingUrlSafe(raw?: string): boolean {
  if (!raw || !raw.trim()) return true;
  const v = raw.trim();
  return /^https:\/\/[^\s]+$/i.test(v) || /^\/[a-zA-Z0-9_/?=&.-]*$/.test(v);
}

export function isMeetingEditableConfigAllowed(
  cfg: MeetingConfigSettings | undefined,
): boolean {
  return Boolean(cfg && cfg.categories.length > 0 && cfg.rooms.length > 0);
}
