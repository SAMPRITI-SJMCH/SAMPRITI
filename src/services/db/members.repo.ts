import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import { resolveNotificationPrefs } from '@/utils/notificationEngine';
import type { EnrollmentRequest, MemberInvite, MemberProfile, PrivateContactInfo } from '@/types/domain';

function mapMemberDoc(id: string, data: Record<string, unknown>): MemberProfile {
  const stats = (data.stats as Record<string, unknown> | undefined) || {};
  return {
    uid: id,
    name: String(data.name || 'Unnamed Member'),
    preferredName: data.preferredName ? String(data.preferredName) : undefined,
    email: String(data.email || ''),
    role: (data.role as MemberProfile['role']) || 'member',
    customRoleId: data.customRoleId ? String(data.customRoleId) : null,
    customRoleName: data.customRoleName ? String(data.customRoleName) : null,
    customRoleBadgeColor: data.customRoleBadgeColor
      ? (String(data.customRoleBadgeColor) as MemberProfile['customRoleBadgeColor'])
      : null,
    designation: String(data.designation || 'Member'),
    batchOrDepartment: data.batchOrDepartment ? String(data.batchOrDepartment) : undefined,
    bio: data.bio ? String(data.bio) : undefined,
    avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
    avatarStoragePath: data.avatarStoragePath ? String(data.avatarStoragePath) : undefined,
    workspacePrefs:
      data.workspacePrefs && typeof data.workspacePrefs === 'object'
        ? {
            preferredMyWorkLayout:
              (data.workspacePrefs as Record<string, unknown>).preferredMyWorkLayout === 'kanban'
                ? 'kanban'
                : (data.workspacePrefs as Record<string, unknown>).preferredMyWorkLayout === 'list'
                  ? 'list'
                  : undefined,
            preferredDashboardTab:
              (data.workspacePrefs as Record<string, unknown>).preferredDashboardTab === 'society'
                ? 'society'
                : (data.workspacePrefs as Record<string, unknown>).preferredDashboardTab === 'daily'
                  ? 'daily'
                  : undefined,
            preferredCalendarView: ['month', 'week', 'day', 'agenda'].includes(
              String((data.workspacePrefs as Record<string, unknown>).preferredCalendarView || ''),
            )
              ? ((data.workspacePrefs as Record<string, unknown>).preferredCalendarView as
                  | 'month'
                  | 'week'
                  | 'day'
                  | 'agenda')
              : undefined,
            preferredCalendarScope: [
              'my_calendar',
              'society_calendar',
              'project_calendar',
              'team_calendar',
              'leadership_calendar',
            ].includes(
              String((data.workspacePrefs as Record<string, unknown>).preferredCalendarScope || ''),
            )
              ? ((data.workspacePrefs as Record<string, unknown>).preferredCalendarScope as
                  | 'my_calendar'
                  | 'society_calendar'
                  | 'project_calendar'
                  | 'team_calendar'
                  | 'leadership_calendar')
              : undefined,
            preferredCalendarFirstDay:
              (data.workspacePrefs as Record<string, unknown>).preferredCalendarFirstDay === 0
                ? 0
                : (data.workspacePrefs as Record<string, unknown>).preferredCalendarFirstDay === 1
                  ? 1
                  : undefined,
          }
        : undefined,
    notificationPrefs:
      data.notificationPrefs && typeof data.notificationPrefs === 'object'
        ? resolveNotificationPrefs(
            data.notificationPrefs as Partial<MemberProfile['notificationPrefs']>,
          )
        : undefined,
    joinedAt: toIsoString(data.joinedAt, new Date().toISOString()),
    status: data.status === 'active' && ['member', 'secretary', 'super_admin'].includes(String(data.role)) ? 'active' : 'suspended',
    stats: {
      totalCredits: Number(stats.totalCredits || 0),
      completedTasks: Number(stats.completedTasks || 0),
      pendingTasks: Number(stats.pendingTasks || 0),
      overdueTasks: Number(stats.overdueTasks || 0),
      completionRate: Number(stats.completionRate || 0),
      eventsParticipated: Number(stats.eventsParticipated || 0),
    },
    achievements: Array.isArray(data.achievements)
      ? (data.achievements as MemberProfile['achievements'])
      : [],
    updatedAt: toIsoString(data.updatedAt, new Date().toISOString()),
    migratedFromUid: data.migratedFromUid ? String(data.migratedFromUid) : undefined,
  };
}

