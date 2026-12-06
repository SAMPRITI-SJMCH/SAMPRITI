import React, { useMemo, useState } from 'react';
import { BookOpen, Plus, Save, Star, Trash2 } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import type {
  AcademicSession,
  CmsPublishStatus,
  MediaAsset,
  SocietyPublication,
} from '@/types/domain';

interface WebsitePublicationsPanelProps {
  publications: SocietyPublication[];
  mediaAssets: MediaAsset[];
  sessions: AcademicSession[];
  activeSessionId?: string;
  canManagePublications: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

const PUBLICATION_CATEGORIES = [
  { id: 'annual_magazine', label: 'Annual College Magazine' },
  { id: 'journal_issue', label: 'Journal Issue' },
  { id: 'newsletter', label: 'Newsletter' },
  { id: 'article', label: 'Article' },
  { id: 'research_publication', label: 'Research Publication' },
  { id: 'custom', label: 'Custom Category' },
];

export const WebsitePublicationsPanel: React.FC<WebsitePublicationsPanelProps> = ({
  publications,
  mediaAssets,
  sessions,
  activeSessionId,
  canManagePublications,
  busy,
  runAction,
}) => {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('journal_issue');
  const [customCategoryLabel, setCustomCategoryLabel] = useState('');
  const [volume, setVolume] = useState('Vol. 4');
  const [issueNumber, setIssueNumber] = useState('Issue 1');
  const [publicationDate, setPublicationDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [authorsText, setAuthorsText] = useState('');
  const [coverImageAssetId, setCoverImageAssetId] = useState('');
  const [pdfSourceType, setPdfSourceType] = useState<'media_asset' | 'external_url' | 'none'>('media_asset');
  const [pdfAssetId, setPdfAssetId] = useState('');
  const [pdfUrl, setPdfUrl] = useState('');
  const [featured, setFeatured] = useState(false);
  const [status, setStatus] = useState<CmsPublishStatus>('draft');
  const [sessionId, setSessionId] = useState(activeSessionId || '2026-2027');
  const [toc, setToc] = useState<Array<{ id: string; title: string; authors: string; pageRange?: string }>>([
    { id: 'toc_1', title: 'Editorial Note', authors: 'Editorial Board', pageRange: '1–4' },
  ]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return publications.filter((p) => {
      if (catFilter !== 'all' && p.category !== catFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.authors.some((a) => a.toLowerCase().includes(q))
      );
    });
  }, [publications, catFilter, search]);

  const loadPublication = (pub: SocietyPublication) => {
    setEditingId(pub.id);
    setTitle(pub.title);
    setCategory(pub.category);
    setCustomCategoryLabel(pub.category === 'custom' ? pub.categoryLabel : '');
    setVolume(pub.volume || '');
    setIssueNumber(pub.issueNumber || '');
    setPublicationDate(pub.publicationDate);
    setDescription(pub.description);
    setAuthorsText(pub.authors.join(', '));
    setCoverImageAssetId(pub.coverImageAssetId || '');
    setPdfSourceType(pub.pdfSourceType);
    setPdfAssetId(pub.pdfAssetId || '');
    setPdfUrl(pub.pdfUrl || '');
    setFeatured(pub.featured);
    setStatus(pub.status);
    setSessionId(pub.sessionId || activeSessionId || '2026-2027');
    setToc(pub.tableOfContents || []);
  };

  const imageAssets = mediaAssets.filter(
    (m) => m.status !== 'archived' && (m.assetType === 'image' || m.assetType === 'banner' || m.assetType === 'logo'),
  );
  const pdfAssets = mediaAssets.filter(
    (m) => m.status !== 'archived' && (m.assetType === 'publication_pdf' || m.assetType === 'document'),
  );

  const handleSave = (nextStatus: CmsPublishStatus) => {
    const chosenCat = PUBLICATION_CATEGORIES.find((c) => c.id === category);
    const chosenSession = sessions.find((s) => s.id === sessionId);
    const coverAsset = imageAssets.find((m) => m.id === coverImageAssetId);
    const pdfAsset = pdfAssets.find((m) => m.id === pdfAssetId);

    void runAction(async () => {
      const res = await backendApi.savePublication({
        publicationId: editingId,
        title,
        category,
        categoryLabel: category === 'custom' ? customCategoryLabel || 'Custom Publication' : chosenCat?.label || category,
        volume,
        issueNumber,
        publicationDate,
        description,
        coverImageAssetId: coverImageAssetId || undefined,
        coverImageUrl: coverAsset?.url || undefined,
        pdfSourceType,
        pdfAssetId: pdfSourceType === 'media_asset' ? pdfAssetId || undefined : undefined,
        pdfUrl: pdfSourceType === 'media_asset' ? pdfAsset?.url || '' : pdfSourceType === 'external_url' ? pdfUrl : '',
        authors: authorsText.split(',').map((s) => s.trim()).filter(Boolean),
        tableOfContents: toc,
        featured,
        status: nextStatus,
        sessionId,
        sessionLabel: chosenSession?.label || sessionId,
      });
      setEditingId(res.publicationId);
      setStatus(nextStatus);
      return `Saved publication "${title}" (${nextStatus}).`;
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Left: Filter & Existing Publications */}
      <div className="xl:col-span-5 rounded-2xl border border-beige-300 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
            <BookOpen className="h-4 w-4" /> Publications ({filtered.length})
          </h3>
          {canManagePublications && (
            <button
              type="button"
              onClick={() => {
                setEditingId(undefined);
                setTitle('');
                setDescription('');
                setAuthorsText('');
                setStatus('draft');
              }}
              className="text-xs font-semibold text-navy-800 hover:underline"
            >
              + New Publication
            </button>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or author..."
            className="rounded-xl border border-beige-300 px-3 py-1.5 text-xs"
          />
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-xl border border-beige-300 px-2.5 py-1.5 text-xs"
          >
            <option value="all">All Categories</option>
            {PUBLICATION_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2 max-h-[540px] overflow-y-auto">
          {filtered.map((pub) => (
            <button
              key={pub.id}
              type="button"
              onClick={() => loadPublication(pub)}
              className={`w-full text-left rounded-xl border p-3 transition ${
                editingId === pub.id ? 'border-navy-900 bg-navy-50/70' : 'border-beige-200 bg-beige-50/50 hover:bg-beige-100/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-navy-900 truncate flex items-center gap-1">
                  {pub.featured && <Star className="h-3 w-3 text-amber-600 shrink-0" />}
                  {pub.title}
                </p>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  pub.status === 'published' ? 'bg-emerald-100 text-emerald-900' : 'bg-beige-200 text-navy-800'
                }`}>
                  {pub.status}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                {pub.categoryLabel} {pub.volume ? `• ${pub.volume}` : ''} • {pub.publicationDate}
              </p>
            </button>
          ))}
          {filtered.length === 0 && <p className="py-6 text-center text-xs text-slate-500">No publications yet.</p>}
        </div>
      </div>

      {/* Right: Publication Authoring Form */}
      <div className="xl:col-span-7 rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
          <div>
            <h4 className="font-serif text-base font-bold text-navy-900">
              {editingId ? 'Edit Publication' : 'Create Society Publication'}
            </h4>
            <p className="text-[11px] text-slate-500">Status: <strong className="uppercase">{status}</strong></p>
          </div>
          {canManagePublications && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => handleSave('draft')} className="btn-secondary py-1.5 px-3 text-xs">
                <Save className="h-3.5 w-3.5" /> Save Draft
              </button>
              <button type="button" disabled={busy} onClick={() => handleSave('published')} className="btn-primary py-1.5 px-3 text-xs">
                Publish Issue
              </button>
              {editingId && status !== 'archived' && (
                <button type="button" disabled={busy} onClick={() => handleSave('archived')} className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-800">
                  Archive
                </button>
              )}
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Publication Title *</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
              {PUBLICATION_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          {category === 'custom' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Custom Category Label</label>
              <input value={customCategoryLabel} onChange={(e) => setCustomCategoryLabel(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Academic Session</label>
              <select value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
                {sessions.filter((s) => s.status !== 'archived').map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Volume &amp; Issue Number</label>
            <div className="flex gap-2">
              <input placeholder="Vol. 4" value={volume} onChange={(e) => setVolume(e.target.value)} className="w-1/2 rounded-xl border border-beige-300 px-3 py-1.5" />
              <input placeholder="Issue 1" value={issueNumber} onChange={(e) => setIssueNumber(e.target.value)} className="w-1/2 rounded-xl border border-beige-300 px-3 py-1.5" />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Publication Date</label>
            <input type="date" value={publicationDate} onChange={(e) => setPublicationDate(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Authors / Contributors (comma separated)</label>
            <input value={authorsText} onChange={(e) => setAuthorsText(e.target.value)} placeholder="Dr. A. Patnaik, S. Dash..." className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Synopsis / Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Cover Image (Media Library)</label>
            <select value={coverImageAssetId} onChange={(e) => setCoverImageAssetId(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
              <option value="">Default Journal Placeholder</option>
              {imageAssets.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.status})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">PDF Source</label>
            <select value={pdfSourceType} onChange={(e) => setPdfSourceType(e.target.value as 'media_asset' | 'external_url' | 'none')} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
              <option value="media_asset">Central Media Library PDF</option>
              <option value="external_url">Verified HTTPS External Link</option>
              <option value="none">No PDF Attached</option>
            </select>
          </div>
          {pdfSourceType === 'media_asset' && (
            <div className="sm:col-span-2">
              <select value={pdfAssetId} onChange={(e) => setPdfAssetId(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5">
                <option value="">Select PDF from Media Library...</option>
                {pdfAssets.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.status})</option>)}
              </select>
            </div>
          )}
          {pdfSourceType === 'external_url' && (
            <div className="sm:col-span-2 space-y-1">
              <input value={pdfUrl} onChange={(e) => setPdfUrl(e.target.value)} placeholder="https://drive.google.com/..." className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
              <p className="text-[10px] text-amber-800">Note: External HTTPS links depend on third-party hosting availability and are not permanent Storage backups.</p>
            </div>
          )}
          <div className="sm:col-span-2">
            <label className="inline-flex items-center gap-2 font-semibold text-navy-900">
              <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
              Feature on Publications Showcase &amp; Homepage
            </label>
          </div>
        </div>

        {/* Table of Contents Editor */}
        <div className="rounded-xl border border-beige-200 bg-beige-50/50 p-3.5 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-navy-900">Table of Contents ({toc.length})</p>
            <button
              type="button"
              onClick={() => setToc([...toc, { id: `toc_${Date.now()}`, title: '', authors: '', pageRange: '' }])}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-800 hover:underline"
            >
              <Plus className="h-3 w-3" /> Add Entry
            </button>
          </div>
          {toc.map((row, idx) => (
            <div key={row.id} className="grid grid-cols-12 gap-1.5 items-center text-xs">
              <input placeholder="Article title" value={row.title} onChange={(e) => setToc((prev) => prev.map((x, i) => i === idx ? { ...x, title: e.target.value } : x))} className="col-span-5 rounded-lg border border-beige-300 bg-white px-2 py-1" />
              <input placeholder="Authors" value={row.authors} onChange={(e) => setToc((prev) => prev.map((x, i) => i === idx ? { ...x, authors: e.target.value } : x))} className="col-span-4 rounded-lg border border-beige-300 bg-white px-2 py-1" />
              <input placeholder="Pages" value={row.pageRange || ''} onChange={(e) => setToc((prev) => prev.map((x, i) => i === idx ? { ...x, pageRange: e.target.value } : x))} className="col-span-2 rounded-lg border border-beige-300 bg-white px-2 py-1" />
              <button type="button" onClick={() => setToc((prev) => prev.filter((_, i) => i !== idx))} className="col-span-1 text-rose-700 flex justify-center">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
