import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Copy,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  Grid,
  History,
  ImagePlus,
  LayoutTemplate,
  List,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { SYSTEM_CERTIFICATE_TEMPLATES } from '@/config/certificateTemplates';
import {
  duplicateCertificateTemplate,
  listCertificateTemplates,
  listCertificateTemplateVersions,
  publishCertificateTemplateVersion,
  setCertificateTemplateArchiveStatus,
} from '@/services/db/credentials.repo';
import {
  exportPortableTemplatePackage,
  PREVIEW_SCENARIOS,
  validateAndImportPortableTemplatePackage,
  type PreviewScenarioId,
} from '@/utils/certificateDesignerEngine';
import { downloadSampleCertificatePdf } from '@/utils/certificatePdfRenderer';
import { CertificateTemplateCanvas } from '@/components/admin/certificates/CertificateTemplateCanvas';
import { CertificateBrandingKitTab } from '@/components/admin/certificates/CertificateBrandingKitTab';
import { CorrespondenceConfigEditor } from '@/components/admin/certificates/CorrespondenceConfigEditor';
import { diffTemplateVersions } from '@/utils/certificateDesignerEngine';
import type { CertificateTemplateRecord, CertificateTemplateVersion, DraftPortalConfiguration } from '@/types/domain';

type LibrarySection = 'society' | 'builtin' | 'drafts' | 'published' | 'archived' | 'branding_kit';

interface CertificateStudioTabProps {
  configDraft?: DraftPortalConfiguration;
  onChangeConfigDraft?: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration) => void;
}

