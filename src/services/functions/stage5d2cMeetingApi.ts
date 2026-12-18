import {
  Timestamp,
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import { getDateKeyInTimezone } from '@/utils/calendarEngine';
import {
  applyMinutesApprovalDecision,
  buildInitialApprovalSlots,
  computeDeterministicRoomSlots,
  formatMeetingReference,
  isValidMeetingTransition,
  validateMeetingUrlSafe,
} from '@/utils/meetingEngine';
import { dispatchInAppNotifications } from '@/services/functions/sparkFallback';
import { BUILTIN_WORKFLOW_TEMPLATES } from '@/config/defaultWorkflows';
import type {
  MeetingActionItemRecord,
  MeetingAgendaItem,
  MeetingAttendanceCreditPolicy,
  MeetingAttendanceMethod,
  MeetingAttendanceRecord,
  MeetingAttendanceSessionStatus,
  MeetingAttendanceStatus,
  MeetingAudienceType,
  MeetingFormat,
  MeetingMinutesRecord,
  MeetingRecord,
  MeetingResolutionStatus,
  MeetingRsvpResponse,
  MeetingStatus,
  MeetingVisibility,
  MinutesApprovalWorkflowMode,
  RoomUsageRegisterRecord,
  TaskPriority,
  UserRole,
} from '@/types/domain';

function assertSignedIn() {
  const { auth, db } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) throw new Error('You must be signed in.');
  return { user, db };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

async function allocateCounterRef(
  prefix: 'MTG' | 'RES',
  cycle: string,
  formatPattern = 'SMP/{cycle}/MTG/{seq}',
): Promise<string> {
  const { db } = getFirebaseClient();
  const safeCycle = (cycle || '2026-27').replace(/[^a-zA-Z0-9-]/g, '-');
  const counterId = `${prefix}_${safeCycle}`;
  const counterRef = doc(db, COLLECTIONS.MEETING_COUNTERS, counterId);
  const allocate = () => runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const nextSeq = snap.exists() ? Number((snap.data() as { nextSeq?: number }).nextSeq || 0) + 1 : 1;
    tx.set(counterRef, { nextSeq, updatedAt: new Date().toISOString() }, { merge: true });
    return nextSeq;
  });
  // Avoid submitting a stale nextSeq when two dialogs race in the same browser.
  const seq = navigator.locks ? await navigator.locks.request('meeting-counter:'+counterId, allocate) : await allocate();
  return formatMeetingReference(formatPattern, cycle, seq, prefix);
}

