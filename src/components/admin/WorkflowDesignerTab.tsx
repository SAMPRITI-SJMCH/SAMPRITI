import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  GitBranch,
  History,
  Info,
  Lock,
  Plus,
  Rocket,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  BUILTIN_WORKFLOW_TEMPLATES,
  validateWorkflowDefinition,
} from '@/config/defaultWorkflows';
import { backendApi } from '@/services/functions/backendApi';
import { ConfirmActionModal } from '@/components/admin/ConfirmActionModal';
import type {
  CustomRoleDefinition,
  UserRole,
  WorkflowStageKind,
  WorkflowTemplate,
  WorkflowTemplateDefinition,
  WorkflowTransitionAction,
  WorkflowVersion,
} from '@/types/domain';

interface WorkflowDesignerTabProps {
  workflowTemplates: WorkflowTemplate[];
  workflowVersions: WorkflowVersion[];
  roleDefinitions: CustomRoleDefinition[];
  isSuperAdmin: boolean;
  canEditDraft: boolean;
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

const STAGE_KINDS: Array<{ value: WorkflowStageKind; label: string }> = [
  { value: 'start', label: 'Start (Initial Stage)' },
  { value: 'work', label: 'Active Work' },
  { value: 'submission', label: 'Submission Received' },
  { value: 'review', label: 'Review / Approval Stage' },
  { value: 'revision', label: 'Revision Loop' },
  { value: 'approved', label: 'Approved (Completion)' },
  { value: 'rejected', label: 'Declined / Rejected (Terminal)' },
];

const TRANSITION_ACTIONS: Array<{ value: WorkflowTransitionAction; label: string; actor: 'assignee' | 'reviewer' }> = [
  { value: 'start_work', label: 'Member Starts Work', actor: 'assignee' },
  { value: 'submit_work', label: 'Member Submits Work', actor: 'assignee' },
  { value: 'begin_review', label: 'Reviewer Marks Under Review', actor: 'reviewer' },
  { value: 'request_revision', label: 'Reviewer Requests Revision', actor: 'reviewer' },
  { value: 'approve_and_complete', label: 'Reviewer Approves & Completes', actor: 'reviewer' },
  { value: 'reject', label: 'Reviewer Rejects', actor: 'reviewer' },
];

export const WorkflowDesignerTab: React.FC<WorkflowDesignerTabProps> = ({
  workflowTemplates,
  workflowVersions,
  roleDefinitions,
  isSuperAdmin,
  canEditDraft,
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const activeCustomRoles = useMemo(
    () => roleDefinitions.filter((r) => r.status === 'active'),
    [roleDefinitions],
  );

  const initialPreset = BUILTIN_WORKFLOW_TEMPLATES[0];
  const [selectedId, setSelectedId] = useState<string>(
    () => workflowTemplates[0]?.id || 'custom_workflow',
  );
  const [draftDef, setDraftDef] = useState<WorkflowTemplateDefinition>(() =>
    structuredClone(workflowTemplates[0]?.draft || initialPreset.definition),
  );
  const [baselineSnapshot, setBaselineSnapshot] = useState<string>(() =>
    JSON.stringify({
      id: workflowTemplates[0]?.id || 'custom_workflow',
      draft: workflowTemplates[0]?.draft || initialPreset.definition,
    }),
  );
  const [changeSummary, setChangeSummary] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const builderCardRef = useRef<HTMLDivElement>(null);
  const builderHeadingRef = useRef<HTMLHeadingElement>(null);
  const previewCardRef = useRef<HTMLDivElement>(null);

  const [newStageLabel, setNewStageLabel] = useState('');
  const [newStageKind, setNewStageKind] = useState<WorkflowStageKind>('review');
  const [newTrFrom, setNewTrFrom] = useState('');
  const [newTrTo, setNewTrTo] = useState('');
  const [newTrLabel, setNewTrLabel] = useState('');
  const [newTrAction, setNewTrAction] = useState<WorkflowTransitionAction>('submit_work');

  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<WorkflowTemplate | null>(null);
  const [rollbackTarget, setRollbackTarget] = useState<WorkflowVersion | null>(null);
  const [pendingSwitchAction, setPendingSwitchAction] = useState<{ label: string; run: () => void } | null>(null);

  const isDirty = useMemo(
    () => JSON.stringify({ id: selectedId, draft: draftDef }) !== baselineSnapshot,
    [selectedId, draftDef, baselineSnapshot],
  );

  const focusBuilder = () => {
    requestAnimationFrame(() => {
      builderCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      builderHeadingRef.current?.focus({ preventScroll: true });
    });
  };

  // Sync initial selection automatically once Firestore templates hydrate cleanly
  useEffect(() => {
    if (workflowTemplates.length === 0 || isDirty) return;
    const existsInDb = workflowTemplates.some((t) => t.id === selectedId);
    if (!existsInDb && selectedId === 'custom_workflow') {
      const first = workflowTemplates[0];
      const nextDraft = structuredClone(first.draft);
      setSelectedId(first.id);
      setDraftDef(nextDraft);
      setBaselineSnapshot(JSON.stringify({ id: first.id, draft: nextDraft }));
    }
  }, [workflowTemplates, selectedId, isDirty]);

  // Warn before closing tab/reloading browser with unsaved workflow edits
  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const validation = useMemo(() => validateWorkflowDefinition(draftDef), [draftDef]);

  const currentTemplateObj = useMemo(
    () => workflowTemplates.find((t) => t.id === selectedId) || null,
    [workflowTemplates, selectedId],
  );

  const templateVersions = useMemo(
    () => workflowVersions.filter((v) => v.templateId === selectedId),
    [workflowVersions, selectedId],
  );

  const applyTemplateSelection = (nextId: string, nextDef: WorkflowTemplateDefinition, dirtyOnLoad = false) => {
    const cloned = structuredClone(nextDef);
    setSelectedId(nextId);
    setDraftDef(cloned);
    setBaselineSnapshot(
      dirtyOnLoad ? '__unsaved_new_template__' : JSON.stringify({ id: nextId, draft: cloned }),
    );
    setPreviewOpen(false);
    setNewTrFrom('');
    setNewTrTo('');
    setNewTrLabel('');
    focusBuilder();
  };

  const runProtectedSwitch = (label: string, action: () => void) => {
    if (isDirty) {
      setPendingSwitchAction({ label, run: action });
      return;
    }
    action();
  };

  const loadTemplate = (tpl: WorkflowTemplate, duplicate = false) => {
    const nextId = duplicate ? `${tpl.id}_copy` : tpl.id;
    const nextDef = duplicate
      ? { ...structuredClone(tpl.draft), name: `${tpl.draft.name} (Copy)` }
      : structuredClone(tpl.draft);
    runProtectedSwitch(
      duplicate ? `duplicate "${tpl.name}"` : `open "${tpl.name}"`,
      () => applyTemplateSelection(nextId, nextDef, duplicate),
    );
  };

  const handleLoadBuiltins = async () => {
    onActionStart();
    try {
      const res = await backendApi.initializeDefaultWorkflowTemplates();
      const preset = BUILTIN_WORKFLOW_TEMPLATES[0];
      if (!isDirty && preset) {
        const cloned = structuredClone(preset.definition);
        setSelectedId(preset.id);
        setDraftDef(cloned);
        setBaselineSnapshot(JSON.stringify({ id: preset.id, draft: cloned }));
      }
      onSuccess(
        res.seededCount > 0
          ? `Loaded ${res.seededCount} standard society workflow templates ready for task assignment and customization.`
          : 'All built-in workflow templates are already initialized.',
      );
      focusBuilder();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to initialize default templates.');
    } finally {
      onActionEnd();
    }
  };

  const moveStage = (index: number, delta: -1 | 1) => {
    const swapIdx = index + delta;
    if (swapIdx < 0 || swapIdx >= draftDef.stages.length) return;
    const sorted = [...draftDef.stages].sort((a, b) => a.sortOrder - b.sortOrder);
    const tmp = sorted[index];
    sorted[index] = sorted[swapIdx];
    sorted[swapIdx] = tmp;
    setDraftDef((prev) => ({
      ...prev,
      stages: sorted.map((st, idx) => ({ ...st, sortOrder: idx + 1 })),
    }));
  };

  const handleAddStage = () => {
    const label = newStageLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!id || draftDef.stages.some((s) => s.id === id)) return;
    setDraftDef((prev) => ({
      ...prev,
      stages: [
        ...prev.stages,
        {
          id,
          label,
          kind: newStageKind,
          responsibleRole: newStageKind === 'review' ? 'reviewer' : 'assignee',
          reviewerTiers: ['super_admin', 'secretary'],
          allowSelfApproval: false,
          awardCreditsOnEnter: newStageKind === 'approved',
          sortOrder: prev.stages.length + 1,
        },
      ],
    }));
    setNewStageLabel('');
  };

  const handleAddTransition = () => {
    if (!newTrFrom || !newTrTo || !newTrLabel.trim()) return;
    const meta = TRANSITION_ACTIONS.find((a) => a.value === newTrAction);
    const trId = `tr_${newTrFrom}_${newTrTo}_${Date.now().toString().slice(-4)}`;
    setDraftDef((prev) => ({
      ...prev,
      transitions: [
        ...prev.transitions,
        {
          id: trId,
          fromStageId: newTrFrom,
          toStageId: newTrTo,
          label: newTrLabel.trim(),
          actionType: newTrAction,
          allowedActor: meta?.actor || 'reviewer',
          requireNotes: newTrAction === 'request_revision' || newTrAction === 'reject',
        },
      ],
    }));
    setNewTrLabel('');
  };

  const handleSaveDraft = async () => {
    onActionStart();
    try {
      const slug = selectedId
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_');
      const res = await backendApi.saveWorkflowTemplateDraft({
        templateId: slug,
        definition: draftDef,
      });
      setSelectedId(res.templateId);
      setBaselineSnapshot(JSON.stringify({ id: res.templateId, draft: draftDef }));
      onSuccess(`Saved workflow draft for "${draftDef.name}". Preview visually or Publish when ready.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save workflow draft.');
    } finally {
      onActionEnd();
    }
  };

  const handlePublish = async () => {
    onActionStart();
    try {
      const res = await backendApi.publishWorkflowTemplate({
        templateId: selectedId,
        definition: draftDef,
        changeSummary,
      });
      setConfirmPublishOpen(false);
      setChangeSummary('');
      setBaselineSnapshot(JSON.stringify({ id: selectedId, draft: draftDef }));
      onSuccess(
        `Published immutable workflow v${res.versionNumber} (${res.versionId}). Previously assigned tasks remain pinned to their original snapshots.`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to publish workflow version.');
    } finally {
      onActionEnd();
    }
  };

  const sortedStages = useMemo(
    () => [...draftDef.stages].sort((a, b) => a.sortOrder - b.sortOrder),
    [draftDef.stages],
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-navy-200 bg-navy-50/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-navy-900">
        <div className="flex items-start gap-2.5 max-w-3xl">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
          <p className="leading-relaxed">
            Configure multi-stage operational workflows with safe predefined transitions,
            submission checks, reviewer permissions, and credit award triggers. Tasks always keep
            their assigned workflow version immutably so new edits never alter historical tasks.
          </p>
        </div>
        {isSuperAdmin && workflowTemplates.length < BUILTIN_WORKFLOW_TEMPLATES.length && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleLoadBuiltins()}
            className="btn-primary py-1.5 px-3 text-xs shrink-0"
          >
            Load 6 Initial Society Templates
          </button>
        )}
      </div>

      <div className="portal-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-navy-800" />
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Workflow Templates ({workflowTemplates.length})
            </h2>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => {
                const newSlug = `workflow_${Date.now().toString().slice(-4)}`;
                runProtectedSwitch('create a new workflow template', () =>
                  applyTemplateSelection(
                    newSlug,
                    {
                      ...structuredClone(BUILTIN_WORKFLOW_TEMPLATES[0].definition),
                      name: 'New Society Workflow',
                      description: 'Custom multi-stage editorial or operational workflow.',
                      category: 'Operations',
                    },
                    true,
                  ),
                );
              }}
              className="btn-secondary py-1.5 px-3 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              New Template
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
          {workflowTemplates.map((tpl) => {
            const active = tpl.id === selectedId;
            return (
              <div
                key={tpl.id}
                aria-current={active ? 'true' : undefined}
                className={`rounded-xl border p-3.5 space-y-2 transition ${active
                  ? 'border-navy-900 bg-navy-50/90 ring-2 ring-navy-900 shadow-md'
                  : 'border-beige-200 bg-beige-50/60 hover:bg-beige-100/70'
                  }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-semibold text-navy-900 truncate">{tpl.name}</p>
                      {active && (
                        <span className="rounded-full bg-navy-900 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white">
                          Active in Builder
                        </span>
                      )}
                      {active && isDirty && (
                        <span className="rounded-full bg-amber-100 border border-amber-300 px-2 py-0.5 text-[9px] font-bold uppercase text-amber-900">
                          Unsaved
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {tpl.category} •{' '}
                      {tpl.latestVersionNumber > 0 ? `v${tpl.latestVersionNumber}` : 'Draft'}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase shrink-0 ${tpl.status === 'published'
                      ? 'bg-emerald-100 text-emerald-800'
                      : tpl.status === 'archived'
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-amber-100 text-amber-900'
                      }`}
                  >
                    {tpl.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 line-clamp-2">{tpl.description}</p>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => loadTemplate(tpl, false)}
                    className={active ? 'btn-primary py-1 px-2.5 text-[11px]' : 'btn-secondary py-1 px-2 text-[11px]'}
                  >
                    {active ? 'Focus Builder' : 'Open Designer'}
                  </button>
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => loadTemplate(tpl, true)}
                      className="btn-secondary py-1 px-2 text-[11px]"
                    >
                      <Copy className="h-3 w-3" />
                      Duplicate
                    </button>
                  )}
                  {isSuperAdmin && tpl.status !== 'archived' && (
                    <button
                      type="button"
                      onClick={() => setArchiveTarget(tpl)}
                      className="btn-ghost py-1 px-2 text-[11px] text-rose-700"
                    >
                      <Archive className="h-3 w-3" />
                      Archive
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {workflowTemplates.length === 0 && (
            <p className="col-span-full text-xs text-slate-500 py-3">
              No saved workflows in database yet. Click &ldquo;Load 6 Initial Society Templates&rdquo;
              above to bootstrap editable society workflows.
            </p>
          )}
        </div>
      </div>

      <div ref={builderCardRef} className="portal-card p-6 space-y-5 scroll-mt-24">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-beige-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3
                ref={builderHeadingRef}
                tabIndex={-1}
                className="font-serif text-xl font-bold text-navy-900 focus:outline-none"
              >
                Workflow Builder — {draftDef.name || selectedId}
              </h3>
              {isDirty && (
                <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                  Unsaved Draft Changes
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Template Key: <span className="font-mono">{selectedId}</span>
              {currentTemplateObj?.status === 'archived' && (
                <span className="ml-2 font-semibold text-rose-700">
                  (Archived — Read-Only; duplicate to edit)
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setPreviewOpen((p) => {
                  const next = !p;
                  if (next) {
                    requestAnimationFrame(() =>
                      previewCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
                    );
                  }
                  return next;
                })
              }
              className="btn-secondary text-xs"
            >
              {previewOpen ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {previewOpen ? 'Hide Visual Preview' : 'Preview Flow'}
            </button>
            {canEditDraft && currentTemplateObj?.status !== 'archived' && (
              <button
                type="button"
                disabled={busy || !validation.valid}
                onClick={() => void handleSaveDraft()}
                className="btn-secondary text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                Save Draft
              </button>
            )}
            {isSuperAdmin && currentTemplateObj?.status !== 'archived' ? (
              <button
                type="button"
                disabled={busy || !validation.valid}
                onClick={() => setConfirmPublishOpen(true)}
                className="btn-primary text-xs"
              >
                <Rocket className="h-3.5 w-3.5" />
                Publish Version
              </button>
            ) : (
              !isSuperAdmin && (
                <span className="inline-flex items-center gap-1 text-[11px] text-amber-800">
                  <Lock className="h-3 w-3" />
                  Super Admin publishes workflow versions
                </span>
              )
            )}
          </div>
        </div>

        {!validation.valid ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 space-y-1">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Workflow Structure Needs Attention Before Saving/Publishing:
            </p>
            <ul className="list-disc pl-5 space-y-0.5">
              {validation.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
            <span>
              Valid constrained workflow structure: clear start stage, no dead ends, and verified
              completion path.
            </span>
          </div>
        )}

        {previewOpen && (
          <div ref={previewCardRef} className="rounded-2xl border border-navy-200 bg-beige-50/70 p-4 space-y-3 text-xs">
            <p className="font-serif text-base font-bold text-navy-900">
              Visual Stage Flow Preview
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {sortedStages.map((st, idx) => (
                <React.Fragment key={st.id}>
                  <div className="rounded-xl border border-navy-200 bg-white px-3 py-2 shadow-sm">
                    <p className="font-semibold text-navy-900">
                      {idx + 1}. {st.label}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {st.kind} • {st.responsibleRole}
                      {st.awardCreditsOnEnter ? ' • Awards Credits' : ''}
                    </p>
                  </div>
                  {idx < sortedStages.length - 1 && (
                    <span className="font-bold text-navy-400">→</span>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-semibold uppercase text-navy-800">Template ID Slug</label>
            <input
              disabled={!isSuperAdmin || Boolean(currentTemplateObj)}
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="input-field mt-1 font-mono"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Workflow Name</label>
            <input
              disabled={!canEditDraft}
              value={draftDef.name}
              onChange={(e) => setDraftDef((p) => ({ ...p, name: e.target.value }))}
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Category</label>
            <input
              disabled={!canEditDraft}
              value={draftDef.category}
              onChange={(e) => setDraftDef((p) => ({ ...p, category: e.target.value }))}
              className="input-field mt-1"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="font-semibold uppercase text-navy-800">Description</label>
            <input
              disabled={!canEditDraft}
              value={draftDef.description}
              onChange={(e) => setDraftDef((p) => ({ ...p, description: e.target.value }))}
              className="input-field mt-1"
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-beige-200 pt-4">
          <h4 className="font-serif text-base font-bold text-navy-900">
            Workflow Stages &amp; Reviewers ({sortedStages.length})
          </h4>
          <div className="space-y-2 text-xs">
            {sortedStages.map((stage, idx) => (
              <div
                key={stage.id}
                className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <span className="font-mono text-[11px] text-slate-500 w-6">#{idx + 1}</span>
                  <input
                    disabled={!canEditDraft}
                    value={stage.label}
                    onChange={(e) =>
                      setDraftDef((p) => ({
                        ...p,
                        stages: p.stages.map((s) =>
                          s.id === stage.id ? { ...s, label: e.target.value } : s,
                        ),
                      }))
                    }
                    className="input-field py-1 max-w-[200px]"
                  />
                  <span className="rounded-md bg-white border border-beige-200 px-2 py-0.5 font-mono text-[10px] text-navy-800">
                    {stage.kind}
                  </span>
                  {(stage.kind === 'review' || stage.kind === 'approved') && (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1 text-[11px]">
                        <input
                          type="checkbox"
                          disabled={!canEditDraft}
                          checked={stage.reviewerTiers.includes('secretary')}
                          onChange={(e) => {
                            const next: UserRole[] = e.target.checked
                              ? Array.from(new Set([...stage.reviewerTiers, 'secretary']))
                              : stage.reviewerTiers.filter((r) => r !== 'secretary');
                            setDraftDef((p) => ({
                              ...p,
                              stages: p.stages.map((s) =>
                                s.id === stage.id
                                  ? { ...s, reviewerTiers: next.includes('super_admin') ? next : ['super_admin', ...next] }
                                  : s,
                              ),
                            }));
                          }}
                        />
                        Secretary reviews
                      </label>
                      {activeCustomRoles.length > 0 && (
                        <select
                          disabled={!canEditDraft}
                          value={stage.reviewerCustomRoleIds?.[0] || ''}
                          onChange={(e) => {
                            const rid = e.target.value;
                            setDraftDef((p) => ({
                              ...p,
                              stages: p.stages.map((s) =>
                                s.id === stage.id
                                  ? { ...s, reviewerCustomRoleIds: rid ? [rid] : [] }
                                  : s,
                              ),
                            }));
                          }}
                          className="input-field py-1 text-[11px]"
                        >
                          <option value="">No custom role reviewer</option>
                          {activeCustomRoles.map((cr) => (
                            <option key={cr.id} value={cr.id}>
                              Allow reviewer: {cr.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}
                  {stage.kind === 'approved' && (
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                      <input
                        type="checkbox"
                        disabled={!canEditDraft}
                        checked={stage.awardCreditsOnEnter}
                        onChange={(e) =>
                          setDraftDef((p) => ({
                            ...p,
                            stages: p.stages.map((s) =>
                              s.id === stage.id
                                ? { ...s, awardCreditsOnEnter: e.target.checked }
                                : s,
                            ),
                          }))
                        }
                      />
                      Trigger credits on completion
                    </label>
                  )}
                </div>

                {canEditDraft && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveStage(idx, -1)}
                      aria-label={`Move ${stage.label} up`}
                      className="rounded-lg border border-beige-300 bg-white p-1.5 text-navy-800 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedStages.length - 1}
                      onClick={() => moveStage(idx, 1)}
                      aria-label={`Move ${stage.label} down`}
                      className="rounded-lg border border-beige-300 bg-white p-1.5 text-navy-800 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {stage.kind !== 'start' && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraftDef((p) => ({
                            ...p,
                            stages: p.stages.filter((s) => s.id !== stage.id),
                            transitions: p.transitions.filter(
                              (t) => t.fromStageId !== stage.id && t.toStageId !== stage.id,
                            ),
                          }))
                        }
                        aria-label={`Remove ${stage.label}`}
                        className="rounded-lg border border-beige-300 bg-white p-1.5 text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {canEditDraft && (
            <div className="flex flex-wrap gap-2 text-xs pt-1">
              <input
                value={newStageLabel}
                onChange={(e) => setNewStageLabel(e.target.value)}
                placeholder="New stage label (e.g. Faculty Review)"
                className="input-field max-w-xs"
              />
              <select
                value={newStageKind}
                onChange={(e) => setNewStageKind(e.target.value as WorkflowStageKind)}
                className="input-field max-w-[210px]"
              >
                {STAGE_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
              <button type="button" onClick={handleAddStage} className="btn-secondary text-xs">
                <Plus className="h-3.5 w-3.5" />
                Add Stage
              </button>
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-beige-200 pt-4 text-xs">
          <h4 className="font-serif text-base font-bold text-navy-900">
            Stage Transitions ({draftDef.transitions.length})
          </h4>
          <div className="flex flex-wrap gap-2">
            {draftDef.transitions.map((tr) => (
              <span
                key={tr.id}
                className="inline-flex items-center gap-2 rounded-lg border border-beige-200 bg-beige-50 px-2.5 py-1.5"
              >
                <span className="font-semibold text-navy-900">{tr.label}:</span>
                <span className="font-mono text-[11px] text-slate-600">
                  {tr.fromStageId} → {tr.toStageId}
                </span>
                {canEditDraft && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraftDef((p) => ({
                        ...p,
                        transitions: p.transitions.filter((x) => x.id !== tr.id),
                      }))
                    }
                    className="text-rose-700 hover:underline font-bold"
                    aria-label={`Remove transition ${tr.label}`}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>

          {canEditDraft && (
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-1">
              <select
                value={newTrFrom}
                onChange={(e) => setNewTrFrom(e.target.value)}
                className="input-field"
              >
                <option value="">From stage...</option>
                {sortedStages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                value={newTrTo}
                onChange={(e) => setNewTrTo(e.target.value)}
                className="input-field"
              >
                <option value="">To stage...</option>
                {sortedStages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                value={newTrAction}
                onChange={(e) => setNewTrAction(e.target.value as WorkflowTransitionAction)}
                className="input-field"
              >
                {TRANSITION_ACTIONS.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
              <input
                value={newTrLabel}
                onChange={(e) => setNewTrLabel(e.target.value)}
                placeholder="Transition label"
                className="input-field"
              />
              <button type="button" onClick={handleAddTransition} className="btn-secondary">
                <Plus className="h-3.5 w-3.5" />
                Add Transition
              </button>
            </div>
          )}
        </div>

        <div className="space-y-3 border-t border-beige-200 pt-4 text-xs">
          <h4 className="font-serif text-base font-bold text-navy-900">
            Submission Requirements &amp; Credit Trigger
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="inline-flex items-center gap-2 rounded-xl border border-beige-200 bg-beige-50 p-3 font-medium">
              <input
                type="checkbox"
                disabled={!canEditDraft}
                checked={draftDef.submissionRequirements.requireAttachment}
                onChange={(e) =>
                  setDraftDef((p) => ({
                    ...p,
                    submissionRequirements: {
                      ...p.submissionRequirements,
                      requireAttachment: e.target.checked,
                    },
                  }))
                }
              />
              Require Uploaded File Attachment
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl border border-beige-200 bg-beige-50 p-3 font-medium">
              <input
                type="checkbox"
                disabled={!canEditDraft}
                checked={draftDef.submissionRequirements.requireExternalLink}
                onChange={(e) =>
                  setDraftDef((p) => ({
                    ...p,
                    submissionRequirements: {
                      ...p.submissionRequirements,
                      requireExternalLink: e.target.checked,
                    },
                  }))
                }
              />
              Require External Link
            </label>
            <div>
              <label className="font-semibold uppercase text-navy-800">Min Summary Length</label>
              <input
                type="number"
                min={0}
                max={500}
                disabled={!canEditDraft}
                value={draftDef.submissionRequirements.minSummaryLength}
                onChange={(e) =>
                  setDraftDef((p) => ({
                    ...p,
                    submissionRequirements: {
                      ...p.submissionRequirements,
                      minSummaryLength: Math.max(0, Number(e.target.value) || 0),
                    },
                  }))
                }
                className="input-field mt-1"
              />
            </div>
            <div>
              <label className="font-semibold uppercase text-navy-800">Credit Award Trigger</label>
              <select
                disabled={!canEditDraft}
                value={draftDef.creditRule.trigger}
                onChange={(e) =>
                  setDraftDef((p) => ({
                    ...p,
                    creditRule: { trigger: e.target.value as 'on_final_approval' | 'none' },
                  }))
                }
                className="input-field mt-1"
              >
                <option value="on_final_approval">Award Task Credits Once Upon Approval</option>
                <option value="none">No Automatic Credit Award (0 credits)</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="font-semibold uppercase text-navy-800">
                Optional Author Acknowledgement Checklist Prompt
              </label>
              <input
                disabled={!canEditDraft}
                value={draftDef.submissionRequirements.checklistPrompt || ''}
                onChange={(e) =>
                  setDraftDef((p) => ({
                    ...p,
                    submissionRequirements: {
                      ...p.submissionRequirements,
                      checklistPrompt: e.target.value,
                    },
                  }))
                }
                placeholder="e.g. Confirm originality and citation formatting before submitting"
                className="input-field mt-1"
              />
            </div>
          </div>
        </div>
      </div>

      {templateVersions.length > 0 && (
        <div className="portal-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5 text-navy-800" />
            <h3 className="font-serif text-lg font-bold text-navy-900">
              Immutable Version History — {draftDef.name} ({templateVersions.length})
            </h3>
          </div>
          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-beige-200 uppercase text-slate-500">
                  <th className="py-2 pr-4">Version</th>
                  <th className="py-2 pr-4">Published</th>
                  <th className="py-2 pr-4">Publisher</th>
                  <th className="py-2 pr-4">Summary</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige-100">
                {templateVersions.map((ver) => (
                  <tr key={ver.id}>
                    <td className="py-2.5 pr-4 font-mono font-bold text-navy-900">
                      v{ver.versionNumber}
                      {currentTemplateObj?.latestPublishedVersionId === ver.id && (
                        <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                          ACTIVE
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-slate-500">
                      {new Date(ver.publishedAt).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 pr-4 font-medium">{ver.publishedByName}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{ver.changeSummary}</td>
                    <td className="py-2.5">
                      {isSuperAdmin &&
                        currentTemplateObj?.latestPublishedVersionId !== ver.id &&
                        currentTemplateObj?.status !== 'archived' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setRollbackTarget(ver)}
                            className="btn-secondary py-1 px-2.5 text-xs"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Rollback
                          </button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={confirmPublishOpen}
        title={`Publish Workflow "${draftDef.name}"?`}
        description="Publishing creates a new immutable workflow version for future tasks. Existing or archived tasks continue following the original workflow version recorded when they were created."
        confirmLabel="Publish Workflow Version"
        tone="navy"
        busy={busy}
        onCancel={() => setConfirmPublishOpen(false)}
        onConfirm={() => void handlePublish()}
      >
        <input
          value={changeSummary}
          onChange={(e) => setChangeSummary(e.target.value)}
          placeholder="Version summary note (optional)"
          className="input-field text-xs"
        />
      </ConfirmActionModal>

      <ConfirmActionModal
        open={Boolean(archiveTarget)}
        title={`Archive Workflow "${archiveTarget?.name ?? ''}"?`}
        description="Archived templates are hidden from new task creation while leaving existing historical tasks intact."
        confirmLabel="Archive Template"
        tone="rose"
        busy={busy}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return;
          onActionStart();
          try {
            await backendApi.archiveWorkflowTemplate({ templateId: archiveTarget.id });
            onSuccess(`Archived workflow template "${archiveTarget.name}".`);
            setArchiveTarget(null);
          } catch (e) {
            onError(e instanceof Error ? e.message : 'Unable to archive workflow.');
          } finally {
            onActionEnd();
          }
        }}
      />

      <ConfirmActionModal
        open={Boolean(pendingSwitchAction)}
        title="Discard Unsaved Workflow Changes?"
        description={`You have unsaved edits to "${draftDef.name || selectedId}". Save your draft first, or discard those edits to ${pendingSwitchAction?.label || 'continue'}.`}
        confirmLabel="Discard Changes & Continue"
        cancelLabel="Keep Editing"
        tone="amber"
        onCancel={() => setPendingSwitchAction(null)}
        onConfirm={() => {
          const action = pendingSwitchAction?.run;
          setPendingSwitchAction(null);
          action?.();
        }}
      />

      <ConfirmActionModal
        open={Boolean(rollbackTarget)}
        title={`Roll Back "${draftDef.name}" to v${rollbackTarget?.versionNumber ?? ''}?`}
        description="Rolling back creates a new forward immutable version matching that historical definition without mutating tasks already in flight."
        confirmLabel="Confirm Rollback"
        tone="amber"
        busy={busy}
        onCancel={() => setRollbackTarget(null)}
        onConfirm={async () => {
          if (!rollbackTarget) return;
          onActionStart();
          try {
            const res = await backendApi.rollbackWorkflowTemplate({
              targetVersionId: rollbackTarget.id,
            });
            onSuccess(`Workflow rolled back cleanly: published v${res.versionNumber}.`);
            setRollbackTarget(null);
          } catch (e) {
            onError(e instanceof Error ? e.message : 'Workflow rollback failed.');
          } finally {
            onActionEnd();
          }
        }}
      />
    </div>
  );
};

