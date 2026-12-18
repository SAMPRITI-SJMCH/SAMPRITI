import {
  Timestamp,
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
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
  const seq = await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const nextSeq = snap.exists() ? Number((snap.data() as { nextSeq?: number }).nextSeq || 0) + 1 : 1;
    tx.set(counterRef, { nextSeq, updatedAt: new Date().toISOString() }, { merge: true });
    return nextSeq;
  });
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
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new Error('Meeting end time must be after start time.');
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
            meetingTitle: payload.title.trim(),
            status: bookingStatus,
            requestedByUid: user.uid,
            approvedByUid: bookingStatus === 'confirmed' ? user.uid : undefined,
            createdAt: now,
            updatedAt: now,
          }),
        );
      });
    });
  }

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
    agendaItems: payload.agendaItems,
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

  await setDoc(doc(db, COLLECTIONS.MEETINGS, meetingId), record);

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

  // Release old room bookings on cancel/reject/reschedule
  if (payload.nextStatus === 'cancelled' || payload.nextStatus === 'rejected' || isReschedule) {
    const oldBookings = await getDocs(
      query(collection(db, COLLECTIONS.ROOM_BOOKINGS), where('meetingId', '==', cur.id)),
    );
    if (!oldBookings.empty) {
      const batch = writeBatch(db);
      oldBookings.docs.forEach((b) =>
        batch.update(b.ref, { status: 'cancelled', updatedAt: now }),
      );
      await batch.commit();
    }
  }

  // Re-lock room slots if scheduled/rescheduled into a room
  if (
    nextRoomId &&
    (payload.nextStatus === 'scheduled' || isReschedule) &&
    (cur.format === 'physical' || cur.format === 'hybrid')
  ) {
    const slots = computeDeterministicRoomSlots(nextStart, nextEnd, cur.timezone);
    await runTransaction(db, async (tx) => {
      const slotRefs = slots.map((s) =>
        doc(db, COLLECTIONS.ROOM_BOOKINGS, `${nextRoomId}__${s.slotKey}`),
      );
      const snaps = await Promise.all(slotRefs.map((r) => tx.get(r)));
      for (const sSnap of snaps) {
        if (sSnap.exists()) {
          const ex = sSnap.data() as { status?: string; meetingId?: string; meetingRef?: string };
          if (ex.status === 'confirmed' && ex.meetingId !== cur.id) {
            throw new Error(`Room conflict with ${ex.meetingRef || 'existing reservation'}.`);
          }
        }
      }
      slots.forEach((s, idx) => {
        tx.set(slotRefs[idx], {
          id: `${nextRoomId}__${s.slotKey}`,
          roomId: nextRoomId,
          roomName: nextVenue,
          dateKey: s.dateKey,
          slotKey: s.slotKey,
          startAt: s.startAt,
          endAt: s.endAt,
          meetingId: cur.id,
          meetingRef: cur.referenceNumber,
          meetingTitle: cur.title,
          status: 'confirmed',
          requestedByUid: cur.proposedByUid,
          approvedByUid: user.uid,
          createdAt: now,
          updatedAt: now,
        });
      });
    });
  }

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

  await updateDoc(
    ref,
    stripUndefined({
      status: payload.nextStatus,
      startAt: nextStart,
      endAt: nextEnd,
      scheduledDateKey: getDateKeyInTimezone(nextStart, cur.timezone) || cur.scheduledDateKey,
      roomId: nextRoomId,
      venueName: nextVenue,
      approvedByUid:
        payload.nextStatus === 'approved' || payload.nextStatus === 'scheduled' ? user.uid : cur.approvedByUid,
      approvedByName:
        payload.nextStatus === 'approved' || payload.nextStatus === 'scheduled'
          ? payload.actorName
          : cur.approvedByName,
      approvalNote: payload.note?.trim() || cur.approvalNote,
      rejectionReason: payload.nextStatus === 'rejected' ? payload.note?.trim() : cur.rejectionReason,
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
    }),
  );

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
    agendaItems: payload.agendaItems,
    agendaPublished: payload.publishAgenda !== undefined ? payload.publishAgenda : cur.agendaPublished,
    agendaPublishedAt: payload.publishAgenda ? now : cur.agendaPublishedAt || null,
    history: payload.publishAgenda
      ? [...(cur.history || []), { action: 'agenda_published', actorUid: user.uid, actorName: payload.actorName, timestamp: now }]
      : cur.history || [],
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

