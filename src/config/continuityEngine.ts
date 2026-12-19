import { COLLECTIONS } from '@/services/db/collections';
import { validateWebsiteForPublish } from '@/config/websiteEngine';
import { FIREBASE_DATABASE_ID, STORAGE_UPLOADS_ENABLED, USE_CLOUD_FUNCTIONS, USE_FIREBASE_EMULATORS, getFirebaseWebConfig } from '@/config/firebase.config';
import type {
  AcademicSession,
  ActiveSessionPointer,
  BackupBundle,
  BackupCategoryId,
  BackupRecord,
  BootstrapConfigInfo,
  DraftPortalConfiguration,
  EnrollmentRequest,
  HandoverChecklistItem,
  HandoverRecord,
  InstitutionalAssetCategory,
  InstitutionalAssetRecord,
  InstitutionalHealthCheck,
  InstitutionalHealthReport,
  MediaAsset,
  MemberProfile,
  PublishedPortalConfiguration,
  RecoveryConflict,
  RecoveryPreview,
  SuperAdminSuccessionRecord,
  WebsiteDraftConfig,
  WebsitePage,
  WebsitePublishedManifest,
  WorkflowTemplate,
} from '@/types/domain';

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupCategoryDefinition {
  id: BackupCategoryId;
  label: string;
  description: string;
  collections: string[];
  containsMetadataOnly?: boolean;
}

