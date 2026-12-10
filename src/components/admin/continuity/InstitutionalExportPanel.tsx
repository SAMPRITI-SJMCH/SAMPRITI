import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileCode2,
  GitBranch,
  Lock,
  PackageCheck,
  ShieldAlert,
} from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import {
  INSTITUTIONAL_EXPORT_MODES,
  PORTAL_DEPENDENCY_MANIFEST,
  PORTAL_PROVENANCE_REF,
} from '@/config/exportEngine';
import type {
  BackupRecord,
  EditorialBoard,
  InstitutionalAssetRecord,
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

interface InstitutionalExportPanelProps {
  isVerifiedSuperAdmin: boolean;
  busy: boolean;
  publishedManifest: WebsitePublishedManifest | null;
  latestRelease: WebsiteRelease | null;
  publications: SocietyPublication[];
  boards: EditorialBoard[];
  mediaAssets: MediaAsset[];
  publicEvents: PublicEventProjection[];
  publicAnnouncements: PublicAnnouncementProjection[];
  publicAchievements: PublicAchievementProjection[];
  publicResults: PublicCompetitionResultProjection[];
  backupRecords: BackupRecord[];
  assetRecords: InstitutionalAssetRecord[];
  exportManifests: InstitutionalExportManifest[];
  runAction: (fn: () => Promise<string>) => Promise<void>;
  onOpenBackupCentre: () => void;
}

function downloadArtifactFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const InstitutionalExportPanel: React.FC<InstitutionalExportPanelProps> = ({
  isVerifiedSuperAdmin,
  busy,
  publishedManifest,
  latestRelease,
  publications,
  boards,
  mediaAssets,
  publicEvents,
  publicAnnouncements,
  publicAchievements,
  publicResults,
  backupRecords,
  assetRecords,
  exportManifests,
  runAction,
  onOpenBackupCentre,
}) => {
  const defaultRepoAsset = assetRecords.find((a) => a.category === 'git_repository');
  const [gitRepoInput, setGitRepoInput] = useState(defaultRepoAsset?.identifier || '');
  const [showDependencies, setShowDependencies] = useState(false);

  const handleModeExport = (mode: InstitutionalExportModeId) => {
    if (mode === 'institutional_database_export') {
      onOpenBackupCentre();
      return;
    }
    void runAction(async () => {
      const res = await backendApi.executeInstitutionalExport({
        mode,
        gitRepositoryRef: gitRepoInput,
        publishedManifest,
        latestRelease,
        publications,
        boards,
        mediaAssets,
        publicEvents,
        publicAnnouncements,
        publicAchievements,
        publicResults,
        latestBackupRecord: backupRecords[0] || null,
        assetRecords,
      });
      for (const f of res.files) {
        downloadArtifactFile(f.filename, f.content, f.mimeType);
      }
      return `Recorded export manifest ${res.manifest.id} (SHA-256: ${res.manifest.checksumSha256.slice(0, 12)}…) and downloaded ${res.files.length} file(s).`;
    });
  };

  return (
    <div className="space-y-5">
      <div className="portal-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <Archive className="h-5 w-5 text-navy-800" />
              Institutional Source &amp; Data Portability Centre
            </h3>
            <p className="text-xs text-slate-600 mt-1 max-w-3xl">
              Preserves long-term institutional custody across 6 export modes for{' '}
              <code>{PORTAL_PROVENANCE_REF.portalSubdomain}</code> while retaining{' '}
              <code>{PORTAL_PROVENANCE_REF.originalWebsiteDomain}</code>. Unavailable server-packaged
              source modes are explicitly restricted rather than simulated with misleading downloads.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDependencies((v) => !v)}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            {showDependencies ? 'Hide Dependency Manifest' : 'View Dependency Manifest'}
          </button>
        </div>

        <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-4 text-xs text-navy-900 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold flex items-center gap-1.5">
              <GitBranch className="h-4 w-4 text-navy-700" />
              Authoritative Git Provenance: Tag <code>{PORTAL_PROVENANCE_REF.gitCheckpointTag}</code> (Commit{' '}
              <code>{PORTAL_PROVENANCE_REF.baselineCommit}</code>)
            </span>
            <span className="font-mono text-[11px] text-slate-700">
              CMS Release: #{latestRelease?.releaseNumber || publishedManifest?.currentReleaseNumber || 0} (
              {latestRelease?.id || publishedManifest?.currentReleaseId || 'unreleased'})
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Institutionally Controlled Git Repository Reference (No Tokens/Credentials)
              </label>
              <input
                value={gitRepoInput}
                onChange={(e) => setGitRepoInput(e.target.value)}
                placeholder="https://github.com/<org>/sampriti-portal"
                className="input-field bg-white"
              />
            </div>
            <div className="rounded-lg border border-beige-300 bg-white p-2.5 font-mono text-[11px] text-slate-700">
              <p className="font-bold text-navy-900 font-sans text-[11px]">Trusted CLI Source Archive:</p>
              <code>git archive --format=zip --output=sampriti-portal.zip {PORTAL_PROVENANCE_REF.gitCheckpointTag}</code>
            </div>
          </div>
        </div>

        {showDependencies && (
          <div className="rounded-xl border border-beige-300 bg-beige-50 p-4 text-xs space-y-2">
            <p className="font-bold text-navy-900">Pinned Portal Dependency Manifest (package.json summary)</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2 font-mono text-[11px]">
              {Object.entries(PORTAL_DEPENDENCY_MANIFEST).map(([pkg, ver]) => (
                <div key={pkg} className="rounded-lg border border-beige-200 bg-white px-2.5 py-1.5">
                  <span className="font-semibold text-navy-900">{pkg}</span>: {ver}
                </div>
              ))}
            </div>
          </div>
        )}

        {!isVerifiedSuperAdmin ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 flex items-start gap-2.5">
            <Lock className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Verified Active Super Admin Authority Required</p>
              <p className="mt-0.5">
                Institutional export manifests, static website snapshots, and media/recovery packages are restricted strictly to active, email-verified Super Admin accounts and enforced in Firestore Security Rules (<code>export_manifests</code>).
              </p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {INSTITUTIONAL_EXPORT_MODES.map((spec) => {
              const isRestricted = spec.availability === 'restricted_trusted_packager_required';
              const isPartial = spec.availability === 'partial_client_plus_trusted_runner';
              const cardBorder = isRestricted
                ? 'border-slate-300 bg-slate-50/80'
                : isPartial
                  ? 'border-amber-300 bg-amber-50/50'
                  : 'border-emerald-200 bg-white';
              const badgeCls = isRestricted
                ? 'bg-slate-200 text-slate-800'
                : isPartial
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-emerald-100 text-emerald-900';

              return (
                <div key={spec.id} className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${cardBorder}`}>
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="font-bold text-sm text-navy-900">{spec.title}</h4>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${badgeCls}`}>
                        {isRestricted ? 'Restricted' : isPartial ? 'Partial Manifest' : 'Available'}
                      </span>
                    </div>
                    <p className="text-[11px] font-semibold text-navy-700">{spec.availabilityLabel}</p>
                    <p className="text-slate-700 leading-relaxed">{spec.summary}</p>
                    {spec.restrictedReason && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/80 p-2.5 text-[11px] text-amber-950 flex items-start gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
                        <span>{spec.restrictedReason}</span>
                      </div>
                    )}
                  </div>

                  <div className="pt-1">
                    {spec.canDownloadArtifact && spec.downloadLabel ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleModeExport(spec.id)}
                        className="btn-primary text-xs w-full justify-center"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {spec.downloadLabel}
                      </button>
                    ) : (
                      <div className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5" />
                        Unavailable Without Trusted Git/CI Packager
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {isVerifiedSuperAdmin && (
        <div className="portal-card p-6 space-y-3">
          <h4 className="font-serif text-lg font-bold text-navy-900 flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-navy-800" />
            Immutable Institutional Export Manifests ({exportManifests.length})
          </h4>
          <p className="text-[11px] text-slate-600">
            Every exported snapshot/index records provenance and a SHA-256 payload integrity checksum (integrity check only, not proof of external cryptographic authenticity).
          </p>
          <div className="divide-y divide-beige-100 text-xs">
            {exportManifests.map((m) => (
              <div key={m.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="font-semibold text-navy-900">
                    {m.id} • {m.mode} • Tag <code>{m.gitCheckpointTag}</code>
                    {m.cmsReleaseNumber ? ` • Release #${m.cmsReleaseNumber}` : ''}
                  </p>
                  <p className="text-slate-600">
                    By {m.exportedByEmail || m.exportedByUid} on {new Date(m.exportedAt).toLocaleString('en-IN')}
                  </p>
                  <p className="font-mono text-[10px] text-slate-500">
                    SHA-256: {m.checksumSha256.slice(0, 32)}… • Inventory items: {m.fileInventory.length}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 self-start">
                  <CheckCircle2 className="h-3 w-3" /> Integrity Logged
                </span>
              </div>
            ))}
            {exportManifests.length === 0 && (
              <p className="py-4 text-center text-slate-500">No Institutional Export Centre packages generated yet.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
