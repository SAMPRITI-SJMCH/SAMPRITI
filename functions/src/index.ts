import { createHash } from 'node:crypto';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  adminAuth,
  adminDb,
  assertNonEmptyString,
  COLLECTIONS,
  DEFAULT_CREDIT_POLICY,
  requireAuthenticatedCaller,
  writeAuditLog,
  type UserRole,
} from './helpers.js';
import {
  dispatchNotifications,
  getAllActiveMemberUids,
  getStaffUids,
} from './notifications.js';
import { recalculateMemberStats } from './stats.js';

setGlobalOptions({
  region: process.env.FUNCTION_REGION || 'asia-south1',
  maxInstances: 10,
});

/**
 * Called after sign-in or sign-up to ensure a member profile document exists for the Firebase UID.
 * Matches verified email against pre-registered `member_invites` (or `BOOTSTRAP_SUPER_ADMIN_EMAIL`
 * when no super_admin exists yet) to automatically assign `member`, `secretary`, or `super_admin`.
 */
export const syncSelfMemberProfile = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const authUser = await adminAuth.getUser(uid);
  const normalizedEmail = (authUser.email || '').trim().toLowerCase();
  const memberRef = adminDb.collection(COLLECTIONS.MEMBERS).doc(uid);
  const inviteRef = normalizedEmail
    ? adminDb.collection(COLLECTIONS.MEMBER_INVITES).doc(normalizedEmail)
    : null;

  const [memberSnap, portalConfigSnap, inviteSnap] = await Promise.all([
    memberRef.get(),
    adminDb.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('portal_config').get(),
    inviteRef ? inviteRef.get() : Promise.resolve(null),
  ]);

  const data = (request.data || {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  // Resolve any server-side pre-approved role for this verified email
  let matchedRole: UserRole | null = null;
  let matchedInvite: Record<string, unknown> | null = null;
  let pendingVerifiedRole: UserRole | null = null;

  if (inviteSnap && inviteSnap.exists && !inviteSnap.data()?.claimedByUid) {
    const inv = inviteSnap.data()!;
    const invRole = inv.role as UserRole;
    if (invRole === 'member' || authUser.emailVerified) {
      matchedRole = invRole;
      matchedInvite = inv;
    } else {
      pendingVerifiedRole = invRole;
    }
  }

  const bootstrapEmail = (process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  if (!matchedRole && normalizedEmail && bootstrapEmail && normalizedEmail === bootstrapEmail) {
    const existingAdmins = await adminDb
      .collection(COLLECTIONS.MEMBERS)
      .where('role', '==', 'super_admin')
      .limit(1)
      .get();
    if (existingAdmins.empty) {
      if (authUser.emailVerified) {
        matchedRole = 'super_admin';
      } else {
        pendingVerifiedRole = 'super_admin';
      }
    }
  }

  if (!memberSnap.exists) {
    const existingClaimRole = request.auth.token.role as UserRole | undefined;
    const initialRole: UserRole =
      matchedRole ||
      (existingClaimRole === 'super_admin' ||
      existingClaimRole === 'secretary' ||
      existingClaimRole === 'member'
        ? existingClaimRole
        : 'member');

    await adminAuth.setCustomUserClaims(uid, {
      ...(authUser.customClaims || {}),
      role: initialRole,
    });

    const displayName = String(
      (matchedInvite?.name && String(matchedInvite.name)) ||
        (typeof data.name === 'string' && data.name.trim()) ||
        authUser.displayName ||
        (normalizedEmail ? normalizedEmail.split('@')[0] : 'SAMPRITI Member'),
    );

    const designation =
      (matchedInvite?.designation && String(matchedInvite.designation)) ||
      (initialRole === 'super_admin'
        ? 'Super Admin / Chief Editor'
        : initialRole === 'secretary'
          ? 'Society Secretary'
          : 'Editorial Member');

    await memberRef.set({
      uid,
      name: displayName.slice(0, 120),
      email: authUser.email || '',
      role: initialRole,
      designation,
      batchOrDepartment: matchedInvite?.batchOrDepartment
        ? String(matchedInvite.batchOrDepartment)
        : '',
      phone: '',
      bio: '',
      avatarUrl: authUser.photoURL || '',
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
      await inviteRef.update({ claimedByUid: uid, claimedAt: now });
    }

    await writeAuditLog({
      actorUid: uid,
      actorEmail: authUser.email,
      actorRole: initialRole,
      action: matchedRole ? 'member.auto_matched_role' : 'member.self_provisioned',
      targetType: 'member',
      targetId: uid,
      details: { email: authUser.email || '', assignedRole: initialRole },
    });

    return { created: true, role: initialRole, pendingVerifiedRole };
  }

  const existing = memberSnap.data()!;
  if (existing.status === 'suspended') {
    throw new HttpsError('permission-denied', 'Membership is suspended.');
  }

  // Upgrade an already-signed-in member if their email was verified or pre-invited afterward
  let currentRole = (existing.role as UserRole) || 'member';
  if (matchedRole && matchedRole !== currentRole) {
    currentRole = matchedRole;
    await adminAuth.setCustomUserClaims(uid, {
      ...(authUser.customClaims || {}),
      role: matchedRole,
    });
    await memberRef.update({
      role: matchedRole,
      ...(matchedInvite?.designation ? { designation: String(matchedInvite.designation) } : {}),
      updatedAt: now,
    });
    if (inviteRef && matchedInvite) {
      await inviteRef.update({ claimedByUid: uid, claimedAt: now });
    }
    await writeAuditLog({
      actorUid: uid,
      actorEmail: authUser.email,
      actorRole: matchedRole,
      action: 'member.auto_matched_role',
      targetType: 'member',
      targetId: uid,
      details: { email: authUser.email || '', assignedRole: matchedRole },
    });
  }

  const allowSelfEdit = portalConfigSnap.exists
    ? portalConfigSnap.data()?.allowSelfProfileEdit !== false
    : true;

  if (allowSelfEdit && Object.keys(data).length > 0) {
    const updates: Record<string, unknown> = { updatedAt: now };
    if (typeof data.name === 'string' && data.name.trim()) {
      updates.name = data.name.trim().slice(0, 120);
    }
    if (typeof data.designation === 'string' && data.designation.trim()) {
      updates.designation = data.designation.trim().slice(0, 120);
    }
    if (typeof data.batchOrDepartment === 'string') {
      updates.batchOrDepartment = data.batchOrDepartment.trim().slice(0, 120);
    }
    if (typeof data.phone === 'string') {
      updates.phone = data.phone.trim().slice(0, 32);
    }
    if (typeof data.bio === 'string') {
      updates.bio = data.bio.trim().slice(0, 800);
    }
    if (typeof data.avatarUrl === 'string') {
      updates.avatarUrl = data.avatarUrl.trim().slice(0, 500);
    }
    if (typeof data.avatarStoragePath === 'string') {
      updates.avatarStoragePath = data.avatarStoragePath.trim().slice(0, 300);
    }
    await memberRef.update(updates);
  }

  return {
    created: false,
    role: currentRole,
    pendingVerifiedRole,
  };
});

/**
 * Staff can pre-register an email with an assigned role so when the user signs up
 * or logs in with Google using that email, their role is applied automatically.
 */
export const createMemberInvite = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const email = assertNonEmptyString(payload.email, 'Email', 180).toLowerCase();
  const name = assertNonEmptyString(payload.name, 'Name', 120);
  const designation = assertNonEmptyString(payload.designation, 'Designation', 120);
  const role = (payload.role as UserRole) || 'member';

  if (!['super_admin', 'secretary', 'member'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Invalid role.');
  }
  if (caller.role === 'secretary' && role !== 'member') {
    throw new HttpsError(
      'permission-denied',
      'Secretaries can only pre-approve standard members.',
    );
  }

  const now = new Date().toISOString();
  await adminDb
    .collection(COLLECTIONS.MEMBER_INVITES)
    .doc(email)
    .set({
      email,
      name,
      designation,
      batchOrDepartment:
        typeof payload.batchOrDepartment === 'string' ? payload.batchOrDepartment.trim() : '',
      role,
      invitedByUid: caller.uid,
      createdAt: now,
    });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'member.invite_created',
    targetType: 'member',
    targetId: email,
    details: { email, role },
  });

  return { email, role };
});

