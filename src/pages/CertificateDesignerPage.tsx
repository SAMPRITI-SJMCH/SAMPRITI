import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUp,
  ArrowUpToLine,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  Grid,
  Group,
  HelpCircle,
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
  Search,
  ShieldAlert,
  Square,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  Unlock,
  Upload,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { SYSTEM_CERTIFICATE_TEMPLATES } from '@/config/certificateTemplates';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import {
  duplicateCertificateTemplate,
  getCertificateTemplate,
  listCertificateTemplateVersions,
  publishCertificateTemplateVersion,
  saveCertificateTemplateDraftWithConflictCheck,
} from '@/services/db/credentials.repo';
import {
  alignElements,
  applyAspectRatioResize,
  applyBrandingKitToTemplate,
  CERTIFICATE_WORDING_PRESETS,
  cloneElementsWithFreshIds,
  compressImageFileToDataUrl,
  detectUnsupportedPdfCharacters,
  distributeElements,
  estimateEffectiveDpi,
  FIRESTORE_TEMPLATE_WARN_BYTES,
  formatFriendlyFieldToken,
  getPageDimensionsMm,
  groupElements,
  matchElementsSize,
  PLACEHOLDER_CATALOG,
  PREVIEW_SCENARIOS,
  pxToMm,
  reorderElementZ,
  selectElementsInMarquee,
  snapValueMm,
  stripDecorativeBackgroundElements,
  uidScopedRecoveryKey,
  ungroupElements,
  validateTemplateForPublish,
  type AlignmentMode,
  type MarqueeRectMm,
  type PreviewScenarioId,
} from '@/utils/certificateDesignerEngine';
import { downloadSampleCertificatePdf } from '@/utils/certificatePdfRenderer';
import { CertificateTemplateCanvas } from '@/components/admin/certificates/CertificateTemplateCanvas';
import { InlineDynamicFieldEditor } from '@/components/admin/certificates/InlineDynamicFieldEditor';
import type {
  CertificateTemplateElement,
  CertificateTemplateRecord,
  CertificateTemplateVersion,
} from '@/types/domain';