export async function createOrProposeMeetingSpark(payload: {
  title: string;
  purpose: string;
  categoryId: string;
  categoryLabel: string;
  mode: 'propose' | 'schedule' | 'draft';
  format: MeetingFormat;
  visibility: MeetingVisibility;
  startAt: string;
  endAt: string;
  timezone: string;
  roomId?: string;
  venueName: string;
  meetingUrl?: string;
  chairpersonUid?: string;
  chairpersonName?: string;
  audienceType: MeetingAudienceType;
  invitedUids: string[];
  requiredUids: string[];
  optionalUids: string[];
  teamIds: string[];
  projectId?: string;
  projectTitle?: string;
  sessionId?: string;
  sessionLabel?: string;
  agendaItems: MeetingAgendaItem[];
  minutesApprovalMode: MinutesApprovalWorkflowMode;
  minutesCommitteeUids?: string[];
  attendanceCreditPolicy: MeetingAttendanceCreditPolicy;
  allowedAttendanceMethods: MeetingAttendanceMethod[];
  supportingNotes?: string;
  referenceFormat?: string;
  organizerName: string;
}): Promise<{ id: string; referenceNumber: string }> {
  const { user, db } = assertSignedIn();
  if (!payload.title.trim() || !payload.purpose.trim()) {
    throw new Error('Meeting title and purpose are required.');
  }
  if (!validateMeetingUrlSafe(payload.meetingUrl)) {
    throw new Error('Meeting URL must start with https:// or be an internal portal path.');
  }
  const startMs = new Date(payload.startAt).getTime();
  const endMs = new Date(payload.endAt).getTime();
  if (endMs - Math.floor(startMs / 1800000) * 1800000 > 24 * 1800000) throw new Error('Room window exceeds 24 slots.');
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new Error('Meeting end time must be after start time.');
  }

  if (payload.minutesApprovalMode === 'committee' &&
      (![2,3].includes(payload.minutesCommitteeUids?.length || 0) ||
        new Set(payload.minutesCommitteeUids).size !== payload.minutesCommitteeUids?.length)) {
    throw new Error('Select two or three distinct committee approvers.');
  }
  const meetingId = `mtg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const referenceNumber = await allocateCounterRef(
    'MTG',
    payload.sessionLabel || payload.sessionId || '2026-27',
    payload.referenceFormat,
  );
  const status: MeetingStatus =
    payload.mode === 'schedule' ? 'scheduled' : payload.mode === 'draft' ? 'draft' : 'proposed';
  const dateKey = getDateKeyInTimezone(payload.startAt, payload.timezone) || payload.startAt.slice(0, 10);

  const record: MeetingRecord = stripUndefined({
    id: meetingId,
    referenceNumber,
    title: payload.title.trim(),
    purpose: payload.purpose.trim(),
    categoryId: payload.categoryId,
    categoryLabel: payload.categoryLabel,
    status,
    attendanceStatus: 'not_opened' as const,
    minutesStatus: 'not_started' as const,
    format: payload.format,
    visibility: payload.visibility,
    scheduledDateKey: dateKey,
    startAt: new Date(payload.startAt).toISOString(),
    endAt: new Date(payload.endAt).toISOString(),
    timezone: payload.timezone,
    roomId: payload.roomId || undefined,
    venueName: payload.venueName.trim() || 'TBD',
    meetingUrl: payload.meetingUrl?.trim() || undefined,
    chairpersonUid: payload.chairpersonUid || undefined,
    chairpersonName: payload.chairpersonName || undefined,
    organizerUid: user.uid,
    organizerName: payload.organizerName,
    proposedByUid: user.uid,
    proposedByName: payload.organizerName,
    approvedByUid: status === 'scheduled' ? user.uid : undefined,
    approvedByName: status === 'scheduled' ? payload.organizerName : undefined,
    audienceType: payload.audienceType,
    invitedUids: Array.from(new Set(payload.invitedUids)),
    requiredUids: Array.from(new Set(payload.requiredUids)),
    optionalUids: Array.from(new Set(payload.optionalUids)),
    teamIds: Array.from(new Set(payload.teamIds)),
    projectId: payload.projectId || undefined,
    projectTitle: payload.projectTitle || undefined,
    sessionId: payload.sessionId || undefined,
    sessionLabel: payload.sessionLabel || undefined,
    agendaPublished: status === 'scheduled' && payload.agendaItems.length > 0,
    agendaPublishedAt: status === 'scheduled' && payload.agendaItems.length > 0 ? now : undefined,
    agendaItems: payload.agendaItems.map(item => stripUndefined({...item})),
    minutesApprovalMode: payload.minutesApprovalMode,
    minutesCommitteeUids: payload.minutesCommitteeUids,
    attendanceCreditPolicy: status === 'scheduled'
      ? payload.attendanceCreditPolicy
      : { ...payload.attendanceCreditPolicy, enabled: false },
    allowedAttendanceMethods: payload.allowedAttendanceMethods,
    supportingNotes: payload.supportingNotes?.trim() || undefined,
    history: [
      {
        action: (status === 'scheduled' ? 'scheduled' : status === 'draft' ? 'created' : 'proposed') as
          | 'scheduled'
          | 'created'
          | 'proposed',
        actorUid: user.uid,
        actorName: payload.organizerName,
        note: status === 'proposed' ? 'Submitted meeting proposal for approval.' : 'Meeting created.',
        timestamp: now,
      },
    ],
    createdByUid: user.uid,
    createdAt: now,
    updatedAt: now,
  });

  const meetingRef = doc(db, COLLECTIONS.MEETINGS, meetingId);
  // If booking a registered society room for a confirmed scheduled meeting, lock deterministic 30-min slots transactionally
  if (payload.roomId && (payload.format === 'physical' || payload.format === 'hybrid')) {
    const slots = computeDeterministicRoomSlots(payload.startAt, payload.endAt, payload.timezone);
    const bookingStatus = status === 'scheduled' ? 'confirmed' : 'requested';
    await runTransaction(db, async (tx) => {
      const slotRefs = slots.map((s) =>
        doc(db, COLLECTIONS.ROOM_BOOKINGS, `${payload.roomId}__${s.slotKey}`),
      );
      const snaps = await Promise.all(slotRefs.map((r) => tx.get(r)));
      for (const snap of snaps) {
        if (snap.exists()) {
          const existing = snap.data() as { status?: string; meetingRef?: string; meetingId?: string };
          if (existing.status === 'confirmed' && existing.meetingId !== meetingId) {
            throw new Error(
              `Room slot conflict with ${existing.meetingRef || 'an existing confirmed booking'}. Choose another slot or venue.`,
            );
          }
        }
      }
      slots.forEach((s, idx) => {
        tx.set(
          slotRefs[idx],
          stripUndefined({
            id: `${payload.roomId}__${s.slotKey}`,
            roomId: payload.roomId,
            roomName: payload.venueName,
            dateKey: s.dateKey,
            slotKey: s.slotKey,
            startAt: s.startAt,
            endAt: s.endAt,
            meetingId,
            meetingRef: referenceNumber,
            meetingTitle: payload.visibility === 'all_members' ? payload.title.trim() : 'Reserved',
            status: bookingStatus,
            requestedByUid: user.uid,
            approvedByUid: bookingStatus === 'confirmed' ? user.uid : undefined,
            createdAt: now,
            updatedAt: now,
          }),
        );
      });
      tx.set(meetingRef, record);
    });
  } else {
    await setDoc(meetingRef, record);
  }


  if (status === 'scheduled' && record.invitedUids.length > 0) {
    await dispatchInAppNotifications({
      recipientUids: record.invitedUids,
      type: 'meeting_invited',
      category: 'events',
      priority: 'normal',
      title: `Meeting Invitation: ${record.referenceNumber}`,
      body: `${record.title} on ${dateKey} at ${record.venueName}. Please submit your RSVP.`,
      actionRoute: `/meetings/${meetingId}`,
      sourceType: 'meeting',
      sourceId: meetingId,
    });
  }

  return { id: meetingId, referenceNumber };
}

export async function transitionMeetingLifecycleSpark(payload: {
  meetingId: string;
  nextStatus: MeetingStatus;
  actorName: string;
  note?: string;
  rescheduleStartAt?: string;
  rescheduleEndAt?: string;
  rescheduleVenueName?: string;
  rescheduleRoomId?: string;
  allowSelfApproval?: boolean;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const ref = doc(db, COLLECTIONS.MEETINGS, payload.meetingId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Meeting record not found.');
  const cur = snap.data() as MeetingRecord;

  if (!isValidMeetingTransition(cur.status, payload.nextStatus)) {
    throw new Error(`Invalid transition from ${cur.status} to ${payload.nextStatus}.`);
  }
  if (
    (payload.nextStatus === 'approved' || payload.nextStatus === 'scheduled') &&
    (cur.status === 'proposed' || cur.status === 'awaiting_approval' || cur.status === 'changes_requested') &&
    cur.proposedByUid === user.uid &&
    !payload.allowSelfApproval
  ) {
    throw new Error('Proposers cannot approve their own meeting proposal unless explicitly authorized.');
  }

  const now = new Date().toISOString();
  const isReschedule = Boolean(payload.rescheduleStartAt && payload.rescheduleEndAt);
  const nextStart = payload.rescheduleStartAt ? new Date(payload.rescheduleStartAt).toISOString() : cur.startAt;
  const nextEnd = payload.rescheduleEndAt ? new Date(payload.rescheduleEndAt).toISOString() : cur.endAt;
  const nextRoomId = payload.rescheduleRoomId !== undefined ? payload.rescheduleRoomId : cur.roomId;
  const nextVenue = payload.rescheduleVenueName || cur.venueName;

  // Read and replace the original reservation in one transaction with the meeting.
  const release = ['cancelled','rejected'].includes(payload.nextStatus) || isReschedule;
  const previous = release && cur.roomId
    ? computeDeterministicRoomSlots(cur.startAt,cur.endAt,cur.timezone) : [];
  const reserve = nextRoomId && (payload.nextStatus === 'scheduled' || isReschedule) && cur.format !== 'online';
  const slots = reserve ? computeDeterministicRoomSlots(nextStart,nextEnd,cur.timezone) : [];
  if (reserve && (!slots.length || new Date(slots[slots.length-1].endAt) < new Date(nextEnd)))
    throw new Error('Invalid room window or more than 24 slots.');

  const nextAction: MeetingRecord['history'][number]['action'] = isReschedule
    ? 'rescheduled'
    : payload.nextStatus === 'scheduled'
      ? 'scheduled'
      : payload.nextStatus === 'approved'
        ? 'approved'
        : payload.nextStatus === 'rejected'
          ? 'rejected'
          : payload.nextStatus === 'cancelled'
            ? 'cancelled'
            : payload.nextStatus === 'in_progress'
              ? 'started'
              : payload.nextStatus === 'completed'
                ? 'completed'
                : payload.nextStatus === 'archived'
                  ? 'archived'
                  : 'changes_requested';

  const deciding = ['proposed','awaiting_approval','changes_requested'].includes(cur.status);
  const legacyBookedRefs = release
    ? (
        await getDocs(
          query(
            collection(db, COLLECTIONS.ROOM_BOOKINGS),
            where('meetingId', '==', cur.id),
            where('status', '==', 'confirmed'),
            limit(48),
          ),
        ).catch(() => null)
      )?.docs.map((d) => d.ref) || []
    : [];

  await runTransaction(db, async tx => {
    const latest = await tx.get(ref);
    if (!latest.exists() || latest.data().updatedAt !== cur.updatedAt || latest.data().status !== cur.status)
      throw new Error('Meeting changed. Refresh before continuing.');
    const oldRefMap = new Map<string, ReturnType<typeof doc>>();
    for (const s of previous) {
      const r = doc(db, COLLECTIONS.ROOM_BOOKINGS, cur.roomId + '__' + s.slotKey);
      oldRefMap.set(r.id, r);
    }
    for (const r of legacyBookedRefs) {
      oldRefMap.set(r.id, r);
    }
    const oldRefs = Array.from(oldRefMap.values());
    const newRefs = slots.map(s => doc(db,COLLECTIONS.ROOM_BOOKINGS,nextRoomId + '__' + s.slotKey));
    const old = await Promise.all(oldRefs.map(r => tx.get(r)));
    const held = await Promise.all(newRefs.map(r => tx.get(r)));
    old.forEach(s => {
      if (s.data()?.meetingId === cur.id && !newRefs.some(r => r.id === s.id))
        tx.update(s.ref,{ status:'cancelled', updatedAt:now });
    });
    held.forEach((s,i) => {
      if (s.data()?.status === 'confirmed' && s.data()?.meetingId !== cur.id)
        throw new Error('Room conflict with another confirmed reservation.');
      tx.set(s.ref,{ ...slots[i], id:s.id, roomId:nextRoomId, roomName:nextVenue,
        meetingId:cur.id, meetingRef:cur.referenceNumber,
        meetingTitle:cur.visibility === 'all_members' ? cur.title : 'Reserved',
        status:'confirmed', requestedByUid:cur.proposedByUid, approvedByUid:user.uid, createdAt:now, updatedAt:now });
    });
    tx.update(ref, stripUndefined({
      status: payload.nextStatus,
      ...(isReschedule ? {startAt:nextStart, endAt:nextEnd,
        scheduledDateKey:getDateKeyInTimezone(nextStart,cur.timezone) || cur.scheduledDateKey,
        roomId:nextRoomId, venueName:nextVenue} : {}),
      ...(deciding && ['approved','scheduled'].includes(payload.nextStatus)
        ? {approvedByUid:user.uid, approvedByName:payload.actorName} : {}),
      approvalNote: deciding ? payload.note?.trim() : undefined,
      rejectionReason: payload.nextStatus === 'rejected' ? payload.note?.trim() : undefined,
      history: [
        ...(cur.history || []),
        stripUndefined({
          action: nextAction,
          actorUid: user.uid,
          actorName: payload.actorName,
          note: payload.note?.trim() || undefined,
          timestamp: now,
        }),
      ],
      updatedAt: now,
    }));
  });

  const notifRecipients = Array.from(new Set([...(cur.invitedUids || []), cur.proposedByUid])).filter(Boolean);
  if (payload.nextStatus === 'cancelled') {
    await dispatchInAppNotifications({
      recipientUids: notifRecipients,
      type: 'meeting_cancelled',
      category: 'events',
      priority: 'high',
      title: `Meeting Cancelled: ${cur.referenceNumber}`,
      body: `${cur.title} was cancelled. ${payload.note || ''}`.trim(),
      actionRoute: `/meetings/${cur.id}`,
      sourceType: 'meeting',
      sourceId: cur.id,
    });
  } else if (isReschedule) {
    await dispatchInAppNotifications({
      recipientUids: notifRecipients,
      type: 'meeting_rescheduled',
      category: 'events',
      priority: 'high',
      title: `Meeting Rescheduled: ${cur.referenceNumber}`,
      body: `${cur.title} moved to ${getDateKeyInTimezone(nextStart, cur.timezone)} at ${nextVenue}.`,
      actionRoute: `/meetings/${cur.id}`,
      sourceType: 'meeting',
      sourceId: cur.id,
    });
  } else if (
    payload.nextStatus === 'approved' ||
    payload.nextStatus === 'scheduled' ||
    payload.nextStatus === 'rejected' ||
    payload.nextStatus === 'changes_requested'
  ) {
    await dispatchInAppNotifications({
      recipientUids: [cur.proposedByUid],
      type: 'meeting_proposal_decision',
      category: 'events',
      priority: 'high',
      title: `Proposal ${payload.nextStatus.replace(/_/g, ' ')}: ${cur.referenceNumber}`,
      body: `${cur.title} — ${payload.note || 'Updated by authorized reviewer.'}`,
      actionRoute: `/meetings/${cur.id}`,
      sourceType: 'meeting',
      sourceId: cur.id,
    });
  }
}

export async function submitMeetingRsvpSpark(payload: {
  meetingId: string;
  memberName: string;
  memberDesignation?: string;
  required: boolean;
  response: MeetingRsvpResponse;
  absenceReason?: string;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const rsvpId = `${payload.meetingId}__${user.uid}`;
  await setDoc(
    doc(db, COLLECTIONS.MEETING_RSVPS, rsvpId),
    stripUndefined({
      id: rsvpId,
      meetingId: payload.meetingId,
      uid: user.uid,
      memberName: payload.memberName,
      memberDesignation: payload.memberDesignation || undefined,
      required: payload.required,
      response: payload.response,
      absenceReason: payload.response === 'unable' ? payload.absenceReason?.trim() || undefined : undefined,
      updatedAt: new Date().toISOString(),
    }),
  );
}

export async function saveMeetingAgendaSpark(payload: {
  meetingId: string;
  agendaItems: MeetingAgendaItem[];
  publishAgenda?: boolean;
  actorName: string;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const ref = doc(db, COLLECTIONS.MEETINGS, payload.meetingId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Meeting not found.');
  const cur = snap.data() as MeetingRecord;
  const now = new Date().toISOString();

  await updateDoc(ref, {
    agendaItems: payload.agendaItems.map(item => stripUndefined({...item})),
    ...(payload.publishAgenda ? {
      agendaPublished: true, agendaPublishedAt: now,
      history: [...(cur.history || []), { action: 'agenda_published', actorUid: user.uid, actorName: payload.actorName, timestamp: now }],
    } : {}),
    updatedAt: now,
  });

  if (payload.publishAgenda && cur.invitedUids.length > 0) {
    await dispatchInAppNotifications({
      recipientUids: cur.invitedUids,
      type: 'meeting_agenda_published',
      category: 'events',
      priority: 'normal',
      title: `Agenda Published: ${cur.referenceNumber}`,
      body: `The agenda for "${cur.title}" has been published.`,
      actionRoute: `/meetings/${cur.id}`,
      sourceType: 'meeting',
      sourceId: cur.id,
    });
  }
}

export async function setAttendanceSessionStatusSpark(payload: {
  meetingId: string;
  nextAttendanceStatus: MeetingAttendanceSessionStatus;
  actorName: string;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const ref = doc(db, COLLECTIONS.MEETINGS, payload.meetingId);
  const snap = await getDoc(ref);
  if (!snap.exists()) throw new Error('Meeting not found.');
  const cur = snap.data() as MeetingRecord;
  const now = new Date().toISOString();
  const action =
    payload.nextAttendanceStatus === 'open'
      ? 'attendance_opened'
      : payload.nextAttendanceStatus === 'closed'
        ? 'attendance_closed'
        : 'attendance_finalized';

  await updateDoc(ref, {
    attendanceStatus: payload.nextAttendanceStatus,
    history: [...(cur.history || []), { action, actorUid: user.uid, actorName: payload.actorName, timestamp: now }],
    updatedAt: now,
  });

  if (payload.nextAttendanceStatus === 'open' && cur.invitedUids.length > 0) {
    await dispatchInAppNotifications({
      recipientUids: cur.invitedUids,
      type: 'meeting_attendance_opened',
      category: 'events',
      priority: 'normal',
      title: `Attendance Open: ${cur.referenceNumber}`,
      body: `Check-in is now open for "${cur.title}".`,
      actionRoute: `/meetings/${cur.id}`,
      sourceType: 'meeting',
      sourceId: cur.id,
    });
  }
}

export async function generateOrRotateQrChallengeSpark(payload: {
  meetingId: string;
  windowMinutes: number;
  deactivate?: boolean;
}): Promise<{ token: string; expiresAt: string; active: boolean }> {
  const { user, db } = assertSignedIn();
  const nowMs = Date.now();
  const mins = Math.min(180, Math.max(2, payload.windowMinutes || 20));
  const expMs = nowMs + mins * 60_000;
  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);
  const token = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const active = !payload.deactivate;
  const expiresAt = new Date(expMs).toISOString();

  await setDoc(doc(db, COLLECTIONS.MEETING_QR_CHALLENGES, payload.meetingId), {
    id: payload.meetingId,
    meetingId: payload.meetingId,
    token,
    active,
    expiresAt,
    expiresAtTimestamp: Timestamp.fromMillis(expMs),
    createdByUid: user.uid,
    createdAt: new Date(nowMs).toISOString(),
    rotatedAt: new Date(nowMs).toISOString(),
  });
  return { token, expiresAt, active };
}

export async function recordMemberCheckInSpark(payload: {
  meetingId: string;
  memberName: string;
  memberDesignation?: string;
  method: 'qr_checkin' | 'organizer_verified';
  submittedQrToken?: string;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const attId = `${payload.meetingId}__${user.uid}`;
  const now = new Date().toISOString();
  await setDoc(
    doc(db, COLLECTIONS.MEETING_ATTENDANCE, attId),
    stripUndefined({
      id: attId,
      meetingId: payload.meetingId,
      uid: user.uid,
      memberName: payload.memberName,
      memberDesignation: payload.memberDesignation || undefined,
      status: 'pending_verification',
      method: payload.method,
      submittedQrToken: payload.submittedQrToken || undefined,
      verificationStatus: 'pending_verification',
      checkedInAt: now,
      corrections: [],
      updatedAt: now,
    }),
  );
}

export async function markOrganizerAttendanceSpark(payload: {
  meetingId: string;
  targetUid: string;
  memberName: string;
  memberDesignation?: string;
  status: MeetingAttendanceStatus;
  verificationStatus: 'verified' | 'pending_verification';
  method?: MeetingAttendanceMethod;
  correctionReason?: string;
  actorName: string;
  checkOut?: boolean;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const attId = `${payload.meetingId}__${payload.targetUid}`;
  const ref = doc(db, COLLECTIONS.MEETING_ATTENDANCE, attId);
  const snap = await getDoc(ref);
  const now = new Date().toISOString();
  const prev = snap.exists() ? (snap.data() as MeetingAttendanceRecord) : null;
  const corrections = [...(prev?.corrections || [])];
  if (prev && payload.correctionReason?.trim()) {
    corrections.push({
      previousStatus: prev.status,
      newStatus: payload.status,
      reason: payload.correctionReason.trim(),
      correctedByUid: user.uid,
      correctedByName: payload.actorName,
      correctedAt: now,
    });
  }

  await setDoc(
    ref,
    stripUndefined({
      id: attId,
      meetingId: payload.meetingId,
      uid: payload.targetUid,
      memberName: payload.memberName,
      memberDesignation: payload.memberDesignation || undefined,
      status: payload.status,
      method: payload.method || prev?.method || 'manual',
      verificationStatus: payload.verificationStatus,
      checkedInAt: prev?.checkedInAt || now,
      checkedOutAt: payload.checkOut ? now : prev?.checkedOutAt,
      verifiedByUid: payload.verificationStatus === 'verified' ? user.uid : prev?.verifiedByUid,
      verifiedByName: payload.verificationStatus === 'verified' ? payload.actorName : prev?.verifiedByName,
      creditsAwarded: prev?.creditsAwarded || 0,
      creditTransactionId: prev?.creditTransactionId,
      corrections,
      updatedAt: now,
    }),
  );
}

export interface CreditReleaseProgress {
  totalEligible: number;
  processedCount: number;
  alreadyProcessedCount: number;
  failedCount: number;
  remainingCount: number;
  failedRecipients: Array<{ uid: string; memberName: string; reason: string }>;
  status: 'running' | 'completed' | 'partial' | 'failed';
}

export async function releaseMeetingAttendanceCreditsSpark(payload: {
  meetingId: string;
  awards: Array<{ uid: string; memberName: string; amount: number }>;
  actorRole: UserRole;
  actorName: string;
  onProgress?: (progress: CreditReleaseProgress) => void;
}): Promise<{
  awardedCount: number;
  alreadyProcessedCount: number;
  failedRecipients: Array<{ uid: string; memberName: string; reason: string }>;
  totalEligible: number;
  status: 'completed' | 'partial' | 'failed';
}> {
  const { user, db } = assertSignedIn();
  const eligible = payload.awards.filter((row) => row.uid !== user.uid && row.amount > 0);
  const totalEligible = eligible.length;
  if (totalEligible === 0) {
    return {
      awardedCount: 0,
      alreadyProcessedCount: 0,
      failedRecipients: [],
      totalEligible: 0,
      status: 'completed',
    };
  }

  const meetingRef = doc(db, COLLECTIONS.MEETINGS, payload.meetingId);
  // Each recipient is a separate atomic unit. A retry skips already committed ledger IDs.
  let awardedCount = 0;
  let alreadyProcessedCount = 0;
  const failedRecipients: Array<{ uid: string; memberName: string; reason: string }> = [];

  const emitProgress = (running: boolean) => {
    const completed = awardedCount + alreadyProcessedCount + failedRecipients.length;
    const remainingCount = Math.max(0, totalEligible - completed);
    const status: CreditReleaseProgress['status'] = running
      ? 'running'
      : failedRecipients.length === 0
        ? 'completed'
        : awardedCount > 0 || alreadyProcessedCount > 0
          ? 'partial'
          : 'failed';
    payload.onProgress?.({
      totalEligible,
      processedCount: awardedCount,
      alreadyProcessedCount,
      failedCount: failedRecipients.length,
      remainingCount,
      failedRecipients: [...failedRecipients],
      status,
    });
  };

  emitProgress(true);

  for (const row of eligible) {
    const txId = 'mtg_att_' + payload.meetingId + '_' + row.uid;
    const txRef = doc(db, COLLECTIONS.CREDIT_TRANSACTIONS, txId);
    const memRef = doc(db, COLLECTIONS.MEMBERS, row.uid);
    try {
      const applied = await runTransaction(db, async (batch) => {
        const [meetingSnap, existingTx, memSnap] = await Promise.all([
          batch.get(meetingRef),
          batch.get(txRef),
          batch.get(memRef),
        ]);
        if (existingTx.exists()) return false;
        if (!meetingSnap.exists() || !memSnap.exists()) {
          throw new Error('Meeting or recipient record no longer exists.');
        }
        const meeting = meetingSnap.data() as MeetingRecord;
        if (meeting.attendanceStatus !== 'finalized' || !meeting.attendanceCreditPolicy.enabled) {
          throw new Error('Finalized attendance with an enabled credit policy is required.');
        }
        const prevTotal = Number(memSnap.data().stats?.totalCredits || 0);
        const now = new Date().toISOString();
        batch.set(txRef, {
          id: txId,
          memberUid: row.uid,
          type: 'meeting_attendance',
          meetingId: payload.meetingId,
          amount: row.amount,
          reason: `Verified attendance: ${meeting.referenceNumber} — ${meeting.title}`,
          sessionId: meeting.sessionId || null,
          issuedByUid: user.uid,
          issuedByRole: payload.actorRole,
          createdAt: now,
        });

        batch.update(memRef, {
          'stats.totalCredits': prevTotal + row.amount,
          'stats.lastCreditTxId': txId,
          updatedAt: now,
        });

        batch.update(doc(db, COLLECTIONS.MEETING_ATTENDANCE, `${payload.meetingId}__${row.uid}`), {
          creditsAwarded: row.amount,
          creditTransactionId: txId,
          updatedAt: now,
        });
        return true;
      });

      if (applied) {
        awardedCount++;
      } else {
        alreadyProcessedCount++;
      }
    } catch (err) {
      failedRecipients.push({
        uid: row.uid,
        memberName: row.memberName,
        reason: err instanceof Error ? err.message : 'Transaction failed',
      });
    }
    emitProgress(true);
  }

  emitProgress(false);
  const finalStatus: 'completed' | 'partial' | 'failed' =
    failedRecipients.length === 0 ? 'completed' : awardedCount > 0 || alreadyProcessedCount > 0 ? 'partial' : 'failed';

  if (awardedCount > 0) {
    void (async () => {
      try {
        const mSnap = await getDoc(meetingRef);
        if (mSnap.exists()) {
          const meeting = mSnap.data() as MeetingRecord;
          const existingHistory = Array.isArray(meeting.history) ? meeting.history : [];
          const now = new Date().toISOString();
          await updateDoc(meetingRef, {
            'attendanceCreditPolicy.releasedAt': now,
            'attendanceCreditPolicy.releasedByUid': user.uid,
            'attendanceCreditPolicy.approvedByUid': user.uid,
            'attendanceCreditPolicy.approvedByName': payload.actorName,
            'attendanceCreditPolicy.approvedAt': now,
            history: [
              ...existingHistory.slice(-49),
              {
                action: 'credits_released',
                actorUid: user.uid,
                actorName: payload.actorName,
                note: `Verified attendance credit release (${awardedCount} awarded of ${totalEligible} eligible)`,
                timestamp: now,
              },
            ],
            updatedAt: now,
          });
        }
      } catch {
        // Recipient ledgers are already committed atomically; metadata update is non-blocking.
      }
    })();
  }

  return {
    awardedCount,
    alreadyProcessedCount,
    failedRecipients,
    totalEligible,
    status: finalStatus,
  };
}

export async function saveMeetingMinutesDraftSpark(payload: {
  meeting: MeetingRecord;
  existingMinutes: MeetingMinutesRecord | null;
  expectedRevisionToken?: number;
  summary: string;
  discussionNotes: string;
  decisionsTaken: string;
  deferredMatters: string;
  nextMeetingNotes?: string;
  submitForReview?: boolean;
  actorName: string;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const minRef = doc(db, COLLECTIONS.MEETING_MINUTES, payload.meeting.id);
  await runTransaction(db, async tx => {
  const liveSnap = await tx.get(minRef);
  const live = liveSnap.exists() ? (liveSnap.data() as MeetingMinutesRecord) : null;
  if (live && live.status === 'finalized') {
    throw new Error('Finalized minutes cannot be edited directly. Create an authorized amendment version instead.');
  }
  if (
    live?.revisionToken !== payload.expectedRevisionToken
  ) {
    throw new Error('Minutes were updated by another editor. Reload the latest draft before saving.');
  }

  const now = new Date().toISOString();
  const nextStatus = payload.submitForReview ? 'under_review' : 'draft';
  const approvalSlots = buildInitialApprovalSlots(payload.meeting.minutesApprovalMode,payload.meeting.minutesCommitteeUids);
  tx.set(minRef,stripUndefined({
      amendmentReason:live?.amendmentReason,
      supersedesVersion:live?.supersedesVersion,
      id: payload.meeting.id,
      meetingId: payload.meeting.id,
      currentVersion: live?.currentVersion || 1,
      revisionToken: (live?.revisionToken || 0) + 1,
      status: nextStatus,
      workflowMode: payload.meeting.minutesApprovalMode,
      approvalSlots,
      preparedByUid: live?.preparedByUid || user.uid,
      preparedByName: live?.preparedByName || payload.actorName,
      summary: payload.summary,
      discussionNotes: payload.discussionNotes,
      decisionsTaken: payload.decisionsTaken,
      deferredMatters: payload.deferredMatters,
      nextMeetingNotes: payload.nextMeetingNotes?.trim() || undefined,
      publishedToAudience: false,
      updatedAt: now,
    }),
  );

  if (payload.submitForReview) {
    tx.update(doc(db, COLLECTIONS.MEETINGS, payload.meeting.id), {
      minutesStatus: 'under_review',
      status:
        payload.meeting.status === 'completed' || payload.meeting.status === 'minutes_pending'
          ? 'minutes_under_review'
          : payload.meeting.status,
      history: [
        ...(payload.meeting.history || []),
        { action: 'minutes_submitted', actorUid: user.uid, actorName: payload.actorName, timestamp: now },
      ],
      updatedAt: now,
    });
  }
  });
}

export async function decideMeetingMinutesApprovalSpark(payload: {
  meeting: MeetingRecord;
  minutes: MeetingMinutesRecord;
  slotId: string;
  decision: 'approved' | 'rejected' | 'revision_requested';
  actorRole: UserRole;
  actorName: string;
  note?: string;
  publishToAudience?: boolean;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const meetingRef = doc(db, COLLECTIONS.MEETINGS, payload.meeting.id);
  const minutesRef = doc(db, COLLECTIONS.MEETING_MINUTES, payload.meeting.id);
  const publication = await runTransaction(db, async (tx) => {
    const [meetingSnap, minutesSnap] = await Promise.all([tx.get(meetingRef), tx.get(minutesRef)]);
    if (!meetingSnap.exists() || !minutesSnap.exists()) {
      throw new Error('Meeting or minutes no longer exist.');
    }
    const meeting = meetingSnap.data() as MeetingRecord;
    const minutes = minutesSnap.data() as MeetingMinutesRecord;
    if (minutes.revisionToken !== payload.minutes.revisionToken || minutes.status !== 'under_review') {
      throw new Error('Minutes changed. Review the latest version before recording your decision.');
    }

    const now = new Date().toISOString();
    const decision = applyMinutesApprovalDecision({
      minutes,
      slotId: payload.slotId,
      actorUid: user.uid,
      actorName: payload.actorName,
      actorRole: payload.actorRole,
      decision: payload.decision,
      note: payload.note,
      nowIso: now,
    });
    const publish = decision.allApproved && Boolean(payload.publishToAudience);
    tx.update(minutesRef, {
      revisionToken: minutes.revisionToken + 1,
      approvalSlots: decision.updatedSlots,
      status: decision.nextStatus,
      publishedToAudience: publish,
      publishedAt: publish ? now : null,
      updatedAt: now,
    });

    if (decision.allApproved) {
      const versionId = `${meetingRef.id}_v${minutes.currentVersion}`;
      tx.set(doc(db, COLLECTIONS.MEETING_MINUTES_VERSIONS, versionId), stripUndefined({
        id: versionId,
        meetingId: meetingRef.id,
        versionNumber: minutes.currentVersion,
        publishedToAudience: publish,
        status: 'finalized',
        preparedByUid: minutes.preparedByUid,
        preparedByName: minutes.preparedByName,
        summary: minutes.summary,
        discussionNotes: minutes.discussionNotes,
        decisionsTaken: minutes.decisionsTaken,
        deferredMatters: minutes.deferredMatters,
        nextMeetingNotes: minutes.nextMeetingNotes,
        approvalSlots: decision.updatedSlots,
        amendmentReason: minutes.amendmentReason,
        createdAt: now,
      }));
      tx.update(meetingRef, {
        minutesStatus: 'finalized',
        status: 'finalized',
        history: [
          ...(meeting.history || []),
          {
            action: 'finalized',
            actorUid: user.uid,
            actorName: payload.actorName,
            note: `Minutes v${minutes.currentVersion} finalized.`,
            timestamp: now,
          },
        ],
        updatedAt: now,
      });
    } else if (decision.nextStatus !== meeting.minutesStatus) {
      tx.update(meetingRef, { minutesStatus: decision.nextStatus, updatedAt: now });
    }
    return publish ? { meeting, version: minutes.currentVersion } : null;
  });

  if (publication && publication.meeting.invitedUids.length > 0) {
    const { meeting, version } = publication;
    await dispatchInAppNotifications({
      recipientUids: meeting.invitedUids,
      type: 'meeting_minutes_approved',
      category: 'events',
      priority: 'normal',
      title: `Minutes Finalized: ${meeting.referenceNumber}`,
      body: `Official Minutes of Meeting v${version} for "${meeting.title}" are now available.`,
      actionRoute: `/meetings/${meetingRef.id}`,
      sourceType: 'meeting',
      sourceId: meetingRef.id,
    });
  }
}

export async function amendFinalizedMinutesSpark(payload: {
  meeting: MeetingRecord;
  minutes: MeetingMinutesRecord;
  amendmentReason: string;
  summary: string;
  discussionNotes: string;
  decisionsTaken: string;
  deferredMatters: string;
  actorName: string;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  if (!payload.amendmentReason.trim() || payload.amendmentReason.trim().length < 5) {
    throw new Error('Amendment reason (at least 5 characters) is required.');
  }
  const now = new Date().toISOString();
  const nextVer = payload.minutes.currentVersion + 1;
  const amendment = writeBatch(db);
  amendment.update(doc(db, COLLECTIONS.MEETING_MINUTES, payload.meeting.id), {
    currentVersion: nextVer,
    supersedesVersion: payload.minutes.currentVersion,
    publishedAt: null,
    amendmentReason: payload.amendmentReason.trim(),
    revisionToken: payload.minutes.revisionToken + 1,
    status: 'under_review',
    approvalSlots: buildInitialApprovalSlots(
      payload.meeting.minutesApprovalMode,
      payload.meeting.minutesCommitteeUids,
    ),
    preparedByUid: user.uid,
    preparedByName: payload.actorName,
    summary: payload.summary,
    discussionNotes: payload.discussionNotes,
    decisionsTaken: payload.decisionsTaken,
    deferredMatters: payload.deferredMatters,
    publishedToAudience: false,
    updatedAt: now,
  });
  amendment.update(doc(db, COLLECTIONS.MEETINGS, payload.meeting.id), {status: 'minutes_under_review', minutesStatus: 'under_review', updatedAt:now});
  await amendment.commit();
}

export async function saveMeetingResolutionSpark(payload: {
  meeting: MeetingRecord;
  title: string;
  decisionText: string;
  status: MeetingResolutionStatus;
  responsibleUid?: string;
  responsibleName?: string;
  responsibleTeamId?: string;
  responsibleTeamName?: string;
  deadline?: string;
  supersedesResolutionId?: string;
  actorName: string;
}): Promise<{ id: string; referenceNumber: string }> {
  const { user, db } = assertSignedIn();
  const id = `res_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const referenceNumber = await allocateCounterRef(
    'RES',
    payload.meeting.sessionLabel || payload.meeting.sessionId || '2026-27',
  );
  const now = new Date().toISOString();
  const batch = writeBatch(db);
  batch.set(
    doc(db, COLLECTIONS.MEETING_RESOLUTIONS, id),
    stripUndefined({
      id,
      referenceNumber,
      meetingId: payload.meeting.id,
      meetingTitle: payload.meeting.title,
      meetingRef: payload.meeting.referenceNumber,
      title: payload.title.trim(),
      decisionText: payload.decisionText.trim(),
      proposedByUid: user.uid,
      proposedByName: payload.actorName,
      decisionDate: now,
      approvedAuthority: payload.meeting.approvedByName || payload.actorName,
      responsibleUid: payload.responsibleUid || undefined,
      responsibleName: payload.responsibleName || undefined,
      responsibleTeamId: payload.responsibleTeamId || undefined,
      responsibleTeamName: payload.responsibleTeamName || undefined,
      deadline: payload.deadline || undefined,
      status: payload.status,
      supportingLinks: [],
      supersedesResolutionId: payload.supersedesResolutionId || undefined,
      sessionId: payload.meeting.sessionId || undefined,
      visibility: payload.meeting.visibility,
      createdAt: now,
      updatedAt: now,
    }),
  );
  if (payload.supersedesResolutionId) {
    batch.update(doc(db, COLLECTIONS.MEETING_RESOLUTIONS, payload.supersedesResolutionId), {
      status: 'superseded',
      supersededByResolutionId: id,
      updatedAt: now,
    });
  }
  await batch.commit();
  return { id, referenceNumber };
}

