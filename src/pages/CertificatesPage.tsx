import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import { getRecognition } from '@/services/db/correspondence.repo';
import type { RecognitionRecord } from '@/types/domain';
import { USE_FIREBASE_EMULATORS } from '@/config/firebase.config';
import {
  createCertificateDraft,
  decideCertificateApprovalSlot,
  getCertificateSnapshotVersion,
  getCertificateLifecycle,
  issueApprovedCertificate,
  listCertificateBatches,
  listCertificatesAdmin,
  listCertificateTemplates,
  getCertificateTemplateVersion,
  lookupCertificateByVerificationId,
  revokeIssuedCertificate,
  saveCertificateBatch,
  submitCertificateForApproval,
} from '@/services/db/credentials.repo';
import { buildCredentialDedupeKey, sanitizeIdSegment } from '@/utils/credentialsEngine';
import {
  buildCsvImportTemplate,
  CERTIFICATE_SPARK_ESTIMATES,
  computeBatchManifestChecksum,
  exportCertificateRegisterCsv,
  exportCsvErrorRows,
  validateImportedRecipientCsv,
  type ParsedCsvRecipientRow,
} from '@/utils/certificateIssuanceEngine';
import { renderCertificateTemplateToPdfBlob, renderIssuedCertificate } from '@/utils/certificatePdfRenderer';
import type {
  CertificateBatchRecord,
  CertificateRecord,
  CertificateTemplateRecord,
  CredentialApprovalMode,
  CredentialApprovalSlot,
  CredentialLifecycleStatus,
  CredentialVerificationIndexRecord,
} from '@/types/domain';

type HubTab =
  | 'overview'
  | 'issue'
  | 'bulk'
  | 'approvals'
  | 'ready'
  | 'register'
  | 'verify'
  | 'batches';

function buildApprovalSlots(mode: CredentialApprovalMode): CredentialApprovalSlot[] {
  if (mode === 'single') {
    return [{ slotId: 'slot_1', label: 'Authorized Approver', designationLabel: 'Authorized Officer', status: 'pending' }];
  }
  if (mode === 'committee') {
    return [
      { slotId: 'slot_1', label: 'Committee Member 1', designationLabel: 'Officer / Reviewer', status: 'pending' },
      { slotId: 'slot_2', label: 'Committee Member 2', designationLabel: 'Officer / Reviewer', status: 'pending' },
      { slotId: 'slot_3', label: 'Committee Member 3', designationLabel: 'Officer / Reviewer', status: 'pending' },
    ];
  }
  return [
    { slotId: 'slot_1', label: 'Primary Reviewer', designationLabel: 'Officer 1', requiredOrder: 1, status: 'pending' },
    { slotId: 'slot_2', label: 'Secondary Approver', designationLabel: 'Officer 2', requiredOrder: 2, status: 'pending' },
  ];
}

