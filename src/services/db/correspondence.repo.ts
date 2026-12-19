import {
  collection, deleteField, doc, getDocFromServer, getDocsFromServer, limit, orderBy, query,
  runTransaction, setDoc, startAfter, where,
  type DocumentReference, type QueryConstraint, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { COLLECTIONS } from './collections';
import { getFirebaseClient } from '@/services/firebase/client';
import { computeCredentialSnapshotHash } from '@/utils/credentialsEngine';
import { canonicalStringify } from '@/config/continuityEngine';
import type {
  CredentialApprovalSlot, CredentialHistoryEntry, CredentialSourceRef, OfficialLetterRecord,
  OfficialLetterSnapshotVersion, RecognitionRecord,
} from '@/types/domain';

interface Actor { uid: string; name: string }
type Cursor = QueryDocumentSnapshot | null;

const ref = (name: string, id: string) => doc(getFirebaseClient().db, name, id);
const newRef = (name: string) => doc(collection(getFirebaseClient().db, name));

async function createRecord(target: DocumentReference, record: OfficialLetterRecord | RecognitionRecord) {
  try {
    await setDoc(target, record);
  } catch (error) {
    // A replay can be denied after Firestore has already committed the create.
    const saved = await getDocFromServer(target).catch(() => null);
    if (!saved?.exists() || canonicalStringify(saved.data()) !== canonicalStringify(record)) throw error;
  }
}

function event(actor: Actor, at: string, action: CredentialHistoryEntry['action'], note?: string): CredentialHistoryEntry {
  return { actorUid: actor.uid, actorName: actor.name, at, action, ...(note ? { note } : {}) };
}

function pendingSlots(count: number): CredentialApprovalSlot[] {
  return Array.from({ length: count }, (_, i) => ({
    slotId: `slot_${i + 1}`, label: `Reviewer ${i + 1}`, designationLabel: 'Authorized Officer', status: 'pending',
  }));
}

function decide(slots: CredentialApprovalSlot[], actor: Actor, at: string, revision = false) {
  if (slots.some((slot) => slot.status === 'approved' && slot.actorUid === actor.uid)) {
    throw new Error('You already approved this revision.');
  }
  const index = slots.findIndex((slot) => slot.status === 'pending');
  if (index === -1) throw new Error('There is no pending approval slot.');
  return slots.map((slot, i): CredentialApprovalSlot => i !== index ? slot : {
    ...slot, status: revision ? 'revision_requested' : 'approved', actorUid: actor.uid, actorName: actor.name, actedAt: at,
  });
}

async function readPage<T>(name: string, filters: QueryConstraint[], cursor: Cursor, sort = 'updatedAt') {
  const source = collection(getFirebaseClient().db, name);
  const page = await getDocsFromServer(query(source, ...filters, orderBy(sort, 'desc'),
    ...(cursor ? [startAfter(cursor)] : []), limit(25)));
  return { items: page.docs.map((row) => row.data() as T), cursor: page.size === 25 ? page.docs[24] : null };
}

export function recognitionPage(uid: string, scope: 'mine' | 'nominations' | 'committee', cursor: Cursor) {
  const filters = scope === 'committee' ? [] : scope === 'nominations' ? [where('nominatedByUid', '==', uid)] : [
    where('recipientUids', 'array-contains', uid), where('status', 'in', ['approved', 'revoked']),
  ];
  return readPage<RecognitionRecord>(COLLECTIONS.RECOGNITION_RECORDS, filters, cursor);
}

export async function getRecognition(id: string) {
  const snap = await getDocFromServer(ref(COLLECTIONS.RECOGNITION_RECORDS, id));
  return snap.exists() ? snap.data() as RecognitionRecord : null;
}

export function nominateRecognition(input: Pick<RecognitionRecord, 'sessionId' | 'sessionLabel' | 'categoryKey'
  | 'categoryLabel' | 'recipientName' | 'title' | 'citation'> & { recipientUids: string[]; evidenceRefs: CredentialSourceRef[] }, actor: Actor) {
  const target = newRef(COLLECTIONS.RECOGNITION_RECORDS);
  const at = new Date().toISOString();
  const nomination: RecognitionRecord = {
    ...input, id: target.id, recipientUid: input.recipientUids[0], nominatedByUid: actor.uid, nominatedByName: actor.name,
    status: 'nominated', contentRevision: 1, approvalMode: 'committee', committeeQuorum: 2, approvalSlots: pendingSlots(3),
    publicShowcaseOptIn: false, consentUids: [], showcasePublished: false,
    history: [event(actor, at, 'created')], createdAt: at, updatedAt: at,
  };
  return createRecord(target, nomination);
}

export type RecognitionAction = 'review' | 'approve' | 'reject' | 'withdraw' | 'consent' | 'withdrawConsent' | 'publish' | 'unpublish' | 'revoke' | 'recuse';

export function actOnRecognition(id: string, action: RecognitionAction, actor: Actor, reason?: string) {
  const db = getFirebaseClient().db;
  const target = ref(COLLECTIONS.RECOGNITION_RECORDS, id);
  const projection = ref(COLLECTIONS.PUBLIC_ACHIEVEMENTS, 'recognition_' + id);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(target);
    if (!snap.exists()) throw new Error('Recognition record unavailable.');
    const old = snap.data() as RecognitionRecord;
    const at = new Date().toISOString();
    const patch: Partial<RecognitionRecord> = { updatedAt: at };
    let log: CredentialHistoryEntry['action'];
    switch (action) {
      case 'approve': {
        patch.approvalSlots = decide(old.approvalSlots, actor, at);
        const complete = patch.approvalSlots.filter((slot) => slot.status === 'approved').length >= 2;
        patch.status = complete ? 'approved' : 'under_review';
        if (complete) patch.approvedContentRevision = old.contentRevision;
        log = complete ? 'fully_approved' : 'approved_slot';
        break;
      }
      case 'review': patch.status = 'under_review'; log = 'under_review'; break;
      case 'reject': patch.status = 'rejected'; log = 'rejected'; break;
      case 'withdraw': patch.status = 'withdrawn'; log = 'withdrawn'; break;
      case 'recuse': patch.recusedUids = [...(old.recusedUids ?? []), actor.uid]; log = 'recused'; break;
      case 'revoke':
        patch.status = 'revoked'; patch.revocationReason = reason?.trim() || '';
        patch.showcasePublished = false; tx.delete(projection); log = 'revoked';
        break;
      case 'consent': patch.consentUids = [...new Set([...(old.consentUids ?? []), actor.uid])]; log = 'consent_given'; break;
      case 'withdrawConsent':
        patch.consentUids = (old.consentUids ?? []).filter((uid) => uid !== actor.uid);
        patch.showcasePublished = false; tx.delete(projection); log = 'consent_withdrawn';
        break;
      case 'publish':
        patch.showcasePublished = true;
        tx.set(projection, {
          id: projection.id, title: old.title, recipientLabel: old.recipientName, description: '',
          category: old.categoryLabel, featured: false, sessionLabel: old.sessionLabel,
          awardedDate: old.history.find((item) => item.action === 'fully_approved')?.at.slice(0, 10) || at.slice(0, 10),
          createdAt: at, updatedAt: at,
        });
        log = 'published';
        break;
      case 'unpublish': patch.showcasePublished = false; tx.delete(projection); log = 'unpublished'; break;
    }
    tx.update(target, { ...patch, history: [...old.history, event(actor, at, log, reason?.trim())] });
  });
}

