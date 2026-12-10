import React, { useMemo, useState } from 'react';
import { Archive, Info, Lock, Plus, RotateCcw, Tags } from 'lucide-react';
import { deriveDesignationItemsFromStrings } from '@/config/defaultPortalConfig';
import type { DraftPortalConfiguration, InstitutionalDesignationConfig } from '@/types/domain';

interface InstitutionalDesignationsPanelProps {
  draft: DraftPortalConfiguration;
  canManage: boolean;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration, section: string) => void;
}

export const InstitutionalDesignationsPanel: React.FC<InstitutionalDesignationsPanelProps> = ({
  draft,
  canManage,
  onChangeDraft,
}) => {
  const [newLabel, setNewLabel] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const items: InstitutionalDesignationConfig[] = useMemo(() => {
    if (Array.isArray(draft.taxonomy.designationItems) && draft.taxonomy.designationItems.length > 0) {
      return draft.taxonomy.designationItems;
    }
    return deriveDesignationItemsFromStrings(draft.taxonomy.defaultDesignations || []);
  }, [draft.taxonomy.designationItems, draft.taxonomy.defaultDesignations]);

  const activeItems = useMemo(() => items.filter((d) => d.status === 'active'), [items]);
  const archivedItems = useMemo(() => items.filter((d) => d.status === 'archived'), [items]);

  const applyItems = (nextItems: InstitutionalDesignationConfig[]) => {
    const activeLabels = nextItems
      .filter((d) => d.status === 'active' && d.label.trim().length > 0)
      .map((d) => d.label.trim());
    onChangeDraft(
      (prev) => ({
        ...prev,
        taxonomy: {
          ...prev.taxonomy,
          designationItems: nextItems,
          defaultDesignations: activeLabels,
        },
      }),
      'taxonomy',
    );
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const label = newLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!id || items.some((x) => x.id === id || x.label.toLowerCase() === label.toLowerCase())) {
      return;
    }
    applyItems([
      ...items,
      {
        id,
        label,
        description: newDesc.trim() || undefined,
        status: 'active',
        sortOrder: items.length + 1,
      },
    ]);
    setNewLabel('');
    setNewDesc('');
  };

  const updateItem = (id: string, patch: Partial<InstitutionalDesignationConfig>) => {
    if (!canManage) return;
    applyItems(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  return (
    <div className="portal-card p-6 space-y-5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
            <Tags className="h-5 w-5 text-navy-800" />
            Institutional Designations ({activeItems.length} active, {archivedItems.length} archived)
          </h2>
          <p className="text-slate-600 mt-1 max-w-2xl">
            Manage society titles shown across member profiles, onboarding invites, and directories (such as Secretary, Assistant Secretary, Editorial Lead, Research Lead, Event Lead, Technical Lead, Reviewer, and General Society Member).
          </p>
        </div>
        {!canManage && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-900">
            <Lock className="h-3.5 w-3.5" />
            Super Admin Required to Publish
          </span>
        )}
      </div>

      <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3.5 flex items-start gap-2.5 text-navy-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
        <span>
          <strong>Designations ≠ Security Authority:</strong> Designations are organizational titles only. Renaming or archiving a designation does not alter security roles, delegated custom role permissions, or historical member records. Use <strong>Save Draft</strong> and <strong>Publish Live</strong> above to activate changes.
        </span>
      </div>

      {canManage && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] gap-2.5">
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="New designation title (e.g. Treasurer)"
            className="input-field"
          />
          <input
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Optional description of institutional duties..."
            className="input-field"
          />
          <button type="submit" className="btn-primary py-2 px-3.5 text-xs shrink-0">
            <Plus className="h-3.5 w-3.5" /> Add Designation
          </button>
        </form>
      )}

      <div className="space-y-2.5">
        {activeItems.map((item) => (
          <div
            key={item.id}
            className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 grid grid-cols-1 md:grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] gap-2.5 items-center"
          >
            <input
              disabled={!canManage}
              value={item.label}
              onChange={(e) => updateItem(item.id, { label: e.target.value })}
              aria-label={`Designation title ${item.label}`}
              className="input-field py-1.5 font-semibold bg-white"
            />
            <input
              disabled={!canManage}
              value={item.description || ''}
              onChange={(e) => updateItem(item.id, { description: e.target.value })}
              placeholder="Institutional duty summary..."
              aria-label={`Designation description for ${item.label}`}
              className="input-field py-1.5 bg-white"
            />
            {canManage && (
              <button
                type="button"
                onClick={() => updateItem(item.id, { status: 'archived' })}
                className="btn-ghost py-1.5 px-2.5 text-xs text-rose-700 justify-self-start md:justify-self-end"
                title="Archive designation (hides from new invites while preserving historical profiles)"
              >
                <Archive className="h-3.5 w-3.5" /> Archive
              </button>
            )}
          </div>
        ))}
      </div>

      {archivedItems.length > 0 && (
        <div className="pt-3 border-t border-beige-200 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Archived Designations ({archivedItems.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {archivedItems.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-slate-600"
              >
                <span>{item.label}</span>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => updateItem(item.id, { status: 'active' })}
                    className="inline-flex items-center gap-1 font-semibold text-navy-800 hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" /> Restore
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
