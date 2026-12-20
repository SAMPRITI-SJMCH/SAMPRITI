import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type {
  AcademicSession,
  AcademicSessionRolloverState,
  ActiveSessionPointer,
  CreditTransaction,
  MemberProfile,
  SessionLeaderboardSnapshotEntry,
  SessionOfficeBearerSnapshot,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyTask,
} from '@/types/domain';

function mapRolloverState(raw: unknown): AcademicSessionRolloverState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  return {
    status: (r.status as AcademicSessionRolloverState['status']) || 'idle',
    phase: (r.phase as AcademicSessionRolloverState['phase']) || 'not_started',
    targetNextSessionId: r.targetNextSessionId ? String(r.targetNextSessionId) : undefined,
    unfinishedTaskAction:
      r.unfinishedTaskAction === 'carry_forward' ? 'carry_forward' : 'leave_in_archive',
    ongoingEventAction:
      r.ongoingEventAction === 'mark_completed' ? 'mark_completed' : 'keep_linked',
    unfinishedTasksCount: Number(r.unfinishedTasksCount || 0),
    carriedForwardTaskIds: Array.isArray(r.carriedForwardTaskIds)
      ? r.carriedForwardTaskIds.map(String)
      : [],
    ongoingEventsCount: Number(r.ongoingEventsCount || 0),
    updatedEventIds: Array.isArray(r.updatedEventIds) ? r.updatedEventIds.map(String) : [],
    startedAt: r.startedAt ? toIsoString(r.startedAt) : undefined,
    startedByUid: r.startedByUid ? String(r.startedByUid) : undefined,
    lastStepAt: r.lastStepAt ? toIsoString(r.lastStepAt) : undefined,
    completedAt: r.completedAt ? toIsoString(r.completedAt) : undefined,
    completedByUid: r.completedByUid ? String(r.completedByUid) : undefined,
    resumedCount: typeof r.resumedCount === 'number' ? r.resumedCount : 0,
  };
}