export const deleteMemberInvite = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const email = assertNonEmptyString(
    (request.data as Record<string, unknown>)?.email,
    'email',
    180,
  ).toLowerCase();
  await adminDb.collection(COLLECTIONS.MEMBER_INVITES).doc(email).delete();

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'member.invite_deleted',
    targetType: 'member',
    targetId: email,
    details: {},
  });

  return { success: true };
});

/**
 * Super Admin (all roles) or Secretary (member role only) can provision or update members.
 */
export const provisionOrUpdateMember = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const email = assertNonEmptyString(payload.email, 'Email', 180).toLowerCase();
  const name = assertNonEmptyString(payload.name, 'Name', 120);
  const designation = assertNonEmptyString(payload.designation, 'Designation', 120);
  const requestedRole = (payload.role as UserRole) || 'member';

  if (!['super_admin', 'secretary', 'member'].includes(requestedRole)) {
    throw new HttpsError('invalid-argument', 'Invalid role specified.');
  }

  if (caller.role === 'secretary' && requestedRole !== 'member') {
    throw new HttpsError(
      'permission-denied',
      'Secretaries can only provision standard members.',
    );
  }

  let targetUid = typeof payload.uid === 'string' ? payload.uid.trim() : '';
  if (!targetUid) {
    try {
      const userRecord = await adminAuth.getUserByEmail(email);
      targetUid = userRecord.uid;
    } catch {
      const tempPassword =
        typeof payload.temporaryPassword === 'string' && payload.temporaryPassword.length >= 8
          ? payload.temporaryPassword
          : `Sampriti#${Math.random().toString(36).slice(2, 10)}9`;
      const createdUser = await adminAuth.createUser({
        email,
        displayName: name,
        password: tempPassword,
      });
      targetUid = createdUser.uid;
    }
  }

  const userRecord = await adminAuth.getUser(targetUid);
  await adminAuth.setCustomUserClaims(targetUid, {
    ...(userRecord.customClaims || {}),
    role: requestedRole,
  });

  const now = new Date().toISOString();
  const memberRef = adminDb.collection(COLLECTIONS.MEMBERS).doc(targetUid);
  const existingSnap = await memberRef.get();
  const status = payload.status === 'suspended' ? 'suspended' : 'active';

  if (existingSnap.exists) {
    await memberRef.update({
      name,
      email,
      designation,
      batchOrDepartment:
        typeof payload.batchOrDepartment === 'string' ? payload.batchOrDepartment.trim() : '',
      role: requestedRole,
      status,
      updatedAt: now,
    });
  } else {
    await memberRef.set({
      uid: targetUid,
      name,
      email,
      designation,
      batchOrDepartment:
        typeof payload.batchOrDepartment === 'string' ? payload.batchOrDepartment.trim() : '',
      role: requestedRole,
      status,
      joinedAt: now,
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
  }

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: existingSnap.exists ? 'member.updated' : 'member.provisioned',
    targetType: 'member',
    targetId: targetUid,
    details: { email, role: requestedRole, status },
  });

  return { uid: targetUid, role: requestedRole };
});

/**
 * Super Admin only: assigns roles (super_admin, secretary, member) or suspends accounts.
 */