export const CertificatesPage: React.FC = () => {
  const { identity, effectiveRole } = useAuth();
  const { publishedConfig } = useConfiguration();
  const { members, hasPermission, activeSession } = usePortalData();
  const [searchParams] = useSearchParams();
  const replacementForId = searchParams.get('replace') || '';
  const recognitionId = searchParams.get('recognition') || '';
  const recognitionRecipient = searchParams.get('recipient') || '';
  const [recognition, setRecognition] = useState<RecognitionRecord | null>(null);

  const uid = identity?.uid || '';
  const actorName = identity?.displayName || 'Authorized Officer';
  const credCfg = publishedConfig?.credentialsConfig || DEFAULT_CREDENTIALS_CONFIG;
  const sessionId = activeSession?.id || publishedConfig?.session.academicCycle || '2026-27';
  const sessionLabel = activeSession?.label || sessionId;

  const canPrepare = effectiveRole === 'super_admin' || hasPermission('certificates.prepare');
  const canApprove = effectiveRole === 'super_admin' || hasPermission('certificates.approve');
  const canIssue = effectiveRole === 'super_admin' || hasPermission('certificates.issue');
  const canRevoke = effectiveRole === 'super_admin' || hasPermission('certificates.revoke');

  const [tab, setTab] = useState<HubTab>(replacementForId || recognitionId ? 'issue' : 'overview');
  const [loading, setLoading] = useState(true);
  const [certificates, setCertificates] = useState<CertificateRecord[]>([]);
  const [hasMoreCerts, setHasMoreCerts] = useState(false);
  const [publishedTemplates, setPublishedTemplates] = useState<CertificateTemplateRecord[]>([]);
  const [batches, setBatches] = useState<CertificateBatchRecord[]>([]);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Filters for Register
  const [regSearch, setRegSearch] = useState('');
  const [regStatus, setRegStatus] = useState<'all' | CredentialLifecycleStatus>('all');

  // Individual Issuance Form
  const [recipientType, setRecipientType] = useState<'member' | 'external'>('member');
  const [selectedMemberUid, setSelectedMemberUid] = useState('');
  const [extName, setExtName] = useState('');
  const [extInstitution, setExtInstitution] = useState('');
  const [extDesignation, setExtDesignation] = useState('');
  const [extRef, setExtRef] = useState('');
  const [categoryKey, setCategoryKey] = useState('participation');
  const [templateId, setTemplateId] = useState('');
  const [certTitle, setCertTitle] = useState('Certificate of Participation');
  const [eventName, setEventName] = useState('');
  const [rankText, setRankText] = useState('');
  const [citationText, setCitationText] = useState('For active participation during the academic session.');
  const [approvalMode, setApprovalMode] = useState<CredentialApprovalMode>('single');

  // Bulk CSV State
  const [csvRaw, setCsvRaw] = useState('');
  const [csvRows, setCsvRows] = useState<ParsedCsvRecipientRow[]>([]);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [batchTitle, setBatchTitle] = useState('Symposium Bulk Batch');
  const [bulkTemplateId, setBulkTemplateId] = useState('');
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);

  // Revoke Modal
  const [revokeTarget, setRevokeTarget] = useState<CertificateRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  // Internal Verification State
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<{ status: 'idle' | 'found' | 'not_found' | 'invalid'; record?: CredentialVerificationIndexRecord }>({ status: 'idle' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [certRes, tplRes, batchRes] = await Promise.all([
        listCertificatesAdmin({ pageSize: 100 }),
        listCertificateTemplates({ status: 'active', pageSize: 50 }),
        listCertificateBatches(20).catch(() => []),
      ]);
      setCertificates(certRes.items);
      setHasMoreCerts(certRes.hasMore);
      const validPublished = tplRes.items.filter((t) => t.kind === 'certificate' && t.currentVersion > 0);
      setPublishedTemplates(validPublished);
      if (validPublished.length > 0) {
        setTemplateId(current => current || validPublished[0].id);
        setBulkTemplateId(current => current || validPublished[0].id);
      }
      setBatches(batchRes);
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to load certificate workspace.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!recognitionId || !canPrepare) return;
    let current = true;
    getRecognition(recognitionId).then((award) => {
      if (!current) return;
      if (award?.status !== 'approved' || !award.recipientUids?.includes(recognitionRecipient)) {
        throw new Error('Select a recipient of an approved recognition.');
      }
      setRecognition(award);
      setSelectedMemberUid(recognitionRecipient);
      setCategoryKey('achievement');
      setCertTitle(award.title);
      setEventName(award.title);
      setCitationText(award.citation);
      setApprovalMode('joint');
      setTab('issue');
    }).catch((err: unknown) => {
      if (current) setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Recognition unavailable.' });
    });
    return () => { current = false; };
  }, [recognitionId, recognitionRecipient, canPrepare]);

  const counts = useMemo(() => {
    const out = { total: certificates.length, issued: 0, pending: 0, approved: 0, revoked: 0, draft: 0 };
    for (const c of certificates) {
      if (c.status === 'issued') out.issued += 1;
      else if (c.status === 'pending_approval') out.pending += 1;
      else if (c.status === 'approved') out.approved += 1;
      else if (c.status === 'revoked') out.revoked += 1;
      else if (c.status === 'draft' || c.status === 'revision_requested') out.draft += 1;
    }
    return out;
  }, [certificates]);

  const filteredRegister = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return certificates.filter((c) => {
      if (regStatus !== 'all' && c.status !== regStatus) return false;
      if (!q) return true;
      return (
        c.recipientName.toLowerCase().includes(q) ||
        (c.referenceNumber || '').toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.categoryLabel.toLowerCase().includes(q)
      );
    });
  }, [certificates, regSearch, regStatus]);

  const handleCreateIndividual = async (submitNow: boolean) => {
    if (!canPrepare) return;
    if (recognitionId && (!recognition || recognition.id !== recognitionId || replacementForId || recognition.sessionId !== sessionId)) {
      setToast({ kind: 'err', text: 'Select an approved recognition from the active session.' });
      return;
    }
    const tpl = publishedTemplates.find((t) => t.id === templateId);
    if (!tpl || tpl.currentVersion < 1) {
      setToast({ kind: 'err', text: 'Select a published certificate template before creating a certificate.' });
      return;
    }
    const chosenMember = recipientType === 'member' ? members.find((m) => m.uid === selectedMemberUid) : null;
    const recipientName = recipientType === 'member' ? chosenMember?.name || '' : extName.trim();
    if (!recipientName) {
      setToast({ kind: 'err', text: recipientType === 'member' ? 'Choose a society member.' : 'Enter the external recipient name.' });
      return;
    }
    const cat = credCfg.certificateCategories.find((c) => c.key === categoryKey);
    const now = new Date().toISOString();
    const id = `cert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const dedupeKey = recognition ? `recognition__${recognition.id}__${recognitionRecipient}`
      : replacementForId ? `certificate_replacement__${replacementForId}` : buildCredentialDedupeKey({
      kind: 'certificate',
      categoryKey,
      sessionId,
      sourceId: sanitizeIdSegment(eventName || certTitle),
      recipientKey: recipientType === 'member' ? selectedMemberUid : extRef || `${recipientName}_${extInstitution}`,
    });

    const record: CertificateRecord = {
      id,
      kind: 'certificate',
      categoryKey,
      categoryLabel: cat?.label || categoryKey,
      sessionId,
      sessionLabel,
      templateId: tpl.id,
      templateVersionId: `${tpl.id}__v${tpl.currentVersion}`,
      recipientUid: recipientType === 'member' ? selectedMemberUid : null,
      recipientName,
      recipientDesignation: recipientType === 'member' ? chosenMember?.designation : extDesignation || undefined,
      title: certTitle.trim() || 'Certificate',
      citation: rankText ? `${rankText} — ${citationText.trim()}` : citationText.trim(),
      sourceRef: recognition ? { module: 'recognition', id: recognition.id, label: recognition.title }
        : { module: 'manual', id: sanitizeIdSegment(eventName || 'manual'), label: eventName || 'Manual Entry' },
      dedupeKey,
      ...(replacementForId ? { replacementForId } : {}),
      referenceNumber: null,
      verificationId: null,
      status: 'draft',
      contentRevision: 1,
      approvalMode,
      committeeQuorum: approvalMode === 'committee' ? 2 : 1,
      approvalSlots: buildApprovalSlots(approvalMode),
      signatoriesSnapshot: tpl.signatorySlots.map((s) => ({
        slotId: s.slotId,
        label: s.label,
        designation: s.defaultDesignation,
        displayName: s.officerName || s.label,
      })),
      preparedByUid: uid,
      preparedByName: actorName,
      history: [{ at: now, actorUid: uid, actorName, action: 'created' }],
      createdAt: now,
      updatedAt: now,
    };

    try {
      setBusyId('create');
      if (replacementForId) {
        if (!/^[\w-]+$/.test(replacementForId)) throw new Error('Invalid original record.');
        const original = await getCertificateLifecycle(replacementForId);
        if (!original || original.status !== 'issued' || !original.recipientUid || original.recipientUid !== record.recipientUid) {
          throw new Error('Choose the same active member as the original issued certificate.');
        }
      }
      await createCertificateDraft(record);
      if (submitNow) {
        await submitCertificateForApproval({ certificate: record, actorUid: uid, actorName });
      }
      setToast({ kind: 'ok', text: submitNow ? `Draft created & submitted for approval (${recipientName}).` : `Saved draft for ${recipientName}.` });
      setExtName('');
      setExtRef('');
      await loadData();
      setTab(submitNow ? 'approvals' : 'register');
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to create certificate draft.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveDecision = async (cert: CertificateRecord, slotId: string, decision: 'approved' | 'revision_requested') => {
    setBusyId(cert.id);
    try {
      const updated = await decideCertificateApprovalSlot({
        certificateId: cert.id,
        slotId,
        decision,
        actorUid: uid,
        actorName,
      });
      setCertificates(current =>
        current.map(item => item.id === updated.id ? updated : item)
      );
      setToast({ kind: 'ok', text: decision === 'approved' ? 'Approval recorded.' : 'Revision requested.' });
      await loadData();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Approval action failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleIssueCertificate = async (cert: CertificateRecord) => {
    setBusyId(cert.id);
    try {
      const pinned = await getCertificateTemplateVersion(cert.templateVersionId);
      if (!pinned) throw new Error('Published template version not found.');
      const res = await issueApprovedCertificate({
        certificateId: cert.id,
        templateVersion: pinned,
        format: credCfg.numberingFormats.certificate,
        actorUid: uid,
        actorName,
        institutionHeader: credCfg.institutionHeader,
        institutionSubheader: credCfg.institutionSubheader,
      });
      setToast({ kind: 'ok', text: `Issued ${res.certificate.referenceNumber} (${res.certificate.recipientName}).` });
      await loadData();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Issuance failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadPdf = async (cert: CertificateRecord) => {
    setBusyId(cert.id);
    try {
      if (cert.referenceNumber) {
        const snap = await getCertificateSnapshotVersion(`${cert.id}__issued`);
        if (!snap) throw new Error('The immutable issuance snapshot is unavailable.');
        const blob = await renderIssuedCertificate(snap, {
          ...credCfg,
          historicalStatus: cert.status === 'issued' ? undefined
            : cert.status === 'revoked' || cert.status === 'superseded' ? cert.status : 'unverified',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${snap.referenceNumber.replace(/[^\w-]/g, '-')}.pdf`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        return;
      }
      const pinned = await getCertificateTemplateVersion(cert.templateVersionId);
      if (!pinned) throw new Error('Template version unavailable for PDF regeneration.');
      const tplLike: CertificateTemplateRecord = {
        id: pinned.templateId,
        name: pinned.name,
        description: '',
        kind: pinned.kind,
        categoryKey: pinned.categoryKey,
        status: 'active',
        currentVersion: pinned.versionNumber,
        orientation: pinned.layout.orientation,
        layout: pinned.layout,
        elements: pinned.elements,
        signatorySlots: pinned.signatorySlots,
        footerDisclaimer: pinned.footerDisclaimer,
        createdByUid: pinned.publishedByUid,
        updatedByUid: pinned.publishedByUid,
        createdAt: pinned.publishedAt,
        updatedAt: pinned.publishedAt,
      };
      const blob = await renderCertificateTemplateToPdfBlob({
        template: tplLike,
        values: {
          recipientName: cert.recipientName,
          recipientDesignation: cert.recipientDesignation || '',
          academicSession: cert.sessionLabel,
          sessionLabel: cert.sessionLabel,
          categoryLabel: cert.categoryLabel,
          title: cert.title,
          citation: cert.citation,
          eventName: cert.sourceRef?.label || '',
          referenceNumber: 'DRAFT-SAMPLE',
          verificationId: 'PENDING',
          issueDate: new Date().toISOString().slice(0, 10),
          institutionHeader: credCfg.institutionHeader,
          institutionSubheader: credCfg.institutionSubheader,
        },
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'SAMPLE-DRAFT.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'PDF generation failed.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    try {
      await revokeIssuedCertificate({
        certificateId: revokeTarget.id,
        reason: revokeReason,
        actorUid: uid,
        actorName,
      });
      setToast({ kind: 'ok', text: `Revoked ${revokeTarget.referenceNumber || revokeTarget.id}.` });
      setRevokeTarget(null);
      setRevokeReason('');
      await loadData();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Revocation failed.' });
    }
  };

  const handleValidateCsv = (raw: string) => {
    setCsvRaw(raw);
    const res = validateImportedRecipientCsv({
      rawCsv: raw,
      sessionId,
      allowedCategoryKeys: credCfg.certificateCategories.map((c) => c.key),
      existingDedupeKeys: new Set(certificates.map((c) => c.dedupeKey)),
    });
    setCsvError(res.headerError || null);
    setCsvRows(res.rows);
  };

  const handleCreateBulkDrafts = async () => {
    const tpl = publishedTemplates.find((t) => t.id === bulkTemplateId);
    if (!tpl) {
      setToast({ kind: 'err', text: 'Select a published template for the bulk batch.' });
      return;
    }
    const eligible = csvRows.filter((r) => r.errors.length === 0 && !r.isDuplicateInCsv);
    if (eligible.length === 0) {
      setToast({ kind: 'err', text: 'No valid, non-duplicate rows to prepare.' });
      return;
    }
    const batchId = `batch_${Date.now()}`;
    const now = new Date().toISOString();
    const items: CertificateBatchRecord['items'] = [];
    setBatchProgress({ done: 0, total: eligible.length });

    try {
      for (let i = 0; i < eligible.length; i += 1) {
        const row = eligible[i];
        const certId = `cert_${batchId}_${i}`;
        const cat = credCfg.certificateCategories.find((c) => c.key === row.categoryKey);
        const rec: CertificateRecord = {
          id: certId,
          kind: 'certificate',
          categoryKey: row.categoryKey,
          categoryLabel: cat?.label || row.categoryKey,
          sessionId,
          sessionLabel,
          templateId: tpl.id,
          templateVersionId: `${tpl.id}__v${tpl.currentVersion}`,
          recipientUid: null,
          recipientName: row.recipientName,
          recipientDesignation: row.designation || row.institution,
          title: cat?.label || 'Certificate',
          citation: row.rankOrAchievement ? `${row.rankOrAchievement} — ${row.eventOrProject}` : row.eventOrProject,
          sourceRef: { module: 'event', id: sanitizeIdSegment(row.eventOrProject), label: row.eventOrProject },
          dedupeKey: row.dedupeKey,
          referenceNumber: null,
          verificationId: null,
          status: 'draft',
          contentRevision: 1,
          approvalMode: 'single',
          committeeQuorum: 1,
          approvalSlots: buildApprovalSlots('single'),
          signatoriesSnapshot: tpl.signatorySlots.map((s) => ({ slotId: s.slotId, label: s.label, designation: s.defaultDesignation, displayName: s.officerName || s.label })),
          preparedByUid: uid,
          preparedByName: actorName,
          history: [{ at: now, actorUid: uid, actorName, action: 'created', note: `Batch ${batchId}` }],
          createdAt: now,
          updatedAt: now,
        };
        await createCertificateDraft(rec);
        items.push({
          certificateId: certId,
          recipientName: row.recipientName,
          recipientInstitution: row.institution,
          recipientType: 'external',
          categoryKey: row.categoryKey,
          templateId: tpl.id,
          status: 'pending',
        });
        setBatchProgress({ done: i + 1, total: eligible.length });
      }
      const checksum = await computeBatchManifestChecksum(items as unknown as Array<Record<string, unknown>>);
      await saveCertificateBatch({
        id: batchId,
        title: batchTitle.trim() || 'Bulk Certificate Batch',
        sourceModule: 'csv',
        sessionId,
        sessionLabel,
        status: 'prepared',
        totalCount: items.length,
        issuedCount: 0,
        failedCount: 0,
        skippedCount: csvRows.length - eligible.length,
        items,
        manifestChecksumSha256: checksum,
        createdByUid: uid,
        createdByName: actorName,
        createdAt: now,
        updatedAt: now,
      });
      setToast({ kind: 'ok', text: `Prepared batch "${batchTitle}" with ${items.length} draft certificate(s).` });
      await loadData();
      setTab('batches');
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Batch creation interrupted.' });
    } finally {
      setBatchProgress(null);
    }
  };

  const handleVerifyLookup = async () => {
    const clean = verifyInput.trim().toLowerCase();
    if (!/^[a-f0-9]{16,64}$/.test(clean)) {
      setVerifyResult({ status: 'invalid' });
      return;
    }
    const rec = await lookupCertificateByVerificationId(clean);
    setVerifyResult(rec ? { status: 'found', record: rec } : { status: 'not_found' });
  };

  const downloadTextFile = (content: string, filename: string, mime = 'text/csv;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="font-serif text-2xl font-bold text-navy-900">Certificate Issuance Centre</h1>
          <p className="mt-1 text-xs text-slate-600">
            Prepare, approve, issue, revoke, and verify SAMPRITI certificates with immutable historical snapshots.
            {USE_FIREBASE_EMULATORS && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 font-bold text-amber-900">
                TEST / DEMO ENVIRONMENT
              </span>
            )}
          </p>
        </div>
        <button type="button" onClick={() => void loadData()} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-beige-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {toast && (
        <div className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${toast.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : toast.kind === 'warn' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="ml-3 font-bold">×</button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {([
          ['overview', 'Overview'],
          ['issue', 'Issue Certificate'],
          ['bulk', 'Bulk Issuance (CSV)'],
          ['approvals', `Awaiting Approval (${counts.pending})`],
          ['ready', `Approved & Ready (${counts.approved})`],
          ['register', `Institutional Register (${counts.total})`],
          ['verify', 'Internal Verification'],
          ['batches', `Batches (${batches.length})`],
        ] as Array<[HubTab, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${tab === id ? 'bg-navy-900 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-beige-50'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['Issued', counts.issued, 'text-emerald-700'],
              ['Awaiting Approval', counts.pending, 'text-amber-700'],
              ['Approved & Ready', counts.approved, 'text-sky-700'],
              ['Drafts', counts.draft, 'text-slate-700'],
              ['Revoked', counts.revoked, 'text-rose-700'],
            ].map(([lbl, val, cls]) => (
              <div key={String(lbl)} className="rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
                <p className="text-[11px] font-semibold text-slate-500">{lbl}</p>
                <p className={`mt-1 text-2xl font-bold ${cls}`}>{val}</p>
              </div>
            ))}
          </div>
          {hasMoreCerts && (
            <p className="text-xs text-amber-800">Metrics reflect the first 100 loaded records (more records exist in Firestore).</p>
          )}
          <div className="rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-navy-900">Spark Capacity & Safe Batch Guidelines ($0/month Plan)</h2>
            <div className="mt-2 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-slate-500">
                  <tr>
                    <th className="py-1.5">Recipients</th>
                    <th className="py-1.5">Est. Writes</th>
                    <th className="py-1.5">Est. Reads</th>
                    <th className="py-1.5">Est. Storage</th>
                    <th className="py-1.5">Chunk Size</th>
                    <th className="py-1.5">Spark Daily Write %</th>
                  </tr>
                </thead>
                <tbody>
                  {CERTIFICATE_SPARK_ESTIMATES.map((row) => (
                    <tr key={row.recipients} className="border-b border-slate-100">
                      <td className="py-1.5 font-semibold">{row.recipients}</td>
                      <td className="py-1.5">{row.estimatedWrites}</td>
                      <td className="py-1.5">{row.estimatedReads}</td>
                      <td className="py-1.5">{row.estimatedStorageKb} KB</td>
                      <td className="py-1.5">{row.recommendedChunkSize}</td>
                      <td className="py-1.5">{row.sparkDailyWritePct}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ISSUE INDIVIDUAL CERTIFICATE */}
      {tab === 'issue' && (
        <div className="rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
          <h2 className="font-serif text-lg font-bold text-navy-900">Guided Individual Certificate Wizard</h2>
          <p className="mt-0.5 text-xs text-slate-600">Only published template versions can be selected. Drafts are never automatically issued.</p>
          {publishedTemplates.length === 0 ? (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
              No published certificate templates available yet. Open <strong>Admin Studio → Certificate Designer</strong> and publish a template first.
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
              {replacementForId && <p className="text-sm text-navy-800 md:col-span-2">Preparing a replacement. Select the member on the original certificate.</p>}
              <label className="font-semibold text-navy-900">
                Recipient Type
                <select value={recipientType} disabled={Boolean(recognitionId)} onChange={(e) => setRecipientType(e.target.value as 'member' | 'external')} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal">
                  <option value="member">Active Society Member</option>
                  <option value="external">External Non-Member Recipient</option>
                </select>
              </label>

              {recipientType === 'member' ? (
                <label className="font-semibold text-navy-900">
                  Society Member
                  <select value={selectedMemberUid} disabled={Boolean(recognitionId)} onChange={(e) => setSelectedMemberUid(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal">
                    <option value="">Select member…</option>
                    {members.filter((m) => m.status === 'active').map((m) => (
                      <option key={m.uid} value={m.uid}>{m.name} ({m.designation})</option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <label className="font-semibold text-navy-900">Full Name<input type="text" value={extName} onChange={(e) => setExtName(e.target.value)} placeholder="e.g., Dr. Guest Speaker" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
                  <label className="font-semibold text-navy-900">Institution<input type="text" value={extInstitution} onChange={(e) => setExtInstitution(e.target.value)} placeholder="College / Organization" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
                  <label className="font-semibold text-navy-900">Designation (optional)<input type="text" value={extDesignation} onChange={(e) => setExtDesignation(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
                  <label className="font-semibold text-navy-900">Registration Ref (optional)<input type="text" value={extRef} onChange={(e) => setExtRef(e.target.value)} placeholder="Helps distinguish identical names" className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
                </>
              )}

              <label className="font-semibold text-navy-900">
                Certificate Category
                <select value={categoryKey} onChange={(e) => setCategoryKey(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal">
                  {credCfg.certificateCategories.filter((c) => c.enabled).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </label>
              <label className="font-semibold text-navy-900">
                Published Template
                <select value={templateId} onChange={(e) => setTemplateId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal">
                  {publishedTemplates.map((t) => <option key={t.id} value={t.id}>{t.name} (v{t.currentVersion})</option>)}
                </select>
              </label>
              <label className="font-semibold text-navy-900">Certificate Title<input type="text" value={certTitle} onChange={(e) => setCertTitle(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="font-semibold text-navy-900">Event / Project Name<input type="text" value={eventName} onChange={(e) => setEventName(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="font-semibold text-navy-900">Rank / Position (optional)<input type="text" value={rankText} onChange={(e) => setRankText(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
              <label className="font-semibold text-navy-900">
                Approval Workflow
                <select value={approvalMode} onChange={(e) => setApprovalMode(e.target.value as CredentialApprovalMode)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal">
                  <option value="single">Single Officer (non-self)</option>
                  <option value="joint">Joint (2 distinct officers)</option>
                  <option value="sequential">Sequential (2 distinct officers)</option>
                  <option value="committee">Committee (quorum 2 of 3)</option>
                </select>
              </label>
              <label className="font-semibold text-navy-900 md:col-span-2">Citation / Description<textarea rows={2} value={citationText} onChange={(e) => setCitationText(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
              <div className="flex flex-wrap gap-2 pt-2 md:col-span-2">
                <button type="button" disabled={!canPrepare || busyId === 'create'} onClick={() => void handleCreateIndividual(false)} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 font-semibold text-navy-900 hover:bg-beige-50 disabled:opacity-50">
                  <Plus className="h-4 w-4" /> Save Draft
                </button>
                <button type="button" disabled={!canPrepare || busyId === 'create'} onClick={() => void handleCreateIndividual(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 font-semibold text-white hover:bg-navy-800 disabled:opacity-50">
                  <Award className="h-4 w-4" /> Create & Submit for Approval
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* BULK CSV ISSUANCE */}
      {tab === 'bulk' && (
        <div className="space-y-4 rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-bold text-navy-900">Bulk Certificate Preparation (CSV)</h2>
              <p className="text-xs text-slate-600">Keep this browser tab open while preparing large batches. Uploaded CSV files are parsed in memory and never stored permanently.</p>
            </div>
            <button type="button" onClick={() => downloadTextFile(buildCsvImportTemplate(), 'sampriti-certificate-import-template.csv')} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-navy-800 hover:bg-beige-50">
              <FileSpreadsheet className="h-3.5 w-3.5" /> Download CSV Template
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
            <label className="font-semibold text-navy-900">Batch Title<input type="text" value={batchTitle} onChange={(e) => setBatchTitle(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" /></label>
            <label className="font-semibold text-navy-900">
              Template for Batch
              <select value={bulkTemplateId} onChange={(e) => setBulkTemplateId(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal">
                {publishedTemplates.map((t) => <option key={t.id} value={t.id}>{t.name} (v{t.currentVersion})</option>)}
              </select>
            </label>
          </div>
          <input ref={csvFileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) handleValidateCsv(await f.text()); }} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => csvFileRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-semibold text-white">
              <Upload className="h-3.5 w-3.5" /> Upload UTF-8 CSV
            </button>
            {csvRows.some((r) => r.errors.length > 0 || r.warnings.length > 0) && (
              <button type="button" onClick={() => downloadTextFile(exportCsvErrorRows(csvRows), 'csv-validation-errors.csv')} className="rounded-xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700">
                Export Error Rows CSV
              </button>
            )}
          </div>
          <textarea rows={4} value={csvRaw} onChange={(e) => handleValidateCsv(e.target.value)} placeholder="Or paste CSV rows here (recipientName,institution,designation,categoryKey,eventOrProject,rankOrAchievement,issueDate,registrationRef,contactEmail)…" className="w-full rounded-xl border border-slate-300 p-2.5 font-mono text-[11px]" />
          {csvError && <p className="rounded-lg bg-rose-50 p-2 text-xs font-semibold text-rose-800">{csvError}</p>}
          {csvRows.length > 0 && (
            <>
              <div className="max-h-60 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr><th className="p-2">Row</th><th className="p-2">Recipient</th><th className="p-2">Category</th><th className="p-2">Event</th><th className="p-2">Status</th></tr>
                  </thead>
                  <tbody>
                    {csvRows.map((r) => (
                      <tr key={r.rowNumber} className="border-t border-slate-100">
                        <td className="p-2">{r.rowNumber}</td>
                        <td className="p-2 font-medium">{r.recipientName}</td>
                        <td className="p-2">{r.categoryKey}</td>
                        <td className="p-2">{r.eventOrProject}</td>
                        <td className="p-2">
                          {r.errors.length > 0 ? (
                            <span className="text-rose-700">{r.errors.join(' ')}</span>
                          ) : r.warnings.length > 0 ? (
                            <span className="text-amber-700">{r.warnings.join(' ')}</span>
                          ) : (
                            <span className="text-emerald-700">Valid</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" disabled={!canPrepare || Boolean(batchProgress)} onClick={() => void handleCreateBulkDrafts()} className="rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {batchProgress ? `Preparing ${batchProgress.done}/${batchProgress.total}…` : `Prepare ${csvRows.filter((r) => r.errors.length === 0 && !r.isDuplicateInCsv).length} Valid Drafts`}
              </button>
            </>
          )}
        </div>
      )}

      {/* APPROVALS QUEUE */}
      {tab === 'approvals' && (
        <div className="space-y-3">
          {certificates.filter((c) => c.status === 'pending_approval').length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">No certificates awaiting approval.</div>
          ) : (
            certificates.filter((c) => c.status === 'pending_approval').map((cert) => {
              const isSelf = cert.preparedByUid === uid || cert.recipientUid === uid;
              const pendingSlot = cert.approvalSlots.find((s) => s.status === 'pending');
              return (
                <div key={cert.id} className="rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-navy-900">{cert.recipientName} — {cert.title}</h3>
                      <p className="text-xs text-slate-600">{cert.categoryLabel} • {cert.sessionLabel} • Prepared by {cert.preparedByName} • Mode: {cert.approvalMode}</p>
                      <p className="mt-1 text-xs text-slate-700">{cert.citation}</p>
                    </div>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">AWAITING APPROVAL</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    {isSelf ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800"><AlertTriangle className="h-3.5 w-3.5" /> Self-approval blocked (preparer/recipient cannot sign).</span>
                    ) : canApprove && pendingSlot ? (
                      <>
                        <button type="button" disabled={busyId === cert.id} onClick={() => void handleApproveDecision(cert, pendingSlot.slotId, 'approved')} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white">
                          Approve ({pendingSlot.label})
                        </button>
                        <button type="button" disabled={busyId === cert.id} onClick={() => void handleApproveDecision(cert, pendingSlot.slotId, 'revision_requested')} className="rounded-lg border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-900">
                          Request Revision
                        </button>
                      </>
                    ) : null}
                    <button type="button" onClick={() => void handleDownloadPdf(cert)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700">Sample PDF</button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* APPROVED & READY */}
      {tab === 'ready' && (
        <div className="space-y-3">
          {certificates.filter((c) => c.status === 'approved').length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">No approved certificates waiting for issuance.</div>
          ) : (
            certificates.filter((c) => c.status === 'approved').map((cert) => (
              <div key={cert.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
                <div>
                  <h3 className="text-sm font-bold text-navy-900">{cert.recipientName} — {cert.title}</h3>
                  <p className="text-xs text-slate-600">{cert.categoryLabel} • {cert.sessionLabel}</p>
                </div>
                <div className="flex gap-2">
                  {canIssue && (
                    <button type="button" disabled={busyId === cert.id} onClick={() => void handleIssueCertificate(cert)} className="inline-flex items-center gap-1 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Issue Official Certificate
                    </button>
                  )}
                  <button type="button" onClick={() => void handleDownloadPdf(cert)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-medium">Sample PDF</button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* INSTITUTIONAL REGISTER */}
      {tab === 'register' && (
        <div className="space-y-3 rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input value={regSearch} onChange={(e) => setRegSearch(e.target.value)} placeholder="Search by reference, recipient, or title…" className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs" />
            </div>
            <select value={regStatus} onChange={(e) => setRegStatus(e.target.value as typeof regStatus)} className="rounded-xl border border-slate-300 px-3 py-2 text-xs">
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="approved">Approved</option>
              <option value="issued">Issued</option>
              <option value="revoked">Revoked</option>
              <option value="superseded">Superseded</option>
            </select>
            <button type="button" onClick={() => downloadTextFile(exportCertificateRegisterCsv(filteredRegister), 'sampriti-certificate-register.csv')} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
          <div className="overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b text-slate-500">
                <tr>
                  <th className="py-2">Reference</th>
                  <th className="py-2">Recipient</th>
                  <th className="py-2">Category</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRegister.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100">
                    <td className="py-2 font-mono text-[11px]">{c.referenceNumber || 'UNISSUED'}</td>
                    <td className="py-2 font-medium">{c.recipientName}{!c.recipientUid && <span className="ml-1 rounded bg-slate-100 px-1 text-[9px] text-slate-600">EXT</span>}</td>
                    <td className="py-2">{c.categoryLabel}</td>
                    <td className="py-2 uppercase text-[10px] font-bold">{c.status}</td>
                    <td className="py-2 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => void handleDownloadPdf(c)} className="rounded border border-slate-300 px-2 py-1 text-[11px]">PDF</button>
                      {canPrepare && (c.status === 'draft' || c.status === 'revision_requested' ||
                        (['approved', 'pending_approval'].includes(c.status) && c.approvalRulesVersion !== 1)) && (
                        <button type="button" onClick={() => void submitCertificateForApproval({ certificate: c, actorUid: uid, actorName }).then(loadData).catch((err) => setToast({ kind: 'err', text: err.message }))} className="rounded bg-amber-500 px-2 py-1 text-[11px] font-semibold text-navy-950">{c.status === 'draft' ? 'Submit' : 'Resubmit for approval'}</button>
                      )}
                      {c.status === 'issued' && canRevoke && (
                        <button type="button" onClick={() => setRevokeTarget(c)} className="rounded border border-rose-300 px-2 py-1 text-[11px] font-semibold text-rose-700">Revoke</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* INTERNAL VERIFICATION */}
      {tab === 'verify' && (
        <div className="space-y-4 rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="font-serif text-lg font-bold text-navy-900">Authenticated Internal Verification</h2>
            <p className="text-xs text-slate-600">Minimal-disclosure point lookup for signed-in authorized users. Unauthenticated public verification remains disabled on Spark.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input value={verifyInput} onChange={(e) => setVerifyInput(e.target.value)} placeholder="Enter 32-character hex verification ID…" className="min-w-[280px] flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs" />
            <button type="button" onClick={() => void handleVerifyLookup()} className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white">
              <ShieldCheck className="h-4 w-4" /> Verify ID
            </button>
          </div>
          {verifyResult.status === 'invalid' && <p className="text-xs text-rose-700">Enter a valid hexadecimal verification ID.</p>}
          {verifyResult.status === 'not_found' && <p className="rounded-xl bg-slate-100 p-3 text-xs font-medium text-slate-700">No record found for that verification ID.</p>}
          {verifyResult.status === 'found' && verifyResult.record && (
            <div className={`rounded-xl border p-4 text-xs ${verifyResult.record.status === 'valid' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
              <p className="flex items-center gap-1.5 text-sm font-bold uppercase">
                {verifyResult.record.status === 'valid' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                {verifyResult.record.status}
              </p>
              <p className="mt-2"><strong>Reference:</strong> {verifyResult.record.referenceNumber}</p>
              <p><strong>Recipient:</strong> {verifyResult.record.recipientDisplayName}</p>
              <p><strong>Title:</strong> {verifyResult.record.title} ({verifyResult.record.sessionLabel})</p>
              <p><strong>Issued:</strong> {verifyResult.record.issuedDate}</p>
              <p className="mt-2 text-[10px] opacity-80">Note: Internal society record lookup only — not a legally certified PKI/DSC signature.</p>
            </div>
          )}
        </div>
      )}

      {/* BATCHES */}
      {tab === 'batches' && (
        <div className="space-y-3">
          {batches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500">No bulk batches recorded yet.</div>
          ) : (
            batches.map((b) => (
              <div key={b.id} className="rounded-2xl border border-beige-200 bg-white p-4 shadow-sm text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-navy-900">{b.title}</h3>
                    <p className="text-slate-600"><Clock className="mr-1 inline h-3 w-3" />{b.createdAt.slice(0, 16).replace('T', ' ')} • {b.sessionLabel}</p>
                  </div>
                  <span className="rounded-full bg-navy-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-navy-900">{b.status}</span>
                </div>
                <p className="mt-2 text-slate-700">Total: <strong>{b.totalCount}</strong> • Issued: <strong>{b.issuedCount}</strong> • Failed: <strong>{b.failedCount}</strong> • Skipped: <strong>{b.skippedCount}</strong></p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Revoke Modal */}
      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="font-serif text-lg font-bold text-navy-900">Revoke Issued Certificate</h3>
            <p className="mt-1 text-xs text-slate-600">
              Revoking <strong>{revokeTarget.referenceNumber}</strong> ({revokeTarget.recipientName}) is permanent and cannot be undone.
            </p>
            <label className="mt-3 block text-xs font-semibold text-navy-900">
              Mandatory Justification (min 5 chars)
              <textarea rows={3} value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-300 p-2 font-normal" />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setRevokeTarget(null)} className="rounded-xl border px-3 py-1.5 text-xs font-semibold">Cancel</button>
              <button type="button" onClick={() => void handleConfirmRevoke()} className="rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white">Confirm Revocation</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
