import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import { DEFAULT_CREDIT_POLICY } from '@/services/db/admin.repo';
import type {
  AttachmentRef,
  CreditPolicySettings,
  EventScheduleItem,
  EventStatus,
  MemberStatus,
  PortalConfigSettings,
  SocietyAnnouncement,
  SocietyEvent,
  TaskPriority,
  TaskWorkflowStatus,
  UserRole,
} from '@/types/domain';

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 24);
}

function getCallerIdentity() {
  const { auth } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication is required.');
  }
  return user;
}

async function getCallerRole(uid: string): Promise<UserRole> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.MEMBERS, uid));
  if (!snap.exists()) return 'member';
  return (snap.data().role as UserRole) || 'member';
}

async function writeAudit(params: {
  actorUid: string;
  actorEmail?: string | null;
  actorRole: UserRole;
  action: string;
  targetType: 'member' | 'task' | 'submission' | 'event' | 'credit' | 'announcement' | 'settings';
  targetId: string;
  details: Record<string, unknown>;
}) {
  const { db } = getFirebaseClient();
  await addDoc(collection(db, COLLECTIONS.AUDIT_LOGS), {
    actorUid: params.actorUid,
    actorEmail: params.actorEmail || '',
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    details: params.details,
    createdAt: new Date().toISOString(),
  }).catch(() => {
    // Non-fatal if audit log write is restricted
  });
}

async function dispatchInAppNotifications(params: {
  recipientUids: string[];
  type: string;
  title: string;
  body: string;
  actionRoute: string;
}) {
  const unique = Array.from(new Set(params.recipientUids.filter(Boolean)));
  if (unique.length === 0) return;

  const { db } = getFirebaseClient();
  const batch = writeBatch(db);
  const now = new Date().toISOString();

  for (const uid of unique) {
    const ref = doc(collection(db, COLLECTIONS.NOTIFICATIONS));
    batch.set(ref, {
      recipientUid: uid,
      type: params.type,
      title: params.title,
      body: params.body,
      actionRoute: params.actionRoute,
      read: false,
      createdAt: now,
    });
  }
  await batch.commit();
}

async function recalculateMemberStatsSpark(uid: string): Promise<void> {
  const { db } = getFirebaseClient();
  const memberRef = doc(db, COLLECTIONS.MEMBERS, uid);
  const [memberSnap, tasksSnap, txSnap, eventsSnap, policySnap] = await Promise.all([
    getDoc(memberRef),
    getDocs(query(collection(db, COLLECTIONS.TASKS), where('assignedTo', 'array-contains', uid))),
    getDocs(query(collection(db, COLLECTIONS.CREDIT_TRANSACTIONS), where('memberUid', '==', uid))),
    getDocs(query(collection(db, COLLECTIONS.EVENTS), where('organizerUids', 'array-contains', uid))),
    getDoc(doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'credit_policy')),
  ]);

  if (!memberSnap.exists()) return;

  let completedTasks = 0;
  let pendingTasks = 0;
  let overdueTasks = 0;
  const nowMs = Date.now();

  tasksSnap.docs.forEach((d) => {
    const data = d.data();
    const state = (data.assigneeStates || {})[uid] || { status: 'assigned' };
    const st = String(state.status || 'assigned');
    if (st === 'approved') {
      completedTasks += 1;
    } else {
      pendingTasks += 1;
      const deadlineMs = new Date(String(data.deadline || '')).getTime();
      if (!Number.isNaN(deadlineMs) && nowMs > deadlineMs && st !== 'submitted' && st !== 'under_review') {
        overdueTasks += 1;
      }
    }
  });

  const totalTasks = completedTasks + pendingTasks;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  let totalCredits = 0;
  txSnap.docs.forEach((d) => {
    totalCredits += Number(d.data().amount || 0);
  });
  totalCredits = Math.max(0, totalCredits);

  const policy = policySnap.exists()
    ? { ...DEFAULT_CREDIT_POLICY, ...(policySnap.data() as Partial<CreditPolicySettings>) }
    : DEFAULT_CREDIT_POLICY;

  const existingAchievements = Array.isArray(memberSnap.data().achievements)
    ? [...memberSnap.data().achievements]
    : [];
  const existingCodes = new Set(existingAchievements.map((a) => String(a.badgeCode)));
  const nowIso = new Date().toISOString();

  for (const milestone of policy.achievementMilestones || []) {
    if (existingCodes.has(milestone.badgeCode)) continue;
    const meetsCredits = milestone.minCredits !== undefined && totalCredits >= milestone.minCredits;
    const meetsTasks =
      milestone.minCompletedTasks !== undefined && completedTasks >= milestone.minCompletedTasks;
    if (meetsCredits || meetsTasks) {
      existingAchievements.push({
        id: `${milestone.badgeCode}_${Date.now()}`,
        badgeCode: milestone.badgeCode,
        title: milestone.title,
        description: milestone.description,
        earnedAt: nowIso,
      });
    }
  }

  await updateDoc(memberRef, {
    stats: {
      totalCredits,
      completedTasks,
      pendingTasks,
      overdueTasks,
      completionRate,
      eventsParticipated: eventsSnap.size,
    },
    achievements: existingAchievements,
    updatedAt: nowIso,
  });
}

