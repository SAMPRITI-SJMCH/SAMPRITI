import { computePayloadChecksumSha256, sanitizeRecordForExport } from '@/config/continuityEngine';
import { isSafeCmsUrl } from '@/config/websiteEngine';
import type {
  EditorialBoard,
  InstitutionalExportAvailability,
  InstitutionalExportManifest,
  InstitutionalExportModeId,
  MediaAsset,
  PublicAchievementProjection,
  PublicAnnouncementProjection,
  PublicCompetitionResultProjection,
  PublicEventProjection,
  SocietyPublication,
  WebsitePublishedManifest,
  WebsiteRelease,
} from '@/types/domain';

export const INSTITUTIONAL_EXPORT_SCHEMA_VERSION = 1;

export const PORTAL_PROVENANCE_REF = {
  portalSubdomain: 'portal.sampriti.live',
  originalWebsiteDomain: 'sampriti.live',
  gitCheckpointTag: 'pre-standalone-portal-deployment-final',
  baselineCommit:
    (import.meta.env.VITE_GIT_COMMIT_SHA || '').trim() ||
    'pre-standalone-portal-deployment-final (parent c9272b3)',
} as const;

export const PORTAL_DEPENDENCY_MANIFEST: Record<string, string> = {
  react: '^18.3.1',
  'react-dom': '^18.3.1',
  'react-router-dom': '^7.1.5',
  firebase: '^11.3.0',
  'lucide-react': '^0.475.0',
  recharts: '^2.15.1',
  vite: '^6.1.0',
  typescript: '^5.7.3',
  vitest: '^5.1.2',
  '@firebase/rules-unit-testing': '^4.0.1',
};

export interface InstitutionalExportModeSpec {
  id: InstitutionalExportModeId;
  number: number;
  title: string;
  summary: string;
  availability: InstitutionalExportAvailability;
  availabilityLabel: string;
  restrictedReason?: string;
  requiresVerifiedSuperAdmin: boolean;
  canDownloadArtifact: boolean;
  downloadLabel?: string;
}

export const INSTITUTIONAL_EXPORT_MODES: InstitutionalExportModeSpec[] = [
  {
    id: 'public_website_with_cms',
    number: 1,
    title: '1. Public Website Source + Latest Published CMS Content',
    summary: 'Combines the recovered original sampriti.live source tree with latest published CMS release JSON.',
    availability: 'restricted_trusted_packager_required',
    availabilityLabel: 'Restricted — Original Site Source & Trusted Runner Required',
    restrictedReason:
      'Original sampriti.live source code has not been recovered into this repository yet, and browser Spark mode cannot assemble authenticated Git source archives. Export the CMS Published Contract JSON or clone from your institutional Git repo.',
    requiresVerifiedSuperAdmin: true,
    canDownloadArtifact: false,
  },
  {
    id: 'standalone_static_snapshot',
    number: 2,
    title: '2. Standalone Static Public Website Snapshot (Offline HTML)',
    summary:
      'Compiles an offline-capable HTML + JSON website snapshot from published CMS releases, pages, publications, editorial boards, events & achievements.',
    availability: 'implemented_client_export',
    availabilityLabel: 'Available Now (Published Content Only • Offline Ready)',
    requiresVerifiedSuperAdmin: true,
    canDownloadArtifact: true,
    downloadLabel: 'Download Offline Static Snapshot (HTML + JSON)',
  },
  {
    id: 'portal_cms_source',
    number: 3,
    title: '3. Management System & CMS Source Code',
    summary: 'Full React + TypeScript + Firebase Rules repository package for portal.sampriti.live.',
    availability: 'restricted_trusted_packager_required',
    availabilityLabel: 'Restricted — Trusted Git Archive / CI Runner Required',
    restrictedReason:
      'Client browsers running on Firebase Spark cannot bundle live Git trees or exclude untracked secrets server-side. Use your institutional Git repository release tag (`pre-stage-3`) via authenticated GitHub archive / CI release.',
    requiresVerifiedSuperAdmin: true,
    canDownloadArtifact: false,
  },
  {
    id: 'institutional_database_export',
    number: 4,
    title: '4. Authorized Institutional Database Export',
    summary:
      'Paginated Stage 2.6 Firestore JSON & CSV export with SHA-256 payload integrity checksums and strict private-contact isolation.',
    availability: 'implemented_client_export',
    availabilityLabel: 'Available Now (Delegated via Backup Centre)',
    requiresVerifiedSuperAdmin: false,
    canDownloadArtifact: true,
    downloadLabel: 'Open Stage 2.6 Backup Centre',
  },
  {
    id: 'available_media_files',
    number: 5,
    title: '5. Available Media & Publication Files',
    summary:
      'Exports published media asset inventory, publication PDF URLs, Hosting asset paths, and CORS-permitted asset links (never draft media).',
    availability: 'implemented_client_export',
    availabilityLabel: 'Available Now (Published Media & PDF Inventory)',
    requiresVerifiedSuperAdmin: true,
    canDownloadArtifact: true,
    downloadLabel: 'Download Published Media & PDF Index',
  },
  {
    id: 'complete_recovery_package',
    number: 6,
    title: '6. Complete Institutional Recovery Package',
    summary:
      'Unified recovery manifest linking source provenance, dependency lock versions, published CMS release, backup summary & disaster recovery instructions.',
    availability: 'partial_client_plus_trusted_runner',
    availabilityLabel: 'Partial Client Manifest (Full Source+Binary Package Requires Trusted Runner)',
    restrictedReason:
      'Browser downloads exclude full Git source tarballs, Auth accounts, and binary Storage backups. Produces an auditable Continuity Manifest + Recovery Runbook JSON without misrepresenting complete DR.',
    requiresVerifiedSuperAdmin: true,
    canDownloadArtifact: true,
    downloadLabel: 'Download Partial Continuity Manifest & Runbook (JSON)',
  },
];

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface StaticSnapshotBuildResult {
  html: string;
  jsonPayload: string;
  checksumSha256: string;
  publishedPagesCount: number;
  publishedPublicationsCount: number;
  publishedBoardsCount: number;
  publishedMediaCount: number;
  releaseId: string;
  releaseNumber: number;
}