export const assignMemberRole = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const targetUid = assertNonEmptyString(payload.targetUid, 'targetUid', 128);
  const newRole = payload.role as UserRole;
  if (!['super_admin', 'secretary', 'member'].includes(newRole)) {
    throw new HttpsError('invalid-argument', 'Invalid role.');
  }

  const targetRef = adminDb.collection(COLLECTIONS.MEMBERS).doc(targetUid);
  const targetSnap = await targetRef.get();
  if (!targetSnap.exists) {
    throw new HttpsError('not-found', 'Member profile does not exist.');
  }

  const currentRole = targetSnap.data()!.role as UserRole;
  if (currentRole === 'super_admin' && newRole !== 'super_admin') {
    const adminsSnap = await adminDb
      .collection(COLLECTIONS.MEMBERS)
      .where('role', '==', 'super_admin')
      .where('status', '==', 'active')
      .get();
    if (adminsSnap.size <= 1) {
      throw new HttpsError(
        'failed-precondition',
        'Cannot demote the last active Super Admin.',
      );
    }
  }

  const authUser = await adminAuth.getUser(targetUid);
  await adminAuth.setCustomUserClaims(targetUid, {
    ...(authUser.customClaims || {}),
    role: newRole,
  });

  const newStatus = payload.status === 'suspended' ? 'suspended' : 'active';
  if (newStatus === 'suspended' || currentRole !== newRole) {
    await adminAuth.revokeRefreshTokens(targetUid);
  }

  const updates: Record<string, unknown> = {
    role: newRole,
    status: newStatus,
    updatedAt: new Date().toISOString(),
  };
  if (typeof payload.designation === 'string' && payload.designation.trim()) {
    updates.designation = payload.designation.trim().slice(0, 120);
  }

  await targetRef.update(updates);

  await dispatchNotifications({
    recipientUids: [targetUid],
    type: 'role_changed',
    title: 'Society Role Updated',
    body: `Your SAMPRITI portal role is now ${newRole.replace('_', ' ')} (${newStatus}).`,
    actionRoute: `/members/${targetUid}`,
  });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'member.role_assigned',
    targetType: 'member',
    targetId: targetUid,
    details: { previousRole: currentRole, newRole, status: newStatus },
  });

  return { success: true };
});

/**
 * Super Admin or Secretary: creates or updates society events.
 */
export const createOrUpdateEvent = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const title = assertNonEmptyString(payload.title, 'Title', 160);
  const description = assertNonEmptyString(payload.description, 'Description', 4000);
  const venue = assertNonEmptyString(payload.venue, 'Venue', 200);
  const startAt = assertNonEmptyString(payload.startAt, 'Start date/time', 64);
  const endAt = assertNonEmptyString(payload.endAt, 'End date/time', 64);

  const startMs = new Date(startAt).getTime();
  const endMs = new Date(endAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    throw new HttpsError('invalid-argument', 'Event end time must be after start time.');
  }

  const manualOverride = Boolean(payload.manualStatusOverride);
  let status: 'upcoming' | 'ongoing' | 'completed';
  if (
    manualOverride &&
    (payload.status === 'upcoming' || payload.status === 'ongoing' || payload.status === 'completed')
  ) {
    status = payload.status;
  } else {
    const nowMs = Date.now();
    status = nowMs < startMs ? 'upcoming' : nowMs <= endMs ? 'ongoing' : 'completed';
  }

  const organizerUids = Array.isArray(payload.organizerUids)
    ? Array.from(new Set(payload.organizerUids.filter((u): u is string => typeof u === 'string')))
    : [];

  const nowIso = new Date().toISOString();
  const eventId =
    typeof payload.eventId === 'string' && payload.eventId.trim()
      ? payload.eventId.trim()
      : adminDb.collection(COLLECTIONS.EVENTS).doc().id;

  const eventRef = adminDb.collection(COLLECTIONS.EVENTS).doc(eventId);
  const existing = await eventRef.get();

  const eventDoc = {
    title,
    description,
    category: payload.category || 'general',
    venue,
    startAt: new Date(startMs).toISOString(),
    endAt: new Date(endMs).toISOString(),
    status,
    manualStatusOverride: manualOverride,
    schedule: Array.isArray(payload.schedule) ? payload.schedule : [],
    organizerUids,
    attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
    photoUrls: Array.isArray(payload.photoUrls) ? payload.photoUrls : [],
    updatedAt: nowIso,
    ...(existing.exists ? {} : { createdByUid: caller.uid, createdAt: nowIso }),
  };

  await eventRef.set(eventDoc, { merge: true });

  await Promise.all(organizerUids.map((uid) => recalculateMemberStats(uid)));

  const activeUids = await getAllActiveMemberUids();
  await dispatchNotifications({
    recipientUids: activeUids,
    type: 'event_update',
    title: existing.exists ? `Event Updated: ${title}` : `New Society Event: ${title}`,
    body: `${venue} • ${new Date(startMs).toLocaleDateString('en-IN')}`,
    actionRoute: '/events',
  });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: existing.exists ? 'event.updated' : 'event.created',
    targetType: 'event',
    targetId: eventId,
    details: { title, status, organizerCount: organizerUids.length },
  });

  return { eventId };
});

export const deleteEvent = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin']);
  const eventId = assertNonEmptyString((request.data as Record<string, unknown>)?.eventId, 'eventId');
  await adminDb.collection(COLLECTIONS.EVENTS).doc(eventId).delete();

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'event.deleted',
    targetType: 'event',
    targetId: eventId,
    details: {},
  });

  return { success: true };
});

/**
 * Super Admin or Secretary: creates or updates reusable society teams with a designated leader.
 */
