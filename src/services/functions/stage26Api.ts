import { deleteDoc, doc, getDoc, setDoc, updateDoc, where } from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { getFirebaseWebConfig } from '@/config/firebase.config';
import { COLLECTIONS } from '@/services/db/collections';
import { isOfficialLetterAllowedInStandardBackup } from '@/utils/credentialsEngine';
import {
  fetchCollectionPaginated,
  fetchMemberPrivateContactMap,
} from '@/services/db/continuity.repo';
import {
  assertCallerPermissionSpark,
  getCallerAuthContextSpark,
  getCallerIdentity,
  writeAudit,
} from '@/services/functions/sparkFallback';
import {
  buildClientExportManifestRecord,
  buildPublishedMediaInventoryExport,
  compileStandaloneStaticWebsiteSnapshot,
  PORTAL_DEPENDENCY_MANIFEST,
  PORTAL_PROVENANCE_REF,
} from '@/config/exportEngine';
import {
  BACKUP_CATEGORY_CATALOG,
  BACKUP_SCHEMA_VERSION,
  computePayloadChecksumSha256,
  parseAndValidateBackupBundle,
  sanitizeRecordForExport,
  validateInstitutionalAssetInput,
} from '@/config/continuityEngine';
import type {
  BackupBundle,
  BackupCategoryId,
  BackupFormat,
  BackupRecord,
  DraftPortalConfiguration,
  OfficialLetterRecord,
  EditorialBoard,
  HandoverChecklistItem,
  HandoverRecord,
  InstitutionalAssetCategory,
  InstitutionalAssetRecord,
  InstitutionalExportManifest,
  InstitutionalExportModeId,
  MediaAsset,
  PublicAchievementProjection,
  PublicAnnouncementProjection,
  PublicCompetitionResultProjection,
  PublicEventProjection,
  RecoveryLogEntry,
  SocietyPublication,
  WebsiteDraftConfig,
  WebsitePage,
  WebsitePublishedManifest,
  WebsiteRelease,
  WorkflowTemplate,
} from '@/types/domain';

function cleanId(raw: string, fallbackPrefix = 'item'): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 64);
  return s.length >= 2 ? s : `${fallbackPrefix}_${Date.now()}`;
}

