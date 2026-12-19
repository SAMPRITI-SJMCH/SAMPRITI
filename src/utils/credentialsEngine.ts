import type {
  CertificateRecord,
  CertificateSnapshotVersion,
  CertificateTemplateElement,
  CredentialApprovalMode,
  CredentialApprovalSlot,
  CredentialKind,
  CredentialLifecycleStatus,
  CredentialVerificationIndexRecord,
  OfficialLetterRecord,
  RecognitionStatus,
} from '@/types/domain';
import { canonicalStringify } from '@/config/continuityEngine';

export const ALLOWED_CREDENTIAL_PLACEHOLDERS = new Set([
  'recipientName',
  'preferredDisplayName',
  'membershipReference',
  'recipientDesignation',
  'academicSession',
  'sessionLabel',
  'categoryLabel',
  'title',
  'eventName',
  'competitionName',
  'positionRank',
  'projectName',
  'contributionDescription',
  'publicationTitle',
  'servicePeriod',
  'citation',
  'referenceNumber',
  'issueDate',
  'societyName',
  'institutionName',
  'institutionHeader',
  'institutionSubheader',
  'signatoryName1',
  'signatoryDesignation1',
  'signatoryName2',
  'signatoryDesignation2',
  'verificationId',
]);

export const CREDENTIAL_LIFECYCLE_TRANSITIONS: Record<
  CredentialLifecycleStatus,
  ReadonlyArray<CredentialLifecycleStatus>
> = {
  draft: ['draft', 'pending_approval', 'archived'],
  pending_approval: ['pending_approval', 'revision_requested', 'approved', 'draft'],
  revision_requested: ['revision_requested', 'draft', 'pending_approval', 'archived'],
  approved: ['approved', 'issued', 'draft', 'revision_requested'],
  issued: ['revoked', 'superseded', 'archived'],
  // Revoked credentials can NEVER be reactivated or silently restored to issued/approved.
  revoked: ['archived'],
  superseded: ['archived'],
  archived: ['archived'],
};

export const RECOGNITION_TRANSITIONS: Record<
  RecognitionStatus,
  ReadonlyArray<RecognitionStatus>
> = {
  draft: ['draft', 'nominated', 'archived'],
  nominated: ['nominated', 'under_review', 'draft', 'withdrawn', 'archived'],
  under_review: ['under_review', 'approved', 'rejected', 'nominated', 'withdrawn'],
  withdrawn: ['archived'],
  approved: ['approved', 'revoked', 'archived'],
  rejected: ['rejected', 'archived'],
  revoked: ['archived'],
  archived: ['archived'],
};

export function canTransitionCredentialStatus(
  from: CredentialLifecycleStatus,
  to: CredentialLifecycleStatus,
): boolean {
  return CREDENTIAL_LIFECYCLE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionRecognitionStatus(
  from: RecognitionStatus,
  to: RecognitionStatus,
): boolean {
  return RECOGNITION_TRANSITIONS[from]?.includes(to) ?? false;
}

export function sanitizeIdSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'default';
}

export function buildCredentialCounterId(sessionId: string, kind: CredentialKind): string {
  return `${sanitizeIdSegment(sessionId)}__${kind}`;
}

export function buildCredentialDedupeKey(params: {
  kind: CredentialKind;
  categoryKey: string;
  sessionId: string;
  sourceId: string;
  recipientKey: string;
}): string {
  return [
    sanitizeIdSegment(params.kind),
    sanitizeIdSegment(params.categoryKey),
    sanitizeIdSegment(params.sessionId),
    sanitizeIdSegment(params.sourceId),
    sanitizeIdSegment(params.recipientKey),
  ].join('__');
}

export function formatReferenceNumber(params: {
  format: string;
  sessionId: string;
  sequenceNumber: number;
  kind: CredentialKind;
}): string {
  if (!Number.isInteger(params.sequenceNumber) || params.sequenceNumber < 1) {
    throw new Error('Reference sequence number must be a positive integer.');
  }
  const cleanSession = params.sessionId.trim().replace(/[^A-Za-z0-9-]+/g, '-');
  const defaultCode = params.kind === 'certificate' ? 'CERT' : params.kind === 'award' ? 'AWD' : 'LTR';
  const seq3 = String(params.sequenceNumber).padStart(3, '0');
  const seq4 = String(params.sequenceNumber).padStart(4, '0');
  return (params.format || `SMP/{SESSION}/${defaultCode}/{NNNN}`)
    .replace(/\{SESSION\}/g, cleanSession)
    .replace(/\{KIND\}/g, defaultCode)
    .replace(/\{NNNN\}/g, seq4)
    .replace(/\{NNN\}/g, seq3);
}