export const createOrUpdateTeam = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const name = assertNonEmptyString(payload.name, 'Team name', 120);
  const requestedLeader = typeof payload.leaderUid === 'string' ? payload.leaderUid.trim() : '';
  const rawMembers = Array.isArray(payload.memberUids)
    ? payload.memberUids.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : [];
  const memberUids = Array.from(
    new Set([...(requestedLeader ? [requestedLeader] : []), ...rawMembers]),
  );
  if (memberUids.length === 0) {
    throw new HttpsError('invalid-argument', 'Select a team leader or at least one team member.');
  }
  const leaderUid = requestedLeader || memberUids[0];

  const teamId =
    typeof payload.teamId === 'string' && payload.teamId.trim()
      ? payload.teamId.trim()
      : adminDb.collection(COLLECTIONS.TEAMS).doc().id;
  const teamRef = adminDb.collection(COLLECTIONS.TEAMS).doc(teamId);
  const existingTeam = await teamRef.get();
  const now = new Date().toISOString();

  await teamRef.set({
    name,
    description: typeof payload.description === 'string' ? payload.description.trim().slice(0, 500) : '',
    leaderUid,
    memberUids,
    updatedAt: now,
    createdByUid: existingTeam.exists ? existingTeam.data()?.createdByUid : caller.uid,
    createdAt: existingTeam.exists ? existingTeam.data()?.createdAt : now,
  });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: payload.teamId ? 'team.updated' : 'team.created',
    targetType: 'task',
    targetId: teamId,
    details: { name, leaderUid, memberCount: memberUids.length },
  });

  return { teamId };
});

export const deleteTeam = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const teamId = assertNonEmptyString((request.data as Record<string, unknown>)?.teamId, 'teamId');
  await adminDb.collection(COLLECTIONS.TEAMS).doc(teamId).delete();

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'team.deleted',
    targetType: 'task',
    targetId: teamId,
    details: {},
  });

  return { success: true };
});

/**
 * Super Admin or Secretary: creates/updates tasks and notifies assigned members.
 */
export const createOrUpdateTask = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const title = assertNonEmptyString(payload.title, 'Task title', 180);
  const description = assertNonEmptyString(payload.description, 'Description', 4000);
  const deadline = assertNonEmptyString(payload.deadline, 'Deadline', 64);
  const deadlineMs = new Date(deadline).getTime();
  if (Number.isNaN(deadlineMs)) {
    throw new HttpsError('invalid-argument', 'Valid deadline timestamp is required.');
  }

  const creditValue = Number(payload.creditValue);
  if (!Number.isFinite(creditValue) || creditValue < 0 || creditValue > 1000) {
    throw new HttpsError('invalid-argument', 'Credit value must be between 0 and 1000.');
  }

  if (caller.role === 'secretary') {
    const policySnap = await adminDb.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('credit_policy').get();
    const maxAllowed = policySnap.exists
      ? Number(policySnap.data()?.secretaryMaxAwardPerAction || DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction)
      : DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction;
    if (creditValue > maxAllowed) {
      throw new HttpsError(
        'permission-denied',
        `Secretaries can configure at most ${maxAllowed} credits per task.`,
      );
    }
  }

  const requestedLeader = typeof payload.leaderUid === 'string' ? payload.leaderUid.trim() : '';
  const rawAssigned = Array.isArray(payload.assignedTo)
    ? payload.assignedTo.filter((u): u is string => typeof u === 'string' && u.length > 0)
    : [];
  const assignedTo = Array.from(
    new Set([...(requestedLeader ? [requestedLeader] : []), ...rawAssigned]),
  );
  if (assignedTo.length === 0) {
    throw new HttpsError('invalid-argument', 'Select a leader or at least one member for this task.');
  }

  const leaderUid = requestedLeader || assignedTo[0];
  const teamName = typeof payload.teamName === 'string' ? payload.teamName.trim().slice(0, 120) : '';
  const teamId = typeof payload.teamId === 'string' ? payload.teamId.trim() : '';

  const taskId =
    typeof payload.taskId === 'string' && payload.taskId.trim()
      ? payload.taskId.trim()
      : adminDb.collection(COLLECTIONS.TASKS).doc().id;
  const taskRef = adminDb.collection(COLLECTIONS.TASKS).doc(taskId);
  const existingSnap = await taskRef.get();
  const now = new Date().toISOString();

  const existingData = existingSnap.exists ? existingSnap.data() : undefined;
  const previousAssigned: string[] = Array.isArray(existingData?.assignedTo)
    ? existingData!.assignedTo
    : [];
  const existingStates = (existingData?.assigneeStates || {}) as Record<string, Record<string, unknown>>;
  const nextStates: Record<string, Record<string, unknown>> = {};
  const newlyAssigned: string[] = [];

  for (const uid of assignedTo) {
    if (existingStates[uid]) {
      nextStates[uid] = existingStates[uid];
    } else {
      newlyAssigned.push(uid);
      nextStates[uid] = {
        uid,
        status: 'assigned',
        updatedAt: now,
        creditsAwarded: 0,
        history: [
          {
            status: 'assigned',
            actorUid: caller.uid,
            note: 'Task assigned',
            timestamp: now,
          },
        ],
      };
    }
  }

  const removedUids = previousAssigned.filter((u) => !assignedTo.includes(u));

  await taskRef.set({
    title,
    description,
    instructions: typeof payload.instructions === 'string' ? payload.instructions.trim() : '',
    eventId: typeof payload.eventId === 'string' && payload.eventId.trim() ? payload.eventId.trim() : '',
    teamId,
    teamName,
    leaderUid,
    assignedTo,
    priority: payload.priority || 'medium',
    deadline: new Date(deadlineMs).toISOString(),
    creditValue,
    attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
    assigneeStates: nextStates,
    ...(existingData?.overdueReminderSentAt ? { overdueReminderSentAt: existingData.overdueReminderSentAt } : {}),
    ...(existingData?.dueSoonReminderSentAt ? { dueSoonReminderSentAt: existingData.dueSoonReminderSentAt } : {}),
    updatedAt: now,
    createdByUid: existingData?.createdByUid || caller.uid,
    createdAt: existingData?.createdAt || now,
  });

  const impactedUids = Array.from(new Set([...assignedTo, ...removedUids]));
  await Promise.all(impactedUids.map((uid) => recalculateMemberStats(uid)));

  if (newlyAssigned.length > 0) {
    const nonLeaders = newlyAssigned.filter((u) => u !== leaderUid);
    if (nonLeaders.length > 0) {
      await dispatchNotifications({
        recipientUids: nonLeaders,
        type: 'task_assigned',
        title: `New Task Assigned: ${title}`,
        body: `${teamName ? `Team: ${teamName} • ` : ''}Priority: ${String(payload.priority || 'medium').toUpperCase()} • ${creditValue} credits`,
        actionRoute: '/tasks',
      });
    }
    if (leaderUid && newlyAssigned.includes(leaderUid)) {
      await dispatchNotifications({
        recipientUids: [leaderUid],
        type: 'task_assigned',
        title: `Team Leader Assignment: ${title}`,
        body: `You are leading ${teamName || 'this task team'} (${assignedTo.length} members) • ${creditValue} credits`,
        actionRoute: '/tasks',
      });
    }
  }

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: existingSnap.exists ? 'task.updated' : 'task.created',
    targetType: 'task',
    targetId: taskId,
    details: { title, assignedTo, removedUids, creditValue, teamName, leaderUid },
  });

  return { taskId };
});

