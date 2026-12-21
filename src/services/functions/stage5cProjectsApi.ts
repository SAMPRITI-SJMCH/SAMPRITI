import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import {
  BUILTIN_PROJECT_TEMPLATES,
} from '@/config/defaultProjectTemplates';
import { getInitialStage } from '@/config/defaultWorkflows';
import {
  buildProjectAggregateSummary,
  computeProjectProgress,
  isTaskFullyApproved,
  remapCompletedObjectiveIndices,
  syncProjectProgressSummaryTransactional,
  validateTaskDependencies,
} from '@/services/db/projects.repo';
import {
  assertCallerPermissionSpark,
  dispatchInAppNotifications,
  getActiveSessionContextSpark,
  getCallerAuthContextSpark,
  getCallerIdentity,
  sparkBackendApi,
  writeAudit,
} from '@/services/functions/sparkFallback';
import { collectSaveWarnings } from '@/services/functions/saveFollowUps';
import { diffNewMentionUids } from '@/utils/notificationEngine';
import type {
  ProjectLifecycleStatus,
  ProjectMilestone,
  ProjectMilestoneStatus,
  ProjectTeamAllocation,
  ProjectTemplate,
  ProjectUpdateKind,
  ProjectUpdateVisibility,
  SocietyProject,
  SocietyTask,
  TaskSubtaskItem,
  TaskWorkflowStatus,
  WorkflowTemplate,
  WorkflowTemplateDefinition,
} from '@/types/domain';

function deriveProjectParticipantLists(
  coordinatorUids: string[],
  teams: ProjectTeamAllocation[],
) {
  const leaderUids = Array.from(
    new Set(teams.map((t) => t.leaderUid).filter(Boolean)),
  );
  const participantMemberUids = Array.from(
    new Set([
      ...coordinatorUids.filter(Boolean),
      ...leaderUids,
      ...teams.flatMap((t) => (t.memberUids || []).filter(Boolean)),
    ]),
  );
  return { leaderUids, participantMemberUids };
}

function getProjectCoordinatorUids(projectData: Record<string, unknown>): string[] {
  const rawUids = projectData.coordinatorUids;
  if (rawUids === undefined) return [];
  if (!Array.isArray(rawUids) || rawUids.some((uid) => typeof uid !== 'string' || !uid)) {
    throw new Error('Project coordinator data is invalid and must be corrected before reconciliation.');
  }
  return [...rawUids];
}

function taskCoordinatorProjectionNeedsUpdate(
  taskData: Record<string, unknown>,
  coordinatorUids: string[],
): boolean {
  const rawUids = taskData.projectCoordinatorUids;
  const hasInvalidProjection = rawUids !== undefined &&
    (!Array.isArray(rawUids) || rawUids.some((uid) => typeof uid !== 'string'));
  const currentUids = Array.isArray(rawUids)
    ? rawUids.filter((uid): uid is string => typeof uid === 'string')
    : [];
  const expected = [...coordinatorUids].sort();
  const current = currentUids.sort();
  return hasInvalidProjection ||
    current.length !== expected.length ||
    current.some((uid, index) => uid !== expected[index]);
}

function projectTeamRosterSignature(teams: ProjectTeamAllocation[]): string {
  return JSON.stringify(
    teams
      .map((team) => ({
        teamId: team.teamId,
        leaderUid: team.leaderUid,
        memberUids: [...(team.memberUids || [])].sort(),
      }))
      .sort((a, b) => a.teamId.localeCompare(b.teamId)),
  );
}

const PROJECT_COORDINATOR_PROJECTION_BATCH_SIZE = 10;

export async function syncProjectProgressSummary(projectId: string): Promise<void> {
  const user = getCallerIdentity();
  const callerCtx = await getCallerAuthContextSpark(user.uid);
  const hasGlobalProjectTaskAccess = Boolean(
    callerCtx.permissions['projects.manage'] ||
      callerCtx.permissions['tasks.manage'] ||
      callerCtx.permissions['tasks.view_all'],
  );
  const outcome = await syncProjectProgressSummaryTransactional({
    projectId,
    callerUid: user.uid,
    hasGlobalProjectTaskAccess,
  });
  if (!outcome.synced) {
    throw new Error(`Project progress could not be refreshed: ${outcome.reason || 'unknown error'}.`);
  }
}

