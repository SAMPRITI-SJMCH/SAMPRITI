import {
  collection,
  doc,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from './collections';
import type {
  MeetingActionItemRecord,
  MeetingAttendanceRecord,
  MeetingMinutesRecord,
  MeetingMinutesVersion,
  MeetingQrChallenge,
  MeetingRecord,
  MeetingResolutionRecord,
  MeetingRsvpRecord,
  RoomBookingSlotRecord,
  RoomUsageRegisterRecord,
  UserRole,
} from '@/types/domain';

export function mapMeetingDoc(id: string, data: Record<string, unknown>): MeetingRecord {
  const cp = (data.attendanceCreditPolicy || {}) as Record<string, unknown>;
  return {
    id,
    referenceNumber: String(data.referenceNumber || `SMP/MTG/${id.slice(0, 6)}`),
    title: String(data.title || 'Society Meeting'),
    purpose: String(data.purpose || ''),
    categoryId: String(data.categoryId || 'other'),
    categoryLabel: String(data.categoryLabel || 'Other'),
    status: (data.status as MeetingRecord['status']) || 'scheduled',
    attendanceStatus: (data.attendanceStatus as MeetingRecord['attendanceStatus']) || 'not_opened',
    minutesStatus: (data.minutesStatus as MeetingRecord['minutesStatus']) || 'not_started',
    format: (data.format as MeetingRecord['format']) || 'physical',
    visibility: (data.visibility as MeetingRecord['visibility']) || 'all_members',
    scheduledDateKey: String(data.scheduledDateKey || ''),
    startAt: toIsoString(data.startAt),
    endAt: toIsoString(data.endAt, toIsoString(data.startAt)),
    timezone: String(data.timezone || 'Asia/Kolkata'),
    roomId: data.roomId ? String(data.roomId) : undefined,
    venueName: String(data.venueName || 'TBD'),
    meetingUrl: data.meetingUrl ? String(data.meetingUrl) : undefined,
    chairpersonUid: data.chairpersonUid ? String(data.chairpersonUid) : undefined,
    chairpersonName: data.chairpersonName ? String(data.chairpersonName) : undefined,
    organizerUid: String(data.organizerUid || ''),
    organizerName: String(data.organizerName || 'Organizer'),
    proposedByUid: String(data.proposedByUid || ''),
    proposedByName: String(data.proposedByName || 'Member'),
    approvedByUid: data.approvedByUid ? String(data.approvedByUid) : undefined,
    approvedByName: data.approvedByName ? String(data.approvedByName) : undefined,
    approvalNote: data.approvalNote ? String(data.approvalNote) : undefined,
    rejectionReason: data.rejectionReason ? String(data.rejectionReason) : undefined,
    audienceType: (data.audienceType as MeetingRecord['audienceType']) || 'entire_society',
    invitedUids: Array.isArray(data.invitedUids) ? (data.invitedUids as unknown[]).map(String) : [],
    requiredUids: Array.isArray(data.requiredUids) ? (data.requiredUids as unknown[]).map(String) : [],
    optionalUids: Array.isArray(data.optionalUids) ? (data.optionalUids as unknown[]).map(String) : [],
    teamIds: Array.isArray(data.teamIds) ? (data.teamIds as unknown[]).map(String) : [],
    projectId: data.projectId ? String(data.projectId) : undefined,
    projectTitle: data.projectTitle ? String(data.projectTitle) : undefined,
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    recurrence: (data.recurrence as MeetingRecord['recurrence']) || null,
    calendarEventId: data.calendarEventId ? String(data.calendarEventId) : undefined,
    agendaPublished: Boolean(data.agendaPublished),
    agendaPublishedAt: data.agendaPublishedAt ? toIsoString(data.agendaPublishedAt) : undefined,
    agendaItems: Array.isArray(data.agendaItems) ? (data.agendaItems as MeetingRecord['agendaItems']) : [],
    minutesApprovalMode:
      (data.minutesApprovalMode as MeetingRecord['minutesApprovalMode']) || 'joint_secretary_super_admin',
    minutesCommitteeUids: Array.isArray(data.minutesCommitteeUids)
      ? (data.minutesCommitteeUids as unknown[]).map(String)
      : undefined,
    attendanceCreditPolicy: {
      enabled: Boolean(cp.enabled),
      maxCredits: Number(cp.maxCredits ?? 25),
      presentCredits: Number(cp.presentCredits ?? 10),
      lateCredits: Number(cp.lateCredits ?? 5),
      excusedCredits: Number(cp.excusedCredits ?? 0),
      minMinutesRequired: cp.minMinutesRequired ? Number(cp.minMinutesRequired) : undefined,
      approverRole:
        (cp.approverRole as MeetingRecord['attendanceCreditPolicy']['approverRole']) || 'super_admin',
      approvedByUid: cp.approvedByUid ? String(cp.approvedByUid) : undefined,
      approvedByName: cp.approvedByName ? String(cp.approvedByName) : undefined,
      approvedAt: cp.approvedAt ? toIsoString(cp.approvedAt) : undefined,
      releasedAt: cp.releasedAt ? toIsoString(cp.releasedAt) : undefined,
      releasedByUid: cp.releasedByUid ? String(cp.releasedByUid) : undefined,
    },
    allowedAttendanceMethods: Array.isArray(data.allowedAttendanceMethods)
      ? (data.allowedAttendanceMethods as MeetingRecord['allowedAttendanceMethods'])
      : ['manual', 'qr_checkin', 'organizer_verified'],
    supportingNotes: data.supportingNotes ? String(data.supportingNotes) : undefined,
    history: Array.isArray(data.history) ? (data.history as MeetingRecord['history']) : [],
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export const NON_DRAFT_MEETING_STATUSES: MeetingRecord['status'][] = [
  'proposed',
  'awaiting_approval',
  'changes_requested',
  'approved',
  'scheduled',
  'in_progress',
  'completed',
  'minutes_pending',
  'minutes_under_review',
  'finalized',
  'archived',
  'cancelled',
  'rejected',
];

export interface SubscriptionPaginationMeta {
  loadedCount: number;
  hasMore: boolean;
  pageLimit: number;
}

export function buildProjectMeetingChunks(
  projectIds: string[],
  statusCount: number = NON_DRAFT_MEETING_STATUSES.length,
  maxDisjunctions = 30,
): string[][] {
  const unique = Array.from(new Set(projectIds.map((p) => p.trim()).filter(Boolean)));
  const safePerChunk = Math.max(1, Math.floor(maxDisjunctions / Math.max(1, statusCount)));
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += safePerChunk) {
    chunks.push(unique.slice(i, i + safePerChunk));
  }
  return chunks;
}

export function subscribeMeetings(
  params: {
    canManageAll: boolean;
    uid: string;
    role: UserRole;
    projectIds: string[];
    pageLimit?: number;
  },
  onData: (meetings: MeetingRecord[], meta?: SubscriptionPaginationMeta) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.MEETINGS);
  const pageLimit = Math.max(25, params.pageLimit ?? 200);
  let disposed = false;

  if (params.canManageAll) {
    return onSnapshot(
      query(baseRef, orderBy('startAt', 'desc'), limit(pageLimit + 1)),
      (snap) => {
        if (disposed) return;
        const hasMore = snap.docs.length > pageLimit;
        const docs = hasMore ? snap.docs.slice(0, pageLimit) : snap.docs;
        onData(
          docs.map((d) => mapMeetingDoc(d.id, d.data() as Record<string, unknown>)),
          { loadedCount: docs.length, hasMore, pageLimit },
        );
      },
      (err) => {
        if (!disposed) onError?.(err);
      },
    );
  }

  const buckets = new Map<string, MeetingRecord[]>();
  const bucketHasMore = new Map<string, boolean>();
  const emit = () => {
    if (disposed) return;
    const merged = new Map<string, MeetingRecord>();
    for (const list of buckets.values()) {
      for (const m of list) merged.set(m.id, m);
    }
    const sorted = Array.from(merged.values()).sort((a, b) => b.startAt.localeCompare(a.startAt));
    const hasMore = Array.from(bucketHasMore.values()).some(Boolean);
    onData(sorted, { loadedCount: sorted.length, hasMore, pageLimit });
  };

  const watch = (key: string, q: ReturnType<typeof query>, cap: number) =>
    onSnapshot(
      q,
      (snap) => {
        if (disposed) return;
        const more = snap.docs.length > cap;
        const docs = more ? snap.docs.slice(0, cap) : snap.docs;
        bucketHasMore.set(key, more);
        buckets.set(
          key,
          docs.map((d) => mapMeetingDoc(d.id, d.data() as Record<string, unknown>)),
        );
        emit();
      },
      (err) => {
        if (!disposed) onError?.(err);
      },
    );

  const nonDraftStatuses = NON_DRAFT_MEETING_STATUSES;
  const bucketCap = Math.min(pageLimit, 150);

  const unsubs: Unsubscribe[] = [
    watch(
      'all_members',
      query(baseRef, where('visibility', '==', 'all_members'), where('status', 'in', nonDraftStatuses), limit(bucketCap + 1)),
      bucketCap,
    ),
    watch(
      'invited',
      query(baseRef, where('invitedUids', 'array-contains', params.uid), where('status', 'in', nonDraftStatuses), limit(101)),
      100,
    ),
    watch('proposedBy', query(baseRef, where('proposedByUid', '==', params.uid), limit(61)), 60),
    watch('organizer', query(baseRef, where('organizerUid', '==', params.uid), limit(61)), 60),
  ];

  if (params.role === 'super_admin' || params.role === 'secretary') {
    unsubs.push(
      watch(
        'executive',
        query(baseRef, where('visibility', '==', 'executive_only'), where('status', 'in', nonDraftStatuses), limit(101)),
        100,
      ),
    );
  }

  // 13 status alternatives × two projects stays within Firestore's 30-disjunction cap.
  const projectChunks = buildProjectMeetingChunks(params.projectIds, nonDraftStatuses.length, 30);
  projectChunks.forEach((chunk, idx) => {
    unsubs.push(
      watch(
        `proj_${idx}`,
        query(
          baseRef,
          where('visibility', '==', 'project_and_team'),
          where('projectId', 'in', chunk),
          where('status', 'in', nonDraftStatuses),
          limit(101),
        ),
        100,
      ),
    );
  });

  return () => {
    disposed = true;
    unsubs.forEach((u) => u());
  };
}

export function subscribeMeetingResolutions(
  canReadAll: boolean,
  uid: string,
  role: UserRole,
  onData: (resolutions: MeetingResolutionRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.MEETING_RESOLUTIONS);
  if (canReadAll || role === 'super_admin' || role === 'secretary') {
    return onSnapshot(
      query(baseRef, limit(250)),
      (snap) => {
        onData(
          snap.docs
            .map((d) => ({ ...(d.data() as MeetingResolutionRecord), id: d.id }))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        );
      },
      (err) => onError?.(err),
    );
  }
  const buckets = new Map<string, MeetingResolutionRecord[]>();
  const emit = () => {
    const merged = new Map<string, MeetingResolutionRecord>();
    for (const list of buckets.values()) {
      for (const r of list) merged.set(r.id, r);
    }
    onData(Array.from(merged.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  };
  const unsubs = [
    onSnapshot(
      query(baseRef, where('visibility', '==', 'all_members'), limit(150)),
      (snap) => {
        buckets.set('pub', snap.docs.map((d) => ({ ...(d.data() as MeetingResolutionRecord), id: d.id })));
        emit();
      },
      (err) => onError?.(err),
    ),
    onSnapshot(
      query(baseRef, where('responsibleUid', '==', uid), limit(80)),
      (snap) => {
        buckets.set('resp', snap.docs.map((d) => ({ ...(d.data() as MeetingResolutionRecord), id: d.id })));
        emit();
      },
      (err) => onError?.(err),
    ),
  ];
  return () => unsubs.forEach((u) => u());
}

export function subscribeMeetingActionItems(
  canReadAll: boolean,
  uid: string,
  onData: (items: MeetingActionItemRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.MEETING_ACTION_ITEMS);
  if (canReadAll) {
    return onSnapshot(
      query(baseRef, limit(250)),
      (snap) => {
        onData(
          snap.docs
            .map((d) => ({ ...(d.data() as MeetingActionItemRecord), id: d.id }))
            .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
        );
      },
      (err) => onError?.(err),
    );
  }
  return onSnapshot(
    query(baseRef, where('responsibleUid', '==', uid), limit(150)),
    (snap) => {
      onData(
        snap.docs
          .map((d) => ({ ...(d.data() as MeetingActionItemRecord), id: d.id }))
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeRoomBookings(
  onData: (bookings: RoomBookingSlotRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    query(collection(db, COLLECTIONS.ROOM_BOOKINGS), limit(250)),
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as RoomBookingSlotRecord), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribeMeetingDetailBundle(params: {
  meetingId: string;
  uid: string;
  canSeeAllRsvps: boolean;
  canSeeAllAttendance: boolean;
  canSeeQrChallenge: boolean;
  canSeeRoomRegister: boolean;
  rsvpLimit?: number;
  attendanceLimit?: number;
  onDetailMeta?: (meta: { rsvpHasMore: boolean; attendanceHasMore: boolean }) => void;
  onRsvps: (items: MeetingRsvpRecord[]) => void;
  onAttendance: (items: MeetingAttendanceRecord[]) => void;
  onMinutes: (item: MeetingMinutesRecord | null) => void;
  onMinutesVersions: (items: MeetingMinutesVersion[]) => void;
  onQrChallenge: (item: MeetingQrChallenge | null) => void;
  onRoomRegister: (item: RoomUsageRegisterRecord | null) => void;
}): Unsubscribe {
  const { db } = getFirebaseClient();
  const unsubs: Unsubscribe[] = [];
  const rsvpCap = Math.max(25, params.rsvpLimit ?? 150);
  const attCap = Math.max(25, params.attendanceLimit ?? 150);
  let rsvpHasMore = false;
  let attendanceHasMore = false;
  const emitMeta = () => params.onDetailMeta?.({ rsvpHasMore, attendanceHasMore });

  if (params.canSeeAllRsvps) {
    unsubs.push(
      onSnapshot(
        query(collection(db, COLLECTIONS.MEETING_RSVPS), where('meetingId', '==', params.meetingId), orderBy(documentId()), limit(rsvpCap + 1)),
        (snap) => {
          rsvpHasMore = snap.docs.length > rsvpCap;
          const docs = rsvpHasMore ? snap.docs.slice(0, rsvpCap) : snap.docs;
          params.onRsvps(docs.map((d) => ({ ...(d.data() as MeetingRsvpRecord), id: d.id })));
          emitMeta();
        },
        () => params.onRsvps([]),
      ),
    );
  } else {
    unsubs.push(
      onSnapshot(
        doc(db, COLLECTIONS.MEETING_RSVPS, `${params.meetingId}__${params.uid}`),
        (snap) => params.onRsvps(snap.exists() ? [{ ...(snap.data() as MeetingRsvpRecord), id: snap.id }] : []),
        () => params.onRsvps([]),
      ),
    );
  }

  if (params.canSeeAllAttendance) {
    unsubs.push(
      onSnapshot(
        query(collection(db, COLLECTIONS.MEETING_ATTENDANCE), where('meetingId', '==', params.meetingId), orderBy(documentId()), limit(attCap + 1)),
        (snap) => {
          attendanceHasMore = snap.docs.length > attCap;
          const docs = attendanceHasMore ? snap.docs.slice(0, attCap) : snap.docs;
          params.onAttendance(docs.map((d) => ({ ...(d.data() as MeetingAttendanceRecord), id: d.id })));
          emitMeta();
        },
        () => params.onAttendance([]),
      ),
    );
  } else {
    unsubs.push(
      onSnapshot(
        doc(db, COLLECTIONS.MEETING_ATTENDANCE, `${params.meetingId}__${params.uid}`),
        (snap) => params.onAttendance(snap.exists() ? [{ ...(snap.data() as MeetingAttendanceRecord), id: snap.id }] : []),
        () => params.onAttendance([]),
      ),
    );
  }

  unsubs.push(
    onSnapshot(
      doc(db, COLLECTIONS.MEETING_MINUTES, params.meetingId),
      (snap) => params.onMinutes(snap.exists() ? { ...(snap.data() as MeetingMinutesRecord), id: snap.id } : null),
      () => params.onMinutes(null),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, COLLECTIONS.MEETING_MINUTES_VERSIONS), where('meetingId', '==', params.meetingId), limit(50)),
      (snap) =>
        params.onMinutesVersions(
          snap.docs
            .map((d) => ({ ...(d.data() as MeetingMinutesVersion), id: d.id }))
            .sort((a, b) => b.versionNumber - a.versionNumber),
        ),
      () => params.onMinutesVersions([]),
    ),
  );

  if (params.canSeeQrChallenge) {
    unsubs.push(
      onSnapshot(
        doc(db, COLLECTIONS.MEETING_QR_CHALLENGES, params.meetingId),
        (snap) => params.onQrChallenge(snap.exists() ? { ...(snap.data() as MeetingQrChallenge), id: snap.id } : null),
        () => params.onQrChallenge(null),
      ),
    );
  } else {
    params.onQrChallenge(null);
  }

  if (params.canSeeRoomRegister) {
    unsubs.push(
      onSnapshot(
        doc(db, COLLECTIONS.ROOM_USAGE_REGISTERS, params.meetingId),
        (snap) =>
          params.onRoomRegister(snap.exists() ? { ...(snap.data() as RoomUsageRegisterRecord), id: snap.id } : null),
        () => params.onRoomRegister(null),
      ),
    );
  } else {
    params.onRoomRegister(null);
  }

  return () => unsubs.forEach((u) => u());
}

export interface CursorPageResult<T> {
  items: T[];
  hasMore: boolean;
  nextCursor: QueryDocumentSnapshot | null;
}

export async function fetchMeetingAttendancePage(
  meetingId: string,
  pageSize = 100,
  cursor: QueryDocumentSnapshot | null = null,
): Promise<CursorPageResult<MeetingAttendanceRecord>> {
  const { db } = getFirebaseClient();
  const base = collection(db, COLLECTIONS.MEETING_ATTENDANCE);
  const q = cursor
    ? query(base, where('meetingId', '==', meetingId), orderBy(documentId()), startAfter(cursor), limit(pageSize + 1))
    : query(base, where('meetingId', '==', meetingId), orderBy(documentId()), limit(pageSize + 1));
  const snap = await getDocs(q);
  const hasMore = snap.docs.length > pageSize;
  const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: docs.map((d) => ({ ...(d.data() as MeetingAttendanceRecord), id: d.id })),
    hasMore,
    nextCursor: docs.length > 0 ? docs[docs.length - 1] : null,
  };
}

export async function fetchAllMeetingAttendance(meetingId: string, pageSize = 200): Promise<MeetingAttendanceRecord[]> {
  const all: MeetingAttendanceRecord[] = [];
  let cursor: QueryDocumentSnapshot | null = null;
  for (let guard = 0; guard < 50; guard += 1) {
    const page = await fetchMeetingAttendancePage(meetingId, pageSize, cursor);
    all.push(...page.items);
    if (!page.hasMore || !page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return all;
}

export async function fetchMeetingRsvpsPage(
  meetingId: string,
  pageSize = 100,
  cursor: QueryDocumentSnapshot | null = null,
): Promise<CursorPageResult<MeetingRsvpRecord>> {
  const { db } = getFirebaseClient();
  const base = collection(db, COLLECTIONS.MEETING_RSVPS);
  const q = cursor
    ? query(base, where('meetingId', '==', meetingId), orderBy(documentId()), startAfter(cursor), limit(pageSize + 1))
    : query(base, where('meetingId', '==', meetingId), orderBy(documentId()), limit(pageSize + 1));
  const snap = await getDocs(q);
  const hasMore = snap.docs.length > pageSize;
  const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: docs.map((d) => ({ ...(d.data() as MeetingRsvpRecord), id: d.id })),
    hasMore,
    nextCursor: docs.length > 0 ? docs[docs.length - 1] : null,
  };
}

export async function fetchAllMeetingRsvps(meetingId: string, pageSize = 200): Promise<MeetingRsvpRecord[]> {
  const all: MeetingRsvpRecord[] = [];
  let cursor: QueryDocumentSnapshot | null = null;
  for (let guard = 0; guard < 50; guard += 1) {
    const page = await fetchMeetingRsvpsPage(meetingId, pageSize, cursor);
    all.push(...page.items);
    if (!page.hasMore || !page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return all;
}

export async function fetchMeetingsPage(
  pageSize = 100,
  cursor: QueryDocumentSnapshot | null = null,
): Promise<CursorPageResult<MeetingRecord>> {
  const { db } = getFirebaseClient();
  const base = collection(db, COLLECTIONS.MEETINGS);
  const q = cursor
    ? query(base, orderBy('startAt', 'desc'), startAfter(cursor), limit(pageSize + 1))
    : query(base, orderBy('startAt', 'desc'), limit(pageSize + 1));
  const snap = await getDocs(q);
  const hasMore = snap.docs.length > pageSize;
  const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: docs.map((d) => mapMeetingDoc(d.id, d.data() as Record<string, unknown>)),
    hasMore,
    nextCursor: docs.length > 0 ? docs[docs.length - 1] : null,
  };
}

export async function fetchMeetingResolutionsPage(
  pageSize = 100,
  cursor: QueryDocumentSnapshot | null = null,
): Promise<CursorPageResult<MeetingResolutionRecord>> {
  const { db } = getFirebaseClient();
  const base = collection(db, COLLECTIONS.MEETING_RESOLUTIONS);
  const q = cursor
    ? query(base, orderBy('createdAt', 'desc'), startAfter(cursor), limit(pageSize + 1))
    : query(base, orderBy('createdAt', 'desc'), limit(pageSize + 1));
  const snap = await getDocs(q);
  const hasMore = snap.docs.length > pageSize;
  const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: docs.map((d) => ({ ...(d.data() as MeetingResolutionRecord), id: d.id })),
    hasMore,
    nextCursor: docs.length > 0 ? docs[docs.length - 1] : null,
  };
}
