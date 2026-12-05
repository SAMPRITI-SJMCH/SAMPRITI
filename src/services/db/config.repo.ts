import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import {
  DEFAULT_PUBLISHED_CONFIG,
  SAMPRITI_SOCIETY_ID,
  hydratePublishedConfig,
} from '@/config/defaultPortalConfig';
import type {
  ConfigurationVersion,
  CreditPolicySettings,
  DraftPortalConfiguration,
  PortalConfigSettings,
  PublishedPortalConfiguration,
} from '@/types/domain';

export function subscribePublishedConfig(
  onData: (config: PublishedPortalConfiguration, hasPublishedDoc: boolean) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();

  let hasPublished = false;
  let rawPublished: Partial<PublishedPortalConfiguration> | null = null;
  let legacyCredit: Partial<CreditPolicySettings> | null = null;
  let legacyPortal: Partial<PortalConfigSettings> | null = null;

  const emit = () => {
    onData(
      hydratePublishedConfig(rawPublished, {
        creditPolicy: legacyCredit,
        portalConfig: legacyPortal,
      }),
      hasPublished,
    );
  };

  const unsubPublished = onSnapshot(
    doc(db, COLLECTIONS.CONFIG_PUBLISHED, SAMPRITI_SOCIETY_ID),
    (snap) => {
      hasPublished = snap.exists();
      rawPublished = snap.exists() ? (snap.data() as Partial<PublishedPortalConfiguration>) : null;
      emit();
    },
    (err) => {
      onData(DEFAULT_PUBLISHED_CONFIG, false);
      onError?.(err);
    },
  );

  // Only read legacy system_settings for initial migration hydration before config_published exists
  const unsubCredit = onSnapshot(
    doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'credit_policy'),
    (snap) => {
      legacyCredit = snap.exists() ? (snap.data() as Partial<CreditPolicySettings>) : null;
      if (!hasPublished) emit();
    },
    () => {
      // Ignore if unreadable before auth settles
    },
  );

  const unsubPortal = onSnapshot(
    doc(db, COLLECTIONS.SYSTEM_SETTINGS, 'portal_config'),
    (snap) => {
      legacyPortal = snap.exists() ? (snap.data() as Partial<PortalConfigSettings>) : null;
      if (!hasPublished) emit();
    },
    () => {
      // Ignore if unreadable
    },
  );

  return () => {
    unsubPublished();
    unsubCredit();
    unsubPortal();
  };
}

export function subscribeDraftConfig(
  onData: (draft: DraftPortalConfiguration | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    doc(db, COLLECTIONS.CONFIG_DRAFTS, SAMPRITI_SOCIETY_ID),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as DraftPortalConfiguration);
    },
    (err) => onError?.(err),
  );
}

export function subscribeConfigVersions(
  onData: (versions: ConfigurationVersion[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.CONFIG_VERSIONS),
    where('societyId', '==', SAMPRITI_SOCIETY_ID),
    orderBy('versionNumber', 'desc'),
    limit(40),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ConfigurationVersion, 'id'>),
        })),
      );
    },
    (err) => onError?.(err),
  );
}
