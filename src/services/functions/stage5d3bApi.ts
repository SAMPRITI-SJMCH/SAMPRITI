import { doc, getDoc, runTransaction, setDoc, updateDoc } from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { computeCredentialSnapshotHash } from '@/utils/credentialsEngine';
import { COLLECTIONS } from '@/services/db/collections';
import { dispatchInAppNotifications } from '@/services/functions/sparkFallback';
import { validateEvidenceHttpsLinks } from '@/utils/contributionEngine';
import type {
  ContributionClaimRecord,
  ContributionClaimStatus,
  InstitutionalReportRecord,
  InstitutionalReportType,
  ReportApprovalSlot,
  ReportSectionContent,
  ReportTemplateRecord,
} from '@/types/domain';

function assertCaller() {
  const { auth, db } = getFirebaseClient();
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required.');
  return { user, db };
}

function stripUndef<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export async function saveContributionClaimSpark(payload: {
  id?: string;
  title: string;
  categoryId: string;
  categoryLabel: string;
  description: string;
  startDate: string;
  endDate?: string;
  sessionId?: string;
  sessionLabel?: string;
  projectId?: string;
  projectTitle?: string;
  eventId?: string;
  eventTitle?: string;
  teamId?: string;
  teamName?: string;
  responsibility: string;
  outcome: string;
  hoursSpent?: number;
  evidenceLinks: string[];
  remarks?: string;
  memberName: string;
  memberDesignation?: string;
  submitNow: boolean;
  duplicateWarnings?: string[];
  existing?: ContributionClaimRecord | null;
}): Promise<string> {
  const { user, db } = assertCaller();
  const { valid, rejected } = validateEvidenceHttpsLinks(payload.evidenceLinks);
  if (rejected.length > 0) {
    throw new Error(`Only validated HTTPS links are allowed. Rejected: ${rejected.join(', ')}`);
  }
  const id = payload.id || payload.existing?.id || `clm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date().toISOString();
  const isResubmit = payload.existing?.status === 'clarification_requested';
  const nextStatus: ContributionClaimStatus = payload.submitNow
    ? isResubmit
      ? 'resubmitted'
      : 'submitted'
    : 'draft';

  const history = [
    ...(payload.existing?.history || []),
    {
      action: payload.submitNow ? (isResubmit ? 'resubmitted' : 'submitted') : 'created',
      actorUid: user.uid,
      actorName: payload.memberName,
      note: payload.submitNow ? `Status -> ${nextStatus}` : 'Saved draft',
      timestamp: now,
    } as const,
  ];

  const record: ContributionClaimRecord = stripUndef({
    id,
    memberUid: user.uid,
    memberName: payload.memberName,
    memberDesignation: payload.memberDesignation,
    title: payload.title.trim(),
    categoryId: payload.categoryId,
    categoryLabel: payload.categoryLabel,
    description: payload.description.trim(),
    startDate: payload.startDate,
    endDate: payload.endDate || undefined,
    sessionId: payload.sessionId || undefined,
    sessionLabel: payload.sessionLabel || undefined,
    projectId: payload.projectId || undefined,
    projectTitle: payload.projectTitle || undefined,
    eventId: payload.eventId || undefined,
    eventTitle: payload.eventTitle || undefined,
    teamId: payload.teamId || undefined,
    teamName: payload.teamName || undefined,
    responsibility: payload.responsibility.trim(),
    outcome: payload.outcome.trim(),
    hoursSpent: payload.hoursSpent && payload.hoursSpent > 0 ? payload.hoursSpent : undefined,
    evidenceLinks: valid,
    remarks: payload.remarks?.trim() || undefined,
    status: nextStatus,
    creditsAwarded: 0,
    duplicateWarnings: payload.duplicateWarnings?.length ? payload.duplicateWarnings : undefined,
    history,
    createdAt: payload.existing?.createdAt || now,
    updatedAt: now,
  });

  if (payload.existing) {
    await updateDoc(doc(db, COLLECTIONS.CONTRIBUTION_CLAIMS, id), stripUndef({
      ...record,
      updatedAt: now,
    }));
  } else {
    await setDoc(doc(db, COLLECTIONS.CONTRIBUTION_CLAIMS, id), record);
  }
  return id;
}

export async function reviewContributionClaimSpark(payload: {
  claim: ContributionClaimRecord;
  decision: 'approved' | 'rejected' | 'clarification_requested';
  note: string;
  actorName: string;
}): Promise<void> {
  const { user, db } = assertCaller();
  if (payload.claim.memberUid === user.uid) {
    throw new Error('Self-approval of contribution claims is strictly prohibited.');
  }
  if (payload.decision === 'rejected' && payload.note.trim().length < 5) {
    throw new Error('Provide a rejection reason (at least 5 characters).');
  }
  const now = new Date().toISOString();
  const ref = doc(db, COLLECTIONS.CONTRIBUTION_CLAIMS, payload.claim.id);
  await updateDoc(ref, stripUndef({
    status: payload.decision,
    reviewNote: payload.note.trim() || undefined,
    ...(payload.decision === 'approved'
      ? { approvedByUid: user.uid, approvedByName: payload.actorName, approvedAt: now }
      : {}),
    history: [
      ...(payload.claim.history || []),
      stripUndef({
        action: payload.decision,
        actorUid: user.uid,
        actorName: payload.actorName,
        note: payload.note.trim() || undefined,
        timestamp: now,
      }),
    ],
    updatedAt: now,
  }));

  void dispatchInAppNotifications({
    recipientUids: [payload.claim.memberUid],
    type: 'task_reviewed',
    title: `Contribution ${payload.decision.replace(/_/g, ' ')}: ${payload.claim.title}`,
    body: payload.note.trim() || 'Your contribution claim status has been updated.',
    actionRoute: '/contributions',
  }).catch(() => undefined);
}

export async function revokeContributionClaimSpark(payload: {
  claim: ContributionClaimRecord;
  reason: string;
  actorName: string;
}): Promise<void> {
  const { user, db } = assertCaller();
  if (payload.reason.trim().length < 5) {
    throw new Error('Provide a revocation reason (at least 5 characters).');
  }
  const now = new Date().toISOString();
  await updateDoc(doc(db, COLLECTIONS.CONTRIBUTION_CLAIMS, payload.claim.id), {
    status: 'revoked',
    revocationReason: payload.reason.trim(),
    history: [
      ...(payload.claim.history || []),
      {
        action: 'revoked',
        actorUid: user.uid,
        actorName: payload.actorName,
        note: payload.reason.trim(),
        timestamp: now,
      },
    ],
    updatedAt: now,
  });
}

export async function saveInstitutionalReportDraftSpark(payload: {
  id?: string;
  reportType: InstitutionalReportType;
  title: string;
  sessionId?: string;
  sessionLabel?: string;
  visibility: 'staff_only' | 'all_members';
  approvalMode: 'single' | 'joint';
  sections: ReportSectionContent[];
  dataCompletenessNote: string;
  actorName: string;
  existing?: InstitutionalReportRecord | null;
  submitForReview?: boolean;
}): Promise<string> {
  const { user, db } = assertCaller();
  const id = payload.id || payload.existing?.id || `rpt_${Date.now()}`;
  const now = new Date().toISOString();
  const ref = payload.existing?.referenceNumber || `SMP/${(payload.sessionLabel || 'GEN').replace(/[^0-9A-Za-z-]/g, '')}/RPT/${String(Date.now()).slice(-4)}`;
  const slots: ReportApprovalSlot[] =
    payload.approvalMode === 'joint'
        ? [
            { slotId: 'slot_primary', label: 'Assistant Secretary / Super Admin', status: 'pending' },
            { slotId: 'slot_secondary', label: 'Secretary, SAMPRITI', status: 'pending' },
          ]
        : [{ slotId: 'slot_primary', label: 'Authorized Report Approver', status: 'pending' }];

  const record: InstitutionalReportRecord = stripUndef({
    id,
    referenceNumber: ref,
    reportType: payload.reportType,
    title: payload.title.trim(),
    sessionId: payload.sessionId || undefined,
    sessionLabel: payload.sessionLabel || undefined,
    visibility: payload.visibility,
    status: (payload.submitForReview ? 'under_review' : 'draft') as InstitutionalReportRecord['status'],
    currentVersion: payload.existing?.currentVersion || 1,
    revisionToken: (payload.existing?.revisionToken || 0) + 1,
    approvalMode: payload.approvalMode,
    approvalPolicyVersion: 1 as const,
    approvalSlots: slots,
    sections: payload.sections,
    dataCompletenessNote: payload.dataCompletenessNote,
    createdByUid: payload.existing?.createdByUid || user.uid,
    createdByName: payload.existing?.createdByName || payload.actorName,
    createdAt: payload.existing?.createdAt || now,
    updatedAt: now,
  });

  if (payload.existing) {
    await updateDoc(doc(db, COLLECTIONS.INSTITUTIONAL_REPORTS, id), stripUndef({ ...record }));
  } else {
    await setDoc(doc(db, COLLECTIONS.INSTITUTIONAL_REPORTS, id), record);
  }
  return id;
}

export async function decideInstitutionalReportApprovalSpark(payload: {
  reportId: string;
  slotId: string;
  decision: 'approved' | 'changes_requested';
  note?: string;
  actorName: string;
}): Promise<{ finalized: boolean }> {
  const { user, db } = assertCaller();
  const rRef = doc(db, COLLECTIONS.INSTITUTIONAL_REPORTS, payload.reportId);

  return runTransaction(db, async (tx) => {
    const snap = await tx.get(rRef);
    if (!snap.exists()) throw new Error('Report not found.');
    const cur = snap.data() as InstitutionalReportRecord;
    if (cur.approvalPolicyVersion !== 1 || !['draft', 'under_review'].includes(cur.status)) {
      throw new Error('This report is unavailable for approval. Prepare a fresh draft if needed.');
    }
    if (cur.createdByUid === user.uid) throw new Error('An independent approver must sign this report.');
    if (!cur.approvalSlots.some((slot) => slot.slotId === payload.slotId && slot.status === 'pending')) {
      throw new Error('This approval slot is no longer pending.');
    }

    // Prevent one person from occupying two distinct slots in joint approval
    if (cur.approvalSlots.some((s) => s.slotId !== payload.slotId && s.actorUid === user.uid && s.status === 'approved')) {
      throw new Error('Distinct officers must sign each approval slot.');
    }

    const now = new Date().toISOString();
    const nextSlots = cur.approvalSlots.map((s) =>
      s.slotId === payload.slotId
        ? stripUndef({
            ...s,
            status: payload.decision,
            actorUid: user.uid,
            actorName: payload.actorName,
            actedAt: now,
            note: payload.note?.trim() || undefined,
          })
        : s,
    );

    const allApproved = nextSlots.every((s) => s.status === 'approved');
    const nextStatus =
      payload.decision === 'changes_requested'
        ? 'changes_requested'
        : allApproved
          ? 'finalized'
          : 'under_review';

    tx.update(rRef, stripUndef({
      approvalSlots: nextSlots,
      status: nextStatus,
      revisionToken: (cur.revisionToken || 1) + 1,
      ...(allApproved
        ? { approvedByUid: user.uid, approvedByName: payload.actorName, approvedAt: now }
        : {}),
      updatedAt: now,
    }));

    if (allApproved) {
      const verId = `${cur.id}_v${cur.currentVersion}`;
      const snapshot = {
        id: verId,
        reportId: cur.id,
        referenceNumber: cur.referenceNumber,
        versionNumber: cur.currentVersion,
        reportType: cur.reportType,
        title: cur.title,
        sessionId: cur.sessionId || null,
        sections: cur.sections,
        approvalSlots: nextSlots,
        finalizedByUid: user.uid,
        finalizedByName: payload.actorName,
        finalizedAt: now,
      };
      tx.set(doc(db, COLLECTIONS.INSTITUTIONAL_REPORT_VERSIONS, verId), {
        ...snapshot,
        checksumSha256: await computeCredentialSnapshotHash(snapshot),
      });
    }

    return { finalized: allApproved };
  });
}

export async function saveReportTemplateSpark(payload: {
  id?: string;
  name: string;
  reportType: InstitutionalReportType;
  description: string;
  sections: ReportSectionContent[];
  approvalMode: 'single' | 'joint';
  status?: 'active' | 'archived';
}): Promise<string> {
  const { user, db } = assertCaller();
  const id = payload.id || `rtpl_${Date.now()}`;
  const ref = doc(db, COLLECTIONS.REPORT_TEMPLATES, id);
  const existing = await getDoc(ref);
  const now = new Date().toISOString();
  const docData: ReportTemplateRecord = {
    id,
    name: payload.name.trim(),
    reportType: payload.reportType,
    description: payload.description.trim(),
    sections: payload.sections,
    approvalMode: payload.approvalMode,
    status: payload.status || 'active',
    createdByUid: existing.exists() ? String(existing.data().createdByUid || user.uid) : user.uid,
    createdAt: existing.exists() ? String(existing.data().createdAt || now) : now,
    updatedAt: now,
  };
  await setDoc(ref, docData);
  return id;
}
