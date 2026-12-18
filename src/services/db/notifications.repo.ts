import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  doc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from './collections';
import type {
  NotificationCategory,
  NotificationPriority,
  NotificationType,
  PortalNotification,
} from '@/types/domain';
import { inferNotificationCategory, inferNotificationPriority } from '@/utils/notificationEngine';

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
    limit(150),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          const type = (data.type || 'announcement') as NotificationType;
          const category = inferNotificationCategory(
            type,
            data.category ? (String(data.category) as NotificationCategory) : undefined,
          );
          const priority = inferNotificationPriority({
            type,
            priority: data.priority ? (String(data.priority) as NotificationPriority) : undefined,
            isMandatory: Boolean(data.isMandatory),
          });
          return {
            id: d.id,
            recipientUid: String(data.recipientUid || uid),
            type,
            category,
            priority,
            title: String(data.title || 'Notification'),
            body: String(data.body || ''),
            actionRoute: String(data.actionRoute || '/'),
            read: Boolean(data.read),
            readAt: data.readAt ? toIsoString(data.readAt) : undefined,
            archived: Boolean(data.archived),
            archivedAt: data.archivedAt ? toIsoString(data.archivedAt) : undefined,
            isMandatory: Boolean(data.isMandatory),
            actorUid: data.actorUid ? String(data.actorUid) : undefined,
            actorName: data.actorName ? String(data.actorName) : undefined,
            sourceType: data.sourceType ? (String(data.sourceType) as PortalNotification['sourceType']) : undefined,
            sourceId: data.sourceId ? String(data.sourceId) : undefined,
            createdAt: toIsoString(data.createdAt),
            dedupeKey: data.dedupeKey ? String(data.dedupeKey) : undefined,
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { db } = getFirebaseClient();
  await updateDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notificationId), {
    read: true,
    readAt: new Date().toISOString(),
  });
}

export async function markNotificationUnread(notificationId: string): Promise<void> {
  const { db } = getFirebaseClient();
  await updateDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notificationId), {
    read: false,
    readAt: '',
  });
}

export async function archiveNotification(notificationId: string): Promise<void> {
  const { db } = getFirebaseClient();
  const now = new Date().toISOString();
  await updateDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notificationId), {
    read: true,
    readAt: now,
    archived: true,
    archivedAt: now,
  });
}

export async function restoreNotification(notificationId: string): Promise<void> {
  const { db } = getFirebaseClient();
  await updateDoc(doc(db, COLLECTIONS.NOTIFICATIONS, notificationId), {
    archived: false,
    archivedAt: '',
  });
}

export async function markAllNotificationsRead(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;
  const { db } = getFirebaseClient();
  const now = new Date().toISOString();
  for (let i = 0; i < notificationIds.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of notificationIds.slice(i, i + 400)) {
      batch.update(doc(db, COLLECTIONS.NOTIFICATIONS, id), { read: true, readAt: now });
    }
    await batch.commit();
  }
}
