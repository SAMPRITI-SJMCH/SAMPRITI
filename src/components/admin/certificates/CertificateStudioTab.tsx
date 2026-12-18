import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Archive,
  Copy,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  History,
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
  validateAndImportPortableTemplatePackage,
} from '@/utils/certificateDesignerEngine';
import { downloadSampleCertificatePdf } from '@/utils/certificatePdfRenderer';
import { CertificateTemplateCanvas } from '@/components/admin/certificates/CertificateTemplateCanvas';
import type { CertificateTemplateRecord, CertificateTemplateVersion } from '@/types/domain';

export const CertificateStudioTab: React.FC = () => {
  const navigate = useNavigate();
  const { identity } = useAuth();
  const [templates, setTemplates] = useState<CertificateTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'draft' | 'archived'>('all');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [previewTemplate, setPreviewTemplate] = useState<CertificateTemplateRecord | null>(null);
  const [previewLong, setPreviewLong] = useState(false);
  const [historyTemplate, setHistoryTemplate] = useState<CertificateTemplateRecord | null>(null);
  const [versions, setVersions] = useState<CertificateTemplateVersion[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const filteredSaved = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.categoryKey.toLowerCase().includes(q)
      );
    });
  }, [templates, search, statusFilter]);

  const filteredSystem = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SYSTEM_CERTIFICATE_TEMPLATES.filter((t) => {
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.categoryKey.toLowerCase().includes(q)
      );
    });
  }, [search]);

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="font-serif text-xl font-bold text-navy-900">Certificate Design Studio</h2>
          <p className="mt-1 text-xs text-slate-600">
            Create, customize, preview, and version reusable A4/custom certificate templates without code.
            Test exports carry a mandatory <strong>SAMPLE</strong> watermark and never issue official credentials.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleImportFile(e)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-navy-800 hover:bg-beige-50"
          >
            <Upload className="h-3.5 w-3.5" /> Import Package
          </button>
          <button
            type="button"
            onClick={() => navigate('/admin/certificates/designer')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> New Template
          </button>
        </div>
      </div>

      {/* Spark Notice */}
      <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
        <strong>Firebase Spark Asset Model:</strong> Production Cloud Storage uploads are disabled.
        Templates use declarative vector shapes/text plus optional compressed PNG/JPEG/WebP backgrounds kept under Firestore document size limits.
        Private handwritten signatures are never bundled in portable template exports or backups.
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
          <button type="button" onClick={() => setFeedback(null)} className="ml-4 font-bold">
            ×
          </button>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search templates by name or category..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 focus:border-navy-700 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800"
        >
          <option value="all">All Statuses</option>
          <option value="active">Published / Active</option>
          <option value="draft">Drafts</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Society Saved Templates */}
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-navy-900">
          Saved Society Templates ({filteredSaved.length})
        </h3>
        {loading ? (
          <p className="text-xs text-slate-500">Loading templates…</p>
        ) : filteredSaved.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-beige-50/60 p-6 text-center text-xs text-slate-600">
            No custom templates saved yet. Clone one of the 7 built-in designs below or click <strong>New Template</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredSaved.map((tpl) => (
              <div key={tpl.id} className="flex flex-col rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2">
                  <CertificateTemplateCanvas
                    template={tpl}
                    scale={tpl.orientation === 'portrait' ? 0.16 : 0.22}
                  />
                </div>
                <div className="mt-3 flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-navy-900">{tpl.name}</h4>
                    <p className="text-[11px] text-slate-500">
                      {tpl.orientation.toUpperCase()} • {tpl.categoryKey} • v{tpl.currentVersion}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      tpl.status === 'active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : tpl.status === 'archived'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {tpl.status}
                  </span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">{tpl.description || 'Custom society template.'}</p>
                <div className="mt-3 flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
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
                  <button
                    type="button"
                    onClick={() => void handleDuplicate(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    title="Duplicate"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenHistory(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    title="Version history"
                  >
                    <History className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportPackage(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    title="Export portable JSON package"
                  >
                    <Download className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleArchiveToggle(tpl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    title={tpl.status === 'archived' ? 'Restore template' : 'Archive template'}
                  >
                    {tpl.status === 'archived' ? <RotateCcw className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Built-in Protected System Templates */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-600" />
          <h3 className="text-sm font-bold text-navy-900">
            Built-In System Templates ({filteredSystem.length}) — Protected Originals
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredSystem.map((tpl) => (
            <div key={tpl.id} className="flex flex-col rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2">
                <CertificateTemplateCanvas
                  template={tpl}
                  scale={tpl.orientation === 'portrait' ? 0.16 : 0.22}
                />
              </div>
              <div className="mt-3 flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-navy-900">{tpl.name}</h4>
                  <p className="text-[11px] text-slate-500">
                    {tpl.orientation.toUpperCase()} • {tpl.categoryKey} • System Preset
                  </p>
                </div>
                <span className="rounded-full bg-navy-100 px-2 py-0.5 text-[10px] font-bold text-navy-800">
                  SYSTEM
                </span>
              </div>
              <p className="mt-1.5 text-xs text-slate-600">{tpl.description}</p>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-2">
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
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Preview Modal */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-bold text-navy-900">{previewTemplate.name} — Sample Preview</h3>
                <p className="text-xs text-slate-500">Synthetic data preview. Not an official certificate.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewLong((v) => !v)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  {previewLong ? 'Switch to Short Name' : 'Test Long Name'}
                </button>
                <button
                  type="button"
                  onClick={() => void downloadSampleCertificatePdf({ template: previewTemplate, sampleMode: previewLong ? 'long' : 'short' })}
                  className="rounded-lg bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Download Sample PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTemplate(null)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-bold text-slate-700"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="flex justify-center overflow-auto rounded-xl bg-slate-100 p-4">
              <CertificateTemplateCanvas
                template={previewTemplate}
                scale={previewTemplate.orientation === 'portrait' ? 0.55 : 0.68}
                sampleMode={previewLong ? 'long' : 'short'}
                showSampleWatermark
              />
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {historyTemplate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-navy-900">
                Version History — {historyTemplate.name}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryTemplate(null)}
                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700"
              >
                Close
              </button>
            </div>
            {versions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No published versions recorded yet.</p>
            ) : (
              <ul className="max-h-80 space-y-2 overflow-auto">
                {versions.map((ver) => (
                  <li key={ver.id} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-xs">
                    <div>
                      <p className="font-bold text-navy-900">
                        v{ver.versionNumber} — {ver.changeSummary || 'Published version'}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        By {ver.publishedByName} • {ver.publishedAt.slice(0, 16).replace('T', ' ')}
                      </p>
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
            )}
          </div>
        </div>
      )}
    </div>
  );
};
