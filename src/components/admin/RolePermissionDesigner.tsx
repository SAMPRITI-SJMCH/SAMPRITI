import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Eye,
  Info,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  PERMISSION_CATALOG,
  RESERVED_FUTURE_PERMISSIONS,
  emptyPermissionMap,
  previewCustomRolePermissions,
} from '@/config/permissionCatalog';
import { backendApi } from '@/services/functions/backendApi';
import { CustomRoleBadge, RoleBadge } from '@/components/ui/Badges';
import { ConfirmActionModal } from '@/components/admin/ConfirmActionModal';
import type {
  CustomRoleDefinition,
  MemberProfile,
  PermissionKey,
} from '@/types/domain';

interface RolePermissionDesignerProps {
  members: MemberProfile[];
  roleDefinitions: CustomRoleDefinition[];
  isSuperAdmin: boolean;
  busy: boolean;
  onActionStart: () => void;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onActionEnd: () => void;
}

const BADGE_COLORS: Array<{ value: CustomRoleDefinition['badgeColor']; label: string }> = [
  { value: 'indigo', label: 'Editorial Indigo' },
  { value: 'navy', label: 'Society Navy' },
  { value: 'beige', label: 'Journal Cream' },
  { value: 'emerald', label: 'Verified Emerald' },
  { value: 'amber', label: 'Review Amber' },
  { value: 'rose', label: 'Urgent Rose' },
];

const QUICK_START_ROLE_PRESETS: Array<{
  id: string;
  name: string;
  description: string;
  badgeColor: CustomRoleDefinition['badgeColor'];
  defaultDesignation: string;
  perms: PermissionKey[];
}> = [
  {
    id: 'assistant_secretary',
    name: 'Assistant Secretary',
    description: 'Supports member onboarding, directory updates, announcements, and event coordination.',
    badgeColor: 'navy',
    defaultDesignation: 'Assistant Secretary',
    perms: ['member_directory.manage', 'membership.approve', 'events.manage', 'announcements.manage'],
  },
  {
    id: 'team_leader',
    name: 'Team Leader',
    description: 'Assigns committee tasks, organizes teams, and reviews peer deliverables within credit limits.',
    badgeColor: 'emerald',
    defaultDesignation: 'Team Leader',
    perms: ['tasks.manage', 'submissions.review'],
  },
  {
    id: 'editor',
    name: 'Editor',
    description: 'Reviews submissions and curates journal publications and editorial drafts.',
    badgeColor: 'indigo',
    defaultDesignation: 'Editor',
    perms: ['submissions.review', 'cms.publications.manage', 'cms.content.edit'],
  },
  {
    id: 'editorial_lead',
    name: 'Editorial Lead',
    description: 'Leads manuscript assignment, submission reviews, publications, and editorial board curation.',
    badgeColor: 'indigo',
    defaultDesignation: 'Editorial Lead',
    perms: ['tasks.manage', 'submissions.review', 'cms.publications.manage', 'cms.board.manage', 'cms.content.edit'],
  },
  {
    id: 'research_lead',
    name: 'Research Lead',
    description: 'Coordinates research tasks, peer screening reviews, and academic notices.',
    badgeColor: 'emerald',
    defaultDesignation: 'Research Lead',
    perms: ['tasks.manage', 'submissions.review', 'announcements.manage'],
  },
  {
    id: 'event_lead',
    name: 'Event Lead',
    description: 'Creates and manages society symposiums, workshops, competitions, and event feeds.',
    badgeColor: 'amber',
    defaultDesignation: 'Event Lead',
    perms: ['events.manage', 'announcements.manage', 'cms.content.edit'],
  },
  {
    id: 'technical_lead',
    name: 'Technical Lead',
    description: 'Manages CMS page layouts, media library curation, and configuration drafts without custody authority.',
    badgeColor: 'beige',
    defaultDesignation: 'Technical Lead',
    perms: ['config.edit_draft', 'cms.pages.manage', 'cms.media.manage', 'cms.content.edit'],
  },
  {
    id: 'reviewer',
    name: 'Reviewer',
    description: 'Evaluates assigned submissions cleanly without administrative directory or publishing access.',
    badgeColor: 'amber',
    defaultDesignation: 'Reviewer',
    perms: ['submissions.review'],
  },
];

