import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type { PortalNotification } from '@/types/domain';

function mapNotificationDoc(id: string, data: Record<string, unknown>): PortalNotification {
  return {
    id,
    recipientUid: String(data.recipientUid || ''),
    type: (data.type as PortalNotification['type']) || 'announcement',
    title: String(data.title || ''),
    body: String(data.body || ''),
    actionRoute: String(data.actionRoute || '/'),
    read: Boolean(data.read),
    createdAt: toIsoString(data.createdAt),
    dedupeKey: data.dedupeKey ? String(data.dedupeKey) : undefined,
  };
}

export function subscribeNotificationsForUser(
  uid: string,
  onData: (notifications: PortalNotification[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.NOTIFICATIONS),
    where('recipientUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(60),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapNotificationDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { db } = getFirebaseClient();
  await updateDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notificationId), { read: true });
}

export async function markAllNotificationsRead(notifications: PortalNotification[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;

  const { db } = getFirebaseClient();
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, COLLECTIONS.NOTIFICATIONS, n.id), { read: true });
  }
  await batch.commit();
}
