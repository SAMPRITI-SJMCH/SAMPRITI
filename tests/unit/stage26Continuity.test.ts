import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockContinuityState = vi.hoisted(() => ({
  user: {
    uid: 'admin1',
    email: 'admin1@example.org',
    displayName: 'Admin One',
    emailVerified: true,
  } as { uid: string; email: string; displayName: string; emailVerified?: boolean } | null,
  docs: new Map<string, Record<string, unknown>>(),
  collections: new Map<string, Array<{ id: string; data: Record<string, unknown> }>>(),
}));

vi.mock('@/services/firebase/client', () => ({
  getFirebaseClient: () => ({
    db: { __mockDb: true },
    auth: { currentUser: mockContinuityState.user },
  }),
}));

vi.mock('@/config/firebase.config', () => ({
  FIREBASE_DATABASE_ID: '(default)',
  STORAGE_UPLOADS_ENABLED: true,
  USE_CLOUD_FUNCTIONS: false,
  USE_FIREBASE_EMULATORS: true,
  getFirebaseWebConfig: () => ({ projectId: 'demo-sampriti-local-test' }),
}));

vi.mock('@/services/db/continuity.repo', () => ({
  fetchCollectionPaginated: vi.fn(async (colName: string) => mockContinuityState.collections.get(colName) || []),
  fetchMemberPrivateContactMap: vi.fn(async () => ({
    mem1: { contact: { phone: '+91-9999900001' } },
  })),
}));

vi.mock('firebase/firestore', () => ({
  addDoc: vi.fn(async () => ({ id: 'audit_mock_1' })),
  collection: vi.fn((_db: unknown, name: string) => ({ path: name })),
  deleteDoc: vi.fn(async (ref: { path: string }) => {
    mockContinuityState.docs.delete(ref.path);
  }),
  doc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  getDoc: vi.fn(async (ref: { path: string }) => {
    const data = mockContinuityState.docs.get(ref.path);
    return {
      id: ref.path.split('/').pop() || '',
      exists: () => data !== undefined,
      data: () => (data ? { ...data } : undefined),
    };
  }),
  getDocs: vi.fn(async () => ({ docs: [], size: 0 })),
  query: vi.fn(),
  runTransaction: vi.fn(),
  setDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    const prev = mockContinuityState.docs.get(ref.path) || {};
    mockContinuityState.docs.set(ref.path, { ...prev, ...data });
  }),
  updateDoc: vi.fn(async (ref: { path: string }, data: Record<string, unknown>) => {
    const prev = mockContinuityState.docs.get(ref.path) || {};
    mockContinuityState.docs.set(ref.path, { ...prev, ...data });
  }),
  where: vi.fn(),
  writeBatch: vi.fn(),
}));

import {
  BACKUP_CATEGORY_CATALOG,
  BACKUP_SCHEMA_VERSION,
  buildInstitutionalHealthReport,
  computePayloadChecksumSha256,
  generateCsvFromRecords,
  parseAndValidateBackupBundle,
  sanitizeRecordForExport,
  validateInstitutionalAssetInput,
} from '@/config/continuityEngine';
import { ADMINISTRATOR_HANDBOOK_ARTICLES } from '@/config/handbookData';
import { INSTITUTIONAL_EXPORT_MODES, compileStandaloneStaticWebsiteSnapshot } from '@/config/exportEngine';
import { getBuiltinTierPermissions } from '@/config/permissionCatalog';
import { stage26Api } from '@/services/functions/stage26Api';

