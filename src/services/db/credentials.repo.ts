import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  startAfter,
  where,
  writeBatch,
  setDoc,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS } from '@/services/db/collections';
import {
  buildCredentialCounterId,
  buildMinimalVerificationIndexRecord,
  canTransitionCredentialStatus,
  computeCredentialSnapshotHash,
  formatReferenceNumber,
  generateVerificationId,
  isApprovalQuorumSatisfied,
  reserveSequenceRange,
  validateApprovalAction,
  invalidateApprovalsForMaterialEdit,
  validateCertificateTemplateElements,
} from '@/utils/credentialsEngine';
import type {
  CertificateBatchRecord,
  CertificateCounterRecord,
  CertificateRecord,
  CertificateSnapshotVersion,
  CertificateTemplateRecord,
  CertificateTemplateVersion,
  CredentialApprovalSlot,
  CredentialCorrectionRequest,
  CredentialKind,
  CredentialLifecycleStatus,
  CredentialVerificationIndexRecord,
  OfficialLetterRecord,
  OfficialLetterSnapshotVersion,
  RecognitionRecord,
} from '@/types/domain';

const DEFAULT_PAGE_SIZE = 25;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips `undefined` properties from plain objects/arrays before Firestore writes,
 * while preserving Firestore Timestamps, DocumentReferences, FieldValues, Dates, and class instances.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export interface PaginatedResult<T> {
  items: T[];
  lastCursor: QueryDocumentSnapshot | null;
  hasMore: boolean;
}