export const BACKUP_CATEGORY_CATALOG: BackupCategoryDefinition[] = [
  {
    id: 'config_branding',
    label: 'Society Configuration & Branding',
    description: 'Published settings, configuration drafts, and version snapshots (branding, navigation, credit policies).',
    collections: [COLLECTIONS.CONFIG_PUBLISHED, COLLECTIONS.CONFIG_DRAFTS, COLLECTIONS.CONFIG_VERSIONS],
  },
  {
    id: 'members_roles',
    label: 'Members, Custom Roles & Invites',
    description: 'Member directory profiles, custom role definitions, and pending invitation metadata (private phones excluded unless opted in).',
    collections: [COLLECTIONS.MEMBERS, COLLECTIONS.ROLE_DEFINITIONS, COLLECTIONS.MEMBER_INVITES],
  },
  {
    id: 'academic_sessions',
    label: 'Academic Sessions & Historical Archives',
    description: 'Session terms, archived snapshots, office-bearer snapshots, and active session metadata.',
    collections: [COLLECTIONS.ACADEMIC_SESSIONS],
  },
  {
    id: 'events_competitions',
    label: 'Events, Competitions, Rubrics & Results',
    description: 'Events, public projections, templates, judging rubrics/versions, and competition results.',
    collections: [
      COLLECTIONS.EVENTS,
      COLLECTIONS.PUBLIC_EVENTS,
      COLLECTIONS.EVENT_TEMPLATES,
      COLLECTIONS.JUDGING_RUBRICS,
      COLLECTIONS.RUBRIC_VERSIONS,
      COLLECTIONS.COMPETITION_RESULTS,
      COLLECTIONS.PUBLIC_RESULTS,
    ],
  },
  {
    id: 'tasks_workflows',
    label: 'Tasks, Submissions & Workflows',
    description: 'Society tasks, member submissions, teams, and versioned workflow templates.',
    collections: [COLLECTIONS.TASKS, COLLECTIONS.TASK_SUBMISSIONS, COLLECTIONS.TEAMS, COLLECTIONS.WORKFLOW_TEMPLATES, COLLECTIONS.WORKFLOW_VERSIONS],
  },
  {
    id: 'projects_planning',
    label: 'Projects, Milestones, Templates & Updates',
    description: 'Multi-team projects, milestones, reusable project templates, and authorized project discussions/updates.',
    collections: [COLLECTIONS.PROJECTS, COLLECTIONS.PROJECT_MILESTONES, COLLECTIONS.PROJECT_TEMPLATES, COLLECTIONS.PROJECT_UPDATES],
  },
  {
    id: 'meetings_governance',
    label: 'Meetings, Attendance, Minutes & Rooms',
    description: 'Meetings, agendas, verified attendance, Minutes & immutable versions, resolutions, action items, room bookings, and room registers (excludes active QR challenges and confidential RSVP absence notes).',
    collections: [
      COLLECTIONS.MEETINGS,
      COLLECTIONS.MEETING_ATTENDANCE,
      COLLECTIONS.MEETING_MINUTES,
      COLLECTIONS.MEETING_MINUTES_VERSIONS,
      COLLECTIONS.MEETING_RESOLUTIONS,
      COLLECTIONS.MEETING_ACTION_ITEMS,
      COLLECTIONS.ROOM_BOOKINGS,
      COLLECTIONS.ROOM_USAGE_REGISTERS,
    ],
  },
  {
    id: 'calendar_communications',
    label: 'Calendar Events, Announcements & Acknowledgements',
    description: 'Authorized society calendar events, announcements, and announcement acknowledgements (excludes private personal reminders).',
    collections: [COLLECTIONS.CALENDAR_EVENTS, COLLECTIONS.ANNOUNCEMENTS, COLLECTIONS.ANNOUNCEMENT_ACKNOWLEDGEMENTS],
  },
  {
    id: 'contributions_reports',
    label: 'Contribution Claims, Reports & Templates',
    description: 'Contribution claims, approved history, institutional report drafts, immutable report snapshots, and reusable templates (strips confidential evidence links & private reviewer notes).',
    collections: [
      COLLECTIONS.CONTRIBUTION_CLAIMS,
      COLLECTIONS.INSTITUTIONAL_REPORTS,
      COLLECTIONS.INSTITUTIONAL_REPORT_VERSIONS,
      COLLECTIONS.REPORT_TEMPLATES,
    ],
  },
  {
    id: 'forms_registrations',
    label: 'Forms & Permitted Registrations',
    description: 'Dynamic form schemas, immutable form versions, recorded responses, and permitted event registrations (excludes blind entry UID links).',
    collections: [COLLECTIONS.FORM_DEFINITIONS, COLLECTIONS.FORM_VERSIONS, COLLECTIONS.FORM_RESPONSES, COLLECTIONS.EVENT_REGISTRATIONS],
  },
  {
    id: 'credits_achievements',
    label: 'Credit Transactions & Achievements',
    description: 'Immutable credit ledger entries and member achievement badges.',
    collections: [COLLECTIONS.CREDIT_TRANSACTIONS],
  },
  {
    id: 'website_content',
    label: 'Website Pages, Drafts & Releases',
    description: 'Website builder pages, immutable page versions, draft config, published manifest, releases, and curated announcements/achievements.',
    collections: [
      COLLECTIONS.WEBSITE_PAGES,
      COLLECTIONS.WEBSITE_PAGE_VERSIONS,
      COLLECTIONS.WEBSITE_DRAFTS,
      COLLECTIONS.WEBSITE_PUBLISHED,
      COLLECTIONS.WEBSITE_RELEASES,
      COLLECTIONS.PUBLIC_ANNOUNCEMENTS,
      COLLECTIONS.PUBLIC_ACHIEVEMENTS,
    ],
  },
  {
    id: 'publications_boards',
    label: 'Publications & Editorial Boards',
    description: 'College magazines, journal issues, newsletters, research articles, and session-pinned editorial boards.',
    collections: [COLLECTIONS.PUBLICATIONS, COLLECTIONS.EDITORIAL_BOARDS],
  },
  {
    id: 'media_metadata',
    label: 'Media Metadata & Asset References',
    description: 'Media library titles, captions, alt text, usage references, and Storage paths/URLs (metadata only — binary files are NOT bundled).',
    collections: [COLLECTIONS.MEDIA_ASSETS],
    containsMetadataOnly: true,
  },
  {
    id: 'credentials_recognition',
    label: 'Certificates, Recognition, Official Letters & Templates',
    description: 'Templates, certificates, recognition, recipient-visible correspondence, immutable snapshots and reference counters. Restricted letter classes and verification indexes are excluded. An active, email-verified Super Admin is required.',
    collections: [
      COLLECTIONS.CERTIFICATE_TEMPLATES,
      COLLECTIONS.CERTIFICATE_TEMPLATE_VERSIONS,
      COLLECTIONS.CERTIFICATE_COUNTERS,
      COLLECTIONS.CERTIFICATE_DEDUPE,
      COLLECTIONS.CERTIFICATE_BATCHES,
      COLLECTIONS.CERTIFICATES,
      COLLECTIONS.CERTIFICATE_VERSIONS,
      COLLECTIONS.RECOGNITION_RECORDS,
      COLLECTIONS.OFFICIAL_LETTERS,
      COLLECTIONS.OFFICIAL_LETTER_VERSIONS,
      COLLECTIONS.CREDENTIAL_CORRECTION_REQUESTS,
    ],
  },
];

const SECRET_FIELD_NAMES = new Set([
  'password',
  'passwords',
  'secret',
  'secrets',
  'apikey',
  'apisecret',
  'privatekey',
  'recoverycode',
  'recoverycodes',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'serviceaccountkey',
  'fcmtoken',
  'token',
]);