export const CertificateStudioTab: React.FC<CertificateStudioTabProps> = ({
  configDraft,
  onChangeConfigDraft,
}) => {
  const navigate = useNavigate();
  const { identity } = useAuth();
  const [templates, setTemplates] = useState<CertificateTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<LibrarySection>('society');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [orientationFilter, setOrientationFilter] = useState<'all' | 'landscape' | 'portrait'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<CertificateTemplateRecord | null>(null);
  const [previewScenario, setPreviewScenario] = useState<PreviewScenarioId>('short');
  const [historyTemplate, setHistoryTemplate] = useState<CertificateTemplateRecord | null>(null);
  const [versions, setVersions] = useState<CertificateTemplateVersion[]>([]);
  const [compareA, setCompareA] = useState<string>('');
  const [compareB, setCompareB] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const presetSectionRef = useRef<HTMLDivElement>(null);

  const actorUid = identity?.uid || '';
  const actorName = identity?.displayName || 'Authorized Admin';

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listCertificateTemplates({ pageSize: 50 });
      setTemplates(res.items);
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Could not load certificate templates.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    SYSTEM_CERTIFICATE_TEMPLATES.forEach((t) => set.add(t.categoryKey));
    templates.forEach((t) => set.add(t.categoryKey));
    return Array.from(set).sort();
  }, [templates]);

  const applyFilters = useCallback(
    (list: CertificateTemplateRecord[]) => {
      const q = search.trim().toLowerCase();
      const filtered = list.filter((t) => {
        if (orientationFilter !== 'all' && t.orientation !== orientationFilter) return false;
        if (categoryFilter !== 'all' && t.categoryKey !== categoryFilter) return false;
        if (!q) return true;
        return (
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.categoryKey.toLowerCase().includes(q)
        );
      });
      return [...filtered].sort((a, b) =>
        sortBy === 'name' ? a.name.localeCompare(b.name) : b.updatedAt.localeCompare(a.updatedAt),
      );
    },
    [search, orientationFilter, categoryFilter, sortBy],
  );

  const filteredSaved = useMemo(() => {
    let base = templates;
    if (section === 'drafts') base = templates.filter((t) => t.status === 'draft');
    else if (section === 'published') base = templates.filter((t) => t.status === 'active');
    else if (section === 'archived') base = templates.filter((t) => t.status === 'archived');
    else base = templates.filter((t) => t.status !== 'archived');
    return applyFilters(base);
  }, [templates, section, applyFilters]);

  const filteredSystem = useMemo(() => applyFilters(SYSTEM_CERTIFICATE_TEMPLATES), [applyFilters]);

  const handleDuplicate = async (source: CertificateTemplateRecord, openDesigner = false) => {
    const newId = `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      const copy = await duplicateCertificateTemplate({
        source,
        newId,
        actorUid,
        actorName,
        newName: source.isSystemTemplate ? `${source.name} — Society Copy` : `${source.name} (Copy)`,
      });
      setFeedback({ kind: 'ok', text: `Created editable draft "${copy.name}".` });
      await loadTemplates();
      if (openDesigner) {
        navigate(`/admin/certificates/designer/${copy.id}`);
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to duplicate template.' });
    }
  };

  const handleArchiveToggle = async (tpl: CertificateTemplateRecord) => {
    try {
      const archive = tpl.status !== 'archived';
      await setCertificateTemplateArchiveStatus({
        template: tpl,
        archive,
        actorUid,
        actorName,
      });
      setFeedback({ kind: 'ok', text: archive ? `Archived "${tpl.name}".` : `Restored "${tpl.name}".` });
      await loadTemplates();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Could not update archive status.' });
    }
  };

  const handleOpenHistory = async (tpl: CertificateTemplateRecord) => {
    setHistoryTemplate(tpl);
    setVersions([]);
    try {
      const list = await listCertificateTemplateVersions(tpl.id);
      setVersions(list);
      setCompareA(list[1]?.id || list[0]?.id || '');
      setCompareB(list[0]?.id || '');
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Could not load version history.' });
    }
  };

  const handleRestoreVersion = async (ver: CertificateTemplateVersion) => {
    if (!historyTemplate) return;
    try {
      const next: CertificateTemplateRecord = {
        ...historyTemplate,
        name: ver.name,
        kind: ver.kind,
        categoryKey: ver.categoryKey,
        layout: ver.layout,
        elements: ver.elements,
        signatorySlots: ver.signatorySlots,
        footerDisclaimer: ver.footerDisclaimer,
        changeSummary: `Restored from v${ver.versionNumber}`,
      };
      await publishCertificateTemplateVersion({
        template: next,
        publishedByUid: actorUid,
        publishedByName: actorName,
      });
      setFeedback({ kind: 'ok', text: `Restored v${ver.versionNumber} as a new published version.` });
      setHistoryTemplate(null);
      await loadTemplates();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to restore template version.' });
    }
  };

  const handleExportPackage = async (tpl: CertificateTemplateRecord) => {
    const pkg = await exportPortableTemplatePackage(tpl);
    const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tpl.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'template'}.sampriti-template.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    setFeedback({ kind: 'ok', text: `Exported portable package for "${tpl.name}".` });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const newId = `tpl_imp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const res = await validateAndImportPortableTemplatePackage(text, { uid: actorUid, name: actorName }, newId);
      if (!res.ok || !res.template) {
        setFeedback({ kind: 'err', text: res.error || 'Import validation failed.' });
        return;
      }
      await duplicateCertificateTemplate({
        source: res.template,
        newId: res.template.id,
        actorUid,
        actorName,
        newName: res.template.name,
      });
      setFeedback({ kind: 'ok', text: `Imported "${res.template.name}" as a draft for review.` });
      await loadTemplates();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to import template package.' });
    }
  };

  const renderCard = (tpl: CertificateTemplateRecord, isSystem: boolean) => (
    <div
      key={tpl.id}
      className={`flex rounded-2xl border border-beige-200 bg-white p-3.5 shadow-sm ${
        viewMode === 'list' ? 'flex-row items-center gap-4' : 'flex-col'
      }`}
    >
      <div
        className={`flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2 ${
          viewMode === 'list' ? 'h-24 w-36 shrink-0' : 'h-48 w-full'
        }`}
      >
        <CertificateTemplateCanvas
          template={tpl}
          scale={
            viewMode === 'list'
              ? tpl.orientation === 'portrait' ? 0.08 : 0.11
              : tpl.orientation === 'portrait' ? 0.15 : 0.22
          }
        />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mt-2.5 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="truncate text-sm font-bold text-navy-900">{tpl.name}</h4>
            <p className="text-[11px] text-slate-500">
              {tpl.orientation.toUpperCase()} • {tpl.categoryKey.replace(/_/g, ' ')} • {isSystem ? 'System Preset' : `v${tpl.currentVersion}`}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
              isSystem
                ? 'bg-navy-100 text-navy-800'
                : tpl.status === 'active'
                  ? 'bg-emerald-100 text-emerald-800'
                  : tpl.status === 'archived'
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-amber-100 text-amber-800'
            }`}
          >
            {isSystem ? 'Built-in' : tpl.status}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-slate-600">{tpl.description || 'Custom society template.'}</p>
        {!isSystem && (
          <p className="mt-1 text-[10px] text-slate-400">
            Updated {tpl.updatedAt.slice(0, 10)} {tpl.lastEditedByName ? `by ${tpl.lastEditedByName}` : ''}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
          {isSystem ? (
            <>
              <button
                type="button"
                onClick={() => void handleDuplicate(tpl, true)}
                className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-navy-800"
              >
                <Copy className="h-3 w-3" /> Use Editable Copy
              </button>
              <button
                type="button"
                onClick={() => setPreviewTemplate(tpl)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Eye className="h-3 w-3" /> Preview
              </button>
              <button
                type="button"
                onClick={() => void downloadSampleCertificatePdf({ template: tpl, sampleMode: 'short' })}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3 w-3" /> Sample PDF
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => navigate(`/admin/certificates/designer/${tpl.id}`)}
                className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-navy-800"
              >
                <Edit3 className="h-3 w-3" /> Edit
              </button>
              <button
                type="button"
                onClick={() => setPreviewTemplate(tpl)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Eye className="h-3 w-3" /> Preview
              </button>
              <button type="button" onClick={() => void handleDuplicate(tpl)} className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50" title="Duplicate"><Copy className="h-3 w-3" /></button>
              <button type="button" onClick={() => void handleOpenHistory(tpl)} className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50" title="Version history"><History className="h-3 w-3" /></button>
              <button type="button" onClick={() => void handleExportPackage(tpl)} className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50" title="Export portable package"><Download className="h-3 w-3" /></button>
              <button type="button" onClick={() => void handleArchiveToggle(tpl)} className="rounded-lg border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50" title={tpl.status === 'archived' ? 'Restore template' : 'Archive template'}>
                {tpl.status === 'archived' ? <RotateCcw className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header & Three Prominent Creation Options */}
      <div className="rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-bold text-navy-900">Certificate Design Studio</h2>
            <p className="mt-1 text-xs text-slate-600">
              Design reusable SAMPRITI certificates with dynamic fields, clean typography, and sample PDF previews.
            </p>
          </div>
          <input ref={fileInputRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void handleImportFile(e)} />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/certificates')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-semibold text-white hover:bg-navy-800"
            >
              Open Issuance Centre
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-beige-50"
            >
              <Upload className="h-3.5 w-3.5" /> Import Portable Package
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setSection('builtin');
              presetSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="flex items-start gap-3 rounded-xl border border-navy-200 bg-navy-50/60 p-3.5 text-left hover:border-navy-400 hover:bg-navy-50"
          >
            <LayoutTemplate className="mt-0.5 h-5 w-5 shrink-0 text-navy-800" />
            <div>
              <p className="text-sm font-bold text-navy-900">Choose a Template</p>
              <p className="text-[11px] text-slate-600">Start from one of 7 editable society presets.</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/certificates/designer?start=import')}
            className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-left hover:border-amber-400 hover:bg-amber-50"
          >
            <ImagePlus className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="text-sm font-bold text-navy-900">Import Your Design</p>
              <p className="text-[11px] text-slate-600">Upload a Canva or Photoshop PNG/JPEG background.</p>
            </div>
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/certificates/designer')}
            className="flex items-start gap-3 rounded-xl border border-slate-200 bg-beige-50/70 p-3.5 text-left hover:border-navy-400 hover:bg-beige-50"
          >
            <FilePlus2 className="mt-0.5 h-5 w-5 shrink-0 text-navy-800" />
            <div>
              <p className="text-sm font-bold text-navy-900">Start from Scratch</p>
              <p className="text-[11px] text-slate-600">Open a clean A4 canvas and build your own layout.</p>
            </div>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="ml-4 font-bold">×</button>
        </div>
      )}

      {/* Section Tabs (Accessible Mobile Selector + Desktop Pills) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden flex-wrap gap-1.5 sm:flex">
          {([
            ['society', `Society Templates (${templates.filter((t) => t.status !== 'archived').length})`],
            ['builtin', `Built-in Templates (${SYSTEM_CERTIFICATE_TEMPLATES.length})`],
            ['drafts', `Drafts (${templates.filter((t) => t.status === 'draft').length})`],
            ['published', `Published (${templates.filter((t) => t.status === 'active').length})`],
            ['archived', `Archived (${templates.filter((t) => t.status === 'archived').length})`],
            ...(configDraft && onChangeConfigDraft ? [['branding_kit', 'Branding Kit'] as [LibrarySection, string]] : []),
          ] as Array<[LibrarySection, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                section === id ? 'bg-navy-900 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-beige-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <select
          aria-label="Template library section"
          value={section}
          onChange={(e) => setSection(e.target.value as LibrarySection)}
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-navy-900 sm:hidden"
        >
          <option value="society">Society Templates</option>
          <option value="builtin">Built-in Templates</option>
          <option value="drafts">Drafts</option>
          <option value="published">Published</option>
          <option value="archived">Archived</option>
          {configDraft && onChangeConfigDraft && <option value="branding_kit">Branding Kit</option>}
        </select>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`rounded-lg p-1.5 ${viewMode === 'grid' ? 'bg-navy-900 text-white' : 'border border-slate-300 bg-white text-slate-600'}`}
            title="Grid view"
          >
            <Grid className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`rounded-lg p-1.5 ${viewMode === 'list' ? 'bg-navy-900 text-white' : 'border border-slate-300 bg-white text-slate-600'}`}
            title="List view"
          >
            <List className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by name or category…"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
          />
        </div>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800">
          <option value="all">All Categories</option>
          {categories.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
        </select>
        <select value={orientationFilter} onChange={(e) => setOrientationFilter(e.target.value as typeof orientationFilter)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800">
          <option value="all">All Orientations</option>
          <option value="landscape">Landscape</option>
          <option value="portrait">Portrait</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800">
          <option value="recent">Recently Edited</option>
          <option value="name">Alphabetical</option>
        </select>
      </div>

      {/* Branding Kit Section */}
      {section === 'branding_kit' && configDraft && onChangeConfigDraft && (
        <div className="space-y-4">
          <CertificateBrandingKitTab draft={configDraft} onChangeDraft={onChangeConfigDraft} />
          <CorrespondenceConfigEditor draft={configDraft} onChangeDraft={onChangeConfigDraft} />
        </div>
      )}

      {/* Society Templates Section */}
      {section !== 'builtin' && section !== 'branding_kit' && (
        <section className="space-y-3">
          {loading ? (
            <p className="text-xs text-slate-500">Loading templates…</p>
          ) : filteredSaved.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-beige-50/60 p-6 text-center text-xs text-slate-600">
              No templates in this view yet. Pick a built-in template below or click <strong>Start from Scratch</strong>.
            </div>
          ) : (
            <div className={viewMode === 'grid' ? 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3' : 'space-y-3'}>
              {filteredSaved.map((tpl) => renderCard(tpl, false))}
            </div>
          )}
        </section>
      )}

      {/* Built-in System Templates (shown on builtin tab and below society tab for quick browsing) */}
      {(section === 'builtin' || section === 'society') && (
        <section ref={presetSectionRef} className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-600" />
            <h3 className="text-sm font-bold text-navy-900">
              Built-in Templates ({filteredSystem.length}) — Protected Originals
            </h3>
          </div>
          <div className={viewMode === 'grid' ? 'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3' : 'space-y-3'}>
            {filteredSystem.map((tpl) => renderCard(tpl, true))}
          </div>
        </section>
      )}

      {/* Preview Modal */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-navy-900">{previewTemplate.name} — Sample Preview</h3>
                <p className="text-xs text-slate-500">Preview using synthetic sample data. Never issues an official certificate.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={previewScenario}
                  onChange={(e) => setPreviewScenario(e.target.value as PreviewScenarioId)}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  {PREVIEW_SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
                <button
                  type="button"
                  onClick={() => void downloadSampleCertificatePdf({ template: previewTemplate, sampleMode: previewScenario === 'short' ? 'short' : 'long' })}
                  className="rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Download Sample PDF
                </button>
                <button type="button" onClick={() => setPreviewTemplate(null)} className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-700">
                  Close
                </button>
              </div>
            </div>
            <div className="flex justify-center overflow-auto rounded-xl bg-slate-100 p-4">
              <CertificateTemplateCanvas
                template={previewTemplate}
                scale={previewTemplate.orientation === 'portrait' ? 0.55 : 0.68}
                sampleMode={previewScenario === 'short' ? 'short' : 'long'}
                showSampleWatermark
                printPreview
              />
            </div>
          </div>
        </div>
      )}

      {/* Version History & Compare Versions Modal */}
      {historyTemplate && (() => {
        const verA = versions.find((v) => v.id === compareA) || null;
        const verB = versions.find((v) => v.id === compareB) || null;
        const diffs = verA && verB && verA.id !== verB.id ? diffTemplateVersions(verA, verB) : [];
        const asTemplate = (v: CertificateTemplateVersion): CertificateTemplateRecord => ({
          ...historyTemplate,
          name: v.name,
          kind: v.kind,
          categoryKey: v.categoryKey,
          layout: v.layout,
          elements: v.elements,
          signatorySlots: v.signatorySlots,
          footerDisclaimer: v.footerDisclaimer,
          currentVersion: v.versionNumber,
        });
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
            <div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-serif text-lg font-bold text-navy-900">Version History & Compare — {historyTemplate.name}</h3>
                <button type="button" onClick={() => setHistoryTemplate(null)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700">
                  Close
                </button>
              </div>
              {versions.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">No published versions recorded yet.</p>
              ) : (
                <div className="space-y-4">
                  <ul className="max-h-52 space-y-2 overflow-auto">
                    {versions.map((ver) => (
                      <li key={ver.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-2.5 text-xs">
                        <div>
                          <p className="font-bold text-navy-900">v{ver.versionNumber} — {ver.changeSummary || 'Published version'}</p>
                          <p className="text-[11px] text-slate-500">By {ver.publishedByName} • {ver.publishedAt.slice(0, 16).replace('T', ' ')}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRestoreVersion(ver)}
                          className="inline-flex items-center gap-1 rounded-lg bg-navy-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-navy-800"
                        >
                          <RotateCcw className="h-3 w-3" /> Restore as New
                        </button>
                      </li>
                    ))}
                  </ul>

                  {versions.length >= 2 && (
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-navy-900">Compare Versions:</span>
                        <select aria-label="Older version" value={compareA} onChange={(e) => setCompareA(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1">
                          {versions.map((v) => <option key={v.id} value={v.id}>v{v.versionNumber} ({v.publishedAt.slice(0, 10)})</option>)}
                        </select>
                        <span>vs</span>
                        <select aria-label="Newer version" value={compareB} onChange={(e) => setCompareB(e.target.value)} className="rounded border border-slate-300 bg-white px-2 py-1">
                          {versions.map((v) => <option key={v.id} value={v.id}>v{v.versionNumber} ({v.publishedAt.slice(0, 10)})</option>)}
                        </select>
                      </div>
                      {verA && verB && (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                          <div className="flex flex-col items-center rounded-lg border bg-white p-2">
                            <span className="mb-1 text-[11px] font-bold text-slate-600">v{verA.versionNumber}</span>
                            <CertificateTemplateCanvas template={asTemplate(verA)} scale={verA.layout.orientation === 'portrait' ? 0.24 : 0.34} printPreview />
                          </div>
                          <div className="flex flex-col items-center rounded-lg border bg-white p-2">
                            <span className="mb-1 text-[11px] font-bold text-navy-900">v{verB.versionNumber}</span>
                            <CertificateTemplateCanvas template={asTemplate(verB)} scale={verB.layout.orientation === 'portrait' ? 0.24 : 0.34} printPreview />
                          </div>
                        </div>
                      )}
                      <div className="rounded-lg border bg-white p-2.5 text-xs">
                        <p className="mb-1 font-bold text-navy-900">Detected Differences ({diffs.length})</p>
                        {diffs.length === 0 ? (
                          <p className="text-slate-500">No structural differences detected between the selected versions.</p>
                        ) : (
                          <ul className="max-h-36 space-y-1 overflow-auto">
                            {diffs.map((d, i) => (
                              <li key={i} className="text-[11px]">
                                <span className="mr-1.5 rounded bg-navy-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-navy-900">{d.category}</span>
                                <strong>{d.label}:</strong> {d.detail}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
