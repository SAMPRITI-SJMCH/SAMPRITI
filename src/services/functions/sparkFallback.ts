import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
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
import {
  SAMPRITI_SOCIETY_ID,
  createInitialDraftFromPublished,
  hydratePublishedConfig,
  validateConfigurationForPublish,
} from '@/config/defaultPortalConfig';
import {
  buildOfficeBearersSnapshot,
  computeRolloverPreflight,
  computeSessionLeaderboard,
  readActiveSessionIdentity,
} from '@/services/db/sessions.repo';
import {
  PERMISSION_CATALOG,
  getBuiltinTierPermissions,
  type EffectivePermissionMap,
} from '@/config/permissionCatalog';
import {
  BUILTIN_WORKFLOW_TEMPLATES,
  assertValidWorkflowDefinition,
  canUserReviewStage,
  getInitialStage,
  resolveStageForTaskProgress,
  withWorkflowRuleIndex,
} from '@/config/defaultWorkflows';
import {
  isTaskFullyApproved,
  syncProjectProgressSummaryTransactional,
  validateTaskDependencies,
} from '@/services/db/projects.repo';
import { computeMemberTaskMetrics } from '@/services/db/tasks.repo';
import {
  buildDeterministicNotificationDocId,
  inferNotificationCategory,
  inferNotificationPriority,
  resolveNotificationPrefs,
  sanitizeInternalRoute,
} from '@/utils/notificationEngine';
import { assertRoleStatusChangeAllowed } from '@/services/functions/governanceGuards';
import { collectSaveWarnings } from '@/services/functions/saveFollowUps';
import type {
  AcademicSession,
  AcademicSessionRolloverState,
  AttachmentRef,
  ConfigurationVersion,
  CreditPolicySettings,
  CreditTransaction,
  CustomRoleDefinition,
  DraftPortalConfiguration,
  EventScheduleItem,
  EventStatus,
  MemberProfile,
  MemberStatus,
  NotificationType,
  PermissionKey,
  PortalConfigSettings,
  PublishedPortalConfiguration,
  RolloverOngoingEventAction,
  RolloverUnfinishedTaskAction,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyTask,
  TaskPriority,
  TaskWorkflowStatus,
  UserRole,
  WorkflowTemplateDefinition,
  WorkflowVersion,
} from '@/types/domain';

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

export function getCallerIdentity() {
  const { auth } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication is required.');
  }
  return user;
}

export async function getCallerRole(uid: string): Promise<UserRole> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.MEMBERS, uid));
  if (!snap.exists() || snap.data().status !== 'active') throw new Error('Active membership required.');
  return (snap.data().role as UserRole) || 'member';
}

export async function getCallerAuthContextSpark(uid: string): Promise<{
  role: UserRole;
  customRoleId: string | null;
  permissions: EffectivePermissionMap;
}> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.MEMBERS, uid));
  if (!snap.exists() || snap.data().status !== 'active') {
    throw new Error('Active membership required.');
  }
  const data = snap.data();
  const role = (data.role as UserRole) || 'member';
  const customRoleId = data.customRoleId ? String(data.customRoleId) : null;
  const permissions = getBuiltinTierPermissions(role);

  if (customRoleId && role !== 'super_admin') {
    const roleSnap = await getDoc(doc(db, COLLECTIONS.ROLE_DEFINITIONS, customRoleId)).catch(() => null);
    if (roleSnap && roleSnap.exists() && roleSnap.data().status === 'active') {
      const perms = (roleSnap.data().permissions || {}) as Record<string, unknown>;
      for (const entry of PERMISSION_CATALOG) {
        if (entry.implemented && perms[entry.key] === true) {
          permissions[entry.key] = true;
        }
      }
    }
  }

  return { role, customRoleId, permissions };
}

export async function assertCallerPermissionSpark(uid: string, perm: PermissionKey, errorMsg?: string) {
  const ctx = await getCallerAuthContextSpark(uid);
  if (!ctx.permissions[perm]) {
    throw new Error(errorMsg || `Permission "${perm}" is required for this action.`);
  }
  return ctx;
}

async function getEffectivePublishedConfigSpark(): Promise<PublishedPortalConfiguration> {
  const { db } = getFirebaseClient();
  const [pubSnap, creditSnap, portalSnap] = await Promise.all([
    getDoc(doc(db, COLLECTIONS.CONFIG_PUBLISHED, SAMPRITI_SOCIETY_ID)).catch(() => null),
    getDoc(doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'credit_policy')).catch(() => null),
    getDoc(doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'portal_config')).catch(() => null),
  ]);
  return hydratePublishedConfig(
    pubSnap && pubSnap.exists() ? (pubSnap.data() as Partial<PublishedPortalConfiguration>) : null,
    {
      creditPolicy:
        creditSnap && creditSnap.exists() ? (creditSnap.data() as Partial<CreditPolicySettings>) : null,
      portalConfig:
        portalSnap && portalSnap.exists() ? (portalSnap.data() as Partial<PortalConfigSettings>) : null,
    },
  );
}

export async function getCreditPolicySpark(): Promise<CreditPolicySettings> {
  const cfg = await getEffectivePublishedConfigSpark();
  return {
    secretaryMaxAwardPerAction: cfg.workflowAndCredits.secretaryMaxAwardPerAction,
    defaultLowPriorityCredits: cfg.workflowAndCredits.defaultLowPriorityCredits,
    defaultMediumPriorityCredits: cfg.workflowAndCredits.defaultMediumPriorityCredits,
    defaultHighPriorityCredits: cfg.workflowAndCredits.defaultHighPriorityCredits,
    defaultUrgentPriorityCredits: cfg.workflowAndCredits.defaultUrgentPriorityCredits,
    deadlineReminderHoursBefore: cfg.workflowAndCredits.deadlineReminderHoursBefore,
    achievementMilestones: cfg.workflowAndCredits.achievementMilestones,
  };
}

async function getPortalConfigSpark(): Promise<PortalConfigSettings> {
  const cfg = await getEffectivePublishedConfigSpark();
  return {
    societyName: cfg.branding.societyName,
    institutionName: cfg.branding.institutionName,
    academicCycle: cfg.session.academicCycle,
    registrationMode: cfg.session.registrationMode,
    allowSelfProfileEdit: cfg.session.allowSelfProfileEdit,
    enablePushNotifications: cfg.session.enablePushNotifications,
  };
}

export async function getActiveSessionContextSpark(): Promise<{
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
}> {
  const { db } = getFirebaseClient();
  const [pointerSnap, cfg] = await Promise.all([
    getDoc(doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'active_session')).catch(() => null),
    getEffectivePublishedConfigSpark(),
  ]);
  const pointer = readActiveSessionIdentity(pointerSnap?.data() || {});
  return {
    sessionId: pointer.sessionId || undefined,
    sessionLabel: pointer.academicCycle || cfg.session.academicCycle,
    configVersionId: cfg.publishedVersionId,
    configVersionNumber: cfg.publishedVersionNumber,
  };
}

export async function writeAudit(params: {
  actorUid: string;
  actorEmail?: string | null;
  actorRole: UserRole;
  action: string;
  targetType:
  | 'member'
  | 'task'
  | 'submission'
  | 'event'
  | 'credit'
  | 'announcement'
  | 'settings'
  | 'enrollment'
  | 'config'
  | 'session'
  | 'role'
  | 'workflow'
  | 'form'
  | 'competition'
  | 'website'
  | 'page'
  | 'publication'
  | 'board'
  | 'media'
  | 'continuity'
  | 'backup'
  | 'recovery'
  | 'handover'
  | 'asset'
  | 'project';
  targetId: string;
  details: Record<string, unknown>;
}, options?: { throwOnFailure: boolean }) {
  const { db } = getFirebaseClient();
  const logs = collection(db, COLLECTIONS.AUDIT_LOGS);
  const entry = {
    actorUid: params.actorUid,
    actorEmail: params.actorEmail || '',
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    details: params.details,
    createdAt: new Date().toISOString(),
  };
  if (!options?.throwOnFailure) {
    await addDoc(logs, entry).catch(() => {});
    return;
  }

  const ref = doc(logs);
  try {
    await runTransaction(db, async (tx) => {
      tx.set(ref, entry);
    });
  } catch (error) {
    // The audit rule rejects overwrites. Confirm a previously committed
    // record when a repeated commit reports an error after the first commit.
    if (params.actorRole === 'super_admin') {
      const saved = (await getDocFromServer(ref).catch(() => null))?.data();
      if (saved?.actorUid === entry.actorUid && saved.action === entry.action &&
          saved.targetId === entry.targetId && saved.createdAt === entry.createdAt) return;
    }
    throw error;
  }
}

export async function dispatchInAppNotifications(params: {
  recipientUids: string[];
  type: NotificationType | string;
  title: string;
  body: string;
  actionRoute: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  category?: 'tasks' | 'projects' | 'reviews' | 'announcements' | 'events' | 'mentions' | 'credits' | 'administration';
  isMandatory?: boolean;
  actorUid?: string;
  actorName?: string;
  sourceType?: 'task' | 'submission' | 'project' | 'announcement' | 'event' | 'credit' | 'member' | 'meeting' | 'meeting_action_item' | 'system';
  sourceId?: string;
  dedupeKey?: string;
  excludeUid?: string;
}) {
  const unique = Array.from(
    new Set(params.recipientUids.filter((u) => Boolean(u) && u !== params.excludeUid)),
  );
  if (unique.length === 0) return;

  const { db } = getFirebaseClient();
  const now = new Date().toISOString();
  const category = inferNotificationCategory(params.type, params.category);
  const priority = inferNotificationPriority({
    type: params.type as NotificationType,
    priority: params.priority,
    isMandatory: params.isMandatory,
  });
  const safeRoute = sanitizeInternalRoute(params.actionRoute, '/');

  // Rules read the active membership of the sender and each recipient.
  for (let i = 0; i < unique.length; i += 10) {
    const chunk = unique.slice(i, i + 10);
    const batch = writeBatch(db);
    for (const uid of chunk) {
      const ref = params.dedupeKey
        ? doc(db, COLLECTIONS.NOTIFICATIONS, buildDeterministicNotificationDocId(params.dedupeKey, uid))
        : doc(collection(db, COLLECTIONS.NOTIFICATIONS));
      batch.set(ref, {
        recipientUid: uid,
        type: params.type,
        category,
        priority,
        ...(params.isMandatory ? { isMandatory: true } : {}),
        ...(params.actorUid ? { actorUid: params.actorUid } : {}),
        ...(params.actorName ? { actorName: params.actorName } : {}),
        ...(params.sourceType ? { sourceType: params.sourceType } : {}),
        ...(params.sourceId ? { sourceId: params.sourceId } : {}),
        ...(params.dedupeKey ? { dedupeKey: params.dedupeKey } : {}),
        title: params.title,
        body: params.body,
        actionRoute: safeRoute,
        read: false,
        archived: false,
        createdAt: now,
      });
    }
    await batch.commit();
  }
}

async function recalculateMemberStatsSpark(uid: string, actorRole: UserRole): Promise<void> {
  // Standalone writes to cached member stats require Super Admin authority.
  // Scoped reviewers update the credit balance in the separate award transaction.
  if (actorRole !== 'super_admin') return;

  const { db } = getFirebaseClient();
  const memberRef = doc(db, COLLECTIONS.MEMBERS, uid);
  await runTransaction(db, async (tx) => {
    const memberSnap = await tx.get(memberRef);
    if (!memberSnap.exists()) throw new Error('Assigned member record is missing.');
    // Read the inputs again after a transaction retry so competing saves cannot
    // overwrite newer metrics with a snapshot taken before the retry.
    const [tasksSnap, eventsSnap] = await Promise.all([
      getDocs(query(collection(db, COLLECTIONS.TASKS), where('assignedTo', 'array-contains', uid))),
      getDocs(query(collection(db, COLLECTIONS.EVENTS), where('organizerUids', 'array-contains', uid))),
    ]);
    const metrics = computeMemberTaskMetrics(
      tasksSnap.docs.map((task) => task.data() as Pick<SocietyTask, 'assignedTo' | 'assigneeStates' | 'deadline'>),
      uid,
    );
    tx.update(memberRef, {
      'stats.completedTasks': metrics.completedTasks,
      'stats.pendingTasks': metrics.pendingTasks,
      'stats.overdueTasks': metrics.overdueTasks,
      'stats.completionRate': metrics.completionRate,
      'stats.eventsParticipated': eventsSnap.size,
      updatedAt: new Date().toISOString(),
    });
  });
}

async function syncProjectAggregateSpark(
  projectId: string,
  callerUid: string,
  hasGlobalProjectTaskAccess: boolean,
  reportFailure = false,
): Promise<void> {
  try {
    const outcome = await syncProjectProgressSummaryTransactional({
      projectId,
      callerUid,
      hasGlobalProjectTaskAccess,
    });
    if (
      !outcome.synced &&
      (reportFailure || (
        outcome.reason !== 'insufficient_project_wide_task_visibility' &&
        outcome.reason !== 'project_archived'
      ))
    ) {
      throw new Error(`Project progress could not be refreshed: ${outcome.reason}.`);
    }
  } catch (err) {
    if (reportFailure) throw err;
    console.error('[SAMPRITI Project Aggregate Sync]', projectId, err);
  }
}