function mapSessionDoc(id: string, data: Record<string, unknown>): AcademicSession {
  const summaryRaw =
    data.summaryStats && typeof data.summaryStats === 'object'
      ? (data.summaryStats as Record<string, unknown>)
      : undefined;

  return {
    id,
    label: String(data.label || id),
    title: String(data.title || `Academic Session ${data.label || id}`),
    startDate: toIsoString(data.startDate),
    endDate: toIsoString(data.endDate),
    status: (data.status as AcademicSession['status']) || 'upcoming',
    description: data.description ? String(data.description) : undefined,
    configVersionId: data.configVersionId ? String(data.configVersionId) : undefined,
    configVersionNumber:
      typeof data.configVersionNumber === 'number' ? data.configVersionNumber : undefined,
    officeBearersSnapshot: Array.isArray(data.officeBearersSnapshot)
      ? (data.officeBearersSnapshot as SessionOfficeBearerSnapshot[])
      : undefined,
    leaderboardSnapshot: Array.isArray(data.leaderboardSnapshot)
      ? (data.leaderboardSnapshot as SessionLeaderboardSnapshotEntry[])
      : undefined,
    summaryStats: summaryRaw
      ? {
          totalEvents: Number(summaryRaw.totalEvents || 0),
          totalTasks: Number(summaryRaw.totalTasks || 0),
          totalCreditsAwarded: Number(summaryRaw.totalCreditsAwarded || 0),
          totalAnnouncements: Number(summaryRaw.totalAnnouncements || 0),
          activeMemberCount: Number(summaryRaw.activeMemberCount || 0),
        }
      : undefined,
    rollover: mapRolloverState(data.rollover),
    activatedAt: data.activatedAt ? toIsoString(data.activatedAt) : undefined,
    activatedByUid: data.activatedByUid ? String(data.activatedByUid) : undefined,
    archivedAt: data.archivedAt ? toIsoString(data.archivedAt) : undefined,
    archivedByUid: data.archivedByUid ? String(data.archivedByUid) : undefined,
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function subscribeAcademicSessions(
  onData: (sessions: AcademicSession[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.ACADEMIC_SESSIONS), orderBy('startDate', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapSessionDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

export function readActiveSessionIdentity(data: Record<string, unknown>): Pick<ActiveSessionPointer, 'sessionId' | 'academicCycle'> {
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
  return {
    sessionId: text(data.sessionId) || text(data.activeSessionId),
    academicCycle: text(data.academicCycle) || text(data.activeSessionLabel),
  };
}

export function subscribeActiveSessionPointer(
  onData: (pointer: ActiveSessionPointer | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'active_session'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data();
      onData({
        ...readActiveSessionIdentity(d),
        rolloverVersion: Number(d.rolloverVersion || 1),
        activatedAt: toIsoString(d.activatedAt),
        activatedByUid: String(d.activatedByUid || ''),
        updatedAt: toIsoString(d.updatedAt),
      });
    },
    (err) => onError?.(err),
  );
}

/**
 * Matches records belonging to a selected session, cleanly mapping legacy records
 * without a `sessionId` into the baseline session ID so pre-Stage-2.2 data stays visible.
 */
export function doesRecordBelongToSession(
  recordSessionId: string | undefined,
  selectedSessionId: string,
  legacyBaselineSessionId: string,
): boolean {
  if (!selectedSessionId || selectedSessionId === 'all') {
    return true;
  }
  const effectiveSessionId = recordSessionId || legacyBaselineSessionId;
  return effectiveSessionId === selectedSessionId;
}

export function isTaskUnfinished(task: Pick<SocietyTask, 'assignedTo' | 'assigneeStates'>): boolean {
  return task.assignedTo.some((uid) => {
    const status = task.assigneeStates[uid]?.status || 'assigned';
    return status !== 'approved' && status !== 'rejected';
  });
}

export function buildOfficeBearersSnapshot(members: MemberProfile[]): SessionOfficeBearerSnapshot[] {
  return members
    .filter((m) => m.status === 'active' && (m.role === 'super_admin' || m.role === 'secretary'))
    .sort((a, b) => (a.role === 'super_admin' ? -1 : b.role === 'super_admin' ? 1 : a.name.localeCompare(b.name)))
    .map((m) => ({
      uid: m.uid,
      name: m.name,
      email: m.email,
      role: m.role,
      designation: m.designation,
    }));
}

export function computeSessionLeaderboard(params: {
  members: MemberProfile[];
  creditTransactions: CreditTransaction[];
  tasks: SocietyTask[];
  sessionId: string;
  legacyBaselineSessionId: string;
}): SessionLeaderboardSnapshotEntry[] {
  const { members, creditTransactions, tasks, sessionId, legacyBaselineSessionId } = params;

  const creditsByUid = new Map<string, number>();
  for (const tx of creditTransactions) {
    if (!doesRecordBelongToSession(tx.sessionId, sessionId, legacyBaselineSessionId)) continue;
    creditsByUid.set(tx.memberUid, (creditsByUid.get(tx.memberUid) || 0) + tx.amount);
  }

  const completedTasksByUid = new Map<string, number>();
  for (const t of tasks) {
    if (!doesRecordBelongToSession(t.sessionId, sessionId, legacyBaselineSessionId)) continue;
    for (const uid of t.assignedTo) {
      if (t.assigneeStates[uid]?.status === 'approved') {
        completedTasksByUid.set(uid, (completedTasksByUid.get(uid) || 0) + 1);
      }
    }
  }

  const ranked = members
    .filter((m) => m.status === 'active')
    .map((m) => ({
      uid: m.uid,
      name: m.name,
      designation: m.designation,
      role: m.role,
      sessionCredits: creditsByUid.get(m.uid) || 0,
      lifetimeCredits: m.stats.totalCredits || 0,
      completedTasks: completedTasksByUid.get(m.uid) || 0,
    }))
    .sort((a, b) => {
      if (b.sessionCredits !== a.sessionCredits) return b.sessionCredits - a.sessionCredits;
      if (b.completedTasks !== a.completedTasks) return b.completedTasks - a.completedTasks;
      return b.lifetimeCredits - a.lifetimeCredits;
    });

  return ranked.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));
}

export interface RolloverPreflightSummary {
  unfinishedTasks: SocietyTask[];
  ongoingEvents: SocietyEvent[];
  totalSessionEvents: number;
  totalSessionTasks: number;
  totalSessionCredits: number;
  totalSessionAnnouncements: number;
}

export function computeRolloverPreflight(params: {
  closingSessionId: string;
  legacyBaselineSessionId: string;
  events: SocietyEvent[];
  tasks: SocietyTask[];
  creditTransactions: CreditTransaction[];
  announcements: SocietyAnnouncement[];
}): RolloverPreflightSummary {
  const {
    closingSessionId,
    legacyBaselineSessionId,
    events,
    tasks,
    creditTransactions,
    announcements,
  } = params;

  const sessionEvents = events.filter((e) =>
    doesRecordBelongToSession(e.sessionId, closingSessionId, legacyBaselineSessionId),
  );
  const sessionTasks = tasks.filter((t) =>
    doesRecordBelongToSession(t.sessionId, closingSessionId, legacyBaselineSessionId),
  );
  const sessionTx = creditTransactions.filter((c) =>
    doesRecordBelongToSession(c.sessionId, closingSessionId, legacyBaselineSessionId),
  );
  const sessionAnn = announcements.filter((a) =>
    doesRecordBelongToSession(a.sessionId, closingSessionId, legacyBaselineSessionId),
  );

  return {
    unfinishedTasks: sessionTasks.filter(isTaskUnfinished),
    ongoingEvents: sessionEvents.filter((e) => e.status === 'upcoming' || e.status === 'ongoing'),
    totalSessionEvents: sessionEvents.length,
    totalSessionTasks: sessionTasks.length,
    totalSessionCredits: sessionTx.reduce((sum, tx) => sum + tx.amount, 0),
    totalSessionAnnouncements: sessionAnn.length,
  };
}