/**
 * Compiles a strictly published-only, offline-viewable standalone static HTML snapshot.
 * Zero draft pages, zero private records, and zero continuous Firestore calls required.
 */
export async function compileStandaloneStaticWebsiteSnapshot(params: {
  publishedManifest: WebsitePublishedManifest | null;
  latestRelease: WebsiteRelease | null;
  publications: SocietyPublication[];
  boards: EditorialBoard[];
  mediaAssets: MediaAsset[];
  publicEvents: PublicEventProjection[];
  publicAnnouncements: PublicAnnouncementProjection[];
  publicAchievements: PublicAchievementProjection[];
  publicResults: PublicCompetitionResultProjection[];
  gitRepositoryRef?: string;
}): Promise<StaticSnapshotBuildResult> {
  const pubOnlyPublications = params.publications
    .filter((p) => p.status === 'published')
    .map((p) => sanitizeRecordForExport(p as unknown as Record<string, unknown>));
  const pubOnlyBoards = params.boards
    .filter((b) => b.status === 'published')
    .map((b) => sanitizeRecordForExport(b as unknown as Record<string, unknown>));
  const pubOnlyMedia = params.mediaAssets
    .filter((m) => m.status === 'published')
    .map((m) => sanitizeRecordForExport(m as unknown as Record<string, unknown>));

  const releasePages = params.latestRelease?.pages || [];
  const siteTitle =
    params.latestRelease?.appearance?.siteTitle ||
    params.publishedManifest?.appearance?.siteTitle ||
    'SAMPRITI — The Journal Society';
  const tagline =
    params.latestRelease?.appearance?.tagline ||
    params.publishedManifest?.appearance?.tagline ||
    'Shri Jagannath Medical College & Hospital, Puri';
  const releaseId = params.latestRelease?.id || params.publishedManifest?.currentReleaseId || 'unreleased';
  const releaseNumber = params.latestRelease?.releaseNumber || params.publishedManifest?.currentReleaseNumber || 0;

  const dataPayload = {
    schemaVersion: INSTITUTIONAL_EXPORT_SCHEMA_VERSION,
    releaseId,
    releaseNumber,
    siteTitle,
    pages: releasePages,
    publications: pubOnlyPublications,
    editorialBoards: pubOnlyBoards,
    mediaAssets: pubOnlyMedia,
    publicEvents: params.publicEvents,
    publicAnnouncements: params.publicAnnouncements,
    publicAchievements: params.publicAchievements,
    publicResults: params.publicResults,
  };

  const checksumSha256 = await computePayloadChecksumSha256({
    snapshot: [dataPayload as unknown as Record<string, unknown>],
  });

  const navLinksHtml = (params.latestRelease?.navigation || params.publishedManifest?.navigation || [])
    .filter((item) => item.visible)
    .map((item) => {
      const target =
        item.linkType === 'internal_page'
          ? `#page-${escapeHtml(item.slug || 'home')}`
          : isSafeCmsUrl(item.url || '', false)
            ? escapeHtml(item.url)
            : '#';
      return `<a href="${target}" class="nav-link">${escapeHtml(item.label)}</a>`;
    })
    .join('\n          ');

  const pagesHtml = releasePages
    .map((page) => {
      const sectionsHtml = (page.sections || [])
        .filter((s) => s.visible)
        .map((sec) => {
          const settings = (sec.settings || {}) as Record<string, unknown>;
          const bodyText =
            typeof settings.body === 'string'
              ? `<p>${escapeHtml(settings.body)}</p>`
              : Array.isArray(settings.paragraphs)
                ? settings.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n')
                : '';
          return `<div class="section-card">
            <h3>${escapeHtml(sec.heading || sec.type)}</h3>
            ${sec.subheading ? `<p class="muted">${escapeHtml(sec.subheading)}</p>` : ''}
            ${bodyText}
            <p class="meta">Component: ${escapeHtml(sec.type)}</p>
          </div>`;
        })
        .join('\n');
      return `<section id="page-${escapeHtml(page.slug)}" class="page-block">
        <h2>${escapeHtml(page.title)}${page.isHomepage ? ' <span class="badge">Homepage</span>' : ''}</h2>
        ${sectionsHtml || '<p class="muted">No published sections on this page.</p>'}
      </section>`;
    })
    .join('\n');

  const pubsHtml = pubOnlyPublications
    .map((pub) => {
      const safePdf = isSafeCmsUrl(String(pub.pdfUrl || ''), false)
        ? `<a href="${escapeHtml(pub.pdfUrl)}" target="_blank" rel="noopener noreferrer">Open PDF</a>`
        : '';
      return `<li><strong>${escapeHtml(pub.title)}</strong> (${escapeHtml(pub.category)})${pub.volume ? ` — Vol. ${escapeHtml(pub.volume)}` : ''} ${safePdf}</li>`;
    })
    .join('\n');

  const boardsHtml = pubOnlyBoards
    .map((board) => {
      const count = Array.isArray(board.members) ? board.members.length : 0;
      return `<li><strong>${escapeHtml(board.title)}</strong> (${escapeHtml(board.sessionLabel || board.sessionId)}) — ${count} approved public profile(s)</li>`;
    })
    .join('\n');

  const eventsHtml = params.publicEvents
    .map((ev) => `<li><strong>${escapeHtml(ev.title)}</strong> — ${escapeHtml(ev.startAt)} (${escapeHtml(ev.venue)})</li>`)
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(siteTitle)} — Offline Static Snapshot</title>
  <style>
    body { font-family: Georgia, serif; margin: 0; background: #f7f3ea; color: #102542; line-height: 1.6; }
    header { background: #102542; color: #fff; padding: 28px 24px; }
    nav { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 14px; }
    .nav-link { color: #e3d5bc; text-decoration: none; font-family: sans-serif; font-size: 13px; border: 1px solid rgba(227,213,188,.35); padding: 4px 10px; border-radius: 6px; }
    main { max-width: 960px; margin: 28px auto; padding: 0 20px 60px; }
    .page-block, .archive-card { background: #fff; border: 1px solid #dfd3bd; border-radius: 14px; padding: 22px; margin-bottom: 20px; }
    .section-card { border-top: 1px solid #efe7d8; padding-top: 12px; margin-top: 12px; }
    .badge { font-family: sans-serif; font-size: 11px; background: #e3d5bc; color: #102542; padding: 2px 8px; border-radius: 999px; }
    .muted { color: #52606d; font-size: 14px; }
    .meta { color: #7b8794; font-family: monospace; font-size: 11px; }
    footer { max-width: 960px; margin: 0 auto 36px; padding: 0 20px; font-family: monospace; font-size: 11px; color: #52606d; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(siteTitle)}</h1>
    <p>${escapeHtml(tagline)}</p>
    <nav>${navLinksHtml}</nav>
  </header>
  <main>
    <div class="archive-card">
      <p class="meta">Offline Snapshot • Release #${escapeHtml(releaseNumber)} (${escapeHtml(releaseId)}) • SHA-256 Integrity Checksum: ${escapeHtml(checksumSha256)}</p>
      <p class="muted">Generated from strictly published CMS data. Works offline without continuous Firestore connectivity. Portal admin &amp; auth remain hosted at ${escapeHtml(PORTAL_PROVENANCE_REF.portalSubdomain)}.</p>
    </div>
    ${pagesHtml || '<div class="archive-card"><p>No published pages recorded in this snapshot.</p></div>'}
    <div class="archive-card">
      <h2>Published Publications (${pubOnlyPublications.length})</h2>
      <ul>${pubsHtml || '<li class="muted">None published yet.</li>'}</ul>
    </div>
    <div class="archive-card">
      <h2>Published Editorial Boards (${pubOnlyBoards.length})</h2>
      <ul>${boardsHtml || '<li class="muted">None published yet.</li>'}</ul>
    </div>
    <div class="archive-card">
      <h2>Published Events (${params.publicEvents.length})</h2>
      <ul>${eventsHtml || '<li class="muted">No public events recorded.</li>'}</ul>
    </div>
  </main>
  <footer>
    Provenance: ${escapeHtml(params.gitRepositoryRef || 'Institutionally governed Git repository')} • Tag ${escapeHtml(PORTAL_PROVENANCE_REF.gitCheckpointTag)} (${escapeHtml(PORTAL_PROVENANCE_REF.baselineCommit)}) • Integrity SHA-256 (not cryptographic signature): ${escapeHtml(checksumSha256)}
  </footer>
</body>
</html>`;

  return {
    html,
    jsonPayload: JSON.stringify(
      {
        exportSchemaVersion: INSTITUTIONAL_EXPORT_SCHEMA_VERSION,
        provenance: {
          ...PORTAL_PROVENANCE_REF,
          gitRepositoryRef: params.gitRepositoryRef || 'Unconfigured (register in Institutional Asset Register)',
          checksumSha256,
          checksumNote: 'Integrity check only — not proof of cryptographic authenticity.',
          dependencyManifest: PORTAL_DEPENDENCY_MANIFEST,
        },
        publishedData: dataPayload,
      },
      null,
      2,
    ),
    checksumSha256,
    publishedPagesCount: releasePages.length,
    publishedPublicationsCount: pubOnlyPublications.length,
    publishedBoardsCount: pubOnlyBoards.length,
    publishedMediaCount: pubOnlyMedia.length,
    releaseId,
    releaseNumber,
  };
}

export async function buildPublishedMediaInventoryExport(params: {
  mediaAssets: MediaAsset[];
  publications: SocietyPublication[];
}): Promise<{
  inventory: Array<Record<string, unknown>>;
  checksumSha256: string;
  excludedDraftCount: number;
}> {
  const publishedMedia = params.mediaAssets.filter((m) => m.status === 'published');
  const excludedDraftCount = params.mediaAssets.length - publishedMedia.length;
  const inventory: Array<Record<string, unknown>> = publishedMedia.map((asset) => ({
    id: asset.id,
    title: asset.title,
    assetType: asset.assetType,
    folder: asset.folder,
    sourceType: String(asset.sourceType),
    storagePath: asset.storagePath || '',
    url: isSafeCmsUrl(asset.url, false) ? asset.url : '',
    contentType: asset.contentType,
    sizeBytes: asset.sizeBytes,
    attribution: asset.attribution || '',
    altText: asset.altText,
  }));

  for (const pub of params.publications.filter((p) => p.status === 'published')) {
    if (pub.pdfUrl && isSafeCmsUrl(pub.pdfUrl, false)) {
      inventory.push({
        id: `pub_pdf_${pub.id}`,
        title: `${pub.title} (Publication PDF)`,
        assetType: 'publication_pdf',
        folder: 'publications',
        sourceType: pub.pdfUrl.startsWith('/') ? 'hosting_static' : pub.pdfSourceType,
        storagePath: pub.pdfAssetId ? `linked_asset:${pub.pdfAssetId}` : '',
        url: pub.pdfUrl,
        contentType: 'application/pdf',
        sizeBytes: 0,
        attribution: (pub.authors || []).join(', '),
        altText: pub.title,
      });
    }
  }

  const checksumSha256 = await computePayloadChecksumSha256({ mediaInventory: inventory });
  return { inventory, checksumSha256, excludedDraftCount };
}

export function buildExportRecoveryInstructions(mode: InstitutionalExportModeId): string[] {
  const common = [
    'Verify SHA-256 integrity checksum matches the immutable export_manifests entry logged in System & Recovery.',
    'Do not commit .env.local, functions/.env, .firebaserc, or service-account JSON keys into Git or exported archives.',
  ];
  if (mode === 'standalone_static_snapshot') {
    return [
      'Open the exported .html snapshot directly in any browser for offline verification (requires zero Firestore connectivity).',
      'To host statically on Firebase Hosting or static CDN, serve the HTML and verify external/Hosting media URLs resolve over HTTPS.',
      ...common,
    ];
  }
  if (mode === 'available_media_files') {
    return [
      'Public media & publication PDF URLs listed in the inventory can be archived using automated Hosting/CLI scripts or gsutil sync.',
      'Draft media under /cms_media/draft/* is intentionally excluded from public export manifests.',
      ...common,
    ];
  }
  return [
    `Retrieve authoritative portal source from the configured Git repository using tag "${PORTAL_PROVENANCE_REF.gitCheckpointTag}" (commit ${PORTAL_PROVENANCE_REF.baselineCommit}).`,
    'Restore application configuration drafts via Recovery Centre, and use trusted gcloud/firebase CLI procedures in BACKUP_AND_DISASTER_RECOVERY_GUIDE.md for complete Firestore/Storage restoration.',
    ...common,
  ];
}

export function buildClientExportManifestRecord(params: {
  id: string;
  mode: InstitutionalExportModeId;
  availabilityStatus: InstitutionalExportAvailability;
  gitRepositoryRef: string;
  cmsReleaseId?: string;
  cmsReleaseNumber?: number;
  checksumSha256: string;
  fileInventory: InstitutionalExportManifest['fileInventory'];
  exportedByUid: string;
  exportedByEmail: string;
}): InstitutionalExportManifest {
  return {
    id: params.id,
    exportSchemaVersion: INSTITUTIONAL_EXPORT_SCHEMA_VERSION,
    mode: params.mode,
    availabilityStatus: params.availabilityStatus,
    portalSubdomain: PORTAL_PROVENANCE_REF.portalSubdomain,
    originalWebsiteDomain: PORTAL_PROVENANCE_REF.originalWebsiteDomain,
    gitRepositoryRef: params.gitRepositoryRef,
    gitCheckpointTag: PORTAL_PROVENANCE_REF.gitCheckpointTag,
    cmsReleaseId: params.cmsReleaseId,
    cmsReleaseNumber: params.cmsReleaseNumber,
    checksumSha256: params.checksumSha256,
    checksumScopeNote:
      'SHA-256 checksum checks payload integrity against this manifest only — it is not proof of external cryptographic authenticity.',
    fileInventory: params.fileInventory,
    dependencyManifest: PORTAL_DEPENDENCY_MANIFEST,
    recoveryInstructions: buildExportRecoveryInstructions(params.mode),
    exportedAt: new Date().toISOString(),
    exportedByUid: params.exportedByUid,
    exportedByEmail: params.exportedByEmail,
  };
}
