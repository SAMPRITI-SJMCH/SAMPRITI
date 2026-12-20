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
  WorkflowTemplateDefinition,
} from '@/types/domain';

function mapTaskDoc(id: string, data: Record<string, unknown>): SocietyTask {
  const rawStates = (data.assigneeStates as Record<string, Record<string, unknown>> | undefined) || {};
  const assigneeStates: Record<string, AssigneeProgress> = {};

  for (const [uid, state] of Object.entries(rawStates)) {
    assigneeStates[uid] = {
      uid,
      status: (state.status as TaskWorkflowStatus) || 'assigned',
      currentStageId: state.currentStageId ? String(state.currentStageId) : undefined,
      currentStageLabel: state.currentStageLabel ? String(state.currentStageLabel) : undefined,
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
    projectId: data.projectId ? String(data.projectId) : undefined,
    milestoneId: data.milestoneId ? String(data.milestoneId) : undefined,
    dependsOnTaskIds: Array.isArray(data.dependsOnTaskIds)
      ? (data.dependsOnTaskIds as string[])
      : undefined,
    isRequiredForCompletion: data.isRequiredForCompletion !== false,
    subtasks: Array.isArray(data.subtasks) ? (data.subtasks as SocietyTask['subtasks']) : undefined,
    taskCompleted: Boolean(data.taskCompleted),
    teamId: data.teamId ? String(data.teamId) : undefined,
    teamName: data.teamName ? String(data.teamName) : undefined,
    leaderUid: data.leaderUid ? String(data.leaderUid) : undefined,
    reviewerUids: Array.isArray(data.reviewerUids) ? (data.reviewerUids as string[]) : undefined,
    assignedTo: Array.isArray(data.assignedTo) ? (data.assignedTo as string[]) : [],
    createdByUid: String(data.createdByUid || ''),
    priority: (data.priority as SocietyTask['priority']) || 'medium',
    deadline: toIsoString(data.deadline),
    creditValue: Number(data.creditValue || 0),
    attachments: Array.isArray(data.attachments) ? (data.attachments as SocietyTask['attachments']) : [],
    assigneeStates,
    workflowTemplateId: data.workflowTemplateId ? String(data.workflowTemplateId) : undefined,
    workflowTemplateName: data.workflowTemplateName ? String(data.workflowTemplateName) : undefined,
    workflowVersionId: data.workflowVersionId ? String(data.workflowVersionId) : undefined,
    workflowVersionNumber:
      typeof data.workflowVersionNumber === 'number' ? data.workflowVersionNumber : undefined,
    workflowSnapshot:
      data.workflowSnapshot && typeof data.workflowSnapshot === 'object'
        ? (data.workflowSnapshot as WorkflowTemplateDefinition)
        : undefined,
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
    projectId: data.projectId ? String(data.projectId) : undefined,
    milestoneId: data.milestoneId ? String(data.milestoneId) : undefined,
    workflowVersionId: data.workflowVersionId ? String(data.workflowVersionId) : undefined,
    stageId: data.stageId ? String(data.stageId) : undefined,
    stageLabel: data.stageLabel ? String(data.stageLabel) : undefined,
    checklistAcknowledged: Boolean(data.checklistAcknowledged),
    memberUid: String(data.memberUid || ''),
    memberName: String(data.memberName || ''),
    teamName: data.teamName ? String(data.teamName) : undefined,
    isTeamLeaderSubmission: Boolean(data.isTeamLeaderSubmission),
    taskLeaderUid: data.taskLeaderUid ? String(data.taskLeaderUid) : undefined,
    taskReviewerUids: Array.isArray(data.taskReviewerUids)
      ? (data.taskReviewerUids as string[])
      : undefined,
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

export interface MemberTaskMetrics {
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRate: number;
}

export function computeMemberTaskMetrics(
  tasks: Array<Pick<SocietyTask, 'assignedTo' | 'assigneeStates' | 'deadline'>>,
  uid: string,
  nowMs = Date.now(),
): MemberTaskMetrics {
  let completedTasks = 0;
  let pendingTasks = 0;
  let overdueTasks = 0;

  for (const task of tasks) {
    if (!task.assignedTo.includes(uid)) continue;
    const status = task.assigneeStates?.[uid]?.status || 'assigned';
    if (status === 'approved') {
      completedTasks += 1;
      continue;
    }

    pendingTasks += 1;
    const deadlineMs = new Date(task.deadline).getTime();
    if (
      !Number.isNaN(deadlineMs) &&
      nowMs > deadlineMs &&
      status !== 'submitted' &&
      status !== 'under_review'
    ) {
      overdueTasks += 1;
    }
  }

  const totalTasks = completedTasks + pendingTasks;
  return {
    completedTasks,
    pendingTasks,
    overdueTasks,
    completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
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
  canReadAllTasks: boolean,
  uid: string,
  onData: (tasks: SocietyTask[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.TASKS);
  if (canReadAllTasks) {
    const q = query(baseRef, orderBy('deadline', 'asc'));
    return onSnapshot(
      q,
      (snapshot) => {
        onData(snapshot.docs.map((d) => mapTaskDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (err) => onError?.(err),
    );
  }

  const buckets = new Map<string, SocietyTask[]>();
  const emit = () => {
    const merged = new Map<string, SocietyTask>();
    for (const list of buckets.values()) {
      for (const t of list) merged.set(t.id, t);
    }
    const sorted = Array.from(merged.values()).sort(
      (a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime(),
    );
    onData(sorted);
  };

  const watch = (key: string, q: ReturnType<typeof query>) =>
    onSnapshot(
      q,
      (snapshot) => {
        buckets.set(
          key,
          snapshot.docs.map((d) => mapTaskDoc(d.id, d.data() as Record<string, unknown>)),
        );
        emit();
      },
      (err) => onError?.(err),
    );

  const unsubs = [
    watch('assigned', query(baseRef, where('assignedTo', 'array-contains', uid))),
    watch('leader', query(baseRef, where('leaderUid', '==', uid))),
    watch('reviewer', query(baseRef, where('reviewerUids', 'array-contains', uid))),
    watch('projCoord', query(baseRef, where('projectCoordinatorUids', 'array-contains', uid))),
  ];
  return () => unsubs.forEach((u) => u());
}

export function subscribeTaskSubmissions(
  canReadAllSubmissions: boolean,
  uid: string,
  onData: (submissions: TaskSubmission[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.TASK_SUBMISSIONS);
  if (canReadAllSubmissions) {
    const q = query(baseRef, orderBy('submittedAt', 'desc'));
    return onSnapshot(
      q,
      (snapshot) => {
        onData(snapshot.docs.map((d) => mapSubmissionDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (err) => onError?.(err),
    );
  }

  const buckets = new Map<string, TaskSubmission[]>();
  const emit = () => {
    const merged = new Map<string, TaskSubmission>();
    for (const list of buckets.values()) {
      for (const s of list) merged.set(s.id, s);
    }
    const sorted = Array.from(merged.values()).sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
    );
    onData(sorted);
  };

  const watch = (key: string, q: ReturnType<typeof query>) =>
    onSnapshot(
      q,
      (snapshot) => {
        buckets.set(
          key,
          snapshot.docs.map((d) => mapSubmissionDoc(d.id, d.data() as Record<string, unknown>)),
        );
        emit();
      },
      (err) => onError?.(err),
    );

  const unsubs = [
    watch('mine', query(baseRef, where('memberUid', '==', uid))),
    watch('leader', query(baseRef, where('taskLeaderUid', '==', uid))),
    watch('reviewer', query(baseRef, where('taskReviewerUids', 'array-contains', uid))),
    watch('projCoord', query(baseRef, where('projectCoordinatorUids', 'array-contains', uid))),
  ];
  return () => unsubs.forEach((u) => u());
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