describe('Stage 2.6 Institutional Continuity, Backup, Recovery, Assets & Handbook', () => {
  beforeEach(() => {
    mockContinuityState.docs.clear();
    mockContinuityState.collections.clear();
    mockContinuityState.user = {
      uid: 'admin1',
      email: 'admin1@example.org',
      displayName: 'Admin One',
      emailVerified: true,
    };
    mockContinuityState.docs.set('members/admin1', {
      uid: 'admin1',
      role: 'super_admin',
      status: 'active',
    });
    mockContinuityState.docs.set('members/sec1', {
      uid: 'sec1',
      role: 'secretary',
      status: 'active',
    });
    mockContinuityState.docs.set('members/backup_delegate', {
      uid: 'backup_delegate',
      role: 'member',
      customRoleId: 'backup_only_role',
      status: 'active',
    });
    mockContinuityState.docs.set('role_definitions/backup_only_role', {
      id: 'backup_only_role',
      status: 'active',
      permissions: { 'continuity.backup': true },
    });
    mockContinuityState.collections.set('members', [
      { id: 'mem1', data: { uid: 'mem1', name: 'S. Dash', role: 'member', phone: '+91-9999900001', apiKey: 'leak_test' } },
    ]);
    mockContinuityState.collections.set('config_drafts', [
      { id: 'sampriti', data: { societyId: 'sampriti', draftRevision: 2 } },
    ]);
    mockContinuityState.collections.set('website_drafts', [
      { id: 'sampriti', data: { id: 'sampriti', schemaVersion: 1, draftRevision: 3 } },
    ]);
  });

  it('omits confidential correspondence and rejects browser restoration of protected letters and snapshots', async () => {
    const records = [
      { id: 'recipient', data: { confidentialityLevel: 'recipient_and_officers', subject: 'Shareable with recipient' } },
      { id: 'officer', data: { confidentialityLevel: 'officers_only', subject: 'Officer-only content' } },
      { id: 'executive', data: { confidentialityLevel: 'executive_only', subject: 'Executive-only content' } },
      { id: 'legacy_notice', data: { confidentialityLevel: 'recipient_and_officers', letterType: 'clarification_notice' } },
    ];
    mockContinuityState.collections.set('official_letters', records);
    mockContinuityState.collections.set('official_letter_versions', records);
    const request = { categories: ['credentials_recognition' as const], format: 'json' as const };
    const { bundle } = await stage26Api.exportSocietyBackup(request);
    expect(bundle.data.official_letters.map((record) => record.id)).toEqual(['recipient']);
    expect(bundle.data.official_letter_versions.map((record) => record.id)).toEqual(['recipient']);
    mockContinuityState.user!.emailVerified = false;
    await expect(stage26Api.exportSocietyBackup(request)).rejects.toThrow(/email-verified Super Admin/);
    mockContinuityState.user!.emailVerified = true;

    const data = {
      official_letters: records.slice(1, 3).map(({ id, data }) => ({ id, ...data })),
      official_letter_versions: records.slice(1, 3).map(({ id, data }) => ({ id, ...data })),
    };
    const rawJson = JSON.stringify({ data, manifest: {
      ...bundle.manifest, recordCounts: { official_letters: 2, official_letter_versions: 2 },
      checksumSha256: await computePayloadChecksumSha256(data),
    } });
    const { preview } = await parseAndValidateBackupBundle(rawJson);
    expect(preview.checksumVerified).toBe(true);
    expect(preview.restorableItems).toEqual([]);
    expect(preview.protectedSkippedItems.map((item) => item.collection)).toEqual(Object.keys(data));
    await expect(stage26Api.executeNonDestructiveRecovery({ rawJson, liveState: {} }))
      .rejects.toThrow(/no safe non-destructive draft targets/);
    expect(mockContinuityState.docs.has('official_letters/executive')).toBe(false);
    expect(mockContinuityState.docs.has('official_letter_versions/officer')).toBe(false);
  });

  it('covers all 15 export categories, 21 handbook topics, and blocks continuity defaults for regular secretaries', () => {
    expect(BACKUP_CATEGORY_CATALOG).toHaveLength(15);
    expect(BACKUP_CATEGORY_CATALOG.map((c) => c.id)).toEqual(
      expect.arrayContaining([
        'projects_planning',
        'meetings_governance',
        'calendar_communications',
        'contributions_reports',
        'credentials_recognition',
      ]),
    );
    expect(ADMINISTRATOR_HANDBOOK_ARTICLES).toHaveLength(21);

    const secPerms = getBuiltinTierPermissions('secretary');
    expect(secPerms['continuity.backup']).toBe(false);
    expect(secPerms['continuity.recovery']).toBe(false);
    expect(secPerms['continuity.assets']).toBe(false);

    const sanitized = sanitizeRecordForExport({
      uid: 'u1',
      phone: '+91-900',
      absenceReason: 'Confidential medical leave',
      password: 'secret',
      accessToken: 'tok',
      nested: { privateKey: 'PEM', safe: 'ok' },
    });
    expect(sanitized).toEqual({ uid: 'u1', nested: { safe: 'ok' } });

    const csv = generateCsvFromRecords([{ name: '=HYPERLINK("bad")', count: 5 }]);
    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
  });

  it('enforces export authorization, private phone isolation, and records SHA-256 manifests', async () => {
    // Default secretary lacks continuity.backup
    mockContinuityState.user = { uid: 'sec1', email: 'sec1@example.org', displayName: 'Sec', emailVerified: true };
    await expect(
      stage26Api.exportSocietyBackup({
        categories: ['members_roles'],
        format: 'json',
        includePrivateContacts: false,
      }),
    ).rejects.toThrow(/continuity\.backup/i);

    // Custom role with continuity.backup ONLY cannot export private contacts without member_directory.manage
    mockContinuityState.user = { uid: 'backup_delegate', email: 'del@example.org', displayName: 'Del', emailVerified: true };
    await expect(
      stage26Api.exportSocietyBackup({
        categories: ['members_roles'],
        format: 'json',
        includePrivateContacts: true,
      }),
    ).rejects.toThrow(/member_directory\.manage/i);

    // Standard export excludes privatePhone and secrets cleanly
    const res = await stage26Api.exportSocietyBackup({
      categories: ['members_roles', 'config_branding'],
      format: 'json',
      includePrivateContacts: false,
    });
    expect(res.bundle.manifest.backupSchemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(res.bundle.data.members[0].privatePhone).toBeUndefined();
    expect(res.bundle.data.members[0].phone).toBeUndefined();
    expect(res.bundle.data.members[0].apiKey).toBeUndefined();
    expect(mockContinuityState.docs.get(`backup_records/${res.record.id}`)?.checksumSha256).toBe(
      res.record.checksumSha256,
    );
  });

  it('rejects manipulated checksums, unsupported schema versions, and isolates protected privilege/ledger collections in preview', async () => {
    const data = {
      config_drafts: [{ id: 'sampriti', societyId: 'sampriti', draftRevision: 2 }],
      members: [{ id: 'mem1', role: 'super_admin' }],
      credit_transactions: [{ id: 'tx1', amount: 999 }],
      system_settings: [{ id: 'bootstrap', claimedByUid: 'attacker' }],
    };
    const checksum = await computePayloadChecksumSha256(data);
    const validBundle = {
      manifest: {
        backupId: 'bkp_1',
        backupSchemaVersion: 1,
        checksumSha256: checksum,
        recordCounts: { config_drafts: 1, members: 1, credit_transactions: 1, system_settings: 1 },
      },
      data,
    };

    const previewOk = await parseAndValidateBackupBundle(JSON.stringify(validBundle));
    expect(previewOk.preview.valid).toBe(true);
    expect(previewOk.preview.checksumVerified).toBe(true);
    expect(previewOk.preview.restorableItems.map((r) => r.collection)).toEqual(['config_drafts']);
    expect(previewOk.preview.protectedSkippedItems.map((s) => s.collection)).toEqual(
      expect.arrayContaining(['members', 'credit_transactions', 'system_settings']),
    );

    // Tampered data breaks SHA-256 integrity
    const tampered = structuredClone(validBundle);
    tampered.data.credit_transactions[0].amount = 50000;
    const tamperedRes = await parseAndValidateBackupBundle(JSON.stringify(tampered));
    expect(tamperedRes.preview.valid).toBe(false);
    expect(tamperedRes.preview.checksumVerified).toBe(false);
    expect(tamperedRes.preview.errors.some((e) => /integrity check failed/i.test(e))).toBe(true);

    // Unsupported schema version rejected cleanly
    const wrongSchema = structuredClone(validBundle);
    wrongSchema.manifest.backupSchemaVersion = 99;
    const wrongSchemaRes = await parseAndValidateBackupBundle(JSON.stringify(wrongSchema));
    expect(wrongSchemaRes.preview.valid).toBe(false);
    expect(wrongSchemaRes.preview.compatibilityIssues.some((c) => /v99/i.test(c))).toBe(true);
  });

  it('logs interrupted recovery safely without altering protected records or losing progress diagnostics', async () => {
    const data = {
      config_drafts: [{ id: 'sampriti', societyId: 'sampriti', draftRevision: 5 }],
      website_drafts: [{ id: 'sampriti', id2: 'ok', schemaVersion: 1, draftRevision: 4 }],
    };
    const checksum = await computePayloadChecksumSha256(data);
    const json = JSON.stringify({
      manifest: {
        backupId: 'bkp_interrupt_test',
        backupSchemaVersion: 1,
        checksumSha256: checksum,
        recordCounts: { config_drafts: 1, website_drafts: 1 },
      },
      data,
    });

    await expect(
      stage26Api.executeNonDestructiveRecovery({
        rawJson: json,
        liveState: {},
        simulateFailureAfterFirstTarget: true,
      }),
    ).rejects.toThrow(/Recovery interrupted safely \(1 target\(s\) updated/i);

    const logEntry = Array.from(mockContinuityState.docs.entries()).find(([k]) =>
      k.startsWith('recovery_logs/'),
    )?.[1];
    expect(logEntry?.status).toBe('aborted');
    expect(logEntry?.restoredTargets).toEqual(['config_drafts/sampriti']);
  });

  it('rejects secret patterns in Institutional Asset Register and reports verifiable health status', () => {
    const badAsset = validateInstitutionalAssetInput({
      category: 'firebase_project',
      name: 'Firebase Config',
      identifier: 'AIzaSyFakeSecretKey123456789012345',
      provider: 'Google',
      ownerOrCustodian: 'Admin',
      maintenanceNotes: 'test',
    });
    expect(badAsset.valid).toBe(false);
    expect(badAsset.errors[0]).toMatch(/NEVER be stored/i);

    const health = buildInstitutionalHealthReport({
      bootstrapInfo: { superAdminEmail: 'admin@example.org', claimedByUid: 'admin1', bootstrapLocked: true },
      successionRecord: null,
      members: [{ uid: 'admin1', name: 'Admin', email: 'admin@example.org', role: 'super_admin', designation: 'SA', joinedAt: 'now', status: 'active', stats: { totalCredits: 0, completedTasks: 0, pendingTasks: 0, overdueTasks: 0, completionRate: 0, eventsParticipated: 0 }, achievements: [], updatedAt: 'now' }],
      sessions: [{ id: '2026-2027', label: '2026-2027', title: 'Vol 4', startDate: '2026-07-01', endDate: '2027-06-30', status: 'active', isBaselineLegacySession: false, createdByUid: 'admin1', createdAt: 'now', updatedAt: 'now' }],
      activeSessionPointer: { sessionId: '2026-2027', academicCycle: '2026-2027', rolloverVersion: 1, updatedAt: 'now' },
      publishedConfig: { schemaVersion: 1, societyId: 'sampriti', publishedVersionId: 'v1', publishedVersionNumber: 1, publishedAt: 'now', publishedByUid: 'admin1', publishedByName: 'Admin', branding: { societyName: 'SAMPRITI', shortName: 'SAMPRITI', subtitle: 'Sub', institutionName: 'SJMCH', contactEmail: 'a@b.c', websiteUrl: 'https://sampriti.live', theme: { primaryColor: '#102542', accentColor: '#D8C39E', surfaceColor: '#F7F3EA' } }, session: { academicCycle: '2026-2027', registrationMode: 'invite_only', allowSelfProfileEdit: true, enablePushNotifications: false }, taxonomy: { eventCategories: [], announcementCategories: [], defaultVenues: [], defaultDesignations: [] }, rolesAndPermissions: { customRoleLabels: { super_admin: 'Super Admin', secretary: 'Secretary', member: 'Member' } }, workflowAndCredits: { secretaryMaxAwardPerAction: 50, deadlineReminderHoursBefore: 24, defaultLowPriorityCredits: 10, defaultMediumPriorityCredits: 20, defaultHighPriorityCredits: 35, defaultUrgentPriorityCredits: 50, maxAttachmentSizeMb: 15, maxAvatarSizeMb: 5, leaderboard: { enabled: true, podiumSize: 3, showCompletionRate: true, tieBreaker: 'completed_tasks' }, achievementMilestones: [] }, navigation: { items: [] } },
      draftConfig: { schemaVersion: 1, societyId: 'sampriti', publishedVersionId: 'v1', publishedVersionNumber: 1, publishedAt: 'now', publishedByUid: 'admin1', publishedByName: 'Admin', branding: { societyName: 'SAMPRITI', shortName: 'SAMPRITI', subtitle: 'Sub', institutionName: 'SJMCH', contactEmail: 'a@b.c', websiteUrl: 'https://sampriti.live', theme: { primaryColor: '#102542', accentColor: '#D8C39E', surfaceColor: '#F7F3EA' } }, session: { academicCycle: '2026-2027', registrationMode: 'invite_only', allowSelfProfileEdit: true, enablePushNotifications: false }, taxonomy: { eventCategories: [], announcementCategories: [], defaultVenues: [], defaultDesignations: [] }, rolesAndPermissions: { customRoleLabels: { super_admin: 'Super Admin', secretary: 'Secretary', member: 'Member' } }, workflowAndCredits: { secretaryMaxAwardPerAction: 50, deadlineReminderHoursBefore: 24, defaultLowPriorityCredits: 10, defaultMediumPriorityCredits: 20, defaultHighPriorityCredits: 35, defaultUrgentPriorityCredits: 50, maxAttachmentSizeMb: 15, maxAvatarSizeMb: 5, leaderboard: { enabled: true, podiumSize: 3, showCompletionRate: true, tieBreaker: 'completed_tasks' }, achievementMilestones: [] }, navigation: { items: [] }, draftRevision: 1, baseVersionNumber: 1, dirtySections: [] },
      websiteDraft: null,
      websitePublished: null,
      websitePages: [],
      mediaAssets: [],
      enrollmentRequests: [],
      backupRecords: [],
      handoverRecords: [],
      assetRecords: [],
    });
    expect(health.checks.find((c) => c.id === 'custody')?.severity).toBe('verified');
    expect(health.checks.find((c) => c.id === 'latest_backup')?.severity).toBe('warning');
    expect(health.checks.find((c) => c.id === 'deferred_boundaries')?.severity).toBe('deferred');
  });

  it('enforces verified Super Admin export access, blocks fake server source packs, and isolates drafts in static snapshots', async () => {
    expect(INSTITUTIONAL_EXPORT_MODES).toHaveLength(6);
    expect(INSTITUTIONAL_EXPORT_MODES.find((m) => m.id === 'public_website_with_cms')?.canDownloadArtifact).toBe(false);
    expect(INSTITUTIONAL_EXPORT_MODES.find((m) => m.id === 'portal_cms_source')?.canDownloadArtifact).toBe(false);

    // Secretary & backup delegate & unverified admin cannot invoke Institutional Export Centre
    mockContinuityState.user = { uid: 'sec1', email: 'sec1@example.org', displayName: 'Sec', emailVerified: true };
    await expect(
      stage26Api.executeInstitutionalExport({
        mode: 'standalone_static_snapshot',
        publishedManifest: null,
        latestRelease: null,
        publications: [],
        boards: [],
        mediaAssets: [],
        publicEvents: [],
        publicAnnouncements: [],
        publicAchievements: [],
        publicResults: [],
      }),
    ).rejects.toThrow(/verified Super Admin/i);

    mockContinuityState.user = { uid: 'admin1', email: 'admin1@example.org', displayName: 'Admin One', emailVerified: false };
    await expect(
      stage26Api.executeInstitutionalExport({
        mode: 'available_media_files',
        publishedManifest: null,
        latestRelease: null,
        publications: [],
        boards: [],
        mediaAssets: [],
        publicEvents: [],
        publicAnnouncements: [],
        publicAchievements: [],
        publicResults: [],
      }),
    ).rejects.toThrow(/verified Super Admin/i);

    // Restricted source modes reject direct browser export cleanly
    mockContinuityState.user = { uid: 'admin1', email: 'admin1@example.org', displayName: 'Admin One', emailVerified: true };
    await expect(
      stage26Api.executeInstitutionalExport({
        mode: 'portal_cms_source',
        publishedManifest: null,
        latestRelease: null,
        publications: [],
        boards: [],
        mediaAssets: [],
        publicEvents: [],
        publicAnnouncements: [],
        publicAchievements: [],
        publicResults: [],
      }),
    ).rejects.toThrow(/trusted Git\/CI runner/i);

    // Offline static snapshot excludes draft publications/media and HTML-escapes injected tags
    const snap = await compileStandaloneStaticWebsiteSnapshot({
      publishedManifest: {
        id: 'sampriti',
        schemaVersion: 1,
        currentReleaseId: 'sampriti_r0001',
        currentReleaseNumber: 1,
        homepagePageId: 'p1',
        homepageSlug: 'home',
        appearance: {
          siteTitle: 'SAMPRITI <script>alert(1)</script>',
          tagline: 'SJMCH Puri',
          institutionName: 'SJMCH',
          themePreset: 'navy_cream_institutional',
          primaryColor: '#102542',
          secondaryColor: '#f7f3ea',
          accentColor: '#d8c39e',
          typography: 'serif_classic',
          headerStyle: 'institutional_bar',
          footerSummary: 'Footer',
          copyrightText: 'Copyright',
          socialLinks: [],
          contactInfo: { email: 'ed@sampriti.live', address: 'Puri' },
        },
        navigation: [],
        seo: { titleTemplate: '%s', defaultDescription: 'Desc', canonicalBaseUrl: 'https://sampriti.live', allowIndexing: true, robotsPolicy: 'index,follow' },
        publicFeeds: { featuredEventIds: [], featuredAnnouncementIds: [], featuredPublicationIds: [], featuredBoardIds: [], featuredAchievementIds: [], featuredResultIds: [], publicRegistrationEnabled: false },
        publishedPageSlugs: ['home'],
        sitemapEntries: [],
        referencedMediaAssetIds: [],
        publishedByUid: 'admin1',
        publishedByName: 'Admin',
        publishedAt: 'now',
      },
      latestRelease: null,
      publications: [
        { id: 'pub_live', title: 'Public Vol 4', category: 'journal_issue', categoryLabel: 'Journal Issue', publicationDate: '2026-10-01', description: 'Live issue', pdfSourceType: 'none', tableOfContents: [], status: 'published', featured: true, authors: ['Dr. A'], createdByUid: 'admin1', createdAt: 'now', updatedAt: 'now' },
        { id: 'pub_draft', title: 'SECRET_DRAFT_ISSUE', category: 'newsletter', categoryLabel: 'Newsletter', publicationDate: '2026-10-01', description: 'Draft issue', pdfSourceType: 'none', tableOfContents: [], status: 'draft', featured: false, authors: [], createdByUid: 'admin1', createdAt: 'now', updatedAt: 'now' },
      ],
      boards: [],
      mediaAssets: [
        { id: 'med_pub', title: 'Public Logo', assetType: 'logo', folder: 'brand', altText: 'Logo', status: 'published', sourceType: 'external_url', url: 'https://sampriti.live/logo.png', contentType: 'image/png', sizeBytes: 10, usedByPages: [], usedByPublications: [], usedByBoards: [], activePublishedReleaseRefs: 1, createdByUid: 'admin1', createdAt: 'now', updatedAt: 'now' },
        { id: 'med_draft', title: 'UNPUBLISHED_ASSET', assetType: 'image', folder: 'draft', altText: 'Draft', status: 'draft', sourceType: 'storage', storagePath: 'cms_media/draft/med_draft/secret.jpg', url: '', contentType: 'image/jpeg', sizeBytes: 10, usedByPages: [], usedByPublications: [], usedByBoards: [], activePublishedReleaseRefs: 0, createdByUid: 'admin1', createdAt: 'now', updatedAt: 'now' },
      ],
      publicEvents: [],
      publicAnnouncements: [],
      publicAchievements: [],
      publicResults: [],
    });

    expect(snap.html).not.toContain('<script>alert(1)</script>');
    expect(snap.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(snap.html).toContain('Public Vol 4');
    expect(snap.html).not.toContain('SECRET_DRAFT_ISSUE');
    expect(snap.jsonPayload).not.toContain('UNPUBLISHED_ASSET');

    // Available media export skips unpublished draft storage assets cleanly
    const mediaExport = await stage26Api.executeInstitutionalExport({
      mode: 'available_media_files',
      publishedManifest: null,
      latestRelease: null,
      publications: [],
      boards: [],
      mediaAssets: [
        { id: 'med_pub', title: 'Public Photo', assetType: 'image', folder: 'pub', altText: 'Photo', status: 'published', sourceType: 'external_url', url: 'https://sampriti.live/p.jpg', contentType: 'image/jpeg', sizeBytes: 10, usedByPages: [], usedByPublications: [], usedByBoards: [], activePublishedReleaseRefs: 1, createdByUid: 'admin1', createdAt: 'now', updatedAt: 'now' },
        { id: 'med_priv_draft', title: 'Hidden Draft Photo', assetType: 'image', folder: 'draft', altText: 'Draft', status: 'draft', sourceType: 'storage', storagePath: 'cms_media/draft/secret.jpg', url: '', contentType: 'image/jpeg', sizeBytes: 10, usedByPages: [], usedByPublications: [], usedByBoards: [], activePublishedReleaseRefs: 0, createdByUid: 'admin1', createdAt: 'now', updatedAt: 'now' },
      ],
      publicEvents: [],
      publicAnnouncements: [],
      publicAchievements: [],
      publicResults: [],
    });
    expect(mediaExport.manifest.mode).toBe('available_media_files');
    expect(mediaExport.files[0].content).toContain('Public Photo');
    expect(mediaExport.files[0].content).not.toContain('Hidden Draft Photo');
  });
});
