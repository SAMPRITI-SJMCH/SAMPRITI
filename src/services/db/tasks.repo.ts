import {
  collection,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type {
  AssigneeProgress,
  SocietyTask,
  SocietyTeam,
  TaskSubmission,
  TaskWorkflowStatus,
} from '@/types/domain';

function mapTaskDoc(id: string, data: Record<string, unknown>): SocietyTask {
  const rawStates = (data.assigneeStates as Record<string, Record<string, unknown>> | undefined) || {};
  const assigneeStates: Record<string, AssigneeProgress> = {};

  for (const [uid, state] of Object.entries(rawStates)) {
    assigneeStates[uid] = {
      uid,
      status: (state.status as TaskWorkflowStatus) || 'assigned',
      updatedAt: toIsoString(state.updatedAt),
      submittedAt: state.submittedAt ? toIsoString(state.submittedAt) : undefined,
      reviewedAt: state.reviewedAt ? toIsoString(state.reviewedAt) : undefined,
      creditsAwarded: Number(state.creditsAwarded || 0),
      creditAwardedTxId: state.creditAwardedTxId ? String(state.creditAwardedTxId) : undefined,
      latestSubmissionId: state.latestSubmissionId ? String(state.latestSubmissionId) : undefined,
      history: Array.isArray(state.history)
        ? (state.history as AssigneeProgress['history'])
        : [],
    };
  }

  return {
    id,
    title: String(data.title || ''),
    description: String(data.description || ''),
    instructions: data.instructions ? String(data.instructions) : undefined,
    eventId: data.eventId ? String(data.eventId) : undefined,
    teamId: data.teamId ? String(data.teamId) : undefined,
    teamName: data.teamName ? String(data.teamName) : undefined,
    leaderUid: data.leaderUid ? String(data.leaderUid) : undefined,
    assignedTo: Array.isArray(data.assignedTo) ? (data.assignedTo as string[]) : [],
    createdByUid: String(data.createdByUid || ''),
    priority: (data.priority as SocietyTask['priority']) || 'medium',
    deadline: toIsoString(data.deadline),
    creditValue: Number(data.creditValue || 0),
    attachments: Array.isArray(data.attachments) ? (data.attachments as SocietyTask['attachments']) : [],
    assigneeStates,
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    carriedFromSessionId: data.carriedFromSessionId ? String(data.carriedFromSessionId) : undefined,
    configVersionId: data.configVersionId ? String(data.configVersionId) : undefined,
    configVersionNumber:
      typeof data.configVersionNumber === 'number' ? data.configVersionNumber : undefined,
    overdueReminderSentAt: data.overdueReminderSentAt
      ? toIsoString(data.overdueReminderSentAt)
      : undefined,
    dueSoonReminderSentAt: data.dueSoonReminderSentAt
      ? toIsoString(data.dueSoonReminderSentAt)
      : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapSubmissionDoc(id: string, data: Record<string, unknown>): TaskSubmission {
  return {
    id,
    taskId: String(data.taskId || ''),
    taskTitle: String(data.taskTitle || ''),
    memberUid: String(data.memberUid || ''),
    memberName: String(data.memberName || ''),
    teamName: data.teamName ? String(data.teamName) : undefined,
    isTeamLeaderSubmission: Boolean(data.isTeamLeaderSubmission),
    status: (data.status as TaskSubmission['status']) || 'submitted',
    summary: String(data.summary || ''),
    externalLinks: Array.isArray(data.externalLinks) ? (data.externalLinks as string[]) : [],
    attachments: Array.isArray(data.attachments)
      ? (data.attachments as TaskSubmission['attachments'])
      : [],
    submittedAt: toIsoString(data.submittedAt),
    reviewedByUid: data.reviewedByUid ? String(data.reviewedByUid) : undefined,
    reviewedByName: data.reviewedByName ? String(data.reviewedByName) : undefined,
    reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
    reviewNotes: data.reviewNotes ? String(data.reviewNotes) : undefined,
    creditsAwarded: data.creditsAwarded !== undefined ? Number(data.creditsAwarded) : undefined,
    creditTransactionId: data.creditTransactionId ? String(data.creditTransactionId) : undefined,
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function isTaskOverdueForMember(task: SocietyTask, uid: string): boolean {
  const progress = task.assigneeStates[uid];
  if (!progress) return false;
  if (progress.status === 'approved' || progress.status === 'submitted' || progress.status === 'under_review') {
    return false;
  }
  const deadlineMs = new Date(task.deadline).getTime();
  return !Number.isNaN(deadlineMs) && Date.now() > deadlineMs;
}

export function subscribeTasks(
  role: 'super_admin' | 'secretary' | 'member',
  uid: string,
  onData: (tasks: SocietyTask[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.TASKS);
  const q =
    role === 'member'
      ? query(baseRef, where('assignedTo', 'array-contains', uid), orderBy('deadline', 'asc'))
      : query(baseRef, orderBy('deadline', 'asc'));

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapTaskDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

export function subscribeTaskSubmissions(
  role: 'super_admin' | 'secretary' | 'member',
  uid: string,
  onData: (submissions: TaskSubmission[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.TASK_SUBMISSIONS);
  const q =
    role === 'member'
      ? query(baseRef, where('memberUid', '==', uid), orderBy('submittedAt', 'desc'))
      : query(baseRef, orderBy('submittedAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapSubmissionDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

export function subscribeTeams(
  onData: (teams: SocietyTeam[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.TEAMS), orderBy('name', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            name: String(data.name || ''),
            description: data.description ? String(data.description) : undefined,
            leaderUid: String(data.leaderUid || ''),
            memberUids: Array.isArray(data.memberUids) ? (data.memberUids as string[]) : [],
            createdByUid: String(data.createdByUid || ''),
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}
