import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { HttpsError, type CallableRequest } from 'firebase-functions/v2/https';

if (getApps().length === 0) {
  initializeApp();
}

export const adminAuth = getAuth();
export const adminDb = process.env.FIRESTORE_DATABASE_ID
  ? getFirestore(process.env.FIRESTORE_DATABASE_ID)
  : getFirestore();
export const adminMessaging = getMessaging();

export type UserRole = 'super_admin' | 'secretary' | 'member';

export const COLLECTIONS = {
  MEMBERS: 'members',
  MEMBER_INVITES: 'member_invites',
  ENROLLMENT_REQUESTS: 'enrollment_requests',
  TEAMS: 'teams',
  EVENTS: 'events',
  TASKS: 'tasks',
  TASK_SUBMISSIONS: 'task_submissions',
  CREDIT_TRANSACTIONS: 'credit_transactions',
  ANNOUNCEMENTS: 'announcements',
  NOTIFICATIONS: 'notifications',
  AUDIT_LOGS: 'audit_logs',
  SYSTEM_SETTINGS: 'system_settings',
  CONFIG_PUBLISHED: 'config_published',
  CONFIG_DRAFTS: 'config_drafts',
  CONFIG_VERSIONS: 'config_versions',
} as const;

export const DEFAULT_CREDIT_POLICY = {
  secretaryMaxAwardPerAction: 50,
  defaultLowPriorityCredits: 10,
  defaultMediumPriorityCredits: 20,
  defaultHighPriorityCredits: 35,
  defaultUrgentPriorityCredits: 50,
  deadlineReminderHoursBefore: 24,
  achievementMilestones: [
    {
      badgeCode: 'first_contribution',
      title: 'Inaugural Contributor',
      description: 'Completed and gained approval for your first SAMPRITI task.',
      minCompletedTasks: 1,
    },
    {
      badgeCode: 'editorial_fellow',
      title: 'Editorial Fellow',
      description: 'Earned 100 verified SAMPRITI contribution credits.',
      minCredits: 100,
    },
    {
      badgeCode: 'society_pillar',
      title: 'Pillar of SAMPRITI',
      description: 'Completed 10 verified tasks for the Journal Society.',
      minCompletedTasks: 10,
    },
    {
      badgeCode: 'laureate_scribe',
      title: 'Laureate Scribe',
      description: 'Accumulated 300+ verified contribution credits.',
      minCredits: 300,
    },
  ],
};

export interface AuthCaller {
  uid: string;
  email: string;
  role: UserRole;
}

export async function requireAuthenticatedCaller(
  request: CallableRequest<unknown>,
  allowedRoles?: UserRole[],
): Promise<AuthCaller> {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }

  const uid = request.auth.uid;
  const claimRole = request.auth.token.role as UserRole | undefined;
  const memberSnap = await adminDb.collection(COLLECTIONS.MEMBERS).doc(uid).get();

  let effectiveRole: UserRole | null =
    claimRole === 'super_admin' || claimRole === 'secretary' || claimRole === 'member'
      ? claimRole
      : null;

  if (memberSnap.exists) {
    const memberData = memberSnap.data() || {};
    if (memberData.status === 'suspended') {
      throw new HttpsError('permission-denied', 'Your SAMPRITI portal membership is suspended.');
    }
    if (!effectiveRole && (memberData.role === 'super_admin' || memberData.role === 'secretary' || memberData.role === 'member')) {
      effectiveRole = memberData.role;
    }
  }

  if (!effectiveRole) {
    throw new HttpsError(
      'permission-denied',
      'No SAMPRITI portal role is assigned to your account.',
    );
  }

  if (allowedRoles && !allowedRoles.includes(effectiveRole)) {
    throw new HttpsError(
      'permission-denied',
      `This operation requires one of: ${allowedRoles.join(', ')}.`,
    );
  }

  return {
    uid,
    email: String(request.auth.token.email || memberSnap.data()?.email || ''),
    role: effectiveRole,
  };
}

export async function writeAuditLog(params: {
  actorUid: string;
  actorEmail?: string;
  actorRole: UserRole;
  action: string;
  targetType: 'member' | 'task' | 'submission' | 'event' | 'credit' | 'announcement' | 'settings';
  targetId: string;
  details: Record<string, unknown>;
}): Promise<void> {
  await adminDb.collection(COLLECTIONS.AUDIT_LOGS).add({
    ...params,
    createdAt: new Date().toISOString(),
  });
}

export function assertNonEmptyString(val: unknown, fieldName: string, maxLen = 400): string {
  if (typeof val !== 'string' || val.trim().length === 0) {
    throw new HttpsError('invalid-argument', `${fieldName} is required.`);
  }
  return val.trim().slice(0, maxLen);
}