export async function createMeetingActionItemSpark(payload: {
  meeting: MeetingRecord;
  resolutionId?: string;
  resolutionRef?: string;
  title: string;
  description?: string;
  responsibleUid: string;
  responsibleName: string;
  responsibleTeamId?: string;
  responsibleTeamName?: string;
  projectId?: string;
  projectTitle?: string;
  dueDate: string;
  priority: TaskPriority;
  reviewerUids: string[];
  creditValue: number;
}): Promise<string> {
  const { user, db } = assertSignedIn();
  const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  await setDoc(
    doc(db, COLLECTIONS.MEETING_ACTION_ITEMS, id),
    stripUndefined({
      id,
      meetingId: payload.meeting.id,
      meetingTitle: payload.meeting.title,
      meetingRef: payload.meeting.referenceNumber,
      resolutionId: payload.resolutionId || undefined,
      resolutionRef: payload.resolutionRef || undefined,
      title: payload.title.trim(),
      description: payload.description?.trim() || undefined,
      responsibleUid: payload.responsibleUid,
      responsibleName: payload.responsibleName,
      responsibleTeamId: payload.responsibleTeamId || undefined,
      responsibleTeamName: payload.responsibleTeamName || undefined,
      projectId: payload.projectId || payload.meeting.projectId || undefined,
      projectTitle: payload.projectTitle || payload.meeting.projectTitle || undefined,
      dueDate: new Date(payload.dueDate).toISOString(),
      priority: payload.priority,
      reviewerUids: payload.reviewerUids,
      creditValue: payload.creditValue,
      status: 'pending',
      sessionId: payload.meeting.sessionId || undefined,
      visibility: payload.meeting.visibility,
      createdByUid: user.uid,
      createdAt: now,
      updatedAt: now,
    }),
  );

  await dispatchInAppNotifications({
    recipientUids: [payload.responsibleUid],
    type: 'meeting_action_assigned',
    category: 'tasks',
    priority: 'normal',
    title: `New Action Item (${payload.meeting.referenceNumber})`,
    body: `${payload.title.trim()} — due ${payload.dueDate.slice(0, 10)}.`,
    actionRoute: `/meetings/${payload.meeting.id}`,
    sourceType: 'meeting_action_item',
    sourceId: id,
  });

  return id;
}

