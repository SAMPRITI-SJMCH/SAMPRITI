import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Grid,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Plus,
  QrCode,
  Redo2,
  Rocket,
  Save,
  ShieldAlert,
  Square,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Upload,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { SYSTEM_CERTIFICATE_TEMPLATES } from '@/config/certificateTemplates';
import {
  getCertificateTemplate,
  listCertificateTemplateVersions,
  publishCertificateTemplateVersion,
  saveCertificateTemplateDraftWithConflictCheck,
} from '@/services/db/credentials.repo';
import {
  compressImageFileToDataUrl,
  FIRESTORE_TEMPLATE_WARN_BYTES,
  getPageDimensionsMm,
  PLACEHOLDER_CATALOG,
  pxToMm,
  snapValueMm,
  uidScopedRecoveryKey,
  validateTemplateForPublish,
} from '@/utils/certificateDesignerEngine';
import { downloadSampleCertificatePdf } from '@/utils/certificatePdfRenderer';
import { CertificateTemplateCanvas } from '@/components/admin/certificates/CertificateTemplateCanvas';
import type {
  CertificateTemplateElement,
  CertificateTemplateRecord,
  CertificateTemplateVersion,
} from '@/types/domain';

type ToolTab = 'templates' | 'text' | 'fields' | 'images' | 'background' | 'shapes' | 'signatories' | 'layers';

function createBlankTemplate(uid: string, name: string): CertificateTemplateRecord {
  const base = SYSTEM_CERTIFICATE_TEMPLATES.find((t) => t.id === 'sys_blank_canvas') || SYSTEM_CERTIFICATE_TEMPLATES[0];
  const now = new Date().toISOString();
  return {
    ...JSON.parse(JSON.stringify(base)),
    id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: 'Untitled Certificate Template',
    description: 'Custom SAMPRITI certificate template.',
    status: 'draft',
    currentVersion: 0,
    revisionToken: 1,
    isSystemTemplate: false,
    createdByUid: uid,
    updatedByUid: uid,
    lastEditedByName: name,
    createdAt: now,
    updatedAt: now,
  };
}