export const stage5cProjectsApi = {
  syncProjectProgressSummary,

  async inspectProjectCoordinatorProjection(payload: { projectId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await getCallerAuthContextSpark(user.uid);
    if (callerCtx.role !== 'super_admin') {
      throw new Error('Only an active Super Admin may review legacy project access projections.');
    }

    const projectRef = doc(db, COLLECTIONS.PROJECTS, payload.projectId);
    const projectSnap = await getDoc(projectRef);
    if (!projectSnap.exists()) throw new Error('Project not found.');
    const projectData = projectSnap.data();
    if (projectData.status === 'archived') {
      throw new Error('Archived projects are immutable and cannot be reconciled.');
    }
    const coordinatorUids = getProjectCoordinatorUids(projectData);
    const [tasksSnap, submissionsSnap] = await Promise.all([
      getDocs(query(collection(db, COLLECTIONS.TASKS), where('projectId', '==', payload.projectId))),
      getDocs(query(collection(db, COLLECTIONS.TASK_SUBMISSIONS), where('projectId', '==', payload.projectId))),
    ]);
    const tasksNeedingUpdate = tasksSnap.docs.filter((taskDoc) =>
      taskCoordinatorProjectionNeedsUpdate(taskDoc.data(), coordinatorUids),
    ).length;
    const submissionsNeedingUpdate = submissionsSnap.docs.filter((submissionDoc) =>
      taskCoordinatorProjectionNeedsUpdate(submissionDoc.data(), coordinatorUids),
    ).length;

    return {
      projectId: payload.projectId,
      projectTitle: String(projectData.title || ''),
      coordinatorUids,
      coordinatorCount: coordinatorUids.length,
      totalTaskCount: tasksSnap.size,
      tasksNeedingUpdate,
      totalSubmissionCount: submissionsSnap.size,
      submissionsNeedingUpdate,
      reviewedAt: new Date().toISOString(),
    };
  },

  async reconcileProjectCoordinatorProjection(payload: {
    projectId: string;
    expectedCoordinatorUids: string[];
    expectedTaskCount: number;
    expectedUpdateCount: number;
    expectedSubmissionCount: number;
    expectedSubmissionUpdateCount: number;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await getCallerAuthContextSpark(user.uid);
    if (callerCtx.role !== 'super_admin') {
      throw new Error('Only an active Super Admin may reconcile legacy project access projections.');
    }

    const projectRef = doc(db, COLLECTIONS.PROJECTS, payload.projectId);
    const projectSnap = await getDoc(projectRef);
    if (!projectSnap.exists()) throw new Error('Project not found.');
    const projectData = projectSnap.data();
    if (projectData.status === 'archived') {
      throw new Error('Archived projects are immutable and cannot be reconciled.');
    }
    const coordinatorUids = getProjectCoordinatorUids(projectData);
    const [tasksSnap, submissionsSnap] = await Promise.all([
      getDocs(query(collection(db, COLLECTIONS.TASKS), where('projectId', '==', payload.projectId))),
      getDocs(query(collection(db, COLLECTIONS.TASK_SUBMISSIONS), where('projectId', '==', payload.projectId))),
    ]);
    const tasksToUpdate = tasksSnap.docs.filter((taskDoc) =>
      taskCoordinatorProjectionNeedsUpdate(taskDoc.data(), coordinatorUids),
    );
    const submissionsToUpdate = submissionsSnap.docs.filter((submissionDoc) =>
      taskCoordinatorProjectionNeedsUpdate(submissionDoc.data(), coordinatorUids),
    );

    if (
      JSON.stringify(coordinatorUids) !== JSON.stringify(payload.expectedCoordinatorUids) ||
      tasksSnap.size !== payload.expectedTaskCount ||
      tasksToUpdate.length !== payload.expectedUpdateCount ||
      submissionsSnap.size !== payload.expectedSubmissionCount ||
      submissionsToUpdate.length !== payload.expectedSubmissionUpdateCount
    ) {
      throw new Error('Project coordinators, tasks, or submissions changed after review. Review the projection again before applying it.');
    }

    const recordsToUpdate = [
      ...tasksToUpdate.map((taskDoc) => taskDoc.ref),
      ...submissionsToUpdate.map((submissionDoc) => submissionDoc.ref),
    ];
    for (let offset = 0; offset < recordsToUpdate.length; offset += PROJECT_COORDINATOR_PROJECTION_BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const recordRef of recordsToUpdate.slice(offset, offset + PROJECT_COORDINATOR_PROJECTION_BATCH_SIZE)) {
        batch.update(recordRef, { projectCoordinatorUids: coordinatorUids });
      }
      await batch.commit();
    }

    const progressOutcome = await syncProjectProgressSummaryTransactional({
      projectId: payload.projectId,
      callerUid: user.uid,
      hasGlobalProjectTaskAccess: true,
    });
    if (!progressOutcome.synced) {
      throw new Error(
        `Coordinator access was reconciled, but project progress was not refreshed: ${progressOutcome.reason || 'unknown error'}.`,
      );
    }

    if (recordsToUpdate.length > 0) {
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'project.coordinator_projection_reconciled',
        targetType: 'project',
        targetId: payload.projectId,
        details: {
          updatedTaskCount: tasksToUpdate.length,
          updatedSubmissionProjectionCount: submissionsToUpdate.length,
          coordinatorCount: coordinatorUids.length,
        },
      });
    }

    return {
      updatedTaskCount: tasksToUpdate.length,
      updatedSubmissionProjectionCount: submissionsToUpdate.length,
      totalTaskCount: tasksSnap.size,
      totalSubmissionCount: submissionsSnap.size,
      progressSynced: true,
    };
  },

  async toggleProjectObjective(payload: { projectId: string; objectiveIndex: number; expectedObjective?: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await getCallerAuthContextSpark(user.uid);
    const ref = doc(db, COLLECTIONS.PROJECTS, payload.projectId);
    return runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists()) throw new Error('Project not found.');
      const project = snapshot.data() as SocietyProject;
      if (project.status === 'archived') {
        throw new Error('Archived projects cannot be modified.');
      }
      const isCoordinator = Array.isArray(project.coordinatorUids) && project.coordinatorUids.includes(user.uid);
      if (!callerCtx.permissions['projects.manage'] && !isCoordinator) {
        throw new Error('Only Project Coordinators or authorized managers can update objectives.');
      }
      const { objectiveIndex, expectedObjective } = payload;
      if (!Number.isInteger(objectiveIndex) || objectiveIndex < 0 || objectiveIndex >= (project.objectives?.length || 0)) {
        throw new Error('Invalid project objective selected.');
      }
      if (expectedObjective !== undefined && project.objectives[objectiveIndex] !== expectedObjective) {
        throw new Error('The project objectives changed. Select the objective again.');
      }
      const completed = new Set(project.completedObjectiveIndices || []);
      if (!completed.delete(objectiveIndex)) completed.add(objectiveIndex);
      const completedObjectiveIndices = Array.from(completed).sort((a, b) => a - b);
      transaction.update(ref, { completedObjectiveIndices, updatedAt: new Date().toISOString() });
      return { completedObjectiveIndices };
    });
  },
  async initializeDefaultProjectTemplates() {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'projects.manage',
      'Project management permission required to initialize templates.',
    );
    const now = new Date().toISOString();
    const batch = writeBatch(db);
    for (const tpl of BUILTIN_PROJECT_TEMPLATES) {
      batch.set(doc(db, COLLECTIONS.PROJECT_TEMPLATES, tpl.id), {
        ...tpl,
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
    }
    await batch.commit();
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.template_saved',
      targetType: 'project',
      targetId: BUILTIN_PROJECT_TEMPLATES.map((t) => t.id).join(','),
      details: { initializedCount: BUILTIN_PROJECT_TEMPLATES.length },
    });
    return { count: BUILTIN_PROJECT_TEMPLATES.length };
  },

  async saveProjectTemplate(payload: ProjectTemplate) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'projects.manage',
      'Project management permission required to save templates.',
    );
    const id = (payload.id || `ptpl_${Date.now()}`).trim();
    const now = new Date().toISOString();
    await writeBatch(db)
      .set(doc(db, COLLECTIONS.PROJECT_TEMPLATES, id), {
        ...payload,
        id,
        name: payload.name.trim(),
        description: payload.description.trim(),
        createdByUid: payload.createdByUid || user.uid,
        createdAt: payload.createdAt || now,
        updatedAt: now,
      })
      .commit();
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.template_saved',
      targetType: 'project',
      targetId: id,
      details: { name: payload.name, status: payload.status },
    });
    return { templateId: id };
  },

  async createOrUpdateProject(payload: {
    projectId?: string;
    title: string;
    description: string;
    objectives: string[];
    category: string;
    status: ProjectLifecycleStatus;
    startDate: string;
    deadline: string;
    coordinatorUids: string[];
    teams: ProjectTeamAllocation[];
    linkedEventId?: string;
    linkedPublicationId?: string;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeCtx] = await Promise.all([
      getCallerAuthContextSpark(user.uid),
      getActiveSessionContextSpark(),
    ]);
    const ref = payload.projectId
      ? doc(db, COLLECTIONS.PROJECTS, payload.projectId)
      : doc(collection(db, COLLECTIONS.PROJECTS));
    const existing = payload.projectId ? await getDoc(ref) : null;
    const existingData = existing?.exists() ? existing.data() : null;
    if (existingData?.status === 'archived') {
      throw new Error('Archived projects are permanently frozen and cannot be modified.');
    }
    const isAssignedCoordinator = Boolean(
      existingData &&
        Array.isArray(existingData.coordinatorUids) &&
        (existingData.coordinatorUids as string[]).includes(user.uid),
    );
    const hasGlobalManage = Boolean(callerCtx.permissions['projects.manage']);
    if (!hasGlobalManage && (!existingData || !isAssignedCoordinator)) {
      throw new Error('Project management permission or assigned Coordinator access is required.');
    }
    if (!payload.title.trim()) {
      throw new Error('Project title is required.');
    }
    if (payload.status === 'archived' || (payload.status === 'completed' && (!hasGlobalManage || existingData?.status !== 'completed'))) {
      throw new Error('Use the final completion or archival action to change a project to that status.');
    }

    const effectiveCoordinatorUids = hasGlobalManage
      ? Array.from(new Set((payload.coordinatorUids || [user.uid]).filter(Boolean)))
      : (existingData!.coordinatorUids as string[]);
    const cleanTeams: ProjectTeamAllocation[] = (payload.teams || []).map((t) => {
      const leaderUid = t.leaderUid?.trim() || t.memberUids?.[0] || user.uid;
      return {
        teamId: t.teamId || `pteam_${Math.random().toString(36).slice(2, 8)}`,
        teamName: t.teamName.trim(),
        roleDescription: t.roleDescription?.trim() || '',
        leaderUid,
        memberUids: Array.from(new Set([leaderUid, ...(t.memberUids || []).filter(Boolean)])),
      };
    });
    if (cleanTeams.length === 0) {
      throw new Error('A project must retain at least one team.');
    }
    if (cleanTeams.some((team) => !team.teamName || !team.leaderUid)) {
      throw new Error('Every project team needs a name and a designated leader.');
    }
    if (new Set(cleanTeams.map((team) => team.teamId)).size !== cleanTeams.length) {
      throw new Error('Project team identifiers must be unique.');
    }
    const { leaderUids, participantMemberUids } = deriveProjectParticipantLists(
      effectiveCoordinatorUids,
      cleanTeams,
    );
    const now = new Date().toISOString();
    const objectives = payload.objectives.map((objective) => objective.trim()).filter(Boolean);

    if (!existingData) {
      const batch = writeBatch(db);
      batch.set(ref, {
        id: ref.id,
        title: payload.title.trim(),
        description: payload.description.trim(),
        objectives,
        completedObjectiveIndices: [],
        category: payload.category.trim() || 'Operations',
        status: payload.status || 'draft',
        startDate: new Date(payload.startDate).toISOString(),
        deadline: new Date(payload.deadline).toISOString(),
        coordinatorUids: effectiveCoordinatorUids,
        teams: cleanTeams,
        leaderUids,
        participantMemberUids,
        progressSummary: buildProjectAggregateSummary({ teams: cleanTeams }, [], now),
        ...(payload.linkedEventId ? { linkedEventId: payload.linkedEventId } : {}),
        ...(payload.linkedPublicationId ? { linkedPublicationId: payload.linkedPublicationId } : {}),
        ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
        ...(activeCtx.sessionLabel ? { sessionLabel: activeCtx.sessionLabel } : {}),
        ...(activeCtx.configVersionId ? { configVersionId: activeCtx.configVersionId } : {}),
        ...(activeCtx.configVersionNumber ? { configVersionNumber: activeCtx.configVersionNumber } : {}),
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
      await batch.commit();
    } else {
      const updateFields: Record<string, unknown> = {
        title: payload.title.trim(),
        description: payload.description.trim(),
        objectives,
        category: payload.category.trim() || 'Operations',
        status: payload.status,
        startDate: new Date(payload.startDate).toISOString(),
        deadline: new Date(payload.deadline).toISOString(),
        teams: cleanTeams,
        ...(payload.linkedEventId !== undefined ? { linkedEventId: payload.linkedEventId } : {}),
        ...(payload.linkedPublicationId !== undefined ? { linkedPublicationId: payload.linkedPublicationId } : {}),
        updatedAt: now,
      };
      const originalTeams = Array.isArray(existingData.teams)
        ? existingData.teams as ProjectTeamAllocation[]
        : [];
      const originalCoordinatorUids = Array.isArray(existingData.coordinatorUids)
        ? existingData.coordinatorUids.filter((uid): uid is string => typeof uid === 'string')
        : [];
      const requestedCoordinatorChange =
        hasGlobalManage &&
        JSON.stringify(originalCoordinatorUids) !== JSON.stringify(effectiveCoordinatorUids);
      const requestedTeamRosterChange =
        projectTeamRosterSignature(originalTeams) !== projectTeamRosterSignature(cleanTeams);
      const requestedRosterChange = requestedCoordinatorChange || requestedTeamRosterChange;
      const projectTasksBeforeUpdate = requestedRosterChange
        ? await getDocs(
            hasGlobalManage
              ? query(collection(db, COLLECTIONS.TASKS), where('projectId', '==', ref.id))
              : query(
                  collection(db, COLLECTIONS.TASKS),
                  where('projectId', '==', ref.id),
                  where('projectCoordinatorUids', 'array-contains', user.uid),
                ),
          )
        : null;
      const submissionsBeforeUpdate = requestedCoordinatorChange
        ? await getDocs(
            query(collection(db, COLLECTIONS.TASK_SUBMISSIONS), where('projectId', '==', ref.id)),
          )
        : null;
      if (
        (projectTasksBeforeUpdate?.size || 0) +
          (submissionsBeforeUpdate?.size || 0) +
          1 >
        500
      ) {
        throw new Error('This roster change exceeds the 500-record atomic update limit. Keep the current roster and request a migration plan.');
      }
      if ((submissionsBeforeUpdate?.size || 0) > 15) {
          throw new Error('Coordinator access cannot be changed atomically for more than 15 existing submissions because of Firestore Rules transaction limits. Preserve the current access and request a migration plan.');
      }

      await runTransaction(db, async (transaction) => {
        const snapshot = await transaction.get(ref);
        if (!snapshot.exists()) throw new Error('Project not found.');
        const current = snapshot.data();
        if (current.status === 'archived') {
          throw new Error('Archived projects are permanently frozen and cannot be modified.');
        }
        if (payload.status === 'completed' && current.status !== 'completed') {
          throw new Error('Use the final completion action to complete this project.');
        }

        const currentCoordinatorUids = Array.isArray(current.coordinatorUids)
          ? current.coordinatorUids.filter((uid): uid is string => typeof uid === 'string')
          : [];
        if (!hasGlobalManage && !currentCoordinatorUids.includes(user.uid)) {
          throw new Error('Project Coordinator access changed. Reload the project before saving.');
        }
        const currentTeams = Array.isArray(current.teams)
          ? current.teams as ProjectTeamAllocation[]
          : [];
        if (
          projectTeamRosterSignature(currentTeams) !== projectTeamRosterSignature(originalTeams) ||
          JSON.stringify(currentCoordinatorUids) !== JSON.stringify(originalCoordinatorUids)
        ) {
          throw new Error('Project membership changed while this form was open. Reload before saving roster changes.');
        }
        const coordinatorsChanged =
          hasGlobalManage &&
          JSON.stringify(currentCoordinatorUids) !== JSON.stringify(effectiveCoordinatorUids);
        if (coordinatorsChanged && callerCtx.role !== 'super_admin') {
          throw new Error('Only an active Super Admin may change project Coordinator access.');
        }
        const teamRosterChanged =
          projectTeamRosterSignature(currentTeams) !== projectTeamRosterSignature(cleanTeams);
        const rosterChanged = coordinatorsChanged || teamRosterChanged;
        const nextCoordinatorUids = hasGlobalManage ? effectiveCoordinatorUids : currentCoordinatorUids;
        const previousParticipants = deriveProjectParticipantLists(
          currentCoordinatorUids,
          currentTeams,
        ).participantMemberUids;
        const nextLists = deriveProjectParticipantLists(nextCoordinatorUids, cleanTeams);

        if (rosterChanged) {
          if (!projectTasksBeforeUpdate) {
            throw new Error('Project task review is unavailable. Reload the project and try again.');
          }
          const taskSnapshots = await Promise.all(
            projectTasksBeforeUpdate.docs.map((taskDoc) => transaction.get(taskDoc.ref)),
          );
          if (taskSnapshots.some((task) => !task.exists())) {
            throw new Error('Project tasks changed while this form was open. Reload before saving roster changes.');
          }

          if (!hasGlobalManage) {
            const progressSummary = current.progressSummary as { totalTasks?: unknown } | undefined;
            const previousTaskCount = Number(progressSummary?.totalTasks);
            if (!Number.isFinite(previousTaskCount) || projectTasksBeforeUpdate.size !== previousTaskCount) {
              throw new Error('Task access projections are incomplete. Ask a Super Admin to reconcile this project before changing its roster.');
            }
          }

          const previousParticipantSet = new Set(previousParticipants);
          const nextParticipantSet = new Set(nextLists.participantMemberUids);
          const removedParticipants = new Set(
            previousParticipants.filter((uid) => !nextParticipantSet.has(uid)),
          );
          for (const taskSnapshot of taskSnapshots) {
            const task = { id: taskSnapshot.id, ...(taskSnapshot.data() || {}) } as SocietyTask;
            if (isTaskFullyApproved(task)) continue;

            const oldTeam = currentTeams.find((team) =>
              task.teamId
                ? team.teamId === task.teamId
                : Boolean(task.teamName && team.teamName === task.teamName),
            );
            if ((task.teamId || task.teamName) && !oldTeam) {
              throw new Error('An active project task references an unknown team. Reassign or correct that task before changing the roster.');
            }
            if (oldTeam && !cleanTeams.some((team) => team.teamId === oldTeam.teamId)) {
              throw new Error('Move or complete open tasks before removing their team.');
            }

            const taskRoles = [
              ...(Array.isArray(task.assignedTo) ? task.assignedTo : []),
              ...(task.reviewerUids || []),
              ...(task.leaderUid ? [task.leaderUid] : []),
            ];
            if (taskRoles.some((uid) => previousParticipantSet.has(uid) && removedParticipants.has(uid))) {
              throw new Error('Reassign or complete open tasks involving members who are leaving this project before saving roster changes.');
            }
          }

          const addedParticipants = nextLists.participantMemberUids.filter(
            (uid) => !previousParticipantSet.has(uid),
          );
          const addedMemberSnapshots = await Promise.all(
            addedParticipants.map((uid) => transaction.get(doc(db, COLLECTIONS.MEMBERS, uid))),
          );
          if (addedMemberSnapshots.some((member) => !member.exists() || member.data().status !== 'active')) {
            throw new Error('Only active members can be added as project participants.');
          }

          if (coordinatorsChanged) {
            if (!submissionsBeforeUpdate) {
              throw new Error('Project submission review is unavailable. Reload and try again.');
            }
            const submissionSnapshots = await Promise.all(
              submissionsBeforeUpdate.docs.map((submissionDoc) => transaction.get(submissionDoc.ref)),
            );
            if (submissionSnapshots.some((submission) => !submission.exists())) {
              throw new Error('Project submissions changed while this form was open. Reload before saving Coordinator changes.');
            }
            const coordinatorTaskUpdates = taskSnapshots.filter((taskDoc) =>
              taskCoordinatorProjectionNeedsUpdate(taskDoc.data() || {}, nextCoordinatorUids),
            );
            const coordinatorSubmissionUpdates = submissionSnapshots.filter((submissionDoc) =>
              taskCoordinatorProjectionNeedsUpdate(submissionDoc.data() || {}, nextCoordinatorUids),
            );
            if (coordinatorTaskUpdates.length + coordinatorSubmissionUpdates.length + 1 > 500) {
              throw new Error('Coordinator access cannot be changed atomically because this project exceeds the 500-record transaction limit. Preserve the current access and request a migration plan.');
            }
            for (const taskDoc of coordinatorTaskUpdates) {
              transaction.update(taskDoc.ref, { projectCoordinatorUids: nextCoordinatorUids });
            }
            for (const submissionDoc of coordinatorSubmissionUpdates) {
              transaction.update(submissionDoc.ref, { projectCoordinatorUids: nextCoordinatorUids });
            }
          }
        }

        transaction.update(ref, {
          ...updateFields,
          ...(hasGlobalManage ? { coordinatorUids: nextCoordinatorUids } : {}),
          leaderUids: nextLists.leaderUids,
          participantMemberUids: nextLists.participantMemberUids,
          completedObjectiveIndices: remapCompletedObjectiveIndices(
            Array.isArray(current.objectives) ? current.objectives : [],
            objectives,
            Array.isArray(current.completedObjectiveIndices) ? current.completedObjectiveIndices : [],
          ),
        });
      });
    }

    const followUps = collectSaveWarnings(ref.id);
    if (existingData) {
      await followUps.run('projectProgress', () => syncProjectProgressSummary(ref.id));
    }
    await followUps.run('audit', () => writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: !existingData
        ? 'project.created'
        : hasGlobalManage
          ? 'project.updated'
          : 'project.coordinator_updated',
      targetType: 'project',
      targetId: ref.id,
      details: { title: payload.title, status: payload.status, teamCount: cleanTeams.length },
    }, { throwOnFailure: true }));
    const prevStatus = existingData ? String(existingData.status || '') : '';
    const prevParticipants = new Set<string>(
      Array.isArray(existingData?.participantMemberUids)
        ? (existingData!.participantMemberUids as string[])
        : existingData
          ? deriveProjectParticipantLists(
              Array.isArray(existingData.coordinatorUids) ? existingData.coordinatorUids : [],
              Array.isArray(existingData.teams) ? existingData.teams : [],
            ).participantMemberUids
          : [],
    );
    const newlyJoined = participantMemberUids.filter((u) => !prevParticipants.has(u));
    if (newlyJoined.length > 0 && hasGlobalManage) {
      await followUps.run('notifications', () => dispatchInAppNotifications({
        recipientUids: newlyJoined,
        type: 'project_team_assigned',
        category: 'projects',
        priority: 'high',
        actorUid: user.uid,
        sourceType: 'project',
        sourceId: ref.id,
        dedupeKey: `proj_join_${ref.id}_${now}`,
        excludeUid: user.uid,
        title: !existingData ? `Added to Project: ${payload.title}` : `Assigned to Project Team: ${payload.title}`,
        body: `You are now listed in "${payload.title}" (${cleanTeams.length} team(s)).`,
        actionRoute: `/projects/${ref.id}`,
      }));
    }
    if (existingData && prevStatus !== payload.status && hasGlobalManage) {
      await followUps.run('notifications', () => dispatchInAppNotifications({
        recipientUids: participantMemberUids,
        type: 'project_status_changed',
        category: 'projects',
        priority: 'normal',
        actorUid: user.uid,
        sourceType: 'project',
        sourceId: ref.id,
        dedupeKey: `proj_stat_${ref.id}_${now}`,
        excludeUid: user.uid,
        title: `Project Status Updated: ${payload.title}`,
        body: `Lifecycle moved from ${prevStatus.replace(/_/g, ' ')} to ${payload.status.replace(/_/g, ' ')}.`,
        actionRoute: `/projects/${ref.id}`,
      }));
    }
    return { projectId: ref.id, warnings: followUps.warnings };
  },

  async launchProjectFromTemplate(payload: {
    templateId: string;
    title: string;
    description?: string;
    startDate: string;
    deadline: string;
    coordinatorUids: string[];
    teamAssignments: Array<{
      blueprintKey: string;
      teamName: string;
      leaderUid: string;
      memberUids: string[];
      existingTeamId?: string;
    }>;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeCtx, tplSnap, wfSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'projects.manage', 'Project management permission required.'),
      getActiveSessionContextSpark(),
      getDoc(doc(db, COLLECTIONS.PROJECT_TEMPLATES, payload.templateId)).catch(() => null),
      getDocs(collection(db, COLLECTIONS.WORKFLOW_TEMPLATES)).catch(() => null),
    ]);

    const tpl =
      (tplSnap && tplSnap.exists() ? (tplSnap.data() as ProjectTemplate) : null) ||
      BUILTIN_PROJECT_TEMPLATES.find((t) => t.id === payload.templateId);
    if (!tpl) {
      throw new Error('Selected project template was not found.');
    }

    const wfById = new Map<string, WorkflowTemplate>();
    wfSnap?.docs.forEach((d) => wfById.set(d.id, { id: d.id, ...(d.data() as Omit<WorkflowTemplate, 'id'>) }));

    const now = new Date().toISOString();
    const startMs = new Date(payload.startDate).getTime() || Date.now();
    const projectRef = doc(collection(db, COLLECTIONS.PROJECTS));
    const coordinatorUids = Array.from(new Set((payload.coordinatorUids || [user.uid]).filter(Boolean)));

    const teamKeyToAlloc = new Map<string, ProjectTeamAllocation>();
    const teams: ProjectTeamAllocation[] = tpl.teamBlueprints.map((tb) => {
      const provided = payload.teamAssignments.find((a) => a.blueprintKey === tb.key);
      const leaderUid = provided?.leaderUid || coordinatorUids[0] || user.uid;
      const alloc: ProjectTeamAllocation = {
        teamId: provided?.existingTeamId || `pteam_${tb.key}`,
        teamName: provided?.teamName || tb.name,
        roleDescription: tb.roleDescription,
        leaderUid,
        memberUids: Array.from(new Set([leaderUid, ...(provided?.memberUids || [])].filter(Boolean))),
      };
      teamKeyToAlloc.set(tb.key, alloc);
      return alloc;
    });
    const { leaderUids, participantMemberUids } = deriveProjectParticipantLists(coordinatorUids, teams);

    const batch = writeBatch(db);
    const milestoneKeyToId = new Map<string, string>();
    for (const mb of tpl.milestoneBlueprints) {
      milestoneKeyToId.set(mb.key, doc(collection(db, COLLECTIONS.PROJECT_MILESTONES)).id);
    }
    for (const mb of tpl.milestoneBlueprints) {
      const mId = milestoneKeyToId.get(mb.key)!;
      batch.set(doc(db, COLLECTIONS.PROJECT_MILESTONES, mId), {
        id: mId,
        projectId: projectRef.id,
        title: mb.title,
        description: mb.description || '',
        sortOrder: mb.sortOrder,
        startDate: new Date(startMs + mb.offsetStartDays * 86_400_000).toISOString(),
        dueDate: new Date(startMs + mb.offsetDueDays * 86_400_000).toISOString(),
        status: mb.dependsOnMilestoneKeys.length === 0 ? 'in_progress' : 'planned',
        teamIds: mb.teamKeys.map((k) => teamKeyToAlloc.get(k)?.teamId || k),
        dependsOnMilestoneIds: mb.dependsOnMilestoneKeys.map((k) => milestoneKeyToId.get(k)!).filter(Boolean),
        ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
        createdAt: now,
        updatedAt: now,
      });
    }

    const taskKeyToId = new Map<string, string>();
    for (const tb of tpl.taskBlueprints) {
      taskKeyToId.set(tb.key, doc(collection(db, COLLECTIONS.TASKS)).id);
    }
    const createdTaskModels: SocietyTask[] = [];
    for (const tb of tpl.taskBlueprints) {
      const tId = taskKeyToId.get(tb.key)!;
      const alloc = teamKeyToAlloc.get(tb.teamKey);
      const assignedTo = alloc ? alloc.memberUids : [user.uid];
      const leaderUid = alloc ? alloc.leaderUid : user.uid;
      const wfTpl = tb.workflowTemplateId ? wfById.get(tb.workflowTemplateId) : undefined;
      const wfVerId = wfTpl?.latestPublishedVersionId;
      const wfSnapshot: WorkflowTemplateDefinition | undefined = wfTpl?.latestPublishedDefinition;
      const initStage = wfSnapshot ? getInitialStage(wfSnapshot) : null;

      const assigneeStates: Record<string, unknown> = {};
      for (const aUid of assignedTo) {
        assigneeStates[aUid] = {
          uid: aUid,
          status: 'assigned',
          ...(initStage ? { currentStageId: initStage.id, currentStageLabel: initStage.label } : {}),
          updatedAt: now,
          creditsAwarded: 0,
          history: [
            {
              status: 'assigned',
              actorUid: user.uid,
              note: `Initialized via template "${tpl.name}"`,
              timestamp: now,
            },
          ],
        };
      }

      const taskDocPayload = {
        title: tb.title,
        description: tb.description,
        instructions: tb.instructions || '',
        eventId: '',
        projectId: projectRef.id,
        projectCoordinatorUids: coordinatorUids,
        milestoneId: milestoneKeyToId.get(tb.milestoneKey) || '',
        dependsOnTaskIds: tb.dependsOnTaskKeys.map((k) => taskKeyToId.get(k)!).filter(Boolean),
        isRequiredForCompletion: tb.isRequiredForCompletion,
        subtasks: tb.subtasks.slice(0, 25).map((label, idx) => ({
          id: `sub_${idx + 1}`,
          title: label,
          completed: false,
        })),
        teamId: alloc?.teamId || '',
        teamName: alloc?.teamName || '',
        leaderUid,
        assignedTo,
        priority: tb.priority,
        deadline: new Date(startMs + tb.offsetDueDays * 86_400_000).toISOString(),
        creditValue: tb.defaultCredits,
        attachments: [],
        assigneeStates,
        ...(wfVerId && wfSnapshot
          ? {
            workflowTemplateId: wfTpl!.id,
            workflowTemplateName: wfTpl!.name,
            workflowVersionId: wfVerId,
            workflowVersionNumber: wfTpl!.latestVersionNumber,
            workflowSnapshot: wfSnapshot,
          }
          : {}),
        ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
        ...(activeCtx.sessionLabel ? { sessionLabel: activeCtx.sessionLabel } : {}),
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      };
      batch.set(doc(db, COLLECTIONS.TASKS, tId), taskDocPayload);
      createdTaskModels.push({ id: tId, ...(taskDocPayload as Omit<SocietyTask, 'id'>) });
    }

    batch.set(projectRef, {
      id: projectRef.id,
      title: payload.title.trim(),
      description: (payload.description || tpl.description).trim(),
      objectives: tpl.objectives,
      completedObjectiveIndices: [],
      category: tpl.category,
      status: 'active' as ProjectLifecycleStatus,
      startDate: new Date(startMs).toISOString(),
      deadline: new Date(payload.deadline).toISOString(),
      coordinatorUids,
      teams,
      leaderUids,
      participantMemberUids,
      progressSummary: buildProjectAggregateSummary({ teams }, createdTaskModels, now),
      templateId: tpl.id,
      ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
      ...(activeCtx.sessionLabel ? { sessionLabel: activeCtx.sessionLabel } : {}),
      ...(activeCtx.configVersionId ? { configVersionId: activeCtx.configVersionId } : {}),
      ...(activeCtx.configVersionNumber ? { configVersionNumber: activeCtx.configVersionNumber } : {}),
      createdByUid: user.uid,
      createdAt: now,
      updatedAt: now,
    });

    await batch.commit();
    const followUps = collectSaveWarnings(projectRef.id);
    await followUps.run('audit', () => writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.created',
      targetType: 'project',
      targetId: projectRef.id,
      details: { title: payload.title, templateId: tpl.id, taskCount: tpl.taskBlueprints.length },
    }, { throwOnFailure: true }));
    return { projectId: projectRef.id, warnings: followUps.warnings };
  },

  async saveProjectMilestone(payload: {
    milestoneId?: string;
    projectId: string;
    title: string;
    description?: string;
    sortOrder: number;
    startDate?: string;
    dueDate: string;
    status: ProjectMilestoneStatus;
    teamIds: string[];
    dependsOnMilestoneIds: string[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, pSnap] = await Promise.all([
      getCallerAuthContextSpark(user.uid),
      getDoc(doc(db, COLLECTIONS.PROJECTS, payload.projectId)),
    ]);
    if (!pSnap.exists()) throw new Error('Project not found.');
    const pData = pSnap.data();
    if (pData.status === 'archived') throw new Error('Archived projects cannot be modified.');
    const isCoord =
      Array.isArray(pData.coordinatorUids) && (pData.coordinatorUids as string[]).includes(user.uid);
    if (!callerCtx.permissions['projects.manage'] && !isCoord) {
      throw new Error('Only Project Coordinators or authorized managers can save milestones.');
    }

    const ref = payload.milestoneId
      ? doc(db, COLLECTIONS.PROJECT_MILESTONES, payload.milestoneId)
      : doc(collection(db, COLLECTIONS.PROJECT_MILESTONES));
    if (payload.dependsOnMilestoneIds.includes(ref.id)) {
      throw new Error('A milestone cannot depend on itself.');
    }
    const existing = payload.milestoneId ? await getDoc(ref) : null;
    const now = new Date().toISOString();
    const batch = writeBatch(db);
    batch.set(ref, {
      id: ref.id,
      projectId: payload.projectId,
      title: payload.title.trim(),
      description: payload.description?.trim() || '',
      sortOrder: Number(payload.sortOrder || 1),
      ...(payload.startDate ? { startDate: new Date(payload.startDate).toISOString() } : {}),
      dueDate: new Date(payload.dueDate).toISOString(),
      status: payload.status,
      teamIds: Array.from(new Set(payload.teamIds.filter(Boolean))),
      dependsOnMilestoneIds: Array.from(new Set(payload.dependsOnMilestoneIds.filter(Boolean))),
      ...(pData.sessionId ? { sessionId: String(pData.sessionId) } : {}),
      createdAt: existing?.exists() ? existing.data().createdAt : now,
      updatedAt: now,
    });
    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.milestone_updated',
      targetType: 'project',
      targetId: payload.projectId,
      details: { milestoneId: ref.id, title: payload.title, status: payload.status },
    });
    if (payload.status === 'completed' && existing?.data()?.status !== 'completed') {
      const recipients = Array.from(
        new Set([
          ...((pData.coordinatorUids as string[]) || []),
          ...((pData.leaderUids as string[]) || []),
        ]),
      ).filter((u) => u && u !== user.uid);
      if (recipients.length > 0 && (callerCtx.role === 'super_admin' || callerCtx.role === 'secretary' || callerCtx.permissions['projects.manage'])) {
        await dispatchInAppNotifications({
          recipientUids: recipients,
          type: 'project_milestone_completed',
          category: 'projects',
          priority: 'normal',
          actorUid: user.uid,
          sourceType: 'project',
          sourceId: payload.projectId,
          dedupeKey: `ms_done_${ref.id}`,
          excludeUid: user.uid,
          title: `Milestone Completed: ${payload.title}`,
          body: `Milestone marked completed in "${String(pData.title || 'Project')}".`,
          actionRoute: `/projects/${payload.projectId}`,
        }).catch(() => {});
      }
    }
    return { milestoneId: ref.id };
  },

  async postProjectUpdate(payload: {
    projectId: string;
    kind: ProjectUpdateKind;
    visibility: ProjectUpdateVisibility;
    teamId?: string;
    teamName?: string;
    title?: string;
    body: string;
    mentionedUids?: string[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap, pSnap] = await Promise.all([
      getCallerAuthContextSpark(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getDoc(doc(db, COLLECTIONS.PROJECTS, payload.projectId)),
    ]);
    if (!pSnap.exists()) throw new Error('Project not found.');
    const pData = pSnap.data();
    if (pData.status === 'archived') throw new Error('Archived project discussions are locked read-only.');
    if (!payload.body.trim()) throw new Error('Update message body is required.');

    const eligibleSet =
      payload.visibility === 'coordinators_and_leaders'
        ? new Set<string>([
          ...((pData.coordinatorUids as string[]) || []),
          ...((pData.leaderUids as string[]) || []),
        ])
        : new Set<string>([
          ...((pData.coordinatorUids as string[]) || []),
          ...((pData.participantMemberUids as string[]) || []),
        ]);

    const cleanMentionedUids = Array.from(
      new Set((payload.mentionedUids || []).filter((uid) => uid && uid !== user.uid && eligibleSet.has(uid))),
    ).slice(0, 15);

    const ref = doc(collection(db, COLLECTIONS.PROJECT_UPDATES));
    const now = new Date().toISOString();
    const mData = memberSnap.exists() ? memberSnap.data() : {};
    const authorName = String(mData.name || user.email || 'Member');
    const batch = writeBatch(db);
    batch.set(ref, {
      id: ref.id,
      projectId: payload.projectId,
      kind: payload.kind,
      visibility: payload.visibility,
      ...(payload.teamId ? { teamId: payload.teamId } : {}),
      ...(payload.teamName ? { teamName: payload.teamName } : {}),
      ...(payload.title?.trim() ? { title: payload.title.trim() } : {}),
      body: payload.body.trim(),
      ...(cleanMentionedUids.length > 0 ? { mentionedUids: cleanMentionedUids } : {}),
      authorUid: user.uid,
      authorName,
      ...(mData.designation ? { authorDesignation: String(mData.designation) } : {}),
      createdAt: now,
    });
    await batch.commit();

    if (cleanMentionedUids.length > 0) {
      await dispatchInAppNotifications({
        recipientUids: cleanMentionedUids,
        type: 'mention',
        category: 'mentions',
        priority: 'high',
        actorUid: user.uid,
        actorName: authorName,
        sourceType: 'project',
        sourceId: payload.projectId,
        dedupeKey: `mention_${ref.id}`,
        excludeUid: user.uid,
        title: `${authorName} mentioned you in ${String(pData.title || 'Project')}`,
        body: payload.body.trim().slice(0, 140),
        actionRoute: `/projects/${payload.projectId}`,
      }).catch(() => {});
    }

    if (payload.kind === 'blocker') {
      const blockerTargets = Array.from(
        new Set([
          ...((pData.coordinatorUids as string[]) || []),
          ...((pData.leaderUids as string[]) || []),
        ]),
      ).filter((u) => u && u !== user.uid && !cleanMentionedUids.includes(u));
      if (blockerTargets.length > 0) {
        await dispatchInAppNotifications({
          recipientUids: blockerTargets,
          type: 'project_blocker',
          category: 'projects',
          priority: 'urgent',
          actorUid: user.uid,
          actorName: authorName,
          sourceType: 'project',
          sourceId: payload.projectId,
          dedupeKey: `blocker_${ref.id}`,
          excludeUid: user.uid,
          title: `Blocker Reported: ${String(pData.title || 'Project')}`,
          body: `${authorName}: ${payload.body.trim().slice(0, 130)}`,
          actionRoute: `/projects/${payload.projectId}`,
        }).catch(() => {});
      }
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.update_posted',
      targetType: 'project',
      targetId: payload.projectId,
      details: {
        kind: payload.kind,
        visibility: payload.visibility,
        mentionCount: cleanMentionedUids.length,
      },
    }).catch(() => {});
    return { updateId: ref.id };
  },

  async editProjectUpdate(payload: {
    updateId: string;
    body: string;
    mentionedUids?: string[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const updRef = doc(db, COLLECTIONS.PROJECT_UPDATES, payload.updateId);
    const [updSnap, memberSnap] = await Promise.all([
      getDoc(updRef),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (!updSnap.exists()) throw new Error('Discussion update not found.');
    const uData = updSnap.data();
    if (String(uData.authorUid || '') !== user.uid) {
      throw new Error('Only the original author can edit this discussion comment.');
    }
    const projectId = String(uData.projectId || '');
    const pSnap = await getDoc(doc(db, COLLECTIONS.PROJECTS, projectId));
    if (!pSnap.exists()) throw new Error('Project not found.');
    const pData = pSnap.data();
    if (pData.status === 'archived') throw new Error('Archived project discussions cannot be edited.');
    const trimmedBody = payload.body.trim();
    if (!trimmedBody) throw new Error('Comment body cannot be empty.');

    const eligibleSet =
      uData.visibility === 'coordinators_and_leaders'
        ? new Set<string>([
          ...((pData.coordinatorUids as string[]) || []),
          ...((pData.leaderUids as string[]) || []),
        ])
        : new Set<string>([
          ...((pData.coordinatorUids as string[]) || []),
          ...((pData.participantMemberUids as string[]) || []),
        ]);
    const previousMentions = Array.isArray(uData.mentionedUids) ? (uData.mentionedUids as string[]) : [];
    const nextMentions = Array.from(
      new Set((payload.mentionedUids || []).filter((uid) => uid && uid !== user.uid && eligibleSet.has(uid))),
    ).slice(0, 15);
    const newlyMentioned = diffNewMentionUids(previousMentions, nextMentions);
    const now = new Date().toISOString();

    await updateDoc(updRef, {
      body: trimmedBody,
      mentionedUids: nextMentions,
      editedAt: now,
    });

    if (newlyMentioned.length > 0) {
      const authorName = memberSnap.exists() ? String(memberSnap.data().name || 'Member') : user.email || 'Member';
      await dispatchInAppNotifications({
        recipientUids: newlyMentioned,
        type: 'mention',
        category: 'mentions',
        priority: 'high',
        actorUid: user.uid,
        actorName: authorName,
        sourceType: 'project',
        sourceId: projectId,
        dedupeKey: `mention_${payload.updateId}`,
        excludeUid: user.uid,
        title: `${authorName} mentioned you in ${String(pData.title || 'Project')}`,
        body: trimmedBody.slice(0, 140),
        actionRoute: `/projects/${projectId}`,
      }).catch(() => {});
    }
    return { success: true, newlyMentionedCount: newlyMentioned.length };
  },

  async toggleTaskSubtask(payload: { taskId: string; subtaskId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const taskRef = doc(db, COLLECTIONS.TASKS, payload.taskId);
    const snap = await getDoc(taskRef);
    if (!snap.exists()) throw new Error('Task not found.');
    const data = snap.data();
    const current: TaskSubtaskItem[] = Array.isArray(data.subtasks) ? (data.subtasks as TaskSubtaskItem[]) : [];
    const now = new Date().toISOString();
    const next = current.map((s) =>
      s.id === payload.subtaskId
        ? {
          ...s,
          completed: !s.completed,
          completedByUid: !s.completed ? user.uid : undefined,
          completedAt: !s.completed ? now : undefined,
        }
        : s,
    );
    const clean = next.map((item) => {
      const copy: Record<string, unknown> = {
        id: item.id,
        title: item.title,
        completed: item.completed,
      };
      if (item.assignedUid) copy.assignedUid = item.assignedUid;
      if (item.completedByUid) copy.completedByUid = item.completedByUid;
      if (item.completedAt) copy.completedAt = item.completedAt;
      return copy;
    });
    await updateDoc(taskRef, { subtasks: clean, updatedAt: now });
    return { success: true };
  },

  async moveProjectTaskKanbanStage(payload: {
    task: SocietyTask;
    siblingTasks: SocietyTask[];
    targetStatus: TaskWorkflowStatus;
    callerUid: string;
    note?: string;
    submissionId?: string;
  }) {
    const { task, siblingTasks, targetStatus, callerUid, note } = payload;
    // Dependency safety guard before advancing into work or submission
    if (targetStatus === 'in_progress' || targetStatus === 'submitted') {
      const deps = task.dependsOnTaskIds || [];
      if (deps.length > 0) {
        const byId = new Map(siblingTasks.map((t) => [t.id, t]));
        const unmet = deps.filter((id) => {
          const p = byId.get(id);
          return p && p.taskCompleted !== true && !Object.values(p.assigneeStates || {}).every((s) => s.status === 'approved');
        });
        if (unmet.length > 0) {
          throw new Error('Cannot advance blocked task until prerequisite tasks are approved.');
        }
      }
    }

    if (targetStatus === 'assigned' || targetStatus === 'in_progress') {
      if (!task.assignedTo.includes(callerUid)) {
        throw new Error('Only an assigned member may move their task to In Progress or Assigned.');
      }
      return sparkBackendApi.updateOwnTaskStatus({
        taskId: task.id,
        status: targetStatus,
        note: note || `Kanban move to ${targetStatus}`,
      });
    }

    if (
      targetStatus === 'under_review' ||
      targetStatus === 'revision_required' ||
      targetStatus === 'rejected' ||
      targetStatus === 'approved'
    ) {
      if (!payload.submissionId) {
        throw new Error('Select a member submission in Submissions & Reviews to complete reviewer transitions cleanly.');
      }
      return sparkBackendApi.reviewTaskSubmission({
        submissionId: payload.submissionId,
        decision: targetStatus,
        reviewNotes: note || `Moved via Kanban to ${targetStatus.replace('_', ' ')}`,
      });
    }

    throw new Error('Use Submit Completed Work to submit deliverable evidence against workflow requirements.');
  },

  async approveAndCompleteProject(payload: {
    projectId: string;
    notes: string;
    allowPartialOverride?: boolean;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, memberSnap, pSnap, tasksSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'projects.manage', 'Only authorized managers may approve project completion.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getDoc(doc(db, COLLECTIONS.PROJECTS, payload.projectId)),
      getDocs(query(collection(db, COLLECTIONS.TASKS), where('projectId', '==', payload.projectId))),
    ]);
    if (!pSnap.exists()) throw new Error('Project not found.');
    const project = { id: pSnap.id, ...(pSnap.data() as Omit<SocietyProject, 'id'>) };
    if (project.status === 'archived') throw new Error('Project is already archived.');

    const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SocietyTask, 'id'>) }));
    const report = computeProjectProgress(project, tasks, []);
    if (
      report.requiredTasks.length > 0 &&
      report.overallPercent < 100 &&
      !(payload.allowPartialOverride && callerCtx.role === 'super_admin')
    ) {
      throw new Error(
        `Project completion requires 100% of required tasks to be approved (${report.completedRequiredTasks.length}/${report.requiredTasks.length} completed).`,
      );
    }

    const now = new Date().toISOString();
    const approverName = memberSnap.exists() ? String(memberSnap.data().name) : user.email || 'Approver';
    await updateDoc(doc(db, COLLECTIONS.PROJECTS, payload.projectId), {
      status: 'completed',
      finalApproval: {
        approvedByUid: user.uid,
        approvedByName: approverName,
        approvedAt: now,
        notes: payload.notes.trim() || 'Final deliverables reviewed and approved.',
      },
      completedAt: now,
      updatedAt: now,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.completed',
      targetType: 'project',
      targetId: payload.projectId,
      details: {
        title: project.title,
        overallPercent: report.overallPercent,
      },
    });
    const participantRecipients = Array.from(
      new Set([...(project.coordinatorUids || []), ...(project.participantMemberUids || [])]),
    ).filter((u) => u && u !== user.uid);
    if (participantRecipients.length > 0) {
      await dispatchInAppNotifications({
        recipientUids: participantRecipients,
        type: 'project_completed',
        category: 'projects',
        priority: 'high',
        actorUid: user.uid,
        sourceType: 'project',
        sourceId: payload.projectId,
        dedupeKey: `proj_done_${payload.projectId}`,
        excludeUid: user.uid,
        title: `Project Completed: ${project.title}`,
        body: `Final deliverables approved (${report.overallPercent}% completion).`,
        actionRoute: `/projects/${payload.projectId}`,
      }).catch(() => {});
    }
    return { success: true };
  },

  async archiveProject(payload: { projectId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'projects.manage',
      'Only authorized managers may archive projects.',
    );
    const pRef = doc(db, COLLECTIONS.PROJECTS, payload.projectId);
    const snap = await getDoc(pRef);
    if (!snap.exists()) throw new Error('Project not found.');
    if (snap.data().status === 'archived') throw new Error('Project is already archived.');

    const now = new Date().toISOString();
    await updateDoc(pRef, {
      status: 'archived',
      archivedAt: now,
      archivedByUid: user.uid,
      updatedAt: now,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.archived',
      targetType: 'project',
      targetId: payload.projectId,
      details: { title: String(snap.data().title || payload.projectId) },
    });
    return { success: true };
  },

  /**
   * Duplicates a project cleanly WITHOUT copying historical submissions, member achievement states,
   * final approval signatures, or awarded credits.
   */
  async duplicateProject(payload: {
    sourceProjectId: string;
    newTitle: string;
    startDate: string;
    deadline: string;
    preserveTeamRosters?: boolean;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeCtx, srcSnap, mSnap, tSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'projects.manage', 'Project management permission required to duplicate projects.'),
      getActiveSessionContextSpark(),
      getDoc(doc(db, COLLECTIONS.PROJECTS, payload.sourceProjectId)),
      getDocs(query(collection(db, COLLECTIONS.PROJECT_MILESTONES), where('projectId', '==', payload.sourceProjectId))),
      getDocs(query(collection(db, COLLECTIONS.TASKS), where('projectId', '==', payload.sourceProjectId))),
    ]);
    if (!srcSnap.exists()) throw new Error('Source project not found.');
    const src = srcSnap.data() as SocietyProject;
    const now = new Date().toISOString();
    const newProjRef = doc(collection(db, COLLECTIONS.PROJECTS));
    const coordinatorUids = Array.from(new Set([...(src.coordinatorUids || []), user.uid]));
    const teams: ProjectTeamAllocation[] = (src.teams || []).map((t) => ({
      teamId: t.teamId,
      teamName: t.teamName,
      roleDescription: t.roleDescription || '',
      leaderUid: payload.preserveTeamRosters ? t.leaderUid : user.uid,
      memberUids: payload.preserveTeamRosters ? t.memberUids : [user.uid],
    }));
    const { leaderUids, participantMemberUids } = deriveProjectParticipantLists(coordinatorUids, teams);

    const batch = writeBatch(db);
    const oldMilestoneToNew = new Map<string, string>();
    const oldMilestones = mSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectMilestone, 'id'>) }));
    for (const om of oldMilestones) {
      oldMilestoneToNew.set(om.id, doc(collection(db, COLLECTIONS.PROJECT_MILESTONES)).id);
    }
    for (const om of oldMilestones) {
      const nId = oldMilestoneToNew.get(om.id)!;
      batch.set(doc(db, COLLECTIONS.PROJECT_MILESTONES, nId), {
        id: nId,
        projectId: newProjRef.id,
        title: om.title,
        description: om.description || '',
        sortOrder: om.sortOrder,
        dueDate: new Date(payload.deadline).toISOString(),
        status: 'planned',
        teamIds: om.teamIds || [],
        dependsOnMilestoneIds: (om.dependsOnMilestoneIds || [])
          .map((d) => oldMilestoneToNew.get(d)!)
          .filter(Boolean),
        ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
        createdAt: now,
        updatedAt: now,
      });
    }

    const oldTaskToNew = new Map<string, string>();
    const oldTasks = tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SocietyTask, 'id'>) }));
    for (const ot of oldTasks) {
      oldTaskToNew.set(ot.id, doc(collection(db, COLLECTIONS.TASKS)).id);
    }
    const duplicatedTaskModels: SocietyTask[] = [];
    for (const ot of oldTasks) {
      const nId = oldTaskToNew.get(ot.id)!;
      const freshAssigned = payload.preserveTeamRosters ? ot.assignedTo : [user.uid];
      const freshLeader = payload.preserveTeamRosters ? ot.leaderUid || freshAssigned[0] : user.uid;
      const freshStates: Record<string, unknown> = {};
      for (const aUid of freshAssigned) {
        freshStates[aUid] = {
          uid: aUid,
          status: 'assigned',
          updatedAt: now,
          creditsAwarded: 0,
          history: [
            {
              status: 'assigned',
              actorUid: user.uid,
              note: `Duplicated cleanly from project "${src.title}"`,
              timestamp: now,
            },
          ],
        };
      }
      validateTaskDependencies(nId, [], []);
      const dupTaskPayload = {
        title: ot.title,
        description: ot.description,
        instructions: ot.instructions || '',
        eventId: '',
        projectId: newProjRef.id,
        projectCoordinatorUids: coordinatorUids,
        milestoneId: ot.milestoneId ? oldMilestoneToNew.get(ot.milestoneId) || '' : '',
        dependsOnTaskIds: (ot.dependsOnTaskIds || []).map((d) => oldTaskToNew.get(d)!).filter(Boolean),
        isRequiredForCompletion: ot.isRequiredForCompletion !== false,
        subtasks: (ot.subtasks || []).map((s) => ({
          id: s.id,
          title: s.title,
          completed: false,
        })),
        teamId: ot.teamId || '',
        teamName: ot.teamName || '',
        leaderUid: freshLeader,
        assignedTo: freshAssigned,
        priority: ot.priority,
        deadline: new Date(payload.deadline).toISOString(),
        creditValue: ot.creditValue,
        attachments: [],
        assigneeStates: freshStates,
        ...(ot.workflowVersionId
          ? {
            workflowTemplateId: ot.workflowTemplateId || '',
            workflowTemplateName: ot.workflowTemplateName || '',
            workflowVersionId: ot.workflowVersionId,
            workflowVersionNumber: ot.workflowVersionNumber || 1,
            workflowSnapshot: ot.workflowSnapshot,
          }
          : {}),
        ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
        ...(activeCtx.sessionLabel ? { sessionLabel: activeCtx.sessionLabel } : {}),
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      };
      batch.set(doc(db, COLLECTIONS.TASKS, nId), dupTaskPayload);
      duplicatedTaskModels.push({ id: nId, ...(dupTaskPayload as Omit<SocietyTask, 'id'>) });
    }

    batch.set(newProjRef, {
      id: newProjRef.id,
      title: payload.newTitle.trim() || `${src.title} (Copy)`,
      description: src.description,
      objectives: src.objectives || [],
      completedObjectiveIndices: [],
      category: src.category,
      status: 'draft' as ProjectLifecycleStatus,
      startDate: new Date(payload.startDate).toISOString(),
      deadline: new Date(payload.deadline).toISOString(),
      coordinatorUids,
      teams,
      leaderUids,
      participantMemberUids,
      progressSummary: buildProjectAggregateSummary({ teams }, duplicatedTaskModels, now),
      duplicatedFromProjectId: payload.sourceProjectId,
      ...(src.templateId ? { templateId: src.templateId } : {}),
      ...(activeCtx.sessionId ? { sessionId: activeCtx.sessionId } : {}),
      ...(activeCtx.sessionLabel ? { sessionLabel: activeCtx.sessionLabel } : {}),
      createdByUid: user.uid,
      createdAt: now,
      updatedAt: now,
    });

    await batch.commit();
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'project.duplicated',
      targetType: 'project',
      targetId: newProjRef.id,
      details: { sourceProjectId: payload.sourceProjectId, title: payload.newTitle, resetCreditsAndSubmissions: true },
    });
    return { projectId: newProjRef.id };
  },
};