export async function listCertificateTemplates(options: {
  kind?: CredentialKind;
  status?: 'draft' | 'active' | 'archived';
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
} = {}): Promise<PaginatedResult<CertificateTemplateRecord>> {
  const { db } = getFirebaseClient();
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, 50);
  const constraints: QueryConstraint[] = [];
  if (options.kind) constraints.push(where('kind', '==', options.kind));
  if (options.status) constraints.push(where('status', '==', options.status));
  constraints.push(orderBy('updatedAt', 'desc'));
  if (options.cursor) constraints.push(startAfter(options.cursor));
  constraints.push(limit(pageSize + 1));

  const snap = await getDocs(query(collection(db, COLLECTIONS.CERTIFICATE_TEMPLATES), ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: pageDocs.map((d) => d.data() as CertificateTemplateRecord),
    lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}

export async function saveCertificateTemplateDraft(template: CertificateTemplateRecord): Promise<void> {
  const validation = validateCertificateTemplateElements(template.elements);
  if (!validation.valid) {
    throw new Error(`Invalid certificate template elements: ${validation.errors.join(' ')}`);
  }
  const { db } = getFirebaseClient();
  await writeBatch(db)
    .set(doc(db, COLLECTIONS.CERTIFICATE_TEMPLATES, template.id), stripUndefinedDeep(template), { merge: false })
    .commit();
}

export async function publishCertificateTemplateVersion(params: {
  template: CertificateTemplateRecord;
  publishedByUid: string;
  publishedByName: string;
}): Promise<CertificateTemplateVersion> {
  const validation = validateCertificateTemplateElements(params.template.elements);
  if (!validation.valid) {
    throw new Error(`Invalid certificate template elements: ${validation.errors.join(' ')}`);
  }
  const { db } = getFirebaseClient();
  const nextVersion = params.template.currentVersion + 1;
  const versionId = `${params.template.id}__v${nextVersion}`;
  const now = new Date().toISOString();

  const versionDoc: CertificateTemplateVersion = {
    id: versionId,
    templateId: params.template.id,
    versionNumber: nextVersion,
    name: params.template.name,
    kind: params.template.kind,
    categoryKey: params.template.categoryKey,
    layout: params.template.layout,
    elements: params.template.elements,
    signatorySlots: params.template.signatorySlots,
    ...(params.template.assetRefs ? { assetRefs: params.template.assetRefs } : {}),
    footerDisclaimer: params.template.footerDisclaimer,
    publishedByUid: params.publishedByUid,
    publishedByName: params.publishedByName,
    publishedAt: now,
  };

  const batch = writeBatch(db);
  batch.set(doc(db, COLLECTIONS.CERTIFICATE_TEMPLATES, params.template.id), stripUndefinedDeep({
    ...params.template,
    status: 'active',
    currentVersion: nextVersion,
    updatedByUid: params.publishedByUid,
    updatedAt: now,
  }));
  batch.set(doc(db, COLLECTIONS.CERTIFICATE_TEMPLATE_VERSIONS, versionId), stripUndefinedDeep(versionDoc));
  await batch.commit();
  return versionDoc;
}

/**
 * Transaction-safe single or bulk sequence allocation.
 * Unused numbers from a failed bulk operation are NEVER returned or reused.
 */
export async function allocateCredentialReferenceRange(params: {
  sessionId: string;
  kind: CredentialKind;
  format: string;
  count: number;
}): Promise<{ counterId: string; startSeq: number; endSeqInclusive: number; referenceNumbers: string[] }> {
  const { db } = getFirebaseClient();
  const counterId = buildCredentialCounterId(params.sessionId, params.kind);
  const counterRef = doc(db, COLLECTIONS.CERTIFICATE_COUNTERS, counterId);
  const now = new Date().toISOString();

  const result = await runTransaction(db, async (tx) => {
    const snap = await tx.get(counterRef);
    const existing = snap.exists() ? (snap.data() as CertificateCounterRecord) : null;
    const currentNextSeq = existing ? existing.nextSeq : 1;
    const reservation = reserveSequenceRange(currentNextSeq, params.count);
    const updated: CertificateCounterRecord = {
      id: counterId,
      sessionId: params.sessionId,
      prefix: params.kind === 'certificate' ? 'CERT' : params.kind === 'award' ? 'AWD' : 'LTR',
      kind: params.kind,
      nextSeq: reservation.newNextSeq,
      reservedCount: (existing?.reservedCount || 0) + params.count,
      updatedAt: now,
    };
    tx.set(counterRef, updated);
    return reservation;
  });

  return {
    counterId,
    startSeq: result.startSeq,
    endSeqInclusive: result.endSeqInclusive,
    referenceNumbers: result.numbers.map((sequenceNumber) =>
      formatReferenceNumber({
        format: params.format,
        sessionId: params.sessionId,
        sequenceNumber,
        kind: params.kind,
      }),
    ),
  };
}

export async function issueApprovedCertificate(params: {
  certificateId: string;
  templateVersion: CertificateTemplateVersion;
  format: string;
  actorUid: string;
  actorName: string;
  issuerLine?: string;
  institutionHeader?: string;
  institutionSubheader?: string;
}): Promise<{ certificate: CertificateRecord; snapshot: CertificateSnapshotVersion; verification: CredentialVerificationIndexRecord }> {
  const { db } = getFirebaseClient();
  const certRef = doc(db, COLLECTIONS.CERTIFICATES, params.certificateId);
  const now = new Date().toISOString();

  // Pre-generate candidate verificationId outside the transaction (checked for collision inside).
  const candidateVerificationId = generateVerificationId();

  const txResult = await runTransaction(db, async (tx) => {
    const certSnap = await tx.get(certRef);
    if (!certSnap.exists()) {
      throw new Error('Certificate record not found.');
    }
    const cert = certSnap.data() as CertificateRecord;

    // Idempotent retry: if already issued, return existing state without consuming another counter number.
    if (cert.status === 'issued' && cert.referenceNumber && cert.verificationId) {
      const existingVerSnap = await tx.get(doc(db, COLLECTIONS.CERTIFICATE_VERSIONS, `${cert.id}__issued`));
      const existingIdxSnap = await tx.get(doc(db, COLLECTIONS.CERTIFICATE_VERIFICATION_INDEX, cert.verificationId));
      return {
        alreadyIssued: true,
        certificate: cert,
        snapshot: existingVerSnap.data() as CertificateSnapshotVersion,
        verification: existingIdxSnap.data() as CredentialVerificationIndexRecord,
      };
    }

    if (cert.approvalRulesVersion !== 1 || !canTransitionCredentialStatus(cert.status, 'issued')) {
      throw new Error(`Certificate cannot be issued from status "${cert.status}".`);
    }
    if (params.templateVersion.id !== cert.templateVersionId) {
      throw new Error('The approved template version is unavailable.');
    }
    if (
      !isApprovalQuorumSatisfied({
        mode: cert.approvalMode,
        slots: cert.approvalSlots,
        committeeQuorum: cert.committeeQuorum,
        contentRevision: cert.contentRevision,
        approvedContentRevision: cert.approvedContentRevision,
      })
    ) {
      throw new Error('Required distinct approvals for the current content revision are not satisfied.');
    }

    const dedupeRef = doc(db, COLLECTIONS.CERTIFICATE_DEDUPE, cert.dedupeKey);
    const dedupeSnap = await tx.get(dedupeRef);
    if (dedupeSnap.exists() && dedupeSnap.data()?.credentialId !== cert.id) {
      throw new Error('Duplicate issuance blocked: another credential already holds this dedupe key.');
    }

    const verificationRef = doc(db, COLLECTIONS.CERTIFICATE_VERIFICATION_INDEX, candidateVerificationId);
    const verificationCollision = await tx.get(verificationRef);
    if (verificationCollision.exists()) {
      throw new Error('Verification ID collision detected. Please retry issuance.');
    }

    const counterId = buildCredentialCounterId(cert.sessionId, 'certificate');
    const counterRef = doc(db, COLLECTIONS.CERTIFICATE_COUNTERS, counterId);
    const counterSnap = await tx.get(counterRef);
    const currentNextSeq = counterSnap.exists() ? (counterSnap.data() as CertificateCounterRecord).nextSeq : 1;
    const referenceNumber = formatReferenceNumber({
      format: params.format,
      sessionId: cert.sessionId,
      sequenceNumber: currentNextSeq,
      kind: 'certificate',
    });

    const snapshotBase = {
      id: `${cert.id}__issued`,
      credentialId: cert.id,
      kind: 'certificate' as const,
      eventType: 'issued' as const,
      referenceNumber,
      verificationId: candidateVerificationId,
      sessionId: cert.sessionId,
      sessionLabel: cert.sessionLabel,
      categoryKey: cert.categoryKey,
      categoryLabel: cert.categoryLabel,
      recipientUid: cert.recipientUid,
      recipientName: cert.recipientName,
      ...(cert.recipientDesignation ? { recipientDesignation: cert.recipientDesignation } : {}),
      title: cert.title,
      citation: cert.citation,
      ...(cert.sourceRef ? { sourceRef: cert.sourceRef } : {}),
      signatories: cert.signatoriesSnapshot,
      templateVersionId: params.templateVersion.id,
      layoutSnapshot: params.templateVersion.layout,
      elementsSnapshot: params.templateVersion.elements,
      signatorySlotsSnapshot: params.templateVersion.signatorySlots,
      footerDisclaimer: params.templateVersion.footerDisclaimer,
      ...(params.institutionHeader !== undefined ? { institutionHeader: params.institutionHeader } : {}),
      ...(params.institutionSubheader !== undefined ? { institutionSubheader: params.institutionSubheader } : {}),
      approvalHistory: cert.approvalSlots.map(({ note: _note, ...slot }) => slot),
      issuedByUid: params.actorUid,
      issuedByName: params.actorName,
      issuedAt: now,
    };

    const snapshotHashSha256 = await computeCredentialSnapshotHash(snapshotBase);
    const snapshot: CertificateSnapshotVersion = { ...snapshotBase, snapshotHashSha256 };
    const verification = { ...buildMinimalVerificationIndexRecord({
      snapshot,
      status: 'valid',
      credentialType: cert.categoryLabel,
      issuerLine: params.issuerLine,
      nowIso: now,
    }), credentialId: cert.id };

    const updatedCert: CertificateRecord = {
      ...cert,
      referenceNumber,
      verificationId: candidateVerificationId,
      status: 'issued',
      issuedByUid: params.actorUid,
      issuedByName: params.actorName,
      issuedAt: now,
      snapshotHashSha256,
      history: [
        ...cert.history,
        { at: now, actorUid: params.actorUid, actorName: params.actorName, action: 'issued', note: referenceNumber },
      ],
      updatedAt: now,
    };

    tx.set(counterRef, stripUndefinedDeep({
      id: counterId,
      sessionId: cert.sessionId,
      prefix: 'CERT',
      kind: 'certificate',
      nextSeq: currentNextSeq + 1,
      reservedCount: (counterSnap.exists() ? (counterSnap.data() as CertificateCounterRecord).reservedCount || 0 : 0) + 1,
      updatedAt: now,
    }));
    tx.set(dedupeRef, stripUndefinedDeep({
      id: cert.dedupeKey,
      dedupeKey: cert.dedupeKey,
      credentialId: cert.id,
      kind: 'certificate',
      sessionId: cert.sessionId,
      createdAt: now,
      createdByUid: params.actorUid,
    }));
    tx.set(certRef, stripUndefinedDeep(updatedCert));
    tx.set(doc(db, COLLECTIONS.CERTIFICATE_VERSIONS, snapshot.id), stripUndefinedDeep(snapshot));
    tx.set(verificationRef, stripUndefinedDeep(verification));

    return {
      alreadyIssued: false,
      certificate: updatedCert,
      snapshot,
      verification,
    };
  });

  return {
    certificate: txResult.certificate,
    snapshot: txResult.snapshot,
    verification: txResult.verification,
  };
}

export async function listCertificatesForMember(options: {
  recipientUid: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
}): Promise<PaginatedResult<CertificateRecord>> {
  const { db } = getFirebaseClient();
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, 50);
  const constraints: QueryConstraint[] = [
    where('recipientUid', '==', options.recipientUid),
    where('status', 'in', ['issued', 'revoked', 'superseded', 'archived']),
    orderBy('updatedAt', 'desc'),
  ];
  if (options.cursor) constraints.push(startAfter(options.cursor));
  constraints.push(limit(pageSize + 1));

  const snap = await getDocs(query(collection(db, COLLECTIONS.CERTIFICATES), ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: pageDocs.map((d) => d.data() as CertificateRecord),
    lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}

export async function getVerificationIndexRecord(
  verificationId: string,
): Promise<CredentialVerificationIndexRecord | null> {
  const { db } = getFirebaseClient();
  const snap = await getDocFromServer(doc(db, COLLECTIONS.CERTIFICATE_VERIFICATION_INDEX, verificationId));
  return snap.exists() ? (snap.data() as CredentialVerificationIndexRecord) : null;
}

export async function listMemberCertificateSnapshots(
  recipientUid: string, cursor?: QueryDocumentSnapshot | null,
): Promise<PaginatedResult<CertificateSnapshotVersion>> {
  const { db } = getFirebaseClient();
  const constraints: QueryConstraint[] = [
    where('recipientUid', '==', recipientUid), where('eventType', '==', 'issued'),
    orderBy('issuedAt', 'desc'),
  ];
  if (cursor) constraints.push(startAfter(cursor));
  const page = await getDocs(query(collection(db, COLLECTIONS.CERTIFICATE_VERSIONS),
    ...constraints, limit(DEFAULT_PAGE_SIZE + 1)));
  const docs = page.docs.slice(0, DEFAULT_PAGE_SIZE);
  return {
    items: docs.map((entry) => entry.data() as CertificateSnapshotVersion),
    lastCursor: docs.at(-1) ?? null,
    hasMore: page.size > DEFAULT_PAGE_SIZE,
  };
}

export async function getCertificateLifecycle(id: string): Promise<CertificateRecord | null> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.CERTIFICATES, id));
  return snap.exists() ? snap.data() as CertificateRecord : null;
}

