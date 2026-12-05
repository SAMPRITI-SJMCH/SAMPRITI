import { adminDb, adminMessaging, COLLECTIONS } from './helpers.js';

export interface NotificationInput {
  recipientUids: string[];
  type: string;
  title: string;
  body: string;
  actionRoute: string;
  dedupeKey?: string;
}

export async function dispatchNotifications(input: NotificationInput): Promise<void> {
  const uniqueUids = Array.from(new Set(input.recipientUids.filter(Boolean)));
  if (uniqueUids.length === 0) return;

  const now = new Date().toISOString();
  const batch = adminDb.batch();

  for (const uid of uniqueUids) {
    const docRef = input.dedupeKey
      ? adminDb.collection(COLLECTIONS.NOTIFICATIONS).doc(`${input.dedupeKey}_${uid}`)
      : adminDb.collection(COLLECTIONS.NOTIFICATIONS).doc();

    batch.set(
      docRef,
      {
        recipientUid: uid,
        type: input.type,
        title: input.title,
        body: input.body,
        actionRoute: input.actionRoute,
        read: false,
        createdAt: now,
        ...(input.dedupeKey ? { dedupeKey: `${input.dedupeKey}_${uid}` } : {}),
      },
      { merge: true },
    );
  }

  await batch.commit();

  // Best-effort FCM push dispatch across registered user devices
  const tokenDocs = await Promise.all(
    uniqueUids.map((uid) =>
      adminDb.collection(COLLECTIONS.MEMBERS).doc(uid).collection('devices').get(),
    ),
  );

  const tokens: Array<{ uid: string; docId: string; token: string }> = [];
  tokenDocs.forEach((snap, idx) => {
    const uid = uniqueUids[idx];
    snap.docs.forEach((d) => {
      const token = d.data().token;
      if (typeof token === 'string' && token.length > 0) {
        tokens.push({ uid, docId: d.id, token });
      }
    });
  });

  if (tokens.length === 0) return;

  // Send in chunks of 500 (FCM multicast limit)
  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const response = await adminMessaging.sendEachForMulticast({
      tokens: chunk.map((c) => c.token),
      notification: {
        title: input.title,
        body: input.body,
      },
      data: {
        actionRoute: input.actionRoute,
        type: input.type,
        dedupeKey: input.dedupeKey || '',
      },
    });

    // Prune invalid/expired registration tokens
    const cleanupBatch = adminDb.batch();
    let hasCleanup = false;
    response.responses.forEach((res, idx) => {
      if (!res.success) {
        const code = res.error?.code;
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          const item = chunk[idx];
          cleanupBatch.delete(
            adminDb
              .collection(COLLECTIONS.MEMBERS)
              .doc(item.uid)
              .collection('devices')
              .doc(item.docId),
          );
          hasCleanup = true;
        }
      }
    });
    if (hasCleanup) {
      await cleanupBatch.commit();
    }
  }
}

export async function getStaffUids(): Promise<string[]> {
  const snap = await adminDb
    .collection(COLLECTIONS.MEMBERS)
    .where('role', 'in', ['super_admin', 'secretary'])
    .where('status', '==', 'active')
    .get();
  return snap.docs.map((d) => d.id);
}

export async function getAllActiveMemberUids(): Promise<string[]> {
  const snap = await adminDb
    .collection(COLLECTIONS.MEMBERS)
    .where('status', '==', 'active')
    .get();
  return snap.docs.map((d) => d.id);
}