export async function releaseMeetingAttendanceCreditsSpark(payload: {
  meetingId: string;
  awards: Array<{ uid: string; memberName: string; amount: number }>;
  actorRole: UserRole;
  actorName: string;
}): Promise<{ awardedCount: number }> {
  const { user, db } = assertSignedIn();
  if (payload.awards.length === 0) return { awardedCount: 0 };

  const meetingRef = doc(db, COLLECTIONS.MEETINGS, payload.meetingId);
  const meetingSnap = await getDoc(meetingRef);
  if (!meetingSnap.exists()) throw new Error('Meeting not found.');
  const meeting = meetingSnap.data() as MeetingRecord;
  if (meeting.attendanceStatus !== 'finalized') {
    throw new Error('Attendance must be finalized before releasing attendance credits.');
  }
  if (!meeting.attendanceCreditPolicy.enabled) {
    throw new Error('Attendance credits are disabled for this meeting.');
  }

  const now = new Date().toISOString();
  const batch = writeBatch(db);
  let awardedCount = 0;

  for (const row of payload.awards) {
    if (row.uid === user.uid || row.amount <= 0) continue;
    const txId = `mtg_att_${payload.meetingId}_${row.uid}`;
    const existingTx = await getDoc(doc(db, COLLECTIONS.CREDIT_TRANSACTIONS, txId));
    if (existingTx.exists()) continue;

    const memRef = doc(db, COLLECTIONS.MEMBERS, row.uid);
    const memSnap = await getDoc(memRef);
    if (!memSnap.exists()) continue;
    const memStats = ((memSnap.data() as { stats?: Record<string, number> }).stats || {});
    const prevTotal = Number(memStats.totalCredits || 0);
    const prevCompleted = Number(memStats.completedTasks || 0);
    const prevPending = Number(memStats.pendingTasks || 0);

    batch.set(doc(db, COLLECTIONS.CREDIT_TRANSACTIONS, txId), {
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
      'stats.completedTasks': prevCompleted,
      'stats.pendingTasks': prevPending,
      'stats.lastCreditTxId': txId,
      updatedAt: now,
    });

    batch.update(doc(db, COLLECTIONS.MEETING_ATTENDANCE, `${payload.meetingId}__${row.uid}`), {
      creditsAwarded: row.amount,
      creditTransactionId: txId,
      updatedAt: now,
    });
    awardedCount += 1;
  }

  if (awardedCount > 0) {
    batch.update(meetingRef, {
      'attendanceCreditPolicy.releasedAt': now,
      'attendanceCreditPolicy.releasedByUid': user.uid,
      'attendanceCreditPolicy.approvedByUid': user.uid,
      'attendanceCreditPolicy.approvedByName': payload.actorName,
      'attendanceCreditPolicy.approvedAt': now,
      history: [
        ...(meeting.history || []),
        {
          action: 'credits_released',
          actorUid: user.uid,
          actorName: payload.actorName,
          note: `Released attendance credits to ${awardedCount} verified member(s).`,
          timestamp: now,
        },
      ],
      updatedAt: now,
    });
    await batch.commit();
  }

  return { awardedCount };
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
  const liveSnap = await getDoc(minRef);
  const live = liveSnap.exists() ? (liveSnap.data() as MeetingMinutesRecord) : null;
  if (live && live.status === 'finalized') {
    throw new Error('Finalized minutes cannot be edited directly. Create an authorized amendment version instead.');
  }
  if (
    live &&
    payload.expectedRevisionToken !== undefined &&
    live.revisionToken !== payload.expectedRevisionToken
  ) {
    throw new Error('Minutes were updated by another editor. Reload the latest draft before saving.');
  }

  const now = new Date().toISOString();
  const nextStatus = payload.submitForReview ? 'under_review' : 'draft';
  const approvalSlots =
    live?.approvalSlots?.length
      ? payload.submitForReview
        ? buildInitialApprovalSlots(
            payload.meeting.minutesApprovalMode,
            payload.meeting.minutesCommitteeUids,
          )
        : live.approvalSlots
      : buildInitialApprovalSlots(
          payload.meeting.minutesApprovalMode,
          payload.meeting.minutesCommitteeUids,
        );

  await setDoc(
    minRef,
    stripUndefined({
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
    await updateDoc(doc(db, COLLECTIONS.MEETINGS, payload.meeting.id), {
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
  const now = new Date().toISOString();
  const res = applyMinutesApprovalDecision({
    minutes: payload.minutes,
    slotId: payload.slotId,
    actorUid: user.uid,
    actorName: payload.actorName,
    actorRole: payload.actorRole,
    decision: payload.decision,
    note: payload.note,
    nowIso: now,
  });

  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.MEETING_MINUTES, payload.meeting.id), {
    approvalSlots: res.updatedSlots,
    status: res.nextStatus,
    publishedToAudience: res.allApproved ? Boolean(payload.publishToAudience) : false,
    publishedAt: res.allApproved && payload.publishToAudience ? now : null,
    updatedAt: now,
  });

  if (res.allApproved) {
    const verId = `${payload.meeting.id}_v${payload.minutes.currentVersion}`;
    batch.set(
      doc(db, COLLECTIONS.MEETING_MINUTES_VERSIONS, verId),
      stripUndefined({
        id: verId,
        meetingId: payload.meeting.id,
        versionNumber: payload.minutes.currentVersion,
        status: 'finalized',
        preparedByUid: payload.minutes.preparedByUid,
        preparedByName: payload.minutes.preparedByName,
        summary: payload.minutes.summary,
        discussionNotes: payload.minutes.discussionNotes,
        decisionsTaken: payload.minutes.decisionsTaken,
        deferredMatters: payload.minutes.deferredMatters,
        nextMeetingNotes: payload.minutes.nextMeetingNotes,
        approvalSlots: res.updatedSlots,
        amendmentReason: payload.minutes.amendmentReason,
        createdAt: now,
      }),
    );
    batch.update(doc(db, COLLECTIONS.MEETINGS, payload.meeting.id), {
      minutesStatus: 'finalized',
      status: 'finalized',
      history: [
        ...(payload.meeting.history || []),
        {
          action: 'finalized',
          actorUid: user.uid,
          actorName: payload.actorName,
          note: `Minutes v${payload.minutes.currentVersion} finalized.`,
          timestamp: now,
        },
      ],
      updatedAt: now,
    });
  } else {
    batch.update(doc(db, COLLECTIONS.MEETINGS, payload.meeting.id), {
      minutesStatus: res.nextStatus,
      updatedAt: now,
    });
  }
  await batch.commit();

  if (res.allApproved && payload.publishToAudience && payload.meeting.invitedUids.length > 0) {
    await dispatchInAppNotifications({
      recipientUids: payload.meeting.invitedUids,
      type: 'meeting_minutes_approved',
      category: 'events',
      priority: 'normal',
      title: `Minutes Finalized: ${payload.meeting.referenceNumber}`,
      body: `Official Minutes of Meeting v${payload.minutes.currentVersion} for "${payload.meeting.title}" are now available.`,
      actionRoute: `/meetings/${payload.meeting.id}`,
      sourceType: 'meeting',
      sourceId: payload.meeting.id,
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
  await updateDoc(doc(db, COLLECTIONS.MEETING_MINUTES, payload.meeting.id), {
    currentVersion: nextVer,
    supersedesVersion: payload.minutes.currentVersion,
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
  const actSnap = await getDoc(actRef);
  if (!actSnap.exists()) throw new Error('Action item not found.');
  const live = actSnap.data() as MeetingActionItemRecord;
  if (live.linkedTaskId) {
    throw new Error(`Action item already converted to task (${live.linkedTaskId}). Duplicate task creation blocked.`);
  }

  const now = new Date().toISOString();
  const defaultWf = BUILTIN_WORKFLOW_TEMPLATES[0];
  const wfVersionId = `${defaultWf.id}_v1`;
  const wfVerSnap = await getDoc(doc(db, COLLECTIONS.WORKFLOW_VERSIONS, wfVersionId));
  const wfVerData = wfVerSnap.exists() ? (wfVerSnap.data() as { definition?: unknown; versionNumber?: number }) : null;
  const taskId = `task_mtg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const batch = writeBatch(db);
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

  await batch.commit();
  return taskId;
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