export async function listRecognitionRecords(options: {
  sessionId?: string;
  recipientUid?: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
} = {}): Promise<PaginatedResult<RecognitionRecord>> {
  const { db } = getFirebaseClient();
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, 50);
  const constraints: QueryConstraint[] = [];
  if (options.sessionId) constraints.push(where('sessionId', '==', options.sessionId));
  if (options.recipientUid) constraints.push(where('recipientUid', '==', options.recipientUid));
  constraints.push(orderBy('updatedAt', 'desc'));
  if (options.cursor) constraints.push(startAfter(options.cursor));
  constraints.push(limit(pageSize + 1));

  const snap = await getDocs(query(collection(db, COLLECTIONS.RECOGNITION_RECORDS), ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: pageDocs.map((d) => d.data() as RecognitionRecord),
    lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}

export async function listOfficialLettersForMember(options: {
  recipientUid: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
}): Promise<PaginatedResult<OfficialLetterRecord>> {
  const { db } = getFirebaseClient();
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, 50);
  const constraints: QueryConstraint[] = [
    where('recipientUid', '==', options.recipientUid),
    where('confidentialityLevel', '==', 'recipient_and_officers'),
    where('status', 'in', ['issued', 'revoked', 'superseded', 'archived']),
    orderBy('updatedAt', 'desc'),
  ];
  if (options.cursor) constraints.push(startAfter(options.cursor));
  constraints.push(limit(pageSize + 1));

  const snap = await getDocs(query(collection(db, COLLECTIONS.OFFICIAL_LETTERS), ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: pageDocs.map((d) => d.data() as OfficialLetterRecord),
    lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}

export async function getOfficialLetterSnapshot(
  snapshotId: string,
): Promise<OfficialLetterSnapshotVersion | null> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.OFFICIAL_LETTER_VERSIONS, snapshotId));
  return snap.exists() ? (snap.data() as OfficialLetterSnapshotVersion) : null;
}