export const deleteTask = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin']);
  const taskId = assertNonEmptyString((request.data as Record<string, unknown>)?.taskId, 'taskId');
  const taskRef = adminDb.collection(COLLECTIONS.TASKS).doc(taskId);
  const snap = await taskRef.get();
  const assignedTo: string[] = snap.exists && Array.isArray(snap.data()?.assignedTo)
    ? snap.data()!.assignedTo
    : [];
  await taskRef.delete();
  await Promise.all(assignedTo.map((uid) => recalculateMemberStats(uid)));

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'task.deleted',
    targetType: 'task',
    targetId: taskId,
    details: {},
  });

  return { success: true };
});

/**
 * Assigned member transitions their own task progress (assigned <-> in_progress).
 */
export const updateOwnTaskStatus = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary', 'member']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const taskId = assertNonEmptyString(payload.taskId, 'taskId');
  const nextStatus = payload.status;
  if (nextStatus !== 'assigned' && nextStatus !== 'in_progress') {
    throw new HttpsError('invalid-argument', 'Members may only switch between assigned and in_progress.');
  }

  const taskRef = adminDb.collection(COLLECTIONS.TASKS).doc(taskId);
  const taskSnap = await taskRef.get();
  if (!taskSnap.exists) {
    throw new HttpsError('not-found', 'Task not found.');
  }

  const taskData = taskSnap.data()!;
  const state = (taskData.assigneeStates || {})[caller.uid];
  if (!state) {
    throw new HttpsError('permission-denied', 'You are not assigned to this task.');
  }
  if (state.status === 'approved') {
    throw new HttpsError('failed-precondition', 'Approved tasks cannot be reopened.');
  }

  const now = new Date().toISOString();
  const history = Array.isArray(state.history) ? [...state.history] : [];
  history.push({
    status: nextStatus,
    actorUid: caller.uid,
    note: typeof payload.note === 'string' ? payload.note.trim().slice(0, 300) : '',
    timestamp: now,
  });

  await taskRef.update({
    [`assigneeStates.${caller.uid}.status`]: nextStatus,
    [`assigneeStates.${caller.uid}.updatedAt`]: now,
    [`assigneeStates.${caller.uid}.history`]: history,
    updatedAt: now,
  });

  return { success: true };
});

/**
 * Assigned member submits completed work with summary and attachments.
 */
export const submitTaskWork = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary', 'member']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const taskId = assertNonEmptyString(payload.taskId, 'taskId');
  const summary = assertNonEmptyString(payload.summary, 'Submission summary', 4000);
  const attachments = Array.isArray(payload.attachments) ? payload.attachments : [];
  const externalLinks = Array.isArray(payload.externalLinks)
    ? payload.externalLinks.filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
    : [];

  const [taskSnap, memberSnap] = await Promise.all([
    adminDb.collection(COLLECTIONS.TASKS).doc(taskId).get(),
    adminDb.collection(COLLECTIONS.MEMBERS).doc(caller.uid).get(),
  ]);

  if (!taskSnap.exists) {
    throw new HttpsError('not-found', 'Task not found.');
  }

  const taskData = taskSnap.data()!;
  const state = (taskData.assigneeStates || {})[caller.uid];
  if (!state) {
    throw new HttpsError('permission-denied', 'You are not assigned to this task.');
  }
  if (state.status === 'approved') {
    throw new HttpsError('failed-precondition', 'This task has already been approved.');
  }

  const memberName = memberSnap.exists ? String(memberSnap.data()!.name) : caller.email;
  const now = new Date().toISOString();
  const submissionRef = adminDb.collection(COLLECTIONS.TASK_SUBMISSIONS).doc();

  await submissionRef.set({
    taskId,
    taskTitle: String(taskData.title || ''),
    memberUid: caller.uid,
    memberName,
    teamName: taskData.teamName ? String(taskData.teamName) : '',
    isTeamLeaderSubmission: taskData.leaderUid === caller.uid,
    status: 'submitted',
    summary,
    externalLinks,
    attachments,
    submittedAt: now,
    updatedAt: now,
  });

  const history = Array.isArray(state.history) ? [...state.history] : [];
  history.push({
    status: 'submitted',
    actorUid: caller.uid,
    actorName: memberName,
    note: 'Work submitted for review',
    timestamp: now,
  });

  await taskSnap.ref.update({
    [`assigneeStates.${caller.uid}.status`]: 'submitted',
    [`assigneeStates.${caller.uid}.submittedAt`]: now,
    [`assigneeStates.${caller.uid}.updatedAt`]: now,
    [`assigneeStates.${caller.uid}.latestSubmissionId`]: submissionRef.id,
    [`assigneeStates.${caller.uid}.history`]: history,
    updatedAt: now,
  });

  const staffUids = await getStaffUids();
  await dispatchNotifications({
    recipientUids: staffUids.filter((u) => u !== caller.uid),
    type: 'submission_received',
    title: `Submission Ready: ${taskData.title}`,
    body: `${memberName} submitted work for review.`,
    actionRoute: '/tasks',
  });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'task.work_submitted',
    targetType: 'submission',
    targetId: submissionRef.id,
    details: { taskId, attachmentCount: attachments.length },
  });

  return { submissionId: submissionRef.id };
});