const SECRET_VALUE_PATTERN =
  /(-----BEGIN[\s\S]*PRIVATE KEY-----|AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]+|password\s*[:=]|recovery\s*code\s*[:=]|secret\s*key\s*[:=])/i;

export function sanitizeRecordForExport(
  record: Record<string, unknown>,
  options: { allowPrivatePhone?: boolean } = {},
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    const keyLower = k.toLowerCase();
    if (SECRET_FIELD_NAMES.has(keyLower)) continue;
    if (keyLower === 'phone' && !options.allowPrivatePhone) continue;
    if (
      keyLower === 'uploadkey' ||
      keyLower === 'deviceids' ||
      keyLower === 'absencereason' ||
      keyLower === 'reviewerinternalnote' ||
      keyLower === 'internalcommitteenote' ||
      keyLower === 'recipientemaillower' ||
      keyLower === 'handwrittensignatureurl' ||
      keyLower === 'signaturedatauri' ||
      keyLower === 'signatureimage' ||
      keyLower === 'verificationsecret' ||
      keyLower === 'lastletterid' ||
      keyLower === 'evidencelinks'
    ) continue;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeRecordForExport(v as Record<string, unknown>, options);
    } else if (Array.isArray(v)) {
      out[k] = v.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? sanitizeRecordForExport(item as Record<string, unknown>, options)
          : item,
      );
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => canonicalStringify(v)).join(',')}]`;
  }
  const keys = Object.keys(value as Record<string, unknown>).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify((value as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}

export async function computePayloadChecksumSha256(data: Record<string, Array<Record<string, unknown>>>): Promise<string> {
  const canonical = canonicalStringify(data);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function escapeCsvCell(value: unknown): string {
  const raw =
    value === undefined || value === null
      ? ''
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function generateCsvFromRecords(
  rows: Array<Record<string, unknown>>,
  preferredColumns?: string[],
): string {
  if (rows.length === 0) {
    return preferredColumns && preferredColumns.length > 0 ? preferredColumns.join(',') : 'id';
  }
  const keySet = new Set<string>(preferredColumns || []);
  for (const row of rows) {
    Object.keys(row).forEach((k) => keySet.add(k));
  }
  const cols = Array.from(keySet);
  const lines = [cols.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(cols.map((c) => escapeCsvCell(row[c])).join(','));
  }
  return lines.join('\r\n');
}

export async function parseAndValidateBackupBundle(
  rawJson: string,
  liveState?: {
    draftConfig?: DraftPortalConfiguration | null;
    websiteDraft?: WebsiteDraftConfig | null;
    workflowTemplates?: WorkflowTemplate[];
    websitePages?: WebsitePage[];
  },
): Promise<{ bundle: BackupBundle | null; preview: RecoveryPreview }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      bundle: null,
      preview: {
        valid: false,
        errors: ['The selected file is not valid JSON.'],
        warnings: [],
        compatibilityIssues: [],
        checksumVerified: false,
        schemaVersion: 0,
        restorableItems: [],
        protectedSkippedItems: [],
        conflicts: [],
      },
    };
  }

  if (!parsed || typeof parsed !== 'object' || !('manifest' in parsed) || !('data' in parsed)) {
    return {
      bundle: null,
      preview: {
        valid: false,
        errors: ['Missing required "manifest" or "data" structure in backup file.'],
        warnings: [],
        compatibilityIssues: [],
        checksumVerified: false,
        schemaVersion: 0,
        restorableItems: [],
        protectedSkippedItems: [],
        conflicts: [],
      },
    };
  }

  const candidate = parsed as BackupBundle;
  const manifest = candidate.manifest;
  const data = candidate.data;
  const errors: string[] = [];
  const warnings: string[] = [];
  const compatibilityIssues: string[] = [];

  if (!manifest || typeof manifest !== 'object') {
    errors.push('Invalid backup manifest object.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    errors.push('Invalid backup data map.');
  }

  const schemaVersion = Number(manifest?.backupSchemaVersion || 0);
  if (schemaVersion !== BACKUP_SCHEMA_VERSION) {
    compatibilityIssues.push(
      `Unsupported backup schema version v${schemaVersion}. This portal supports schema v${BACKUP_SCHEMA_VERSION}.`,
    );
    errors.push(
      `Unsupported backup schema version (${schemaVersion}). Refusing restoration to avoid data corruption.`,
    );
  }

  if (!manifest?.checksumSha256 || typeof manifest.checksumSha256 !== 'string') {
    errors.push('Backup manifest is missing checksumSha256 integrity verification.');
  }

  let checksumVerified = false;
  if (data && typeof data === 'object' && manifest?.checksumSha256) {
    const recomputed = await computePayloadChecksumSha256(data);
    checksumVerified = recomputed === manifest.checksumSha256;
    if (!checksumVerified) {
      errors.push(
        'Backup integrity check failed: computed SHA-256 checksum does not match manifest (file may be corrupted or tampered with).',
      );
    }
  }

  // Verify declared record counts match actual array lengths to catch truncated/manipulated counts
  if (manifest?.recordCounts && data && typeof data === 'object') {
    for (const [col, expectedCount] of Object.entries(manifest.recordCounts)) {
      const actualLen = Array.isArray(data[col]) ? data[col].length : -1;
      if (actualLen !== Number(expectedCount)) {
        errors.push(
          `Record count mismatch for "${col}": manifest declares ${expectedCount}, found ${actualLen}.`,
        );
      }
    }
  }

  const restorableItems: RecoveryPreview['restorableItems'] = [];
  const protectedSkippedItems: RecoveryPreview['protectedSkippedItems'] = [];
  const conflicts: RecoveryConflict[] = [];

  const draftCollections = new Set<string>([
    COLLECTIONS.CONFIG_DRAFTS,
    COLLECTIONS.WEBSITE_DRAFTS,
    COLLECTIONS.WEBSITE_PAGES,
    COLLECTIONS.WORKFLOW_TEMPLATES,
  ]);

  const protectedCollectionsReasons: Record<string, string> = {
    [COLLECTIONS.SYSTEM_SETTINGS]: 'Institutional custody locks (bootstrap/succession/active_session) cannot be overwritten from browser backups.',
    [COLLECTIONS.MEMBERS]: 'Member roles and privileges cannot be escalated or bulk-overwritten through backup import.',
    [COLLECTIONS.ROLE_DEFINITIONS]: 'Role permission matrices are protected against privilege escalation via imported backups.',
    [COLLECTIONS.CREDIT_TRANSACTIONS]: 'Finalized credit ledger transactions are immutable and cannot be altered via browser restore.',
    [COLLECTIONS.ACADEMIC_SESSIONS]: 'Archived academic sessions & snapshots are immutable; use Annual Rollover or trusted Admin SDK tools.',
    [COLLECTIONS.EDITORIAL_BOARDS]: 'Session editorial boards are protected from overwriting archived history.',
    [COLLECTIONS.CONFIG_PUBLISHED]: 'Published config is updated only through explicit Draft → Publish or Version Rollback.',
    [COLLECTIONS.CONFIG_VERSIONS]: 'Immutable version history cannot be overwritten; use Version History Rollback.',
    [COLLECTIONS.WEBSITE_PUBLISHED]: 'Published website manifest updates only via explicit Publish or 1-Click Release Rollback.',
    [COLLECTIONS.WEBSITE_RELEASES]: 'Immutable website releases cannot be overwritten; use Publishing History 1-Click Rollback.',
    [COLLECTIONS.MEDIA_ASSETS]: 'Media binary files & published asset deletion locks are not restored by metadata imports.',
    [COLLECTIONS.RECOGNITION_RECORDS]: 'Recognition history and publication consent cannot be replayed by browser recovery.',
    [COLLECTIONS.OFFICIAL_LETTERS]: 'Correspondence and its confidentiality classifications cannot be restored through the browser.',
    [COLLECTIONS.OFFICIAL_LETTER_VERSIONS]: 'Immutable correspondence snapshots are protected from browser recovery.',
  };

  if (data && typeof data === 'object') {
    for (const [col, rows] of Object.entries(data)) {
      if (!Array.isArray(rows) || rows.length === 0) continue;
      if (!draftCollections.has(col)) {
        protectedSkippedItems.push({
          collection: col,
          count: rows.length,
          reason:
            protectedCollectionsReasons[col] ||
            'Operational/historical collection requires trusted backend CLI for disaster recovery restore.',
        });
        continue;
      }

      if (col === COLLECTIONS.CONFIG_DRAFTS) {
        const docRow = rows.find((r) => String(r.id || r.societyId || '') === 'sampriti') || rows[0];
        if (docRow) {
          const backupRev = Number(docRow.draftRevision || 0);
          const liveRev = liveState?.draftConfig?.draftRevision ?? 0;
          if (liveRev > 0 && liveRev !== backupRev) {
            conflicts.push({
              collection: col,
              docId: 'sampriti',
              reason: `Live draft revision (#${liveRev}) differs from backup draft revision (#${backupRev}). Restoring overwrites draft fields only.`,
              liveRevision: String(liveRev),
              backupRevision: String(backupRev),
            });
          }
          restorableItems.push({
            collection: col,
            docId: 'sampriti',
            label: 'Portal Configuration Draft (Branding, Navigation, Taxonomy & Credit Labels)',
            targetMode: 'draft',
            action: liveState?.draftConfig ? 'update_draft' : 'create_draft',
          });
        }
      } else if (col === COLLECTIONS.WEBSITE_DRAFTS) {
        const docRow = rows.find((r) => String(r.id || '') === 'sampriti') || rows[0];
        if (docRow) {
          const backupRev = Number(docRow.draftRevision || 0);
          const liveRev = liveState?.websiteDraft?.draftRevision ?? 0;
          if (liveRev > 0 && liveRev !== backupRev) {
            conflicts.push({
              collection: col,
              docId: 'sampriti',
              reason: `Live website draft revision (#${liveRev}) differs from backup (#${backupRev}).`,
              liveRevision: String(liveRev),
              backupRevision: String(backupRev),
            });
          }
          restorableItems.push({
            collection: col,
            docId: 'sampriti',
            label: 'Website Builder Draft Settings (Appearance, Navigation & SEO)',
            targetMode: 'draft',
            action: liveState?.websiteDraft ? 'update_draft' : 'create_draft',
          });
        }
      } else if (col === COLLECTIONS.WEBSITE_PAGES) {
        for (const page of rows) {
          const pageId = String(page.id || '');
          if (!pageId) continue;
          if (page.status === 'archived') {
            protectedSkippedItems.push({
              collection: col,
              count: 1,
              reason: `Archived website page "${String(page.title || pageId)}" skipped to preserve archive immutability.`,
            });
            continue;
          }
          const existing = liveState?.websitePages?.find((p) => p.id === pageId);
          if (existing && existing.status === 'archived') {
            conflicts.push({
              collection: col,
              docId: pageId,
              reason: `Live page "${existing.title}" is currently archived and cannot be overwritten.`,
            });
            continue;
          }
          restorableItems.push({
            collection: col,
            docId: pageId,
            label: `Website Page Draft: ${String(page.title || pageId)} (/${String(page.slug || '')})`,
            targetMode: 'draft',
            action: existing ? 'update_draft' : 'create_draft',
          });
        }
      } else if (col === COLLECTIONS.WORKFLOW_TEMPLATES) {
        for (const wf of rows) {
          const wfId = String(wf.id || '');
          if (!wfId) continue;
          if (wf.status === 'archived') {
            protectedSkippedItems.push({
              collection: col,
              count: 1,
              reason: `Archived workflow "${String(wf.name || wfId)}" skipped.`,
            });
            continue;
          }
          const existing = liveState?.workflowTemplates?.find((w) => w.id === wfId);
          if (existing && existing.status === 'archived') {
            conflicts.push({
              collection: col,
              docId: wfId,
              reason: `Live workflow "${existing.name}" is archived and locked.`,
            });
            continue;
          }
          restorableItems.push({
            collection: col,
            docId: wfId,
            label: `Workflow Template Draft: ${String(wf.name || wfId)}`,
            targetMode: 'draft',
            action: existing ? 'update_draft' : 'create_draft',
          });
        }
      }
    }
  }

  if (manifest?.includePrivateContacts) {
    warnings.push(
      'This backup contains exported private contact information. Store it securely and note browser restore does not rewrite private subcollections.',
    );
  }
  if (restorableItems.length === 0 && errors.length === 0) {
    warnings.push(
      'No non-destructive draft targets were detected in this backup bundle. Historical, ledger, and custody collections are read-only during browser recovery.',
    );
  }

  return {
    bundle: errors.length === 0 ? candidate : null,
    preview: {
      valid: errors.length === 0,
      errors,
      warnings,
      compatibilityIssues,
      checksumVerified,
      schemaVersion,
      restorableItems,
      protectedSkippedItems,
      conflicts,
    },
  };
}