export async function listCorrectionRequests(options: {
  requestedByUid?: string;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
} = {}): Promise<PaginatedResult<CredentialCorrectionRequest>> {
  const { db } = getFirebaseClient();
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, 50);
  const constraints: QueryConstraint[] = [];
  if (options.requestedByUid) constraints.push(where('requestedByUid', '==', options.requestedByUid));
  constraints.push(orderBy('updatedAt', 'desc'));
  if (options.cursor) constraints.push(startAfter(options.cursor));
  constraints.push(limit(pageSize + 1));

  const snap = await getDocs(query(collection(db, COLLECTIONS.CREDENTIAL_CORRECTION_REQUESTS), ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: pageDocs.map((d) => d.data() as CredentialCorrectionRequest),
    lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}

export async function submitCertificateCorrection(params: {
  credentialId: string;
  uid: string;
  name: string;
  field: CredentialCorrectionRequest['requestedFields'][number];
  description: string;
}): Promise<void> {
  const { db } = getFirebaseClient();
  const description = params.description.trim();
  if (description.length < 5 || description.length > 2000) throw new Error('Enter 5–2,000 characters.');
  const ref = doc(collection(db, COLLECTIONS.CREDENTIAL_CORRECTION_REQUESTS));
  const now = new Date().toISOString();
  const record: CredentialCorrectionRequest = {
    id: ref.id, credentialKind: 'certificate', credentialId: params.credentialId,
    requestedByUid: params.uid, requestedByName: params.name, requestedFields: [params.field],
    description, status: 'open', createdAt: now, updatedAt: now,
  };
  await setDoc(ref, record);
}

export async function updateCertificateCorrection(params: {
  id: string;
  uid: string;
  name: string;
  action: 'withdrawn' | 'under_review' | 'rejected' | 'approved_superseded';
  note?: string;
  replacementId?: string;
}): Promise<void> {
  const { db } = getFirebaseClient();
  const ref = doc(db, COLLECTIONS.CREDENTIAL_CORRECTION_REQUESTS, params.id);
  const now = new Date().toISOString();
  await runTransaction(db, async (tx) => {
    const request = (await tx.get(ref)).data() as CredentialCorrectionRequest | undefined;
    if (!request || !['open', 'under_review'].includes(request.status)) {
      throw new Error('This request is no longer open.');
    }
    const update = { status: params.action, updatedAt: now };
    if (params.action === 'withdrawn') {
      tx.update(ref, update);
      return;
    }
    if (params.action === 'under_review') {
      tx.update(ref, { ...update, reviewedByUid: params.uid, reviewedAt: now });
      return;
    }
    const resolutionNote = params.note?.trim() || '';
    if (resolutionNote.length < 5 || resolutionNote.length > 2000) throw new Error('Enter a 5–2,000 character resolution.');
    const resolution = { ...update, resolvedByUid: params.uid, resolvedAt: now, resolutionNote };
    if (params.action === 'rejected') {
      tx.update(ref, resolution);
      return;
    }
    const replacementId = params.replacementId?.trim() || '';
    if (!/^[\w-]+$/.test(replacementId) || replacementId === request.credentialId) {
      throw new Error('Select a different issued certificate as the replacement.');
    }
    const oldRef = doc(db, COLLECTIONS.CERTIFICATES, request.credentialId);
    const replacementRef = doc(db, COLLECTIONS.CERTIFICATES, replacementId);
    const [oldSnap, newSnap] = await Promise.all([tx.get(oldRef), tx.get(replacementRef)]);
    const original = oldSnap.data() as CertificateRecord | undefined;
    const replacement = newSnap.data() as CertificateRecord | undefined;
    if (!original || !replacement || original.status !== 'issued' || replacement.status !== 'issued'
      || original.recipientUid !== request.requestedByUid || original.recipientUid !== replacement.recipientUid
      || replacement.replacementForId !== original.id
      || replacement.supersedesId || !original.verificationId || !replacement.referenceNumber) {
      throw new Error('The replacement must be an unlinked issued certificate for the same member.');
    }
    const history = { at: now, actorUid: params.uid, actorName: params.name, action: 'superseded' };
    tx.update(oldRef, {
      status: 'superseded', supersededById: replacement.id, updatedAt: now,
      history: [...original.history, history],
    });
    tx.update(replacementRef, {
      supersedesId: original.id, updatedAt: now,
      history: [...replacement.history, { ...history, action: 'updated' }],
    });
    tx.update(doc(db, COLLECTIONS.CERTIFICATE_VERIFICATION_INDEX, original.verificationId), {
      credentialId: original.id, status: 'superseded', supersededByRef: replacement.referenceNumber, updatedAt: now,
    });
    tx.update(ref, { ...resolution, replacementCredentialId: replacement.id });
  });
}

export async function getCertificateTemplate(
  templateId: string,
): Promise<CertificateTemplateRecord | null> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.CERTIFICATE_TEMPLATES, templateId));
  return snap.exists() ? (snap.data() as CertificateTemplateRecord) : null;
}

