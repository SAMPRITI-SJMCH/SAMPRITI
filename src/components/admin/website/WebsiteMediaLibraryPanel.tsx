import React, { useMemo, useState } from 'react';
import { Folder, Image as ImageIcon, Link2, Lock, Rocket, ShieldCheck, Trash2, Upload } from 'lucide-react';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { backendApi } from '@/services/functions/backendApi';
import { maybeCompressImageForCms } from '@/config/websiteEngine';
import type { MediaAsset, MediaAssetType } from '@/types/domain';

interface WebsiteMediaLibraryPanelProps {
  mediaAssets: MediaAsset[];
  canManageMedia: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

const ASSET_TYPES: Array<{ id: MediaAssetType; label: string }> = [
  { id: 'image', label: 'General Image' },
  { id: 'logo', label: 'Logo / Emblem' },
  { id: 'banner', label: 'Website Banner' },
  { id: 'event_photo', label: 'Event Photograph' },
  { id: 'publication_pdf', label: 'Publication PDF' },
  { id: 'document', label: 'Supported Document' },
];

export const WebsiteMediaLibraryPanel: React.FC<WebsiteMediaLibraryPanelProps> = ({
  mediaAssets,
  canManageMedia,
  busy,
  runAction,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | MediaAssetType>('all');
  const [folderFilter, setFolderFilter] = useState('all');

  const [title, setTitle] = useState('');
  const [assetType, setAssetType] = useState<MediaAssetType>('event_photo');
  const [folder, setFolder] = useState('symposium');
  const [altText, setAltText] = useState('');
  const [caption, setCaption] = useState('');
  const [attribution, setAttribution] = useState('');
  const [sourceType, setSourceType] = useState<'storage' | 'external_url'>(
    STORAGE_UPLOADS_ENABLED ? 'storage' : 'external_url',
  );
  const [initialStatus, setInitialStatus] = useState<'draft' | 'published'>('draft');
  const [compressImage, setCompressImage] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState('');

  const folders = useMemo(
    () => Array.from(new Set(mediaAssets.map((a) => a.folder).filter(Boolean))),
    [mediaAssets],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mediaAssets.filter((a) => {
      if (typeFilter !== 'all' && a.assetType !== typeFilter) return false;
      if (folderFilter !== 'all' && a.folder !== folderFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.altText.toLowerCase().includes(q) ||
        (a.caption || '').toLowerCase().includes(q)
      );
    });
  }, [mediaAssets, typeFilter, folderFilter, search]);

  const handleUpload = (e: React.FormEvent) => {
    e.preventDefault();
    void runAction(async () => {
      let uploadFile = file || undefined;
      let dims: { width?: number; height?: number; compressed: boolean } = { compressed: false };
      if (sourceType === 'storage' && uploadFile && compressImage && uploadFile.type.startsWith('image/')) {
        const res = await maybeCompressImageForCms(uploadFile);
        uploadFile = res.file;
        dims = { width: res.width, height: res.height, compressed: res.compressed };
      }
      const created = await backendApi.uploadOrRegisterMediaAsset({
        title,
        assetType,
        folder,
        caption,
        altText,
        attribution,
        status: initialStatus,
        sourceType,
        file: uploadFile,
        width: dims.width,
        height: dims.height,
        compressedClientSide: dims.compressed,
        externalUrl,
      });
      setTitle('');
      setAltText('');
      setCaption('');
      setAttribution('');
      setFile(null);
      setExternalUrl('');
      return `Added media asset (${created.assetId})${dims.compressed ? ' with client optimization' : ''}.`;
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3.5 text-xs text-navy-900 flex flex-wrap items-start gap-2.5">
        <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700" />
        <div className="space-y-0.5">
          <p className="font-bold">Draft vs. Public Media Isolation &amp; Production Storage Note</p>
          <p className="text-[11px] leading-relaxed">
            Draft Storage files reside under private <code>/cms_media/draft/</code> paths and do not mint public download URLs until explicitly promoted to <strong>Published</strong> (<code>/cms_media/public/</code>). Live Firebase Storage production uploads require a provisioned Storage bucket; curated HTTPS external URLs remain available as a verified alternative (external URLs depend on third-party uptime and are not permanent Storage backups).
          </p>
        </div>
      </div>

      {canManageMedia && (
        <form onSubmit={handleUpload} className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4 text-xs">
          <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
            <Upload className="h-4 w-4" /> Add Asset to Central Media Library
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Asset Title *</label>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Asset Category</label>
              <select value={assetType} onChange={(e) => setAssetType(e.target.value as MediaAssetType)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
                {ASSET_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Folder</label>
              <input value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="banners, symposium, issues" className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Accessible Alt Text *</label>
              <input required value={altText} onChange={(e) => setAltText(e.target.value)} placeholder="Concise description for screen readers" className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Caption</label>
              <input value={caption} onChange={(e) => setCaption(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Credit / Attribution</label>
              <input value={attribution} onChange={(e) => setAttribution(e.target.value)} placeholder="Photographer / Designer" className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Storage Method</label>
              <select value={sourceType} onChange={(e) => setSourceType(e.target.value as 'storage' | 'external_url')} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
                <option value="storage" disabled={!STORAGE_UPLOADS_ENABLED}>
                  {STORAGE_UPLOADS_ENABLED
                    ? 'Upload File (Firebase Storage)'
                    : 'Upload File (Disabled on Spark — Storage Bucket Unprovisioned)'}
                </option>
                <option value="external_url">Safe External HTTPS URL / Hosting Path</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Visibility</label>
              <select value={initialStatus} onChange={(e) => setInitialStatus(e.target.value as 'draft' | 'published')} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
                <option value="draft">Draft Only (Private until approved)</option>
                <option value="published">Approve for Public Website</option>
              </select>
            </div>
            <div className="flex items-end">
              {sourceType === 'storage' ? (
                <label className="inline-flex items-center gap-1.5 font-semibold text-navy-900 pb-1.5">
                  <input type="checkbox" checked={compressImage} onChange={(e) => setCompressImage(e.target.checked)} />
                  Optimize large images before upload
                </label>
              ) : null}
            </div>
          </div>

          {sourceType === 'storage' ? (
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf,text/plain,.doc,.docx"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-700"
            />
          ) : (
            <input
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          )}

          <button type="submit" disabled={busy} className="btn-primary py-2 px-4 text-xs">
            Save Asset to Library
          </button>
        </form>
      )}

      {/* Search & Gallery Browser */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title, caption, alt text..." className="sm:col-span-2 rounded-xl border border-beige-300 px-3 py-1.5" />
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'all' | MediaAssetType)} className="rounded-xl border border-beige-300 px-2.5 py-1.5">
            <option value="all">All Media Types</option>
            {ASSET_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
          <select value={folderFilter} onChange={(e) => setFolderFilter(e.target.value)} className="rounded-xl border border-beige-300 px-2.5 py-1.5">
            <option value="all">All Folders</option>
            {folders.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((asset) => {
            const totalRefs =
              asset.usedByPages.length +
              asset.usedByPublications.length +
              asset.usedByBoards.length +
              asset.activePublishedReleaseRefs;
            return (
              <div key={asset.id} className="rounded-xl border border-beige-300 bg-beige-50/40 overflow-hidden flex flex-col justify-between text-xs">
                <div>
                  {asset.url && asset.contentType.startsWith('image/') ? (
                    <img src={asset.url} alt={asset.altText} className="h-36 w-full object-cover" />
                  ) : (
                    <div className="h-28 bg-beige-100 flex flex-col items-center justify-center text-navy-800 text-[11px] gap-1">
                      {asset.sourceType === 'external_url' ? <Link2 className="h-5 w-5" /> : <ImageIcon className="h-5 w-5" />}
                      <span>{asset.status === 'draft' && asset.sourceType === 'storage' ? 'Private Draft Storage File' : asset.contentType}</span>
                    </div>
                  )}
                  <div className="p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-navy-900 truncate">{asset.title}</p>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        asset.status === 'published' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
                      }`}>
                        {asset.status}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 flex items-center gap-1">
                      <Folder className="h-3 w-3" /> {asset.folder} • {Math.round((asset.sizeBytes || 0) / 1024)} KB
                    </p>
                    <p className="text-[11px] text-slate-600 line-clamp-2">{asset.caption || asset.altText}</p>
                    <p className="text-[10px] text-navy-800 pt-1">
                      Refs: {asset.usedByPages.length} pages • {asset.usedByPublications.length} pubs • {asset.usedByBoards.length} boards
                    </p>
                  </div>
                </div>
                {canManageMedia && (
                  <div className="px-3 py-2 border-t border-beige-200 bg-white flex items-center justify-between gap-2">
                    {asset.status !== 'published' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.publishMediaAsset({ assetId: asset.id });
                            return `Promoted "${asset.title}" to Approved Public Media.`;
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline"
                      >
                        <Rocket className="h-3 w-3" /> Approve Public
                      </button>
                    ) : (
                      <span className="text-[10px] text-emerald-700 font-semibold">Publicly Usable</span>
                    )}

                    {totalRefs > 0 || asset.status === 'published' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-500" title="Referenced or published assets cannot be deleted">
                        <Lock className="h-3 w-3" /> Protected
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.deleteMediaAsset({ assetId: asset.id });
                            return `Deleted unused draft asset "${asset.title}".`;
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
