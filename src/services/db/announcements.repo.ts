import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from './collections';
import type {
  AnnouncementAcknowledgement,
  AnnouncementAudienceScope,
  AnnouncementPriority,
  SocietyAnnouncement,
  UserRole,
} from '@/types/domain';

export function mapAnnouncementDoc(docSnap: QueryDocumentSnapshot): SocietyAnnouncement {
  const data = docSnap.data();
  const priorityRaw = String(data.priority || 'general');
  const priority: AnnouncementPriority =
    priorityRaw === 'urgent' || priorityRaw === 'important' ? priorityRaw : 'general';
  const scopeRaw = String(data.audienceScope || 'all_members');
  const audienceScope: AnnouncementAudienceScope =
    scopeRaw === 'staff_only' || scopeRaw === 'project_participants' ? scopeRaw : 'all_members';
  return {
    id: docSnap.id,
    title: String(data.title || 'Announcement'),
    body: String(data.body || ''),
    category: String(data.category || 'General Notice'),
    eventId: data.eventId ? String(data.eventId) : undefined,
    pinned: Boolean(data.pinned),
    priority,
    requireAcknowledgement: Boolean(data.requireAcknowledgement),
    acknowledgementDeadline: data.acknowledgementDeadline
      ? toIsoString(data.acknowledgementDeadline)
      : undefined,
    audienceScope,
    audienceProjectId: data.audienceProjectId ? String(data.audienceProjectId) : undefined,
    audienceProjectTitle: data.audienceProjectTitle ? String(data.audienceProjectTitle) : undefined,
    announcementVersion:
      typeof data.announcementVersion === 'number' && data.announcementVersion >= 1
        ? data.announcementVersion
        : 1,
    lastRevisedAt: data.lastRevisedAt ? toIsoString(data.lastRevisedAt) : undefined,
    authorUid: String(data.authorUid || ''),
    authorName: String(data.authorName || 'Society Staff'),
    authorRole: (data.authorRole || 'secretary') as UserRole,
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    configVersionId: data.configVersionId ? String(data.configVersionId) : undefined,
    configVersionNumber:
      typeof data.configVersionNumber === 'number' ? data.configVersionNumber : undefined,
    publishedAt: toIsoString(data.publishedAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function sortAnnouncements(list: SocietyAnnouncement[]): SocietyAnnouncement[] {
  const weight = { urgent: 3, important: 2, general: 1 };
  return [...list].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    const pa = weight[a.priority || 'general'];
    const pb = weight[b.priority || 'general'];
    if (pa !== pb) return pb - pa;
    return (b.publishedAt || '').localeCompare(a.publishedAt || '');
  });
}

export function subscribeAnnouncements(
  onData: (announcements: SocietyAnnouncement[]) => void,
  onError?: (err: Error) => void,
  scope?: {
    canManageAll: boolean;
    role?: UserRole | null;
    projectIds?: string[];
  },
): Unsubscribe {
  const { db } = getFirebaseClient();
  if (!scope || scope.canManageAll) {
    const q = query(
      collection(db, COLLECTIONS.ANNOUNCEMENTS),
      orderBy('pinned', 'desc'),
      orderBy('publishedAt', 'desc'),
      limit(100),
    );
    return onSnapshot(
      q,
      (snap) => onData(sortAnnouncements(snap.docs.map(mapAnnouncementDoc))),
      (err) => onError?.(err),
    );
  }

  // Scoped member subscriptions avoid hitting staff_only or unrelated project_participants documents.
  const buckets = new Map<string, SocietyAnnouncement[]>();
  const emit = () => {
    const byId = new Map<string, SocietyAnnouncement>();
    for (const items of buckets.values()) {
      for (const a of items) byId.set(a.id, a);
    }
    onData(sortAnnouncements(Array.from(byId.values())));
  };

  const unsubs: Unsubscribe[] = [];
  unsubs.push(
    onSnapshot(
      query(
        collection(db, COLLECTIONS.ANNOUNCEMENTS),
        where('audienceScope', '==', 'all_members'),
        limit(100),
      ),
      (snap) => {
        buckets.set('all_members', snap.docs.map(mapAnnouncementDoc));
        emit();
      },
      (err) => onError?.(err),
    ),
  );

  if (scope.role === 'super_admin' || scope.role === 'secretary') {
    unsubs.push(
      onSnapshot(
        query(
          collection(db, COLLECTIONS.ANNOUNCEMENTS),
          where('audienceScope', '==', 'staff_only'),
          limit(50),
        ),
        (snap) => {
          buckets.set('staff_only', snap.docs.map(mapAnnouncementDoc));
          emit();
        },
        (err) => onError?.(err),
      ),
    );
  }

  const projectIds = Array.from(new Set((scope.projectIds || []).filter(Boolean)));
  for (let i = 0; i < projectIds.length; i += 10) {
    const chunk = projectIds.slice(i, i + 10);
    const key = `proj_${i}`;
    unsubs.push(
      onSnapshot(
        query(
          collection(db, COLLECTIONS.ANNOUNCEMENTS),
          where('audienceProjectId', 'in', chunk),
          limit(50),
        ),
        (snap) => {
          buckets.set(key, snap.docs.map(mapAnnouncementDoc));
          emit();
        },
        (err) => onError?.(err),
      ),
    );
  }

  return () => unsubs.forEach((u) => u());
}

export function subscribeAnnouncementAcknowledgements(
  canManageAll: boolean,
  uid: string,
  onData: (acks: AnnouncementAcknowledgement[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = canManageAll
    ? query(collection(db, COLLECTIONS.ANNOUNCEMENT_ACKNOWLEDGEMENTS), limit(500))
    : query(
        collection(db, COLLECTIONS.ANNOUNCEMENT_ACKNOWLEDGEMENTS),
        where('uid', '==', uid),
        limit(150),
      );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            announcementId: String(data.announcementId || ''),
            announcementVersion: Number(data.announcementVersion || 1),
            uid: String(data.uid || ''),
            memberName: String(data.memberName || 'Member'),
            memberDesignation: data.memberDesignation ? String(data.memberDesignation) : undefined,
            acknowledgedAt: toIsoString(data.acknowledgedAt),
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}