/**
 * Secretary or Super Admin reviews a task submission.
 * Approval runs an atomic Firestore transaction that guarantees credits are awarded strictly once.
 */
export const reviewTaskSubmission = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const submissionId = assertNonEmptyString(payload.submissionId, 'submissionId');
  const decision = payload.decision;
  if (
    decision !== 'under_review' &&
    decision !== 'approved' &&
    decision !== 'revision_required' &&
    decision !== 'rejected'
  ) {
    throw new HttpsError('invalid-argument', 'Invalid review decision.');
  }
  const reviewNotes = typeof payload.reviewNotes === 'string' ? payload.reviewNotes.trim().slice(0, 2000) : '';

  const submissionRef = adminDb.collection(COLLECTIONS.TASK_SUBMISSIONS).doc(submissionId);
  const reviewerSnap = await adminDb.collection(COLLECTIONS.MEMBERS).doc(caller.uid).get();
  const reviewerName = reviewerSnap.exists ? String(reviewerSnap.data()!.name) : caller.email;

  const policySnap = await adminDb.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('credit_policy').get();
  const secretaryMax = policySnap.exists
    ? Number(policySnap.data()?.secretaryMaxAwardPerAction || DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction)
    : DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction;

  const txResult = await adminDb.runTransaction(async (tx) => {
    const subSnap = await tx.get(submissionRef);
    if (!subSnap.exists) {
      throw new HttpsError('not-found', 'Submission not found.');
    }
    const subData = subSnap.data()!;
    const taskId = String(subData.taskId);
    const memberUid = String(subData.memberUid);

    if (memberUid === caller.uid) {
      throw new HttpsError('permission-denied', 'You cannot review your own submission.');
    }

    const taskRef = adminDb.collection(COLLECTIONS.TASKS).doc(taskId);
    const taskSnap = await tx.get(taskRef);
    if (!taskSnap.exists) {
      throw new HttpsError('not-found', 'Parent task not found.');
    }

    const taskData = taskSnap.data()!;
    const assigneeState = (taskData.assigneeStates || {})[memberUid];
    if (!assigneeState) {
      throw new HttpsError('failed-precondition', 'Member is no longer assigned to this task.');
    }

    const now = new Date().toISOString();
    const history = Array.isArray(assigneeState.history) ? [...assigneeState.history] : [];
    history.push({
      status: decision,
      actorUid: caller.uid,
      actorName: reviewerName,
      note: reviewNotes || `Marked as ${decision}`,
      timestamp: now,
    });

    let creditsAwarded = 0;
    let transactionId: string | undefined;

    if (decision === 'approved') {
      // Deterministic ledger document ID guarantees strictly-once credit issuance per (task, member)
      const deterministicTxId = `task_${taskId}_${memberUid}`;
      const txRef = adminDb.collection(COLLECTIONS.CREDIT_TRANSACTIONS).doc(deterministicTxId);
      const existingTx = await tx.get(txRef);

      if (existingTx.exists || assigneeState.creditAwardedTxId) {
        throw new HttpsError(
          'already-exists',
          'Credits have already been awarded for this task and member.',
        );
      }

      const rawCredits =
        payload.awardedCreditsOverride !== undefined
          ? Number(payload.awardedCreditsOverride)
          : Number(taskData.creditValue || 0);

      if (!Number.isFinite(rawCredits) || rawCredits < 0 || rawCredits > 1000) {
        throw new HttpsError('invalid-argument', 'Awarded credits must be between 0 and 1000.');
      }
      if (caller.role === 'secretary' && rawCredits > secretaryMax) {
        throw new HttpsError(
          'permission-denied',
          `Secretaries cannot award more than ${secretaryMax} credits per action.`,
        );
      }

      creditsAwarded = rawCredits;
      transactionId = deterministicTxId;

      if (creditsAwarded > 0) {
        tx.set(txRef, {
          memberUid,
          memberName: String(subData.memberName || ''),
          type: 'task_reward',
          amount: creditsAwarded,
          taskId,
          submissionId,
          reason: `Approved task: ${taskData.title}`,
          issuedByUid: caller.uid,
          issuedByRole: caller.role,
          createdAt: now,
        });
      }
    }

    tx.update(submissionRef, {
      status: decision,
      reviewedByUid: caller.uid,
      reviewedByName: reviewerName,
      reviewedAt: now,
      reviewNotes,
      ...(decision === 'approved' ? { creditsAwarded, creditTransactionId: transactionId } : {}),
      updatedAt: now,
    });

    tx.update(taskRef, {
      [`assigneeStates.${memberUid}.status`]: decision,
      [`assigneeStates.${memberUid}.reviewedAt`]: now,
      [`assigneeStates.${memberUid}.updatedAt`]: now,
      [`assigneeStates.${memberUid}.history`]: history,
      ...(decision === 'approved'
        ? {
            [`assigneeStates.${memberUid}.creditsAwarded`]: creditsAwarded,
            [`assigneeStates.${memberUid}.creditAwardedTxId`]: transactionId,
          }
        : {}),
      updatedAt: now,
    });

    return {
      memberUid,
      taskTitle: String(taskData.title || ''),
      creditsAwarded,
      transactionId,
    };
  });

  await recalculateMemberStats(txResult.memberUid);

  const notifMap: Record<string, { type: string; title: string; body: string }> = {
    under_review: {
      type: 'submission_received',
      title: `Submission Under Review: ${txResult.taskTitle}`,
      body: `${reviewerName} is currently reviewing your submission.`,
    },
    approved: {
      type: 'submission_approved',
      title: `Submission Approved: ${txResult.taskTitle}`,
      body: `Approved by ${reviewerName}. You earned +${txResult.creditsAwarded} verified credits.`,
    },
    revision_required: {
      type: 'submission_revision',
      title: `Revision Requested: ${txResult.taskTitle}`,
      body: reviewNotes || 'Please revise and resubmit your work.',
    },
    rejected: {
      type: 'submission_rejected',
      title: `Submission Rejected: ${txResult.taskTitle}`,
      body: reviewNotes || 'Your submission was rejected by the reviewer.',
    },
  };

  const notif = notifMap[decision];
  await dispatchNotifications({
    recipientUids: [txResult.memberUid],
    type: notif.type,
    title: notif.title,
    body: notif.body,
    actionRoute: '/tasks',
  });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: `submission.${decision}`,
    targetType: 'submission',
    targetId: submissionId,
    details: {
      memberUid: txResult.memberUid,
      creditsAwarded: txResult.creditsAwarded,
      transactionId: txResult.transactionId || null,
    },
  });

  return {
    success: true,
    creditsAwarded: txResult.creditsAwarded,
    transactionId: txResult.transactionId,
  };
});