export async function getCertificateTemplateVersion(id: string): Promise<CertificateTemplateVersion | null> {
  const { db } = getFirebaseClient();
  const snapshot = await getDoc(doc(db, COLLECTIONS.CERTIFICATE_TEMPLATE_VERSIONS, id));
  return snapshot.exists() ? snapshot.data() as CertificateTemplateVersion : null;
}

export async function listCertificateTemplateVersions(
  templateId: string,
  maxItems = 20,
): Promise<CertificateTemplateVersion[]> {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.CERTIFICATE_TEMPLATE_VERSIONS),
    where('templateId', '==', templateId),
    orderBy('versionNumber', 'desc'),
    limit(maxItems),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as CertificateTemplateVersion);
}

export async function saveCertificateTemplateDraftWithConflictCheck(params: {
  template: CertificateTemplateRecord;
  expectedRevisionToken?: number;
}): Promise<{ saved: CertificateTemplateRecord; conflict?: boolean; serverTemplate?: CertificateTemplateRecord }> {
  const { db } = getFirebaseClient();
  const ref = doc(db, COLLECTIONS.CERTIFICATE_TEMPLATES, params.template.id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) {
      const current = snap.data() as CertificateTemplateRecord;
      const serverRev = current.revisionToken ?? 1;
      if (params.expectedRevisionToken !== undefined && serverRev !== params.expectedRevisionToken) {
        return { saved: current, conflict: true, serverTemplate: current };
      }
      const next: CertificateTemplateRecord = stripUndefinedDeep({
        ...params.template,
        revisionToken: serverRev + 1,
        updatedAt: new Date().toISOString(),
      });
      tx.set(ref, next);
      return { saved: next, conflict: false };
    }
    const created: CertificateTemplateRecord = stripUndefinedDeep({
      ...params.template,
      revisionToken: 1,
      updatedAt: new Date().toISOString(),
    });
    tx.set(ref, created);
    return { saved: created, conflict: false };
  });
}

