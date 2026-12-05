import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type { SocietyAnnouncement } from '@/types/domain';

function mapAnnouncementDoc(id: string, data: Record<string, unknown>): SocietyAnnouncement {
  return {
    id,
    title: String(data.title || ''),
    body: String(data.body || ''),
    category: (data.category as SocietyAnnouncement['category']) || 'general',
    eventId: data.eventId ? String(data.eventId) : undefined,
    pinned: Boolean(data.pinned),
    authorUid: String(data.authorUid || ''),
    authorName: String(data.authorName || ''),
    authorRole: (data.authorRole as SocietyAnnouncement['authorRole']) || 'secretary',
    sessionId: data.sessionId ? String(data.sessionId) : undefined,
    sessionLabel: data.sessionLabel ? String(data.sessionLabel) : undefined,
    configVersionId: data.configVersionId ? String(data.configVersionId) : undefined,
    configVersionNumber:
      typeof data.configVersionNumber === 'number' ? data.configVersionNumber : undefined,
    publishedAt: toIsoString(data.publishedAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function subscribeAnnouncements(
  onData: (announcements: SocietyAnnouncement[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.ANNOUNCEMENTS),
    orderBy('pinned', 'desc'),
    orderBy('publishedAt', 'desc'),
    limit(100),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapAnnouncementDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}