export async function convertActionItemToTaskSpark(payload: {
  actionItem: MeetingActionItemRecord;
  actorName: string;
}): Promise<string> {
  const { user, db } = assertSignedIn();
  const actRef = doc(db, COLLECTIONS.MEETING_ACTION_ITEMS, payload.actionItem.id);
  const convert = () => runTransaction(db, async batch => {
  const actSnap = await batch.get(actRef);
  if (!actSnap.exists()) throw new Error('Action item not found.');
  const live = actSnap.data() as MeetingActionItemRecord;
  if (live.linkedTaskId) {
    throw new Error(`Action item already converted to task (${live.linkedTaskId}). Duplicate task creation blocked.`);
  }

  const now = new Date().toISOString();
  const defaultWf = BUILTIN_WORKFLOW_TEMPLATES[0];
  const wfVersionId = `${defaultWf.id}_v1`;
  const wfVerSnap = await batch.get(doc(db, COLLECTIONS.WORKFLOW_VERSIONS, wfVersionId));
  const wfVerData = wfVerSnap.exists() ? (wfVerSnap.data() as { definition?: unknown; versionNumber?: number }) : null;
  const taskId = 'task_mtg_' + actRef.id;
  if ((await batch.get(doc(db, COLLECTIONS.TASKS, taskId))).exists()) throw new Error('Linked task already exists.');
  batch.set(
    doc(db, COLLECTIONS.TASKS, taskId),
    stripUndefined({
      id: taskId,
      title: live.title,
      description:
        live.description ||
        `Converted from meeting action item (${live.meetingRef} — ${live.meetingTitle}).`,
      instructions: `Follow up and submit completion evidence referencing ${live.meetingRef}.`,
      projectId: live.projectId || undefined,
      teamId: live.responsibleTeamId || undefined,
      teamName: live.responsibleTeamName || undefined,
      reviewerUids: live.reviewerUids || [],
      assignedTo: [live.responsibleUid],
      createdByUid: user.uid,
      priority: live.priority,
      deadline: live.dueDate,
      creditValue: live.creditValue,
      attachments: [],
      workflowTemplateId: wfVerData ? defaultWf.id : undefined,
      workflowVersionId: wfVerData ? wfVersionId : undefined,
      workflowVersionNumber: wfVerData ? (wfVerData.versionNumber || 1) : undefined,
      workflowSnapshot: wfVerData ? wfVerData.definition : undefined,
      assigneeStates: {
        [live.responsibleUid]: {
          uid: live.responsibleUid,
          status: 'assigned',
          currentStageId: 'assigned',
          currentStageLabel: 'Assigned',
          updatedAt: now,
          history: [
            {
              status: 'assigned',
              actorUid: user.uid,
              note: `Converted from ${live.meetingRef} action item by ${payload.actorName}.`,
              timestamp: now,
            },
          ],
        },
      },
      sessionId: live.sessionId || undefined,
      createdAt: now,
      updatedAt: now,
    }),
  );

  batch.update(actRef, {
    status: 'converted_to_task',
    linkedTaskId: taskId,
    updatedAt: now,
  });

  return taskId;
  });
  return navigator.locks ? navigator.locks.request('meeting-action:'+actRef.id, convert) : convert();
}