export function validateInstitutionalAssetInput(input: {
  name: string;
  identifier: string;
  provider: string;
  category: InstitutionalAssetCategory;
  ownerOrCustodian: string;
  maintenanceNotes: string;
  contactEmail?: string;
  maintenanceUrl?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.name.trim() || input.name.trim().length < 2) {
    errors.push('Asset name must be at least 2 characters.');
  }
  if (!input.identifier.trim()) {
    errors.push('Asset identifier (email, domain, project ID, repo URL, or contact role) is required.');
  }
  if (!input.provider.trim()) {
    errors.push('Provider / platform name is required.');
  }
  if (!input.ownerOrCustodian.trim()) {
    errors.push('Responsible owner or custodian name is required.');
  }
  const combined = `${input.name}\n${input.identifier}\n${input.provider}\n${input.ownerOrCustodian}\n${input.maintenanceNotes}\n${input.maintenanceUrl || ''}`;
  if (SECRET_VALUE_PATTERN.test(combined)) {
    errors.push(
      'Security Violation: Passwords, private keys, API secrets, or recovery codes must NEVER be stored in the Institutional Asset Register.',
    );
  }
  if (input.maintenanceUrl?.trim() && !/^https:\/\//i.test(input.maintenanceUrl.trim())) {
    errors.push('Maintenance documentation URL must start with https://.');
  }
  return { valid: errors.length === 0, errors };
}

