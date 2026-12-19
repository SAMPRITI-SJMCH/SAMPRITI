import {
  collection,
  doc,
  documentId,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  type DocumentData,
  type Query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import type {
  BackupRecord,
  HandoverRecord,
  InstitutionalAssetRecord,
  InstitutionalExportManifest,
  RecoveryLogEntry,
} from '@/types/domain';

export async function fetchCollectionPaginated(
  collectionName: string,
  pageSize = 200,
  filters: QueryConstraint[] = [],
): Promise<Array<{ id: string; data: Record<string, unknown> }>> {
  const { db } = getFirebaseClient();
  const rows: Array<{ id: string; data: Record<string, unknown> }> = [];
  let cursor: QueryDocumentSnapshot | null = null;

  while (true) {
    const q: Query<DocumentData> = cursor
      ? query(collection(db, collectionName), ...filters, orderBy(documentId()), startAfter(cursor), limit(pageSize))
      : query(collection(db, collectionName), ...filters, orderBy(documentId()), limit(pageSize));
    const snap: QuerySnapshot<DocumentData> = await getDocs(q);
    for (const d of snap.docs) {
      rows.push({ id: d.id, data: d.data() as Record<string, unknown> });
    }
    if (snap.docs.length < pageSize) {
      break;
    }
    cursor = snap.docs[snap.docs.length - 1];
  }
  return rows;
}

export async function fetchMemberPrivateContactMap(
  memberUids: string[],
): Promise<Record<string, Record<string, unknown>>> {
  const { db } = getFirebaseClient();
  const out: Record<string, Record<string, unknown>> = {};
  for (const uid of memberUids) {
    const snap = await getDocs(collection(db, COLLECTIONS.MEMBERS, uid, 'private')).catch(() => null);
    if (!snap || snap.empty) continue;
    const merged: Record<string, unknown> = {};
    snap.docs.forEach((d) => {
      merged[d.id] = d.data();
    });
    out[uid] = merged;
  }
  return out;
}

function mapBackupRecord(id: string, d: Record<string, unknown>): BackupRecord {
  return {
    id,
    schemaVersion: Number(d.schemaVersion || 1),
    format: (d.format as BackupRecord['format']) || 'json',
    categories: Array.isArray(d.categories) ? (d.categories as BackupRecord['categories']) : [],
    includePrivateContacts: Boolean(d.includePrivateContacts),
    includedCollections: Array.isArray(d.includedCollections) ? d.includedCollections.map(String) : [],
    excludedData: Array.isArray(d.excludedData) ? d.excludedData.map(String) : [],
    recordCounts: (d.recordCounts as Record<string, number>) || {},
    totalRecords: Number(d.totalRecords || 0),
    checksumSha256: String(d.checksumSha256 || ''),
    createdByUid: String(d.createdByUid || ''),
    createdByEmail: String(d.createdByEmail || ''),
    createdAt: toIsoString(d.createdAt, new Date().toISOString()),
    notes: d.notes ? String(d.notes) : undefined,
  };
}

function mapRecoveryLog(id: string, d: Record<string, unknown>): RecoveryLogEntry {
  return {
    id,
    backupId: String(d.backupId || ''),
    backupSchemaVersion: Number(d.backupSchemaVersion || 1),
    backupChecksumSha256: String(d.backupChecksumSha256 || ''),
    status: (d.status as RecoveryLogEntry['status']) || 'completed',
    restoredTargets: Array.isArray(d.restoredTargets) ? d.restoredTargets.map(String) : [],
    skippedTargets: Array.isArray(d.skippedTargets) ? d.skippedTargets.map(String) : [],
    conflictsCount: Number(d.conflictsCount || 0),
    actorUid: String(d.actorUid || ''),
    actorEmail: String(d.actorEmail || ''),
    startedAt: toIsoString(d.startedAt, new Date().toISOString()),
    completedAt: d.completedAt ? toIsoString(d.completedAt) : undefined,
    errorMessage: d.errorMessage ? String(d.errorMessage) : undefined,
  };
}

function mapHandoverRecord(id: string, d: Record<string, unknown>): HandoverRecord {
  return {
    id,
    sessionId: String(d.sessionId || ''),
    sessionLabel: String(d.sessionLabel || ''),
    outgoingUid: String(d.outgoingUid || ''),
    outgoingEmail: String(d.outgoingEmail || ''),
    incomingUid: d.incomingUid ? String(d.incomingUid) : undefined,
    incomingEmail: d.incomingEmail ? String(d.incomingEmail) : undefined,
    status: (d.status as HandoverRecord['status']) || 'in_progress',
    checklist: Array.isArray(d.checklist) ? (d.checklist as HandoverRecord['checklist']) : [],
    verifiedBackupId: d.verifiedBackupId ? String(d.verifiedBackupId) : undefined,
    verifiedBackupAt: d.verifiedBackupAt ? String(d.verifiedBackupAt) : undefined,
    assetRegisterReviewedAt: d.assetRegisterReviewedAt ? String(d.assetRegisterReviewedAt) : undefined,
    websiteReviewedAt: d.websiteReviewedAt ? String(d.websiteReviewedAt) : undefined,
    rolloverCompleted: Boolean(d.rolloverCompleted),
    successionCompleted: Boolean(d.successionCompleted),
    notes: d.notes ? String(d.notes) : undefined,
    createdAt: toIsoString(d.createdAt, new Date().toISOString()),
    updatedAt: toIsoString(d.updatedAt, new Date().toISOString()),
    completedAt: d.completedAt ? toIsoString(d.completedAt) : undefined,
    completedByUid: d.completedByUid ? String(d.completedByUid) : undefined,
  };
}

function mapAssetRecord(id: string, d: Record<string, unknown>): InstitutionalAssetRecord {
  return {
    id,
    category: (d.category as InstitutionalAssetRecord['category']) || 'domain',
    name: String(d.name || ''),
    identifier: String(d.identifier || ''),
    provider: String(d.provider || ''),
    authorityScope: (d.authorityScope as InstitutionalAssetRecord['authorityScope']) || 'institutional_official',
    ownerOrCustodian: String(d.ownerOrCustodian || ''),
    contactEmail: d.contactEmail ? String(d.contactEmail) : undefined,
    renewalCycle: d.renewalCycle ? String(d.renewalCycle) : undefined,
    nextRenewalDate: d.nextRenewalDate ? String(d.nextRenewalDate) : undefined,
    maintenanceUrl: d.maintenanceUrl ? String(d.maintenanceUrl) : undefined,
    maintenanceNotes: String(d.maintenanceNotes || ''),
    createdByUid: String(d.createdByUid || ''),
    updatedByUid: String(d.updatedByUid || ''),
    createdAt: toIsoString(d.createdAt, new Date().toISOString()),
    updatedAt: toIsoString(d.updatedAt, new Date().toISOString()),
  };
}

export function subscribeBackupRecords(
  onData: (items: BackupRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.BACKUP_RECORDS), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapBackupRecord(d.id, d.data() as Record<string, unknown>))),
    (err) => onError?.(err),
  );
}

export function subscribeRecoveryLogs(
  onData: (items: RecoveryLogEntry[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.RECOVERY_LOGS), orderBy('startedAt', 'desc'), limit(50));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapRecoveryLog(d.id, d.data() as Record<string, unknown>))),
    (err) => onError?.(err),
  );
}

export function subscribeHandoverRecords(
  onData: (items: HandoverRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.HANDOVER_RECORDS), orderBy('updatedAt', 'desc'), limit(30));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapHandoverRecord(d.id, d.data() as Record<string, unknown>))),
    (err) => onError?.(err),
  );
}

export function subscribeInstitutionalAssets(
  onData: (items: InstitutionalAssetRecord[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.INSTITUTIONAL_ASSETS), orderBy('updatedAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapAssetRecord(d.id, d.data() as Record<string, unknown>))),
    (err) => onError?.(err),
  );
}

export function subscribeExportManifests(
  onData: (items: InstitutionalExportManifest[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.EXPORT_MANIFESTS), orderBy('exportedAt', 'desc'), limit(30));
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<InstitutionalExportManifest, 'id'>),
        })),
      ),
    (err) => onError?.(err),
  );
}

export { doc };
