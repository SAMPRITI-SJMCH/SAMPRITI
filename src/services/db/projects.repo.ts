import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type {
  CreditTransaction,
  ProjectAggregateSummary,
  ProjectMilestone,
  ProjectTeamAggregateProgress,
  ProjectTemplate,
  ProjectUpdate,
  SocietyProject,
  SocietyTask,
} from '@/types/domain';

function mapProjectDoc(id: string, data: Record<string, unknown>): SocietyProject {
  const rawSummary = data.progressSummary as Record<string, unknown> | undefined;
  const progressSummary: ProjectAggregateSummary | undefined =
    rawSummary && typeof rawSummary === 'object'
      ? {
          revision: Number(rawSummary.revision || 0),
          totalTasks: Number(rawSummary.totalTasks || 0),
          requiredTasks: Number(rawSummary.requiredTasks || 0),
          completedRequiredTasks: Number(rawSummary.completedRequiredTasks || 0),
          blockedTasks: Number(rawSummary.blockedTasks || 0),
          teamAggregates:
            rawSummary.teamAggregates && typeof rawSummary.teamAggregates === 'object'
              ? (rawSummary.teamAggregates as Record<string, ProjectTeamAggregateProgress>)
              : {},
          updatedAt: toIsoString(rawSummary.updatedAt),
        }
      : undefined;

  return {
    id,
    title: String(data.title || ''),
    description: String(data.description || ''),
    objectives: Array.isArray(data.objectives) ? (data.objectives as string[]) : [],
    completedObjectiveIndices: Array.isArray(data.completedObjectiveIndices)
      ? (data.completedObjectiveIndices as unknown[])
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 0)
      : undefined,
    category: String(data.category || 'Operations'),
    status: (data.status as SocietyProject['status']) || 'draft',
    startDate: toIsoString(data.startDate),
    deadline: toIsoString(data.deadline),
    coordinatorUids: Array.isArray(data.coordinatorUids) ? (data.coordinatorUids as string[]) : [],
    teams: Array.isArray(data.teams)
      ? (data.teams as SocietyProject['teams']).map((team) => ({
          ...team,
          memberUids: Array.isArray(team.memberUids) ? team.memberUids : [],
        }))
      : [],
    leaderUids: Array.isArray(data.leaderUids) ? (data.leaderUids as string[]) : [],
    participantMemberUids: Array.isArray(data.participantMemberUids)
      ? (data.participantMemberUids as string[])
      : [],
    progressSummary,
    linkedEventId: data.linkedEventId ? String(data.linkedEventId) : undefined,
    linkedPublicationId: data.linkedPublicationId ? String(data.linkedPublicationId) : undefined,
    templateId: data.templateId ? String(data.templateId) : undefined,
    duplicatedFromProjectId: data.duplicatedFromProjectId
      ? String(data.duplicatedFromProjectId)
      : undefined,
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    configVersionId: data.configVersionId ? String(data.configVersionId) : undefined,
    configVersionNumber:
      typeof data.configVersionNumber === 'number' ? data.configVersionNumber : undefined,
    finalApproval:
      data.finalApproval && typeof data.finalApproval === 'object'
        ? (data.finalApproval as SocietyProject['finalApproval'])
        : undefined,
    completedAt: data.completedAt ? toIsoString(data.completedAt) : undefined,
    archivedAt: data.archivedAt ? toIsoString(data.archivedAt) : undefined,
    archivedByUid: data.archivedByUid ? String(data.archivedByUid) : undefined,
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapMilestoneDoc(id: string, data: Record<string, unknown>): ProjectMilestone {
  return {
    id,
    projectId: String(data.projectId || ''),
    title: String(data.title || ''),
    description: data.description ? String(data.description) : undefined,
    sortOrder: Number(data.sortOrder || 0),
    startDate: data.startDate ? toIsoString(data.startDate) : undefined,
    dueDate: toIsoString(data.dueDate),
    status: (data.status as ProjectMilestone['status']) || 'planned',
    teamIds: Array.isArray(data.teamIds) ? (data.teamIds as string[]) : [],
    dependsOnMilestoneIds: Array.isArray(data.dependsOnMilestoneIds)
      ? (data.dependsOnMilestoneIds as string[])
      : [],
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapUpdateDoc(id: string, data: Record<string, unknown>): ProjectUpdate {
  return {
    id,
    projectId: String(data.projectId || ''),
    kind: (data.kind as ProjectUpdate['kind']) || 'update',
    visibility: (data.visibility as ProjectUpdate['visibility']) || 'all_participants',
    teamId: data.teamId ? String(data.teamId) : undefined,
    teamName: data.teamName ? String(data.teamName) : undefined,
    title: data.title ? String(data.title) : undefined,
    body: String(data.body || ''),
    mentionedUids: Array.isArray(data.mentionedUids)
      ? (data.mentionedUids as unknown[]).map(String).filter(Boolean)
      : undefined,
    authorUid: String(data.authorUid || ''),
    authorName: String(data.authorName || ''),
    authorDesignation: data.authorDesignation ? String(data.authorDesignation) : undefined,
    createdAt: toIsoString(data.createdAt),
    editedAt: data.editedAt ? toIsoString(data.editedAt) : undefined,
  };
}

function mapTemplateDoc(id: string, data: Record<string, unknown>): ProjectTemplate {
  return {
    id,
    name: String(data.name || ''),
    description: String(data.description || ''),
    category: String(data.category || 'Operations'),
    objectives: Array.isArray(data.objectives) ? (data.objectives as string[]) : [],
    status: (data.status as ProjectTemplate['status']) || 'draft',
    teamBlueprints: Array.isArray(data.teamBlueprints)
      ? (data.teamBlueprints as ProjectTemplate['teamBlueprints'])
      : [],
    milestoneBlueprints: Array.isArray(data.milestoneBlueprints)
      ? (data.milestoneBlueprints as ProjectTemplate['milestoneBlueprints'])
      : [],
    taskBlueprints: Array.isArray(data.taskBlueprints)
      ? (data.taskBlueprints as ProjectTemplate['taskBlueprints'])
      : [],
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

/**
 * Queries ONLY projects authorized to the caller (`projects.manage` / `tasks.manage` global view
 * vs scoped participant/coordinator membership queries). Never installs unrestricted listeners.
 */
export function subscribeProjects(
  canReadAllProjects: boolean,
  uid: string,
  onData: (projects: SocietyProject[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.PROJECTS);

  if (canReadAllProjects) {
    const q = query(baseRef, orderBy('deadline', 'asc'));
    return onSnapshot(
      q,
      (snapshot) => {
        onData(snapshot.docs.map((d) => mapProjectDoc(d.id, d.data() as Record<string, unknown>)));
      },
      (err) => onError?.(err),
    );
  }

  const buckets = new Map<string, SocietyProject[]>();
  const emit = () => {
    const merged = new Map<string, SocietyProject>();
    for (const list of buckets.values()) {
      for (const p of list) merged.set(p.id, p);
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
          snapshot.docs.map((d) => mapProjectDoc(d.id, d.data() as Record<string, unknown>)),
        );
        emit();
      },
      (err) => onError?.(err),
    );

  const unsubs = [
    watch('participant', query(baseRef, where('participantMemberUids', 'array-contains', uid))),
    watch('coordinator', query(baseRef, where('coordinatorUids', 'array-contains', uid))),
  ];
  return () => unsubs.forEach((u) => u());
}

export function subscribeProjectMilestonesForProject(
  projectId: string,
  onData: (milestones: ProjectMilestone[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.PROJECT_MILESTONES), where('projectId', '==', projectId));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapMilestoneDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.sortOrder - b.sortOrder);
      onData(list);
    },
    (err) => onError?.(err),
  );
}

/**
 * Subscribes strictly to milestones belonging to projects visible to the caller (`projects.manage` / `tasks.manage`
 * vs chunked `projectId in [...]` queries). Never installs unrestricted listeners.
 */
export function subscribeVisibleProjectMilestones(
  canReadAllProjects: boolean,
  projectIds: string[],
  onData: (milestones: ProjectMilestone[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.PROJECT_MILESTONES);
  if (canReadAllProjects) {
    return onSnapshot(
      baseRef,
      (snap) => {
        onData(
          snap.docs
            .map((d) => mapMilestoneDoc(d.id, d.data() as Record<string, unknown>))
            .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')),
        );
      },
      (err) => onError?.(err),
    );
  }
  const uniqueIds = Array.from(new Set(projectIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    onData([]);
    return () => {};
  }
  const buckets = new Map<string, ProjectMilestone[]>();
  const emit = () => {
    const merged = new Map<string, ProjectMilestone>();
    for (const list of buckets.values()) {
      for (const m of list) merged.set(m.id, m);
    }
    onData(Array.from(merged.values()).sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || '')));
  };
  const unsubs: Unsubscribe[] = [];
  for (let i = 0; i < uniqueIds.length; i += 10) {
    const chunk = uniqueIds.slice(i, i + 10);
    unsubs.push(
      onSnapshot(
        query(baseRef, where('projectId', 'in', chunk)),
        (snap) => {
          buckets.set(
            `ms_${i}`,
            snap.docs.map((d) => mapMilestoneDoc(d.id, d.data() as Record<string, unknown>)),
          );
          emit();
        },
        (err) => onError?.(err),
      ),
    );
  }
  return () => unsubs.forEach((u) => u());
}

export function subscribeProjectUpdatesForProject(
  projectId: string,
  canReadRestrictedUpdates: boolean,
  onData: (updates: ProjectUpdate[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.PROJECT_UPDATES);
  const q = canReadRestrictedUpdates
    ? query(baseRef, where('projectId', '==', projectId))
    : query(baseRef, where('projectId', '==', projectId), where('visibility', '==', 'all_participants'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapUpdateDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (err) => onError?.(err),
  );
}

export function subscribeProjectTemplates(
  canReadAllTemplates: boolean,
  onData: (templates: ProjectTemplate[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const baseRef = collection(db, COLLECTIONS.PROJECT_TEMPLATES);
  const q = canReadAllTemplates
    ? query(baseRef, orderBy('name', 'asc'))
    : query(baseRef, where('status', '==', 'published'));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapTemplateDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => a.name.localeCompare(b.name));
      onData(list);
    },
    (err) => onError?.(err),
  );
}

// =========================================================
// Documented Deterministic Progress & Dependency Calculators
// =========================================================

export function remapCompletedObjectiveIndices(
  previous: string[],
  next: string[],
  completedIndices: number[],
): number[] {
  const completed = new Set(completedIndices);
  const unchanged = previous.length === next.length && previous.every((objective, index) => objective === next[index]);
  if (unchanged) return next.flatMap((_, index) => completed.has(index) ? [index] : []);

  // Edited lists can only preserve completion for text that identifies one objective in both lists.
  return next.flatMap((objective, index) => {
    const previousIndex = previous.indexOf(objective);
    const identifiable = previousIndex !== -1 && previousIndex === previous.lastIndexOf(objective) &&
      next.indexOf(objective) === next.lastIndexOf(objective);
    return identifiable && completed.has(previousIndex) ? [index] : [];
  });
}

export function isTaskFullyApproved(task: Pick<SocietyTask, 'assigneeStates' | 'assignedTo' | 'taskCompleted'>): boolean {
  if (task.taskCompleted === true) return true;
  const assignees = task.assignedTo || Object.keys(task.assigneeStates || {});
  if (assignees.length === 0) return false;
  return assignees.every((uid) => task.assigneeStates?.[uid]?.status === 'approved');
}

/**
 * Prevents self-dependencies and cyclic dependency graphs (A -> B -> A) across tasks in a project.
 */
export function validateTaskDependencies(
  taskId: string | undefined,
  candidateDependsOnIds: string[],
  siblingTasks: SocietyTask[],
): void {
  const clean = Array.from(new Set(candidateDependsOnIds.filter(Boolean)));
  if (taskId && clean.includes(taskId)) {
    throw new Error('A task cannot depend on itself.');
  }
  const byId = new Map(siblingTasks.map((t) => [t.id, t]));
  for (const depId of clean) {
    if (!byId.has(depId)) {
      throw new Error(`Referenced prerequisite task "${depId}" was not found in this project.`);
    }
  }
  if (!taskId) return;

  // Detect cycle: check if any prerequisite path can reach `taskId`.
  const visited = new Set<string>();
  const stack = [...clean];
  while (stack.length > 0) {
    const curId = stack.pop()!;
    if (curId === taskId) {
      throw new Error('Circular task dependency detected. Choose prerequisites that form an acyclic order.');
    }
    if (visited.has(curId)) continue;
    visited.add(curId);
    const curTask = byId.get(curId);
    for (const nextDep of curTask?.dependsOnTaskIds || []) {
      stack.push(nextDep);
    }
  }
}

export function isTaskDependencyBlocked(
  task: Pick<SocietyTask, 'dependsOnTaskIds'>,
  siblingTasks: SocietyTask[],
): { blocked: boolean; unmetPrerequisites: SocietyTask[] } {
  const deps = task.dependsOnTaskIds || [];
  if (deps.length === 0) {
    return { blocked: false, unmetPrerequisites: [] };
  }
  const byId = new Map(siblingTasks.map((t) => [t.id, t]));
  const unmetPrerequisites: SocietyTask[] = [];
  for (const depId of deps) {
    const prereq = byId.get(depId);
    if (!prereq || !isTaskFullyApproved(prereq)) {
      if (prereq) unmetPrerequisites.push(prereq);
    }
  }
  return {
    blocked: unmetPrerequisites.length > 0,
    unmetPrerequisites,
  };
}

export function isTaskOverdueOverall(task: SocietyTask, nowMs = Date.now()): boolean {
  if (isTaskFullyApproved(task)) return false;
  const dl = new Date(task.deadline).getTime();
  return !Number.isNaN(dl) && nowMs > dl;
}

export interface ProjectTeamProgressSummary {
  teamId: string;
  teamName: string;
  leaderUid: string;
  memberCount: number;
  totalTasks: number;
  requiredTasks: number;
  completedRequiredTasks: number;
  blockedTasks: number;
  overdueTasks: number;
  percent: number;
  isAggregateAvailable: boolean;
}

export interface ProjectMilestoneProgressSummary {
  milestone: ProjectMilestone;
  totalTasks: number;
  requiredTasks: number;
  completedRequiredTasks: number;
  percent: number;
  blockedByMilestone: boolean;
}

export interface ProjectMemberContributionSummary {
  uid: string;
  tasksAssigned: number;
  tasksCompleted: number;
  tasksSubmittedOrReview: number;
  tasksOverdue: number;
  creditsEarnedInProject: number;
}

export interface ProjectMyWorkProgress {
  assignedCount: number;
  requiredCount: number;
  completedCount: number;
  inReviewCount: number;
  overdueCount: number;
  percent: number;
}

export interface ProjectProgressReport {
  totalTasks: number;
  requiredTasks: SocietyTask[];
  completedRequiredTasks: SocietyTask[];
  optionalTasks: SocietyTask[];
  blockedTasks: SocietyTask[];
  overdueTasks: SocietyTask[];
  overallAvailable: boolean;
  overallSource: 'live_tasks' | 'project_aggregate' | 'unavailable_scoped';
  overallStale: boolean;
  staleReason?: string;
  aggregateUpdatedAt?: string;
  overallTotalCount: number;
  overallRequiredCount: number;
  overallCompletedRequiredCount: number;
  overallBlockedCount: number;
  overallPercent: number;
  myWork: ProjectMyWorkProgress;
  teamProgress: ProjectTeamProgressSummary[];
  milestoneProgress: ProjectMilestoneProgressSummary[];
  memberContributions: ProjectMemberContributionSummary[];
}

export interface ComputeProjectProgressOptions {
  canViewAllProjectTasks?: boolean;
  viewerUid?: string;
  nowMs?: number;
}

/**
 * Builds non-sensitive integer aggregate counters stored on the project document so every
 * authorized participant can inspect accurate project-wide and team-wise progress without
 * reading private or unrelated team tasks.
 */
export function buildProjectAggregateSummary(
  project: Pick<SocietyProject, 'teams'>,
  projectTasks: SocietyTask[],
  nowIso = new Date().toISOString(),
  revision = 1,
): ProjectAggregateSummary {
  const requiredTasks = projectTasks.filter((t) => t.isRequiredForCompletion !== false);
  const completedRequiredTasks = requiredTasks.filter((t) => isTaskFullyApproved(t));
  const blockedTasks = projectTasks.filter(
    (t) => isTaskDependencyBlocked(t, projectTasks).blocked && !isTaskFullyApproved(t),
  );

  const teamAggregates: Record<string, ProjectTeamAggregateProgress> = {};
  for (const team of project.teams) {
    const tTasks = projectTasks.filter(
      (t) => t.teamId === team.teamId || (!t.teamId && t.teamName === team.teamName),
    );
    const req = tTasks.filter((t) => t.isRequiredForCompletion !== false);
    const done = req.filter((t) => isTaskFullyApproved(t));
    const blk = tTasks.filter(
      (t) => isTaskDependencyBlocked(t, projectTasks).blocked && !isTaskFullyApproved(t),
    );
    teamAggregates[team.teamId] = {
      teamId: team.teamId,
      totalTasks: tTasks.length,
      requiredTasks: req.length,
      completedRequiredTasks: done.length,
      blockedTasks: blk.length,
    };
  }

  return {
    revision: Math.max(1, Math.floor(revision)),
    totalTasks: projectTasks.length,
    requiredTasks: requiredTasks.length,
    completedRequiredTasks: completedRequiredTasks.length,
    blockedTasks: blockedTasks.length,
    teamAggregates,
    updatedAt: nowIso,
  };
}

/**
 * Atomically recomputes and persists non-sensitive project-wide progress aggregates
 * using a monotonic `revision` compare-and-swap transaction so concurrent approvals
 * never overwrite newer counts, and callers with limited task visibility never write
 * partial summaries.
 */
export async function syncProjectProgressSummaryTransactional(params: {
  projectId: string;
  callerUid: string;
  hasGlobalProjectTaskAccess: boolean;
  maxAttempts?: number;
}): Promise<{ synced: boolean; reason?: string }> {
  const cleanId = params.projectId.trim();
  if (!cleanId) return { synced: false, reason: 'missing_project_id' };
  const { db } = getFirebaseClient();
  const projRef = doc(db, COLLECTIONS.PROJECTS, cleanId);
  const maxAttempts = params.maxAttempts ?? 3;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const projSnap = await getDoc(projRef);
    if (!projSnap.exists()) return { synced: false, reason: 'project_not_found' };
    const projData = mapProjectDoc(projSnap.id, projSnap.data() as Record<string, unknown>);
    if (projData.status === 'archived') return { synced: false, reason: 'project_archived' };

    const isCoordinator = projData.coordinatorUids.includes(params.callerUid);
    if (!params.hasGlobalProjectTaskAccess && !isCoordinator) {
      return { synced: false, reason: 'insufficient_project_wide_task_visibility' };
    }

    const expectedRevision = Number(projData.progressSummary?.revision || 0);
    const projectTasksQuery = params.hasGlobalProjectTaskAccess
      ? query(collection(db, COLLECTIONS.TASKS), where('projectId', '==', cleanId))
      : query(
          collection(db, COLLECTIONS.TASKS),
          where('projectId', '==', cleanId),
          where('projectCoordinatorUids', 'array-contains', params.callerUid),
        );
    const tasksSnap = await getDocs(projectTasksQuery);
    const projectTasks = tasksSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<SocietyTask, 'id'>),
    }));
    if (!params.hasGlobalProjectTaskAccess) {
      const previousTaskCount = projData.progressSummary?.totalTasks;
      if (previousTaskCount === undefined) {
        return { synced: false, reason: 'legacy_task_projection_unverified' };
      }
      if (projectTasks.length < previousTaskCount) {
        return { synced: false, reason: 'legacy_task_projection_incomplete' };
      }
    }
    const nowIso = new Date().toISOString();
    const nextSummary = buildProjectAggregateSummary(
      projData,
      projectTasks,
      nowIso,
      expectedRevision + 1,
    );

    const txOutcome = await runTransaction(db, async (tx) => {
      const latestSnap = await tx.get(projRef);
      if (!latestSnap.exists()) return 'missing';
      const latestData = latestSnap.data() as Record<string, unknown>;
      if (latestData.status === 'archived') return 'archived';
      const rawLatestSummary = latestData.progressSummary as { revision?: number } | undefined;
      const latestRevision = Number(rawLatestSummary?.revision || 0);
      if (latestRevision !== expectedRevision || toIsoString(latestData.updatedAt) !== projData.updatedAt) {
        return 'retry';
      }
      tx.update(projRef, {
        progressSummary: nextSummary,
        updatedAt: nowIso,
      });
      return 'committed';
    });

    if (txOutcome === 'committed') return { synced: true };
    if (txOutcome !== 'retry') return { synced: false, reason: txOutcome };
  }

  return { synced: false, reason: 'concurrent_revision_conflict' };
}