export function createDefaultHandoverChecklist(params: {
  bootstrapLocked: boolean;
  hasActiveSession: boolean;
  latestBackupRecord?: BackupRecord | null;
  hasAssets: boolean;
  unpublishedWebsiteChanges?: boolean;
  rolloverCompleted?: boolean;
  successionCompleted?: boolean;
}): HandoverChecklistItem[] {
  return [
    {
      id: 'backup_verified',
      category: 'outgoing',
      label: 'Export & verify latest JSON Society Backup',
      description: 'Download an integrity-checked JSON backup including configuration, sessions, publications, and media metadata.',
      completed: Boolean(params.latestBackupRecord),
      completedAt: params.latestBackupRecord?.createdAt,
      linkedSection: 'system',
    },
    {
      id: 'unfinished_work_reviewed',
      category: 'outgoing',
      label: 'Review open tasks, pending submissions & active events',
      description: 'Decide whether unfinished tasks carry forward or archive during Academic Session Rollover.',
      completed: Boolean(params.rolloverCompleted),
      linkedSection: 'sessions',
    },
    {
      id: 'credentials_reviewed',
      category: 'outgoing',
      label: 'Review recognition and official correspondence',
      description: 'Resolve or record pending approvals, verify session history and confirm the incoming officers have appropriate correspondence access.',
      completed: false,
      linkedSection: 'system',
    },
    {
      id: 'website_publications_reviewed',
      category: 'outgoing',
      label: 'Publish or archive pending website drafts & editorial boards',
      description: 'Verify current session Editorial Board snapshot and latest Volume/Journal publications are published.',
      completed: params.unpublishedWebsiteChanges === false,
      linkedSection: 'website',
    },
    {
      id: 'session_rollover_done',
      category: 'governance',
      label: 'Execute Academic Session Rollover (independent of succession)',
      description: 'Archive the closing academic session with frozen leaderboard & office-bearer snapshots and activate the new term.',
      completed: Boolean(params.rolloverCompleted),
      linkedSection: 'sessions',
    },
    {
      id: 'incoming_onboarding',
      category: 'incoming',
      label: 'Onboard incoming Secretary account & verify directory access',
      description: 'Ensure the incoming custodian holds an active, email-verified portal account.',
      completed: false,
      linkedSection: 'members',
    },
    {
      id: 'authority_transfer',
      category: 'governance',
      label: 'Complete two-step verified Super Admin succession (if changing custodian)',
      description: 'Nominate incoming custodian under Members & Governance and confirm verified acceptance without altering bootstrap lock.',
      completed: Boolean(params.successionCompleted),
      linkedSection: 'members',
    },
    {
      id: 'asset_register_reviewed',
      category: 'technical',
      label: 'Review Institutional Asset Register & external ownership',
      description: 'Verify domain registrar, Hosting, Firebase IAM, GitHub repository, and official email custodians are up to date (zero passwords stored).',
      completed: params.hasAssets,
      linkedSection: 'system',
    },
    {
      id: 'custody_lock_verified',
      category: 'technical',
      label: 'Confirm bootstrap custody lock & active session pointer integrity',
      description: 'Verify system_settings/bootstrap remains permanently locked and system_settings/active_session points to the current term.',
      completed: params.bootstrapLocked && params.hasActiveSession,
      linkedSection: 'system',
    },
  ];
}