export function officerLettersPage(executive: boolean, cursor: Cursor) {
  const levels = executive ? ['executive_only', 'officers_only', 'recipient_and_officers'] : ['officers_only', 'recipient_and_officers'];
  return readPage<OfficialLetterRecord>(COLLECTIONS.OFFICIAL_LETTERS, [where('confidentialityLevel', 'in', levels)], cursor);
}

export function memberLettersPage(uid: string, cursor: Cursor) {
  return readPage<OfficialLetterSnapshotVersion>(COLLECTIONS.OFFICIAL_LETTER_VERSIONS, [
    where('confidentialityLevel', '==', 'recipient_and_officers'), where('recipientUid', '==', uid),
    where('eventType', '==', 'issued'),
  ], cursor, 'issuedAt');
}

export async function getOfficialLetter(id: string) {
  const snap = await getDocFromServer(ref(COLLECTIONS.OFFICIAL_LETTERS, id));
  return snap.exists() ? snap.data() as OfficialLetterRecord : null;
}

export async function getIssuedLetter(id: string) {
  const snap = await getDocFromServer(ref(COLLECTIONS.OFFICIAL_LETTER_VERSIONS, id + '__issued'));
  if (!snap.exists()) throw new Error('The issuance snapshot is unavailable.');
  return snap.data() as OfficialLetterSnapshotVersion;
}

export async function createOfficialLetter(input: Pick<OfficialLetterRecord, 'sessionId' | 'sessionLabel' | 'letterType'
  | 'templateId' | 'templateVersionId' | 'templateLabel' | 'letterhead' | 'confidentialityLevel' | 'recipientUid'
  | 'recipientName' | 'subject' | 'bodyParagraphs' | 'signatoriesSnapshot' | 'supersedesId'>, actor: Actor) {
  const target = newRef(COLLECTIONS.OFFICIAL_LETTERS);
  const at = new Date().toISOString();
  const record: OfficialLetterRecord = {
    ...input, id: target.id, kind: 'letter', status: 'draft', referenceNumber: null, verificationId: null,
    contentRevision: 1, approvalMode: 'joint', committeeQuorum: 2, approvalSlots: pendingSlots(2),
    preparedByUid: actor.uid, preparedByName: actor.name, history: [event(actor, at, 'created')], createdAt: at, updatedAt: at,
  };
  await createRecord(target, record);
  return target.id;
}