export async function getMemberByUid(uid: string): Promise<MemberProfile | null> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.MEMBERS, uid));
  if (!snap.exists()) {
    return null;
  }
  return mapMemberDoc(snap.id, snap.data() as Record<string, unknown>);
}

export function subscribeMemberByUid(
  uid: string,
  onData: (member: MemberProfile | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.MEMBERS, uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapMemberDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => onError?.(err),
  );
}

export function subscribeAllMembers(
  onData: (members: MemberProfile[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.MEMBERS), orderBy('stats.totalCredits', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapMemberDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

export function subscribeActiveLeaderboard(
  onData: (members: MemberProfile[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.MEMBERS),
    where('status', '==', 'active'),
    orderBy('stats.totalCredits', 'desc'),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapMemberDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

export function subscribeMemberInvites(
  onData: (invites: MemberInvite[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.MEMBER_INVITES), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            email: String(data.email || d.id),
            name: String(data.name || ''),
            role: (data.role as MemberInvite['role']) || 'member',
            designation: String(data.designation || 'Member'),
            batchOrDepartment: data.batchOrDepartment
              ? String(data.batchOrDepartment)
              : undefined,
            invitedByUid: String(data.invitedByUid || ''),
            createdAt: toIsoString(data.createdAt),
            claimedByUid: data.claimedByUid ? String(data.claimedByUid) : undefined,
            claimedAt: data.claimedAt ? toIsoString(data.claimedAt) : undefined,
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeMemberPrivateContact(
  uid: string,
  onData: (contact: PrivateContactInfo | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.MEMBERS, uid, 'private', 'contact'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onData({
        phone: data.phone ? String(data.phone) : undefined,
        updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
      });
    },
    (err) => onError?.(err),
  );
}

export function subscribeEnrollmentRequests(
  onData: (requests: EnrollmentRequest[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.ENROLLMENT_REQUESTS),
    where('status', '==', 'pending'),
    orderBy('requestedAt', 'desc'),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            uid: d.id,
            name: String(data.name || ''),
            email: String(data.email || ''),
            designation: String(data.designation || 'Editorial Member'),
            batchOrDepartment: data.batchOrDepartment ? String(data.batchOrDepartment) : undefined,
            reason: data.reason ? String(data.reason) : undefined,
            status: (data.status as EnrollmentRequest['status']) || 'pending',
            requestedAt: toIsoString(data.requestedAt),
            updatedAt: toIsoString(data.updatedAt),
            reviewedByUid: data.reviewedByUid ? String(data.reviewedByUid) : undefined,
            reviewedByName: data.reviewedByName ? String(data.reviewedByName) : undefined,
            reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
            reviewNote: data.reviewNote ? String(data.reviewNote) : undefined,
            assignedRole: data.assignedRole ? (data.assignedRole as EnrollmentRequest['assignedRole']) : undefined,
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeOwnEnrollmentRequest(
  uid: string,
  onData: (request: EnrollmentRequest | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.ENROLLMENT_REQUESTS, uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onData({
        uid: snap.id,
        name: String(data.name || ''),
        email: String(data.email || ''),
        designation: String(data.designation || 'Editorial Member'),
        batchOrDepartment: data.batchOrDepartment ? String(data.batchOrDepartment) : undefined,
        reason: data.reason ? String(data.reason) : undefined,
        status: (data.status as EnrollmentRequest['status']) || 'pending',
        requestedAt: toIsoString(data.requestedAt),
        updatedAt: toIsoString(data.updatedAt),
        reviewedByUid: data.reviewedByUid ? String(data.reviewedByUid) : undefined,
        reviewedByName: data.reviewedByName ? String(data.reviewedByName) : undefined,
        reviewedAt: data.reviewedAt ? toIsoString(data.reviewedAt) : undefined,
        reviewNote: data.reviewNote ? String(data.reviewNote) : undefined,
        assignedRole: data.assignedRole ? (data.assignedRole as EnrollmentRequest['assignedRole']) : undefined,
      });
    },
    (err) => onError?.(err),
  );
}
