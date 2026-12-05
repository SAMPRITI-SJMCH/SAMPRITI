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
import type { MemberInvite, MemberProfile } from '@/types/domain';

function mapMemberDoc(id: string, data: Record<string, unknown>): MemberProfile {
  const stats = (data.stats as Record<string, unknown> | undefined) || {};
  return {
    uid: id,
    name: String(data.name || 'Unnamed Member'),
    email: String(data.email || ''),
    role: (data.role as MemberProfile['role']) || 'member',
    designation: String(data.designation || 'Member'),
    batchOrDepartment: data.batchOrDepartment ? String(data.batchOrDepartment) : undefined,
    phone: data.phone ? String(data.phone) : undefined,
    bio: data.bio ? String(data.bio) : undefined,
    avatarUrl: data.avatarUrl ? String(data.avatarUrl) : undefined,
    avatarStoragePath: data.avatarStoragePath ? String(data.avatarStoragePath) : undefined,
    joinedAt: toIsoString(data.joinedAt, new Date().toISOString()),
    status: (data.status as MemberProfile['status']) || 'active',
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