export async function duplicateCertificateTemplate(params: {
  source: CertificateTemplateRecord;
  newId: string;
  actorUid: string;
  actorName: string;
  newName?: string;
}): Promise<CertificateTemplateRecord> {
  const { db } = getFirebaseClient();
  const now = new Date().toISOString();
  const copy: CertificateTemplateRecord = {
    ...params.source,
    id: params.newId,
    name: params.newName || `${params.source.name} (Copy)`,
    status: 'draft',
    currentVersion: 0,
    revisionToken: 1,
    isSystemTemplate: false,
    clonedFromTemplateId: params.source.id,
    createdByUid: params.actorUid,
    updatedByUid: params.actorUid,
    lastEditedByName: params.actorName,
    createdAt: now,
    updatedAt: now,
  };
  await writeBatch(db).set(doc(db, COLLECTIONS.CERTIFICATE_TEMPLATES, copy.id), stripUndefinedDeep(copy)).commit();
  return copy;
}

export async function setCertificateTemplateArchiveStatus(params: {
  template: CertificateTemplateRecord;
  archive: boolean;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const { db } = getFirebaseClient();
  const now = new Date().toISOString();
  const updated: CertificateTemplateRecord = {
    ...params.template,
    status: params.archive ? 'archived' : params.template.currentVersion > 0 ? 'active' : 'draft',
    archivedAt: params.archive ? now : undefined,
    revisionToken: (params.template.revisionToken ?? 1) + 1,
    updatedByUid: params.actorUid,
    lastEditedByName: params.actorName,
    updatedAt: now,
  };
  await writeBatch(db).set(doc(db, COLLECTIONS.CERTIFICATE_TEMPLATES, params.template.id), stripUndefinedDeep(updated)).commit();
}

// ============================================================================
// PHASE 5D.3C-C — CERTIFICATE ISSUANCE, APPROVAL, REVOCATION & BATCH REPOSITORY
// ============================================================================

export async function createCertificateDraft(cert: CertificateRecord): Promise<void> {
  const { db } = getFirebaseClient();
  await writeBatch(db)
    .set(doc(db, COLLECTIONS.CERTIFICATES, cert.id), stripUndefinedDeep(cert))
    .commit();
}

export async function submitCertificateForApproval(params: {
  certificate: CertificateRecord;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const { db } = getFirebaseClient();
  const now = new Date().toISOString();
  const updated: CertificateRecord = {
    ...params.certificate,
    status: 'pending_approval',
    approvalRulesVersion: 1,
    approvalSlots: invalidateApprovalsForMaterialEdit(
      params.certificate.approvalSlots, params.certificate.contentRevision,
    ).resetSlots,
    history: [
      ...params.certificate.history,
      { at: now, actorUid: params.actorUid, actorName: params.actorName, action: 'submitted_for_approval' },
    ],
    updatedAt: now,
  };
  await writeBatch(db)
    .set(doc(db, COLLECTIONS.CERTIFICATES, updated.id), stripUndefinedDeep(updated))
    .commit();
}

export async function decideCertificateApprovalSlot(params: {
  certificateId: string;
  slotId: string;
  decision: 'approved' | 'revision_requested';
  actorUid: string;
  actorName: string;
  actorDesignation?: string;
  note?: string;
}): Promise<CertificateRecord> {
  const { db } = getFirebaseClient();
  const ref = doc(db, COLLECTIONS.CERTIFICATES, params.certificateId);
  const now = new Date().toISOString();

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Certificate draft not found.');
    const cert = snap.data() as CertificateRecord;

    const check = validateApprovalAction({
      actorUid: params.actorUid,
      preparedByUid: cert.preparedByUid,
      recipientUid: cert.recipientUid,
      mode: cert.approvalMode,
      slots: cert.approvalSlots,
      targetSlotId: params.slotId,
      decision: params.decision,
    });
    if (!check.ok) throw new Error(check.error || 'Approval rejected.');

    if (cert.status !== 'pending_approval') throw new Error('Only pending certificates can be reviewed.');
    const nextSlots: CredentialApprovalSlot[] = cert.approvalSlots.map((s) =>
      s.slotId === params.slotId
        ? {
            ...s,
            status: params.decision,
            actorUid: params.actorUid,
            actorName: params.actorName,
            ...(params.actorDesignation ? { actorDesignation: params.actorDesignation } : {}),
            actedAt: now,
          }
        : s,
    );

    const satisfied =
      params.decision === 'approved' &&
      isApprovalQuorumSatisfied({
        mode: cert.approvalMode,
        slots: nextSlots,
        committeeQuorum: cert.committeeQuorum,
        contentRevision: cert.contentRevision,
        approvedContentRevision: cert.contentRevision,
      });

    const nextStatus: CredentialLifecycleStatus =
      params.decision === 'revision_requested'
        ? 'revision_requested'
        : satisfied
          ? 'approved'
          : 'pending_approval';

    const updatePayload: Record<string, unknown> = {
      status: nextStatus,
      approvalSlots: nextSlots,
      ...(satisfied ? { approvedContentRevision: cert.contentRevision } : {}),
      history: [
        ...cert.history,
        {
          at: now,
          actorUid: params.actorUid,
          actorName: params.actorName,
          action: params.decision === 'revision_requested' ? 'revision_requested' : satisfied ? 'fully_approved' : 'approved_slot',
        },
      ],
      updatedAt: now,
    };

    tx.update(ref, stripUndefinedDeep(updatePayload));
    return { ...cert, ...updatePayload } as CertificateRecord;
  });
}