export const sparkBackendApi = {
  async syncSelfMemberProfile(payload: {
    name?: string;
    designation?: string;
    batchOrDepartment?: string;
    phone?: string;
    bio?: string;
    avatarUrl?: string;
    avatarStoragePath?: string;
  }): Promise<{ created: boolean; role: UserRole; pendingVerifiedRole?: UserRole | null }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const normalizedEmail = (user.email || '').trim().toLowerCase();
    const memberRef = doc(db, COLLECTIONS.MEMBERS, user.uid);
    const inviteRef = normalizedEmail ? doc(db, COLLECTIONS.MEMBER_INVITES, normalizedEmail) : null;
    const bootstrapRef = doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'bootstrap');

    const [memberSnap, inviteSnap, bootstrapSnap] = await Promise.all([
      getDoc(memberRef),
      inviteRef ? getDoc(inviteRef).catch(() => null) : Promise.resolve(null),
      getDoc(bootstrapRef).catch(() => null),
    ]);

    const now = new Date().toISOString();
    let matchedRole: UserRole | null = null;
    let matchedInvite: Record<string, unknown> | null = null;
    let pendingVerifiedRole: UserRole | null = null;

    if (bootstrapSnap && bootstrapSnap.exists()) {
      const bootEmail = String(bootstrapSnap.data().superAdminEmail || '').trim().toLowerCase();
      if (bootEmail && bootEmail === normalizedEmail) {
        if (user.emailVerified) {
          matchedRole = 'super_admin';
        } else {
          pendingVerifiedRole = 'super_admin';
        }
      }
    }

    if (!matchedRole && inviteSnap && inviteSnap.exists() && !inviteSnap.data().claimedByUid) {
      const inv = inviteSnap.data();
      const invRole = inv.role as UserRole;
      if (invRole === 'member' || user.emailVerified) {
        matchedRole = invRole;
        matchedInvite = inv;
      } else {
        pendingVerifiedRole = invRole;
      }
    }

    if (!memberSnap.exists()) {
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
            ? 'Super Admin / Chief Editor'
            : initialRole === 'secretary'
              ? 'Society Secretary'
              : 'Editorial Member'),
      );

      await setDoc(memberRef, {
        uid: user.uid,
        name: displayName.slice(0, 120),
        email: user.email || '',
        role: initialRole,
        designation,
        batchOrDepartment: matchedInvite?.batchOrDepartment
          ? String(matchedInvite.batchOrDepartment)
          : '',
        phone: '',
        bio: '',
        avatarUrl: user.photoURL || '',
        joinedAt: now,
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
        updatedAt: now,
      });

      if (inviteRef && matchedInvite) {
        await updateDoc(inviteRef, { claimedByUid: user.uid, claimedAt: now }).catch(() => {});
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
    if (existing.status === 'suspended') {
      throw new Error('Your SAMPRITI portal membership is suspended.');
    }

    let currentRole = (existing.role as UserRole) || 'member';
    if (matchedRole && matchedRole !== currentRole) {
      currentRole = matchedRole;
      await updateDoc(memberRef, {
        role: matchedRole,
        ...(matchedInvite?.designation ? { designation: String(matchedInvite.designation) } : {}),
        updatedAt: now,
      });
      if (inviteRef && matchedInvite) {
        await updateDoc(inviteRef, { claimedByUid: user.uid, claimedAt: now }).catch(() => {});
      }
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
      if (payload.designation !== undefined) updates.designation = payload.designation.trim().slice(0, 120);
      if (payload.batchOrDepartment !== undefined) updates.batchOrDepartment = payload.batchOrDepartment.trim().slice(0, 120);
      if (payload.phone !== undefined) updates.phone = payload.phone.trim().slice(0, 32);
      if (payload.bio !== undefined) updates.bio = payload.bio.trim().slice(0, 800);
      if (payload.avatarUrl !== undefined) updates.avatarUrl = payload.avatarUrl.trim().slice(0, 500);
      if (payload.avatarStoragePath !== undefined) updates.avatarStoragePath = payload.avatarStoragePath.trim().slice(0, 300);
      await updateDoc(memberRef, updates);
    }

    return {
      created: false,
      role: currentRole,
      pendingVerifiedRole,
    };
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
    const callerRole = await getCallerRole(user.uid);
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

    const updates: Record<string, unknown> = {
      role: payload.role,
      status: payload.status || 'active',
      updatedAt: new Date().toISOString(),
    };
    if (payload.designation) updates.designation = payload.designation;

    await updateDoc(doc(db, COLLECTIONS.MEMBERS, payload.targetUid), updates);
    await dispatchInAppNotifications({
      recipientUids: [payload.targetUid],
      type: 'role_changed',
      title: 'Society Role Updated',
      body: `Your SAMPRITI portal role is now ${payload.role.replace('_', ' ')}.`,
      actionRoute: `/members/${payload.targetUid}`,
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'member.role_assigned',
      targetType: 'member',
      targetId: payload.targetUid,
      details: { role: payload.role, status: payload.status || 'active' },
    });
    return { success: true };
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
    const callerRole = await getCallerRole(user.uid);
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
        ...(payload.eventId ? {} : { createdByUid: user.uid, createdAt: nowIso }),
      },
      { merge: true },
    );

    await Promise.all(payload.organizerUids.map((u) => recalculateMemberStatsSpark(u)));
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
    const callerRole = await getCallerRole(user.uid);
    const leaderUid = payload.leaderUid?.trim() || '';
    const memberUids = Array.from(
      new Set([...(leaderUid ? [leaderUid] : []), ...payload.memberUids.filter(Boolean)]),
    );
    if (memberUids.length === 0) {
      throw new Error('Select a team leader or at least one team member.');
    }
    const effectiveLeader = leaderUid || memberUids[0];

    const ref = payload.teamId
      ? doc(db, COLLECTIONS.TEAMS, payload.teamId)
      : doc(collection(db, COLLECTIONS.TEAMS));
    const existing = payload.teamId ? await getDoc(ref) : null;
    const now = new Date().toISOString();

    await setDoc(
      ref,
      {
        name: payload.name.trim(),
        description: payload.description?.trim() || '',
        leaderUid: effectiveLeader,
        memberUids,
        updatedAt: now,
        createdByUid: existing?.exists() ? existing.data().createdByUid : user.uid,
        createdAt: existing?.exists() ? existing.data().createdAt : now,
      },
    );

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: payload.teamId ? 'team.updated' : 'team.created',
      targetType: 'task',
      targetId: ref.id,
      details: { name: payload.name, leaderUid: effectiveLeader, memberCount: memberUids.length },
    });

    return { teamId: ref.id };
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
    teamId?: string;
    teamName?: string;
    leaderUid?: string;
    assignedTo: string[];
    priority: TaskPriority;
    deadline: string;
    creditValue: number;
    attachments?: AttachmentRef[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    const ref = payload.taskId
      ? doc(db, COLLECTIONS.TASKS, payload.taskId)
      : doc(collection(db, COLLECTIONS.TASKS));
    const existing = payload.taskId ? await getDoc(ref) : null;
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

    const existingData = existing && existing.exists() ? existing.data() : null;
    const previousAssigned: string[] = Array.isArray(existingData?.assignedTo)
      ? existingData!.assignedTo
      : [];
    const existingStates = (existingData?.assigneeStates || {}) as Record<string, unknown>;
    const assigneeStates: Record<string, unknown> = {};
    const newlyAssigned: string[] = [];

    for (const uid of assignedTo) {
      if (existingStates[uid]) {
        assigneeStates[uid] = existingStates[uid];
      } else {
        newlyAssigned.push(uid);
        assigneeStates[uid] = {
          uid,
          status: 'assigned',
          updatedAt: now,
          creditsAwarded: 0,
          history: [{ status: 'assigned', actorUid: user.uid, note: 'Task assigned', timestamp: now }],
        };
      }
    }

    const removedUids = previousAssigned.filter((u) => !assignedTo.includes(u));

    await setDoc(ref, {
      title: payload.title.trim(),
      description: payload.description.trim(),
      instructions: payload.instructions?.trim() || '',
      eventId: payload.eventId || '',
      teamId: payload.teamId || '',
      teamName,
      leaderUid,
      assignedTo,
      priority: payload.priority,
      deadline: new Date(payload.deadline).toISOString(),
      creditValue: payload.creditValue,
      attachments: payload.attachments || [],
      assigneeStates,
      ...(existingData?.overdueReminderSentAt ? { overdueReminderSentAt: existingData.overdueReminderSentAt } : {}),
      ...(existingData?.dueSoonReminderSentAt ? { dueSoonReminderSentAt: existingData.dueSoonReminderSentAt } : {}),
      updatedAt: now,
      createdByUid: existingData?.createdByUid || user.uid,
      createdAt: existingData?.createdAt || now,
    });

    const impactedUids = Array.from(new Set([...assignedTo, ...removedUids]));
    await Promise.all(impactedUids.map((u) => recalculateMemberStatsSpark(u)));
    if (newlyAssigned.length > 0) {
      const nonLeaders = newlyAssigned.filter((u) => u !== leaderUid);
      if (nonLeaders.length > 0) {
        await dispatchInAppNotifications({
          recipientUids: nonLeaders,
          type: 'task_assigned',
          title: `New Task Assigned: ${payload.title}`,
          body: `${teamName ? `Team: ${teamName} • ` : ''}Priority: ${payload.priority.toUpperCase()} • ${payload.creditValue} credits`,
          actionRoute: '/tasks',
        });
      }
      if (leaderUid && newlyAssigned.includes(leaderUid)) {
        await dispatchInAppNotifications({
          recipientUids: [leaderUid],
          type: 'task_assigned',
          title: `Team Leader Assignment: ${payload.title}`,
          body: `You are leading ${teamName || 'this task team'} (${assignedTo.length} members) • ${payload.creditValue} credits`,
          actionRoute: '/tasks',
        });
      }
    }
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: existingData ? 'task.updated' : 'task.created',
      targetType: 'task',
      targetId: ref.id,
      details: { title: payload.title, assignedTo, removedUids, teamName, leaderUid },
    });
    return { taskId: ref.id };
  },

  async deleteTask(payload: { taskId: string }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerRole = await getCallerRole(user.uid);
    const ref = doc(db, COLLECTIONS.TASKS, payload.taskId);
    const snap = await getDoc(ref);
    const assignedTo: string[] = snap.exists() && Array.isArray(snap.data().assignedTo)
      ? snap.data().assignedTo
      : [];
    await deleteDoc(ref);
    await Promise.all(assignedTo.map((u) => recalculateMemberStatsSpark(u)));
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
    const state = (snap.data().assigneeStates || {})[user.uid];
    if (!state) throw new Error('Not assigned to this task.');

    const now = new Date().toISOString();
    const history = Array.isArray(state.history) ? [...state.history] : [];
    history.push({ status: payload.status, actorUid: user.uid, note: payload.note || '', timestamp: now });

    await updateDoc(taskRef, {
      [`assigneeStates.${user.uid}.status`]: payload.status,
      [`assigneeStates.${user.uid}.updatedAt`]: now,
      [`assigneeStates.${user.uid}.history`]: history,
      updatedAt: now,
    });
    return { success: true };
  },

  async submitTaskWork(payload: {
    taskId: string;
    summary: string;
    externalLinks?: string[];
    attachments: AttachmentRef[];
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [taskSnap, memberSnap] = await Promise.all([
      getDoc(doc(db, COLLECTIONS.TASKS, payload.taskId)),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    if (!taskSnap.exists()) throw new Error('Task not found.');
    const taskData = taskSnap.data();
    const state = (taskData.assigneeStates || {})[user.uid];
    if (!state) throw new Error('Not assigned to this task.');

    const memberName = memberSnap.exists() ? String(memberSnap.data().name) : user.email || 'Member';
    const now = new Date().toISOString();
    const subRef = doc(collection(db, COLLECTIONS.TASK_SUBMISSIONS));

    await setDoc(subRef, {
      taskId: payload.taskId,
      taskTitle: String(taskData.title || ''),
      memberUid: user.uid,
      memberName,
      teamName: taskData.teamName ? String(taskData.teamName) : '',
      isTeamLeaderSubmission: taskData.leaderUid === user.uid,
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
      note: 'Work submitted for review',
      timestamp: now,
    });

    await updateDoc(taskSnap.ref, {
      [`assigneeStates.${user.uid}.status`]: 'submitted',
      [`assigneeStates.${user.uid}.submittedAt`]: now,
      [`assigneeStates.${user.uid}.updatedAt`]: now,
      [`assigneeStates.${user.uid}.latestSubmissionId`]: subRef.id,
      [`assigneeStates.${user.uid}.history`]: history,
      updatedAt: now,
    });

    const staffSnap = await getDocs(
      query(collection(db, COLLECTIONS.MEMBERS), where('role', 'in', ['super_admin', 'secretary'])),
    );
    await dispatchInAppNotifications({
      recipientUids: staffSnap.docs.map((d) => d.id).filter((id) => id !== user.uid),
      type: 'submission_received',
      title: `Submission Ready: ${taskData.title}`,
      body: `${memberName} submitted work for review.`,
      actionRoute: '/tasks',
    });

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
    const [callerRole, reviewerSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const reviewerName = reviewerSnap.exists() ? String(reviewerSnap.data().name) : user.email || 'Reviewer';
    const submissionRef = doc(db, COLLECTIONS.TASK_SUBMISSIONS, payload.submissionId);

    const txResult = await runTransaction(db, async (tx) => {
      const subSnap = await tx.get(submissionRef);
      if (!subSnap.exists()) throw new Error('Submission not found.');
      const subData = subSnap.data();
      const taskId = String(subData.taskId);
      const memberUid = String(subData.memberUid);
      if (memberUid === user.uid) throw new Error('You cannot review your own submission.');

      const taskRef = doc(db, COLLECTIONS.TASKS, taskId);
      const taskSnap = await tx.get(taskRef);
      if (!taskSnap.exists()) throw new Error('Task not found.');
      const taskData = taskSnap.data();
      const state = (taskData.assigneeStates || {})[memberUid];
      if (!state) throw new Error('Assignee state missing.');

      const now = new Date().toISOString();
      const history = Array.isArray(state.history) ? [...state.history] : [];
      history.push({
        status: payload.decision,
        actorUid: user.uid,
        actorName: reviewerName,
        note: payload.reviewNotes || `Marked as ${payload.decision}`,
        timestamp: now,
      });

      let creditsAwarded = 0;
      let transactionId: string | undefined;

      if (payload.decision === 'approved') {
        const deterministicTxId = `task_${taskId}_${memberUid}`;
        const txRef = doc(db, COLLECTIONS.CREDIT_TRANSACTIONS, deterministicTxId);
        const existingTx = await tx.get(txRef);
        if (existingTx.exists() || state.creditAwardedTxId) {
          throw new Error('Credits have already been awarded for this task and member.');
        }
        creditsAwarded =
          payload.awardedCreditsOverride !== undefined
            ? payload.awardedCreditsOverride
            : Number(taskData.creditValue || 0);
        transactionId = deterministicTxId;

        if (creditsAwarded > 0) {
          tx.set(txRef, {
            memberUid,
            memberName: String(subData.memberName || ''),
            type: 'task_reward',
            amount: creditsAwarded,
            taskId,
            submissionId: payload.submissionId,
            reason: `Approved task: ${taskData.title}`,
            issuedByUid: user.uid,
            issuedByRole: callerRole,
            createdAt: now,
          });
        }
      }

      tx.update(submissionRef, {
        status: payload.decision,
        reviewedByUid: user.uid,
        reviewedByName: reviewerName,
        reviewedAt: now,
        reviewNotes: payload.reviewNotes,
        ...(payload.decision === 'approved' ? { creditsAwarded, creditTransactionId: transactionId } : {}),
        updatedAt: now,
      });

      tx.update(taskRef, {
        [`assigneeStates.${memberUid}.status`]: payload.decision,
        [`assigneeStates.${memberUid}.reviewedAt`]: now,
        [`assigneeStates.${memberUid}.updatedAt`]: now,
        [`assigneeStates.${memberUid}.history`]: history,
        ...(payload.decision === 'approved'
          ? {
              [`assigneeStates.${memberUid}.creditsAwarded`]: creditsAwarded,
              [`assigneeStates.${memberUid}.creditAwardedTxId`]: transactionId,
            }
          : {}),
        updatedAt: now,
      });

      return { memberUid, taskTitle: String(taskData.title || ''), creditsAwarded, transactionId };
    });

    await recalculateMemberStatsSpark(txResult.memberUid);
    await dispatchInAppNotifications({
      recipientUids: [txResult.memberUid],
      type: payload.decision === 'approved' ? 'submission_approved' : 'submission_revision',
      title: `Submission ${payload.decision.replace('_', ' ')}: ${txResult.taskTitle}`,
      body:
        payload.decision === 'approved'
          ? `Approved by ${reviewerName}. +${txResult.creditsAwarded} verified credits.`
          : payload.reviewNotes || 'Review status updated.',
      actionRoute: '/tasks',
    });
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
    const callerRole = await getCallerRole(user.uid);
    const signedAmount = payload.type === 'admin_deduction' ? -Math.abs(payload.amount) : Math.abs(payload.amount);
    const txRef = doc(collection(db, COLLECTIONS.CREDIT_TRANSACTIONS));
    const memberSnap = await getDoc(doc(db, COLLECTIONS.MEMBERS, payload.memberUid));
    if (!memberSnap.exists()) throw new Error('Member not found.');

    await setDoc(txRef, {
      memberUid: payload.memberUid,
      memberName: String(memberSnap.data().name || ''),
      type: payload.type,
      amount: signedAmount,
      ...(payload.eventId ? { eventId: payload.eventId } : {}),
      reason: payload.reason.trim(),
      issuedByUid: user.uid,
      issuedByRole: callerRole,
      createdAt: new Date().toISOString(),
    });

    await recalculateMemberStatsSpark(payload.memberUid);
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
  }) {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const [callerRole, authorSnap] = await Promise.all([
      getCallerRole(user.uid),
      getDoc(doc(db, COLLECTIONS.MEMBERS, user.uid)),
    ]);
    const authorName = authorSnap.exists() ? String(authorSnap.data().name) : user.email || 'Staff';
    const ref = payload.announcementId
      ? doc(db, COLLECTIONS.ANNOUNCEMENTS, payload.announcementId)
      : doc(collection(db, COLLECTIONS.ANNOUNCEMENTS));
    const now = new Date().toISOString();

    await setDoc(
      ref,
      {
        title: payload.title.trim(),
        body: payload.body.trim(),
        category: payload.category,
        eventId: payload.eventId || '',
        pinned: payload.pinned,
        authorUid: user.uid,
        authorName,
        authorRole: callerRole,
        publishedAt: now,
        updatedAt: now,
      },
      { merge: true },
    );

    const membersSnap = await getDocs(query(collection(db, COLLECTIONS.MEMBERS), where('status', '==', 'active')));
    await dispatchInAppNotifications({
      recipientUids: membersSnap.docs.map((d) => d.id),
      type: 'announcement',
      title: `Announcement: ${payload.title}`,
      body: payload.body.slice(0, 140),
      actionRoute: '/announcements',
    });
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerRole,
      action: 'announcement.published',
      targetType: 'announcement',
      targetId: ref.id,
      details: { title: payload.title },
    });
    return { announcementId: ref.id };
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
};