export function buildInstitutionalHealthReport(input: {
  bootstrapInfo: BootstrapConfigInfo | null;
  successionRecord: SuperAdminSuccessionRecord | null;
  members: MemberProfile[];
  sessions: AcademicSession[];
  activeSessionPointer: ActiveSessionPointer | null;
  publishedConfig: PublishedPortalConfiguration;
  draftConfig: DraftPortalConfiguration;
  websiteDraft: WebsiteDraftConfig | null;
  websitePublished: WebsitePublishedManifest | null;
  websitePages: WebsitePage[];
  mediaAssets: MediaAsset[];
  enrollmentRequests: EnrollmentRequest[];
  backupRecords: BackupRecord[];
  handoverRecords: HandoverRecord[];
  assetRecords: InstitutionalAssetRecord[];
}): InstitutionalHealthReport {
  const checks: InstitutionalHealthCheck[] = [];
  const activeAdmins = input.members.filter((m) => m.role === 'super_admin' && m.status === 'active');
  const pendingSuccession =
    input.successionRecord &&
    input.successionRecord.status === 'pending_acceptance' &&
    input.successionRecord.expiresAtMs > Date.now();

  checks.push({
    id: 'custody',
    label: 'Administrative Custody',
    severity: input.bootstrapInfo?.bootstrapLocked && activeAdmins.length >= 1 ? 'verified' : 'warning',
    summary: input.bootstrapInfo?.bootstrapLocked
      ? `Locked to ${input.bootstrapInfo.claimedByUid || 'Custodian'} (${activeAdmins.length} active Super Admin)`
      : 'Bootstrap custody not locked',
    detail: pendingSuccession
      ? `Pending two-step succession to ${input.successionRecord?.incomingEmail || input.successionRecord?.incomingUid}.`
      : 'Permanent bootstrap lock active; stale claims cannot escalate.',
    actionSection: 'members',
  });

  const activeSessions = input.sessions.filter((s) => s.status === 'active');
  const pointerMatches = Boolean(
    input.activeSessionPointer?.sessionId &&
      activeSessions.some((s) => s.id === input.activeSessionPointer?.sessionId),
  );
  checks.push({
    id: 'session_integrity',
    label: 'Academic Session Integrity',
    severity: activeSessions.length === 1 && pointerMatches ? 'verified' : 'warning',
    summary:
      activeSessions.length === 1 && pointerMatches
        ? `Active term ${activeSessions[0].label} (Rollover #${input.activeSessionPointer?.rolloverVersion ?? 1})`
        : `${activeSessions.length} active session docs; pointer ${input.activeSessionPointer?.sessionId || 'unset'}`,
    detail: 'Single-active-session invariant verified against system_settings/active_session.',
    actionSection: 'sessions',
  });

  const latestHandover = input.handoverRecords[0];
  checks.push({
    id: 'handover_readiness',
    label: 'Annual Handover Status',
    severity:
      latestHandover?.status === 'completed' || !pendingSuccession ? 'verified' : 'warning',
    summary: latestHandover
      ? `${latestHandover.sessionLabel}: ${latestHandover.status === 'completed' ? 'Completed' : 'In Progress'}`
      : 'No annual handover record saved yet',
    detail: `${input.assetRecords.length} institutional assets documented in register.`,
    actionSection: 'system',
  });

  const latestBackup = input.backupRecords[0];
  const backupAgeDays = latestBackup
    ? Math.floor((Date.now() - new Date(latestBackup.createdAt).getTime()) / 86_400_000)
    : null;
  checks.push({
    id: 'latest_backup',
    label: 'Latest Recorded Backup',
    severity: latestBackup && (backupAgeDays ?? 99) <= 30 ? 'verified' : 'warning',
    summary: latestBackup
      ? `${latestBackup.totalRecords} records (${latestBackup.format.toUpperCase()}) on ${new Date(latestBackup.createdAt).toLocaleDateString('en-IN')}`
      : 'No backup manifest recorded yet',
    detail: latestBackup
      ? `Checksum ${latestBackup.checksumSha256.slice(0, 14)}… by ${latestBackup.createdByEmail || latestBackup.createdByUid}. Note: browser export covers metadata/JSON, not binary Storage files.`
      : 'Run an authorized JSON export from Backup Centre before major updates or handover.',
    actionSection: 'system',
  });

  const dirtySections = input.draftConfig.dirtySections || [];
  const configDirty = dirtySections.length > 0;
  checks.push({
    id: 'config_drafts',
    label: 'Configuration Draft State',
    severity: configDirty ? 'warning' : 'verified',
    summary: configDirty
      ? `${dirtySections.length} unpublished section(s): ${dirtySections.join(', ')}`
      : `Live config v${input.publishedConfig.publishedVersionNumber} in sync with draft`,
    detail: 'Draft changes remain invisible to members until explicitly published.',
    actionSection: 'branding',
  });

  const unpublishedWebsite =
    Boolean(input.websiteDraft && input.websitePublished && input.websiteDraft.baseReleaseNumber !== input.websitePublished.currentReleaseNumber) ||
    input.websitePages.some((p) => p.status === 'draft' || p.draftRevision > p.latestPublishedVersionNumber);
  checks.push({
    id: 'website_release',
    label: 'Website Release Status',
    severity: !input.websitePublished || unpublishedWebsite ? 'warning' : 'verified',
    summary: input.websitePublished
      ? `Release #${input.websitePublished.currentReleaseNumber} (${input.websitePublished.publishedPageSlugs.length} published pages)`
      : 'No website release published yet',
    detail: unpublishedWebsite
      ? 'One or more website pages or appearance drafts have unpublished edits.'
      : 'Draft website pages match the latest atomic release manifest.',
    actionSection: 'website',
  });

  const websiteValidation = input.websiteDraft
    ? validateWebsiteForPublish({
        draft: input.websiteDraft,
        pages: input.websitePages,
        mediaAssets: input.mediaAssets,
      })
    : { valid: true, errors: [], warnings: [] };
  checks.push({
    id: 'website_refs',
    label: 'Media & Link References',
    severity: websiteValidation.errors.length === 0 ? 'verified' : 'warning',
    summary:
      websiteValidation.errors.length === 0
        ? `All checked page links & media assets valid (${input.mediaAssets.length} assets)`
        : `${websiteValidation.errors.length} broken link or missing media issue(s)`,
    detail: websiteValidation.errors[0] || websiteValidation.warnings[0] || 'No broken navigation slugs or missing asset references detected.',
    actionSection: 'website',
  });

  const pendingRequests = input.enrollmentRequests.filter((r) => r.status === 'pending').length;
  checks.push({
    id: 'pending_enrollment',
    label: 'Pending Membership Requests',
    severity: pendingRequests > 0 ? 'warning' : 'verified',
    summary: `${pendingRequests} pending enrollment request(s)`,
    detail: `Portal registration mode: ${input.publishedConfig.session.registrationMode}.`,
    actionSection: 'members',
  });

  const cfg = getFirebaseWebConfig();
  checks.push({
    id: 'runtime_capabilities',
    label: 'Runtime Service Environment',
    severity: 'verified',
    summary: USE_FIREBASE_EMULATORS
      ? `Isolated Emulators (${cfg.projectId}, DB ${FIREBASE_DATABASE_ID})`
      : USE_CLOUD_FUNCTIONS
        ? `Cloud Functions Mode (${cfg.projectId}, DB ${FIREBASE_DATABASE_ID})`
        : `Spark Client Rules Mode (${cfg.projectId}, DB ${FIREBASE_DATABASE_ID})`,
    detail: 'Firebase billing quotas & usage telemetry are not queried from client browsers (verify quotas directly in Firebase Console).',
  });

  checks.push({
    id: 'storage_availability',
    label: 'Binary Storage Uploads',
    severity: STORAGE_UPLOADS_ENABLED ? 'verified' : 'deferred',
    summary: STORAGE_UPLOADS_ENABLED
      ? 'Enabled (emulator or provisioned bucket)'
      : 'Disabled on Spark (Storage bucket unprovisioned; HTTPS & Hosting /cms-assets/ supported)',
    detail: 'When disabled, direct binary file upload inputs are locked to prevent storage/unknown errors.',
  });

  checks.push({
    id: 'deferred_boundaries',
    label: 'Deferred & Restricted Features',
    severity: 'deferred',
    summary: 'Public registration disabled; live sampriti.live wiring & Blaze backend checks deferred',
    detail: 'Browser backup/restore excludes binary media blobs and never alters custody, roles, finalized credit ledgers, or archived records.',
  });

  return {
    generatedAt: new Date().toISOString(),
    runtimeModeLabel: USE_FIREBASE_EMULATORS
      ? 'Isolated Firebase Emulators'
      : USE_CLOUD_FUNCTIONS
        ? 'Blaze Cloud Functions Mode'
        : 'Spark Rules-Enforced Mode',
    checks,
    deferredCapabilities: [
      'Unauthenticated public registration remains locked disabled (publicRegistrationEnabled == false) pending App Check + Blaze functions.',
      'Direct integration with sampriti.live repository source code is scheduled for Stage 3.',
      'Live production Firebase Storage media uploads depend on bucket provisioning & billing policy; HTTPS external media URLs remain supported.',
      'Competition rankings computed in Spark client mode are previews until verified & explicitly published; trusted backend calculation awaits Blaze Cloud Functions.',
    ],
  };
}