/**
 * Computes a contiguous reserved sequence range for bulk issuance so a single
 * Firestore counter transaction reserves N unique numbers without retry storms.
 * Unused numbers from a failed bulk batch MUST NEVER be returned or reused.
 */
export function reserveSequenceRange(currentNextSeq: number, count: number): {
  startSeq: number;
  endSeqInclusive: number;
  newNextSeq: number;
  numbers: number[];
} {
  if (!Number.isInteger(currentNextSeq) || currentNextSeq < 1) {
    throw new Error('Current counter nextSeq must be a positive integer.');
  }
  if (!Number.isInteger(count) || count < 1 || count > 200) {
    throw new Error('Bulk sequence reservation count must be between 1 and 200.');
  }
  const startSeq = currentNextSeq;
  const endSeqInclusive = currentNextSeq + count - 1;
  const numbers: number[] = [];
  for (let i = startSeq; i <= endSeqInclusive; i += 1) {
    numbers.push(i);
  }
  return {
    startSeq,
    endSeqInclusive,
    newNextSeq: endSeqInclusive + 1,
    numbers,
  };
}

/**
 * Generates a cryptographically random 128-bit lowercase hex verification ID.
 * Unguessable for anti-enumeration; never derived from UID or sequence number.
 */
export function generateVerificationId(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    throw new Error('Cryptographically secure random generator is unavailable in this environment.');
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Computes a canonical SHA-256 checksum for integrity verification only.
 * Explicitly NOT a cryptographic digital signature (PKI/DSC).
 */
export async function computeCredentialSnapshotHash(payload: Record<string, unknown>): Promise<string> {
  const canonical = canonicalStringify(payload);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function requiredApprovalsForMode(
  mode: CredentialApprovalMode,
  slotCount: number,
  committeeQuorum: number,
): number {
  if (mode === 'single') return 1;
  if (mode === 'joint' || mode === 'sequential') return Math.max(1, slotCount);
  const boundedQuorum = Math.max(1, Math.floor(committeeQuorum || 1));
  return Math.min(Math.max(1, slotCount), boundedQuorum);
}

export function validateApprovalAction(params: {
  actorUid: string;
  preparedByUid: string;
  recipientUid: string | null;
  mode: CredentialApprovalMode;
  slots: CredentialApprovalSlot[];
  targetSlotId: string;
  decision: 'approved' | 'revision_requested';
}): { ok: boolean; error?: string } {
  if (!params.actorUid) {
    return { ok: false, error: 'Missing approver UID.' };
  }
  if (params.actorUid === params.preparedByUid) {
    return { ok: false, error: 'Self-approval is prohibited: the preparer/nominator cannot approve their own draft.' };
  }
  if (params.recipientUid && params.actorUid === params.recipientUid) {
    return { ok: false, error: 'Self-approval is prohibited: a recipient cannot approve their own credential.' };
  }
  const slot = params.slots.find((s) => s.slotId === params.targetSlotId);
  if (!slot) {
    return { ok: false, error: 'Approval slot not found.' };
  }
  if (slot.status === 'approved') {
    return { ok: false, error: 'This approval slot has already been approved.' };
  }
  const alreadySignedOtherSlot = params.slots.some(
    (s) => s.slotId !== params.targetSlotId && s.status === 'approved' && s.actorUid === params.actorUid,
  );
  if (alreadySignedOtherSlot) {
    return { ok: false, error: 'Duplicate approval is prohibited: each approval slot requires a distinct officer.' };
  }
  if (params.mode === 'sequential' && params.decision === 'approved') {
    const targetOrder = slot.requiredOrder ?? 0;
    const blockingSlot = params.slots.find(
      (s) => (s.requiredOrder ?? 0) < targetOrder && s.status !== 'approved',
    );
    if (blockingSlot) {
      return {
        ok: false,
        error: `Sequential approval order requires "${blockingSlot.label}" to be approved first.`,
      };
    }
  }
  return { ok: true };
}

export function isApprovalQuorumSatisfied(params: {
  mode: CredentialApprovalMode;
  slots: CredentialApprovalSlot[];
  committeeQuorum: number;
  contentRevision: number;
  approvedContentRevision?: number;
}): boolean {
  if (params.approvedContentRevision !== undefined && params.approvedContentRevision !== params.contentRevision) {
    return false;
  }
  const approvedSlots = params.slots.filter((s) => s.status === 'approved' && s.actorUid);
  const distinctApprovers = new Set(approvedSlots.map((s) => s.actorUid!));
  if (distinctApprovers.size !== approvedSlots.length) {
    return false;
  }
  const hasRevisionRequest = params.slots.some((s) => s.status === 'revision_requested');
  if (hasRevisionRequest) {
    return false;
  }
  const needed = requiredApprovalsForMode(params.mode, params.slots.length, params.committeeQuorum);
  return distinctApprovers.size >= needed;
}

export function invalidateApprovalsForMaterialEdit(
  slots: CredentialApprovalSlot[],
  currentContentRevision: number,
): {
  nextStatus: 'draft';
  nextContentRevision: number;
  resetSlots: CredentialApprovalSlot[];
} {
  return {
    nextStatus: 'draft',
    nextContentRevision: currentContentRevision + 1,
    resetSlots: slots.map((slot) => ({
      slotId: slot.slotId,
      label: slot.label,
      designationLabel: slot.designationLabel,
      ...(slot.requiredOrder !== undefined ? { requiredOrder: slot.requiredOrder } : {}),
      status: 'pending',
    })),
  };
}

export function buildMinimalVerificationIndexRecord(params: {
  snapshot: Pick<
    CertificateSnapshotVersion,
    | 'verificationId'
    | 'referenceNumber'
    | 'kind'
    | 'categoryLabel'
    | 'sessionLabel'
    | 'recipientName'
    | 'title'
    | 'issuedAt'
    | 'snapshotHashSha256'
  >;
  status: 'valid' | 'revoked' | 'superseded';
  credentialType: string;
  issuerLine?: string;
  revokedDate?: string;
  revocationSummary?: string;
  supersededByRef?: string;
  nowIso?: string;
}): CredentialVerificationIndexRecord {
  const rec: CredentialVerificationIndexRecord = {
    verificationId: params.snapshot.verificationId,
    referenceNumber: params.snapshot.referenceNumber,
    kind: params.snapshot.kind,
    status: params.status,
    credentialType: params.credentialType,
    categoryLabel: params.snapshot.categoryLabel,
    sessionLabel: params.snapshot.sessionLabel,
    recipientDisplayName: params.snapshot.recipientName,
    title: params.snapshot.title,
    issuedDate: params.snapshot.issuedAt.slice(0, 10),
    issuerLine: params.issuerLine || 'SAMPRITI Journal Society, SJMC&H Puri',
    snapshotHashSha256: params.snapshot.snapshotHashSha256,
    updatedAt: params.nowIso || new Date().toISOString(),
  };
  if (params.revokedDate) rec.revokedDate = params.revokedDate.slice(0, 10);
  if (params.revocationSummary) rec.revocationSummary = params.revocationSummary.slice(0, 240);
  if (params.supersededByRef) rec.supersededByRef = params.supersededByRef;
  return rec;
}

const UNSAFE_HTML_RE = /<\s*\/?\s*[a-z!][^>]*>|javascript:|on\w+\s*=|data:text\/html/i;
const PLACEHOLDER_TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

export function validateCertificateTemplateElements(
  elements: CertificateTemplateElement[],
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(elements)) {
    return { valid: false, errors: ['Template elements must be an array.'] };
  }
  if (elements.length > 60) {
    errors.push('Template cannot exceed 60 declarative elements.');
  }
  for (const el of elements) {
    if (!el.id || !el.type) {
      errors.push('Every template element requires an id and type.');
      continue;
    }
    if (el.text) {
      if (UNSAFE_HTML_RE.test(el.text)) {
        errors.push(`Element "${el.id}" contains forbidden HTML or script syntax.`);
      }
      const matches = el.text.matchAll(PLACEHOLDER_TOKEN_RE);
      for (const m of matches) {
        const token = m[1];
        if (!ALLOWED_CREDENTIAL_PLACEHOLDERS.has(token)) {
          errors.push(`Element "${el.id}" uses unsupported placeholder "{{${token}}}".`);
        }
      }
    }
    if (!Number.isFinite(el.xMm) || !Number.isFinite(el.yMm) || !Number.isFinite(el.widthMm) || el.widthMm <= 0) {
      errors.push(`Element "${el.id}" has invalid millimeter coordinates.`);
    }
  }
  return { valid: errors.length === 0, errors };
}

export function isOfficialLetterAllowedInStandardBackup(
  letter: Pick<OfficialLetterRecord, 'confidentialityLevel' | 'letterType'>,
): boolean {
  return letter.confidentialityLevel === 'recipient_and_officers' && letter.letterType !== 'clarification_notice';
}

export function canMemberReadCertificate(
  cert: Pick<CertificateRecord, 'recipientUid' | 'status'>,
  uid: string,
  hasStaffCertPerm: boolean,
): boolean {
  if (hasStaffCertPerm) return true;
  return cert.recipientUid === uid && ['issued', 'revoked', 'superseded', 'archived'].includes(cert.status);
}