export async function revokeIssuedCertificate(params: {
  certificateId: string;
  reason: string;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  if (params.reason.trim().length < 5) {
    throw new Error('Revocation justification must be at least 5 characters.');
  }
  const { db } = getFirebaseClient();
  const ref = doc(db, COLLECTIONS.CERTIFICATES, params.certificateId);
  const now = new Date().toISOString();

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Certificate not found.');
    const cert = snap.data() as CertificateRecord;
    if (cert.status !== 'issued') {
      throw new Error(`Only issued certificates can be revoked (current: ${cert.status}).`);
    }

    tx.update(ref, stripUndefinedDeep({
      status: 'revoked',
      revocationReason: params.reason.trim(),
      revokedByUid: params.actorUid,
      revokedAt: now,
      history: [
        ...cert.history,
        { at: now, actorUid: params.actorUid, actorName: params.actorName, action: 'revoked', note: params.reason.trim() },
      ],
      updatedAt: now,
    }));

    if (cert.verificationId) {
      tx.update(doc(db, COLLECTIONS.CERTIFICATE_VERIFICATION_INDEX, cert.verificationId), {
        credentialId: cert.id,
        status: 'revoked',
        revokedDate: now.slice(0, 10),
        revocationSummary: 'Revoked by authorized society administration.',
        updatedAt: now,
      });
    }
  });
}