export const CertificateDesignerPage: React.FC = () => {
  const { templateId } = useParams<{ templateId?: string }>();
  const navigate = useNavigate();
  const { identity } = useAuth();
  const actorUid = identity?.uid || 'anon';
  const actorName = identity?.displayName || 'Authorized Admin';

  const [template, setTemplate] = useState<CertificateTemplateRecord>(() => createBlankTemplate(actorUid, actorName));
  const [loading, setLoading] = useState(Boolean(templateId));
  const [historyPast, setHistoryPast] = useState<CertificateTemplateRecord[]>([]);
  const [historyFuture, setHistoryFuture] = useState<CertificateTemplateRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [leftTab, setLeftTab] = useState<ToolTab>('fields');
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(0.75);
  const [showGrid, setShowGrid] = useState(true);
  const [showSafeMargins, setShowSafeMargins] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [sampleMode, setSampleMode] = useState<'short' | 'long'>('short');
  const [guides, setGuides] = useState<{ xMm?: number | null; yMm?: number | null }>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [conflictServerTpl, setConflictServerTpl] = useState<CertificateTemplateRecord | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [versions, setVersions] = useState<CertificateTemplateVersion[]>([]);
  const [recoveryCandidate, setRecoveryCandidate] = useState<CertificateTemplateRecord | null>(null);

  const bgInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    mode: 'drag' | 'resize';
    elementId: string;
    startX: number;
    startY: number;
    origXMm: number;
    origYMm: number;
    origWMm: number;
    origHMm: number;
  } | null>(null);

  // Load existing template or seed new draft
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!templateId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const fetched = await getCertificateTemplate(templateId);
        if (!active) return;
        if (fetched) {
          setTemplate(fetched);
          // Check UID-scoped local recovery
          try {
            const raw = localStorage.getItem(uidScopedRecoveryKey(actorUid, fetched.id));
            if (raw) {
              const localTpl = JSON.parse(raw) as CertificateTemplateRecord;
              if (localTpl.updatedAt > fetched.updatedAt) {
                setRecoveryCandidate(localTpl);
              }
            }
          } catch {
            // ignore corrupted local recovery
          }
        } else {
          setToast({ kind: 'err', text: 'Template not found. Starting a new draft.' });
        }
      } catch (err) {
        if (active) setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to load template.' });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [templateId, actorUid]);

  const validation = useMemo(() => validateTemplateForPublish(template), [template]);
  const selectedElement = useMemo(
    () => (selectedIds.length === 1 ? template.elements.find((e) => e.id === selectedIds[0]) || null : null),
    [selectedIds, template.elements],
  );

  const commitChange = useCallback(
    (updater: (prev: CertificateTemplateRecord) => CertificateTemplateRecord, pushUndo = true) => {
      setTemplate((prev) => {
        const next = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        if (pushUndo) {
          setHistoryPast((p) => [...p.slice(-29), prev]);
          setHistoryFuture([]);
        }
        try {
          localStorage.setItem(uidScopedRecoveryKey(actorUid, next.id), JSON.stringify(next));
        } catch {
          // ignore quota errors
        }
        return next;
      });
      setDirty(true);
    },
    [actorUid],
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setHistoryFuture((f) => [template, ...f.slice(0, 29)]);
      setTemplate(previous);
      setDirty(true);
      return past.slice(0, -1);
    });
  }, [template]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0) return future;
      const next = future[0];
      setHistoryPast((p) => [...p.slice(-29), template]);
      setTemplate(next);
      setDirty(true);
      return future.slice(1);
    });
  }, [template]);

  const handleSaveDraft = useCallback(
    async (silent = false) => {
      if (template.isSystemTemplate) {
        if (!silent) {
          setToast({ kind: 'warn', text: 'System templates are protected. Create an editable copy first.' });
        }
        return;
      }
      setSaving(true);
      try {
        const res = await saveCertificateTemplateDraftWithConflictCheck({
          template: {
            ...template,
            updatedByUid: actorUid,
            lastEditedByName: actorName,
          },
          expectedRevisionToken: template.revisionToken,
        });
        if (res.conflict && res.serverTemplate) {
          setConflictServerTpl(res.serverTemplate);
          setToast({ kind: 'warn', text: 'Concurrent edit detected! Resolve the conflict before saving.' });
          return;
        }
        setTemplate(res.saved);
        setDirty(false);
        setConflictServerTpl(null);
        try {
          localStorage.removeItem(uidScopedRecoveryKey(actorUid, res.saved.id));
        } catch {
          // ignore
        }
        if (!silent) {
          setToast({ kind: 'ok', text: `Draft saved (rev ${res.saved.revisionToken ?? 1}).` });
        }
        if (!templateId) {
          navigate(`/admin/certificates/designer/${res.saved.id}`, { replace: true });
        }
      } catch (err) {
        if (!silent) {
          setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save draft.' });
        }
      } finally {
        setSaving(false);
      }
    },
    [template, actorUid, actorName, templateId, navigate],
  );

  // Debounced draft autosave (only for already-persisted non-system templates)
  useEffect(() => {
    if (!dirty || !templateId || template.isSystemTemplate || conflictServerTpl) return;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      void handleSaveDraft(true);
    }, 4000);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [dirty, templateId, template.isSystemTemplate, conflictServerTpl, handleSaveDraft]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveDraft(false);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isInput) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isInput && selectedIds.length > 0) {
        commitChange((prev) => ({
          ...prev,
          elements: prev.elements.filter((el) => !selectedIds.includes(el.id) || el.locked),
        }));
        setSelectedIds([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveDraft, handleUndo, handleRedo, selectedIds, commitChange]);

  // Pointer drag/resize handlers
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dxMm = pxToMm(e.clientX - ds.startX, zoom);
      const dyMm = pxToMm(e.clientY - ds.startY, zoom);
      const { widthMm, heightMm } = getPageDimensionsMm(template.layout);
      const grid = snapEnabled ? (template.layout.gridSizeMm ?? 4) : 0;

      if (ds.mode === 'drag') {
        const rawX = ds.origXMm + dxMm;
        const rawY = ds.origYMm + dyMm;
        const targetX = snapEnabled ? [widthMm / 2 - ds.origWMm / 2, template.layout.safeMarginMm ?? 14] : [];
        const targetY = snapEnabled ? [heightMm / 2 - ds.origHMm / 2, template.layout.safeMarginMm ?? 14] : [];
        const nextX = snapValueMm(rawX, grid, targetX);
        const nextY = snapValueMm(rawY, grid, targetY);
        setGuides({
          xMm: Math.abs(nextX - (widthMm / 2 - ds.origWMm / 2)) < 0.5 ? widthMm / 2 : null,
          yMm: Math.abs(nextY - (heightMm / 2 - ds.origHMm / 2)) < 0.5 ? heightMm / 2 : null,
        });
        setTemplate((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === ds.elementId ? { ...el, xMm: Math.max(0, nextX), yMm: Math.max(0, nextY) } : el,
          ),
        }));
      } else {
        const nextW = Math.max(8, Number((ds.origWMm + dxMm).toFixed(1)));
        const nextH = Math.max(4, Number((ds.origHMm + dyMm).toFixed(1)));
        setTemplate((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === ds.elementId ? { ...el, widthMm: nextW, heightMm: nextH } : el,
          ),
        }));
      }
      setDirty(true);
    };
    const onPointerUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        setGuides({});
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [zoom, snapEnabled, template.layout]);

  const startDrag = (e: React.PointerEvent, el: CertificateTemplateElement) => {
    setHistoryPast((p) => [...p.slice(-29), template]);
    setHistoryFuture([]);
    dragStateRef.current = {
      mode: 'drag',
      elementId: el.id,
      startX: e.clientX,
      startY: e.clientY,
      origXMm: el.xMm,
      origYMm: el.yMm,
      origWMm: el.widthMm,
      origHMm: el.heightMm ?? 12,
    };
  };

  const startResize = (e: React.PointerEvent, el: CertificateTemplateElement) => {
    setHistoryPast((p) => [...p.slice(-29), template]);
    setHistoryFuture([]);
    dragStateRef.current = {
      mode: 'resize',
      elementId: el.id,
      startX: e.clientX,
      startY: e.clientY,
      origXMm: el.xMm,
      origYMm: el.yMm,
      origWMm: el.widthMm,
      origHMm: el.heightMm ?? 12,
    };
  };

  const addElement = (el: CertificateTemplateElement) => {
    commitChange((prev) => ({ ...prev, elements: [...prev.elements, el] }));
    setSelectedIds([el.id]);
  };

  const updateSelected = (patch: Partial<CertificateTemplateElement>) => {
    if (!selectedElement) return;
    commitChange((prev) => ({
      ...prev,
      elements: prev.elements.map((el) => (el.id === selectedElement.id ? { ...el, ...patch } : el)),
    }));
  };

  const handleImportBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, { maxWidth: 1600, maxHeight: 1130, quality: 0.78 });
      commitChange((prev) => ({
        ...prev,
        layout: {
          ...prev.layout,
          backgroundImageDataUrl: compressed.dataUrl,
          backgroundImageName: file.name,
          backgroundImageFit: 'cover',
          backgroundImageOpacity: 1,
          backgroundImageScale: 1,
          backgroundImageXMm: 0,
          backgroundImageYMm: 0,
          backgroundImageLocked: true,
          isFlattenedBackground: true,
        },
      }));
      setToast({
        kind: 'ok',
        text: `Imported flattened background "${file.name}" (${Math.round(compressed.byteSize / 1024)} KB compressed).`,
      });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Background import failed.' });
    }
  };

  const handleImportImageElement = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, { maxWidth: 600, maxHeight: 600, quality: 0.85 });
      addElement({
        id: `img_${Date.now()}`,
        type: 'image',
        label: file.name.slice(0, 28),
        xMm: 24,
        yMm: 20,
        widthMm: 26,
        heightMm: 26,
        imageDataUrl: compressed.dataUrl,
        imageFit: 'contain',
      });
      setToast({ kind: 'ok', text: `Added logo/image (${Math.round(compressed.byteSize / 1024)} KB).` });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Image import failed.' });
    }
  };

  const handlePublish = async () => {
    if (!validation.valid) {
      setShowValidationModal(true);
      setToast({ kind: 'err', text: 'Resolve blocking validation errors before publishing.' });
      return;
    }
    try {
      const ver = await publishCertificateTemplateVersion({
        template: {
          ...template,
          changeSummary: template.changeSummary || `Published from designer (${new Date().toISOString().slice(0, 10)})`,
        },
        publishedByUid: actorUid,
        publishedByName: actorName,
      });
      setTemplate((prev) => ({ ...prev, status: 'active', currentVersion: ver.versionNumber }));
      setDirty(false);
      setToast({ kind: 'ok', text: `Published immutable version v${ver.versionNumber}.` });
      if (!templateId) {
        navigate(`/admin/certificates/designer/${template.id}`, { replace: true });
      }
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Publishing failed.' });
    }
  };

  const handleOpenVersions = async () => {
    setShowHistoryModal(true);
    try {
      const list = await listCertificateTemplateVersions(template.id);
      setVersions(list);
    } catch {
      setVersions([]);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-beige-50 text-sm text-navy-800">
        Loading Certificate Design Studio…
      </div>
    );
  }

  return (
    <div className={`flex flex-col bg-slate-100 ${fullscreen ? 'fixed inset-0 z-50' : 'h-screen'}`}>
      {/* Top Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-navy-900 px-3 py-2 text-white">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/admin/certificates')}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium hover:bg-white/20"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Library
          </button>
          <input
            type="text"
            value={template.name}
            onChange={(e) => commitChange((prev) => ({ ...prev, name: e.target.value }))}
            aria-label="Template name"
            className="w-48 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white placeholder:text-white/60 focus:border-amber-300 focus:outline-none sm:w-64"
          />
          <span className="hidden rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold sm:inline">
            v{template.currentVersion} {dirty ? '• Unsaved' : '• Saved'}
          </span>
          <span
            className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold md:inline ${
              validation.serializedBytes > FIRESTORE_TEMPLATE_WARN_BYTES
                ? 'bg-amber-500 text-navy-950'
                : 'bg-white/10 text-beige-100'
            }`}
          >
            {(validation.serializedBytes / 1024).toFixed(0)} KB
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={handleUndo} disabled={historyPast.length === 0} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 disabled:opacity-40" title="Undo (Ctrl+Z)">
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={handleRedo} disabled={historyFuture.length === 0} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 disabled:opacity-40" title="Redo">
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowValidationModal(true)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold ${
              validation.blockingErrors.length > 0
                ? 'bg-rose-600 text-white'
                : validation.warnings.length > 0
                  ? 'bg-amber-500 text-navy-950'
                  : 'bg-emerald-600 text-white'
            }`}
          >
            {validation.blockingErrors.length > 0 ? <ShieldAlert className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {validation.blockingErrors.length}E / {validation.warnings.length}W
          </button>
          <button type="button" onClick={() => void handleSaveDraft(false)} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25">
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Draft'}
          </button>
          <button type="button" onClick={() => setShowPreviewModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25">
            <Eye className="h-3.5 w-3.5" /> Preview
          </button>
          <button
            type="button"
            onClick={() => void downloadSampleCertificatePdf({ template, sampleMode })}
            className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25"
          >
            <Download className="h-3.5 w-3.5" /> Test PDF
          </button>
          <button type="button" onClick={() => void handleOpenVersions()} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20" title="Version history">
            <History className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => void handlePublish()} className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-navy-950 hover:bg-amber-400">
            <Rocket className="h-3.5 w-3.5" /> Publish
          </button>
          <button type="button" onClick={() => setFullscreen((v) => !v)} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20" title="Toggle fullscreen">
            {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </header>

      {/* Banners */}
      {toast && (
        <div
          className={`flex items-center justify-between px-4 py-1.5 text-xs font-medium ${
            toast.kind === 'ok'
              ? 'bg-emerald-100 text-emerald-900'
              : toast.kind === 'warn'
                ? 'bg-amber-100 text-amber-900'
                : 'bg-rose-100 text-rose-900'
          }`}
        >
          <span>{toast.text}</span>
          <button type="button" onClick={() => setToast(null)} className="font-bold">×</button>
        </div>
      )}

      {recoveryCandidate && (
        <div className="flex items-center justify-between bg-sky-100 px-4 py-2 text-xs text-sky-900">
          <span>A newer local recovery snapshot exists from an interrupted session.</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setTemplate(recoveryCandidate); setRecoveryCandidate(null); setDirty(true); }} className="rounded bg-sky-700 px-2 py-1 font-bold text-white">Restore Local</button>
            <button type="button" onClick={() => { localStorage.removeItem(uidScopedRecoveryKey(actorUid, template.id)); setRecoveryCandidate(null); }} className="rounded border border-sky-400 px-2 py-1 font-semibold">Discard</button>
          </div>
        </div>
      )}

      {conflictServerTpl && (
        <div className="flex items-center justify-between bg-rose-100 px-4 py-2 text-xs text-rose-900">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" />
            Another administrator saved revision {conflictServerTpl.revisionToken}. Overwrite avoided.
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setTemplate(conflictServerTpl); setConflictServerTpl(null); setDirty(false); }} className="rounded bg-rose-700 px-2 py-1 font-bold text-white">Load Server Version</button>
            <button type="button" onClick={() => { setTemplate((p) => ({ ...p, revisionToken: conflictServerTpl.revisionToken })); setConflictServerTpl(null); }} className="rounded border border-rose-400 px-2 py-1 font-semibold">Keep Mine & Retry Save</button>
          </div>
        </div>
      )}

      {/* Main 3-Column Editor Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Tool Panel */}
        {showLeftPanel && (
          <aside className="flex w-64 shrink-0 flex-col border-r border-slate-300 bg-white">
            <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 text-[10px] font-bold">
              {([
                ['fields', 'Fields'],
                ['text', 'Text'],
                ['background', 'BG'],
                ['layers', 'Layers'],
                ['templates', 'Presets'],
                ['shapes', 'Shapes'],
                ['images', 'Logos'],
                ['signatories', 'Sign'],
              ] as Array<[ToolTab, string]>).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLeftTab(id)}
                  className={`border-b-2 py-2 ${leftTab === id ? 'border-navy-900 bg-white text-navy-900' : 'border-transparent text-slate-500 hover:text-navy-800'}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 space-y-3 overflow-auto p-3 text-xs">
              {leftTab === 'fields' && (
                <>
                  <p className="text-[11px] text-slate-500">Click to insert an approved dynamic field onto the canvas.</p>
                  {PLACEHOLDER_CATALOG.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() =>
                        addElement({
                          id: `fld_${f.key}_${Date.now()}`,
                          type: f.key === 'recipientName' || f.key === 'title' ? 'heading' : 'text',
                          label: f.label,
                          text: `{{${f.key}}}`,
                          xMm: 35,
                          yMm: 90,
                          widthMm: 140,
                          heightMm: 12,
                          align: 'center',
                          fontSize: f.key === 'recipientName' ? 24 : 12,
                          fontWeight: f.key === 'recipientName' ? 'bold' : 'normal',
                          colorHex: template.layout.primaryColorHex,
                          autoFit: true,
                        })
                      }
                      className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-2.5 py-1.5 text-left hover:border-navy-400 hover:bg-beige-50"
                    >
                      <span className="font-medium text-navy-900">{f.label}</span>
                      <span className="font-mono text-[10px] text-slate-400">{`{{${f.key}}}`}</span>
                    </button>
                  ))}
                </>
              )}

              {leftTab === 'text' && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        id: `hdg_${Date.now()}`,
                        type: 'heading',
                        label: 'Heading',
                        text: 'Certificate Heading',
                        xMm: 45,
                        yMm: 50,
                        widthMm: 180,
                        heightMm: 16,
                        align: 'center',
                        fontSize: 24,
                        fontWeight: 'bold',
                        colorHex: template.layout.primaryColorHex,
                        autoFit: true,
                      })
                    }
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 font-bold hover:bg-beige-50"
                  >
                    <Type className="h-4 w-4" /> Add Heading
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        id: `txt_${Date.now()}`,
                        type: 'text',
                        label: 'Body Text',
                        text: 'Presented to {{recipientName}} for contributing to {{projectName}}.',
                        xMm: 45,
                        yMm: 110,
                        widthMm: 180,
                        heightMm: 18,
                        align: 'center',
                        fontSize: 12,
                        colorHex: '#334155',
                        autoFit: true,
                      })
                    }
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 font-medium hover:bg-beige-50"
                  >
                    <Plus className="h-4 w-4" /> Add Body Text
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        id: `qr_${Date.now()}`,
                        type: 'qr_box',
                        label: 'Verification QR',
                        xMm: 136,
                        yMm: 152,
                        widthMm: 22,
                        heightMm: 22,
                        colorHex: template.layout.primaryColorHex,
                      })
                    }
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 font-medium hover:bg-beige-50"
                  >
                    <QrCode className="h-4 w-4" /> Add QR Placeholder
                  </button>
                </div>
              )}

              {leftTab === 'shapes' && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        id: `div_${Date.now()}`,
                        type: 'divider',
                        label: 'Accent Divider',
                        xMm: 75,
                        yMm: 100,
                        widthMm: 120,
                        heightMm: 1,
                        colorHex: template.layout.accentColorHex,
                      })
                    }
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 hover:bg-beige-50"
                  >
                    <Square className="h-4 w-4" /> Horizontal Divider
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        id: `rect_${Date.now()}`,
                        type: 'rect',
                        label: 'Accent Block',
                        xMm: 20,
                        yMm: 20,
                        widthMm: 60,
                        heightMm: 20,
                        backgroundColorHex: template.layout.primaryColorHex,
                      })
                    }
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 hover:bg-beige-50"
                  >
                    <Square className="h-4 w-4" /> Color Rectangle
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addElement({
                        id: `frame_${Date.now()}`,
                        type: 'border_frame',
                        label: 'Double Border',
                        xMm: 8,
                        yMm: 8,
                        widthMm: getPageDimensionsMm(template.layout).widthMm - 16,
                        heightMm: getPageDimensionsMm(template.layout).heightMm - 16,
                        borderColorHex: template.layout.primaryColorHex,
                        colorHex: template.layout.accentColorHex,
                        borderWidthMm: 1.4,
                      })
                    }
                    className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 hover:bg-beige-50"
                  >
                    <Square className="h-4 w-4" /> Institutional Border
                  </button>
                </div>
              )}

              {leftTab === 'images' && (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-500">
                    Upload official society/institution logos (PNG/JPEG/WebP, auto-compressed).
                    Do <strong>not</strong> embed private handwritten signatures without authorization.
                  </p>
                  <input ref={imgInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleImportImageElement(e)} />
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 px-3 py-2 font-semibold text-white hover:bg-navy-800"
                  >
                    <ImageIcon className="h-4 w-4" /> Upload Logo / Image
                  </button>
                </div>
              )}

              {leftTab === 'background' && (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-600">
                    Import an external flattened design from <strong>Canva, Photoshop, or Illustrator</strong> (PNG/JPEG/WebP) as a locked background, then overlay editable dynamic fields.
                  </p>
                  <input ref={bgInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleImportBackground(e)} />
                  <button
                    type="button"
                    onClick={() => bgInputRef.current?.click()}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 px-3 py-2 font-semibold text-white hover:bg-navy-800"
                  >
                    <Upload className="h-4 w-4" /> Import Background
                  </button>
                  {template.layout.backgroundImageDataUrl && (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                      <p className="truncate text-[11px] font-bold text-navy-900">
                        {template.layout.backgroundImageName || 'Flattened Background'}
                      </p>
                      <label className="block text-[11px]">
                        Fit Mode
                        <select
                          value={template.layout.backgroundImageFit || 'cover'}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              layout: { ...p.layout, backgroundImageFit: e.target.value as 'contain' | 'cover' | 'original' },
                            }))
                          }
                          className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1"
                        >
                          <option value="cover">Fill / Cover</option>
                          <option value="contain">Fit / Contain</option>
                          <option value="original">Original Aspect</option>
                        </select>
                      </label>
                      <label className="block text-[11px]">
                        Opacity ({Math.round((template.layout.backgroundImageOpacity ?? 1) * 100)}%)
                        <input
                          type="range"
                          min="0.1"
                          max="1"
                          step="0.05"
                          value={template.layout.backgroundImageOpacity ?? 1}
                          onChange={(e) =>
                            commitChange((p) => ({
                              ...p,
                              layout: { ...p.layout, backgroundImageOpacity: Number(e.target.value) },
                            }))
                          }
                          className="w-full"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          commitChange((p) => ({
                            ...p,
                            layout: { ...p.layout, backgroundImageDataUrl: undefined, backgroundImageName: undefined, isFlattenedBackground: false },
                          }))
                        }
                        className="w-full rounded-lg border border-rose-300 bg-white py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        Remove Background
                      </button>
                    </div>
                  )}
                  <label className="block text-[11px]">
                    Background Color
                    <input
                      type="color"
                      value={template.layout.backgroundColorHex}
                      onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, backgroundColorHex: e.target.value } }))}
                      className="mt-1 h-8 w-full cursor-pointer rounded border border-slate-300"
                    />
                  </label>
                  <label className="block text-[11px]">
                    Page Orientation
                    <select
                      value={template.orientation}
                      onChange={(e) => {
                        const o = e.target.value as 'portrait' | 'landscape';
                        commitChange((p) => ({ ...p, orientation: o, layout: { ...p.layout, orientation: o } }));
                      }}
                      className="mt-1 w-full rounded border border-slate-300 px-2 py-1"
                    >
                      <option value="landscape">A4 Landscape (297×210 mm)</option>
                      <option value="portrait">A4 Portrait (210×297 mm)</option>
                    </select>
                  </label>
                </div>
              )}

              {leftTab === 'signatories' && (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500">Signatory blocks display session-assigned officer labels without exposing handwritten signature files.</p>
                  {template.signatorySlots.map((slot) => (
                    <div key={slot.slotId} className="space-y-1.5 rounded-xl border border-slate-200 p-2.5">
                      <input
                        type="text"
                        value={slot.label}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            signatorySlots: p.signatorySlots.map((s) => (s.slotId === slot.slotId ? { ...s, label: e.target.value } : s)),
                          }))
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-semibold"
                      />
                      <input
                        type="text"
                        value={slot.defaultDesignation}
                        onChange={(e) =>
                          commitChange((p) => ({
                            ...p,
                            signatorySlots: p.signatorySlots.map((s) => (s.slotId === slot.slotId ? { ...s, defaultDesignation: e.target.value } : s)),
                          }))
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const slotId = `sig_${Date.now()}`;
                      commitChange((p) => ({
                        ...p,
                        signatorySlots: [...p.signatorySlots, { slotId, label: 'New Officer', defaultDesignation: 'Designation', xMm: 115, yMm: 162, widthMm: 60, align: 'center' }],
                        elements: [...p.elements, { id: `el_${slotId}`, type: 'signatory_block', label: 'New Officer', signatorySlotId: slotId, xMm: 115, yMm: 162, widthMm: 60, heightMm: 20, align: 'center', colorHex: p.layout.primaryColorHex }],
                      }));
                    }}
                    className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-400 py-1.5 font-semibold text-navy-900 hover:bg-beige-50"
                  >
                    <Users className="h-3.5 w-3.5" /> Add Signatory Slot
                  </button>
                </div>
              )}

              {leftTab === 'templates' && (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500">Replace layout from a system preset (undoable with Ctrl+Z).</p>
                  {SYSTEM_CERTIFICATE_TEMPLATES.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        commitChange((prev) => ({
                          ...prev,
                          orientation: preset.orientation,
                          layout: { ...preset.layout },
                          elements: JSON.parse(JSON.stringify(preset.elements)),
                          signatorySlots: JSON.parse(JSON.stringify(preset.signatorySlots)),
                        }))
                      }
                      className="block w-full rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-navy-400 hover:bg-beige-50"
                    >
                      <p className="font-bold text-navy-900">{preset.name}</p>
                      <p className="text-[10px] text-slate-500">{preset.orientation.toUpperCase()} • {preset.elements.length} elements</p>
                    </button>
                  ))}
                </div>
              )}

              {leftTab === 'layers' && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1 text-[11px] font-bold text-slate-600">
                    <Layers className="h-3.5 w-3.5" /> Elements ({template.elements.length})
                  </div>
                  {[...template.elements].reverse().map((el) => (
                    <div
                      key={el.id}
                      onClick={() => setSelectedIds([el.id])}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-2 py-1.5 ${
                        selectedIds.includes(el.id) ? 'border-sky-500 bg-sky-50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <span className="truncate text-[11px] font-medium text-navy-900">{el.label || el.type}</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            commitChange((p) => ({
                              ...p,
                              elements: p.elements.map((item) => (item.id === el.id ? { ...item, hidden: !item.hidden } : item)),
                            }));
                          }}
                          title="Toggle visibility"
                        >
                          {el.hidden ? <EyeOff className="h-3 w-3 text-slate-400" /> : <Eye className="h-3 w-3 text-slate-600" />}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            commitChange((p) => ({
                              ...p,
                              elements: p.elements.map((item) => (item.id === el.id ? { ...item, locked: !item.locked } : item)),
                            }));
                          }}
                          title="Toggle lock"
                        >
                          {el.locked ? <Lock className="h-3 w-3 text-amber-600" /> : <Unlock className="h-3 w-3 text-slate-400" />}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        )}

        {/* Central Canvas Area */}
        <main className="flex min-w-0 flex-1 flex-col">
          {/* Canvas Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 text-xs">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setShowLeftPanel((v) => !v)} className="rounded p-1 hover:bg-slate-100" title="Toggle left panel">
                <PanelLeft className="h-4 w-4 text-slate-600" />
              </button>
              <button type="button" onClick={() => setShowGrid((v) => !v)} className={`inline-flex items-center gap-1 rounded px-2 py-1 ${showGrid ? 'bg-navy-100 text-navy-900 font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}>
                <Grid className="h-3.5 w-3.5" /> Grid
              </button>
              <button type="button" onClick={() => setShowSafeMargins((v) => !v)} className={`rounded px-2 py-1 ${showSafeMargins ? 'bg-sky-100 text-sky-900 font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}>
                Margins
              </button>
              <button type="button" onClick={() => setSnapEnabled((v) => !v)} className={`rounded px-2 py-1 ${snapEnabled ? 'bg-emerald-100 text-emerald-900 font-semibold' : 'text-slate-600 hover:bg-slate-100'}`}>
                Snap
              </button>
              <button type="button" onClick={() => setSampleMode((m) => (m === 'short' ? 'long' : 'short'))} className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium">
                Sample: {sampleMode === 'long' ? 'Long Name' : 'Short Name'}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.1).toFixed(2))))} className="rounded p-1 hover:bg-slate-100"><ZoomOut className="h-4 w-4" /></button>
              <span className="w-11 text-center font-mono text-[11px]">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))} className="rounded p-1 hover:bg-slate-100"><ZoomIn className="h-4 w-4" /></button>
              <button type="button" onClick={() => setZoom(0.75)} className="rounded border border-slate-300 px-2 py-0.5 text-[11px]">Fit</button>
              <button type="button" onClick={() => setShowRightPanel((v) => !v)} className="rounded p-1 hover:bg-slate-100" title="Toggle properties panel">
                <PanelRight className="h-4 w-4 text-slate-600" />
              </button>
            </div>
          </div>

          {/* Scrollable Canvas Stage */}
          <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-200/80 p-8">
            <CertificateTemplateCanvas
              template={template}
              scale={zoom}
              sampleMode={sampleMode}
              selectedIds={selectedIds}
              showGrid={showGrid}
              showSafeMargins={showSafeMargins}
              interactive
              guides={guides}
              onSelectElement={(id, shift) =>
                setSelectedIds((prev) =>
                  shift ? (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]) : [id],
                )
              }
              onStartDrag={startDrag}
              onStartResize={startResize}
              onCanvasBackgroundClick={() => setSelectedIds([])}
            />
          </div>
        </main>

        {/* Right Properties Panel */}
        {showRightPanel && (
          <aside className="w-64 shrink-0 overflow-auto border-l border-slate-300 bg-white p-3 text-xs">
            <h3 className="mb-2 border-b border-slate-200 pb-1.5 font-bold text-navy-900">
              {selectedElement ? `Properties: ${selectedElement.label || selectedElement.type}` : 'Properties'}
            </h3>
            {!selectedElement ? (
              <p className="text-[11px] text-slate-500">
                Select an element on the canvas to adjust position, size, typography, color, or dynamic placeholders.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[10px] font-semibold text-slate-600">
                    X (mm)
                    <input type="number" step="0.5" value={selectedElement.xMm} onChange={(e) => updateSelected({ xMm: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                  </label>
                  <label className="text-[10px] font-semibold text-slate-600">
                    Y (mm)
                    <input type="number" step="0.5" value={selectedElement.yMm} onChange={(e) => updateSelected({ yMm: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                  </label>
                  <label className="text-[10px] font-semibold text-slate-600">
                    Width (mm)
                    <input type="number" step="0.5" value={selectedElement.widthMm} onChange={(e) => updateSelected({ widthMm: Math.max(4, Number(e.target.value)) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                  </label>
                  <label className="text-[10px] font-semibold text-slate-600">
                    Height (mm)
                    <input type="number" step="0.5" value={selectedElement.heightMm ?? 12} onChange={(e) => updateSelected({ heightMm: Math.max(1, Number(e.target.value)) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                  </label>
                  <label className="text-[10px] font-semibold text-slate-600">
                    Rotate (°)
                    <input type="number" value={selectedElement.rotationDeg ?? 0} onChange={(e) => updateSelected({ rotationDeg: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                  </label>
                  <label className="text-[10px] font-semibold text-slate-600">
                    Opacity
                    <input type="number" min="0.1" max="1" step="0.1" value={selectedElement.opacity ?? 1} onChange={(e) => updateSelected({ opacity: Math.min(1, Math.max(0.1, Number(e.target.value))) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                  </label>
                </div>

                {['text', 'heading', 'badge', 'reference_slot', 'date_slot'].includes(selectedElement.type) && (
                  <>
                    <label className="block text-[10px] font-semibold text-slate-600">
                      Text / Dynamic Placeholders
                      <textarea rows={3} value={selectedElement.text || ''} onChange={(e) => updateSelected({ text: e.target.value })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 font-mono text-[11px]" />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[10px] font-semibold text-slate-600">
                        Font
                        <select value={selectedElement.fontFamily || template.layout.fontFamily} onChange={(e) => updateSelected({ fontFamily: e.target.value as 'helvetica' | 'times' | 'courier' })} className="mt-0.5 w-full rounded border border-slate-300 px-1 py-1 text-xs">
                          <option value="helvetica">Sans</option>
                          <option value="times">Serif</option>
                          <option value="courier">Mono</option>
                        </select>
                      </label>
                      <label className="text-[10px] font-semibold text-slate-600">
                        Size (pt)
                        <input type="number" min="6" max="72" value={selectedElement.fontSize ?? 12} onChange={(e) => updateSelected({ fontSize: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                      </label>
                      <label className="text-[10px] font-semibold text-slate-600">
                        Weight
                        <select value={selectedElement.fontWeight || 'normal'} onChange={(e) => updateSelected({ fontWeight: e.target.value as 'normal' | 'bold' })} className="mt-0.5 w-full rounded border border-slate-300 px-1 py-1 text-xs">
                          <option value="normal">Normal</option>
                          <option value="bold">Bold</option>
                        </select>
                      </label>
                      <label className="text-[10px] font-semibold text-slate-600">
                        Align
                        <select value={selectedElement.align || 'left'} onChange={(e) => updateSelected({ align: e.target.value as 'left' | 'center' | 'right' })} className="mt-0.5 w-full rounded border border-slate-300 px-1 py-1 text-xs">
                          <option value="left">Left</option>
                          <option value="center">Center</option>
                          <option value="right">Right</option>
                        </select>
                      </label>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                      <input type="checkbox" checked={Boolean(selectedElement.autoFit)} onChange={(e) => updateSelected({ autoFit: e.target.checked })} />
                      Auto-fit long text inside box
                    </label>
                  </>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[10px] font-semibold text-slate-600">
                    Text / Line Color
                    <input type="color" value={selectedElement.colorHex || template.layout.primaryColorHex} onChange={(e) => updateSelected({ colorHex: e.target.value })} className="mt-0.5 h-7 w-full rounded border border-slate-300" />
                  </label>
                  <label className="text-[10px] font-semibold text-slate-600">
                    Fill Color
                    <input type="color" value={selectedElement.backgroundColorHex || '#FFFFFF'} onChange={(e) => updateSelected({ backgroundColorHex: e.target.value })} className="mt-0.5 h-7 w-full rounded border border-slate-300" />
                  </label>
                </div>

                <div className="flex items-center gap-2 border-t border-slate-200 pt-2">
                  <button
                    type="button"
                    onClick={() => updateSelected({ locked: !selectedElement.locked })}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 py-1.5 text-[11px] font-semibold"
                  >
                    {selectedElement.locked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                    {selectedElement.locked ? 'Unlock' : 'Lock'}
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(selectedElement.locked)}
                    onClick={() => {
                      commitChange((p) => ({ ...p, elements: p.elements.filter((el) => el.id !== selectedElement.id) }));
                      setSelectedIds([]);
                    }}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-300 py-1.5 text-[11px] font-semibold text-rose-700 disabled:opacity-40"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Preview Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-navy-900">Sample Preview — {template.name}</h3>
              <div className="flex gap-2">
                <button type="button" onClick={() => setSampleMode((m) => (m === 'short' ? 'long' : 'short'))} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium">
                  {sampleMode === 'long' ? 'Short Name' : 'Long Name'}
                </button>
                <button type="button" onClick={() => void downloadSampleCertificatePdf({ template, sampleMode })} className="rounded-lg bg-navy-900 px-3 py-1 text-xs font-semibold text-white">
                  Download Test PDF
                </button>
                <button type="button" onClick={() => setShowPreviewModal(false)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold">Close</button>
              </div>
            </div>
            <div className="flex justify-center overflow-auto rounded-xl bg-slate-100 p-4">
              <CertificateTemplateCanvas template={template} scale={template.orientation === 'portrait' ? 0.55 : 0.68} sampleMode={sampleMode} showSampleWatermark />
            </div>
          </div>
        </div>
      )}

      {/* Validation Modal */}
      {showValidationModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-navy-900">Pre-Publication Validation Centre</h3>
              <button type="button" onClick={() => setShowValidationModal(false)} className="rounded border px-2 py-0.5 text-xs font-bold">Close</button>
            </div>
            <p className="mb-3 text-xs text-slate-600">
              Serialized size: <strong>{(validation.serializedBytes / 1024).toFixed(1)} KB</strong> • Blocking errors: <strong>{validation.blockingErrors.length}</strong> • Advisory warnings: <strong>{validation.warnings.length}</strong>
            </p>
            <div className="max-h-72 space-y-2 overflow-auto">
              {validation.blockingErrors.length === 0 && validation.warnings.length === 0 && (
                <p className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">All validation checks passed cleanly.</p>
              )}
              {validation.blockingErrors.map((f) => (
                <div key={f.id} className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
                  <strong>ERROR [{f.code}]:</strong> {f.message}
                </div>
              ))}
              {validation.warnings.map((f) => (
                <div key={f.id} className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                  <strong>WARN [{f.code}]:</strong> {f.message}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Version History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-navy-900">Immutable Published Versions</h3>
              <button type="button" onClick={() => setShowHistoryModal(false)} className="rounded border px-2 py-0.5 text-xs font-bold">Close</button>
            </div>
            {versions.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-500">No published versions yet.</p>
            ) : (
              <ul className="max-h-72 space-y-2 overflow-auto text-xs">
                {versions.map((ver) => (
                  <li key={ver.id} className="rounded-xl border border-slate-200 p-2.5">
                    <p className="font-bold text-navy-900">v{ver.versionNumber} — {ver.changeSummary || 'Published version'}</p>
                    <p className="text-[11px] text-slate-500">By {ver.publishedByName} • {ver.publishedAt.slice(0, 16).replace('T', ' ')}</p>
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