/**
 * Super Admin (bonus or deduction) or Secretary (capped bonus/event_contribution) adjusts credits.
 */
export const adjustMemberCredits = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const memberUid = assertNonEmptyString(payload.memberUid, 'memberUid');
  const reason = assertNonEmptyString(payload.reason, 'Reason', 400);
  const type = payload.type;
  if (type !== 'admin_bonus' && type !== 'admin_deduction' && type !== 'event_contribution') {
    throw new HttpsError('invalid-argument', 'Invalid credit transaction type.');
  }

  const rawAmount = Number(payload.amount);
  if (!Number.isFinite(rawAmount) || rawAmount === 0) {
    throw new HttpsError('invalid-argument', 'Credit amount must be a non-zero number.');
  }

  const signedAmount =
    type === 'admin_deduction' ? -Math.abs(rawAmount) : Math.abs(rawAmount);

  if (caller.role === 'secretary') {
    if (type === 'admin_deduction') {
      throw new HttpsError('permission-denied', 'Only Super Admins can deduct member credits.');
    }
    const policySnap = await adminDb.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('credit_policy').get();
    const maxAllowed = policySnap.exists
      ? Number(policySnap.data()?.secretaryMaxAwardPerAction || DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction)
      : DEFAULT_CREDIT_POLICY.secretaryMaxAwardPerAction;
    if (Math.abs(signedAmount) > maxAllowed) {
      throw new HttpsError(
        'permission-denied',
        `Secretaries can award up to ${maxAllowed} credits per adjustment.`,
      );
    }
  }

  const memberRef = adminDb.collection(COLLECTIONS.MEMBERS).doc(memberUid);
  const txRef = adminDb.collection(COLLECTIONS.CREDIT_TRANSACTIONS).doc();
  const now = new Date().toISOString();

  await adminDb.runTransaction(async (tx) => {
    const memberSnap = await tx.get(memberRef);
    if (!memberSnap.exists) {
      throw new HttpsError('not-found', 'Member not found.');
    }
    tx.set(txRef, {
      memberUid,
      memberName: String(memberSnap.data()!.name || ''),
      type,
      amount: signedAmount,
      eventId: typeof payload.eventId === 'string' && payload.eventId ? payload.eventId : undefined,
      reason,
      issuedByUid: caller.uid,
      issuedByRole: caller.role,
      createdAt: now,
    });
  });

  await recalculateMemberStats(memberUid);

  await dispatchNotifications({
    recipientUids: [memberUid],
    type: 'credit_adjusted',
    title: signedAmount > 0 ? 'Credits Awarded' : 'Credit Adjustment Recorded',
    body: `${signedAmount > 0 ? '+' : ''}${signedAmount} credits • ${reason}`,
    actionRoute: '/credits',
  });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'credit.adjusted',
    targetType: 'credit',
    targetId: txRef.id,
    details: { memberUid, type, amount: signedAmount, reason },
  });

  return { transactionId: txRef.id };
});

export const publishAnnouncement = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const payload = (request.data || {}) as Record<string, unknown>;

  const title = assertNonEmptyString(payload.title, 'Title', 180);
  const body = assertNonEmptyString(payload.body, 'Body', 6000);
  const pinned = Boolean(payload.pinned);
  const category = payload.category || 'general';

  const authorSnap = await adminDb.collection(COLLECTIONS.MEMBERS).doc(caller.uid).get();
  const authorName = authorSnap.exists ? String(authorSnap.data()!.name) : caller.email;
  const now = new Date().toISOString();

  const announcementId =
    typeof payload.announcementId === 'string' && payload.announcementId.trim()
      ? payload.announcementId.trim()
      : adminDb.collection(COLLECTIONS.ANNOUNCEMENTS).doc().id;

  await adminDb
    .collection(COLLECTIONS.ANNOUNCEMENTS)
    .doc(announcementId)
    .set(
      {
        title,
        body,
        category,
        eventId: typeof payload.eventId === 'string' ? payload.eventId : '',
        pinned,
        authorUid: caller.uid,
        authorName,
        authorRole: caller.role,
        publishedAt: now,
        updatedAt: now,
      },
      { merge: true },
    );

  const activeUids = await getAllActiveMemberUids();
  await dispatchNotifications({
    recipientUids: activeUids,
    type: 'announcement',
    title: `Announcement: ${title}`,
    body: body.slice(0, 140),
    actionRoute: '/announcements',
  });

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'announcement.published',
    targetType: 'announcement',
    targetId: announcementId,
    details: { title, category, pinned },
  });

  return { announcementId };
});

export const deleteAnnouncement = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary']);
  const announcementId = assertNonEmptyString(
    (request.data as Record<string, unknown>)?.announcementId,
    'announcementId',
  );
  const ref = adminDb.collection(COLLECTIONS.ANNOUNCEMENTS).doc(announcementId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Announcement not found.');
  }
  if (caller.role !== 'super_admin' && snap.data()?.authorUid !== caller.uid) {
    throw new HttpsError('permission-denied', 'Secretaries may only delete their own announcements.');
  }

  await ref.delete();
  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'announcement.deleted',
    targetType: 'announcement',
    targetId: announcementId,
    details: {},
  });

  return { success: true };
});

