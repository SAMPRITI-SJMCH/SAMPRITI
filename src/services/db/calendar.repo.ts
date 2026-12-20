import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from './collections';
import type {
  CalendarEventRecord,
  CalendarEventStatus,
  CalendarEventVisibility,
  CalendarHistoryEntry,
  PersonalReminder,
  RecurrenceRule,
  TaskPriority,
  UserRole,
} from '@/types/domain';

const VISIBLE_CALENDAR_EVENT_STATUSES: CalendarEventStatus[] = [
  'published',
  'rescheduled',
  'cancelled',
  'archived',
];
const MAX_QUERY_DISJUNCTIONS = 30;
const MAX_PROJECT_IDS_PER_CALENDAR_QUERY = Math.floor(
  MAX_QUERY_DISJUNCTIONS / VISIBLE_CALENDAR_EVENT_STATUSES.length,
);

export function mapCalendarEventDoc(id: string, data: Record<string, unknown>): CalendarEventRecord {
  return {
    id,
    title: String(data.title || 'Scheduled Activity'),
    description: String(data.description || ''),
    category: String(data.category || 'society_activity'),
    color: String(data.color || '#102542'),
    startAt: toIsoString(data.startAt),
    endAt: toIsoString(data.endAt, toIsoString(data.startAt)),
    allDay: Boolean(data.allDay),
    isMultiDay: Boolean(data.isMultiDay),
    timezone: String(data.timezone || 'Asia/Kolkata'),
    location: data.location ? String(data.location) : undefined,
    meetingUrl: data.meetingUrl ? String(data.meetingUrl) : undefined,
    priority: (data.priority as TaskPriority) || 'medium',
    organizerUid: String(data.organizerUid || ''),
    organizerName: String(data.organizerName || 'Organizer'),
    participantUids: Array.isArray(data.participantUids)
      ? (data.participantUids as unknown[]).map(String).filter(Boolean)
      : [],
    projectId: data.projectId ? String(data.projectId) : undefined,
    projectTitle: data.projectTitle ? String(data.projectTitle) : undefined,
    teamId: data.teamId ? String(data.teamId) : undefined,
    teamName: data.teamName ? String(data.teamName) : undefined,
    visibility: (data.visibility as CalendarEventVisibility) || 'all_members',
    status: (data.status as CalendarEventStatus) || 'published',
    reminderIntervalsMinutes: Array.isArray(data.reminderIntervalsMinutes)
      ? (data.reminderIntervalsMinutes as unknown[]).map(Number).filter((n) => Number.isFinite(n))
      : [1440, 60],
    recurrence:
      data.recurrence && typeof data.recurrence === 'object'
        ? (data.recurrence as RecurrenceRule)
        : null,
    exceptions:
      data.exceptions && typeof data.exceptions === 'object'
        ? (data.exceptions as CalendarEventRecord['exceptions'])
        : undefined,
    parentSeriesId: data.parentSeriesId ? String(data.parentSeriesId) : undefined,
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    meetingRef:
      data.meetingRef && typeof data.meetingRef === 'object'
        ? (data.meetingRef as CalendarEventRecord['meetingRef'])
        : undefined,
    history: Array.isArray(data.history) ? (data.history as CalendarHistoryEntry[]) : [],
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function mapPersonalReminderDoc(id: string, data: Record<string, unknown>): PersonalReminder {
  return {
    id,
    ownerUid: String(data.ownerUid || ''),
    title: String(data.title || 'Reminder'),
    notes: data.notes ? String(data.notes) : undefined,
    dueDate: String(data.dueDate || ''),
    dueTime: data.dueTime ? String(data.dueTime) : undefined,
    startAt: toIsoString(data.startAt),
    allDay: Boolean(data.allDay),
    priority: (data.priority as TaskPriority) || 'medium',
    completed: Boolean(data.completed),
    completedAt: data.completedAt ? toIsoString(data.completedAt) : undefined,
    snoozedUntil: data.snoozedUntil ? toIsoString(data.snoozedUntil) : undefined,
    recurrence:
      data.recurrence && typeof data.recurrence === 'object'
        ? (data.recurrence as RecurrenceRule)
        : null,
    exceptions:
      data.exceptions && typeof data.exceptions === 'object'
        ? (data.exceptions as PersonalReminder['exceptions'])
        : undefined,
    reminderIntervalsMinutes: Array.isArray(data.reminderIntervalsMinutes)
      ? (data.reminderIntervalsMinutes as unknown[]).map(Number).filter((n) => Number.isFinite(n))
      : [60, 15],
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

/**
 * Installs strictly authorized, bounded calendar listeners (`<= 250` docs for managers or
 * visibility-matched queries for standard members) — never uses per-cell queries or polling.
 */
export function subscribeCalendarEvents(
  params: {
    canManageAll: boolean;
    uid: string;
    role: UserRole;
    projectIds: string[];
  },
  onData: (events: CalendarEventRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.CALENDAR_EVENTS);

  if (params.canManageAll) {
    return onSnapshot(
      query(baseRef, limit(250)),
      (snap) => {
        onData(
          snap.docs
            .map((d) => mapCalendarEventDoc(d.id, d.data() as Record<string, unknown>))
            .sort((a, b) => a.startAt.localeCompare(b.startAt)),
        );
      },
      (err) => onError?.(err),
    );
  }

  const buckets = new Map<string, CalendarEventRecord[]>();
  const emit = () => {
    const merged = new Map<string, CalendarEventRecord>();
    for (const list of buckets.values()) {
      for (const item of list) merged.set(item.id, item);
    }
    onData(Array.from(merged.values()).sort((a, b) => a.startAt.localeCompare(b.startAt)));
  };

  const watch = (key: string, q: ReturnType<typeof query>) =>
    onSnapshot(
      q,
      (snap) => {
        buckets.set(
          key,
          snap.docs.map((d) => mapCalendarEventDoc(d.id, d.data() as Record<string, unknown>)),
        );
        emit();
      },
      (err) => onError?.(err),
    );

  const unsubs: Unsubscribe[] = [];
  unsubs.push(
    watch(
      'all_members',
      query(
        baseRef,
        where('visibility', '==', 'all_members'),
        where('status', 'in', VISIBLE_CALENDAR_EVENT_STATUSES),
        limit(150),
      ),
    ),
  );
  unsubs.push(
    watch(
      'participant',
      query(
        baseRef,
        where('participantUids', 'array-contains', params.uid),
        where('status', 'in', VISIBLE_CALENDAR_EVENT_STATUSES),
        limit(100),
      ),
    ),
  );
  unsubs.push(
    watch('organizer', query(baseRef, where('organizerUid', '==', params.uid), limit(100))),
  );
  unsubs.push(
    watch('createdBy', query(baseRef, where('createdByUid', '==', params.uid), limit(100))),
  );

  if (params.role === 'super_admin' || params.role === 'secretary') {
    unsubs.push(
      watch(
        'leadership',
        query(
          baseRef,
          where('visibility', '==', 'leadership_only'),
          where('status', 'in', VISIBLE_CALENDAR_EVENT_STATUSES),
          limit(100),
        ),
      ),
    );
  }

  const projectIds = Array.from(new Set(params.projectIds.filter(Boolean)));
  for (let i = 0; i < projectIds.length; i += MAX_PROJECT_IDS_PER_CALENDAR_QUERY) {
    const chunk = projectIds.slice(i, i + MAX_PROJECT_IDS_PER_CALENDAR_QUERY);
    unsubs.push(
      watch(
        `proj_${i}`,
        query(
          baseRef,
          where('visibility', '==', 'team_and_project'),
          where('projectId', 'in', chunk),
          where('status', 'in', VISIBLE_CALENDAR_EVENT_STATUSES),
          limit(100),
        ),
      ),
    );
  }

  return () => unsubs.forEach((u) => u());
}

/**
 * Strictly owner-isolated personal reminder stream (`ownerUid == uid`).
 */
export function subscribePersonalReminders(
  uid: string,
  onData: (reminders: PersonalReminder[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.PERSONAL_REMINDERS),
    where('ownerUid', '==', uid),
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs
          .map((d) => mapPersonalReminderDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => a.startAt.localeCompare(b.startAt)),
      );
    },
    (err) => onError?.(err),
  );
}
