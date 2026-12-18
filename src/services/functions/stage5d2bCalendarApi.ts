import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import {
  dispatchInAppNotifications,
  getActiveSessionContextSpark,
  getCallerAuthContextSpark,
  getCallerIdentity,
  writeAudit,
} from '@/services/functions/sparkFallback';
import { shiftDateKeyDays, zonedDateTimeToIso } from '@/utils/calendarEngine';
import { sanitizeMeetingUrl } from '@/utils/notificationEngine';
import type {
  CalendarEventRecord,
  CalendarEventStatus,
  CalendarEventVisibility,
  CalendarHistoryEntry,
  PersonalReminder,
  RecurrenceExceptionEntry,
  RecurrenceRule,
  TaskPriority,
} from '@/types/domain';

export type RecurrenceEditMode = 'entire_series' | 'this_occurrence' | 'this_and_future';

export const stage5d2bCalendarApi = {
  async saveCalendarEvent(payload: {
    eventId?: string;
    title: string;
    description: string;
    category: string;
    color: string;
    startAt: string;
    endAt: string;
    allDay: boolean;
    timezone: string;
    location?: string;
    meetingUrl?: string;
    priority: TaskPriority;
    participantUids: string[];
    projectId?: string;
    projectTitle?: string;
    teamId?: string;
    teamName?: string;
    visibility: CalendarEventVisibility;
    status: CalendarEventStatus;
    reminderIntervalsMinutes: number[];
    recurrence?: RecurrenceRule | null;
    editMode?: RecurrenceEditMode;
    occurrenceDateKey?: string;
    cancelOccurrenceOnly?: boolean;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap, activeCtx] = await Promise.all([
      getCallerAuthContextSpark(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);

    const actorName = memberSnap.exists() ? String(memberSnap.data().name) : user.email || 'Member';
    const hasGlobalCalendar = Boolean(callerCtx.permissions['calendar.manage']);

    if (!hasGlobalCalendar) {
      if (!payload.projectId || payload.visibility !== 'team_and_project') {
        throw new Error('Managing society calendar schedules requires calendar.manage permission (or Coordinator scope for a team_and_project schedule).');
      }
      const pSnap = await getDoc(doc(db, COLLECTIONS.PROJECTS, payload.projectId));
      if (!pSnap.exists() || !((pSnap.data().coordinatorUids as string[]) || []).includes(user.uid)) {
        throw new Error('Only authorized administrators or assigned project coordinators can schedule entries here.');
      }
    }

    const startMs = new Date(payload.startAt).getTime();
    const endMs = new Date(payload.endAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      throw new Error('End date/time must be equal to or after start date/time.');
    }
    const cleanMeetingUrl = payload.meetingUrl?.trim() ? sanitizeMeetingUrl(payload.meetingUrl) : undefined;
    if (payload.meetingUrl?.trim() && !cleanMeetingUrl) {
      throw new Error('Meeting link must start with https:// or be a valid internal portal route.');
    }

    const now = new Date().toISOString();
    const isMultiDay = payload.startAt.slice(0, 10) !== payload.endAt.slice(0, 10);

    // Handle recurring instance edits (`this_occurrence` or `this_and_future`)
    if (payload.eventId && payload.occurrenceDateKey && (payload.editMode === 'this_occurrence' || payload.cancelOccurrenceOnly)) {
      const ref = doc(db, COLLECTIONS.CALENDAR_EVENTS, payload.eventId);
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Calendar schedule not found.');
      const existing = snap.data() as CalendarEventRecord;
      if (existing.status === 'archived') throw new Error('Archived calendar schedules are locked.');

      const nextExceptions: Record<string, RecurrenceExceptionEntry> = {
        ...(existing.exceptions || {}),
        [payload.occurrenceDateKey]: payload.cancelOccurrenceOnly
          ? { action: 'cancelled', reason: 'Occurrence cancelled by organizer', updatedAt: now }
          : {
            action: 'modified',
            title: payload.title.trim(),
            startAt: new Date(payload.startAt).toISOString(),
            endAt: new Date(payload.endAt).toISOString(),
            location: payload.location?.trim() || '',
            updatedAt: now,
          },
      };
      const histEntry: CalendarHistoryEntry = {
        action: payload.cancelOccurrenceOnly ? 'cancelled' : 'rescheduled',
        actorUid: user.uid,
        actorName,
        note: `Updated single occurrence ${payload.occurrenceDateKey}`,
        timestamp: now,
      };
      await updateDoc(ref, {
        exceptions: nextExceptions,
        history: [...(existing.history || []).slice(-24), histEntry],
        updatedAt: now,
      });
      if (existing.participantUids.length > 0 && existing.status !== 'draft') {
        await dispatchInAppNotifications({
          recipientUids: existing.participantUids,
          type: payload.cancelOccurrenceOnly ? 'schedule_cancelled' : 'schedule_updated',
          category: 'events',
          priority: 'high',
          actorUid: user.uid,
          actorName,
          sourceType: 'event',
          sourceId: ref.id,
          dedupeKey: `cal_occ_${ref.id}_${payload.occurrenceDateKey}_${Date.now()}`,
          excludeUid: user.uid,
          title: `${payload.cancelOccurrenceOnly ? 'Occurrence Cancelled' : 'Occurrence Updated'}: ${payload.title}`,
          body: `Occurrence on ${payload.occurrenceDateKey} was ${payload.cancelOccurrenceOnly ? 'cancelled' : 'updated'}.`,
          actionRoute: '/calendar',
        }).catch(() => {});
      }
      return { eventId: ref.id };
    }

    if (payload.eventId && payload.occurrenceDateKey && payload.editMode === 'this_and_future') {
      const ref = doc(db, COLLECTIONS.CALENDAR_EVENTS, payload.eventId);
      const snap = await getDoc(ref);
      if (!snap.exists()) throw new Error('Calendar schedule not found.');
      const existing = snap.data() as CalendarEventRecord;
      if (existing.status === 'archived') throw new Error('Archived calendar schedules are locked.');

      // Terminate old series one day before `occurrenceDateKey`
      const dayBefore = shiftDateKeyDays(payload.occurrenceDateKey, -1);
      const cappedRecurrence: RecurrenceRule | null = existing.recurrence
        ? { ...existing.recurrence, endType: 'date', endDate: dayBefore }
        : null;
      await updateDoc(ref, {
        recurrence: cappedRecurrence,
        history: [
          ...(existing.history || []).slice(-24),
          {
            action: 'series_split',
            actorUid: user.uid,
            actorName,
            note: `Series split from ${payload.occurrenceDateKey}`,
            timestamp: now,
          },
        ],
        updatedAt: now,
      });
      // Fall through to create the new future series document cleanly referencing `parentSeriesId`
      const splitRef = doc(collection(db, COLLECTIONS.CALENDAR_EVENTS));
      const cleanParticipants = Array.from(new Set(payload.participantUids.filter(Boolean)));
      await setDoc(splitRef, {
        id: splitRef.id,
        title: payload.title.trim(),
        description: payload.description.trim(),
        category: payload.category,
        color: payload.color || '#102542',
        startAt: new Date(payload.startAt).toISOString(),
        endAt: new Date(payload.endAt).toISOString(),
        allDay: payload.allDay,
        isMultiDay,
        timezone: payload.timezone || 'Asia/Kolkata',
        location: payload.location?.trim() || '',
        meetingUrl: cleanMeetingUrl || '',
        priority: payload.priority,
        organizerUid: user.uid,
        organizerName: actorName,
        participantUids: cleanParticipants,
        ...(payload.projectId ? { projectId: payload.projectId, projectTitle: payload.projectTitle || '' } : {}),
        ...(payload.teamId ? { teamId: payload.teamId, teamName: payload.teamName || '' } : {}),
        visibility: payload.visibility,
        status: payload.status,
        reminderIntervalsMinutes: payload.reminderIntervalsMinutes,
        recurrence: payload.recurrence || null,
        exceptions: {},
        parentSeriesId: payload.eventId,
        ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
        ...(activeCtx.sessionLabel ? { sessionLabel: activeCtx.sessionLabel } : {}),
        history: [
          {
            action: 'created',
            actorUid: user.uid,
            actorName,
            note: `Split forward from ${payload.eventId}`,
            timestamp: now,
          },
        ],
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      return { eventId: splitRef.id };
    }

    const ref = payload.eventId
      ? doc(db, COLLECTIONS.CALENDAR_EVENTS, payload.eventId)
      : doc(collection(db, COLLECTIONS.CALENDAR_EVENTS));
    const existingSnap = payload.eventId ? await getDoc(ref) : null;
    const existing = existingSnap?.exists() ? (existingSnap.data() as CalendarEventRecord) : null;
    if (existing?.status === 'archived') {
      throw new Error('Archived calendar schedules cannot be modified.');
    }

    const cleanParticipants = Array.from(new Set(payload.participantUids.filter(Boolean)));
    const timeChanged = Boolean(existing && (existing.startAt !== new Date(payload.startAt).toISOString() || existing.endAt !== new Date(payload.endAt).toISOString()));
    const nextStatus: CalendarEventStatus =
      existing && timeChanged && payload.status === 'published' ? 'rescheduled' : payload.status;
    const histAction: CalendarHistoryEntry['action'] = !existing
      ? 'created'
      : nextStatus === 'cancelled'
        ? 'cancelled'
        : nextStatus === 'archived'
          ? 'archived'
          : timeChanged
            ? 'rescheduled'
            : 'updated';

    const nextHistory = [
      ...((existing?.history || []).slice(-24)),
      {
        action: histAction,
        actorUid: user.uid,
        actorName,
        timestamp: now,
      },
    ];

    await setDoc(
      ref,
      {
        id: ref.id,
        title: payload.title.trim(),
        description: payload.description.trim(),
        category: payload.category,
        color: payload.color || '#102542',
        startAt: new Date(payload.startAt).toISOString(),
        endAt: new Date(payload.endAt).toISOString(),
        allDay: payload.allDay,
        isMultiDay,
        timezone: payload.timezone || 'Asia/Kolkata',
        location: payload.location?.trim() || '',
        meetingUrl: cleanMeetingUrl || '',
        priority: payload.priority,
        organizerUid: existing?.organizerUid || user.uid,
        organizerName: existing?.organizerName || actorName,
        participantUids: cleanParticipants,
        ...(payload.projectId ? { projectId: payload.projectId, projectTitle: payload.projectTitle || '' } : {}),
        ...(payload.teamId ? { teamId: payload.teamId, teamName: payload.teamName || '' } : {}),
        visibility: payload.visibility,
        status: nextStatus,
        reminderIntervalsMinutes: payload.reminderIntervalsMinutes,
        recurrence: payload.recurrence || null,
        exceptions: existing?.exceptions || {},
        ...(existing?.sessionId
          ? { sessionId: existing.sessionId, sessionLabel: existing.sessionLabel || '' }
          : {
            ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
            ...(activeCtx.sessionLabel ? { sessionLabel: activeCtx.sessionLabel } : {}),
          }),
        history: nextHistory,
        createdByUid: existing?.createdByUid || user.uid,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      },
      { merge: true },
    );

    if (nextStatus !== 'draft' && cleanParticipants.length > 0 && (hasGlobalCalendar || callerCtx.role === 'super_admin' || callerCtx.role === 'secretary')) {
      const prevParts = new Set(existing?.participantUids || []);
      const newlyInvited = cleanParticipants.filter((u) => !prevParts.has(u));
      if (newlyInvited.length > 0) {
        await dispatchInAppNotifications({
          recipientUids: newlyInvited,
          type: 'schedule_invited',
          category: 'events',
          priority: 'high',
          actorUid: user.uid,
          actorName,
          sourceType: 'event',
          sourceId: ref.id,
          dedupeKey: `cal_inv_${ref.id}_${now}`,
          excludeUid: user.uid,
          title: `Schedule Invite: ${payload.title}`,
          body: `${payload.location ? `${payload.location} • ` : ''}${payload.startAt.slice(0, 10)}`,
          actionRoute: '/calendar',
        }).catch(() => {});
      } else if (existing && (timeChanged || nextStatus === 'cancelled')) {
        await dispatchInAppNotifications({
          recipientUids: cleanParticipants,
          type: nextStatus === 'cancelled' ? 'schedule_cancelled' : 'schedule_updated',
          category: 'events',
          priority: 'high',
          actorUid: user.uid,
          actorName,
          sourceType: 'event',
          sourceId: ref.id,
          dedupeKey: `cal_upd_${ref.id}_${now}`,
          excludeUid: user.uid,
          title: `${nextStatus === 'cancelled' ? 'Schedule Cancelled' : 'Schedule Rescheduled'}: ${payload.title}`,
          body: nextStatus === 'cancelled' ? 'This scheduled activity has been cancelled.' : `Updated timing for ${payload.title}.`,
          actionRoute: '/calendar',
        }).catch(() => {});
      }
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: `calendar.${histAction}`,
      targetType: 'event',
      targetId: ref.id,
      details: { title: payload.title, status: nextStatus, visibility: payload.visibility },
    }).catch(() => {});
    return { eventId: ref.id, status: nextStatus };
  },

  async savePersonalReminder(payload: {
    reminderId?: string;
    title: string;
    notes?: string;
    dueDate: string;
    dueTime?: string;
    allDay: boolean;
    timezone: string;
    priority: TaskPriority;
    recurrence?: RecurrenceRule | null;
    reminderIntervalsMinutes?: number[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const activeCtx = await getActiveSessionContextSpark();
    const ref = payload.reminderId
      ? doc(db, COLLECTIONS.PERSONAL_REMINDERS, payload.reminderId)
      : doc(collection(db, COLLECTIONS.PERSONAL_REMINDERS));
    const existingSnap = payload.reminderId ? await getDoc(ref) : null;
    const now = new Date().toISOString();
    const startAt = zonedDateTimeToIso(
      payload.dueDate.slice(0, 10),
      payload.allDay ? '09:00' : payload.dueTime || '09:00',
      payload.timezone || 'Asia/Kolkata',
    );

    const remDoc: PersonalReminder = {
      id: ref.id,
      ownerUid: user.uid,
      title: payload.title.trim(),
      notes: payload.notes?.trim() || '',
      dueDate: payload.dueDate.slice(0, 10),
      dueTime: payload.allDay ? '' : payload.dueTime || '09:00',
      startAt,
      allDay: payload.allDay,
      priority: payload.priority,
      completed: existingSnap?.exists() ? Boolean(existingSnap.data().completed) : false,
      recurrence: payload.recurrence || null,
      exceptions: existingSnap?.exists() ? (existingSnap.data().exceptions as PersonalReminder['exceptions']) : {},
      reminderIntervalsMinutes: payload.reminderIntervalsMinutes || [60, 15],
      ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
      createdAt: existingSnap?.exists() ? String(existingSnap.data().createdAt || now) : now,
      updatedAt: now,
    };

    await setDoc(ref, remDoc, { merge: true });
    return { reminderId: ref.id };
  },

  async togglePersonalReminderComplete(payload: { reminderId: string; completed: boolean }) {
    const { db } = getFirebaseClient();
    const now = new Date().toISOString();
    await updateDoc(doc(db, COLLECTIONS.PERSONAL_REMINDERS, payload.reminderId), {
      completed: payload.completed,
      completedAt: payload.completed ? now : '',
      updatedAt: now,
    });
    return { success: true };
  },

  async snoozePersonalReminder(payload: { reminderId: string; snoozeMinutes: number }) {
    const { db } = getFirebaseClient();
    const now = new Date().toISOString();
    const until = new Date(Date.now() + Math.max(5, payload.snoozeMinutes) * 60_000).toISOString();
    await updateDoc(doc(db, COLLECTIONS.PERSONAL_REMINDERS, payload.reminderId), {
      snoozedUntil: until,
      updatedAt: now,
    });
    return { success: true, snoozedUntil: until };
  },

  async deletePersonalReminder(payload: { reminderId: string }) {
    const { db } = getFirebaseClient();
    await deleteDoc(doc(db, COLLECTIONS.PERSONAL_REMINDERS, payload.reminderId));
    return { success: true };
  },
};