export async function listCertificatesAdmin(options: {
  status?: CredentialLifecycleStatus;
  pageSize?: number;
  cursor?: QueryDocumentSnapshot | null;
} = {}): Promise<PaginatedResult<CertificateRecord>> {
  const { db } = getFirebaseClient();
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, 100);
  const constraints: QueryConstraint[] = [];
  if (options.status) constraints.push(where('status', '==', options.status));
  constraints.push(orderBy('updatedAt', 'desc'));
  if (options.cursor) constraints.push(startAfter(options.cursor));
  constraints.push(limit(pageSize + 1));

  const snap = await getDocs(query(collection(db, COLLECTIONS.CERTIFICATES), ...constraints));
  const hasMore = snap.docs.length > pageSize;
  const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
  return {
    items: pageDocs.map((d) => d.data() as CertificateRecord),
    lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}

export async function getCertificateSnapshotVersion(
  snapshotId: string,
): Promise<CertificateSnapshotVersion | null> {
  const { db } = getFirebaseClient();
  const snap = await getDoc(doc(db, COLLECTIONS.CERTIFICATE_VERSIONS, snapshotId));
  return snap.exists() ? (snap.data() as CertificateSnapshotVersion) : null;
}

export async function saveCertificateBatch(batchRecord: CertificateBatchRecord): Promise<void> {
  const { db } = getFirebaseClient();
  await writeBatch(db)
    .set(doc(db, COLLECTIONS.CERTIFICATE_BATCHES, batchRecord.id), stripUndefinedDeep(batchRecord))
    .commit();
}

export async function listCertificateBatches(
  pageSize = 20,
): Promise<CertificateBatchRecord[]> {
  const { db } = getFirebaseClient();
  const q = query(
    collection(db, COLLECTIONS.CERTIFICATE_BATCHES),
    orderBy('updatedAt', 'desc'),
    limit(Math.min(pageSize, 50)),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data() as CertificateBatchRecord);
}

export async function lookupCertificateByVerificationId(
  verificationId: string,
): Promise<CredentialVerificationIndexRecord | null> {
  const clean = verificationId.trim().toLowerCase();
  if (!/^[a-f0-9]{16,64}$/.test(clean)) return null;
  return getVerificationIndexRecord(clean);
}