export type LetterAction = 'save' | 'submit' | 'approve' | 'revise' | 'issue' | 'revoke';

export function actOnLetter(id: string, action: LetterAction, actor: Actor, content?: Pick<OfficialLetterRecord, 'subject' | 'bodyParagraphs'>, reason?: string) {
  const db = getFirebaseClient().db;
  const target = ref(COLLECTIONS.OFFICIAL_LETTERS, id);
  return runTransaction(db, async (tx) => {
    const entry = await tx.get(target);
    if (!entry.exists()) throw new Error('Letter unavailable.');
    const old = entry.data() as OfficialLetterRecord;
    if (action === 'issue' && old.status === 'issued') return;
    const at = new Date().toISOString();
    const patch: Partial<OfficialLetterRecord> = { updatedAt: at };
    let log: CredentialHistoryEntry['action'];
    switch (action) {
      case 'save':
      case 'submit':
        Object.assign(patch, content, {
          status: action === 'save' ? 'draft' : 'pending_approval',
          contentRevision: old.contentRevision + 1, approvalSlots: pendingSlots(2), approvedContentRevision: deleteField(),
        });
        log = action === 'save' ? 'updated' : 'submitted_for_approval';
        break;
      case 'approve':
      case 'revise': {
        const revision = action === 'revise';
        patch.approvalSlots = decide(old.approvalSlots, actor, at, revision);
        const complete = !revision && patch.approvalSlots.every((slot) => slot.status === 'approved');
        patch.status = revision ? 'revision_requested' : complete ? 'approved' : 'pending_approval';
        if (complete) patch.approvedContentRevision = old.contentRevision;
        log = revision ? 'revision_requested' : complete ? 'fully_approved' : 'approved_slot';
        break;
      }
      case 'issue': {
        if (old.status !== 'approved' || !old.letterhead || !old.templateLabel) throw new Error('Letter is not ready for issuance.');
        const counter = ref(COLLECTIONS.CERTIFICATE_COUNTERS, old.sessionId + '__letter');
        const number = await tx.get(counter);
        const priorRef = old.supersedesId ? ref(COLLECTIONS.OFFICIAL_LETTERS, old.supersedesId) : null;
        const prior = priorRef ? (await tx.get(priorRef)).data() as OfficialLetterRecord | undefined : null;
        if (priorRef && (!prior || !['issued', 'revoked'].includes(prior.status))) throw new Error('The original letter has already been replaced.');
        const sequenceNumber: number = number.data()?.nextSeq ?? 1;
        const referenceNumber = `${old.sessionId}/LTR/${sequenceNumber}`;
        const base = {
          id: id + '__issued', letterId: id, kind: 'letter' as const, eventType: 'issued' as const,
          letterType: old.letterType, confidentialityLevel: old.confidentialityLevel,
          referenceNumber, verificationId: null, sessionId: old.sessionId, sessionLabel: old.sessionLabel,
          recipientUid: old.recipientUid, recipientName: old.recipientName, subject: old.subject, bodyParagraphs: old.bodyParagraphs,
          letterhead: old.letterhead, templateLabel: old.templateLabel, templateVersionId: old.templateVersionId,
          signatories: old.signatoriesSnapshot, approvalHistory: old.approvalSlots,
          issuedByUid: actor.uid, issuedByName: actor.name, issuedAt: at,
        };
        const snapshotHashSha256 = await computeCredentialSnapshotHash(base);
        Object.assign(patch, {
          status: 'issued', referenceNumber, sequenceNumber, snapshotHashSha256,
          issuedByUid: actor.uid, issuedByName: actor.name, issuedAt: at,
        });
        tx.set(counter, {
          id: counter.id, kind: 'letter', prefix: 'LTR', sessionId: old.sessionId,
          nextSeq: sequenceNumber + 1, lastLetterId: id, updatedAt: at,
        });
        tx.set(ref(COLLECTIONS.OFFICIAL_LETTER_VERSIONS, base.id), { ...base, snapshotHashSha256 });
        if (priorRef && prior) {
          tx.update(priorRef, {
            status: 'superseded', supersededById: id, updatedAt: at,
            history: [...prior.history, event(actor, at, 'superseded', referenceNumber)],
          });
        }
        log = 'issued';
        break;
      }
      case 'revoke':
        Object.assign(patch, { status: 'revoked', revocationReason: reason?.trim() || '', revokedByUid: actor.uid, revokedAt: at });
        log = 'revoked';
        break;
    }
    tx.update(target, { ...patch, history: [...old.history, event(actor, at, log, reason?.trim())] });
  });
}
