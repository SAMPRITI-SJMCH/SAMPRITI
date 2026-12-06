import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, History, Lock, Rocket, RotateCcw } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { validateWebsiteForPublish } from '@/config/websiteEngine';
import type { MediaAsset, WebsiteDraftConfig, WebsitePage, WebsitePublishedManifest, WebsiteRelease } from '@/types/domain';

interface WebsitePublishingHistoryPanelProps {
  draftConfig: WebsiteDraftConfig | null;
  publishedManifest: WebsitePublishedManifest | null;
  releases: WebsiteRelease[];
  pages: WebsitePage[];
  mediaAssets: MediaAsset[];
  canPublishWebsite: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

export const WebsitePublishingHistoryPanel: React.FC<WebsitePublishingHistoryPanelProps> = ({
  draftConfig,
  publishedManifest,
  releases,
  pages,
  mediaAssets,
  canPublishWebsite,
  busy,
  runAction,
}) => {
  const [changeSummary, setChangeSummary] = useState('');
  const [confirmChecked, setConfirmChecked] = useState(false);

  const validation = useMemo(() => {
    if (!draftConfig) return null;
    return validateWebsiteForPublish({ draft: draftConfig, pages, mediaAssets });
  }, [draftConfig, pages, mediaAssets]);

  return (
    <div className="space-y-6 text-xs">
      {/* Pre-Publish Validation Checklist & Release Action */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
          <div>
            <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
              <Rocket className="h-4 w-4" /> Atomic Website Publication
            </h3>
            <p className="text-[11px] text-slate-600">
              Current Live Release: <strong>{publishedManifest ? `v${publishedManifest.currentReleaseNumber}` : 'None Published Yet'}</strong>
            </p>
          </div>
        </div>

        {!canPublishWebsite && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 flex items-start gap-2">
            <Lock className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Separate Publishing Authority Required</p>
              <p className="text-[11px]">
                You can prepare pages, media, and drafts, while publishing releases requires Super Admin status or an explicit <code>cms.publish</code> role permission grant.
              </p>
            </div>
          </div>
        )}

        {validation && (
          <div className="space-y-2">
            {validation.errors.length === 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                <span>
                  Pre-publish validation passed ({validation.activePageCount} active pages, {validation.referencedMediaAssetIds.length} verified media links, zero broken navigation targets).
                </span>
              </div>
            ) : (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5"><AlertTriangle className="h-4 w-4" /> Resolve before publishing:</p>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                  {validation.errors.map((err, i) => <li key={i}>{err}</li>)}
                </ul>
              </div>
            )}

            {validation.warnings.map((w, i) => (
              <p key={i} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                Note: {w}
              </p>
            ))}
          </div>
        )}

        {canPublishWebsite && validation && (
          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Release Change Summary *
              </label>
              <input
                value={changeSummary}
                onChange={(e) => setChangeSummary(e.target.value)}
                placeholder="e.g., Published Volume 4 landing page, editorial board & gallery"
                className="w-full rounded-xl border border-beige-300 px-3 py-2"
              />
            </div>
            <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
              <input type="checkbox" checked={confirmChecked} onChange={(e) => setConfirmChecked(e.target.checked)} />
              Confirm atomic publication of all active pages, navigation, SEO, and approved media references
            </label>
            <div>
              <button
                type="button"
                disabled={busy || !validation.valid || !confirmChecked || changeSummary.trim().length < 3}
                onClick={() =>
                  void runAction(async () => {
                    const res = await backendApi.publishWebsiteRelease({
                      changeSummary,
                      expectedReleaseNumber: publishedManifest?.currentReleaseNumber ?? 0,
                    });
                    setChangeSummary('');
                    setConfirmChecked(false);
                    return `Published Website Release v${res.releaseNumber} (${res.releaseId}) cleanly.`;
                  })
                }
                className="btn-primary py-2 px-5 text-xs disabled:opacity-50"
              >
                <Rocket className="h-3.5 w-3.5" /> Publish Atomic Release
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Immutable Release History + 1-Click Rollback */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-3">
        <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
          <History className="h-4 w-4" /> Immutable Website Release History ({releases.length})
        </h3>
        <div className="space-y-2">
          {releases.map((rel) => {
            const isCurrent = publishedManifest?.currentReleaseId === rel.id;
            return (
              <div key={rel.id} className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                isCurrent ? 'border-emerald-300 bg-emerald-50/50' : 'border-beige-200 bg-beige-50/40'
              }`}>
                <div className="space-y-0.5">
                  <p className="font-bold text-navy-900">
                    Release v{rel.releaseNumber}{' '}
                    {isCurrent && <span className="ml-1 rounded-full bg-emerald-700 px-2 py-0.5 text-[10px] text-white">ACTIVE</span>}
                    {rel.rolledBackFromReleaseId && <span className="ml-1 text-[10px] text-amber-800">(Rollback)</span>}
                  </p>
                  <p className="text-[11px] text-slate-700">{rel.changeSummary}</p>
                  <p className="text-[10px] text-slate-500">
                    Published by {rel.publishedByName} • {new Date(rel.publishedAt).toLocaleString('en-IN')} • {rel.pages.length} pages
                  </p>
                </div>
                {canPublishWebsite && !isCurrent && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(async () => {
                        const out = await backendApi.rollbackWebsiteRelease({
                          targetReleaseId: rel.id,
                          reason: `Rollback to Release v${rel.releaseNumber}`,
                        });
                        return `Rolled back public website by creating new Release v${out.releaseNumber} from v${rel.releaseNumber}.`;
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-navy-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-navy-900 hover:bg-navy-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> 1-Click Rollback
                  </button>
                )}
              </div>
            );
          })}
          {releases.length === 0 && (
            <p className="text-slate-500 py-4 text-center">No website releases published yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};