type ToolTab =
  | 'fields'
  | 'text'
  | 'wording'
  | 'background'
  | 'shapes'
  | 'images'
  | 'signatories'
  | 'layers'
  | 'templates'
  | 'branding';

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
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { identity } = useAuth();
  const { publishedConfig } = useConfiguration();
  const actorUid = identity?.uid || 'anon';
  const actorName = identity?.displayName || 'Authorized Admin';
  const brandingKit = publishedConfig?.credentialsConfig?.brandingKit || DEFAULT_CREDENTIALS_CONFIG.brandingKit!;

  const [template, setTemplate] = useState<CertificateTemplateRecord>(() => createBlankTemplate(actorUid, actorName));
  const [loading, setLoading] = useState(Boolean(templateId));
  const [historyPast, setHistoryPast] = useState<CertificateTemplateRecord[]>([]);
  const [historyFuture, setHistoryFuture] = useState<CertificateTemplateRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<CertificateTemplateElement[]>([]);
  const [leftTab, setLeftTab] = useState<ToolTab>(searchParams.get('start') === 'import' ? 'background' : 'fields');
  const [fieldSearch, setFieldSearch] = useState('');
  const [showLeftPanel, setShowLeftPanel] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
  const [showRightPanel, setShowRightPanel] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true));
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(0.68);
  // Dense grid disabled by default per B.2 acceptance feedback
  const [showGrid, setShowGrid] = useState(false);
  const [showRulers, setShowRulers] = useState(false);
  const [showSafeMargins, setShowSafeMargins] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [sampleScenario, setSampleScenario] = useState<PreviewScenarioId>('short');
  const [guides, setGuides] = useState<{ xMm?: number | null; yMm?: number | null }>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err' | 'warn'; text: string } | null>(null);
  const [conflictServerTpl, setConflictServerTpl] = useState<CertificateTemplateRecord | null>(null);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [versions, setVersions] = useState<CertificateTemplateVersion[]>([]);
  const [recoveryCandidate, setRecoveryCandidate] = useState<CertificateTemplateRecord | null>(null);
  const [pendingBgImport, setPendingBgImport] = useState<{
    dataUrl: string;
    fileName: string;
    width: number;
    height: number;
    byteSize: number;
  } | null>(null);

  const bgInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const replaceImgInputRef = useRef<HTMLInputElement>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const justDraggedRef = useRef(false);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRectMm | null>(null);
  const marqueeRef = useRef<{
    startClientX: number;
    startClientY: number;
    startMmX: number;
    startMmY: number;
    additive: boolean;
  } | null>(null);
  const dragStateRef = useRef<{
    mode: 'drag' | 'resize' | 'rotate';
    elementId: string;
    startX: number;
    startY: number;
    origXMm: number;
    origYMm: number;
    origWMm: number;
    origHMm: number;
    origRot: number;
  } | null>(null);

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
          try {
            const raw = localStorage.getItem(uidScopedRecoveryKey(actorUid, fetched.id));
            if (raw) {
              const localTpl = JSON.parse(raw) as CertificateTemplateRecord;
              if (localTpl.updatedAt > fetched.updatedAt) {
                setRecoveryCandidate(localTpl);
              }
            }
          } catch {
            // ignore corrupted recovery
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
  const pageDims = useMemo(() => getPageDimensionsMm(template.layout), [template.layout]);
  const bgDpi = useMemo(
    () =>
      estimateEffectiveDpi({
        pixelWidth: template.layout.backgroundImageNaturalWidth,
        pixelHeight: template.layout.backgroundImageNaturalHeight,
        pageWidthMm: pageDims.widthMm,
        pageHeightMm: pageDims.heightMm,
      }),
    [template.layout.backgroundImageNaturalWidth, template.layout.backgroundImageNaturalHeight, pageDims],
  );

  const filteredFields = useMemo(() => {
    const q = fieldSearch.trim().toLowerCase();
    if (!q) return PLACEHOLDER_CATALOG;
    return PLACEHOLDER_CATALOG.filter(
      (f) => f.label.toLowerCase().includes(q) || f.group.toLowerCase().includes(q) || f.key.toLowerCase().includes(q),
    );
  }, [fieldSearch]);

  const scriptWarning = useMemo(
    () => (selectedElement?.text ? detectUnsupportedPdfCharacters(selectedElement.text) : { hasUnsupported: false, scripts: [] }),
    [selectedElement],
  );

  const commitChange = useCallback(
    (updater: (prev: CertificateTemplateRecord) => CertificateTemplateRecord, pushUndo = true) => {
      setTemplate((prev) => {
        const next = { ...updater(prev), updatedAt: new Date().toISOString() };
        if (pushUndo) {
          setHistoryPast((p) => [...p.slice(-29), prev]);
          setHistoryFuture([]);
        }
        try {
          localStorage.setItem(uidScopedRecoveryKey(actorUid, next.id), JSON.stringify(next));
        } catch {
          // ignore quota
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
        if (!silent) setToast({ kind: 'warn', text: 'Built-in templates are protected. Create an editable copy first.' });
        return;
      }
      setSaving(true);
      try {
        const res = await saveCertificateTemplateDraftWithConflictCheck({
          template: { ...template, updatedByUid: actorUid, lastEditedByName: actorName },
          expectedRevisionToken: template.revisionToken,
        });
        if (res.conflict && res.serverTemplate) {
          setConflictServerTpl(res.serverTemplate);
          setToast({ kind: 'warn', text: 'Concurrent edit detected! Choose how to resolve before saving.' });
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
        if (!silent) setToast({ kind: 'ok', text: `Draft saved (rev ${res.saved.revisionToken ?? 1}).` });
        if (!templateId) navigate(`/admin/certificates/designer/${res.saved.id}`, { replace: true });
      } catch (err) {
        if (!silent) setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save draft.' });
      } finally {
        setSaving(false);
      }
    },
    [template, actorUid, actorName, templateId, navigate],
  );

  const handleSaveAsSeparateCopy = async () => {
    const newId = `tpl_copy_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      const copy = await duplicateCertificateTemplate({
        source: template,
        newId,
        actorUid,
        actorName,
        newName: `${template.name} (Recovered Copy)`,
      });
      setConflictServerTpl(null);
      setDirty(false);
      navigate(`/admin/certificates/designer/${copy.id}`, { replace: true });
      setToast({ kind: 'ok', text: `Saved local work as "${copy.name}".` });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Could not create separate copy.' });
    }
  };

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

  const handleDuplicateSelected = useCallback(() => {
    const chosen = template.elements.filter((el) => selectedIds.includes(el.id));
    if (chosen.length === 0) return;
    const cloned = cloneElementsWithFreshIds(chosen, 6);
    commitChange((p) => ({ ...p, elements: [...p.elements, ...cloned] }));
    setSelectedIds(cloned.map((c) => c.id));
  }, [template.elements, selectedIds, commitChange]);

  const handleGroupSelected = useCallback(() => {
    const res = groupElements(template.elements, selectedIds);
    if (!res.groupId) {
      setToast({ kind: 'warn', text: 'Select at least 2 unlocked elements (Shift+Click) to group.' });
      return;
    }
    commitChange((p) => ({ ...p, elements: res.elements }));
    setToast({ kind: 'ok', text: 'Elements grouped.' });
  }, [template.elements, selectedIds, commitChange]);

  const handleUngroupSelected = useCallback(() => {
    commitChange((p) => ({ ...p, elements: ungroupElements(p.elements, selectedIds) }));
    setToast({ kind: 'ok', text: 'Elements ungrouped.' });
  }, [selectedIds, commitChange]);

  // Complete Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveDraft(false);
        return;
      }
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const chosen = template.elements.filter((el) => selectedIds.includes(el.id));
        if (chosen.length > 0) {
          setClipboard(chosen);
          setToast({ kind: 'ok', text: `Copied ${chosen.length} element(s).` });
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && clipboard.length > 0) {
        e.preventDefault();
        const pasted = cloneElementsWithFreshIds(clipboard, 8);
        commitChange((p) => ({ ...p, elements: [...p.elements, ...pasted] }));
        setSelectedIds(pasted.map((x) => x.id));
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        if (e.shiftKey) handleUngroupSelected();
        else handleGroupSelected();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelectedIds(template.elements.filter((el) => !el.locked && !el.hidden).map((el) => el.id));
      } else if (e.key === 'Escape') {
        setSelectedIds([]);
        setMarqueeRect(null);
        marqueeRef.current = null;
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length > 0) {
        commitChange((prev) => ({
          ...prev,
          elements: prev.elements.filter((el) => !selectedIds.includes(el.id) || el.locked),
        }));
        setSelectedIds([]);
      } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key) && selectedIds.length > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 5 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        commitChange((p) => ({
          ...p,
          elements: p.elements.map((el) =>
            selectedIds.includes(el.id) && !el.locked
              ? { ...el, xMm: Math.max(0, Number((el.xMm + dx).toFixed(1))), yMm: Math.max(0, Number((el.yMm + dy).toFixed(1))) }
              : el,
          ),
        }), false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSaveDraft, handleUndo, handleRedo, handleDuplicateSelected, handleGroupSelected, handleUngroupSelected, selectedIds, clipboard, template.elements, commitChange]);

  // Pointer drag / resize / rotate handlers (group-aware!)
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dxMm = pxToMm(e.clientX - ds.startX, zoom);
      const dyMm = pxToMm(e.clientY - ds.startY, zoom);
      const grid = snapEnabled ? (template.layout.gridSizeMm ?? 4) : 0;

      if (ds.mode === 'rotate') {
        const nextRot = Math.round((ds.origRot + (e.clientX - ds.startX) * 0.6) % 360);
        setTemplate((prev) => ({
          ...prev,
          elements: prev.elements.map((el) => (el.id === ds.elementId ? { ...el, rotationDeg: nextRot } : el)),
        }));
      } else if (ds.mode === 'drag') {
        const rawX = ds.origXMm + dxMm;
        const rawY = ds.origYMm + dyMm;
        const targetX = snapEnabled ? [pageDims.widthMm / 2 - ds.origWMm / 2, template.layout.safeMarginMm ?? 15] : [];
        const targetY = snapEnabled ? [pageDims.heightMm / 2 - ds.origHMm / 2, template.layout.safeMarginMm ?? 15] : [];
        const nextX = snapValueMm(rawX, grid, targetX);
        const nextY = snapValueMm(rawY, grid, targetY);
        setGuides({
          xMm: Math.abs(nextX - (pageDims.widthMm / 2 - ds.origWMm / 2)) < 0.5 ? pageDims.widthMm / 2 : null,
          yMm: Math.abs(nextY - (pageDims.heightMm / 2 - ds.origHMm / 2)) < 0.5 ? pageDims.heightMm / 2 : null,
        });
        setTemplate((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === ds.elementId ? { ...el, xMm: Math.max(0, nextX), yMm: Math.max(0, nextY) } : el,
          ),
        }));
      } else {
        const targetEl = template.elements.find((e) => e.id === ds.elementId);
        const dims = applyAspectRatioResize({
          origWidthMm: ds.origWMm,
          origHeightMm: ds.origHMm,
          nextWidthMm: ds.origWMm + dxMm,
          nextHeightMm: ds.origHMm + dyMm,
          aspectRatioLocked: Boolean(targetEl?.aspectRatioLocked),
          driver: 'corner',
        });
        setTemplate((prev) => ({
          ...prev,
          elements: prev.elements.map((el) =>
            el.id === ds.elementId ? { ...el, widthMm: dims.widthMm, heightMm: dims.heightMm } : el,
          ),
        }));
      }
      setDirty(true);
    };
    const onPointerUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        justDraggedRef.current = true;
        window.setTimeout(() => { justDraggedRef.current = false; }, 120);
        setGuides({});
      }
      if (marqueeRef.current) {
        setMarqueeRect((rect) => {
          if (rect) {
            const hits = selectElementsInMarquee(template.elements, rect);
            if (hits.length > 0) {
              setSelectedIds((prev) =>
                marqueeRef.current?.additive
                  ? Array.from(new Set([...prev, ...hits]))
                  : hits,
              );
              justDraggedRef.current = true;
              window.setTimeout(() => { justDraggedRef.current = false; }, 120);
            }
          }
          return null;
        });
        marqueeRef.current = null;
      }
    };
    const onMarqueeMove = (e: PointerEvent) => {
      const m = marqueeRef.current;
      if (!m) return;
      setMarqueeRect({
        x1: m.startMmX,
        y1: m.startMmY,
        x2: m.startMmX + pxToMm(e.clientX - m.startClientX, zoom),
        y2: m.startMmY + pxToMm(e.clientY - m.startClientY, zoom),
      });
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointermove', onMarqueeMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointermove', onMarqueeMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [zoom, snapEnabled, template.layout, template.elements, pageDims]);

  const startPointerOp = (mode: 'drag' | 'resize' | 'rotate', e: React.PointerEvent, el: CertificateTemplateElement) => {
    setHistoryPast((p) => [...p.slice(-29), template]);
    setHistoryFuture([]);
    dragStateRef.current = {
      mode,
      elementId: el.id,
      startX: e.clientX,
      startY: e.clientY,
      origXMm: el.xMm,
      origYMm: el.yMm,
      origWMm: el.widthMm,
      origHMm: el.heightMm ?? 12,
      origRot: el.rotationDeg ?? 0,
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

  const applyAlignment = (mode: AlignmentMode) => {
    commitChange((p) => ({
      ...p,
      elements: alignElements({
        elements: p.elements,
        selectedIds,
        mode,
        pageWidthMm: pageDims.widthMm,
        pageHeightMm: pageDims.heightMm,
      }),
    }));
  };

  const autoSpaceSignatories = (count: 1 | 2 | 3 | 4) => {
    const isPortrait = template.orientation === 'portrait';
    const margin = isPortrait ? 18 : 24;
    const usable = pageDims.widthMm - margin * 2;
    const gap = count > 1 ? 10 : 0;
    const slotW = Number(((usable - gap * (count - 1)) / count).toFixed(1));
    const y = isPortrait ? 236 : 154;
    const defaultLabels = ['Secretary', 'Assistant Secretary', 'Faculty Coordinator', 'Event Chairperson'];
    const slots = Array.from({ length: count }).map((_, i) => ({
      slotId: `sig_${i + 1}`,
      label: defaultLabels[i] || `Officer ${i + 1}`,
      officerName: defaultLabels[i] || `Officer ${i + 1}`,
      defaultDesignation: `${defaultLabels[i] || 'Officer'}, SAMPRITI`,
      xMm: Number((margin + i * (slotW + gap)).toFixed(1)),
      yMm: y,
      widthMm: slotW,
      align: 'center' as const,
      fontSize: count >= 4 ? 10 : 11.5,
    }));
    commitChange((p) => {
      const nonSig = p.elements.filter((e) => e.type !== 'signatory_block');
      const sigEls: CertificateTemplateElement[] = slots.map((s) => ({
        id: `el_${s.slotId}`,
        type: 'signatory_block',
        label: s.label,
        signatorySlotId: s.slotId,
        xMm: s.xMm,
        yMm: s.yMm,
        widthMm: s.widthMm,
        heightMm: 22,
        align: 'center',
        colorHex: p.layout.primaryColorHex,
      }));
      return { ...p, signatorySlots: slots, elements: [...nonSig, ...sigEls] };
    });
    setToast({ kind: 'ok', text: `Arranged ${count} balanced signatory block(s).` });
  };

  // Smart Canva background import: ask before replacing decorative frames!
  const handleSelectBackgroundFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, { maxWidth: 1600, maxHeight: 1130, quality: 0.78 });
      setPendingBgImport({ ...compressed, fileName: file.name });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Background import failed.' });
    }
  };

  const finalizeBackgroundImport = (mode: 'replace_frame' | 'preserve' | 'clean') => {
    if (!pendingBgImport) return;
    commitChange((prev) => {
      let nextElements = prev.elements;
      if (mode === 'replace_frame') {
        nextElements = stripDecorativeBackgroundElements(prev.elements);
      } else if (mode === 'clean') {
        nextElements = [
          {
            id: `name_${Date.now()}`,
            type: 'heading',
            label: 'Recipient Name',
            text: '{{recipientName}}',
            xMm: 24,
            yMm: Math.round(pageDims.heightMm * 0.42),
            widthMm: pageDims.widthMm - 48,
            heightMm: 20,
            align: 'center',
            fontFamily: 'times',
            fontSize: 34,
            fontWeight: 'bold',
            colorHex: '#0F2942',
            autoFit: true,
          },
          {
            id: `ref_${Date.now()}`,
            type: 'reference_slot',
            label: 'Reference Number',
            text: 'REF: {{referenceNumber}}',
            xMm: 22,
            yMm: pageDims.heightMm - 24,
            widthMm: 110,
            heightMm: 7,
            align: 'left',
            fontFamily: 'courier',
            fontSize: 9.5,
            colorHex: '#334155',
          },
        ];
      }
      return {
        ...prev,
        elements: nextElements,
        layout: {
          ...prev.layout,
          backgroundImageDataUrl: pendingBgImport.dataUrl,
          backgroundImageName: pendingBgImport.fileName,
          backgroundImageNaturalWidth: pendingBgImport.width,
          backgroundImageNaturalHeight: pendingBgImport.height,
          backgroundImageFit: 'cover',
          backgroundImageOpacity: 1,
          backgroundImageScale: 1,
          backgroundImageXMm: 0,
          backgroundImageYMm: 0,
          backgroundImageLocked: true,
          isFlattenedBackground: true,
        },
      };
    });
    const name = pendingBgImport.fileName;
    const kb = Math.round(pendingBgImport.byteSize / 1024);
    setPendingBgImport(null);
    setToast({ kind: 'ok', text: `Imported background "${name}" (${kb} KB).` });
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
        yMm: 18,
        widthMm: 26,
        heightMm: Number(((26 * compressed.height) / Math.max(1, compressed.width)).toFixed(1)),
        imageDataUrl: compressed.dataUrl,
        imageNaturalWidth: compressed.width,
        imageNaturalHeight: compressed.height,
        imageFit: 'contain',
        aspectRatioLocked: true,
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
        template: { ...template, changeSummary: template.changeSummary || `Published from designer (${new Date().toISOString().slice(0, 10)})` },
        publishedByUid: actorUid,
        publishedByName: actorName,
      });
      setTemplate((prev) => ({ ...prev, status: 'active', currentVersion: ver.versionNumber }));
      setDirty(false);
      setToast({ kind: 'ok', text: `Published immutable version v${ver.versionNumber}.` });
      if (!templateId) navigate(`/admin/certificates/designer/${template.id}`, { replace: true });
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Publishing failed.' });
    }
  };

  const handleOpenVersions = async () => {
    setShowHistoryModal(true);
    try {
      setVersions(await listCertificateTemplateVersions(template.id));
    } catch {
      setVersions([]);
    }
  };

  const validationLabel =
    validation.blockingErrors.length > 0
      ? `${validation.blockingErrors.length} Blocking Error${validation.blockingErrors.length > 1 ? 's' : ''}`
      : validation.warnings.length > 0
        ? `${validation.warnings.length} Advisory Warning${validation.warnings.length > 1 ? 's' : ''}`
        : 'Ready to Publish';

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
          <button type="button" onClick={() => navigate('/admin/certificates')} className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium hover:bg-white/20">
            <ArrowLeft className="h-3.5 w-3.5" /> Library
          </button>
          <input
            type="text"
            value={template.name}
            onChange={(e) => commitChange((prev) => ({ ...prev, name: e.target.value }))}
            aria-label="Template name"
            className="w-44 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white placeholder:text-white/60 focus:border-amber-300 focus:outline-none sm:w-60"
          />
          <span className="hidden rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold sm:inline">
            v{template.currentVersion} {dirty ? '• Unsaved' : '• Saved'}
          </span>
          <span className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold md:inline ${validation.serializedBytes > FIRESTORE_TEMPLATE_WARN_BYTES ? 'bg-amber-500 text-navy-950' : 'bg-white/10 text-beige-100'}`}>
            {(validation.serializedBytes / 1024).toFixed(0)} KB
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={handleUndo} disabled={historyPast.length === 0} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 disabled:opacity-40" title="Undo (Ctrl+Z)"><Undo2 className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={handleRedo} disabled={historyFuture.length === 0} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 disabled:opacity-40" title="Redo (Ctrl+Y)"><Redo2 className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => setShowShortcutsModal(true)} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20" title="Keyboard shortcuts"><HelpCircle className="h-3.5 w-3.5" /></button>
          <button
            type="button"
            onClick={() => setShowValidationModal(true)}
            title="Open Pre-Publication Validation Centre"
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
              validation.blockingErrors.length > 0 ? 'bg-rose-600 text-white' : validation.warnings.length > 0 ? 'bg-amber-500 text-navy-950' : 'bg-emerald-600 text-white'
            }`}
          >
            {validation.blockingErrors.length > 0 ? <ShieldAlert className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {validationLabel}
          </button>
          <button type="button" onClick={() => void handleSaveDraft(false)} disabled={saving} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25">
            <Save className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Save Draft'}
          </button>
          <button type="button" onClick={() => setShowPreviewModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25">
            <Eye className="h-3.5 w-3.5" /> Preview
          </button>
          <button type="button" onClick={() => void downloadSampleCertificatePdf({ template, sampleMode: sampleScenario === 'short' ? 'short' : 'long' })} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 text-xs font-semibold hover:bg-white/25">
            <Download className="h-3.5 w-3.5" /> Test PDF
          </button>
          <button type="button" onClick={() => void handleOpenVersions()} className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20" title="Version history"><History className="h-3.5 w-3.5" /></button>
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
        <div className={`flex items-center justify-between px-4 py-1.5 text-xs font-medium ${toast.kind === 'ok' ? 'bg-emerald-100 text-emerald-900' : toast.kind === 'warn' ? 'bg-amber-100 text-amber-900' : 'bg-rose-100 text-rose-900'}`}>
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
        <div className="flex flex-wrap items-center justify-between gap-2 bg-rose-100 px-4 py-2 text-xs text-rose-900">
          <span className="flex items-center gap-1.5"><AlertTriangle className="h-4 w-4" /> Another administrator saved revision {conflictServerTpl.revisionToken}. Silent overwrite prevented.</span>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setTemplate(conflictServerTpl); setConflictServerTpl(null); setDirty(false); }} className="rounded bg-rose-700 px-2 py-1 font-bold text-white">Load Server Version</button>
            <button type="button" onClick={() => void handleSaveAsSeparateCopy()} className="rounded bg-navy-900 px-2 py-1 font-bold text-white">Save Mine as Copy</button>
            <button
              type="button"
              onClick={async () => {
                if (!window.confirm('Re-check the latest server revision and overwrite it with your local changes?')) return;
                try {
                  const latest = await getCertificateTemplate(template.id);
                  const expected = latest?.revisionToken ?? conflictServerTpl.revisionToken;
                  const res = await saveCertificateTemplateDraftWithConflictCheck({
                    template: { ...template, updatedByUid: actorUid, lastEditedByName: actorName },
                    expectedRevisionToken: expected,
                  });
                  if (res.conflict && res.serverTemplate) {
                    setConflictServerTpl(res.serverTemplate);
                    setToast({ kind: 'warn', text: `Another edit arrived (rev ${res.serverTemplate.revisionToken}). Review again before overwriting.` });
                    return;
                  }
                  setTemplate(res.saved);
                  setConflictServerTpl(null);
                  setDirty(false);
                  setToast({ kind: 'ok', text: `Saved local changes as rev ${res.saved.revisionToken}.` });
                } catch (err) {
                  setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Retry save failed.' });
                }
              }}
              className="rounded border border-rose-400 px-2 py-1 font-semibold"
            >
              Keep Mine & Retry
            </button>
          </div>
        </div>
      )}

      {/* Main 3-Column Editor Workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Tool Panel */}
        {showLeftPanel && (
          <aside className="flex w-72 shrink-0 border-r border-slate-300 bg-white">
            <nav className="flex w-20 shrink-0 flex-col gap-0.5 border-r border-slate-200 bg-slate-50 p-1 text-[10px] font-semibold">
              {([
                ['fields', 'Fields'],
                ['wording', 'Wording'],
                ['text', 'Text'],
                ['background', 'Background'],
                ['shapes', 'Shapes'],
                ['images', 'Logos'],
                ['signatories', 'Signatories'],
                ['layers', 'Layers'],
                ['templates', 'Templates'],
                ['branding', 'Branding'],
              ] as Array<[ToolTab, string]>).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLeftTab(id)}
                  className={`rounded-lg px-1 py-2 text-center transition ${leftTab === id ? 'bg-navy-900 text-white' : 'text-slate-600 hover:bg-slate-200/70'}`}
                >
                  {label}
                </button>
              ))}
            </nav>

            <div className="flex-1 space-y-2.5 overflow-auto p-3 text-xs">
              {leftTab === 'fields' && (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-400" />
                    <input value={fieldSearch} onChange={(e) => setFieldSearch(e.target.value)} placeholder="Search dynamic fields…" className="w-full rounded-lg border border-slate-300 py-1.5 pl-7 pr-2 text-[11px]" />
                  </div>
                  <p className="text-[10px] text-slate-500">Click any field token to insert onto the certificate.</p>
                  {filteredFields.map((f) => (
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
                          widthMm: 160,
                          heightMm: 14,
                          align: 'center',
                          fontSize: f.key === 'recipientName' ? 30 : 13,
                          fontWeight: f.key === 'recipientName' ? 'bold' : 'normal',
                          colorHex: template.layout.primaryColorHex,
                          autoFit: true,
                        })
                      }
                      className="flex w-full flex-col rounded-lg border border-slate-200 px-2.5 py-1.5 text-left hover:border-navy-400 hover:bg-beige-50"
                    >
                      <span className="font-semibold text-navy-900">{formatFriendlyFieldToken(f.key)}</span>
                      <span className="text-[10px] text-slate-500">{f.description || f.group}</span>
                    </button>
                  ))}
                </>
              )}

              {leftTab === 'wording' && (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-600">Insert a grammatically polished, editable wording preset.</p>
                  {CERTIFICATE_WORDING_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        addElement({
                          id: `wrd_${preset.id}_${Date.now()}`,
                          type: 'text',
                          label: `${preset.label} Wording`,
                          text: preset.text,
                          xMm: 34,
                          yMm: 112,
                          widthMm: pageDims.widthMm - 68,
                          heightMm: 26,
                          align: 'center',
                          fontFamily: template.layout.fontFamily,
                          fontSize: 14.5,
                          lineHeight: 1.45,
                          colorHex: '#1E293B',
                          autoFit: true,
                        })
                      }
                      className="block w-full rounded-lg border border-slate-200 p-2 text-left hover:border-navy-400 hover:bg-beige-50"
                    >
                      <p className="font-bold text-navy-900">{preset.label}</p>
                      <p className="mt-0.5 text-[10px] text-slate-500">{preset.text}</p>
                    </button>
                  ))}
                </div>
              )}

              {leftTab === 'text' && (
                <div className="space-y-2">
                  <button type="button" onClick={() => addElement({ id: `hdg_${Date.now()}`, type: 'heading', label: 'Heading', text: 'Certificate Heading', xMm: 45, yMm: 50, widthMm: 180, heightMm: 16, align: 'center', fontSize: 28, fontWeight: 'bold', colorHex: template.layout.primaryColorHex, autoFit: true })} className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 font-bold hover:bg-beige-50"><Type className="h-4 w-4" /> Add Heading</button>
                  <button type="button" onClick={() => addElement({ id: `txt_${Date.now()}`, type: 'text', label: 'Body Text', text: 'For active participation in {{eventName}} during {{academicSession}}.', xMm: 45, yMm: 110, widthMm: 180, heightMm: 20, align: 'center', fontSize: 14, colorHex: '#334155', autoFit: true })} className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 font-medium hover:bg-beige-50"><Plus className="h-4 w-4" /> Add Body Text</button>
                  <button type="button" onClick={() => addElement({ id: `qr_${Date.now()}`, type: 'qr_box', label: 'Verification QR', xMm: 136, yMm: 150, widthMm: 24, heightMm: 24, colorHex: template.layout.primaryColorHex })} className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 font-medium hover:bg-beige-50"><QrCode className="h-4 w-4" /> Add QR Placeholder</button>
                </div>
              )}

              {leftTab === 'shapes' && (
                <div className="space-y-2">
                  <button type="button" onClick={() => addElement({ id: `div_${Date.now()}`, type: 'divider', label: 'Accent Divider', xMm: 75, yMm: 100, widthMm: 120, heightMm: 1, colorHex: template.layout.accentColorHex })} className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 hover:bg-beige-50"><Square className="h-4 w-4" /> Horizontal Divider</button>
                  <button type="button" onClick={() => addElement({ id: `rect_${Date.now()}`, type: 'rect', label: 'Accent Block', xMm: 20, yMm: 20, widthMm: 60, heightMm: 20, backgroundColorHex: template.layout.primaryColorHex })} className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 hover:bg-beige-50"><Square className="h-4 w-4" /> Color Rectangle</button>
                  <button type="button" onClick={() => addElement({ id: `frame_${Date.now()}`, type: 'border_frame', label: 'Institutional Border', xMm: 8, yMm: 8, widthMm: pageDims.widthMm - 16, heightMm: pageDims.heightMm - 16, borderColorHex: template.layout.primaryColorHex, colorHex: template.layout.accentColorHex, borderWidthMm: 1.5 })} className="flex w-full items-center gap-2 rounded-xl border border-slate-300 px-3 py-2 hover:bg-beige-50"><Square className="h-4 w-4" /> Institutional Border</button>
                </div>
              )}

              {leftTab === 'images' && (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-600">Upload official society or institution logos (PNG/JPEG/WebP). Avoid personal handwritten signatures.</p>
                  <input ref={imgInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleImportImageElement(e)} />
                  <button type="button" onClick={() => imgInputRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 px-3 py-2 font-semibold text-white hover:bg-navy-800">
                    <ImageIcon className="h-4 w-4" /> Upload Logo / Image
                  </button>
                </div>
              )}

              {leftTab === 'background' && (
                <div className="space-y-3">
                  <p className="text-[11px] text-slate-600">Import a flattened Canva, Photoshop, or Illustrator design (PNG/JPEG/WebP) as a locked background.</p>
                  <input ref={bgInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => void handleSelectBackgroundFile(e)} />
                  <button type="button" onClick={() => bgInputRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-navy-900 px-3 py-2 font-semibold text-white hover:bg-navy-800">
                    <Upload className="h-4 w-4" /> Import Background
                  </button>
                  {template.layout.backgroundImageDataUrl && (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                      <p className="truncate text-[11px] font-bold text-navy-900">{template.layout.backgroundImageName || 'Imported Background'}</p>
                      {bgDpi !== null && (
                        <p className={`text-[10px] font-semibold ${bgDpi < 140 ? 'text-amber-700' : 'text-emerald-700'}`}>
                          {template.layout.backgroundImageNaturalWidth}×{template.layout.backgroundImageNaturalHeight} px • ~{bgDpi} DPI
                        </p>
                      )}
                      <label className="block text-[11px]">
                        Fit Mode
                        <select value={template.layout.backgroundImageFit || 'cover'} onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, backgroundImageFit: e.target.value as 'contain' | 'cover' | 'original' | 'stretch' } }))} className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1">
                          <option value="cover">Fill / Cover</option>
                          <option value="contain">Fit / Contain</option>
                          <option value="original">Original Aspect</option>
                          <option value="stretch">Stretch (may distort)</option>
                        </select>
                      </label>
                      <label className="block text-[11px]">
                        Opacity ({Math.round((template.layout.backgroundImageOpacity ?? 1) * 100)}%)
                        <input type="range" min="0.1" max="1" step="0.05" value={template.layout.backgroundImageOpacity ?? 1} onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, backgroundImageOpacity: Number(e.target.value) } }))} className="w-full" />
                      </label>
                      <label className="block text-[11px]">
                        Scale ({Math.round((template.layout.backgroundImageScale ?? 1) * 100)}%)
                        <input type="range" min="0.5" max="1.6" step="0.05" value={template.layout.backgroundImageScale ?? 1} onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, backgroundImageScale: Number(e.target.value) } }))} className="w-full" />
                      </label>
                      <button type="button" onClick={() => commitChange((p) => ({ ...p, layout: { ...p.layout, backgroundImageDataUrl: undefined, backgroundImageName: undefined, isFlattenedBackground: false } }))} className="w-full rounded-lg border border-rose-300 bg-white py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50">
                        Remove Background
                      </button>
                    </div>
                  )}
                  <label className="block text-[11px]">
                    Background Color
                    <input type="color" value={template.layout.backgroundColorHex} onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, backgroundColorHex: e.target.value } }))} className="mt-1 h-8 w-full cursor-pointer rounded border border-slate-300" />
                  </label>
                  <label className="block text-[11px]">
                    Page Orientation
                    <select value={template.orientation} onChange={(e) => { const o = e.target.value as 'portrait' | 'landscape'; commitChange((p) => ({ ...p, orientation: o, layout: { ...p.layout, orientation: o } })); }} className="mt-1 w-full rounded border border-slate-300 px-2 py-1">
                      <option value="landscape">A4 Landscape (297×210 mm)</option>
                      <option value="portrait">A4 Portrait (210×297 mm)</option>
                    </select>
                  </label>
                </div>
              )}

              {leftTab === 'signatories' && (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-slate-600">Auto-space 1 to 4 signatories. Never prints Super Admin as a default designation.</p>
                  <div className="grid grid-cols-4 gap-1">
                    {([1, 2, 3, 4] as const).map((n) => (
                      <button key={n} type="button" onClick={() => autoSpaceSignatories(n)} className="rounded-lg border border-slate-300 py-1.5 text-[11px] font-bold hover:bg-navy-50">
                        {n}
                      </button>
                    ))}
                  </div>
                  {template.signatorySlots.map((slot) => (
                    <div key={slot.slotId} className="space-y-1 rounded-xl border border-slate-200 p-2">
                      <input type="text" value={slot.officerName || slot.label} placeholder="Officer Name / Title" onChange={(e) => commitChange((p) => ({ ...p, signatorySlots: p.signatorySlots.map((s) => (s.slotId === slot.slotId ? { ...s, officerName: e.target.value, label: e.target.value } : s)) }))} className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-semibold" />
                      <input type="text" value={slot.defaultDesignation} placeholder="Institutional Designation" onChange={(e) => commitChange((p) => ({ ...p, signatorySlots: p.signatorySlots.map((s) => (s.slotId === slot.slotId ? { ...s, defaultDesignation: e.target.value } : s)) }))} className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]" />
                      <input type="text" value={slot.department || ''} placeholder="Department / Institution (optional)" onChange={(e) => commitChange((p) => ({ ...p, signatorySlots: p.signatorySlots.map((s) => (s.slotId === slot.slotId ? { ...s, department: e.target.value } : s)) }))} className="w-full rounded border border-slate-300 px-2 py-1 text-[11px]" />
                    </div>
                  ))}
                  <button type="button" onClick={() => { const slotId = `sig_${Date.now()}`; commitChange((p) => ({ ...p, signatorySlots: [...p.signatorySlots, { slotId, label: 'New Officer', officerName: 'New Officer', defaultDesignation: 'Authorized Designation', xMm: 115, yMm: 154, widthMm: 64, align: 'center', fontSize: 11.5 }], elements: [...p.elements, { id: `el_${slotId}`, type: 'signatory_block', label: 'New Officer', signatorySlotId: slotId, xMm: 115, yMm: 154, widthMm: 64, heightMm: 22, align: 'center', colorHex: p.layout.primaryColorHex }] })); }} className="flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-400 py-1.5 font-semibold text-navy-900 hover:bg-beige-50">
                    <Users className="h-3.5 w-3.5" /> Add Signatory Block
                  </button>
                </div>
              )}

              {leftTab === 'templates' && (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-500">Replace layout from a preset (undoable with Ctrl+Z).</p>
                  {SYSTEM_CERTIFICATE_TEMPLATES.map((preset) => (
                    <button key={preset.id} type="button" onClick={() => commitChange((prev) => ({ ...prev, orientation: preset.orientation, layout: { ...preset.layout }, elements: JSON.parse(JSON.stringify(preset.elements)), signatorySlots: JSON.parse(JSON.stringify(preset.signatorySlots)) }))} className="block w-full rounded-lg border border-slate-200 px-2.5 py-2 text-left hover:border-navy-400 hover:bg-beige-50">
                      <p className="font-bold text-navy-900">{preset.name}</p>
                      <p className="text-[10px] text-slate-500">{preset.orientation.toUpperCase()} • {preset.elements.length} elements</p>
                    </button>
                  ))}
                </div>
              )}

              {leftTab === 'branding' && (
                <div className="space-y-2.5 text-[11px]">
                  <p className="text-slate-600">Apply institutional colors, typography, and footer wording from the Branding Kit explicitly (never alters published versions).</p>
                  <button
                    type="button"
                    onClick={() => {
                      commitChange((p) => applyBrandingKitToTemplate(p, brandingKit));
                      setToast({ kind: 'ok', text: 'Applied Institutional Branding Kit to this draft.' });
                    }}
                    className="w-full rounded-xl bg-navy-900 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                  >
                    Apply Institutional Branding
                  </button>
                  <label className="block font-semibold">Primary Color <input type="color" value={template.layout.primaryColorHex} onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, primaryColorHex: e.target.value } }))} className="mt-1 h-7 w-full rounded border" /></label>
                  <label className="block font-semibold">Accent Color <input type="color" value={template.layout.accentColorHex} onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, accentColorHex: e.target.value } }))} className="mt-1 h-7 w-full rounded border" /></label>
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" checked={template.layout.showDisclaimer !== false} onChange={(e) => commitChange((p) => ({ ...p, layout: { ...p.layout, showDisclaimer: e.target.checked } }))} />
                    Show readable footer note
                  </label>
                  <label className="block font-semibold">
                    Footer Wording
                    <textarea rows={3} value={template.footerDisclaimer} onChange={(e) => commitChange((p) => ({ ...p, footerDisclaimer: e.target.value }))} className="mt-1 w-full rounded border border-slate-300 p-1.5 text-[11px] font-normal" />
                  </label>
                </div>
              )}

              {leftTab === 'layers' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                    <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5" /> Layers ({template.elements.length})</span>
                    <div className="flex gap-1">
                      <button type="button" onClick={handleGroupSelected} title="Group selected (Ctrl+G)" className="rounded border p-0.5 hover:bg-slate-100"><Group className="h-3 w-3" /></button>
                      <button type="button" onClick={handleUngroupSelected} title="Ungroup selected (Ctrl+Shift+G)" className="rounded border p-0.5 hover:bg-slate-100"><Ungroup className="h-3 w-3" /></button>
                    </div>
                  </div>
                  {[...template.elements].reverse().map((el) => (
                    <div
                      key={el.id}
                      onClick={(e) => setSelectedIds((prev) => (e.shiftKey ? (prev.includes(el.id) ? prev.filter((x) => x !== el.id) : [...prev, el.id]) : [el.id]))}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-2 py-1.5 ${selectedIds.includes(el.id) ? 'border-sky-500 bg-sky-50' : 'border-slate-200 bg-white'}`}
                    >
                      <span className="truncate text-[11px] font-medium text-navy-900">
                        {el.groupId ? '▦ ' : ''}{el.label || el.type}
                      </span>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={(e) => { e.stopPropagation(); commitChange((p) => ({ ...p, elements: reorderElementZ(p.elements, el.id, 'forward') })); }} title="Bring forward"><ArrowUp className="h-3 w-3 text-slate-500" /></button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); commitChange((p) => ({ ...p, elements: reorderElementZ(p.elements, el.id, 'backward') })); }} title="Send backward"><ArrowDown className="h-3 w-3 text-slate-500" /></button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); commitChange((p) => ({ ...p, elements: p.elements.map((item) => (item.id === el.id ? { ...item, hidden: !item.hidden } : item)) })); }} title="Toggle visibility">{el.hidden ? <EyeOff className="h-3 w-3 text-slate-400" /> : <Eye className="h-3 w-3 text-slate-600" />}</button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); commitChange((p) => ({ ...p, elements: p.elements.map((item) => (item.id === el.id ? { ...item, locked: !item.locked } : item)) })); }} title="Toggle lock">{el.locked ? <Lock className="h-3 w-3 text-amber-600" /> : <Unlock className="h-3 w-3 text-slate-400" />}</button>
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => setShowLeftPanel((v) => !v)} className="rounded p-1 hover:bg-slate-100" title="Toggle left panel"><PanelLeft className="h-4 w-4 text-slate-600" /></button>
              <button type="button" onClick={() => setShowGrid((v) => !v)} className={`inline-flex items-center gap-1 rounded px-2 py-1 ${showGrid ? 'bg-navy-100 font-semibold text-navy-900' : 'text-slate-600 hover:bg-slate-100'}`}><Grid className="h-3.5 w-3.5" /> Grid</button>
              <button type="button" onClick={() => setShowRulers((v) => !v)} className={`rounded px-2 py-1 ${showRulers ? 'bg-navy-100 font-semibold text-navy-900' : 'text-slate-600 hover:bg-slate-100'}`}>Rulers</button>
              <button type="button" onClick={() => setShowSafeMargins((v) => !v)} className={`rounded px-2 py-1 ${showSafeMargins ? 'bg-sky-100 font-semibold text-sky-900' : 'text-slate-600 hover:bg-slate-100'}`}>Margins</button>
              <button type="button" onClick={() => setSnapEnabled((v) => !v)} className={`rounded px-2 py-1 ${snapEnabled ? 'bg-emerald-100 font-semibold text-emerald-900' : 'text-slate-600 hover:bg-slate-100'}`}>Snap</button>
              <select value={sampleScenario} onChange={(e) => setSampleScenario(e.target.value as PreviewScenarioId)} className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium">
                {PREVIEW_SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setZoom((z) => Math.max(0.3, Number((z - 0.1).toFixed(2))))} className="rounded p-1 hover:bg-slate-100"><ZoomOut className="h-4 w-4" /></button>
              <span className="w-11 text-center font-mono text-[11px]">{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.1).toFixed(2))))} className="rounded p-1 hover:bg-slate-100"><ZoomIn className="h-4 w-4" /></button>
              <button type="button" onClick={() => setZoom(0.68)} className="rounded border border-slate-300 px-2 py-0.5 text-[11px]">Fit</button>
              <button type="button" onClick={() => setZoom(1)} className="rounded border border-slate-300 px-2 py-0.5 text-[11px]">100%</button>
              <button type="button" onClick={() => setShowRightPanel((v) => !v)} className="rounded p-1 hover:bg-slate-100" title="Toggle properties panel"><PanelRight className="h-4 w-4 text-slate-600" /></button>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-200/80 p-6">
            <CertificateTemplateCanvas
              template={template}
              scale={zoom}
              sampleMode={sampleScenario === 'short' ? 'short' : 'long'}
              selectedIds={selectedIds}
              showGrid={showGrid}
              showRulers={showRulers}
              showSafeMargins={showSafeMargins}
              interactive
              guides={guides}
              marqueeRect={marqueeRect}
              onSelectElement={(id, shift) =>
                setSelectedIds((prev) => (shift ? (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]) : [id]))
              }
              onStartDrag={(e, el) => startPointerOp('drag', e, el)}
              onStartResize={(e, el) => startPointerOp('resize', e, el)}
              onStartRotate={(e, el) => startPointerOp('rotate', e, el)}
              onCanvasPointerDown={(e) => {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const startMmX = pxToMm(e.clientX - rect.left, zoom);
                const startMmY = pxToMm(e.clientY - rect.top, zoom);
                marqueeRef.current = {
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  startMmX,
                  startMmY,
                  additive: e.shiftKey,
                };
                setMarqueeRect({ x1: startMmX, y1: startMmY, x2: startMmX, y2: startMmY });
              }}
              onCanvasBackgroundClick={() => {
                if (justDraggedRef.current) return;
                setSelectedIds([]);
              }}
            />
          </div>
        </main>

        {/* Right Properties Panel */}
        {showRightPanel && (
          <aside className="w-64 shrink-0 overflow-auto border-l border-slate-300 bg-white p-3 text-xs">
            <h3 className="mb-2 border-b border-slate-200 pb-1.5 font-bold text-navy-900">
              {selectedIds.length > 1 ? `${selectedIds.length} Selected` : selectedElement ? `Properties: ${selectedElement.label || selectedElement.type}` : 'Properties'}
            </h3>

            {selectedIds.length > 0 && (
              <div className="mb-3 space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2">
                <p className="text-[10px] font-bold uppercase text-slate-500">Align & Arrange</p>
                <div className="grid grid-cols-4 gap-1 text-[10px] font-semibold">
                  <button type="button" onClick={() => applyAlignment('left')} className="rounded border bg-white py-1 hover:bg-navy-50">Left</button>
                  <button type="button" onClick={() => applyAlignment('center')} className="rounded border bg-white py-1 hover:bg-navy-50">Center</button>
                  <button type="button" onClick={() => applyAlignment('right')} className="rounded border bg-white py-1 hover:bg-navy-50">Right</button>
                  <button type="button" onClick={() => applyAlignment('center_page')} className="rounded border bg-white py-1 hover:bg-navy-50">Mid</button>
                  <button type="button" onClick={() => applyAlignment('top')} className="rounded border bg-white py-1 hover:bg-navy-50">Top</button>
                  <button type="button" onClick={() => applyAlignment('middle')} className="rounded border bg-white py-1 hover:bg-navy-50">V-Mid</button>
                  <button type="button" onClick={() => applyAlignment('bottom')} className="rounded border bg-white py-1 hover:bg-navy-50">Bot</button>
                  <button type="button" onClick={handleDuplicateSelected} className="rounded border bg-white py-1 hover:bg-navy-50" title="Duplicate (Ctrl+D)"><Copy className="mx-auto h-3 w-3" /></button>
                </div>
                {selectedIds.length >= 2 && (
                  <div className="grid grid-cols-2 gap-1 pt-1 text-[10px] font-semibold">
                    <button type="button" onClick={handleGroupSelected} className="rounded border bg-white py-1">Group</button>
                    <button type="button" onClick={handleUngroupSelected} className="rounded border bg-white py-1">Ungroup</button>
                    <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: matchElementsSize({ elements: p.elements, selectedIds, dimension: 'width' }) }))} className="rounded border bg-white py-1">Match W</button>
                    <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: matchElementsSize({ elements: p.elements, selectedIds, dimension: 'height' }) }))} className="rounded border bg-white py-1">Match H</button>
                  </div>
                )}
                {selectedIds.length >= 3 && (
                  <div className="grid grid-cols-2 gap-1 text-[10px] font-semibold">
                    <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: distributeElements({ elements: p.elements, selectedIds, axis: 'horizontal' }) }))} className="rounded border bg-white py-1">Distribute H</button>
                    <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: distributeElements({ elements: p.elements, selectedIds, axis: 'vertical' }) }))} className="rounded border bg-white py-1">Distribute V</button>
                  </div>
                )}
              </div>
            )}

            {!selectedElement ? (
              <p className="text-[11px] text-slate-500">Select an element to edit its properties, or Shift+Click multiple elements to group and align.</p>
            ) : (
              <div className="space-y-2.5">
                <label className="block text-[10px] font-semibold text-slate-600">
                  Layer Name
                  <input type="text" value={selectedElement.label || ''} onChange={(e) => updateSelected({ label: e.target.value })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" />
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[10px] font-semibold text-slate-600">X (mm)<input type="number" step="0.5" value={selectedElement.xMm} onChange={(e) => updateSelected({ xMm: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                  <label className="text-[10px] font-semibold text-slate-600">Y (mm)<input type="number" step="0.5" value={selectedElement.yMm} onChange={(e) => updateSelected({ yMm: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                  <label className="text-[10px] font-semibold text-slate-600">Width (mm)<input type="number" step="0.5" value={selectedElement.widthMm} onChange={(e) => {
                    const nextW = Number(e.target.value);
                    const dims = applyAspectRatioResize({ origWidthMm: selectedElement.widthMm, origHeightMm: selectedElement.heightMm ?? 12, nextWidthMm: nextW, nextHeightMm: selectedElement.heightMm ?? 12, aspectRatioLocked: selectedElement.aspectRatioLocked, driver: 'width' });
                    updateSelected(dims);
                  }} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                  <label className="text-[10px] font-semibold text-slate-600">Height (mm)<input type="number" step="0.5" value={selectedElement.heightMm ?? 12} onChange={(e) => {
                    const nextH = Number(e.target.value);
                    const dims = applyAspectRatioResize({ origWidthMm: selectedElement.widthMm, origHeightMm: selectedElement.heightMm ?? 12, nextWidthMm: selectedElement.widthMm, nextHeightMm: nextH, aspectRatioLocked: selectedElement.aspectRatioLocked, driver: 'height' });
                    updateSelected(dims);
                  }} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                  <label className="text-[10px] font-semibold text-slate-600">Rotate (°)<input type="number" value={selectedElement.rotationDeg ?? 0} onChange={(e) => updateSelected({ rotationDeg: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                  <label className="text-[10px] font-semibold text-slate-600">Opacity<input type="number" min="0.1" max="1" step="0.1" value={selectedElement.opacity ?? 1} onChange={(e) => updateSelected({ opacity: Math.min(1, Math.max(0.1, Number(e.target.value))) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                </div>

                {selectedElement.type === 'image' && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2 text-[11px]">
                    <label className="flex items-center gap-2 font-medium text-navy-900">
                      <input type="checkbox" checked={selectedElement.aspectRatioLocked !== false} onChange={(e) => updateSelected({ aspectRatioLocked: e.target.checked })} />
                      Lock Aspect Ratio
                    </label>
                    {selectedElement.imageNaturalWidth && selectedElement.imageNaturalHeight && (
                      <button
                        type="button"
                        onClick={() => updateSelected({ heightMm: Number(((selectedElement.widthMm * selectedElement.imageNaturalHeight!) / selectedElement.imageNaturalWidth!).toFixed(1)) })}
                        className="w-full rounded border bg-white py-1 text-[10px] font-semibold hover:bg-navy-50"
                      >
                        Restore Original Proportions
                      </button>
                    )}
                    <input
                      ref={replaceImgInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const c = await compressImageFileToDataUrl(file, { maxWidth: 600, maxHeight: 600, quality: 0.85 });
                          updateSelected({
                            imageDataUrl: c.dataUrl,
                            imageNaturalWidth: c.width,
                            imageNaturalHeight: c.height,
                            heightMm: Number(((selectedElement.widthMm * c.height) / Math.max(1, c.width)).toFixed(1)),
                          });
                        } catch (err) {
                          setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Replace image failed.' });
                        }
                      }}
                    />
                    <button type="button" onClick={() => replaceImgInputRef.current?.click()} className="w-full rounded border bg-white py-1 text-[10px] font-semibold hover:bg-navy-50">
                      Replace Image (Keep Position)
                    </button>
                  </div>
                )}

                {['text', 'heading', 'badge', 'reference_slot', 'date_slot'].includes(selectedElement.type) && (
                  <>
                    <InlineDynamicFieldEditor
                      value={selectedElement.text || ''}
                      onChange={(nextText) => updateSelected({ text: nextText })}
                    />
                    {scriptWarning.hasUnsupported && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-[10px] text-amber-900">
                        Warning: {scriptWarning.scripts.join(', ')} characters may not render properly in exported PDFs yet.
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <label className="text-[10px] font-semibold text-slate-600">Font<select value={selectedElement.fontFamily || template.layout.fontFamily} onChange={(e) => updateSelected({ fontFamily: e.target.value as 'helvetica' | 'times' | 'courier' })} className="mt-0.5 w-full rounded border border-slate-300 px-1 py-1 text-xs"><option value="helvetica">Sans Serif</option><option value="times">Academic Serif</option><option value="courier">Monospace</option></select></label>
                      <label className="text-[10px] font-semibold text-slate-600">Size (pt)<input type="number" min="6" max="72" value={selectedElement.fontSize ?? 12} onChange={(e) => updateSelected({ fontSize: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                      <label className="text-[10px] font-semibold text-slate-600">Align<select value={selectedElement.align || 'left'} onChange={(e) => updateSelected({ align: e.target.value as 'left' | 'center' | 'right' })} className="mt-0.5 w-full rounded border border-slate-300 px-1 py-1 text-xs"><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></select></label>
                      <label className="text-[10px] font-semibold text-slate-600">Transform<select value={selectedElement.textTransform || 'none'} onChange={(e) => updateSelected({ textTransform: e.target.value as 'none' | 'uppercase' | 'lowercase' | 'capitalize' })} className="mt-0.5 w-full rounded border border-slate-300 px-1 py-1 text-xs"><option value="none">None</option><option value="uppercase">UPPERCASE</option><option value="capitalize">Title Case</option><option value="lowercase">lowercase</option></select></label>
                      <label className="text-[10px] font-semibold text-slate-600">Line Ht<input type="number" step="0.05" min="1" max="2.5" value={selectedElement.lineHeight ?? 1.25} onChange={(e) => updateSelected({ lineHeight: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                      <label className="text-[10px] font-semibold text-slate-600">Spacing<input type="number" step="0.2" min="-1" max="8" value={selectedElement.letterSpacing ?? 0} onChange={(e) => updateSelected({ letterSpacing: Number(e.target.value) })} className="mt-0.5 w-full rounded border border-slate-300 px-1.5 py-1 text-xs" /></label>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => updateSelected({ fontWeight: selectedElement.fontWeight === 'bold' ? 'normal' : 'bold' })} className={`flex-1 rounded border py-1 text-xs font-bold ${selectedElement.fontWeight === 'bold' ? 'bg-navy-900 text-white' : 'bg-white'}`}>B</button>
                      <button type="button" onClick={() => updateSelected({ fontStyle: selectedElement.fontStyle === 'italic' ? 'normal' : 'italic' })} className={`flex-1 rounded border py-1 text-xs italic ${selectedElement.fontStyle === 'italic' ? 'bg-navy-900 text-white' : 'bg-white'}`}>I</button>
                      <button type="button" onClick={() => updateSelected({ textDecoration: selectedElement.textDecoration === 'underline' ? 'none' : 'underline' })} className={`flex-1 rounded border py-1 text-xs underline ${selectedElement.textDecoration === 'underline' ? 'bg-navy-900 text-white' : 'bg-white'}`}>U</button>
                    </div>
                    <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                      <input type="checkbox" checked={Boolean(selectedElement.autoFit)} onChange={(e) => updateSelected({ autoFit: e.target.checked })} />
                      Auto-fit long text inside box
                    </label>
                  </>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[10px] font-semibold text-slate-600">Text / Line<input type="color" value={selectedElement.colorHex || template.layout.primaryColorHex} onChange={(e) => updateSelected({ colorHex: e.target.value })} className="mt-0.5 h-7 w-full rounded border border-slate-300" /></label>
                  <label className="text-[10px] font-semibold text-slate-600">Fill Color<input type="color" value={selectedElement.backgroundColorHex || '#FFFFFF'} onChange={(e) => updateSelected({ backgroundColorHex: e.target.value })} className="mt-0.5 h-7 w-full rounded border border-slate-300" /></label>
                </div>

                <div className="grid grid-cols-4 gap-1 border-t border-slate-200 pt-2">
                  <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: reorderElementZ(p.elements, selectedElement.id, 'back') }))} className="rounded border py-1" title="Send to back"><ArrowDownToLine className="mx-auto h-3 w-3" /></button>
                  <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: reorderElementZ(p.elements, selectedElement.id, 'backward') }))} className="rounded border py-1" title="Send backward"><ArrowDown className="mx-auto h-3 w-3" /></button>
                  <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: reorderElementZ(p.elements, selectedElement.id, 'forward') }))} className="rounded border py-1" title="Bring forward"><ArrowUp className="mx-auto h-3 w-3" /></button>
                  <button type="button" onClick={() => commitChange((p) => ({ ...p, elements: reorderElementZ(p.elements, selectedElement.id, 'front') }))} className="rounded border py-1" title="Bring to front"><ArrowUpToLine className="mx-auto h-3 w-3" /></button>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button type="button" onClick={() => updateSelected({ locked: !selectedElement.locked })} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 py-1.5 text-[11px] font-semibold">
                    {selectedElement.locked ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />} {selectedElement.locked ? 'Unlock' : 'Lock'}
                  </button>
                  <button type="button" disabled={Boolean(selectedElement.locked)} onClick={() => { commitChange((p) => ({ ...p, elements: p.elements.filter((el) => el.id !== selectedElement.id) })); setSelectedIds([]); }} className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-rose-300 py-1.5 text-[11px] font-semibold text-rose-700 disabled:opacity-40">
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Background Import Choice Modal (fixes overlapping border issue!) */}
      {pendingBgImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h3 className="font-serif text-lg font-bold text-navy-900">Import External Background</h3>
            <p className="mt-1 text-xs text-slate-600">
              <strong>{pendingBgImport.fileName}</strong> ({pendingBgImport.width}×{pendingBgImport.height} px, {Math.round(pendingBgImport.byteSize / 1024)} KB compressed). Choose how to apply it:
            </p>
            <div className="mt-4 space-y-2 text-xs">
              <button type="button" onClick={() => finalizeBackgroundImport('replace_frame')} className="w-full rounded-xl bg-navy-900 px-3 py-2.5 text-left font-semibold text-white hover:bg-navy-800">
                1. Replace existing decorative border & background
                <span className="block text-[10px] font-normal text-beige-200">Recommended for Canva/Photoshop designs (prevents overlapping borders).</span>
              </button>
              <button type="button" onClick={() => finalizeBackgroundImport('preserve')} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-left font-semibold text-navy-900 hover:bg-beige-50">
                2. Keep all existing elements & place background behind
              </button>
              <button type="button" onClick={() => finalizeBackgroundImport('clean')} className="w-full rounded-xl border border-rose-200 px-3 py-2.5 text-left font-semibold text-rose-800 hover:bg-rose-50">
                3. Start a clean design with this background
                <span className="block text-[10px] font-normal text-rose-600">Removes current elements and keeps only Recipient Name & Reference.</span>
              </button>
            </div>
            <button type="button" onClick={() => setPendingBgImport(null)} className="mt-3 w-full rounded-lg border py-1.5 text-xs font-bold text-slate-600">Cancel</button>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-lg font-bold text-navy-900">Print Preview — {template.name}</h3>
              <div className="flex flex-wrap gap-2">
                <select value={sampleScenario} onChange={(e) => setSampleScenario(e.target.value as PreviewScenarioId)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium">
                  {PREVIEW_SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
                <button type="button" onClick={() => void downloadSampleCertificatePdf({ template, sampleMode: sampleScenario === 'short' ? 'short' : 'long' })} className="rounded-lg bg-navy-900 px-3 py-1 text-xs font-semibold text-white">Download Test PDF</button>
                <button type="button" onClick={() => setShowPreviewModal(false)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold">Close</button>
              </div>
            </div>
            <div className="flex justify-center overflow-auto rounded-xl bg-slate-100 p-4">
              <CertificateTemplateCanvas template={template} scale={template.orientation === 'portrait' ? 0.55 : 0.68} sampleMode={sampleScenario === 'short' ? 'short' : 'long'} showSampleWatermark printPreview />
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
              Template size: <strong>{(validation.serializedBytes / 1024).toFixed(1)} KB</strong> • Blocking errors: <strong>{validation.blockingErrors.length}</strong> • Advisory warnings: <strong>{validation.warnings.length}</strong>
            </p>
            <div className="max-h-72 space-y-2 overflow-auto">
              {validation.blockingErrors.length === 0 && validation.warnings.length === 0 && (
                <p className="rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">All validation checks passed — ready to publish.</p>
              )}
              {validation.blockingErrors.map((f) => (
                <div key={f.id} className="flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-900">
                  <div><strong>ERROR:</strong> {f.message}</div>
                  {f.elementId && <button type="button" onClick={() => { setSelectedIds([f.elementId!]); setShowValidationModal(false); }} className="shrink-0 rounded bg-rose-700 px-2 py-0.5 text-[10px] font-bold text-white">Select</button>}
                </div>
              ))}
              {validation.warnings.map((f) => (
                <div key={f.id} className="flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                  <div><strong>WARN:</strong> {f.message}{f.suggestedFix ? <span className="block text-[10px] text-amber-700">Tip: {f.suggestedFix}</span> : null}</div>
                  {f.elementId && <button type="button" onClick={() => { setSelectedIds([f.elementId!]); setShowValidationModal(false); }} className="shrink-0 rounded bg-amber-700 px-2 py-0.5 text-[10px] font-bold text-white">Select</button>}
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

      {/* Keyboard Shortcuts Reference Modal */}
      {showShortcutsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-serif text-base font-bold text-navy-900">Keyboard Shortcuts</h3>
              <button type="button" onClick={() => setShowShortcutsModal(false)} className="rounded border px-2 py-0.5 text-xs font-bold">Close</button>
            </div>
            <dl className="space-y-1.5 text-xs">
              {[
                ['Ctrl+S', 'Save draft'],
                ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
                ['Ctrl+C / Ctrl+V', 'Copy / Paste element'],
                ['Ctrl+D', 'Duplicate selected'],
                ['Ctrl+G / Ctrl+Shift+G', 'Group / Ungroup'],
                ['Ctrl+A', 'Select all unlocked'],
                ['Arrow / Shift+Arrow', 'Move 1 mm / 5 mm'],
                ['Delete', 'Remove selected unlocked'],
                ['Escape', 'Clear selection'],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between border-b border-slate-100 pb-1">
                  <dt className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-navy-900">{k}</dt>
                  <dd className="text-slate-600">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      )}
    </div>
  );
};