export async function saveRoomUsageRegisterSpark(payload: {
  meeting: MeetingRecord;
  actualAttendanceCount: number;
  actualEntryTime?: string;
  actualExitTime?: string;
  libraryAssistantInformed: boolean;
  physicalRegisterCompleted: boolean;
  keyCollected: boolean;
  keyReturned: boolean;
  roomConditionConfirmed: boolean;
  executivePresenceConfirmed: boolean;
  remarks?: string;
  actorName: string;
}): Promise<void> {
  const { user, db } = assertSignedIn();
  const now = new Date().toISOString();
  const reg: RoomUsageRegisterRecord = stripUndefined({
    id: payload.meeting.id,
    meetingId: payload.meeting.id,
    meetingRef: payload.meeting.referenceNumber,
    roomId: payload.meeting.roomId || 'custom_venue',
    roomName: payload.meeting.venueName,
    purpose: payload.meeting.purpose,
    responsibleOfficerUid: payload.meeting.organizerUid,
    responsibleOfficerName: payload.meeting.organizerName,
    expectedParticipants: payload.meeting.invitedUids.length,
    actualAttendanceCount: payload.actualAttendanceCount,
    plannedEntryTime: payload.meeting.startAt,
    plannedExitTime: payload.meeting.endAt,
    actualEntryTime: payload.actualEntryTime || undefined,
    actualExitTime: payload.actualExitTime || undefined,
    libraryAssistantInformed: payload.libraryAssistantInformed,
    physicalRegisterCompleted: payload.physicalRegisterCompleted,
    keyCollected: payload.keyCollected,
    keyReturned: payload.keyReturned,
    roomConditionConfirmed: payload.roomConditionConfirmed,
    executivePresenceConfirmed: payload.executivePresenceConfirmed,
    remarks: payload.remarks?.trim() || undefined,
    updatedByUid: user.uid,
    updatedAt: now,
  });
  await setDoc(doc(db, COLLECTIONS.ROOM_USAGE_REGISTERS, payload.meeting.id), reg);
  await addDoc(collection(db, COLLECTIONS.AUDIT_LOGS), {
    actionType: 'room_register.updated',
    actorUid: user.uid,
    actorName: payload.actorName,
    targetId: payload.meeting.id,
    summary: `Updated Room Usage Register for ${payload.meeting.referenceNumber} (${payload.meeting.venueName}).`,
    createdAt: serverTimestamp(),
  }).catch(() => {});
}
