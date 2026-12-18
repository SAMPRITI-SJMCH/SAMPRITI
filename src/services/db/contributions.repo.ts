import {
  collection,
  limit,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from './collections';
import type {
  ContributionClaimRecord,
  InstitutionalReportRecord,
  InstitutionalReportVersion,
  ReportTemplateRecord,
} from '@/types/domain';

export function subscribeContributionClaims(
  params: { uid: string; canReviewAll: boolean },
  onData: (claims: ContributionClaimRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const base = collection(db, COLLECTIONS.CONTRIBUTION_CLAIMS);
  const q = params.canReviewAll
    ? query(base, limit(200))
    : query(base, where('memberUid', '==', params.uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ ...(d.data() as ContributionClaimRecord), id: d.id }))
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      onData(rows);
    },
    (err) => onError?.(err),
  );
}

export function subscribeInstitutionalReports(
  params: { uid: string; canManageAll: boolean },
  onData: (reports: InstitutionalReportRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const base = collection(db, COLLECTIONS.INSTITUTIONAL_REPORTS);
  const q = params.canManageAll
    ? query(base, limit(100))
    : query(base, where('visibility', '==', 'all_members'), where('status', 'in', ['finalized', 'archived']), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const rows = snap.docs
        .map((d) => ({ ...(d.data() as InstitutionalReportRecord), id: d.id }))
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      onData(rows);
    },
    (err) => onError?.(err),
  );
}

export function subscribeReportTemplates(
  onData: (templates: ReportTemplateRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    query(collection(db, COLLECTIONS.REPORT_TEMPLATES), limit(50)),
    (snap) => onData(snap.docs.map((d) => ({ ...(d.data() as ReportTemplateRecord), id: d.id }))),
    (err) => onError?.(err),
  );
}

export function subscribeReportVersions(
  reportId: string,
  onData: (versions: InstitutionalReportVersion[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  return onSnapshot(
    query(collection(db, COLLECTIONS.INSTITUTIONAL_REPORT_VERSIONS), where('reportId', '==', reportId), limit(50)),
    (snap) =>
      onData(
        snap.docs
          .map((d) => ({ ...(d.data() as InstitutionalReportVersion), id: d.id }))
          .sort((a, b) => b.versionNumber - a.versionNumber),
      ),
    (err) => onError?.(err),
  );
}