export const updateSystemSettings = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin']);
  const payload = (request.data || {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  if (payload.creditPolicy && typeof payload.creditPolicy === 'object') {
    await adminDb
      .collection(COLLECTIONS.SYSTEM_SETTINGS)
      .doc('credit_policy')
      .set(
        {
          ...(payload.creditPolicy as Record<string, unknown>),
          updatedAt: now,
          updatedByUid: caller.uid,
        },
        { merge: true },
      );
  }

  if (payload.portalConfig && typeof payload.portalConfig === 'object') {
    await adminDb
      .collection(COLLECTIONS.SYSTEM_SETTINGS)
      .doc('portal_config')
      .set(
        {
          ...(payload.portalConfig as Record<string, unknown>),
          updatedAt: now,
          updatedByUid: caller.uid,
        },
        { merge: true },
      );
  }

  await writeAuditLog({
    actorUid: caller.uid,
    actorEmail: caller.email,
    actorRole: caller.role,
    action: 'settings.updated',
    targetType: 'settings',
    targetId: 'system_settings',
    details: {
      updatedCreditPolicy: Boolean(payload.creditPolicy),
      updatedPortalConfig: Boolean(payload.portalConfig),
    },
  });

  return { success: true };
});

export const registerFcmToken = onCall(async (request) => {
  const caller = await requireAuthenticatedCaller(request, ['super_admin', 'secretary', 'member']);
  const payload = (request.data || {}) as Record<string, unknown>;
  const token = assertNonEmptyString(payload.token, 'FCM token', 512);
  const userAgent = typeof payload.userAgent === 'string' ? payload.userAgent.slice(0, 180) : '';

  const tokenHash = createHash('sha256').update(token).digest('hex').slice(0, 24);
  await adminDb
    .collection(COLLECTIONS.MEMBERS)
    .doc(caller.uid)
    .collection('devices')
    .doc(tokenHash)
    .set({
      token,
      userAgent,
      updatedAt: new Date().toISOString(),
    });

  return { success: true };
});

/**
 * Automated hourly schedule:
 * 1. Sends idempotent deadline reminders and overdue alerts.
 * 2. Refreshes affected member overdue counts.
 * 3. Automatically updates event status based on startAt / endAt unless manually overridden.
 */
export const scheduledDeadlineAndEventSync = onSchedule('every 60 minutes', async () => {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const policySnap = await adminDb.collection(COLLECTIONS.SYSTEM_SETTINGS).doc('credit_policy').get();
  const reminderHours = policySnap.exists
    ? Number(policySnap.data()?.deadlineReminderHoursBefore || DEFAULT_CREDIT_POLICY.deadlineReminderHoursBefore)
    : DEFAULT_CREDIT_POLICY.deadlineReminderHoursBefore;
  const reminderWindowMs = reminderHours * 60 * 60 * 1000;

  // 1. Check tasks for approaching deadlines & overdue items
  const tasksSnap = await adminDb.collection(COLLECTIONS.TASKS).get();
  const impactedMembers = new Set<string>();

  for (const taskDoc of tasksSnap.docs) {
    const task = taskDoc.data();
    const deadlineMs = new Date(String(task.deadline || '')).getTime();
    if (Number.isNaN(deadlineMs)) continue;

    const states = (task.assigneeStates || {}) as Record<string, Record<string, unknown>>;
    const pendingUids = Object.entries(states)
      .filter(([, s]) => s.status === 'assigned' || s.status === 'in_progress' || s.status === 'revision_required')
      .map(([uid]) => uid);

    if (pendingUids.length === 0) continue;

    if (nowMs > deadlineMs && !task.overdueReminderSentAt) {
      await dispatchNotifications({
        recipientUids: pendingUids,
        type: 'task_overdue',
        title: `Overdue Task: ${task.title}`,
        body: `Deadline passed on ${new Date(deadlineMs).toLocaleString('en-IN')}. Please update or submit your work.`,
        actionRoute: '/tasks',
        dedupeKey: `overdue_${taskDoc.id}`,
      });
      await taskDoc.ref.update({ overdueReminderSentAt: nowIso });
      pendingUids.forEach((u) => impactedMembers.add(u));
    } else if (
      nowMs <= deadlineMs &&
      deadlineMs - nowMs <= reminderWindowMs &&
      !task.dueSoonReminderSentAt
    ) {
      await dispatchNotifications({
        recipientUids: pendingUids,
        type: 'deadline_reminder',
        title: `Upcoming Deadline: ${task.title}`,
        body: `Due within ${reminderHours} hours (${new Date(deadlineMs).toLocaleString('en-IN')}).`,
        actionRoute: '/tasks',
        dedupeKey: `duesoon_${taskDoc.id}`,
      });
      await taskDoc.ref.update({ dueSoonReminderSentAt: nowIso });
    }
  }

  await Promise.all(Array.from(impactedMembers).map((uid) => recalculateMemberStats(uid)));

  // 2. Sync event statuses automatically
  const eventsSnap = await adminDb.collection(COLLECTIONS.EVENTS).get();
  const eventBatch = adminDb.batch();
  let updatedEvents = 0;

  for (const eventDoc of eventsSnap.docs) {
    const ev = eventDoc.data();
    if (ev.manualStatusOverride) continue;
    const startMs = new Date(String(ev.startAt || '')).getTime();
    const endMs = new Date(String(ev.endAt || '')).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;

    const computed = nowMs < startMs ? 'upcoming' : nowMs <= endMs ? 'ongoing' : 'completed';
    if (ev.status !== computed) {
      eventBatch.update(eventDoc.ref, { status: computed, updatedAt: nowIso });
      updatedEvents += 1;
    }
  }

  if (updatedEvents > 0) {
    await eventBatch.commit();
  }
});
