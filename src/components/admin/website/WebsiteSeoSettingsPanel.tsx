import React, { useEffect, useState } from 'react';
import { Globe, Save, Search } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { buildSitemapUrls } from '@/config/websiteEngine';
import type { MediaAsset, WebsiteDraftConfig, WebsitePage, WebsitePublishedManifest } from '@/types/domain';

interface WebsiteSeoSettingsPanelProps {
  draftConfig: WebsiteDraftConfig | null;
  publishedManifest: WebsitePublishedManifest | null;
  pages: WebsitePage[];
  mediaAssets: MediaAsset[];
  canEditContent: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

export const WebsiteSeoSettingsPanel: React.FC<WebsiteSeoSettingsPanelProps> = ({
  draftConfig,
  publishedManifest,
  pages,
  mediaAssets,
  canEditContent,
  busy,
  runAction,
}) => {
  const [localDraft, setLocalDraft] = useState<WebsiteDraftConfig | null>(draftConfig);
  const [loadedRevision, setLoadedRevision] = useState<number | null>(draftConfig?.draftRevision || null);

  useEffect(() => {
    if (draftConfig && (!localDraft || draftConfig.draftRevision !== loadedRevision)) {
      setLocalDraft(draftConfig);
      setLoadedRevision(draftConfig.draftRevision);
    }
  }, [draftConfig, loadedRevision, localDraft]);

  if (!localDraft) {
    return <p className="text-xs text-slate-500">Initialize Website Workspace first.</p>;
  }

  const imageAssets = mediaAssets.filter((m) => m.status !== 'archived' && m.assetType !== 'publication_pdf');
  const activePages = pages.filter((p) => p.status !== 'archived');
  const sitemapUrls = buildSitemapUrls(publishedManifest, localDraft.seo.canonicalBaseUrl);

  return (
    <div className="space-y-6 text-xs">
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
          <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
            <Search className="h-4 w-4" /> SEO, Canonical Base &amp; Search Indexing Policy
          </h3>
          {canEditContent && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAction(async () => {
                  const res = await backendApi.saveWebsiteDraftConfig({
                    draft: localDraft,
                    expectedDraftRevision: loadedRevision,
                    dirtySection: 'seo_settings',
                  });
                  setLoadedRevision(res.draftRevision);
                  return `Saved SEO settings draft (rev ${res.draftRevision}).`;
                })
              }
              className="btn-primary py-1.5 px-4 text-xs"
            >
              <Save className="h-3.5 w-3.5" /> Save SEO Draft
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Page Title Pattern</label>
            <input
              value={localDraft.seo.titleTemplate}
              onChange={(e) => setLocalDraft({ ...localDraft, seo: { ...localDraft.seo, titleTemplate: e.target.value } })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Canonical Website URL Base</label>
            <input
              value={localDraft.seo.canonicalBaseUrl}
              onChange={(e) => setLocalDraft({ ...localDraft, seo: { ...localDraft.seo, canonicalBaseUrl: e.target.value } })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Default Meta Description</label>
            <textarea
              rows={2}
              value={localDraft.seo.defaultDescription}
              onChange={(e) => setLocalDraft({ ...localDraft, seo: { ...localDraft.seo, defaultDescription: e.target.value } })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Default Social Share Image (OpenGraph)</label>
            <select
              value={localDraft.seo.defaultSocialImageAssetId || ''}
              onChange={(e) => {
                const chosen = imageAssets.find((m) => m.id === e.target.value);
                setLocalDraft({
                  ...localDraft,
                  seo: {
                    ...localDraft.seo,
                    defaultSocialImageAssetId: e.target.value,
                    defaultSocialImageUrl: chosen?.url || '',
                  },
                });
              }}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            >
              <option value="">None Selected</option>
              {imageAssets.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.status})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Search Engine Indexing</label>
            <select
              value={localDraft.seo.robotsPolicy}
              onChange={(e) =>
                setLocalDraft({
                  ...localDraft,
                  seo: {
                    ...localDraft.seo,
                    robotsPolicy: e.target.value as 'index,follow' | 'noindex,nofollow',
                    allowIndexing: e.target.value === 'index,follow',
                  },
                })
              }
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            >
              <option value="index,follow">Allow Search Indexing (index, follow)</option>
              <option value="noindex,nofollow">Hide Whole Site from Search Engines (noindex)</option>
            </select>
          </div>
        </div>
      </div>

      {/* Sitemap Data Contract & Per-Page Audit */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-3">
        <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
          <Globe className="h-4 w-4" /> Sitemap Data Contract &amp; Page Indexing Status
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-beige-200 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="py-2 pr-3">Page</th>
                <th className="py-2 pr-3">Canonical Path</th>
                <th className="py-2 pr-3">Meta Title</th>
                <th className="py-2">Indexing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-100">
              {activePages.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 pr-3 font-semibold text-navy-900">{p.title}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">/{p.slug}</td>
                  <td className="py-2 pr-3 text-slate-600">{p.seo.metaTitle || 'Inherits Global'}</td>
                  <td className="py-2">{p.seo.noIndex ? 'noindex' : 'indexable'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {sitemapUrls.length > 0 && (
          <div className="rounded-xl border border-beige-200 bg-beige-50 p-3 space-y-1">
            <p className="font-bold text-navy-900">Published Sitemap Entries ({sitemapUrls.length})</p>
            <ul className="space-y-0.5 font-mono text-[11px] text-navy-800">
              {sitemapUrls.map((u) => <li key={u}>{u}</li>)}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