/**
 * Documented Progress Calculation Rule:
 * - Only required project tasks (`isRequiredForCompletion !== false`) count toward `overallPercent`.
 * - A required task is complete when EVERY assigned member's status reaches `'approved'` (or `taskCompleted === true`).
 * - When the caller does not have project-wide task visibility (`canViewAllProjectTasks === false`),
 *   overall project progress and team progress read strictly from the non-sensitive `project.progressSummary`
 *   aggregate — never from an incomplete member subscription — while `myWork` reflects the caller's own assigned tasks.
 */
export function computeProjectProgress(
  project: SocietyProject,
  projectTasks: SocietyTask[],
  milestones: ProjectMilestone[],
  projectCredits: CreditTransaction[] = [],
  nowMsOrOptions: number | ComputeProjectProgressOptions = Date.now(),
): ProjectProgressReport {
  const opts: ComputeProjectProgressOptions =
    typeof nowMsOrOptions === 'number'
      ? { nowMs: nowMsOrOptions, canViewAllProjectTasks: true }
      : nowMsOrOptions;
  const nowMs = opts.nowMs ?? Date.now();
  const canViewAllProjectTasks = opts.canViewAllProjectTasks !== false;
  const viewerUid = opts.viewerUid || '';

  const requiredTasks = projectTasks.filter((t) => t.isRequiredForCompletion !== false);
  const completedRequiredTasks = requiredTasks.filter((t) => isTaskFullyApproved(t));
  const optionalTasks = projectTasks.filter((t) => t.isRequiredForCompletion === false);
  const blockedTasks = projectTasks.filter(
    (t) => isTaskDependencyBlocked(t, projectTasks).blocked && !isTaskFullyApproved(t),
  );
  const overdueTasks = projectTasks.filter((t) => isTaskOverdueOverall(t, nowMs));

  const livePercent =
    requiredTasks.length > 0
      ? Math.round((completedRequiredTasks.length / requiredTasks.length) * 100)
      : 0;

  let overallAvailable = true;
  let overallSource: ProjectProgressReport['overallSource'] = 'live_tasks';
  let overallStale = false;
  let staleReason: string | undefined;
  let aggregateUpdatedAt: string | undefined = project.progressSummary?.updatedAt;
  let overallTotalCount = projectTasks.length;
  let overallRequiredCount = requiredTasks.length;
  let overallCompletedRequiredCount = completedRequiredTasks.length;
  let overallBlockedCount = blockedTasks.length;
  let overallPercent = livePercent;

  if (!canViewAllProjectTasks) {
    if (project.progressSummary) {
      overallSource = 'project_aggregate';
      overallAvailable = true;
      overallTotalCount = project.progressSummary.totalTasks;
      overallRequiredCount = project.progressSummary.requiredTasks;
      overallCompletedRequiredCount = project.progressSummary.completedRequiredTasks;
      overallBlockedCount = project.progressSummary.blockedTasks;
      aggregateUpdatedAt = project.progressSummary.updatedAt;
      overallPercent =
        overallRequiredCount > 0
          ? Math.round((overallCompletedRequiredCount / overallRequiredCount) * 100)
          : 0;

      const summaryUpdatedMs = aggregateUpdatedAt ? new Date(aggregateUpdatedAt).getTime() : 0;
      const hasNewerVisibleTask = projectTasks.some((t) => {
        const tMs = t.updatedAt ? new Date(t.updatedAt).getTime() : 0;
        return Number.isFinite(summaryUpdatedMs) && summaryUpdatedMs > 0 && tMs > summaryUpdatedMs + 2000;
      });
      if (hasNewerVisibleTask || completedRequiredTasks.length > overallCompletedRequiredCount) {
        overallStale = true;
        staleReason =
          'A visible task changed after the last coordinator sync; showing the latest verified summary until a project coordinator refreshes totals.';
      }
    } else {
      overallSource = 'unavailable_scoped';
      overallAvailable = false;
      overallStale = true;
      staleReason = 'Project-wide progress aggregate has not been synced yet.';
      overallTotalCount = 0;
      overallRequiredCount = 0;
      overallCompletedRequiredCount = 0;
      overallBlockedCount = 0;
      overallPercent = 0;
    }
  }

  const myTasks = viewerUid
    ? projectTasks.filter((t) => t.assignedTo.includes(viewerUid))
    : [];
  const myRequiredTasks = myTasks.filter((t) => t.isRequiredForCompletion !== false);
  let myCompleted = 0;
  let myInReview = 0;
  let myOverdue = 0;
  for (const t of myTasks) {
    const st = viewerUid ? t.assigneeStates?.[viewerUid] : undefined;
    const isDone = st?.status === 'approved' || t.taskCompleted === true;
    if (isDone) {
      myCompleted += 1;
    } else {
      if (st?.status === 'submitted' || st?.status === 'under_review') {
        myInReview += 1;
      }
      const dl = new Date(t.deadline).getTime();
      if (!Number.isNaN(dl) && nowMs > dl) {
        myOverdue += 1;
      }
    }
  }
  const myWork: ProjectMyWorkProgress = {
    assignedCount: myTasks.length,
    requiredCount: myRequiredTasks.length,
    completedCount: myCompleted,
    inReviewCount: myInReview,
    overdueCount: myOverdue,
    percent: myTasks.length > 0 ? Math.round((myCompleted / myTasks.length) * 100) : 0,
  };

  const teamProgress: ProjectTeamProgressSummary[] = project.teams.map((team) => {
    const tTasks = projectTasks.filter(
      (t) => t.teamId === team.teamId || (!t.teamId && t.teamName === team.teamName),
    );
    const ovd = tTasks.filter((t) => isTaskOverdueOverall(t, nowMs));

    if (canViewAllProjectTasks) {
      const req = tTasks.filter((t) => t.isRequiredForCompletion !== false);
      const done = req.filter((t) => isTaskFullyApproved(t));
      const blk = tTasks.filter(
        (t) => isTaskDependencyBlocked(t, projectTasks).blocked && !isTaskFullyApproved(t),
      );
      return {
        teamId: team.teamId,
        teamName: team.teamName,
        leaderUid: team.leaderUid,
        memberCount: team.memberUids.length,
        totalTasks: tTasks.length,
        requiredTasks: req.length,
        completedRequiredTasks: done.length,
        blockedTasks: blk.length,
        overdueTasks: ovd.length,
        percent: req.length > 0 ? Math.round((done.length / req.length) * 100) : 0,
        isAggregateAvailable: true,
      };
    }

    const teamAgg = project.progressSummary?.teamAggregates?.[team.teamId];
    if (teamAgg) {
      return {
        teamId: team.teamId,
        teamName: team.teamName,
        leaderUid: team.leaderUid,
        memberCount: team.memberUids.length,
        totalTasks: teamAgg.totalTasks,
        requiredTasks: teamAgg.requiredTasks,
        completedRequiredTasks: teamAgg.completedRequiredTasks,
        blockedTasks: teamAgg.blockedTasks,
        overdueTasks: ovd.length,
        percent:
          teamAgg.requiredTasks > 0
            ? Math.round((teamAgg.completedRequiredTasks / teamAgg.requiredTasks) * 100)
            : 0,
        isAggregateAvailable: true,
      };
    }

    return {
      teamId: team.teamId,
      teamName: team.teamName,
      leaderUid: team.leaderUid,
      memberCount: team.memberUids.length,
      totalTasks: tTasks.length,
      requiredTasks: 0,
      completedRequiredTasks: 0,
      blockedTasks: 0,
      overdueTasks: ovd.length,
      percent: 0,
      isAggregateAvailable: false,
    };
  });

  const milestoneStatusMap = new Map(milestones.map((m) => [m.id, m.status]));
  const milestoneProgress: ProjectMilestoneProgressSummary[] = milestones
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((m) => {
      const mTasks = projectTasks.filter((t) => t.milestoneId === m.id);
      const req = mTasks.filter((t) => t.isRequiredForCompletion !== false);
      const done = req.filter((t) => isTaskFullyApproved(t));
      const blockedByMilestone = (m.dependsOnMilestoneIds || []).some(
        (depId) => milestoneStatusMap.get(depId) !== 'completed',
      );
      return {
        milestone: m,
        totalTasks: mTasks.length,
        requiredTasks: req.length,
        completedRequiredTasks: done.length,
        percent: req.length > 0 ? Math.round((done.length / req.length) * 100) : m.status === 'completed' ? 100 : 0,
        blockedByMilestone,
      };
    });

  const participantSet = new Set<string>([
    ...project.coordinatorUids,
    ...project.participantMemberUids,
    ...projectTasks.flatMap((t) => t.assignedTo || []),
  ]);
  const memberContributions: ProjectMemberContributionSummary[] = Array.from(participantSet)
    .filter(Boolean)
    .map((uid) => {
      let tasksAssigned = 0;
      let tasksCompleted = 0;
      let tasksSubmittedOrReview = 0;
      let tasksOverdue = 0;
      for (const task of projectTasks) {
        const st = task.assigneeStates?.[uid];
        if (!st) continue;
        tasksAssigned += 1;
        if (st.status === 'approved') {
          tasksCompleted += 1;
        } else {
          if (st.status === 'submitted' || st.status === 'under_review') {
            tasksSubmittedOrReview += 1;
          }
          const dl = new Date(task.deadline).getTime();
          if (!Number.isNaN(dl) && nowMs > dl) {
            tasksOverdue += 1;
          }
        }
      }
      const creditsEarnedInProject = projectCredits
        .filter((tx) => tx.memberUid === uid && tx.projectId === project.id)
        .reduce((acc, tx) => acc + Number(tx.amount || 0), 0);
      return {
        uid,
        tasksAssigned,
        tasksCompleted,
        tasksSubmittedOrReview,
        tasksOverdue,
        creditsEarnedInProject,
      };
    })
    .sort((a, b) => b.creditsEarnedInProject - a.creditsEarnedInProject || b.tasksCompleted - a.tasksCompleted);

  return {
    totalTasks: projectTasks.length,
    requiredTasks,
    completedRequiredTasks,
    optionalTasks,
    blockedTasks,
    overdueTasks,
    overallAvailable,
    overallSource,
    overallStale,
    staleReason,
    aggregateUpdatedAt,
    overallTotalCount,
    overallRequiredCount,
    overallCompletedRequiredCount,
    overallBlockedCount,
    overallPercent,
    myWork,
    teamProgress,
    milestoneProgress,
    memberContributions,
  };
}
