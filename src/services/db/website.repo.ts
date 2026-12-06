import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  type Unsubscribe,
  where,
} from 'firebase/firestore';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import { getFirebaseClient } from '@/services/firebase/client';
import type {
  EditorialBoard,
  MediaAsset,
  PublicAchievementProjection,
  PublicAnnouncementProjection,
  PublicCompetitionResultProjection,
  PublicEventProjection,
  SocietyPublication,
  WebsiteDraftConfig,
  WebsitePage,
  WebsitePageVersion,
  WebsitePublishedManifest,
  WebsiteRelease,
} from '@/types/domain';

export function subscribeWebsiteDraft(
  siteId: string,
  onData: (draft: WebsiteDraftConfig | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.WEBSITE_DRAFTS, siteId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as WebsiteDraftConfig) : null);
    },
    (err) => onError?.(err),
  );
}

export function subscribeWebsitePublished(
  siteId: string,
  onData: (manifest: WebsitePublishedManifest | null) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.WEBSITE_PUBLISHED, siteId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as WebsitePublishedManifest) : null);
    },
    (err) => onError?.(err),
  );
}

export function subscribeWebsiteReleases(
  siteId: string,
  onData: (releases: WebsiteRelease[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.WEBSITE_RELEASES),
    where('siteId', '==', siteId),
    orderBy('releaseNumber', 'desc'),
    limit(40),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as WebsiteRelease), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribeWebsitePages(
  onData: (pages: WebsitePage[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.WEBSITE_PAGES), orderBy('navOrder', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as WebsitePage;
          return {
            ...data,
            id: d.id,
            createdAt: toIsoString(data.createdAt),
            updatedAt: toIsoString(data.updatedAt),
          };
        }),
      );
    },
    (err) => onError?.(err),
  );
}

export function subscribeWebsitePageVersions(
  onData: (versions: WebsitePageVersion[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.WEBSITE_PAGE_VERSIONS),
    orderBy('publishedAt', 'desc'),
    limit(60),
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as WebsitePageVersion), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribePublications(
  onData: (pubs: SocietyPublication[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.PUBLICATIONS), orderBy('publicationDate', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as SocietyPublication), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribePublishedPublicationsOnly(
  onData: (pubs: SocietyPublication[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.PUBLICATIONS), where('status', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ ...(d.data() as SocietyPublication), id: d.id }));
      list.sort((a, b) => (b.publicationDate || '').localeCompare(a.publicationDate || ''));
      onData(list);
    },
    (err) => onError?.(err),
  );
}

export function subscribeEditorialBoards(
  onData: (boards: EditorialBoard[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.EDITORIAL_BOARDS), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as EditorialBoard), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribePublishedEditorialBoardsOnly(
  onData: (boards: EditorialBoard[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.EDITORIAL_BOARDS), where('status', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as EditorialBoard), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribeMediaAssets(
  onData: (assets: MediaAsset[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.MEDIA_ASSETS), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as MediaAsset), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribePublishedMediaAssetsOnly(
  onData: (assets: MediaAsset[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.MEDIA_ASSETS), where('status', '==', 'published'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ ...(d.data() as MediaAsset), id: d.id })));
    },
    (err) => onError?.(err),
  );
}

export function subscribePublicEventsProjection(
  onData: (events: PublicEventProjection[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    collection(db, COLLECTIONS.PUBLIC_EVENTS),
    (snap) => {
      const items = snap.docs.map((d) => ({ ...(d.data() as PublicEventProjection), id: d.id }));
      items.sort((a, b) => (a.startAt || '').localeCompare(b.startAt || ''));
      onData(items);
    },
    (err) => onError?.(err),
  );
}

export function subscribePublicAnnouncements(
  onData: (items: PublicAnnouncementProjection[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    collection(db, COLLECTIONS.PUBLIC_ANNOUNCEMENTS),
    (snap) => {
      const list = snap.docs.map((d) => ({ ...(d.data() as PublicAnnouncementProjection), id: d.id }));
      list.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
      onData(list);
    },
    (err) => onError?.(err),
  );
}

export function subscribePublicAchievements(
  onData: (items: PublicAchievementProjection[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    collection(db, COLLECTIONS.PUBLIC_ACHIEVEMENTS),
    (snap) => {
      const list = snap.docs.map((d) => ({ ...(d.data() as PublicAchievementProjection), id: d.id }));
      list.sort((a, b) => (b.awardedDate || '').localeCompare(a.awardedDate || ''));
      onData(list);
    },
    (err) => onError?.(err),
  );
}

export function subscribePublicResults(
  onData: (items: PublicCompetitionResultProjection[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    collection(db, COLLECTIONS.PUBLIC_RESULTS),
    (snap) => {
      const list = snap.docs.map((d) => ({ ...(d.data() as PublicCompetitionResultProjection), id: d.id }));
      list.sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
      onData(list);
    },
    (err) => onError?.(err),
  );
}