export const sparkBackendApi = {
  async syncSelfMemberProfile(payload: {
    name?: string;
    preferredName?: string;
    designation?: string;
    batchOrDepartment?: string;
    phone?: string;
    bio?: string;
    avatarUrl?: string;
    avatarStoragePath?: string;
  }): Promise<{
    created: boolean;
    role: UserRole;
    pendingVerifiedRole?: UserRole | null;
    enrollmentRequired?: boolean;
  }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const normalizedEmail = (user.email || '').trim().toLowerCase();
    const memberRef = doc(db, COLLECTIONS.MEMBERS, user.uid);
    const inviteRef = normalizedEmail ? doc(db, COLLECTIONS.MEMBER_INVITES, normalizedEmail) : null;
    const bootstrapRef = doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'bootstrap');

    const [memberSnap, inviteSnap, bootstrapSnap, portalConfig] = await Promise.all([
      getDoc(memberRef),
      inviteRef ? getDoc(inviteRef) : Promise.resolve(null),
      getDoc(bootstrapRef),
      getPortalConfigSpark(),
    ]);

    const now = new Date().toISOString();
    let matchedRole: UserRole | null = null;
    let matchedInvite: Record<string, unknown> | null = null;
    let pendingVerifiedRole: UserRole | null = null;
    let claimedBootstrap = false;

    if (bootstrapSnap && bootstrapSnap.exists()) {
      const bootData = bootstrapSnap.data();
      const bootEmail = String(bootData.superAdminEmail || '').trim().toLowerCase();
      const claimedByUid = bootData.claimedByUid ? String(bootData.claimedByUid) : '';
      const bootstrapLocked = Boolean(bootData.bootstrapLocked);
      if (bootEmail && bootEmail === normalizedEmail && !claimedByUid && !bootstrapLocked) {
        if (user.emailVerified) {
          matchedRole = 'super_admin';
          claimedBootstrap = true;
        } else {
          pendingVerifiedRole = 'super_admin';
        }
      }
    }

    if (
      !matchedRole &&
      inviteSnap &&
      inviteSnap.exists() &&
      !inviteSnap.data().claimedByUid &&
      !inviteSnap.data().revokedAt
    ) {
      const inv = inviteSnap.data();
      const expiresAtMs = typeof inv.expiresAtMs === 'number' ? inv.expiresAtMs : null;
      if (expiresAtMs === null || Date.now() <= expiresAtMs) {
        const rawInvRole = inv.role as UserRole;
        if (rawInvRole === 'secretary' && !user.emailVerified) {
          pendingVerifiedRole = 'secretary';
        } else if (rawInvRole === 'member' || rawInvRole === 'secretary') {
          matchedRole = rawInvRole;
          matchedInvite = inv;
        }
      }
    }

    if (!memberSnap.exists()) {
      const registrationMode = portalConfig.registrationMode || 'invite_only';
      if (!matchedRole && !matchedInvite && registrationMode !== 'open') {
        return {
          created: false,
          role: 'member',
          pendingVerifiedRole,
          enrollmentRequired: true,
        };
      }

      const initialRole: UserRole = matchedRole || 'member';
      const displayName = String(
        (matchedInvite?.name && String(matchedInvite.name)) ||
        payload.name?.trim() ||
        user.displayName ||
        (normalizedEmail ? normalizedEmail.split('@')[0] : 'SAMPRITI Member'),
      );
      const designation = String(
        (matchedInvite?.designation && String(matchedInvite.designation)) ||
        (initialRole === 'super_admin'
          ? 'Institutional Custodian'
          : initialRole === 'secretary'
            ? 'Secretary'
            : 'Editorial Member'),
      );

      const claim = writeBatch(db);
      claim.set(memberRef, {
        uid: user.uid,
        name: displayName.slice(0, 120),
        email: user.email || '',
        role: initialRole,
        designation,
        batchOrDepartment: matchedInvite?.batchOrDepartment
          ? String(matchedInvite.batchOrDepartment)
          : '',
        bio: '',
        avatarUrl: user.photoURL || '',
        joinedAt: serverTimestamp(),
        status: 'active',
        stats: {
          totalCredits: 0,
          completedTasks: 0,
          pendingTasks: 0,
          overdueTasks: 0,
          completionRate: 0,
          eventsParticipated: 0,
        },
        achievements: [],
        updatedAt: serverTimestamp(),
      });

      if (inviteRef && matchedInvite) {
        claim.update(inviteRef, { claimedByUid: user.uid, claimedAt: serverTimestamp() });
      }
      if (claimedBootstrap) {
        claim.update(bootstrapRef, {
          claimedByUid: user.uid,
          bootstrapLocked: true,
          claimedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await claim.commit();

      if (payload.phone !== undefined) {
        await setDoc(
          doc(db, COLLECTIONS.MEMBERS, user.uid, 'private', 'contact'),
          { phone: payload.phone.trim().slice(0, 32), updatedAt: now },
          { merge: true },
        ).catch(() => { });
      }

      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: initialRole,
        action: matchedRole ? 'member.auto_matched_role' : 'member.self_provisioned',
        targetType: 'member',
        targetId: user.uid,
        details: { email: user.email || '', assignedRole: initialRole },
      });

      return { created: true, role: initialRole, pendingVerifiedRole };
    }

    const existing = memberSnap.data();
    if (existing.status !== 'active') {
      throw new Error('Your SAMPRITI portal membership is suspended.');
    }

    let currentRole = (existing.role as UserRole) || 'member';
    const hasRevokedHistory = Boolean(existing.roleRevokedAt);
    if (matchedRole && matchedRole !== currentRole && currentRole === 'member' && !hasRevokedHistory) {
      currentRole = matchedRole;
      const claim = writeBatch(db);
      claim.update(memberRef, {
        role: matchedRole,
        ...(matchedInvite?.designation ? { designation: String(matchedInvite.designation) } : {}),
        updatedAt: now,
      });
      if (inviteRef && matchedInvite) {
        claim.update(inviteRef, { claimedByUid: user.uid, claimedAt: serverTimestamp() });
      }
      if (claimedBootstrap) {
        claim.update(bootstrapRef, {
          claimedByUid: user.uid,
          bootstrapLocked: true,
          claimedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await claim.commit();

      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: matchedRole,
        action: 'member.auto_matched_role',
        targetType: 'member',
        targetId: user.uid,
        details: { email: user.email || '', assignedRole: matchedRole },
      });
    }

    if (Object.keys(payload).length > 0) {
      const updates: Record<string, unknown> = { updatedAt: now };
      if (payload.name !== undefined) updates.name = payload.name.trim().slice(0, 120);
      if (payload.preferredName !== undefined) updates.preferredName = payload.preferredName.trim().slice(0, 60);
      if (payload.designation !== undefined) updates.designation = payload.designation.trim().slice(0, 120);
      if (payload.batchOrDepartment !== undefined) updates.batchOrDepartment = payload.batchOrDepartment.trim().slice(0, 120);
      if (payload.bio !== undefined) updates.bio = payload.bio.trim().slice(0, 800);
      if (payload.avatarUrl !== undefined) updates.avatarUrl = payload.avatarUrl.trim().slice(0, 500);
      if (payload.avatarStoragePath !== undefined) updates.avatarStoragePath = payload.avatarStoragePath.trim().slice(0, 300);

      if (Object.keys(updates).length > 1) {
        await updateDoc(memberRef, updates);
      }

      if (payload.phone !== undefined) {
        await setDoc(
          doc(db, COLLECTIONS.MEMBERS, user.uid, 'private', 'contact'),
          { phone: payload.phone.trim().slice(0, 32), updatedAt: now },
          { merge: true },
        );
      }
    }

    return {
      created: false,
      role: currentRole,
      pendingVerifiedRole,
    };
  },

  async submitEnrollmentRequest(payload: {
    name: string;
    designation: string;
    batchOrDepartment?: string;
    reason?: string;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const reqRef = doc(db, COLLECTIONS.ENROLLMENT_REQUESTS, user.uid);
    const [memberSnap, existingReq] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getDoc(reqRef),
    ]);
    if (memberSnap.exists()) {
      throw new Error('Your member profile already exists.');
    }
    const now = new Date().toISOString();
    await setDoc(
      reqRef,
      {
        uid: user.uid,
        email: user.email || '',
        name: payload.name.trim().slice(0, 120),
        designation: payload.designation.trim().slice(0, 120),
        batchOrDepartment: payload.batchOrDepartment?.trim().slice(0, 120) || '',
        reason: payload.reason?.trim().slice(0, 600) || '',
        status: 'pending',
        requestedAt: existingReq.exists() ? String(existingReq.data().requestedAt || now) : now,
        updatedAt: now,
      },
      { merge: true },
    );
    return { success: true };
  },

  async saveMyWorkspacePrefs(payload: {
    preferredMyWorkLayout?: 'list' | 'kanban';
    preferredDashboardTab?: 'daily' | 'society';
    preferredCalendarView?: 'month' | 'week' | 'day' | 'agenda';
    preferredCalendarScope?:
      | 'my_calendar'
      | 'society_calendar'
      | 'project_calendar'
      | 'team_calendar'
      | 'leadership_calendar';
    preferredCalendarFirstDay?: 0 | 1;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const now = new Date().toISOString();
    const memberRef = doc(db, COLLECTIONS.MEMBERS, user.uid);
    const snap = await getDoc(memberRef).catch(() => null);
    const existingPrefs =
      snap && snap.exists() && snap.data().workspacePrefs && typeof snap.data().workspacePrefs === 'object'
        ? { ...(snap.data().workspacePrefs as Record<string, unknown>) }
        : {};
    if (payload.preferredMyWorkLayout === 'list' || payload.preferredMyWorkLayout === 'kanban') {
      existingPrefs.preferredMyWorkLayout = payload.preferredMyWorkLayout;
    }
    if (payload.preferredDashboardTab === 'daily' || payload.preferredDashboardTab === 'society') {
      existingPrefs.preferredDashboardTab = payload.preferredDashboardTab;
    }
    if (
      payload.preferredCalendarView &&
      ['month', 'week', 'day', 'agenda'].includes(payload.preferredCalendarView)
    ) {
      existingPrefs.preferredCalendarView = payload.preferredCalendarView;
    }
    if (
      payload.preferredCalendarScope &&
      ['my_calendar', 'society_calendar', 'project_calendar', 'team_calendar', 'leadership_calendar'].includes(
        payload.preferredCalendarScope,
      )
    ) {
      existingPrefs.preferredCalendarScope = payload.preferredCalendarScope;
    }
    if (payload.preferredCalendarFirstDay === 0 || payload.preferredCalendarFirstDay === 1) {
      existingPrefs.preferredCalendarFirstDay = payload.preferredCalendarFirstDay;
    }
    await updateDoc(memberRef, {
      workspacePrefs: existingPrefs,
      updatedAt: now,
    });
    return { success: true, workspacePrefs: existingPrefs };
  },

  async saveNotificationPreferences(payload: {
    taskUpdates: boolean;
    projectDiscussions: boolean;
    mentions: boolean;
    eventUpdates: boolean;
    creditUpdates: boolean;
    generalAnnouncements: boolean;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const now = new Date().toISOString();
    const clean = resolveNotificationPrefs({ ...payload, updatedAt: now });
    await updateDoc(doc(db, COLLECTIONS.MEMBERS, user.uid), {
      notificationPrefs: {
        taskUpdates: Boolean(clean.taskUpdates),
        projectDiscussions: Boolean(clean.projectDiscussions),
        mentions: Boolean(clean.mentions),
        eventUpdates: Boolean(clean.eventUpdates),
        creditUpdates: Boolean(clean.creditUpdates),
        generalAnnouncements: Boolean(clean.generalAnnouncements),
        updatedAt: now,
      },
      updatedAt: now,
    });
    return { success: true, notificationPrefs: clean };
  },

  async reviewEnrollmentRequest(payload: {
    targetUid: string;
    decision: 'approved' | 'rejected';
    assignedRole?: Extract<UserRole, 'secretary' | 'member'>;
    reviewNote?: string;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, reviewerSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'membership.approve', 'Only staff or authorized reviewers can review access requests.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const callerRole = callerCtx.role;
    const reviewerName = reviewerSnap.exists() ? String(reviewerSnap.data().name) : user.email || 'Staff';
    const assignedRole: Extract<UserRole, 'secretary' | 'member'> =
      callerRole === 'super_admin' && payload.assignedRole === 'secretary' ? 'secretary' : 'member';

    const reqRef = doc(db, COLLECTIONS.ENROLLMENT_REQUESTS, payload.targetUid);
    const reqSnap = await getDoc(reqRef);
    if (!reqSnap.exists()) {
      throw new Error('Enrollment request not found.');
    }
    const reqData = reqSnap.data();
    if (reqData.status !== 'pending') {
      throw new Error('This enrollment request has already been reviewed.');
    }

    const now = new Date().toISOString();
    if (payload.decision === 'approved') {
      const memberRef = doc(db, COLLECTIONS.MEMBERS, payload.targetUid);
      const memberSnap = await getDoc(memberRef);
      if (!memberSnap.exists()) {
        await setDoc(memberRef, {
          uid: payload.targetUid,
          name: String(reqData.name || 'SAMPRITI Member').slice(0, 120),
          email: String(reqData.email || ''),
          role: assignedRole,
          designation: String(reqData.designation || 'Editorial Member').slice(0, 120),
          batchOrDepartment: reqData.batchOrDepartment ? String(reqData.batchOrDepartment) : '',
          bio: '',
          avatarUrl: '',
          joinedAt: serverTimestamp(),
          status: 'active',
          stats: {
            totalCredits: 0,
            completedTasks: 0,
            pendingTasks: 0,
            overdueTasks: 0,
            completionRate: 0,
            eventsParticipated: 0,
          },
          achievements: [],
          updatedAt: serverTimestamp(),
        });
      }
      await dispatchInAppNotifications({
        recipientUids: [payload.targetUid],
        type: 'role_changed',
        title: 'SAMPRITI Access Approved',
        body: `Your enrollment request was approved by ${reviewerName}. Welcome to SAMPRITI!`,
        actionRoute: '/dashboard',
      });
    }

    await updateDoc(reqRef, {
      status: payload.decision,
      reviewedByUid: user.uid,
      reviewedByName: reviewerName,
      reviewedAt: now,
      reviewNote: payload.reviewNote?.trim().slice(0, 400) || '',
      assignedRole,
      updatedAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: `enrollment.${payload.decision}`,
      targetType: 'enrollment',
      targetId: payload.targetUid,
      details: { email: String(reqData.email || ''), assignedRole },
    });

    return { success: true };
  },

  async createMemberInvite(payload: {
    email: string;
    name: string;
    designation: string;
    batchOrDepartment?: string;
    role: UserRole;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'member_directory.manage',
      'Member Directory management permission is required to issue invites.',
    );
    const callerRole = callerCtx.role;
    if (payload.role === 'super_admin') {
      throw new Error('Super Admin role cannot be assigned via email invites; use verified two-step succession.');
    }
    if (callerRole !== 'super_admin' && payload.role === 'secretary') {
      throw new Error('Only Super Admins may issue Secretary invitations.');
    }
    const email = payload.email.trim().toLowerCase();

    await setDoc(doc(db, COLLECTIONS.MEMBER_INVITES, email), {
      email,
      name: payload.name.trim(),
      designation: payload.designation.trim(),
      batchOrDepartment: payload.batchOrDepartment?.trim() || '',
      role: payload.role,
      invitedByUid: user.uid,
      createdAt: new Date().toISOString(),
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'member.invite_created',
      targetType: 'member',
      targetId: email,
      details: { email, role: payload.role },
    });

    return { email, role: payload.role };
  },

  async deleteMemberInvite(payload: { email: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    const email = payload.email.trim().toLowerCase();
    await deleteDoc(doc(db, COLLECTIONS.MEMBER_INVITES, email));
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'member.invite_deleted',
      targetType: 'member',
      targetId: email,
      details: {},
    });
    return { success: true };
  },

  async provisionOrUpdateMember(payload: {
    uid?: string;
    email: string;
    name: string;
    designation: string;
    batchOrDepartment?: string;
    role: UserRole;
    status?: MemberStatus;
    temporaryPassword?: string;
  }) {
    // On Spark without Admin SDK, pre-approve via member_invites so user creates their own password securely.
    const res = await this.createMemberInvite({
      email: payload.email,
      name: payload.name,
      designation: payload.designation,
      batchOrDepartment: payload.batchOrDepartment,
      role: payload.role,
    });
    return { uid: res.email, role: res.role };
  },

  async assignMemberRole(payload: {
    targetUid: string;
    role: UserRole;
    status?: MemberStatus;
    designation?: string;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can assign roles or suspend accounts.');
    }

    const targetRef = doc(db, COLLECTIONS.MEMBERS, payload.targetUid);
    const targetSnap = await getDoc(targetRef);
    if (!targetSnap.exists()) {
      throw new Error('Member profile does not exist.');
    }

    const currentRole = (targetSnap.data().role as UserRole) || 'member';
    const currentStatus: MemberStatus = (targetSnap.data().status as MemberStatus) || 'active';
    const nextStatus: MemberStatus = payload.status || 'active';

    const adminsSnap =
      currentRole === 'super_admin' &&
        currentStatus === 'active' &&
        (payload.role !== 'super_admin' || nextStatus === 'suspended')
        ? await getDocs(
          query(
            collection(db, COLLECTIONS.MEMBERS),
            where('role', '==', 'super_admin'),
            where('status', '==', 'active'),
          ),
        )
        : null;

    assertRoleStatusChangeAllowed({
      callerRole,
      currentRole,
      currentStatus,
      nextRole: payload.role,
      nextStatus,
      activeSuperAdminCount: adminsSnap ? adminsSnap.size : 1,
    });

    const updates: Record<string, unknown> = {
      role: payload.role,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    };
    if (currentRole !== 'member' && payload.role === 'member') {
      updates.roleRevokedAt = new Date().toISOString();
    }
    if (payload.designation) updates.designation = payload.designation;

    await updateDoc(targetRef, updates);
    const targetEmail = String(targetSnap.data().email || '').trim().toLowerCase();
    if (targetEmail && payload.role === 'member' && currentRole !== 'member') {
      await deleteDoc(doc(db, COLLECTIONS.MEMBER_INVITES, targetEmail)).catch(() => { });
    }
    await dispatchInAppNotifications({
      recipientUids: [payload.targetUid],
      type: 'role_changed',
      title: 'Society Role Updated',
      body: `Your SAMPRITI portal role is now ${payload.role.replace('_', ' ')} (${nextStatus}).`,
      actionRoute: `/members/${payload.targetUid}`,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'member.role_assigned',
      targetType: 'member',
      targetId: payload.targetUid,
      details: { previousRole: currentRole, role: payload.role, status: nextStatus },
    });
    return { success: true };
  },

  async nominateSuperAdminSuccession(payload: {
    incomingUid: string;
    confirmEmail: string;
    demoteOutgoingTo: 'secretary' | 'member' | 'keep';
    expiryHours?: number;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    if (callerRole !== 'super_admin') {
      throw new Error('Only an active Super Admin can initiate Super Admin succession.');
    }
    if (payload.incomingUid === user.uid) {
      throw new Error('Select a different active member as the incoming Super Admin.');
    }

    const incomingRef = doc(db, COLLECTIONS.MEMBERS, payload.incomingUid);
    const successionRef = doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'succession');
    const [incomingSnap, existingSuccession] = await Promise.all([
      getDoc(incomingRef),
      getDoc(successionRef),
    ]);
    if (!incomingSnap.exists()) {
      throw new Error('Incoming Super Admin must first sign in and activate a member profile.');
    }
    const incomingData = incomingSnap.data();
    if (incomingData.status !== 'active') {
      throw new Error('Incoming Super Admin account must be active.');
    }
    const incomingEmail = String(incomingData.email || '').trim().toLowerCase();
    if (!incomingEmail || incomingEmail !== payload.confirmEmail.trim().toLowerCase()) {
      throw new Error('Confirmation email does not match the selected member account.');
    }
    if (existingSuccession.exists()) {
      const sData = existingSuccession.data();
      if (sData.status === 'pending_acceptance' && Number(sData.expiresAtMs || 0) > Date.now()) {
        throw new Error('An active pending succession nomination already exists. Cancel it before creating another.');
      }
    }

    const now = new Date().toISOString();
    const ttlHours = Math.min(168, Math.max(1, payload.expiryHours || 72));
    const expiresAtMs = Date.now() + ttlHours * 3_600_000;

    await setDoc(successionRef, {
      incomingUid: payload.incomingUid,
      incomingEmail,
      outgoingUid: user.uid,
      demoteOutgoingTo: payload.demoteOutgoingTo,
      status: 'pending_acceptance',
      nominatedAt: now,
      expiresAtMs,
      updatedAt: now,
    });

    await dispatchInAppNotifications({
      recipientUids: [payload.incomingUid],
      type: 'role_changed',
      title: 'Super Admin Succession Nomination',
      body: 'You have been nominated as incoming Super Admin. Visit Admin & Settings -> Role Governance to verify your email and accept ownership.',
      actionRoute: '/admin',
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'member.super_admin_nominated',
      targetType: 'member',
      targetId: payload.incomingUid,
      details: { incomingEmail, demoteOutgoingTo: payload.demoteOutgoingTo, expiresAtMs },
    });

    return { success: true, expiresAtMs };
  },

  async cancelSuperAdminSuccession() {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    const successionRef = doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'succession');
    const now = new Date().toISOString();
    await updateDoc(successionRef, {
      status: 'cancelled',
      cancelledByUid: user.uid,
      cancelledAt: now,
      updatedAt: now,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'member.super_admin_nomination_cancelled',
      targetType: 'settings',
      targetId: 'succession',
      details: {},
    }).catch(() => { });
    return { success: true };
  },

  async acceptSuperAdminSuccession() {
    const user = getCallerIdentity();
    await user.reload();
    if (!user.emailVerified) {
      throw new Error('Please verify your email address before accepting Super Admin custody.');
    }
    const { db } = getFirebaseClient();
    const successionRef = doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'succession');
    const bootstrapRef = doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'bootstrap');
    const successionSnap = await getDoc(successionRef);
    if (!successionSnap.exists()) {
      throw new Error('No succession nomination found.');
    }
    const sData = successionSnap.data();
    if (sData.status !== 'pending_acceptance') {
      throw new Error('Succession nomination is no longer active.');
    }
    if (String(sData.incomingUid) !== user.uid) {
      throw new Error('You are not the nominated incoming Super Admin.');
    }
    if (Date.now() > Number(sData.expiresAtMs || 0)) {
      throw new Error('This succession nomination has expired.');
    }

    const outgoingUid = String(sData.outgoingUid || '');
    const incomingEmail = (user.email || String(sData.incomingEmail || '')).trim().toLowerCase();
    const demoteOutgoingTo = String(sData.demoteOutgoingTo || 'keep') as 'secretary' | 'member' | 'keep';
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    batch.update(doc(db, COLLECTIONS.MEMBERS, user.uid), {
      role: 'super_admin',
      status: 'active',
      updatedAt: now,
    });
    batch.update(bootstrapRef, {
      superAdminEmail: incomingEmail,
      claimedByUid: user.uid,
      bootstrapLocked: true,
      transferredFromUid: outgoingUid,
      claimedAt: now,
      updatedAt: now,
    });
    if (demoteOutgoingTo === 'secretary' || demoteOutgoingTo === 'member') {
      batch.update(doc(db, COLLECTIONS.MEMBERS, outgoingUid), {
        role: demoteOutgoingTo,
        roleRevokedAt: now,
        updatedAt: now,
      });
    }
    batch.update(successionRef, {
      status: 'completed',
      acceptedByUid: user.uid,
      acceptedAt: now,
      updatedAt: now,
    });
    const auditRef = doc(collection(db, COLLECTIONS.AUDIT_LOGS));
    batch.set(auditRef, {
      actorUid: user.uid,
      actorEmail: user.email || '',
      actorRole: 'super_admin',
      action: 'member.super_admin_succession_accepted',
      targetType: 'member',
      targetId: user.uid,
      details: { outgoingUid, incomingEmail, demoteOutgoingTo },
      createdAt: now,
    });

    await batch.commit();

    const outgoingSnap = await getDoc(doc(db, COLLECTIONS.MEMBERS, outgoingUid)).catch(() => null);
    const outgoingEmail = outgoingSnap?.exists()
      ? String(outgoingSnap.data().email || '').trim().toLowerCase()
      : '';
    await Promise.all([
      deleteDoc(doc(db, COLLECTIONS.MEMBER_INVITES, incomingEmail)).catch(() => { }),
      outgoingEmail ? deleteDoc(doc(db, COLLECTIONS.MEMBER_INVITES, outgoingEmail)).catch(() => { }) : Promise.resolve(),
    ]);

    return { success: true, incomingUid: user.uid };
  },

  async createOrUpdateEvent(payload: {
    eventId?: string;
    title: string;
    description: string;
    category: SocietyEvent['category'];
    venue: string;
    startAt: string;
    endAt: string;
    manualStatusOverride?: boolean;
    status?: EventStatus;
    schedule: EventScheduleItem[];
    organizerUids: string[];
    attachments?: AttachmentRef[];
    photoUrls?: string[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'events.manage', 'Event management permission required.'),
      getActiveSessionContextSpark(),
    ]);
    const callerRole = callerCtx.role;
    const startMs = new Date(payload.startAt).getTime();
    const endMs = new Date(payload.endAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      throw new Error('Event end time must be after start time.');
    }

    const nowMs = Date.now();
    const status =
      payload.manualStatusOverride && payload.status
        ? payload.status
        : nowMs < startMs
          ? 'upcoming'
          : nowMs <= endMs
            ? 'ongoing'
            : 'completed';

    const ref = payload.eventId
      ? doc(db, COLLECTIONS.EVENTS, payload.eventId)
      : doc(collection(db, COLLECTIONS.EVENTS));
    const nowIso = new Date().toISOString();

    await setDoc(
      ref,
      {
        title: payload.title.trim(),
        description: payload.description.trim(),
        category: payload.category,
        venue: payload.venue.trim(),
        startAt: new Date(startMs).toISOString(),
        endAt: new Date(endMs).toISOString(),
        status,
        manualStatusOverride: Boolean(payload.manualStatusOverride),
        schedule: payload.schedule,
        organizerUids: payload.organizerUids,
        attachments: payload.attachments || [],
        photoUrls: payload.photoUrls || [],
        updatedAt: nowIso,
        ...(payload.eventId
          ? {}
          : {
            ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
            ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
            ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
            ...(activeContext.configVersionNumber ? { configVersionNumber: activeContext.configVersionNumber } : {}),
            createdByUid: user.uid,
            createdAt: nowIso,
          }),
      },
      { merge: true },
    );

    await Promise.all(payload.organizerUids.map((u) => recalculateMemberStatsSpark(u, callerRole)));
    const membersSnap = await getDocs(query(collection(db, COLLECTIONS.MEMBERS), where('status', '==', 'active')));
    await dispatchInAppNotifications({
      recipientUids: membersSnap.docs.map((d) => d.id),
      type: 'event_update',
      title: `Event: ${payload.title}`,
      body: `${payload.venue} • ${new Date(startMs).toLocaleDateString('en-IN')}`,
      actionRoute: '/events',
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: payload.eventId ? 'event.updated' : 'event.created',
      targetType: 'event',
      targetId: ref.id,
      details: { title: payload.title, status },
    });
    return { eventId: ref.id };
  },

  async deleteEvent(payload: { eventId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    await deleteDoc(doc(db, COLLECTIONS.EVENTS, payload.eventId));
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'event.deleted',
      targetType: 'event',
      targetId: payload.eventId,
      details: {},
    });
    return { success: true };
  },

  async createOrUpdateTeam(payload: {
    teamId?: string;
    name: string;
    description?: string;
    leaderUid: string;
    memberUids: string[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await getCallerAuthContextSpark(user.uid);
    const hasGlobalTeamPerm = Boolean(
      callerCtx.permissions['tasks.manage'] || callerCtx.permissions['member_directory.manage'],
    );
    const ref = payload.teamId
      ? doc(db, COLLECTIONS.TEAMS, payload.teamId)
      : doc(collection(db, COLLECTIONS.TEAMS));
    const existing = payload.teamId ? await getDoc(ref) : null;
    const isAppointedTeamLeader = Boolean(
      payload.teamId &&
      existing?.exists() &&
      existing.data().leaderUid === user.uid,
    );

    if (!hasGlobalTeamPerm && !isAppointedTeamLeader) {
      throw new Error('Task management permission or designated Team Leader authority is required.');
    }
    const callerRole = callerCtx.role;
    const leaderUid =
      !hasGlobalTeamPerm && existing?.exists()
        ? String(existing.data().leaderUid)
        : payload.leaderUid?.trim() || '';
    const memberUids = Array.from(
      new Set([...(leaderUid ? [leaderUid] : []), ...payload.memberUids.filter(Boolean)]),
    );
    if (memberUids.length === 0) {
      throw new Error('Select a team leader or at least one team member.');
    }
    const effectiveLeader = leaderUid || memberUids[0];
    const now = new Date().toISOString();

    if (!hasGlobalTeamPerm && isAppointedTeamLeader) {
      await updateDoc(ref, {
        name: payload.name.trim(),
        description: payload.description?.trim() || '',
        memberUids,
        updatedAt: now,
      });
    } else {
      await setDoc(
        ref,
        {
          name: payload.name.trim(),
          description: payload.description?.trim() || '',
          leaderUid: effectiveLeader,
          memberUids,
          updatedAt: now,
          createdByUid: existing?.data()?.createdByUid || user.uid,
          createdAt: existing?.data()?.createdAt || now,
        },
      );
    }

    const followUps = collectSaveWarnings(ref.id);
    await followUps.run('audit', () => writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: !hasGlobalTeamPerm ? 'team.leader_updated' : payload.teamId ? 'team.updated' : 'team.created',
      targetType: 'task',
      targetId: ref.id,
      details: { name: payload.name, leaderUid: effectiveLeader, memberCount: memberUids.length },
    }, { throwOnFailure: true }));

    return { teamId: ref.id, warnings: followUps.warnings };
  },

  async deleteTeam(payload: { teamId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    await deleteDoc(doc(db, COLLECTIONS.TEAMS, payload.teamId));
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'team.deleted',
      targetType: 'task',
      targetId: payload.teamId,
      details: {},
    });
    return { success: true };
  },

  async createOrUpdateTask(payload: {
    taskId?: string;
    title: string;
    description: string;
    instructions?: string;
    eventId?: string;
    projectId?: string;
    milestoneId?: string;
    dependsOnTaskIds?: string[];
    isRequiredForCompletion?: boolean;
    subtasks?: Array<{
      id: string;
      title: string;
      assignedUid?: string;
      completed: boolean;
      completedByUid?: string;
      completedAt?: string;
    }>;
    teamId?: string;
    teamName?: string;
    leaderUid?: string;
    reviewerUids?: string[];
    assignedTo: string[];
    priority: TaskPriority;
    deadline: string;
    creditValue: number;
    workflowVersionId?: string;
    attachments?: AttachmentRef[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeContext, policy] = await Promise.all([
      getCallerAuthContextSpark(user.uid),
      getActiveSessionContextSpark(),
      getCreditPolicySpark(),
    ]);
    const ref = payload.taskId
      ? doc(db, COLLECTIONS.TASKS, payload.taskId)
      : doc(collection(db, COLLECTIONS.TASKS));
    const existing = payload.taskId ? await getDoc(ref) : null;
    const existingData = existing?.data();
    const effectiveProjectId = payload.projectId?.trim() || String(existingData?.projectId || '');
    let projectData: Record<string, unknown> | undefined;
    let projectCoordinatorUids: string[] | undefined;
    if (effectiveProjectId) {
      const pSnap = await getDoc(doc(db, COLLECTIONS.PROJECTS, effectiveProjectId));
      if (!pSnap.exists()) {
        throw new Error('Selected parent project does not exist.');
      }
      projectData = pSnap.data();
      if (projectData.status === 'archived') {
        throw new Error('Tasks cannot be added or modified in an archived project.');
      }
      if (Array.isArray(projectData.coordinatorUids)) {
        projectCoordinatorUids = projectData.coordinatorUids as string[];
      }
    }
    const isScopedCoordinator = projectCoordinatorUids?.includes(user.uid);
    if (!callerCtx.permissions['tasks.manage'] && !isScopedCoordinator) {
      throw new Error('Task management permission or assigned Project Coordinator authority is required.');
    }
    const callerRole = callerCtx.role;
    const hasGlobalProjectTaskAccess = Boolean(
      callerCtx.permissions['projects.manage'] ||
      callerCtx.permissions['tasks.manage'] ||
      callerCtx.permissions['tasks.view_all'],
    );
    if (!Number.isFinite(payload.creditValue) || payload.creditValue < 0 || payload.creditValue > 1000) {
      throw new Error('Credit value must be between 0 and 1000.');
    }
    if (callerRole !== 'super_admin' && payload.creditValue > policy.secretaryMaxAwardPerAction) {
      throw new Error(
        `Configured credit limit is capped at ${policy.secretaryMaxAwardPerAction} credits per task for non-Super-Admin roles.`,
      );
    }
    const now = new Date().toISOString();

    const rawLeader = payload.leaderUid?.trim() || '';
    const assignedTo = Array.from(
      new Set([...(rawLeader ? [rawLeader] : []), ...payload.assignedTo.filter(Boolean)]),
    );
    if (assignedTo.length === 0) {
      throw new Error('Select a leader or at least one member for this task.');
    }
    const leaderUid = rawLeader || assignedTo[0];
    const teamName = payload.teamName?.trim() || '';

    const reviewerUids = Array.from(
      new Set(
        (payload.reviewerUids !== undefined
          ? payload.reviewerUids
          : Array.isArray(existingData?.reviewerUids)
            ? (existingData!.reviewerUids as string[])
            : []
        ).filter(Boolean),
      ),
    );
    if (existingData?.sessionId) {
      const sesSnap = await getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, String(existingData.sessionId)));
      if (sesSnap.exists() && sesSnap.data().status === 'archived') {
        throw new Error('Tasks belonging to an archived academic session cannot be edited.');
      }
    }

    const dependsOnTaskIds = Array.from(
      new Set(
        (payload.dependsOnTaskIds !== undefined
          ? payload.dependsOnTaskIds
          : Array.isArray(existingData?.dependsOnTaskIds)
            ? (existingData!.dependsOnTaskIds as string[])
            : []
        ).filter(Boolean),
      ),
    );
    if (dependsOnTaskIds.length > 0 && effectiveProjectId) {
      const siblingTasksQuery = !hasGlobalProjectTaskAccess
        ? query(
            collection(db, COLLECTIONS.TASKS),
            where('projectId', '==', effectiveProjectId),
            where('projectCoordinatorUids', 'array-contains', user.uid),
          )
        : query(collection(db, COLLECTIONS.TASKS), where('projectId', '==', effectiveProjectId));
      const siblingSnap = await getDocs(
        siblingTasksQuery,
      );
      const siblingTasks = siblingSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Record<string, unknown>),
      })) as SocietyTask[];
      validateTaskDependencies(payload.taskId, dependsOnTaskIds, siblingTasks);
    } else if (payload.taskId && dependsOnTaskIds.includes(payload.taskId)) {
      throw new Error('A task cannot depend on itself.');
    }

    const subtasks =
      payload.subtasks !== undefined
        ? payload.subtasks.slice(0, 25)
        : Array.isArray(existingData?.subtasks)
          ? existingData!.subtasks
          : undefined;
    const isRequiredForCompletion =
      payload.isRequiredForCompletion !== undefined
        ? Boolean(payload.isRequiredForCompletion)
        : existingData?.isRequiredForCompletion !== false;

    let workflowBinding: {
      workflowTemplateId?: string;
      workflowTemplateName?: string;
      workflowVersionId?: string;
      workflowVersionNumber?: number;
      workflowSnapshot?: WorkflowTemplateDefinition;
    } = {};
    let initialStage: { id?: string; label?: string } = {};

    if (existingData?.workflowVersionId) {
      const {
        workflowTemplateId, workflowTemplateName, workflowVersionId,
        workflowVersionNumber, workflowSnapshot,
      } = existingData;
      workflowBinding = {
        workflowVersionId,
        ...(workflowTemplateId !== undefined ? { workflowTemplateId } : {}),
        ...(workflowTemplateName !== undefined ? { workflowTemplateName } : {}),
        ...(workflowVersionNumber !== undefined ? { workflowVersionNumber } : {}),
        ...(workflowSnapshot !== undefined ? { workflowSnapshot } : {}),
      };
      if (workflowSnapshot) {
        const st = getInitialStage(workflowSnapshot);
        initialStage = { id: st.id, label: st.label };
      }
    } else if (!existingData && payload.workflowVersionId) {
      const wfSnap = await getDoc(doc(db, COLLECTIONS.WORKFLOW_VERSIONS, payload.workflowVersionId));
      if (!wfSnap.exists()) {
        throw new Error('Selected published workflow version does not exist.');
      }
      const wfVer = wfSnap.data() as WorkflowVersion;
      workflowBinding = {
        workflowTemplateId: wfVer.templateId,
        workflowTemplateName: wfVer.templateName,
        workflowVersionId: wfSnap.id,
        workflowVersionNumber: wfVer.versionNumber,
        workflowSnapshot: wfVer.definition,
      };
      const st = getInitialStage(wfVer.definition);
      initialStage = { id: st.id, label: st.label };
    }

    const previousAssigned: string[] = Array.isArray(existingData?.assignedTo)
      ? existingData!.assignedTo
      : [];
    const existingStates = (existingData?.assigneeStates || {}) as Record<string, unknown>;
    const assigneeStates: Record<string, unknown> = { ...existingStates };
    const newlyAssigned = assignedTo.filter((uid) => !previousAssigned.includes(uid));

    for (const uid of assignedTo) {
      if (!existingStates[uid]) {
        assigneeStates[uid] = {
          uid,
          status: 'assigned',
          ...(initialStage.id ? { currentStageId: initialStage.id, currentStageLabel: initialStage.label } : {}),
          updatedAt: now,
          creditsAwarded: 0,
          history: [
            {
              status: 'assigned',
              actorUid: user.uid,
              note: initialStage.label ? `Assigned (${initialStage.label})` : 'Task assigned',
              timestamp: now,
            },
          ],
        };
      }
    }

    const removedUids = previousAssigned.filter((u) => !assignedTo.includes(u));

    const sessionId = existingData ? existingData.sessionId
      : projectData ? projectData.sessionId : activeContext.sessionId;
    const sessionLabel = existingData ? existingData.sessionLabel
      : projectData ? projectData.sessionLabel : activeContext.sessionLabel;
    await setDoc(ref, {
      title: payload.title.trim(),
      description: payload.description.trim(),
      instructions: payload.instructions?.trim() || '',
      eventId: payload.eventId || '',
      ...(effectiveProjectId ? { projectId: effectiveProjectId } : {}),
      ...(projectCoordinatorUids ? { projectCoordinatorUids } : {}),
      ...(payload.milestoneId !== undefined
        ? { milestoneId: payload.milestoneId || '' }
        : existingData?.milestoneId
          ? { milestoneId: String(existingData.milestoneId) }
          : {}),
      ...(dependsOnTaskIds.length > 0 ? { dependsOnTaskIds } : {}),
      isRequiredForCompletion,
      ...(subtasks ? { subtasks } : {}),
      taskCompleted:
        assignedTo.length > 0 &&
        assignedTo.every(
          (u) => (assigneeStates[u] as { status?: string } | undefined)?.status === 'approved',
        ),
      teamId: payload.teamId || '',
      teamName,
      leaderUid,
      ...(reviewerUids.length > 0 ? { reviewerUids } : {}),
      assignedTo,
      priority: payload.priority,
      deadline: new Date(payload.deadline).toISOString(),
      creditValue: payload.creditValue,
      attachments: payload.attachments || [],
      assigneeStates,
      ...(workflowBinding.workflowVersionId ? workflowBinding : {}),
      ...(sessionId ? { sessionId } : {}),
      ...(sessionLabel ? { sessionLabel } : {}),
      ...(existingData?.carriedFromSessionId ? { carriedFromSessionId: existingData.carriedFromSessionId } : {}),
      ...(existingData?.configVersionId || activeContext.configVersionId
        ? { configVersionId: String(existingData?.configVersionId || activeContext.configVersionId) }
        : {}),
      ...(existingData?.configVersionNumber || activeContext.configVersionNumber
        ? { configVersionNumber: Number(existingData?.configVersionNumber || activeContext.configVersionNumber) }
        : {}),
      ...(existingData?.overdueReminderSentAt ? { overdueReminderSentAt: existingData.overdueReminderSentAt } : {}),
      ...(existingData?.dueSoonReminderSentAt ? { dueSoonReminderSentAt: existingData.dueSoonReminderSentAt } : {}),
      updatedAt: now,
      createdByUid: existingData?.createdByUid || user.uid,
      createdAt: existingData?.createdAt || now,
    });

    const followUps = collectSaveWarnings(ref.id);
    const impactedUids = Array.from(new Set([...assignedTo, ...removedUids]));
    await Promise.all(impactedUids.map((uid) => followUps.run(
      'memberStats', () => recalculateMemberStatsSpark(uid, callerRole), uid,
    )));
    const notificationPermissions = [
      'tasks.manage',
      'submissions.review',
      'events.manage',
      'announcements.manage',
      'calendar.manage',
      'credits.award',
      'projects.manage',
      'member_directory.manage',
      'membership.approve',
    ] as const;
    const canDispatchNotifications =
      callerRole === 'super_admin' ||
      callerRole === 'secretary' ||
      notificationPermissions.some((permission) => callerCtx.permissions[permission]) ||
      Object.entries(callerCtx.permissions).some(
        ([permission, enabled]) => permission.startsWith('cms.') && enabled,
      );
    const dispatchTaskNotification = async (
      notification: Parameters<typeof dispatchInAppNotifications>[0],
    ) => {
      if (notification.recipientUids.every((uid) => !uid || uid === notification.excludeUid)) return;
      await followUps.run('notifications', async () => {
        if (!canDispatchNotifications) {
          throw new Error('Assignment notification dispatch requires staff or an eligible role.');
        }
        await dispatchInAppNotifications(notification);
      });
    };
    if (newlyAssigned.length > 0) {
      const nonLeaders = newlyAssigned.filter((u) => u !== leaderUid);
      if (nonLeaders.length > 0) {
        await dispatchTaskNotification({
          recipientUids: nonLeaders,
          type: existingData ? 'task_reassigned' : 'task_assigned',
          category: 'tasks',
          priority: payload.priority === 'urgent' ? 'urgent' : 'high',
          actorUid: user.uid,
          sourceType: 'task',
          sourceId: ref.id,
          dedupeKey: `task_assign_${ref.id}_${now}`,
          excludeUid: user.uid,
          title: `${existingData ? 'Task Assignment Updated' : 'New Task Assigned'}: ${payload.title}`,
          body: `${teamName ? `Team: ${teamName} • ` : ''}Priority: ${payload.priority.toUpperCase()} • ${payload.creditValue} credits`,
          actionRoute: effectiveProjectId ? `/projects/${effectiveProjectId}` : '/my-work',
        });
      }
      if (leaderUid && newlyAssigned.includes(leaderUid)) {
        await dispatchTaskNotification({
          recipientUids: [leaderUid],
          type: existingData ? 'task_reassigned' : 'task_assigned',
          category: 'tasks',
          priority: 'high',
          actorUid: user.uid,
          sourceType: 'task',
          sourceId: ref.id,
          dedupeKey: `task_leader_${ref.id}_${now}`,
          excludeUid: user.uid,
          title: `Team Leader Assignment: ${payload.title}`,
          body: `You are leading ${teamName || 'this task team'} (${assignedTo.length} members) • ${payload.creditValue} credits`,
          actionRoute: effectiveProjectId ? `/projects/${effectiveProjectId}` : '/my-work',
        });
      }
    }
    if (existingData && existingData.deadline && existingData.deadline !== new Date(payload.deadline).toISOString()) {
      await dispatchTaskNotification({
        recipientUids: assignedTo,
        type: 'deadline_changed',
        category: 'tasks',
        priority: 'high',
        actorUid: user.uid,
        sourceType: 'task',
        sourceId: ref.id,
        dedupeKey: `task_deadline_${ref.id}_${now}`,
        excludeUid: user.uid,
        title: `Deadline Updated: ${payload.title}`,
        body: `New deadline set to ${new Date(payload.deadline).toLocaleDateString('en-IN')}.`,
        actionRoute: effectiveProjectId ? `/projects/${effectiveProjectId}` : '/my-work',
      });
    }
    await followUps.run('audit', () => writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: existingData ? 'task.updated' : 'task.created',
      targetType: 'task',
      targetId: ref.id,
      details: { title: payload.title, assignedTo, removedUids, teamName, leaderUid },
    }, { throwOnFailure: true }));
    const projectIdsToSync = Array.from(
      new Set([effectiveProjectId, String(existingData?.projectId || '')].filter(Boolean)),
    );
    await Promise.all(
      projectIdsToSync.map((pid) => followUps.run(
        'projectProgress', () => syncProjectAggregateSpark(pid, user.uid, hasGlobalProjectTaskAccess, true), pid,
      )),
    );
    return {
      taskId: ref.id,
      notificationWarning: followUps.warnings.includes('notifications'),
      warnings: followUps.warnings,
    };
  },

  async deleteTask(payload: { taskId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await getCallerAuthContextSpark(user.uid);
    const callerRole = callerCtx.role;
    const ref = doc(db, COLLECTIONS.TASKS, payload.taskId);
    const snap = await getDoc(ref);
    const assignedTo: string[] = snap.exists() && Array.isArray(snap.data().assignedTo)
      ? snap.data().assignedTo
      : [];
    const deletedTitle = snap.exists() ? String(snap.data().title || 'Task') : 'Task';
    const deletedProjectId = snap.exists() ? String(snap.data().projectId || '') : '';
    await deleteDoc(ref);
    await Promise.all(assignedTo.map((u) => recalculateMemberStatsSpark(u, callerRole)));
    if (assignedTo.length > 0) {
      await dispatchInAppNotifications({
        recipientUids: assignedTo,
        type: 'task_cancelled',
        category: 'tasks',
        priority: 'high',
        actorUid: user.uid,
        sourceType: 'task',
        sourceId: payload.taskId,
        dedupeKey: `task_deleted_${payload.taskId}`,
        excludeUid: user.uid,
        title: `Task Cancelled: ${deletedTitle}`,
        body: 'An assigned task was removed by administration.',
        actionRoute: '/my-work',
      }).catch(() => { });
    }
    if (deletedProjectId) {
      await syncProjectAggregateSpark(
        deletedProjectId,
        user.uid,
        Boolean(
          callerCtx.permissions['projects.manage'] ||
          callerCtx.permissions['tasks.manage'] ||
          callerCtx.permissions['tasks.view_all'],
        ),
      );
    }
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'task.deleted',
      targetType: 'task',
      targetId: payload.taskId,
      details: {},
    });
    return { success: true };
  },

  async updateOwnTaskStatus(payload: {
    taskId: string;
    status: Extract<TaskWorkflowStatus, 'assigned' | 'in_progress'>;
    note?: string;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const taskRef = doc(db, COLLECTIONS.TASKS, payload.taskId);
    const snap = await getDoc(taskRef);
    if (!snap.exists()) throw new Error('Task not found.');
    const taskData = snap.data();
    if (taskData.sessionId) {
      const sesSnap = await getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, String(taskData.sessionId)));
      if (sesSnap.exists() && sesSnap.data().status === 'archived') {
        throw new Error('Historical archived-session tasks cannot be modified.');
      }
    }
    const state = (taskData.assigneeStates || {})[user.uid];
    if (!state) throw new Error('Not assigned to this task.');
    if (state.status === 'approved' || state.status === 'rejected') {
      throw new Error('Completed or finalized task assignments cannot change status.');
    }

    const wfSnapshot = taskData.workflowSnapshot as WorkflowTemplateDefinition | undefined;
    const nextStage = resolveStageForTaskProgress(wfSnapshot, payload.status);

    const now = new Date().toISOString();
    const history = Array.isArray(state.history) ? [...state.history] : [];
    history.push({
      status: payload.status,
      actorUid: user.uid,
      note: payload.note || (nextStage ? `Moved to ${nextStage.label}` : ''),
      timestamp: now,
    });

    await updateDoc(taskRef, {
      [`assigneeStates.${user.uid}.status`]: payload.status,
      ...(nextStage
        ? {
          [`assigneeStates.${user.uid}.currentStageId`]: nextStage.id,
          [`assigneeStates.${user.uid}.currentStageLabel`]: nextStage.label,
        }
        : {}),
      [`assigneeStates.${user.uid}.updatedAt`]: now,
      [`assigneeStates.${user.uid}.history`]: history,
      taskCompleted: false,
      updatedAt: now,
    });
    return { success: true };
  },

  async coordinateTaskAsLeader(payload: {
    taskId: string;
    instructions: string;
    teamName?: string;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerSnap, taskSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getDoc(doc(db, COLLECTIONS.TASKS, payload.taskId)),
    ]);
    if (!callerSnap.exists() || callerSnap.data().status !== 'active') {
      throw new Error('Active society membership is required.');
    }
    if (!taskSnap.exists()) {
      throw new Error('Task not found.');
    }
    const taskData = taskSnap.data();
    if (taskData.leaderUid !== user.uid) {
      throw new Error('Only the appointed Team Leader for this task may update coordination notes.');
    }
    if (taskData.sessionId) {
      const sesSnap = await getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, String(taskData.sessionId)));
      if (sesSnap.exists() && sesSnap.data().status === 'archived') {
        throw new Error('Tasks belonging to an archived session cannot be modified.');
      }
    }
    const now = new Date().toISOString();
    await updateDoc(doc(db, COLLECTIONS.TASKS, payload.taskId), {
      instructions: payload.instructions.trim(),
      teamName: (payload.teamName !== undefined ? payload.teamName : String(taskData.teamName || '')).trim(),
      updatedAt: now,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: (callerSnap.data().role as UserRole) || 'member',
      action: 'task.leader_coordinated',
      targetType: 'task',
      targetId: payload.taskId,
      details: { teamName: payload.teamName ?? taskData.teamName ?? '' },
    });
    return { success: true };
  },

  async submitTaskWork(payload: {
    taskId: string;
    storageSubmissionId?: string;
    summary: string;
    externalLinks?: string[];
    attachments: AttachmentRef[];
    checklistAcknowledged?: boolean;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const taskRef = doc(db, COLLECTIONS.TASKS, payload.taskId);
    const memberRef = doc(db, COLLECTIONS.MEMBERS, user.uid);
    const version = payload.storageSubmissionId;
    if (version && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(version)) {
      throw new Error('Invalid submission version.');
    }
    const subRef = version ? doc(db, COLLECTIONS.TASK_SUBMISSIONS, version) :
      doc(collection(db, COLLECTIONS.TASK_SUBMISSIONS));
    // Take a display-name snapshot without contending with background profile sync.
    const memberSnap = await getDoc(memberRef);
    const memberName = memberSnap.exists() ? String(memberSnap.data().name) : user.email || 'Member';

    const submitResult = await runTransaction(db, async (tx) => {
      const taskSnap = await tx.get(taskRef);
      if (!taskSnap.exists()) throw new Error('Task not found.');
      const taskData = taskSnap.data();
      if (taskData.sessionId) {
        const sesSnap = await tx.get(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, String(taskData.sessionId)));
        if (sesSnap.exists() && sesSnap.data().status === 'archived') {
          throw new Error('New submissions cannot be created against archived academic session tasks.');
        }
      }
      if (taskData.projectId) {
        const pSnap = await tx.get(doc(db, COLLECTIONS.PROJECTS, String(taskData.projectId)));
        if (pSnap.exists() && pSnap.data().status === 'archived') {
          throw new Error('New submissions cannot be created against an archived project.');
        }
      }
      const deps: string[] = Array.isArray(taskData.dependsOnTaskIds) ? taskData.dependsOnTaskIds : [];
      for (const depId of deps) {
        const depSnap = await tx.get(doc(db, COLLECTIONS.TASKS, depId));
        if (depSnap.exists()) {
          const depData = depSnap.data();
          if (
            !isTaskFullyApproved({
              assignedTo: Array.isArray(depData.assignedTo) ? (depData.assignedTo as string[]) : [],
              assigneeStates: (depData.assigneeStates || {}) as SocietyTask['assigneeStates'],
              taskCompleted: Boolean(depData.taskCompleted),
            })
          ) {
            throw new Error(
              `Task blocked by incomplete prerequisite "${String(depData.title || depId)}". Wait until prerequisite work is approved.`,
            );
          }
        }
      }
      const state = (taskData.assigneeStates || {})[user.uid];
      if (!state) throw new Error('Not assigned to this task.');
      if (version && state.latestSubmissionId === version) return null;
      if (!['assigned', 'in_progress', 'revision_required'].includes(state.status)) {
        throw new Error('This assignment has already been submitted or finalized.');
      }

      const wfSnapshot = taskData.workflowSnapshot as WorkflowTemplateDefinition | undefined;
      const reqs = wfSnapshot?.submissionRequirements;
      if (wfSnapshot && reqs) {
        const trimmedSummary = payload.summary.trim();
        if (reqs.requireSummary && trimmedSummary.length < (reqs.minSummaryLength || 0)) {
          throw new Error(
            `Workflow "${wfSnapshot.name}" requires a submission summary of at least ${reqs.minSummaryLength} characters.`,
          );
        }
        if (reqs.requireAttachment && payload.attachments.length === 0) {
          throw new Error(`Workflow "${wfSnapshot.name}" requires at least one uploaded file attachment.`);
        }
        if (reqs.requireExternalLink && (!payload.externalLinks || payload.externalLinks.length === 0)) {
          throw new Error(`Workflow "${wfSnapshot.name}" requires at least one external reference link.`);
        }
        if (reqs.checklistPrompt && !payload.checklistAcknowledged) {
          throw new Error('Please acknowledge the workflow submission checklist before submitting.');
        }
      }

      const submitStage = resolveStageForTaskProgress(wfSnapshot, 'submitted');
      const now = new Date().toISOString();

      tx.set(subRef, {
        taskId: payload.taskId,
        taskTitle: String(taskData.title || ''),
        ...(taskData.projectId ? { projectId: String(taskData.projectId) } : {}),
        ...(taskData.milestoneId ? { milestoneId: String(taskData.milestoneId) } : {}),
        ...(Array.isArray(taskData.projectCoordinatorUids)
          ? { projectCoordinatorUids: taskData.projectCoordinatorUids }
          : {}),
        ...(taskData.workflowVersionId ? { workflowVersionId: String(taskData.workflowVersionId) } : {}),
        ...(submitStage ? { stageId: submitStage.id, stageLabel: submitStage.label } : {}),
        ...(payload.checklistAcknowledged !== undefined
          ? { checklistAcknowledged: Boolean(payload.checklistAcknowledged) }
          : {}),
        memberUid: user.uid,
        memberName,
        teamName: taskData.teamName ? String(taskData.teamName) : '',
        isTeamLeaderSubmission: taskData.leaderUid === user.uid,
        taskLeaderUid: taskData.leaderUid ? String(taskData.leaderUid) : '',
        taskReviewerUids: Array.isArray(taskData.reviewerUids) ? (taskData.reviewerUids as string[]) : [],
        status: 'submitted',
        summary: payload.summary.trim(),
        externalLinks: payload.externalLinks || [],
        attachments: payload.attachments,
        submittedAt: now,
        updatedAt: now,
      });

      const history = Array.isArray(state.history) ? [...state.history] : [];
      history.push({
        status: 'submitted',
        actorUid: user.uid,
        actorName: memberName,
        note: submitStage ? `Submitted (${submitStage.label})` : 'Work submitted for review',
        timestamp: now,
      });

      tx.update(taskRef, {
        [`assigneeStates.${user.uid}.status`]: 'submitted',
        ...(submitStage
          ? {
            [`assigneeStates.${user.uid}.currentStageId`]: submitStage.id,
            [`assigneeStates.${user.uid}.currentStageLabel`]: submitStage.label,
          }
          : {}),
        [`assigneeStates.${user.uid}.submittedAt`]: now,
        [`assigneeStates.${user.uid}.updatedAt`]: now,
        [`assigneeStates.${user.uid}.latestSubmissionId`]: subRef.id,
        [`assigneeStates.${user.uid}.history`]: history,
        updatedAt: now,
      });

      return {
        memberName,
        taskTitle: String(taskData.title || ''),
        reviewerUids: Array.isArray(taskData.reviewerUids) ? (taskData.reviewerUids as string[]) : [],
        leaderUid: taskData.leaderUid ? String(taskData.leaderUid) : '',
        coordinatorUids: Array.isArray(taskData.projectCoordinatorUids)
          ? (taskData.projectCoordinatorUids as string[])
          : [],
      };
    });

    if (!submitResult) return { submissionId: subRef.id };

    const staffSnap = await getDocs(
      query(collection(db, COLLECTIONS.MEMBERS), where('role', 'in', ['super_admin', 'secretary'])),
    ).catch(() => null);
    const submissionRecipients = Array.from(
      new Set([
        ...(staffSnap?.docs.map((d) => d.id) ?? []),
        ...submitResult.reviewerUids,
        ...(submitResult.leaderUid ? [submitResult.leaderUid] : []),
        ...submitResult.coordinatorUids,
      ]),
    ).filter((id) => id && id !== user.uid);
    await dispatchInAppNotifications({
      recipientUids: submissionRecipients,
      type: 'submission_received',
      category: 'reviews',
      priority: 'high',
      actorUid: user.uid,
      actorName: submitResult.memberName,
      sourceType: 'task',
      sourceId: payload.taskId,
      dedupeKey: `sub_${subRef.id}`,
      excludeUid: user.uid,
      title: `Submission Ready: ${submitResult.taskTitle}`,
      body: `${submitResult.memberName} submitted work for review.`,
      actionRoute: '/reviews',
    }).catch(() => { });

    return { submissionId: subRef.id };
  },

  async reviewTaskSubmission(payload: {
    submissionId: string;
    decision: 'under_review' | 'approved' | 'revision_required' | 'rejected';
    reviewNotes: string;
    awardedCreditsOverride?: number;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, reviewerSnap, creditPolicy, activeContext] = await Promise.all([
      getCallerAuthContextSpark(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getCreditPolicySpark(),
      getActiveSessionContextSpark(),
    ]);
    if (!reviewerSnap.exists() || reviewerSnap.data().status !== 'active') {
      throw new Error('Active membership is required to review submissions.');
    }
    const callerRole = callerCtx.role;
    const reviewerName = reviewerSnap.exists() ? String(reviewerSnap.data().name) : user.email || 'Reviewer';
    const submissionRef = doc(db, COLLECTIONS.TASK_SUBMISSIONS, payload.submissionId);

    const txResult = await runTransaction(db, async (tx) => {
      const subSnap = await tx.get(submissionRef);
      if (!subSnap.exists()) throw new Error('Submission not found.');
      const subData = subSnap.data();
      if (subData.status === 'approved') {
        throw new Error('This submission has already been approved.');
      }
      const taskId = String(subData.taskId);
      const memberUid = String(subData.memberUid);

      const taskRef = doc(db, COLLECTIONS.TASKS, taskId);
      const taskSnap = await tx.get(taskRef);
      if (!taskSnap.exists()) throw new Error('Task not found.');
      const taskData = taskSnap.data();
      if (taskData.sessionId) {
        const sesSnap = await tx.get(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, String(taskData.sessionId)));
        if (sesSnap.exists() && sesSnap.data().status === 'archived') {
          throw new Error('Historical archived-session submissions cannot be modified.');
        }
      }
      const state = (taskData.assigneeStates || {})[memberUid];
      if (!state) throw new Error('Assignee state missing.');
      if (state.latestSubmissionId && state.latestSubmissionId !== payload.submissionId) {
        throw new Error('This submission was superseded. Review the latest submission for this assignment.');
      }

      const wfSnapshot = taskData.workflowSnapshot as WorkflowTemplateDefinition | undefined;
      const taskReviewerUids = Array.isArray(taskData.reviewerUids)
        ? (taskData.reviewerUids as string[])
        : [];
      const reviewStage = resolveStageForTaskProgress(wfSnapshot, payload.decision);
      const reviewGate = canUserReviewStage({
        stage: reviewStage || undefined,
        callerRole,
        callerCustomRoleId: callerCtx.customRoleId,
        canReviewPermission: callerCtx.permissions['submissions.review'],
        callerUid: user.uid,
        targetMemberUid: memberUid,
        taskReviewerUids,
      });
      if (!reviewGate.allowed) {
        throw new Error(reviewGate.reason || 'You are not authorized to perform this review transition.');
      }
      if (memberUid === user.uid) {
        throw new Error('You cannot review your own submission.');
      }

      const now = new Date().toISOString();
      const history = Array.isArray(state.history) ? [...state.history] : [];
      history.push({
        status: payload.decision,
        actorUid: user.uid,
        actorName: reviewerName,
        note:
          payload.reviewNotes ||
          (reviewStage ? `Transitioned to ${reviewStage.label}` : `Marked as ${payload.decision}`),
        timestamp: now,
      });

      const memberRef = doc(db, COLLECTIONS.MEMBERS, memberUid);
      const memberTargetSnap = await tx.get(memberRef);

      let creditsAwarded = 0;
      let transactionId: string | undefined;

      const shouldAwardCredits =
        payload.decision === 'approved' &&
        (!wfSnapshot ||
          (wfSnapshot.creditRule.trigger !== 'none' && reviewStage?.awardCreditsOnEnter !== false));

      if (shouldAwardCredits) {
        const deterministicTxId = `task_${taskId}_${memberUid}`;
        const txRef = doc(db, COLLECTIONS.CREDIT_TRANSACTIONS, deterministicTxId);
        if (state.creditAwardedTxId) {
          throw new Error('Credits have already been awarded for this task and member.');
        }
        creditsAwarded =
          payload.awardedCreditsOverride !== undefined
            ? payload.awardedCreditsOverride
            : Number(taskData.creditValue || 0);
        if (!Number.isFinite(creditsAwarded) || creditsAwarded < 0 || creditsAwarded > 1000) {
          throw new Error('Awarded credits must be between 0 and 1000.');
        }
        if (callerRole !== 'super_admin' && creditsAwarded > creditPolicy.secretaryMaxAwardPerAction) {
          throw new Error(
            `Award limit capped at ${creditPolicy.secretaryMaxAwardPerAction} credits per action for non-Super-Admin roles.`,
          );
        }
        transactionId = creditsAwarded > 0 ? deterministicTxId : undefined;

        if (creditsAwarded > 0) {
          const effectiveSessionId =
            (taskData.sessionId ? String(taskData.sessionId) : undefined) || activeContext.sessionId;
          const effectiveSessionLabel =
            (taskData.sessionLabel ? String(taskData.sessionLabel) : undefined) ||
            activeContext.sessionLabel;
          // Rules allow creation of this immutable reward alongside the member credit
          // change. An existing reward rejects the entire transaction.
          tx.set(txRef, {
            memberUid,
            memberName: String(subData.memberName || ''),
            type: 'task_reward',
            amount: creditsAwarded,
            taskId,
            submissionId: payload.submissionId,
            ...(taskData.projectId ? { projectId: String(taskData.projectId) } : {}),
            ...(taskData.milestoneId ? { milestoneId: String(taskData.milestoneId) } : {}),
            reason: `Approved task: ${taskData.title}`,
            issuedByUid: user.uid,
            issuedByRole: callerRole,
            ...(effectiveSessionId ? { sessionId: effectiveSessionId } : {}),
            ...(effectiveSessionLabel ? { sessionLabel: effectiveSessionLabel } : {}),
            ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
            ...(activeContext.configVersionNumber
              ? { configVersionNumber: activeContext.configVersionNumber }
              : {}),
            createdAt: now,
          });
        }
      }

      tx.update(submissionRef, {
        status: payload.decision,
        ...(reviewStage ? { stageId: reviewStage.id, stageLabel: reviewStage.label } : {}),
        reviewedByUid: user.uid,
        reviewedByName: reviewerName,
        reviewedAt: now,
        reviewNotes: payload.reviewNotes,
        ...(payload.decision === 'approved'
          ? { creditsAwarded, ...(transactionId ? { creditTransactionId: transactionId } : {}) }
          : {}),
        updatedAt: now,
      });

      tx.update(taskRef, {
        [`assigneeStates.${memberUid}.status`]: payload.decision,
        ...(reviewStage
          ? {
            [`assigneeStates.${memberUid}.currentStageId`]: reviewStage.id,
            [`assigneeStates.${memberUid}.currentStageLabel`]: reviewStage.label,
          }
          : {}),
        [`assigneeStates.${memberUid}.reviewedAt`]: now,
        [`assigneeStates.${memberUid}.updatedAt`]: now,
        [`assigneeStates.${memberUid}.history`]: history,
        ...(payload.decision === 'approved'
          ? {
            [`assigneeStates.${memberUid}.creditsAwarded`]: creditsAwarded,
            ...(transactionId ? { [`assigneeStates.${memberUid}.creditAwardedTxId`]: transactionId } : {}),
          }
          : {}),
        taskCompleted:
          payload.decision === 'approved' &&
          (() => {
            const assignees: string[] = Array.isArray(taskData.assignedTo)
              ? (taskData.assignedTo as string[])
              : Object.keys((taskData.assigneeStates || {}) as Record<string, unknown>);
            return (
              assignees.length > 0 &&
              assignees.every((aUid) =>
                aUid === memberUid
                  ? true
                  : (taskData.assigneeStates as Record<string, { status?: string }> | undefined)?.[aUid]?.status === 'approved',
              )
            );
          })(),
        updatedAt: now,
      });

      if (
        payload.decision === 'approved' && memberTargetSnap.exists() &&
        (creditsAwarded > 0 || callerRole === 'super_admin')
      ) {
        const curStats = (memberTargetSnap.data().stats || {}) as Record<string, unknown>;
        const prevCredits = Number(curStats.totalCredits || 0);
        const newCredits = prevCredits + creditsAwarded;
        const prevCompleted = Number(curStats.completedTasks || 0);
        const newCompleted = state.status !== 'approved' ? prevCompleted + 1 : prevCompleted;
        const prevPending = Number(curStats.pendingTasks || 0);
        const newPending = state.status !== 'approved' ? Math.max(0, prevPending - 1) : prevPending;
        const totalTaskCount = newCompleted + newPending;
        const completionRate = totalTaskCount > 0 ? Math.round((newCompleted / totalTaskCount) * 100) : 0;

        const existingAchievements = Array.isArray(memberTargetSnap.data().achievements)
          ? [...memberTargetSnap.data().achievements]
          : [];
        const existingCodes = new Set(existingAchievements.map((a: Record<string, unknown>) => String(a.badgeCode)));
        for (const milestone of creditPolicy.achievementMilestones || []) {
          if (existingCodes.has(milestone.badgeCode)) continue;
          const meetsCredits = milestone.minCredits !== undefined && newCredits >= milestone.minCredits;
          const meetsTasks =
            milestone.minCompletedTasks !== undefined && newCompleted >= milestone.minCompletedTasks;
          if (meetsCredits || meetsTasks) {
            existingAchievements.push({
              id: `${milestone.badgeCode}_${Date.now()}`,
              badgeCode: milestone.badgeCode,
              title: milestone.title,
              description: milestone.description,
              earnedAt: now,
            });
          }
        }

        tx.update(memberRef, {
          stats: {
            ...curStats,
            totalCredits: newCredits,
            completedTasks: newCompleted,
            pendingTasks: newPending,
            completionRate,
            ...(transactionId ? { lastCreditTxId: transactionId } : {}),
          },
          achievements: existingAchievements,
          updatedAt: now,
        });
      }

      return {
        memberUid,
        taskTitle: String(taskData.title || ''),
        projectId: String(taskData.projectId || ''),
        creditsAwarded,
        transactionId,
      };
    });

    if (txResult.projectId) {
      await syncProjectAggregateSpark(
        txResult.projectId,
        user.uid,
        Boolean(
          callerCtx.permissions['projects.manage'] ||
          callerCtx.permissions['tasks.manage'] ||
          callerCtx.permissions['tasks.view_all'],
        ),
      );
    }

    const reviewNotifType =
      payload.decision === 'approved'
        ? 'submission_approved'
        : payload.decision === 'rejected'
          ? 'submission_rejected'
          : payload.decision === 'under_review'
            ? 'submission_under_review'
            : 'submission_revision';
    await dispatchInAppNotifications({
      recipientUids: [txResult.memberUid],
      type: reviewNotifType,
      category: 'reviews',
      priority: payload.decision === 'revision_required' ? 'urgent' : 'high',
      isMandatory: payload.decision === 'revision_required',
      actorUid: user.uid,
      actorName: reviewerName,
      sourceType: 'submission',
      sourceId: payload.submissionId,
      dedupeKey: `rev_${payload.submissionId}_${payload.decision}_${Date.now()}`,
      title: `Submission ${payload.decision.replace('_', ' ')}: ${txResult.taskTitle}`,
      body:
        payload.decision === 'approved'
          ? `Approved by ${reviewerName}. +${txResult.creditsAwarded} verified credits.`
          : payload.reviewNotes || 'Review status updated.',
      actionRoute: '/my-work',
    }).catch(() => { });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: `submission.${payload.decision}`,
      targetType: 'submission',
      targetId: payload.submissionId,
      details: { memberUid: txResult.memberUid, creditsAwarded: txResult.creditsAwarded },
    });
    return { success: true, creditsAwarded: txResult.creditsAwarded, transactionId: txResult.transactionId };
  },

  async adjustMemberCredits(payload: {
    memberUid: string;
    amount: number;
    reason: string;
    type: 'admin_bonus' | 'admin_deduction' | 'event_contribution';
    eventId?: string;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, activeContext, policy] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'credits.award', 'Credit award permission is required.'),
      getActiveSessionContextSpark(),
      getCreditPolicySpark(),
    ]);
    const callerRole = callerCtx.role;
    if (!Number.isFinite(payload.amount) || payload.amount === 0) {
      throw new Error('Credit amount must be non-zero.');
    }
    const signedAmount = payload.type === 'admin_deduction' ? -Math.abs(payload.amount) : Math.abs(payload.amount);
    if (callerRole !== 'super_admin') {
      if (payload.type === 'admin_deduction') {
        throw new Error('Only Super Admins can deduct member credits.');
      }
      if (Math.abs(signedAmount) > policy.secretaryMaxAwardPerAction) {
        throw new Error(
          `Credit awards are capped at ${policy.secretaryMaxAwardPerAction} credits per adjustment for non-Super-Admin roles.`,
        );
      }
    }
    const txRef = doc(collection(db, COLLECTIONS.CREDIT_TRANSACTIONS));
    const memberRef = doc(db, COLLECTIONS.MEMBERS, payload.memberUid);
    const now = new Date().toISOString();

    await runTransaction(db, async (tx) => {
      const memberSnap = await tx.get(memberRef);
      if (!memberSnap.exists()) throw new Error('Member not found.');
      const curStats = (memberSnap.data().stats || {}) as Record<string, unknown>;
      const prevTotal = Number(curStats.totalCredits || 0);
      const nextTotal = Math.max(0, prevTotal + signedAmount);
      const completedTasks = Number(curStats.completedTasks || 0);

      const existingAchievements = Array.isArray(memberSnap.data().achievements)
        ? [...memberSnap.data().achievements]
        : [];
      const existingCodes = new Set(existingAchievements.map((a: Record<string, unknown>) => String(a.badgeCode)));
      for (const milestone of policy.achievementMilestones || []) {
        if (existingCodes.has(milestone.badgeCode)) continue;
        const meetsCredits = milestone.minCredits !== undefined && nextTotal >= milestone.minCredits;
        const meetsTasks =
          milestone.minCompletedTasks !== undefined && completedTasks >= milestone.minCompletedTasks;
        if (meetsCredits || meetsTasks) {
          existingAchievements.push({
            id: `${milestone.badgeCode}_${Date.now()}`,
            badgeCode: milestone.badgeCode,
            title: milestone.title,
            description: milestone.description,
            earnedAt: now,
          });
        }
      }

      tx.set(txRef, {
        memberUid: payload.memberUid,
        memberName: String(memberSnap.data().name || ''),
        type: payload.type,
        amount: signedAmount,
        ...(payload.eventId ? { eventId: payload.eventId } : {}),
        reason: payload.reason.trim(),
        issuedByUid: user.uid,
        issuedByRole: callerRole,
        ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
        ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
        ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
        ...(activeContext.configVersionNumber
          ? { configVersionNumber: activeContext.configVersionNumber }
          : {}),
        createdAt: now,
      });

      tx.update(memberRef, {
        stats: {
          ...curStats,
          totalCredits: nextTotal,
          lastCreditTxId: txRef.id,
        },
        achievements: existingAchievements,
        updatedAt: now,
      });
    });

    await dispatchInAppNotifications({
      recipientUids: [payload.memberUid],
      type: 'credit_adjusted',
      title: signedAmount > 0 ? 'Credits Awarded' : 'Credit Adjustment Recorded',
      body: `${signedAmount > 0 ? '+' : ''}${signedAmount} credits • ${payload.reason}`,
      actionRoute: '/credits',
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'credit.adjusted',
      targetType: 'credit',
      targetId: txRef.id,
      details: { memberUid: payload.memberUid, amount: signedAmount, reason: payload.reason },
    });
    return { transactionId: txRef.id };
  },

  async publishAnnouncement(payload: {
    announcementId?: string;
    title: string;
    body: string;
    category: SocietyAnnouncement['category'];
    eventId?: string;
    pinned: boolean;
    priority?: 'general' | 'important' | 'urgent';
    requireAcknowledgement?: boolean;
    acknowledgementDeadline?: string;
    audienceScope?: 'all_members' | 'staff_only' | 'project_participants';
    audienceProjectId?: string;
    audienceProjectTitle?: string;
    bumpRevision?: boolean;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, authorSnap, activeContext] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'announcements.manage', 'Announcement permission is required.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getActiveSessionContextSpark(),
    ]);
    const callerRole = callerCtx.role;
    const authorName = authorSnap.exists() ? String(authorSnap.data().name) : user.email || 'Staff';
    const ref = payload.announcementId
      ? doc(db, COLLECTIONS.ANNOUNCEMENTS, payload.announcementId)
      : doc(collection(db, COLLECTIONS.ANNOUNCEMENTS));
    const existingSnap = payload.announcementId ? await getDoc(ref) : null;
    const prevVersion =
      existingSnap && existingSnap.exists()
        ? Math.max(1, Number(existingSnap.data().announcementVersion || 1))
        : 1;
    const nextVersion =
      payload.announcementId && existingSnap?.exists() && payload.bumpRevision
        ? prevVersion + 1
        : prevVersion;
    const now = new Date().toISOString();
    const priority = payload.priority || 'general';
    const audienceScope = payload.audienceScope || 'all_members';

    await setDoc(
      ref,
      {
        title: payload.title.trim(),
        body: payload.body.trim(),
        category: payload.category,
        eventId: payload.eventId || '',
        pinned: payload.pinned,
        priority,
        requireAcknowledgement: Boolean(payload.requireAcknowledgement),
        ...(payload.acknowledgementDeadline ? { acknowledgementDeadline: payload.acknowledgementDeadline } : {}),
        audienceScope,
        ...(audienceScope === 'project_participants' && payload.audienceProjectId
          ? {
            audienceProjectId: payload.audienceProjectId,
            audienceProjectTitle: payload.audienceProjectTitle || '',
          }
          : { audienceProjectId: '', audienceProjectTitle: '' }),
        announcementVersion: nextVersion,
        ...(payload.announcementId && existingSnap?.exists() ? { lastRevisedAt: now } : {}),
        authorUid: user.uid,
        authorName,
        authorRole: callerRole,
        ...(payload.announcementId
          ? {}
          : {
            ...(activeContext.sessionId ? { sessionId: activeContext.sessionId } : {}),
            ...(activeContext.sessionLabel ? { sessionLabel: activeContext.sessionLabel } : {}),
            ...(activeContext.configVersionId ? { configVersionId: activeContext.configVersionId } : {}),
            ...(activeContext.configVersionNumber
              ? { configVersionNumber: activeContext.configVersionNumber }
              : {}),
            publishedAt: now,
          }),
        updatedAt: now,
      },
      { merge: true },
    );

    const shouldNotifyAudience = !payload.announcementId || Boolean(payload.bumpRevision);
    if (shouldNotifyAudience) {
      let recipientUids: string[] = [];
      if (audienceScope === 'staff_only') {
        const staffSnap = await getDocs(
          query(collection(db, COLLECTIONS.MEMBERS), where('role', 'in', ['super_admin', 'secretary'])),
        );
        recipientUids = staffSnap.docs.filter((d) => d.data().status === 'active').map((d) => d.id);
      } else if (audienceScope === 'project_participants' && payload.audienceProjectId) {
        const pSnap = await getDoc(doc(db, COLLECTIONS.PROJECTS, payload.audienceProjectId));
        if (pSnap.exists()) {
          const pData = pSnap.data();
          recipientUids = Array.from(
            new Set([
              ...((pData.coordinatorUids as string[]) || []),
              ...((pData.participantMemberUids as string[]) || []),
            ]),
          );
        }
      } else {
        const membersSnap = await getDocs(
          query(collection(db, COLLECTIONS.MEMBERS), where('status', '==', 'active')),
        );
        recipientUids = membersSnap.docs.map((d) => d.id);
      }

      await dispatchInAppNotifications({
        recipientUids,
        type: payload.requireAcknowledgement ? 'announcement_required' : 'announcement',
        category: 'announcements',
        priority: priority === 'urgent' ? 'urgent' : payload.requireAcknowledgement ? 'high' : 'normal',
        isMandatory: Boolean(payload.requireAcknowledgement || priority === 'urgent'),
        actorUid: user.uid,
        actorName: authorName,
        sourceType: 'announcement',
        sourceId: ref.id,
        dedupeKey: `ann_${ref.id}_v${nextVersion}`,
        excludeUid: user.uid,
        title: `${payload.requireAcknowledgement ? 'Acknowledgement Required: ' : 'Announcement: '}${payload.title}`,
        body: payload.body.slice(0, 140),
        actionRoute: '/announcements',
      });
    }
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'announcement.published',
      targetType: 'announcement',
      targetId: ref.id,
      details: {
        title: payload.title,
        priority,
        audienceScope,
        announcementVersion: nextVersion,
        requireAcknowledgement: Boolean(payload.requireAcknowledgement),
      },
    });
    return { announcementId: ref.id };
  },

  async acknowledgeAnnouncement(payload: { announcementId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [memberSnap, annSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
      getDoc(doc(db, COLLECTIONS.ANNOUNCEMENTS, payload.announcementId)),
    ]);
    if (!memberSnap.exists() || memberSnap.data().status !== 'active') {
      throw new Error('Active society membership is required to record acknowledgement.');
    }
    if (!annSnap.exists()) {
      throw new Error('Announcement not found.');
    }
    const ann = annSnap.data();
    if (!ann.requireAcknowledgement) {
      throw new Error('This announcement does not require explicit acknowledgement.');
    }
    const version = Math.max(1, Number(ann.announcementVersion || 1));
    const ackId = `${payload.announcementId}_v${version}_${user.uid}`;
    const ackRef = doc(db, COLLECTIONS.ANNOUNCEMENT_ACKNOWLEDGEMENTS, ackId);
    const mData = memberSnap.data();
    await setDoc(ackRef, {
      id: ackId,
      announcementId: payload.announcementId,
      announcementVersion: version,
      uid: user.uid,
      memberName: String(mData.name || user.email || 'Member'),
      ...(mData.designation ? { memberDesignation: String(mData.designation) } : {}),
      acknowledgedAt: serverTimestamp(),
    });
    return { ackId, alreadyAcknowledged: false };
  },

  async deleteAnnouncement(payload: { announcementId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    await deleteDoc(doc(db, COLLECTIONS.ANNOUNCEMENTS, payload.announcementId));
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'announcement.deleted',
      targetType: 'announcement',
      targetId: payload.announcementId,
      details: {},
    });
    return { success: true };
  },

  async updateSystemSettings(payload: {
    creditPolicy?: Partial<CreditPolicySettings>;
    portalConfig?: Partial<PortalConfigSettings>;
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    const now = new Date().toISOString();

    if (payload.creditPolicy) {
      await setDoc(
        doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'credit_policy'),
        { ...payload.creditPolicy, updatedAt: now, updatedByUid: user.uid },
        { merge: true },
      );
    }
    if (payload.portalConfig) {
      await setDoc(
        doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'portal_config'),
        { ...payload.portalConfig, updatedAt: now, updatedByUid: user.uid },
        { merge: true },
      );
    }
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'settings.updated',
      targetType: 'settings',
      targetId: 'system_settings',
      details: {},
    });
    return { success: true };
  },

  async saveConfigDraft(payload: {
    draft: DraftPortalConfiguration;
    expectedDraftRevision: number | null;
    dirtySections?: string[];
  }): Promise<{ draftRevision: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerCtx, callerSnap] = await Promise.all([
      assertCallerPermissionSpark(user.uid, 'config.edit_draft', 'Draft editing permission is required.'),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const callerRole = callerCtx.role;

    const callerName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Staff';
    const draftRef = doc(db, COLLECTIONS.CONFIG_DRAFTS, SAMPRITI_SOCIETY_ID);
    const now = new Date().toISOString();

    const nextRevision = await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(draftRef);
      if (existingSnap.exists()) {
        const liveRevision = Number(existingSnap.data().draftRevision || 0);
        if (payload.expectedDraftRevision !== null && liveRevision !== payload.expectedDraftRevision) {
          throw new Error(
            'Draft conflict detected: another administrator modified or published changes. Reload the latest draft before saving.',
          );
        }
        const computedRevision = liveRevision + 1;
        const baseData = existingSnap.data() as DraftPortalConfiguration;
        const nextDraft: DraftPortalConfiguration = {
          ...payload.draft,
          societyId: SAMPRITI_SOCIETY_ID,
          draftRevision: computedRevision,
          lastEditedByUid: user.uid,
          lastEditedByName: callerName,
          lastEditedAt: now,
          dirtySections: payload.dirtySections || payload.draft.dirtySections || ['updated'],
          ...(callerRole !== 'super_admin'
            ? {
              session: baseData.session,
              rolesAndPermissions: baseData.rolesAndPermissions,
              workflowAndCredits: {
                ...payload.draft.workflowAndCredits,
                secretaryMaxAwardPerAction: baseData.workflowAndCredits.secretaryMaxAwardPerAction,
                maxAttachmentSizeMb: baseData.workflowAndCredits.maxAttachmentSizeMb,
                maxAvatarSizeMb: baseData.workflowAndCredits.maxAvatarSizeMb,
              },
            }
            : {}),
        };
        tx.set(draftRef, nextDraft);
        return computedRevision;
      }

      if (callerRole !== 'super_admin') {
        throw new Error('Only a Super Admin can initialize the first configuration draft.');
      }
      const nextDraft: DraftPortalConfiguration = {
        ...payload.draft,
        societyId: SAMPRITI_SOCIETY_ID,
        draftRevision: 1,
        lastEditedByUid: user.uid,
        lastEditedByName: callerName,
        lastEditedAt: now,
        dirtySections: payload.dirtySections || ['initialized'],
      };
      tx.set(draftRef, nextDraft);
      return 1;
    });

    return { draftRevision: nextRevision };
  },

  async publishConfigChanges(payload: {
    draft: DraftPortalConfiguration;
    expectedBaseVersionNumber: number;
    changeSummary: string;
  }): Promise<{ versionId: string; versionNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, callerSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (callerRole !== 'super_admin') {
      throw new Error('Only a Super Admin can publish configuration changes.');
    }

    validateConfigurationForPublish(payload.draft);
    const summary = payload.changeSummary.trim().slice(0, 300) || 'Configuration published';
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Super Admin';
    const publishedRef = doc(db, COLLECTIONS.CONFIG_PUBLISHED, SAMPRITI_SOCIETY_ID);
    const draftRef = doc(db, COLLECTIONS.CONFIG_DRAFTS, SAMPRITI_SOCIETY_ID);
    const livePublishedSnap = await getDoc(publishedRef);
    const liveVersionNumber = livePublishedSnap.exists()
      ? Number(livePublishedSnap.data().publishedVersionNumber || 0)
      : 0;

    if (liveVersionNumber !== payload.expectedBaseVersionNumber) {
      throw new Error(
        `Version conflict: live configuration is now at v${liveVersionNumber}, while your workspace is based on v${payload.expectedBaseVersionNumber}. Reload before publishing.`,
      );
    }

    const nextVersionNumber = liveVersionNumber + 1;
    const versionId = `${SAMPRITI_SOCIETY_ID}_v${String(nextVersionNumber).padStart(4, '0')}`;
    const now = new Date().toISOString();

    const publishedSnapshot: PublishedPortalConfiguration = {
      schemaVersion: payload.draft.schemaVersion || 1,
      societyId: SAMPRITI_SOCIETY_ID,
      publishedVersionId: versionId,
      publishedVersionNumber: nextVersionNumber,
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
      branding: payload.draft.branding,
      session: payload.draft.session,
      taxonomy: payload.draft.taxonomy,
      rolesAndPermissions: payload.draft.rolesAndPermissions,
      workflowAndCredits: payload.draft.workflowAndCredits,
      ...(payload.draft.submissionStorage && { submissionStorage: payload.draft.submissionStorage }),
      navigation: payload.draft.navigation,
    };

    const versionRecord: Omit<ConfigurationVersion, 'id'> = {
      societyId: SAMPRITI_SOCIETY_ID,
      versionNumber: nextVersionNumber,
      changeSummary: summary,
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
      snapshot: publishedSnapshot,
    };

    const updatedDraft: DraftPortalConfiguration = {
      ...publishedSnapshot,
      draftRevision: Number(payload.draft.draftRevision || 0) + 1,
      baseVersionNumber: nextVersionNumber,
      lastEditedByUid: user.uid,
      lastEditedByName: publisherName,
      lastEditedAt: now,
      dirtySections: [],
    };

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.CONFIG_VERSIONS, versionId), versionRecord);
    batch.set(publishedRef, publishedSnapshot);
    batch.set(draftRef, updatedDraft);
    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'config.published',
      targetType: 'config',
      targetId: versionId,
      details: { versionNumber: nextVersionNumber, changeSummary: summary },
    });

    return { versionId, versionNumber: nextVersionNumber };
  },

  async rollbackConfigVersion(payload: {
    targetVersionId: string;
    reason?: string;
  }): Promise<{ versionId: string; versionNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, callerSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (callerRole !== 'super_admin') {
      throw new Error('Only a Super Admin can roll back published configurations.');
    }

    const [targetSnap, livePublishedSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.CONFIG_VERSIONS, payload.targetVersionId)),
      getDoc(doc(db, COLLECTIONS.CONFIG_PUBLISHED, SAMPRITI_SOCIETY_ID)),
    ]);
    if (!targetSnap.exists()) {
      throw new Error('Target configuration version does not exist.');
    }

    const targetVersion = targetSnap.data() as Omit<ConfigurationVersion, 'id'>;
    const restoredSnapshot = targetVersion.snapshot;
    validateConfigurationForPublish(restoredSnapshot);

    const liveVersionNumber = livePublishedSnap.exists()
      ? Number(livePublishedSnap.data().publishedVersionNumber || 0)
      : 0;
    const nextVersionNumber = liveVersionNumber + 1;
    const newVersionId = `${SAMPRITI_SOCIETY_ID}_v${String(nextVersionNumber).padStart(4, '0')}`;
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Super Admin';
    const now = new Date().toISOString();
    const summary =
      payload.reason?.trim().slice(0, 300) ||
      `Rolled back to v${targetVersion.versionNumber} (${targetVersion.changeSummary})`;

    const nextPublished: PublishedPortalConfiguration = {
      ...restoredSnapshot,
      societyId: SAMPRITI_SOCIETY_ID,
      publishedVersionId: newVersionId,
      publishedVersionNumber: nextVersionNumber,
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
    };

    const nextVersionRecord: Omit<ConfigurationVersion, 'id'> = {
      societyId: SAMPRITI_SOCIETY_ID,
      versionNumber: nextVersionNumber,
      changeSummary: summary,
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
      rolledBackFromVersionId: payload.targetVersionId,
      snapshot: nextPublished,
    };

    const draftSnap = await getDoc(doc(db, COLLECTIONS.CONFIG_DRAFTS, SAMPRITI_SOCIETY_ID));
    const currentDraftRev = draftSnap.exists() ? Number(draftSnap.data().draftRevision || 0) : 0;
    const resetDraft: DraftPortalConfiguration = {
      ...createInitialDraftFromPublished(nextPublished),
      draftRevision: currentDraftRev + 1,
      baseVersionNumber: nextVersionNumber,
      lastEditedByUid: user.uid,
      lastEditedByName: publisherName,
      lastEditedAt: now,
      dirtySections: [],
    };

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.CONFIG_VERSIONS, newVersionId), nextVersionRecord);
    batch.set(doc(db, COLLECTIONS.CONFIG_PUBLISHED, SAMPRITI_SOCIETY_ID), nextPublished);
    batch.set(doc(db, COLLECTIONS.CONFIG_DRAFTS, SAMPRITI_SOCIETY_ID), resetDraft);
    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'config.rolled_back',
      targetType: 'config',
      targetId: newVersionId,
      details: {
        versionNumber: nextVersionNumber,
        rolledBackFromVersionId: payload.targetVersionId,
        targetVersionNumber: targetVersion.versionNumber,
      },
    });

    return { versionId: newVersionId, versionNumber: nextVersionNumber };
  },

  async registerFcmToken(payload: { token: string; userAgent: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const tokenHash = await sha256Hex(payload.token);
    await setDoc(doc(db, COLLECTIONS.MEMBERS, user.uid, 'devices', tokenHash), {
      token: payload.token,
      userAgent: payload.userAgent.slice(0, 180),
      updatedAt: new Date().toISOString(),
    });
    return { success: true };
  },

  async createAcademicSession(payload: {
    sessionId: string;
    label: string;
    title: string;
    startDate: string;
    endDate: string;
    description?: string;
    activateImmediately?: boolean;
  }): Promise<{ sessionId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, cfg] = await Promise.all([
      getCallerRole(user.uid),
      getEffectivePublishedConfigSpark(),
    ]);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can create academic sessions.');
    }

    const cleanId = payload.sessionId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-')
      .replace(/-+/g, '-');
    if (cleanId.length < 3) {
      throw new Error('Session ID must contain at least 3 alphanumeric characters.');
    }

    const sessionRef = doc(db, COLLECTIONS.ACADEMIC_SESSIONS, cleanId);
    const pointerRef = doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'active_session');
    const [existingSession, pointerSnap] = await Promise.all([
      getDoc(sessionRef),
      getDoc(pointerRef),
    ]);
    if (existingSession.exists()) {
      throw new Error(`Academic session "${cleanId}" already exists.`);
    }

    const now = new Date().toISOString();
    const shouldActivateFirst = Boolean(payload.activateImmediately);
    if (shouldActivateFirst && pointerSnap.exists()) {
      throw new Error(
        'An active academic session already exists. Use the Annual Rollover workflow to safely close the active session and activate the next one.',
      );
    }

    const sessionDoc: Omit<AcademicSession, 'rollover'> = {
      id: cleanId,
      label: payload.label.trim().slice(0, 40),
      title: payload.title.trim().slice(0, 120),
      startDate: payload.startDate,
      endDate: payload.endDate,
      status: shouldActivateFirst ? 'active' : 'upcoming',
      description: payload.description?.trim().slice(0, 500) || '',
      configVersionId: cfg.publishedVersionId,
      configVersionNumber: cfg.publishedVersionNumber,
      ...(shouldActivateFirst ? { activatedAt: now, activatedByUid: user.uid } : {}),
      createdByUid: user.uid,
      createdAt: now,
      updatedAt: now,
    };

    const batch = writeBatch(db);
    batch.set(sessionRef, sessionDoc);
    if (shouldActivateFirst) {
      batch.set(pointerRef, {
        sessionId: cleanId,
        academicCycle: sessionDoc.label,
        rolloverVersion: 1,
        activatedAt: now,
        activatedByUid: user.uid,
        updatedAt: now,
      });
    }
    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: shouldActivateFirst ? 'session.created_and_activated' : 'session.created',
      targetType: 'session',
      targetId: cleanId,
      details: { label: sessionDoc.label, status: sessionDoc.status },
    });

    return { sessionId: cleanId };
  },

  async saveAnnualRolloverProgress(payload: {
    closingSessionId: string;
    targetNextSessionId: string;
    unfinishedTaskAction: RolloverUnfinishedTaskAction;
    ongoingEventAction: RolloverOngoingEventAction;
    phase: 'preflight_reviewed' | 'snapshots_captured';
    preflightCounts?: {
      unfinishedTasksCount: number;
      ongoingEventsCount: number;
    };
    snapshots?: {
      members: MemberProfile[];
      events: SocietyEvent[];
      tasks: SocietyTask[];
      creditTransactions: CreditTransaction[];
      announcements: SocietyAnnouncement[];
      legacyBaselineSessionId: string;
    };
  }): Promise<{ rollover: AcademicSessionRolloverState }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, closingSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, payload.closingSessionId)),
    ]);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can manage Annual Rollover.');
    }
    if (!closingSnap.exists()) {
      throw new Error('Closing academic session was not found.');
    }
    const closingData = closingSnap.data() as AcademicSession;
    if (closingData.status !== 'active') {
      throw new Error('Only the currently active academic session can run rollover.');
    }

    const now = new Date().toISOString();
    const existing = closingData.rollover;
    const isResuming = Boolean(existing && existing.status === 'in_progress');
    const nextRollover: AcademicSessionRolloverState = {
      status: 'in_progress',
      phase: payload.phase,
      targetNextSessionId: payload.targetNextSessionId,
      unfinishedTaskAction: payload.unfinishedTaskAction,
      ongoingEventAction: payload.ongoingEventAction,
      unfinishedTasksCount:
        payload.preflightCounts?.unfinishedTasksCount ?? existing?.unfinishedTasksCount ?? 0,
      carriedForwardTaskIds: existing?.carriedForwardTaskIds || [],
      ongoingEventsCount:
        payload.preflightCounts?.ongoingEventsCount ?? existing?.ongoingEventsCount ?? 0,
      updatedEventIds: existing?.updatedEventIds || [],
      startedAt: existing?.startedAt || now,
      startedByUid: existing?.startedByUid || user.uid,
      lastStepAt: now,
      resumedCount: isResuming ? (existing?.resumedCount || 0) + 1 : existing?.resumedCount || 0,
    };

    const updates: Record<string, unknown> = {
      rollover: nextRollover,
      updatedAt: now,
    };

    if (payload.phase === 'snapshots_captured' && payload.snapshots) {
      const preflight = computeRolloverPreflight({
        closingSessionId: payload.closingSessionId,
        legacyBaselineSessionId: payload.snapshots.legacyBaselineSessionId,
        events: payload.snapshots.events,
        tasks: payload.snapshots.tasks,
        creditTransactions: payload.snapshots.creditTransactions,
        announcements: payload.snapshots.announcements,
      });
      nextRollover.unfinishedTasksCount = preflight.unfinishedTasks.length;
      nextRollover.ongoingEventsCount = preflight.ongoingEvents.length;

      updates.officeBearersSnapshot = buildOfficeBearersSnapshot(payload.snapshots.members);
      updates.leaderboardSnapshot = computeSessionLeaderboard({
        members: payload.snapshots.members,
        creditTransactions: payload.snapshots.creditTransactions,
        tasks: payload.snapshots.tasks,
        sessionId: payload.closingSessionId,
        legacyBaselineSessionId: payload.snapshots.legacyBaselineSessionId,
      });
      updates.summaryStats = {
        totalEvents: preflight.totalSessionEvents,
        totalTasks: preflight.totalSessionTasks,
        totalCreditsAwarded: preflight.totalSessionCredits,
        totalAnnouncements: preflight.totalSessionAnnouncements,
        activeMemberCount: payload.snapshots.members.filter((m) => m.status === 'active').length,
      };
    }

    await updateDoc(closingSnap.ref, updates);

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: `session.rollover_${payload.phase}`,
      targetType: 'session',
      targetId: payload.closingSessionId,
      details: {
        targetNextSessionId: payload.targetNextSessionId,
        unfinishedTaskAction: payload.unfinishedTaskAction,
        ongoingEventAction: payload.ongoingEventAction,
        resumedCount: nextRollover.resumedCount || 0,
      },
    });

    return { rollover: nextRollover };
  },

  async executeAnnualRollover(payload: {
    closingSessionId: string;
    nextSessionId: string;
    unfinishedTaskAction: RolloverUnfinishedTaskAction;
    ongoingEventAction: RolloverOngoingEventAction;
    expectedRolloverVersion: number;
    members: MemberProfile[];
    events: SocietyEvent[];
    tasks: SocietyTask[];
    creditTransactions: CreditTransaction[];
    announcements: SocietyAnnouncement[];
    legacyBaselineSessionId: string;
  }): Promise<{
    archivedSessionId: string;
    activatedSessionId: string;
    carriedForwardCount: number;
    completedEventsCount: number;
  }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, cfg, closingSnap, nextSnap, pointerSnap] = await Promise.all([
      getCallerRole(user.uid),
      getEffectivePublishedConfigSpark(),
      getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, payload.closingSessionId)),
      getDoc(doc(db, COLLECTIONS.ACADEMIC_SESSIONS, payload.nextSessionId)),
      getDoc(doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'active_session')),
    ]);

    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can execute the Annual Session Rollover.');
    }
    if (!closingSnap.exists()) {
      throw new Error('Closing session not found.');
    }
    if (!nextSnap.exists()) {
      throw new Error('Target upcoming session not found.');
    }
    if (payload.closingSessionId === payload.nextSessionId) {
      throw new Error('Target next session must be different from the active session.');
    }

    const closingData = closingSnap.data() as AcademicSession;
    const nextData = nextSnap.data() as AcademicSession;
    if (closingData.status !== 'active') {
      throw new Error('Closing session is no longer active.');
    }
    if (nextData.status !== 'upcoming') {
      throw new Error('Target session must be in upcoming status before activation.');
    }
    if (!pointerSnap.exists()) {
      throw new Error('Active session pointer missing. Initialize the active session pointer first.');
    }
    const pointerData = pointerSnap.data();
    const liveRolloverVersion = Number(pointerData.rolloverVersion ?? 1);
    if (readActiveSessionIdentity(pointerData).sessionId !== payload.closingSessionId) {
      throw new Error('Active session changed concurrently. Refresh and review before continuing.');
    }
    if (liveRolloverVersion !== payload.expectedRolloverVersion) {
      throw new Error('Another rollover operation updated the active session concurrently.');
    }

    const preflight = computeRolloverPreflight({
      closingSessionId: payload.closingSessionId,
      legacyBaselineSessionId: payload.legacyBaselineSessionId,
      events: payload.events,
      tasks: payload.tasks,
      creditTransactions: payload.creditTransactions,
      announcements: payload.announcements,
    });

    const alreadyCarriedIds = new Set(closingData.rollover?.carriedForwardTaskIds || []);
    const alreadyUpdatedEventIds = new Set(closingData.rollover?.updatedEventIds || []);
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    const carriedTaskIds = [...alreadyCarriedIds];
    const updatedEventIds = [...alreadyUpdatedEventIds];

    if (payload.unfinishedTaskAction === 'carry_forward') {
      for (const task of preflight.unfinishedTasks) {
        if (alreadyCarriedIds.has(task.id)) continue;
        batch.update(doc(db, COLLECTIONS.TASKS, task.id), {
          sessionId: payload.nextSessionId,
          sessionLabel: nextData.label,
          carriedFromSessionId: payload.closingSessionId,
          updatedAt: now,
        });
        carriedTaskIds.push(task.id);
      }
    }

    if (payload.ongoingEventAction === 'mark_completed') {
      for (const ev of preflight.ongoingEvents) {
        if (alreadyUpdatedEventIds.has(ev.id)) continue;
        batch.update(doc(db, COLLECTIONS.EVENTS, ev.id), {
          status: 'completed',
          manualStatusOverride: true,
          updatedAt: now,
        });
        updatedEventIds.push(ev.id);
      }
    }

    const officeBearersSnapshot =
      closingData.officeBearersSnapshot && closingData.officeBearersSnapshot.length > 0
        ? closingData.officeBearersSnapshot
        : buildOfficeBearersSnapshot(payload.members);
    const leaderboardSnapshot = computeSessionLeaderboard({
      members: payload.members,
      creditTransactions: payload.creditTransactions,
      tasks: payload.tasks,
      sessionId: payload.closingSessionId,
      legacyBaselineSessionId: payload.legacyBaselineSessionId,
    });

    const summaryStats = {
      totalEvents: preflight.totalSessionEvents,
      totalTasks: preflight.totalSessionTasks,
      totalCreditsAwarded: preflight.totalSessionCredits,
      totalAnnouncements: preflight.totalSessionAnnouncements,
      activeMemberCount: payload.members.filter((m) => m.status === 'active').length,
    };

    const completedRollover: AcademicSessionRolloverState = {
      status: 'completed',
      phase: 'completed',
      targetNextSessionId: payload.nextSessionId,
      unfinishedTaskAction: payload.unfinishedTaskAction,
      ongoingEventAction: payload.ongoingEventAction,
      unfinishedTasksCount: preflight.unfinishedTasks.length,
      carriedForwardTaskIds: carriedTaskIds,
      ongoingEventsCount: preflight.ongoingEvents.length,
      updatedEventIds,
      startedAt: closingData.rollover?.startedAt || now,
      startedByUid: closingData.rollover?.startedByUid || user.uid,
      lastStepAt: now,
      completedAt: now,
      completedByUid: user.uid,
      resumedCount: closingData.rollover?.resumedCount || 0,
    };

    batch.update(closingSnap.ref, {
      status: 'archived',
      archivedAt: now,
      archivedByUid: user.uid,
      officeBearersSnapshot,
      leaderboardSnapshot,
      summaryStats,
      configVersionId: closingData.configVersionId || cfg.publishedVersionId,
      configVersionNumber: closingData.configVersionNumber || cfg.publishedVersionNumber,
      rollover: completedRollover,
      updatedAt: now,
    });

    batch.update(nextSnap.ref, {
      status: 'active',
      activatedAt: now,
      activatedByUid: user.uid,
      configVersionId: cfg.publishedVersionId,
      configVersionNumber: cfg.publishedVersionNumber,
      updatedAt: now,
    });

    batch.update(pointerSnap.ref, {
      sessionId: payload.nextSessionId,
      academicCycle: nextData.label,
      rolloverVersion: liveRolloverVersion + 1,
      activatedAt: now,
      activatedByUid: user.uid,
      updatedAt: now,
    });

    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'session.annual_rollover_completed',
      targetType: 'session',
      targetId: payload.nextSessionId,
      details: {
        closingSessionId: payload.closingSessionId,
        nextSessionId: payload.nextSessionId,
        carriedForwardCount: carriedTaskIds.length,
        completedEventsCount: updatedEventIds.length,
        totalSessionCreditsPreserved: summaryStats.totalCreditsAwarded,
      },
    });

    return {
      archivedSessionId: payload.closingSessionId,
      activatedSessionId: payload.nextSessionId,
      carriedForwardCount: carriedTaskIds.length,
      completedEventsCount: updatedEventIds.length,
    };
  },

  async saveCustomRoleDefinition(payload: {
    id: string;
    name: string;
    description: string;
    badgeColor: CustomRoleDefinition['badgeColor'];
    defaultDesignation?: string;
    permissions: Partial<Record<PermissionKey, boolean>>;
  }): Promise<{ roleId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can create or edit custom role definitions.');
    }

    const cleanId = payload.id
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_');
    if (cleanId.length < 2) {
      throw new Error('Role ID must contain at least 2 characters.');
    }
    const name = payload.name.trim().slice(0, 80);
    if (name.length < 2) {
      throw new Error('Role name is required.');
    }

    const safePerms: Partial<Record<PermissionKey, boolean>> = {};
    for (const entry of PERMISSION_CATALOG) {
      if (entry.implemented && payload.permissions[entry.key] === true) {
        safePerms[entry.key] = true;
      }
    }

    const roleRef = doc(db, COLLECTIONS.ROLE_DEFINITIONS, cleanId);
    const existing = await getDoc(roleRef);
    const now = new Date().toISOString();

    const docData: CustomRoleDefinition = {
      id: cleanId,
      name,
      description: payload.description.trim().slice(0, 400),
      badgeColor: payload.badgeColor || 'indigo',
      defaultDesignation: payload.defaultDesignation?.trim().slice(0, 120) || '',
      status: 'active',
      permissions: safePerms,
      createdByUid: existing.exists() ? String(existing.data().createdByUid || user.uid) : user.uid,
      createdAt: existing.exists() ? String(existing.data().createdAt || now) : now,
      updatedAt: now,
    };

    await setDoc(roleRef, docData);

    const assigneesSnap = await getDocs(
      query(collection(db, COLLECTIONS.MEMBERS), where('customRoleId', '==', cleanId)),
    );
    if (!assigneesSnap.empty) {
      const batch = writeBatch(db);
      assigneesSnap.docs.forEach((mDoc) => {
        batch.update(mDoc.ref, {
          customRoleName: name,
          customRoleBadgeColor: docData.badgeColor,
          updatedAt: now,
        });
      });
      await batch.commit();
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: existing.exists() ? 'role.updated' : 'role.created',
      targetType: 'role',
      targetId: cleanId,
      details: { name, permissions: safePerms, updatedAssignees: assigneesSnap.size },
    });

    return { roleId: cleanId };
  },

  async archiveCustomRoleDefinition(payload: { roleId: string }): Promise<{ clearedMembers: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can archive custom roles.');
    }

    const roleRef = doc(db, COLLECTIONS.ROLE_DEFINITIONS, payload.roleId);
    const roleSnap = await getDoc(roleRef);
    if (!roleSnap.exists()) {
      throw new Error('Custom role definition not found.');
    }

    const now = new Date().toISOString();
    // 1. Archive role definition immediately so firestore.rules revokes privileges across ALL members instantly.
    await updateDoc(roleRef, {
      status: 'archived',
      archivedAt: now,
      archivedByUid: user.uid,
      updatedAt: now,
    });

    // 2. Clear denormalized member fields in safe chunks below Firestore's 500-op WriteBatch limit.
    const assigneesSnap = await getDocs(
      query(collection(db, COLLECTIONS.MEMBERS), where('customRoleId', '==', payload.roleId)),
    );
    const CHUNK_SIZE = 400;
    for (let i = 0; i < assigneesSnap.docs.length; i += CHUNK_SIZE) {
      const chunk = assigneesSnap.docs.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((mDoc) => {
        batch.update(mDoc.ref, {
          customRoleId: null,
          customRoleName: null,
          customRoleBadgeColor: null,
          updatedAt: now,
        });
      });
      await batch.commit();
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'role.archived',
      targetType: 'role',
      targetId: payload.roleId,
      details: { roleName: String(roleSnap.data().name || payload.roleId), clearedMembers: assigneesSnap.size },
    });

    return { clearedMembers: assigneesSnap.size };
  },

  async assignCustomRoleToMember(payload: {
    targetUid: string;
    customRoleId: string | null;
    updateDesignation?: boolean;
  }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can assign or revoke custom society roles.');
    }

    const targetRef = doc(db, COLLECTIONS.MEMBERS, payload.targetUid);
    const targetSnap = await getDoc(targetRef);
    if (!targetSnap.exists()) {
      throw new Error('Member profile not found.');
    }

    const now = new Date().toISOString();
    let customRoleName: string | null = null;
    let customRoleBadgeColor: CustomRoleDefinition['badgeColor'] | null = null;
    let nextDesignation = String(targetSnap.data().designation || '');

    if (payload.customRoleId) {
      const roleSnap = await getDoc(doc(db, COLLECTIONS.ROLE_DEFINITIONS, payload.customRoleId));
      if (!roleSnap.exists()) {
        throw new Error('Custom role definition does not exist.');
      }
      const rData = roleSnap.data() as CustomRoleDefinition;
      if (rData.status !== 'active') {
        throw new Error('Archived custom roles cannot be assigned.');
      }
      customRoleName = rData.name;
      customRoleBadgeColor = rData.badgeColor;
      if (payload.updateDesignation && rData.defaultDesignation) {
        nextDesignation = rData.defaultDesignation;
      }
    }

    await updateDoc(targetRef, {
      customRoleId: payload.customRoleId || null,
      customRoleName,
      customRoleBadgeColor,
      ...(payload.updateDesignation ? { designation: nextDesignation } : {}),
      updatedAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: payload.customRoleId ? 'role.member_assigned' : 'role.member_revoked',
      targetType: 'member',
      targetId: payload.targetUid,
      details: { customRoleId: payload.customRoleId, customRoleName },
    });

    return { success: true };
  },

  async initializeDefaultWorkflowTemplates(): Promise<{ seededCount: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, callerSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can initialize default workflow templates.');
    }

    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Super Admin';
    const existingSnap = await getDocs(collection(db, COLLECTIONS.WORKFLOW_TEMPLATES));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    let seededCount = 0;

    for (const item of BUILTIN_WORKFLOW_TEMPLATES) {
      if (existingIds.has(item.id)) continue;
      const versionId = `${item.id}_v0001`;
      const indexedDef = withWorkflowRuleIndex(item.definition);
      batch.set(doc(db, COLLECTIONS.WORKFLOW_VERSIONS, versionId), {
        templateId: item.id,
        templateName: indexedDef.name,
        versionNumber: 1,
        changeSummary: 'Initial built-in workflow template',
        definition: indexedDef,
        publishedAt: now,
        publishedByUid: user.uid,
        publishedByName: publisherName,
      });
      batch.set(doc(db, COLLECTIONS.WORKFLOW_TEMPLATES, item.id), {
        id: item.id,
        name: indexedDef.name,
        description: indexedDef.description,
        category: indexedDef.category,
        status: 'published',
        draft: indexedDef,
        latestVersionNumber: 1,
        latestPublishedVersionId: versionId,
        latestPublishedDefinition: indexedDef,
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        publishedByUid: user.uid,
      });
      seededCount += 1;
    }

    if (seededCount > 0) {
      await batch.commit();
      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerRole,
        action: 'workflow.defaults_initialized',
        targetType: 'workflow',
        targetId: 'builtins',
        details: { seededCount },
      });
    }

    return { seededCount };
  },

  async saveWorkflowTemplateDraft(payload: {
    templateId: string;
    definition: WorkflowTemplateDefinition;
  }): Promise<{ templateId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'config.edit_draft',
      'Draft editing permission is required to save workflow templates.',
    );
    const callerRole = callerCtx.role;

    const cleanId = payload.templateId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_');
    if (cleanId.length < 2) {
      throw new Error('Template ID must contain at least 2 characters.');
    }

    assertValidWorkflowDefinition(payload.definition);
    const normalizedDef = withWorkflowRuleIndex(payload.definition);

    const ref = doc(db, COLLECTIONS.WORKFLOW_TEMPLATES, cleanId);
    const existing = await getDoc(ref);
    const now = new Date().toISOString();

    if (!existing.exists()) {
      if (callerRole !== 'super_admin') {
        throw new Error('Only Super Admins may initialize brand-new workflow templates.');
      }
      await setDoc(ref, {
        id: cleanId,
        name: normalizedDef.name,
        description: normalizedDef.description,
        category: normalizedDef.category,
        status: 'draft',
        draft: normalizedDef,
        latestVersionNumber: 0,
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
      });
    } else {
      if (existing.data().status === 'archived') {
        throw new Error('Archived workflow templates cannot be edited. Duplicate it to a new template instead.');
      }
      await updateDoc(ref, {
        name: normalizedDef.name,
        description: normalizedDef.description,
        category: normalizedDef.category,
        draft: normalizedDef,
        updatedAt: now,
      });
    }

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'workflow.draft_saved',
      targetType: 'workflow',
      targetId: cleanId,
      details: { name: payload.definition.name, stageCount: payload.definition.stages.length },
    });

    return { templateId: cleanId };
  },

  async publishWorkflowTemplate(payload: {
    templateId: string;
    definition: WorkflowTemplateDefinition;
    changeSummary?: string;
  }): Promise<{ versionId: string; versionNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, callerSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can publish workflow template versions.');
    }

    assertValidWorkflowDefinition(payload.definition);
    const normalizedDef = withWorkflowRuleIndex(payload.definition);

    const cleanId = payload.templateId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .replace(/_+/g, '_');
    const templateRef = doc(db, COLLECTIONS.WORKFLOW_TEMPLATES, cleanId);
    const templateSnap = await getDoc(templateRef);
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Super Admin';
    const currentVersion = templateSnap.exists() ? Number(templateSnap.data().latestVersionNumber || 0) : 0;
    const nextVersion = currentVersion + 1;
    const versionId = `${cleanId}_v${String(nextVersion).padStart(4, '0')}`;
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.WORKFLOW_VERSIONS, versionId), {
      templateId: cleanId,
      templateName: normalizedDef.name,
      versionNumber: nextVersion,
      changeSummary: payload.changeSummary?.trim().slice(0, 240) || `Published v${nextVersion}`,
      definition: normalizedDef,
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
    });

    if (templateSnap.exists()) {
      batch.update(templateRef, {
        name: normalizedDef.name,
        description: normalizedDef.description,
        category: normalizedDef.category,
        status: 'published',
        draft: normalizedDef,
        latestVersionNumber: nextVersion,
        latestPublishedVersionId: versionId,
        latestPublishedDefinition: normalizedDef,
        publishedAt: now,
        publishedByUid: user.uid,
        updatedAt: now,
      });
    } else {
      batch.set(templateRef, {
        id: cleanId,
        name: normalizedDef.name,
        description: normalizedDef.description,
        category: normalizedDef.category,
        status: 'published',
        draft: normalizedDef,
        latestVersionNumber: nextVersion,
        latestPublishedVersionId: versionId,
        latestPublishedDefinition: normalizedDef,
        createdByUid: user.uid,
        createdAt: now,
        updatedAt: now,
        publishedAt: now,
        publishedByUid: user.uid,
      });
    }

    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'workflow.published',
      targetType: 'workflow',
      targetId: versionId,
      details: { templateId: cleanId, versionNumber: nextVersion, name: payload.definition.name },
    });

    return { versionId, versionNumber: nextVersion };
  },

  async rollbackWorkflowTemplate(payload: {
    targetVersionId: string;
  }): Promise<{ versionId: string; versionNumber: number }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, callerSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can roll back workflow versions.');
    }

    const verSnap = await getDoc(doc(db, COLLECTIONS.WORKFLOW_VERSIONS, payload.targetVersionId));
    if (!verSnap.exists()) {
      throw new Error('Workflow version not found.');
    }
    const targetVer = verSnap.data() as Omit<WorkflowVersion, 'id'>;
    assertValidWorkflowDefinition(targetVer.definition);
    const normalizedDef = withWorkflowRuleIndex(targetVer.definition);

    const templateRef = doc(db, COLLECTIONS.WORKFLOW_TEMPLATES, targetVer.templateId);
    const templateSnap = await getDoc(templateRef);
    const currentVersion = templateSnap.exists() ? Number(templateSnap.data().latestVersionNumber || 0) : targetVer.versionNumber;
    const nextVersion = currentVersion + 1;
    const newVersionId = `${targetVer.templateId}_v${String(nextVersion).padStart(4, '0')}`;
    const publisherName = callerSnap.exists() ? String(callerSnap.data().name || '') : user.email || 'Super Admin';
    const now = new Date().toISOString();

    const batch = writeBatch(db);
    batch.set(doc(db, COLLECTIONS.WORKFLOW_VERSIONS, newVersionId), {
      templateId: targetVer.templateId,
      templateName: normalizedDef.name,
      versionNumber: nextVersion,
      changeSummary: `Rolled back to v${targetVer.versionNumber} (${targetVer.changeSummary})`,
      definition: normalizedDef,
      rolledBackFromVersionId: payload.targetVersionId,
      publishedAt: now,
      publishedByUid: user.uid,
      publishedByName: publisherName,
    });
    batch.update(templateRef, {
      name: normalizedDef.name,
      description: normalizedDef.description,
      category: normalizedDef.category,
      status: 'published',
      draft: normalizedDef,
      latestVersionNumber: nextVersion,
      latestPublishedVersionId: newVersionId,
      latestPublishedDefinition: normalizedDef,
      publishedAt: now,
      publishedByUid: user.uid,
      updatedAt: now,
    });
    await batch.commit();

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'workflow.rolled_back',
      targetType: 'workflow',
      targetId: newVersionId,
      details: {
        templateId: targetVer.templateId,
        targetVersionNumber: targetVer.versionNumber,
        newVersionNumber: nextVersion,
      },
    });

    return { versionId: newVersionId, versionNumber: nextVersion };
  },

  async archiveWorkflowTemplate(payload: { templateId: string }): Promise<{ success: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    if (callerRole !== 'super_admin') {
      throw new Error('Only Super Admins can archive workflow templates.');
    }

    const templateRef = doc(db, COLLECTIONS.WORKFLOW_TEMPLATES, payload.templateId);
    const snap = await getDoc(templateRef);
    if (!snap.exists()) {
      throw new Error('Workflow template not found.');
    }

    const now = new Date().toISOString();
    await updateDoc(templateRef, {
      status: 'archived',
      archivedAt: now,
      archivedByUid: user.uid,
      updatedAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'workflow.archived',
      targetType: 'workflow',
      targetId: payload.templateId,
      details: { name: String(snap.data().name || payload.templateId) },
    });

    return { success: true };
  },
};