export const stage26Api = {
  async exportSocietyBackup(payload: {
    categories: BackupCategoryId[];
    format: BackupFormat;
    includePrivateContacts: boolean;
    notes?: string;
  }): Promise<{ bundle: BackupBundle; record: BackupRecord }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'continuity.backup',
      'Institutional backup export requires continuity.backup or Super Admin permission.',
    );

    const uniqueCategories = Array.from(new Set(payload.categories));
    if (uniqueCategories.length === 0) {
      throw new Error('Select at least one backup category before exporting.');
    }

    if (
      payload.includePrivateContacts &&
      callerCtx.role !== 'super_admin' &&
      !callerCtx.permissions['member_directory.manage']
    ) {
      throw new Error(
        'Exporting private member contact subcollections requires member_directory.manage alongside continuity.backup.',
      );
    }

    const selectedDefs = BACKUP_CATEGORY_CATALOG.filter((c) => uniqueCategories.includes(c.id));
    if (uniqueCategories.includes('credentials_recognition') && (callerCtx.role !== 'super_admin' || !user.emailVerified)) {
      throw new Error('Exporting the credentials and correspondence category requires an active, email-verified Super Admin.');
    }
    const data: Record<string, Array<Record<string, unknown>>> = {};
    const recordCounts: Record<string, number> = {};
    const includedCollections: string[] = [];
    const excludedData: string[] = [
      'Firebase Auth passwords, tokens, and service account credentials (never exported)',
      'system_settings/bootstrap & system_settings/succession custody secrets',
      'event_entry_links & anonymous judge score identity mappings',
      'meeting_qr_challenges (active QR check-in challenge tokens)',
      'meeting_rsvps.absenceReason (confidential member absence explanations)',
      'personal_reminders (private member-only reminders)',
      'Binary Firebase Storage files (only media_assets metadata & URLs/paths are exported)',
    ];

    if (!payload.includePrivateContacts) {
      excludedData.push('members/{uid}/private/* contact numbers (not requested)');
    }

    for (const def of selectedDefs) {
      for (const col of def.collections) {
        if (data[col]) continue;
        const isLetter = col === COLLECTIONS.OFFICIAL_LETTERS || col === COLLECTIONS.OFFICIAL_LETTER_VERSIONS;
        const rows = await fetchCollectionPaginated(col, 200,
          isLetter ? [where('confidentialityLevel', '==', 'recipient_and_officers')] : []);
        const allowPrivatePhone = Boolean(payload.includePrivateContacts && col === COLLECTIONS.MEMBERS);
        const eligible = isLetter ? rows.filter(({ data }) =>
          isOfficialLetterAllowedInStandardBackup(data as Pick<OfficialLetterRecord, 'confidentialityLevel' | 'letterType'>)) : rows;
        let sanitized = eligible.map((r) => ({
          id: r.id,
          ...sanitizeRecordForExport(r.data, { allowPrivatePhone }),
        }));

        if (col === COLLECTIONS.MEMBERS && payload.includePrivateContacts) {
          const privMap = await fetchMemberPrivateContactMap(rows.map((r) => r.id));
          sanitized = sanitized.map((m) => {
            const priv = privMap[String(m.id)]?.contact as Record<string, unknown> | undefined;
            if (priv && priv.phone) {
              return { ...m, privatePhone: String(priv.phone) };
            }
            return m;
          });
          includedCollections.push('members/{uid}/private/contact');
        }

        data[col] = sanitized;
        recordCounts[col] = sanitized.length;
        includedCollections.push(col);
      }
    }
    if (uniqueCategories.includes('credentials_recognition')) {
      excludedData.push('Officers-only and executive-only correspondence, including immutable snapshots');
    }

    const now = new Date().toISOString();
    const backupId = `bkp_${Date.now()}`;
    const checksumSha256 = await computePayloadChecksumSha256(data);
    const totalRecords = Object.values(recordCounts).reduce((sum, count) => sum + count, 0);
    const { projectId } = getFirebaseWebConfig();

    const bundle: BackupBundle = {
      manifest: {
        backupId,
        backupSchemaVersion: BACKUP_SCHEMA_VERSION,
        projectId: projectId || 'sampriti',
        societyId: 'sampriti',
        exportedAt: now,
        exportedByUid: user.uid,
        exportedByEmail: user.email || '',
        format: payload.format,
        categories: uniqueCategories,
        includePrivateContacts: Boolean(payload.includePrivateContacts),
        includedCollections,
        excludedData,
        recordCounts,
        totalRecords,
        checksumSha256,
        scopeDisclaimer:
          'Application data export only. Media entries export metadata & Storage paths rather than binary files. Use Firebase Admin CLI / automated Firestore exports for full infrastructure disaster recovery.',
      },
      data,
    };

    const record: BackupRecord = {
      id: backupId,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      format: payload.format,
      categories: uniqueCategories,
      includePrivateContacts: Boolean(payload.includePrivateContacts),
      includedCollections,
      excludedData,
      recordCounts,
      totalRecords,
      checksumSha256,
      createdByUid: user.uid,
      createdByEmail: user.email || '',
      createdAt: now,
      ...(payload.notes?.trim() ? { notes: payload.notes.trim().slice(0, 300) } : {}),
    };

    await setDoc(doc(db, COLLECTIONS.BACKUP_RECORDS, backupId), record);

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'continuity.backup_exported',
      targetType: 'backup',
      targetId: backupId,
      details: {
        format: payload.format,
        totalRecords,
        categories: uniqueCategories,
        includePrivateContacts: Boolean(payload.includePrivateContacts),
        checksumSha256,
      },
    });

    return { bundle, record };
  },

  async executeNonDestructiveRecovery(payload: {
    rawJson: string;
    liveState: {
      draftConfig?: DraftPortalConfiguration | null;
      websiteDraft?: WebsiteDraftConfig | null;
      workflowTemplates?: WorkflowTemplate[];
      websitePages?: WebsitePage[];
    };
    simulateFailureAfterFirstTarget?: boolean;
  }): Promise<RecoveryLogEntry> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'continuity.recovery',
      'Configuration recovery requires continuity.recovery or Super Admin permission.',
    );

    const { bundle, preview } = await parseAndValidateBackupBundle(payload.rawJson, payload.liveState);
    if (!preview.valid || !bundle) {
      throw new Error(preview.errors[0] || 'Backup file failed validation and cannot be restored.');
    }
    if (preview.restorableItems.length === 0) {
      throw new Error(
        'Backup contains no safe non-destructive draft targets to restore. Historical, ledger, and custody collections are protected.',
      );
    }

    const now = new Date().toISOString();
    const logId = `rec_${Date.now()}`;
    const skippedTargets = preview.protectedSkippedItems.map((s) => `${s.collection} (${s.count})`);

    await setDoc(doc(db, COLLECTIONS.RECOVERY_LOGS, logId), {
      id: logId,
      backupId: bundle.manifest.backupId,
      backupSchemaVersion: bundle.manifest.backupSchemaVersion,
      backupChecksumSha256: bundle.manifest.checksumSha256,
      status: 'in_progress',
      restoredTargets: [],
      skippedTargets,
      conflictsCount: preview.conflicts.length,
      actorUid: user.uid,
      actorEmail: user.email || '',
      startedAt: now,
    });

    const restoredTargets: string[] = [];
    try {
      for (let i = 0; i < preview.restorableItems.length; i += 1) {
        const item = preview.restorableItems[i];
        if (payload.simulateFailureAfterFirstTarget && i >= 1) {
          throw new Error('Recovery interrupted cleanly during multi-target restoration.');
        }

        const rows = bundle.data[item.collection] || [];
        const match = rows.find((r) => String(r.id || '') === item.docId) || rows[0];
        if (!match) continue;

        if (item.collection === COLLECTIONS.CONFIG_DRAFTS) {
          const clean = sanitizeRecordForExport(match);
          delete clean.id;
          await setDoc(
            doc(db, COLLECTIONS.CONFIG_DRAFTS, 'sampriti'),
            {
              ...clean,
              societyId: 'sampriti',
              lastEditedByUid: user.uid,
              lastEditedByName: user.displayName || user.email || 'Recovery Operator',
              lastEditedAt: new Date().toISOString(),
            },
            { merge: true },
          );
          restoredTargets.push(`config_drafts/sampriti`);
        } else if (item.collection === COLLECTIONS.WEBSITE_DRAFTS) {
          const clean = sanitizeRecordForExport(match);
          await setDoc(
            doc(db, COLLECTIONS.WEBSITE_DRAFTS, 'sampriti'),
            {
              ...clean,
              id: 'sampriti',
              schemaVersion: 1,
              publicFeeds: {
                ...(typeof clean.publicFeeds === 'object' && clean.publicFeeds ? clean.publicFeeds : {}),
                publicRegistrationEnabled: false,
              },
              lastEditedByUid: user.uid,
              lastEditedByName: user.displayName || user.email || 'Recovery Operator',
              lastEditedAt: new Date().toISOString(),
            },
            { merge: true },
          );
          restoredTargets.push(`website_drafts/sampriti`);
        } else if (item.collection === COLLECTIONS.WEBSITE_PAGES) {
          const clean = sanitizeRecordForExport(match);
          const existingSnap = await getDoc(doc(db, COLLECTIONS.WEBSITE_PAGES, item.docId));
          if (existingSnap.exists() && existingSnap.data().status === 'archived') {
            continue;
          }
          const prevRev = existingSnap.exists() ? Number(existingSnap.data().draftRevision || 0) : 0;
          await setDoc(
            doc(db, COLLECTIONS.WEBSITE_PAGES, item.docId),
            {
              ...clean,
              id: item.docId,
              schemaVersion: 1,
              draftRevision: prevRev + 1,
              lastEditedByUid: user.uid,
              lastEditedByName: user.displayName || user.email || 'Recovery Operator',
              lastEditedAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            { merge: true },
          );
          restoredTargets.push(`website_pages/${item.docId}`);
        } else if (item.collection === COLLECTIONS.WORKFLOW_TEMPLATES) {
          const clean = sanitizeRecordForExport(match);
          const existingSnap = await getDoc(doc(db, COLLECTIONS.WORKFLOW_TEMPLATES, item.docId));
          if (existingSnap.exists() && existingSnap.data().status === 'archived') {
            continue;
          }
          // Restore ONLY draftFields/name/description cleanly; never escalate status or mutate archived workflows
          const existingStatus = existingSnap.exists() ? String(existingSnap.data().status || 'draft') : 'draft';
          await setDoc(
            doc(db, COLLECTIONS.WORKFLOW_TEMPLATES, item.docId),
            {
              ...clean,
              id: item.docId,
              status: existingStatus === 'published' ? 'published' : 'draft',
              updatedByUid: user.uid,
              updatedAt: new Date().toISOString(),
            },
            { merge: true },
          );
          restoredTargets.push(`workflow_templates/${item.docId}`);
        }
      }

      const completedAt = new Date().toISOString();
      await updateDoc(doc(db, COLLECTIONS.RECOVERY_LOGS, logId), {
        status: 'completed',
        restoredTargets,
        completedAt,
      });

      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'continuity.recovery_executed',
        targetType: 'recovery',
        targetId: logId,
        details: {
          backupId: bundle.manifest.backupId,
          restoredCount: restoredTargets.length,
          restoredTargets,
        },
      });

      return {
        id: logId,
        backupId: bundle.manifest.backupId,
        backupSchemaVersion: bundle.manifest.backupSchemaVersion,
        backupChecksumSha256: bundle.manifest.checksumSha256,
        status: 'completed',
        restoredTargets,
        skippedTargets,
        conflictsCount: preview.conflicts.length,
        actorUid: user.uid,
        actorEmail: user.email || '',
        startedAt: now,
        completedAt,
      };
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Recovery execution failed.';
      await updateDoc(doc(db, COLLECTIONS.RECOVERY_LOGS, logId), {
        status: 'aborted',
        restoredTargets,
        completedAt: new Date().toISOString(),
        errorMessage: errMsg,
      }).catch(() => {});

      await writeAudit({
        actorUid: user.uid,
        actorEmail: user.email,
        actorRole: callerCtx.role,
        action: 'continuity.recovery_aborted',
        targetType: 'recovery',
        targetId: logId,
        details: {
          backupId: bundle.manifest.backupId,
          restoredTargets,
          errorMessage: errMsg,
        },
      });

      throw new Error(
        `Recovery interrupted safely (${restoredTargets.length} target(s) updated before interruption): ${errMsg}`,
      );
    }
  },

  async saveHandoverRecord(payload: {
    id?: string;
    sessionId: string;
    sessionLabel: string;
    incomingUid?: string;
    incomingEmail?: string;
    checklist: HandoverChecklistItem[];
    verifiedBackupId?: string;
    verifiedBackupAt?: string;
    assetRegisterReviewedAt?: string;
    websiteReviewedAt?: string;
    rolloverCompleted?: boolean;
    successionCompleted?: boolean;
    notes?: string;
    markCompleted?: boolean;
  }): Promise<{ id: string; status: 'in_progress' | 'completed' }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'continuity.recovery',
      'Handover records require Super Admin authority.',
    );
    if (callerCtx.role !== 'super_admin') {
      throw new Error('Only the active Super Admin may create or complete annual handover records.');
    }

    const handoverId = cleanId(payload.id || `handover_${payload.sessionId}`, 'handover');
    const existingSnap = await getDoc(doc(db, COLLECTIONS.HANDOVER_RECORDS, handoverId));
    if (existingSnap.exists() && existingSnap.data().status === 'completed') {
      throw new Error('Completed annual handover records are immutable and cannot be modified.');
    }

    const now = new Date().toISOString();
    const status: 'in_progress' | 'completed' = payload.markCompleted ? 'completed' : 'in_progress';
    if (status === 'completed') {
      const incomplete = payload.checklist.filter((item) => !item.completed);
      if (incomplete.length > 0 && !payload.verifiedBackupId) {
        throw new Error('Verify a recent backup and complete required checklist steps before closing handover.');
      }
    }

    const docData: HandoverRecord = {
      id: handoverId,
      sessionId: payload.sessionId,
      sessionLabel: payload.sessionLabel,
      outgoingUid: existingSnap.exists() ? String(existingSnap.data().outgoingUid) : user.uid,
      outgoingEmail: existingSnap.exists() ? String(existingSnap.data().outgoingEmail || user.email || '') : (user.email || ''),
      ...(payload.incomingUid ? { incomingUid: payload.incomingUid } : {}),
      ...(payload.incomingEmail ? { incomingEmail: payload.incomingEmail } : {}),
      status,
      checklist: payload.checklist,
      ...(payload.verifiedBackupId ? { verifiedBackupId: payload.verifiedBackupId } : {}),
      ...(payload.verifiedBackupAt ? { verifiedBackupAt: payload.verifiedBackupAt } : {}),
      ...(payload.assetRegisterReviewedAt ? { assetRegisterReviewedAt: payload.assetRegisterReviewedAt } : {}),
      ...(payload.websiteReviewedAt ? { websiteReviewedAt: payload.websiteReviewedAt } : {}),
      rolloverCompleted: Boolean(payload.rolloverCompleted),
      successionCompleted: Boolean(payload.successionCompleted),
      ...(payload.notes?.trim() ? { notes: payload.notes.trim().slice(0, 800) } : {}),
      createdAt: existingSnap.exists() ? String(existingSnap.data().createdAt || now) : now,
      updatedAt: now,
      ...(status === 'completed' ? { completedAt: now, completedByUid: user.uid } : {}),
    };

    await setDoc(doc(db, COLLECTIONS.HANDOVER_RECORDS, handoverId), docData);

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: status === 'completed' ? 'continuity.handover_completed' : 'continuity.handover_saved',
      targetType: 'handover',
      targetId: handoverId,
      details: { sessionId: payload.sessionId, status },
    });

    return { id: handoverId, status };
  },

  async saveInstitutionalAsset(payload: {
    id?: string;
    category: InstitutionalAssetCategory;
    name: string;
    identifier: string;
    provider: string;
    authorityScope:
      | 'app_super_admin'
      | 'firebase_iam_owner'
      | 'domain_registrar_owner'
      | 'git_repo_owner'
      | 'institutional_official';
    ownerOrCustodian: string;
    contactEmail?: string;
    renewalCycle?: string;
    nextRenewalDate?: string;
    maintenanceUrl?: string;
    maintenanceNotes: string;
  }): Promise<{ assetId: string }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'continuity.assets',
      'Updating the Institutional Asset Register requires continuity.assets or Super Admin permission.',
    );

    const validation = validateInstitutionalAssetInput(payload);
    if (!validation.valid) {
      throw new Error(validation.errors[0]);
    }

    const assetId = cleanId(payload.id || `asset_${payload.category}_${payload.name}`, 'asset');
    const existing = await getDoc(doc(db, COLLECTIONS.INSTITUTIONAL_ASSETS, assetId));
    const now = new Date().toISOString();

    await setDoc(doc(db, COLLECTIONS.INSTITUTIONAL_ASSETS, assetId), {
      id: assetId,
      category: payload.category,
      name: payload.name.trim().slice(0, 120),
      identifier: payload.identifier.trim().slice(0, 200),
      provider: payload.provider.trim().slice(0, 120),
      authorityScope: payload.authorityScope,
      ownerOrCustodian: payload.ownerOrCustodian.trim().slice(0, 120),
      ...(payload.contactEmail?.trim() ? { contactEmail: payload.contactEmail.trim().slice(0, 120) } : {}),
      ...(payload.renewalCycle?.trim() ? { renewalCycle: payload.renewalCycle.trim().slice(0, 60) } : {}),
      ...(payload.nextRenewalDate?.trim() ? { nextRenewalDate: payload.nextRenewalDate.trim().slice(0, 40) } : {}),
      ...(payload.maintenanceUrl?.trim() ? { maintenanceUrl: payload.maintenanceUrl.trim().slice(0, 250) } : {}),
      maintenanceNotes: payload.maintenanceNotes.trim().slice(0, 800),
      createdByUid: existing.exists() ? String(existing.data().createdByUid || user.uid) : user.uid,
      updatedByUid: user.uid,
      createdAt: existing.exists() ? String(existing.data().createdAt || now) : now,
      updatedAt: now,
    });

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'continuity.asset_updated',
      targetType: 'asset',
      targetId: assetId,
      details: { name: payload.name.trim(), category: payload.category },
    });

    return { assetId };
  },

  async deleteInstitutionalAsset(assetId: string): Promise<{ deleted: boolean }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await assertCallerPermissionSpark(
      user.uid,
      'continuity.assets',
      'Super Admin authority is required to remove Institutional Asset Register entries.',
    );
    if (callerCtx.role !== 'super_admin') {
      throw new Error('Only a Super Admin can delete Institutional Asset Register entries.');
    }

    await deleteDoc(doc(db, COLLECTIONS.INSTITUTIONAL_ASSETS, assetId));
    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'continuity.asset_deleted',
      targetType: 'asset',
      targetId: assetId,
      details: { name: assetId },
    });
    return { deleted: true };
  },

  async executeInstitutionalExport(payload: {
    mode: InstitutionalExportModeId;
    gitRepositoryRef?: string;
    publishedManifest: WebsitePublishedManifest | null;
    latestRelease: WebsiteRelease | null;
    publications: SocietyPublication[];
    boards: EditorialBoard[];
    mediaAssets: MediaAsset[];
    publicEvents: PublicEventProjection[];
    publicAnnouncements: PublicAnnouncementProjection[];
    publicAchievements: PublicAchievementProjection[];
    publicResults: PublicCompetitionResultProjection[];
    latestBackupRecord?: BackupRecord | null;
    assetRecords?: InstitutionalAssetRecord[];
  }): Promise<{
    manifest: InstitutionalExportManifest;
    files: Array<{ filename: string; content: string; mimeType: string }>;
  }> {
    const user = getCallerIdentity();
    const { db } = getFirebaseClient();
    const callerCtx = await getCallerAuthContextSpark(user.uid);
    if (callerCtx.role !== 'super_admin' || !user.emailVerified) {
      throw new Error(
        'Institutional Export Centre is restricted strictly to an active, email-verified Super Admin account.',
      );
    }

    if (payload.mode === 'public_website_with_cms' || payload.mode === 'portal_cms_source') {
      throw new Error(
        'Source code tarball packaging is unavailable in browser Spark mode and requires a trusted Git/CI runner.',
      );
    }

    const repoAsset = (payload.assetRecords || []).find((a) => a.category === 'git_repository');
    const gitRef = payload.gitRepositoryRef?.trim() || repoAsset?.identifier || 'Institutional Git Repository';
    const exportId = `exp_${Date.now()}`;
    const files: Array<{ filename: string; content: string; mimeType: string }> = [];
    let checksumSha256 = '';
    let fileInventory: InstitutionalExportManifest['fileInventory'] = [];
    let availabilityStatus: InstitutionalExportManifest['availabilityStatus'] = 'implemented_client_export';

    if (payload.mode === 'standalone_static_snapshot') {
      const snap = await compileStandaloneStaticWebsiteSnapshot({
        publishedManifest: payload.publishedManifest,
        latestRelease: payload.latestRelease,
        publications: payload.publications,
        boards: payload.boards,
        mediaAssets: payload.mediaAssets,
        publicEvents: payload.publicEvents,
        publicAnnouncements: payload.publicAnnouncements,
        publicAchievements: payload.publicAchievements,
        publicResults: payload.publicResults,
        gitRepositoryRef: gitRef,
      });
      checksumSha256 = snap.checksumSha256;
      const stamp = new Date().toISOString().slice(0, 10);
      files.push(
        { filename: `sampriti-static-site-${stamp}.html`, content: snap.html, mimeType: 'text/html;charset=utf-8' },
        { filename: `sampriti-published-cms-${stamp}.json`, content: snap.jsonPayload, mimeType: 'application/json;charset=utf-8' },
      );
      fileInventory = [
        { path: `sampriti-static-site-${stamp}.html`, category: 'offline_static_html', included: true, note: `${snap.publishedPagesCount} published page(s)` },
        { path: `sampriti-published-cms-${stamp}.json`, category: 'published_cms_json', included: true, note: `${snap.publishedPublicationsCount} pubs, ${snap.publishedBoardsCount} boards` },
        { path: 'website_drafts & members/private/*', category: 'restricted_omitted', included: false, note: 'Drafts & private member data excluded' },
      ];
    } else if (payload.mode === 'available_media_files') {
      const mediaRes = await buildPublishedMediaInventoryExport({
        mediaAssets: payload.mediaAssets,
        publications: payload.publications,
      });
      checksumSha256 = mediaRes.checksumSha256;
      const stamp = new Date().toISOString().slice(0, 10);
      files.push({
        filename: `sampriti-published-media-index-${stamp}.json`,
        content: JSON.stringify({
          provenance: PORTAL_PROVENANCE_REF,
          checksumSha256,
          checksumScopeNote: 'Integrity check only — not proof of cryptographic authenticity.',
          excludedDraftMediaCount: mediaRes.excludedDraftCount,
          publishedMediaAssets: mediaRes.inventory,
        }, null, 2),
        mimeType: 'application/json;charset=utf-8',
      });
      fileInventory = [
        { path: `sampriti-published-media-index-${stamp}.json`, category: 'published_media_metadata', included: true, note: `${mediaRes.inventory.length} public media/PDF item(s)` },
        { path: '/cms_media/draft/*', category: 'draft_media', included: false, note: `${mediaRes.excludedDraftCount} unpublished draft/archived asset(s) excluded` },
      ];
    } else if (payload.mode === 'complete_recovery_package') {
      availabilityStatus = 'partial_client_plus_trusted_runner';
      const snap = await compileStandaloneStaticWebsiteSnapshot({
        publishedManifest: payload.publishedManifest,
        latestRelease: payload.latestRelease,
        publications: payload.publications,
        boards: payload.boards,
        mediaAssets: payload.mediaAssets,
        publicEvents: payload.publicEvents,
        publicAnnouncements: payload.publicAnnouncements,
        publicAchievements: payload.publicAchievements,
        publicResults: payload.publicResults,
        gitRepositoryRef: gitRef,
      });
      const mediaRes = await buildPublishedMediaInventoryExport({
        mediaAssets: payload.mediaAssets,
        publications: payload.publications,
      });
      const stamp = new Date().toISOString().slice(0, 10);
      const manifestBundle = {
        packageType: 'PARTIAL_CLIENT_RECOVERY_INDEX_ONLY',
        disclaimer: 'Client browser package omits authoritative Git source tarballs, Firebase Auth credentials, and binary Cloud Storage files. Combine with Git repository tag + gcloud/gsutil DR procedures.',
        provenance: PORTAL_PROVENANCE_REF,
        gitRepositoryRef: gitRef,
        dependencyManifest: PORTAL_DEPENDENCY_MANIFEST,
        latestDatabaseBackupManifest: payload.latestBackupRecord || null,
        publishedCmsReleaseId: snap.releaseId,
        publishedCmsReleaseNumber: snap.releaseNumber,
        staticSnapshotSha256: snap.checksumSha256,
        mediaIndexSha256: mediaRes.checksumSha256,
        publishedMediaInventory: mediaRes.inventory,
      };
      checksumSha256 = await computePayloadChecksumSha256({ recoveryIndex: [manifestBundle as unknown as Record<string, unknown>] });
      files.push(
        { filename: `sampriti-partial-recovery-index-${stamp}.json`, content: JSON.stringify(manifestBundle, null, 2), mimeType: 'application/json;charset=utf-8' },
        { filename: `sampriti-static-site-${stamp}.html`, content: snap.html, mimeType: 'text/html;charset=utf-8' },
      );
      fileInventory = [
        { path: `sampriti-partial-recovery-index-${stamp}.json`, category: 'continuity_index', included: true },
        { path: `sampriti-static-site-${stamp}.html`, category: 'offline_static_html', included: true },
        { path: 'git_source_tarball & storage_binaries', category: 'trusted_runner_required', included: false, note: 'Retrieve via Git tag + CLI' },
      ];
    }

    const manifest = buildClientExportManifestRecord({
      id: exportId,
      mode: payload.mode,
      availabilityStatus,
      gitRepositoryRef: gitRef,
      cmsReleaseId: payload.latestRelease?.id || payload.publishedManifest?.currentReleaseId,
      cmsReleaseNumber: payload.latestRelease?.releaseNumber || payload.publishedManifest?.currentReleaseNumber,
      checksumSha256,
      fileInventory,
      exportedByUid: user.uid,
      exportedByEmail: user.email || '',
    });

    await setDoc(doc(db, COLLECTIONS.EXPORT_MANIFESTS, exportId), manifest);

    await writeAudit({
      actorUid: user.uid,
      actorEmail: user.email,
      actorRole: callerCtx.role,
      action: 'continuity.institutional_export',
      targetType: 'continuity',
      targetId: exportId,
      details: { mode: payload.mode, availabilityStatus, checksumSha256 },
    });

    return { manifest, files };
  },
};