export const RolePermissionDesigner: React.FC<RolePermissionDesignerProps> = ({
  members,
  roleDefinitions,
  isSuperAdmin,
  busy,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
}) => {
  const activeRoles = useMemo(
    () => roleDefinitions.filter((r) => r.status === 'active'),
    [roleDefinitions],
  );
  const archivedRoles = useMemo(
    () => roleDefinitions.filter((r) => r.status === 'archived'),
    [roleDefinitions],
  );

  const [editingRoleId, setEditingRoleId] = useState<string>('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [badgeColor, setBadgeColor] = useState<CustomRoleDefinition['badgeColor']>('indigo');
  const [defaultDesignation, setDefaultDesignation] = useState('');
  const [permissions, setPermissions] = useState<Partial<Record<PermissionKey, boolean>>>(() =>
    emptyPermissionMap(),
  );

  const [inspectedRoleId, setInspectedRoleId] = useState<string | null>(null);
  const [assignMemberUid, setAssignMemberUid] = useState('');
  const [assignRoleId, setAssignRoleId] = useState('');
  const [syncDesignation, setSyncDesignation] = useState(true);
  const [archiveTarget, setArchiveTarget] = useState<CustomRoleDefinition | null>(null);

  const loadRoleForEdit = (roleDef: CustomRoleDefinition, duplicate = false) => {
    setEditingRoleId(duplicate ? `${roleDef.id}_copy` : roleDef.id);
    setName(duplicate ? `${roleDef.name} (Copy)` : roleDef.name);
    setDescription(roleDef.description);
    setBadgeColor(roleDef.badgeColor);
    setDefaultDesignation(roleDef.defaultDesignation || '');
    setPermissions({ ...emptyPermissionMap(), ...roleDef.permissions });
  };

  const resetForm = () => {
    setEditingRoleId('');
    setName('');
    setDescription('');
    setBadgeColor('indigo');
    setDefaultDesignation('');
    setPermissions(emptyPermissionMap());
  };

  const slugId =
    editingRoleId.trim() ||
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');

  const effectivePreview = useMemo(
    () =>
      previewCustomRolePermissions({
        status: 'active',
        permissions,
      }),
    [permissions],
  );

  const enabledCatalogEntries = useMemo(
    () => PERMISSION_CATALOG.filter((p) => effectivePreview[p.key]),
    [effectivePreview],
  );

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    onActionStart();
    try {
      const res = await backendApi.saveCustomRoleDefinition({
        id: slugId,
        name,
        description,
        badgeColor,
        defaultDesignation,
        permissions,
      });
      onSuccess(`Custom society role "${name}" saved (${res.roleId}). Permissions apply immediately.`);
      resetForm();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save custom role definition.');
    } finally {
      onActionEnd();
    }
  };

  const handleArchiveRole = async () => {
    if (!archiveTarget) return;
    onActionStart();
    try {
      const res = await backendApi.archiveCustomRoleDefinition({ roleId: archiveTarget.id });
      setArchiveTarget(null);
      onSuccess(
        `Role "${archiveTarget.name}" archived and revoked cleanly across ${res.clearedMembers} member(s).`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to archive custom role.');
    } finally {
      onActionEnd();
    }
  };

  const handleAssignToMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignMemberUid) return;
    onActionStart();
    try {
      await backendApi.assignCustomRoleToMember({
        targetUid: assignMemberUid,
        customRoleId: assignRoleId || null,
        updateDesignation: syncDesignation,
      });
      onSuccess(
        assignRoleId
          ? 'Custom society role assigned. Granular permissions take effect immediately.'
          : 'Custom society role revoked cleanly from member.',
      );
      setAssignMemberUid('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to assign custom role.');
    } finally {
      onActionEnd();
    }
  };

  const inspectedMembers = useMemo(() => {
    if (!inspectedRoleId) return [];
    return members.filter((m) => m.customRoleId === inspectedRoleId);
  }, [members, inspectedRoleId]);

  const categories = Array.from(new Set(PERMISSION_CATALOG.map((p) => p.category)));

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-navy-200 bg-navy-50/70 p-4 flex items-start gap-3 text-xs text-navy-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
        <div className="space-y-1">
          <p className="font-semibold">
            Dynamic Society Roles with Rule-Enforced Security Ceilings
          </p>
          <p className="text-slate-700 leading-relaxed">
            Custom roles grant specific operational privileges (such as reviewing submissions,
            managing events, or drafting branding) without elevating accounts into Super Admin.
            Super Admin custody transfer, emergency recovery, security limits, and role administration
            stay strictly locked to verified Super Admins in database security rules.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-6 items-start">
        <form onSubmit={handleSaveRole} className="portal-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-navy-800" />
              <h2 className="font-serif text-xl font-bold text-navy-900">
                {editingRoleId ? 'Edit Custom Role' : 'Role & Permission Designer'}
              </h2>
            </div>
            {!isSuperAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                <Lock className="h-3 w-3" />
                Super Admin Required
              </span>
            )}
          </div>

          {isSuperAdmin && !editingRoleId && (
            <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-navy-800">
                Quick-Start Society Role Templates (Pre-filled Least-Privilege Presets)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_START_ROLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      const nextPerms = emptyPermissionMap();
                      for (const p of preset.perms) nextPerms[p] = true;
                      setEditingRoleId('');
                      setName(preset.name);
                      setDescription(preset.description);
                      setBadgeColor(preset.badgeColor);
                      setDefaultDesignation(preset.defaultDesignation);
                      setPermissions(nextPerms);
                    }}
                    className="rounded-lg border border-beige-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-beige-100 transition"
                  >
                    + {preset.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="font-semibold uppercase text-navy-800">Role Display Name</label>
              <input
                required
                disabled={!isSuperAdmin || busy}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Proofreading Lead, Event Convener"
                className="input-field mt-1"
              />
              {slugId && (
                <p className="mt-1 font-mono text-[10px] text-slate-500">Identifier: {slugId}</p>
              )}
            </div>

            <div>
              <label className="font-semibold uppercase text-navy-800">Default Designation</label>
              <input
                disabled={!isSuperAdmin || busy}
                value={defaultDesignation}
                onChange={(e) => setDefaultDesignation(e.target.value)}
                placeholder="Optional member title sync"
                className="input-field mt-1"
              />
            </div>

            <div>
              <label className="font-semibold uppercase text-navy-800">Role Badge Tone</label>
              <select
                disabled={!isSuperAdmin || busy}
                value={badgeColor}
                onChange={(e) =>
                  setBadgeColor(e.target.value as CustomRoleDefinition['badgeColor'])
                }
                className="input-field mt-1"
              >
                {BADGE_COLORS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold uppercase text-navy-800">Badge Preview</label>
              <div className="mt-2">
                <CustomRoleBadge name={name.trim() || 'Custom Role Preview'} color={badgeColor} />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="font-semibold uppercase text-navy-800">
                Responsibility Description
              </label>
              <input
                required
                disabled={!isSuperAdmin || busy}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Plain-English summary of duties and scope..."
                className="input-field mt-1"
              />
            </div>
          </div>

          <div className="space-y-4 border-t border-beige-200 pt-4">
            <h3 className="font-serif text-base font-bold text-navy-900">
              Granular Operational Permissions Matrix
            </h3>
            {categories.map((cat) => (
              <div key={cat} className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-navy-700">
                  {cat}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {PERMISSION_CATALOG.filter((p) => p.category === cat).map((entry) => {
                    const checked = Boolean(permissions[entry.key]);
                    return (
                      <label
                        key={entry.key}
                        className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs transition ${checked
                          ? 'border-navy-400 bg-navy-50/70'
                          : 'border-beige-200 bg-beige-50/50'
                          } ${isSuperAdmin ? 'cursor-pointer hover:bg-beige-100/70' : ''}`}
                      >
                        <input
                          type="checkbox"
                          disabled={!isSuperAdmin || busy}
                          checked={checked}
                          onChange={(e) =>
                            setPermissions((prev) => ({
                              ...prev,
                              [entry.key]: e.target.checked,
                            }))
                          }
                          className="mt-0.5"
                        />
                        <span className="space-y-0.5">
                          <span className="block font-semibold text-navy-900">{entry.label}</span>
                          <span className="block text-[11px] text-slate-600 leading-snug">
                            {entry.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}

            {RESERVED_FUTURE_PERMISSIONS.length > 0 ? (
              <div className="rounded-xl border border-beige-200 bg-beige-50 px-3.5 py-2.5 text-[11px] text-slate-600">
                <strong>Reserved for future stages:</strong>{' '}
                {RESERVED_FUTURE_PERMISSIONS.map((r) => `${r.label} (${r.key})`).join(', ')}
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11px] text-emerald-950">
                <strong>Stage 2.5 Granular Website Permissions Active:</strong> Editing capabilities
                (content, pages, publications, editorial board, media) are separated from{' '}
                <code>cms.publish</code> (release publishing &amp; rollback).
              </div>
            )}
          </div>

          {isSuperAdmin && (
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button type="submit" disabled={busy} className="btn-primary text-xs">
                <Plus className="h-4 w-4" />
                {editingRoleId ? 'Save Updated Role' : 'Create Custom Role'}
              </button>
              {editingRoleId && (
                <button type="button" onClick={resetForm} className="btn-secondary text-xs">
                  Cancel Edit
                </button>
              )}
            </div>
          )}
        </form>

        <div className="space-y-6">
          <div className="portal-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-navy-800" />
              <h3 className="font-serif text-lg font-bold text-navy-900">
                Effective Access Preview
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              Preview exact live capabilities before assigning this role to any society member.
            </p>

            <div className="space-y-2 text-xs">
              <p className="font-semibold text-emerald-800">
                Allowed Operational Actions ({enabledCatalogEntries.length}):
              </p>
              {enabledCatalogEntries.length === 0 ? (
                <p className="rounded-lg border border-beige-200 bg-beige-50 p-2.5 text-slate-500">
                  No elevated permissions checked yet — standard Member access only.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {enabledCatalogEntries.map((item) => (
                    <li
                      key={item.key}
                      className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-emerald-950"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                      <span>
                        <strong>{item.label}</strong>
                        <span className="block text-[10px] text-emerald-800">
                          Enforced in {item.rulesEnforced}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              <div className="rounded-xl border border-navy-200 bg-navy-50/70 p-3 space-y-1 text-[11px] text-navy-900 mt-3">
                <p className="font-semibold">Task &amp; Review Visibility Scope</p>
                <p className="text-slate-700">
                  {permissions['tasks.manage'] ||
                  permissions['tasks.view_all'] ||
                  permissions['projects.manage']
                    ? 'Society-wide Task Visibility: holders can inspect tasks across all society projects and teams.'
                    : permissions['submissions.review']
                      ? 'Least-Privilege Scoped Reviewer: holders see only tasks assigned to them, led by them, coordinated by them, or naming them in Reviewer UIDs (enable "Read All Society Tasks" only if broad browsing is intended).'
                      : 'Personal Scope Only: holders see tasks assigned to them, led by their team, coordinated in their project, or assigned to them for review.'}
                </p>
                <p className="text-slate-600">
                  Credit Ledger Administration:{' '}
                  {permissions['credits.award']
                    ? 'Enabled within active Secretary cap.'
                    : 'Separated — review approvals use task reward rules only without full credit ledger management.'}
                </p>
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3 space-y-1 text-[11px] text-rose-900 mt-3">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  Always Blocked (Cannot Be Delegated)
                </p>
                <p>
                  Super Admin succession, bootstrap custody, security caps, published config
                  rollbacks, credit deductions, and academic session archival.
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleAssignToMember} className="portal-card p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-navy-800" />
              <h3 className="font-serif text-lg font-bold text-navy-900">
                Assign or Revoke Custom Role
              </h3>
            </div>
            <select
              required
              disabled={!isSuperAdmin || busy}
              value={assignMemberUid}
              onChange={(e) => setAssignMemberUid(e.target.value)}
              className="input-field"
            >
              <option value="">Select active member...</option>
              {members
                .filter((m) => m.status === 'active' && m.role !== 'super_admin')
                .map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.name} ({m.customRoleName || m.role})
                  </option>
                ))}
            </select>
            <select
              disabled={!isSuperAdmin || busy}
              value={assignRoleId}
              onChange={(e) => setAssignRoleId(e.target.value)}
              className="input-field"
            >
              <option value="">No Custom Role (Revoke custom permissions)</option>
              {activeRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                disabled={!isSuperAdmin || busy}
                checked={syncDesignation}
                onChange={(e) => setSyncDesignation(e.target.checked)}
              />
              Update member&apos;s institutional display designation if specified (display title only — security authority is governed solely by custom role permissions and tier)
            </label>
            {isSuperAdmin && (
              <button type="submit" disabled={busy} className="btn-primary w-full text-xs">
                {assignRoleId ? 'Assign Role Immediately' : 'Revoke Custom Role'}
              </button>
            )}
          </form>
        </div>
      </div>

      <div className="portal-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-navy-800" />
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Configured Society Roles ({activeRoles.length} active, {archivedRoles.length} archived)
            </h2>
          </div>
        </div>

        {activeRoles.length === 0 ? (
          <p className="rounded-xl border border-beige-200 bg-beige-50 p-4 text-xs text-slate-600">
            No custom roles created yet. Built-in Super Admin, Secretary, and Member tiers operate
            normally above, or design custom roles (like Proofreading Lead or Media Convener) using
            the designer.
          </p>
        ) : (
          <div className="space-y-3">
            {activeRoles.map((roleDef) => {
              const assignedCount = members.filter((m) => m.customRoleId === roleDef.id).length;
              const enabledCount = PERMISSION_CATALOG.filter(
                (p) => roleDef.permissions[p.key] === true,
              ).length;
              const isInspecting = inspectedRoleId === roleDef.id;
              return (
                <div
                  key={roleDef.id}
                  className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CustomRoleBadge name={roleDef.name} color={roleDef.badgeColor} />
                        <span className="font-mono text-[11px] text-slate-500">
                          {roleDef.id}
                        </span>
                        <span className="rounded-full bg-white border border-beige-200 px-2 py-0.5 text-[11px] font-semibold text-navy-800">
                          {assignedCount} member{assignedCount === 1 ? '' : 's'} assigned
                        </span>
                        <span className="text-[11px] text-slate-600">
                          {enabledCount} active permissions
                        </span>
                      </div>
                      <p className="text-slate-700">{roleDef.description}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setInspectedRoleId(isInspecting ? null : roleDef.id)
                        }
                        className="btn-secondary py-1 px-2.5 text-xs"
                      >
                        {isInspecting ? 'Hide Members' : 'Inspect Members'}
                      </button>
                      {isSuperAdmin && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => loadRoleForEdit(roleDef, false)}
                            className="btn-secondary py-1 px-2.5 text-xs"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => loadRoleForEdit(roleDef, true)}
                            className="btn-secondary py-1 px-2.5 text-xs"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Duplicate
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setArchiveTarget(roleDef)}
                            className="btn-ghost py-1 px-2.5 text-xs text-rose-700"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Archive
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {isInspecting && (
                    <div className="rounded-xl border border-beige-200 bg-white p-3 space-y-2">
                      <p className="font-semibold text-navy-800">
                        Members holding &ldquo;{roleDef.name}&rdquo;:
                      </p>
                      {inspectedMembers.length === 0 ? (
                        <p className="text-slate-500">No members currently assigned to this role.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {inspectedMembers.map((m) => (
                            <span
                              key={m.uid}
                              className="inline-flex items-center gap-2 rounded-lg border border-beige-200 bg-beige-50 px-2.5 py-1"
                            >
                              <span className="font-semibold text-navy-900">{m.name}</span>
                              <RoleBadge role={m.role} />
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void backendApi
                                      .assignCustomRoleToMember({
                                        targetUid: m.uid,
                                        customRoleId: null,
                                      })
                                      .then(() =>
                                        onSuccess(`Revoked "${roleDef.name}" from ${m.name}.`),
                                      )
                                  }
                                  className="text-rose-700 hover:underline font-semibold"
                                >
                                  Revoke
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {archivedRoles.length > 0 && (
          <div className="pt-2 border-t border-beige-200 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Archived Roles ({archivedRoles.length}) — Permissions Permanently Inactive
            </p>
            <div className="flex flex-wrap gap-2">
              {archivedRoles.map((r) => (
                <span
                  key={r.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600"
                >
                  {r.name} ({r.id})
                  {isSuperAdmin && (
                    <button
                      type="button"
                      onClick={() => loadRoleForEdit(r, true)}
                      className="text-navy-700 hover:underline font-semibold"
                    >
                      Duplicate
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(archiveTarget)}
        title={`Archive Role "${archiveTarget?.name ?? ''}"?`}
        description="Archiving immediately disables all permissions granted by this custom role and removes it from every assigned member without deleting historical task records."
        confirmLabel="Archive & Revoke Immediately"
        tone="rose"
        busy={busy}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void handleArchiveRole()}
      />
    </div>
  );
};

