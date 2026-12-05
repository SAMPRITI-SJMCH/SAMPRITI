import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  FileClock,
  Globe,
  History,
  Info,
  LayoutDashboard,
  Palette,
  RefreshCw,
  Rocket,
  Save,
  Shield,
  ShieldCheck,
  Sliders,
  Tags,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { createInitialDraftFromPublished } from '@/config/defaultPortalConfig';
import { backendApi } from '@/services/functions/backendApi';
import { formatAuditLogEntry } from '@/utils/auditFormatter';
import { RoleBadge } from '@/components/ui/Badges';
import { RolesGovernanceTab } from '@/components/admin/RolesGovernanceTab';
import { BrandingNavigationTab } from '@/components/admin/BrandingNavigationTab';
import { TaxonomyConfigTab } from '@/components/admin/TaxonomyConfigTab';
import { PolicyLeaderboardTab } from '@/components/admin/PolicyLeaderboardTab';
import { VersionHistoryTab } from '@/components/admin/VersionHistoryTab';
import { AcademicSessionsTab } from '@/components/admin/AcademicSessionsTab';
import { RolePermissionDesigner } from '@/components/admin/RolePermissionDesigner';
import { WorkflowDesignerTab } from '@/components/admin/WorkflowDesignerTab';
import { EventCompetitionStudioTab } from '@/components/admin/EventCompetitionStudioTab';
import { FormBuilderTab } from '@/components/admin/FormBuilderTab';
import { JudgingResultsStudioTab } from '@/components/admin/JudgingResultsStudioTab';
import { ConfirmActionModal } from '@/components/admin/ConfirmActionModal';
import type { ConfigurationVersion, DraftPortalConfiguration } from '@/types/domain';

type StudioSection =
  | 'overview'
  | 'branding'
  | 'members'
  | 'sessions'
  | 'events'
  | 'workflows'
  | 'website'
  | 'system';

const STUDIO_NAV_ITEMS: Array<{
  id: StudioSection;
  label: string;
  route: string;
  icon: React.ReactNode;
  subtitle: string;
  superAdminOnly?: boolean;
}> = [
  {
    id: 'overview',
    label: 'Overview',
    route: '/admin',
    icon: <LayoutDashboard className="h-4 w-4" />,
    subtitle: 'Studio status & readiness',
  },
  {
    id: 'branding',
    label: 'Appearance & Branding',
    route: '/admin/branding',
    icon: <Palette className="h-4 w-4" />,
    subtitle: 'Identity, logo upload & menu',
  },
  {
    id: 'members',
    label: 'Members & Governance',
    route: '/admin/members',
    icon: <Users className="h-4 w-4" />,
    subtitle: 'Roles & Super Admin custody',
  },
  {
    id: 'sessions',
    label: 'Academic Sessions',
    route: '/admin/sessions',
    icon: <CalendarClock className="h-4 w-4" />,
    subtitle: 'Terms, archives & handover',
  },
  {
    id: 'events',
    label: 'Events & Competitions',
    route: '/admin/events-config',
    icon: <Tags className="h-4 w-4" />,
    subtitle: 'Categories, venues & roles list',
  },
  {
    id: 'workflows',
    label: 'Workflows & Credits',
    route: '/admin/policy',
    icon: <Sliders className="h-4 w-4" />,
    subtitle: 'Credits, access & badges',
  },
  {
    id: 'website',
    label: 'Website Manager',
    route: '/admin/website',
    icon: <Globe className="h-4 w-4" />,
    subtitle: 'Public domain integration',
  },
  {
    id: 'system',
    label: 'System & Recovery',
    route: '/admin/system',
    icon: <ShieldCheck className="h-4 w-4" />,
    subtitle: 'Versions, audit logs & recovery',
  },
];

export const AdminSettingsPage: React.FC = () => {
  const { effectiveRole, identity } = useAuth();
  const {
    publishedConfig,
    hasPublishedDoc,
    draftConfig,
    versions,
    isPreviewingDraft,
    setPreviewMode,
    setPreviewDraftOverride,
  } = useConfiguration();
  const {
    members,
    roleDefinitions,
    hasPermission,
    workflowTemplates,
    workflowVersions,
    events,
    eventTemplates,
    formDefinitions,
    formVersions,
    formResponses,
    eventRegistrations,
    competitionEntries,
    judgingRubrics,
    judgeScores,
    competitionResults,
    enrollmentRequests,
    auditLogs,
    bootstrapInfo,
    successionRecord,
    activeSession,
    sessions,
    activeSessionPointer,
  } = usePortalData();
  const navigate = useNavigate();
  const location = useLocation();

  const isSuperAdmin = effectiveRole === 'super_admin';
  const canManageEvents = hasPermission('events.manage');
  const canEditDraft = isSuperAdmin || effectiveRole === 'secretary' || hasPermission('config.edit_draft');
  const isStaff = isSuperAdmin || effectiveRole === 'secretary' || canEditDraft;

  const [membersSubTab, setMembersSubTab] = useState<'roles_matrix' | 'custody'>('roles_matrix');
  const [workflowSubTab, setWorkflowSubTab] = useState<'designer' | 'policy'>('designer');
  const [eventsSubTab, setEventsSubTab] = useState<'builder' | 'forms' | 'judging' | 'taxonomy'>('builder');

  const currentSection: StudioSection = useMemo(() => {
    const seg = location.pathname.replace(/^\/admin\/?/, '').split('/')[0];
    if (seg === 'branding') return 'branding';
    if (seg === 'members' || seg === 'roles') return 'members';
    if (seg === 'sessions') return 'sessions';
    if (seg === 'events-config' || seg === 'taxonomy') return 'events';
    if (seg === 'policy' || seg === 'workflows') return 'workflows';
    if (seg === 'website') return 'website';
    if (seg === 'system' || seg === 'versions' || seg === 'audit') return 'system';
    return 'overview';
  }, [location.pathname]);

  const [localDraft, setLocalDraft] = useState<DraftPortalConfiguration>(() => draftConfig);
  const [loadedRevision, setLoadedRevision] = useState<number | null>(
    draftConfig.draftRevision || null,
  );
  const [localDirty, setLocalDirty] = useState(false);
  const [changeSummary, setChangeSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  // Modals & Audit expandables
  const [confirmPublishOpen, setConfirmPublishOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<ConfigurationVersion | null>(null);
  const [pendingNavRoute, setPendingNavRoute] = useState<string | null>(null);
  const [expandedAuditIds, setExpandedAuditIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!localDirty) {
      setLocalDraft(draftConfig);
      setLoadedRevision(draftConfig.lastEditedAt ? draftConfig.draftRevision : null);
    }
  }, [draftConfig, localDirty]);

  useEffect(() => {
    if (isPreviewingDraft) {
      setPreviewDraftOverride(localDraft);
    }
  }, [isPreviewingDraft, localDraft, setPreviewDraftOverride]);

  // Warn browser tab unload when unsaved changes exist
  useEffect(() => {
    if (!localDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [localDirty]);

  if (!isStaff) {
    return (
      <div className="portal-card p-10 text-center text-sm text-rose-700">
        Administration Studio is restricted to Super Admins and Secretaries.
      </div>
    );
  }

  const guardedNavigate = (route: string) => {
    if (localDirty && route !== location.pathname) {
      setPendingNavRoute(route);
      return;
    }
    navigate(route);
  };

  const updateLocalDraft = (
    updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration,
    section: string,
  ) => {
    setLocalDirty(true);
    setLocalDraft((prev) => {
      const next = updater(prev);
      const dirty = Array.from(new Set([...(next.dirtySections || []), section]));
      return { ...next, dirtySections: dirty };
    });
  };

  const handleSaveDraft = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await backendApi.saveConfigDraft({
        draft: localDraft,
        expectedDraftRevision: loadedRevision,
        dirtySections: localDraft.dirtySections,
      });
      setLoadedRevision(res.draftRevision);
      setLocalDirty(false);
      setMsg(
        `Saved draft revision #${res.draftRevision}. Use Preview Changes or Publish Live when ready.`,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to save draft.');
    } finally {
      setBusy(false);
    }
  };

  const executePublish = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await backendApi.publishConfigChanges({
        draft: localDraft,
        expectedBaseVersionNumber: publishedConfig.publishedVersionNumber,
        changeSummary: changeSummary || 'Updated society configuration via Administration Studio',
      });
      setConfirmPublishOpen(false);
      setLocalDirty(false);
      setChangeSummary('');
      setPreviewMode(false);
      setMsg(
        `Published live configuration v${res.versionNumber} (${res.versionId}). Active immediately across the portal.`,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to publish configuration.');
    } finally {
      setBusy(false);
    }
  };

  const executeRollback = async () => {
    if (!rollbackTarget) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await backendApi.rollbackConfigVersion({ targetVersionId: rollbackTarget.id });
      setRollbackTarget(null);
      setLocalDirty(false);
      setPreviewMode(false);
      setMsg(`Configuration restored: created live version v${res.versionNumber}.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Rollback failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleReloadLatest = () => {
    setLocalDirty(false);
    setLocalDraft(draftConfig);
    setLoadedRevision(draftConfig.lastEditedAt ? draftConfig.draftRevision : null);
    setErr(null);
    setMsg('Reloaded saved draft from database.');
  };

  const executeResetToPublished = () => {
    setLocalDraft({
      ...createInitialDraftFromPublished(publishedConfig),
      draftRevision: draftConfig.draftRevision,
    });
    setLocalDirty(true);
    setConfirmResetOpen(false);
    setMsg('Editor values reset to match currently live settings. Save Draft or Publish to apply.');
  };

  const incomingNominationActive = Boolean(
    successionRecord &&
      successionRecord.status === 'pending_acceptance' &&
      successionRecord.incomingUid === identity?.uid &&
      successionRecord.expiresAtMs > Date.now(),
  );

  const hasSavedPendingDraft =
    Boolean(draftConfig.lastEditedAt) &&
    ((draftConfig.dirtySections?.length || 0) > 0 ||
      draftConfig.baseVersionNumber !== publishedConfig.publishedVersionNumber);

  const showPublishingToolbar =
    currentSection === 'branding' ||
    (currentSection === 'events' && eventsSubTab === 'taxonomy') ||
    (currentSection === 'workflows' && workflowSubTab === 'policy');

  return (
    <div className="space-y-6">
      {/* Studio Workspace Header */}
      <div className="portal-card-warm p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => guardedNavigate('/')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-beige-300 bg-white px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-beige-100 transition"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Portal
            </button>
            <span className="text-[11px] font-semibold uppercase tracking-widest text-navy-600">
              Society Control Center
            </span>
          </div>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-navy-900">
            Central Administration Studio
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
            Manage appearance, academic sessions, workflows, and institutional governance live from
            the browser without editing code.
          </p>
        </div>

        {/* Distinct Configuration Lifecycle Badges */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-900">
            Live Settings:{' '}
            {hasPublishedDoc ? `v${publishedConfig.publishedVersionNumber}` : 'Default Baseline'}
          </span>
          {hasSavedPendingDraft && (
            <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-semibold text-amber-900">
              Saved Draft (Rev #{loadedRevision ?? 1}) Pending Publish
            </span>
          )}
          {localDirty && (
            <span className="rounded-full border border-rose-300 bg-rose-50 px-3 py-1 font-semibold text-rose-800">
              Unsaved Browser Edits
            </span>
          )}
          {isPreviewingDraft && (
            <span className="rounded-full border border-navy-300 bg-navy-900 px-3 py-1 font-semibold text-beige-100">
              Preview Mode Active
            </span>
          )}
        </div>
      </div>

      {incomingNominationActive && currentSection !== 'members' && (
        <div className="rounded-2xl border-2 border-navy-800 bg-beige-100 px-4 py-3 text-xs text-navy-900 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Action Requested:</strong> You have a pending Super Admin custody handover
            invitation awaiting your verified acceptance.
          </span>
          <button
            type="button"
            onClick={() => guardedNavigate('/admin/members')}
            className="btn-primary py-1.5 px-3 text-xs"
          >
            Review Custody Invitation
          </button>
        </div>
      )}

      {/* Mobile Section Navigation */}
      <nav
        aria-label="Administration Studio sections (mobile)"
        className="flex lg:hidden gap-2 overflow-x-auto pb-1"
      >
        {STUDIO_NAV_ITEMS.map((item) => {
          const active = currentSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => guardedNavigate(item.route)}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold shrink-0 transition ${
                active
                  ? 'bg-navy-900 text-white shadow-sm'
                  : 'border border-beige-200 bg-white text-navy-800 hover:bg-beige-100'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Main Studio Workspace Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-6 items-start">
        {/* Desktop Studio Sidebar */}
        <aside className="hidden lg:block portal-card p-3 sticky top-24 space-y-1">
          <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Studio Sections
          </p>
          <nav aria-label="Administration Studio sections" className="space-y-1">
            {STUDIO_NAV_ITEMS.map((item) => {
              const active = currentSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => guardedNavigate(item.route)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full text-left flex items-start gap-2.5 rounded-xl px-3 py-2.5 transition ${
                    active
                      ? 'bg-navy-900 text-white shadow-sm'
                      : 'text-navy-800 hover:bg-beige-100'
                  }`}
                >
                  <span className={`mt-0.5 shrink-0 ${active ? 'text-beige-200' : 'text-navy-700'}`}>
                    {item.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-semibold truncate">{item.label}</span>
                    <span
                      className={`block text-[10px] truncate ${
                        active ? 'text-navy-200' : 'text-slate-500'
                      }`}
                    >
                      {item.subtitle}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Section Canvas */}
        <div className="space-y-5 min-w-0">
          {/* Publishing Controls Shown ONLY on Editable Configuration Tabs */}
          {showPublishingToolbar && (
            <div className="portal-card-warm p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewMode(!isPreviewingDraft, !isPreviewingDraft ? localDraft : null)
                  }
                  className={isPreviewingDraft ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
                >
                  {isPreviewingDraft ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                  {isPreviewingDraft ? 'Exit Preview' : 'Preview Changes'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReloadLatest}
                  className="btn-secondary text-xs"
                  title="Discard unsaved browser edits and reload saved database draft"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reload Draft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmResetOpen(true)}
                  className="btn-ghost text-xs text-rose-700"
                >
                  Reset to Live Settings
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveDraft()}
                  className="btn-secondary text-xs"
                >
                  <Save className="h-3.5 w-3.5" />
                  Save Draft
                </button>
              </div>

              {isSuperAdmin ? (
                <div className="flex flex-wrap items-center gap-2 flex-1 xl:max-w-md xl:justify-end">
                  <input
                    value={changeSummary}
                    onChange={(e) => setChangeSummary(e.target.value)}
                    placeholder="Summary note for version history..."
                    className="input-field py-1.5 text-xs flex-1 min-w-[160px]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmPublishOpen(true)}
                    className="btn-primary text-xs shrink-0"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    Publish Live
                  </button>
                </div>
              ) : (
                <span className="text-[11px] font-medium text-amber-800">
                  Secretaries may save and preview drafts; a Super Admin approves &amp; publishes
                  changes live.
                </span>
              )}
            </div>
          )}

          {err && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {err}
            </div>
          )}
          {msg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
              {msg}
            </div>
          )}

          {/* OVERVIEW */}
          {currentSection === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="portal-card p-5 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Active Academic Session
                  </p>
                  <p className="font-serif text-xl font-bold text-navy-900">
                    {activeSession?.label || publishedConfig.session.academicCycle}
                  </p>
                  <p className="text-xs text-slate-600">
                    {activeSession
                      ? `${sessions.filter((s) => s.status === 'archived').length} archived terms preserved`
                      : 'Fallback cycle active'}
                  </p>
                </div>

                <div className="portal-card p-5 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Live Portal Configuration
                  </p>
                  <p className="font-serif text-xl font-bold text-navy-900">
                    {hasPublishedDoc ? `Version v${publishedConfig.publishedVersionNumber}` : 'Preset'}
                  </p>
                  <p className="text-xs text-slate-600 truncate">
                    {versions[0]?.changeSummary || 'Initial societal settings active'}
                  </p>
                </div>

                <div className="portal-card p-5 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Active Society Members
                  </p>
                  <p className="font-serif text-xl font-bold text-navy-900">
                    {members.filter((m) => m.status === 'active').length}
                  </p>
                  <p className="text-xs text-slate-600">
                    {enrollmentRequests.filter((r) => r.status === 'pending').length} pending access{' '}
                    requests
                  </p>
                </div>

                <div className="portal-card p-5 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Custody &amp; Audit Integrity
                  </p>
                  <p className="font-serif text-xl font-bold text-emerald-700">Protected</p>
                  <p className="text-xs text-slate-600">
                    {bootstrapInfo?.bootstrapLocked ? 'Bootstrap locked' : 'Rule-enforced custody'}
                  </p>
                </div>
              </div>

              <div className="portal-card p-6 space-y-4">
                <h2 className="font-serif text-xl font-bold text-navy-900">
                  Quick Administrative Tasks
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {STUDIO_NAV_ITEMS.filter((i) => i.id !== 'overview').map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => guardedNavigate(item.route)}
                      className="flex items-center justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50/70 p-4 text-left hover:bg-beige-100 transition"
                    >
                      <div className="flex items-center gap-3">
                        <span className="rounded-lg bg-navy-900/10 p-2 text-navy-800">
                          {item.icon}
                        </span>
                        <div>
                          <p className="font-semibold text-navy-900">{item.label}</p>
                          <p className="text-slate-600">{item.subtitle}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* APPEARANCE & BRANDING */}
          {currentSection === 'branding' && (
            <BrandingNavigationTab draft={localDraft} onChangeDraft={updateLocalDraft} />
          )}

          {/* MEMBERS & GOVERNANCE */}
          {currentSection === 'members' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-navy-200 bg-navy-50/70 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-navy-900">
                <div className="flex items-start gap-2.5">
                  <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
                  <p>
                    Need to review new applicants or send invitations? Open the{' '}
                    <strong>Member Directory</strong> to approve requests and invite members cleanly.
                  </p>
                </div>
                <Link to="/members" className="btn-secondary py-1.5 px-3 text-xs">
                  Open Member Directory
                </Link>
              </div>

              <div className="inline-flex rounded-xl border border-beige-300 bg-white p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setMembersSubTab('roles_matrix')}
                  className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                    membersSubTab === 'roles_matrix'
                      ? 'bg-navy-900 text-white'
                      : 'text-navy-800 hover:bg-beige-100'
                  }`}
                >
                  Custom Roles &amp; Permissions Matrix
                </button>
                <button
                  type="button"
                  onClick={() => setMembersSubTab('custody')}
                  className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                    membersSubTab === 'custody'
                      ? 'bg-navy-900 text-white'
                      : 'text-navy-800 hover:bg-beige-100'
                  }`}
                >
                  Security Tiers &amp; Custody Succession
                </button>
              </div>

              {membersSubTab === 'roles_matrix' ? (
                <RolePermissionDesigner
                  members={members}
                  roleDefinitions={roleDefinitions}
                  isSuperAdmin={isSuperAdmin}
                  busy={busy}
                  onActionStart={() => {
                    setBusy(true);
                    setErr(null);
                    setMsg(null);
                  }}
                  onSuccess={(m) => setMsg(m)}
                  onError={(m) => setErr(m)}
                  onActionEnd={() => setBusy(false)}
                />
              ) : (
                <RolesGovernanceTab
                  members={members}
                  currentUid={identity?.uid || ''}
                  isSuperAdmin={isSuperAdmin}
                  bootstrapInfo={bootstrapInfo}
                  successionRecord={successionRecord}
                  busy={busy}
                  onActionStart={() => {
                    setBusy(true);
                    setErr(null);
                    setMsg(null);
                  }}
                  onSuccess={(m) => setMsg(m)}
                  onError={(m) => setErr(m)}
                  onActionEnd={() => setBusy(false)}
                />
              )}
            </div>
          )}

          {/* ACADEMIC SESSIONS & ANNUAL HANDOVER */}
          {currentSection === 'sessions' && (
            <AcademicSessionsTab
              isSuperAdmin={isSuperAdmin}
              busy={busy}
              onActionStart={() => {
                setBusy(true);
                setErr(null);
                setMsg(null);
              }}
              onSuccess={(m) => setMsg(m)}
              onError={(m) => setErr(m)}
              onActionEnd={() => setBusy(false)}
            />
          )}

          {/* EVENTS & COMPETITIONS */}
          {currentSection === 'events' && (
            <div className="space-y-5">
              <div className="inline-flex flex-wrap rounded-xl border border-beige-300 bg-white p-1 text-xs gap-1">
                {[
                  { id: 'builder' as const, label: 'Event & Competition Studio' },
                  { id: 'forms' as const, label: 'Dynamic Forms & Responses' },
                  { id: 'judging' as const, label: 'Participants, Rubrics & Results' },
                  { id: 'taxonomy' as const, label: 'Categories, Venues & Roles' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEventsSubTab(tab.id)}
                    className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                      eventsSubTab === tab.id
                        ? 'bg-navy-900 text-white'
                        : 'text-navy-800 hover:bg-beige-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {eventsSubTab === 'builder' && (
                <EventCompetitionStudioTab
                  events={events}
                  eventTemplates={eventTemplates}
                  formDefinitions={formDefinitions}
                  judgingRubrics={judgingRubrics}
                  members={members}
                  config={publishedConfig}
                  canManage={canManageEvents}
                  busy={busy}
                  onActionStart={() => { setBusy(true); setMsg(null); setErr(null); }}
                  onSuccess={(m) => setMsg(m)}
                  onError={(m) => setErr(m)}
                  onActionEnd={() => setBusy(false)}
                />
              )}

              {eventsSubTab === 'forms' && (
                <FormBuilderTab
                  formDefinitions={formDefinitions}
                  formVersions={formVersions}
                  formResponses={formResponses}
                  canManage={canManageEvents}
                  busy={busy}
                  onActionStart={() => { setBusy(true); setMsg(null); setErr(null); }}
                  onSuccess={(m) => setMsg(m)}
                  onError={(m) => setErr(m)}
                  onActionEnd={() => setBusy(false)}
                />
              )}

              {eventsSubTab === 'judging' && (
                <JudgingResultsStudioTab
                  events={events}
                  eventRegistrations={eventRegistrations}
                  competitionEntries={competitionEntries}
                  judgingRubrics={judgingRubrics}
                  judgeScores={judgeScores}
                  competitionResults={competitionResults}
                  canManage={canManageEvents}
                  canAwardCredits={hasPermission('credits.award')}
                  busy={busy}
                  onActionStart={() => { setBusy(true); setMsg(null); setErr(null); }}
                  onSuccess={(m) => setMsg(m)}
                  onError={(m) => setErr(m)}
                  onActionEnd={() => setBusy(false)}
                />
              )}

              {eventsSubTab === 'taxonomy' && (
                <TaxonomyConfigTab draft={localDraft} onChangeDraft={updateLocalDraft} />
              )}
            </div>
          )}

          {/* WORKFLOWS & CREDITS */}
          {currentSection === 'workflows' && (
            <div className="space-y-5">
              <div className="inline-flex rounded-xl border border-beige-300 bg-white p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setWorkflowSubTab('designer')}
                  className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                    workflowSubTab === 'designer'
                      ? 'bg-navy-900 text-white'
                      : 'text-navy-800 hover:bg-beige-100'
                  }`}
                >
                  Workflow Template Designer
                </button>
                <button
                  type="button"
                  onClick={() => setWorkflowSubTab('policy')}
                  className={`rounded-lg px-3.5 py-1.5 font-semibold transition ${
                    workflowSubTab === 'policy'
                      ? 'bg-navy-900 text-white'
                      : 'text-navy-800 hover:bg-beige-100'
                  }`}
                >
                  Credit Limits, Access &amp; Leaderboard
                </button>
              </div>

              {workflowSubTab === 'designer' ? (
                <WorkflowDesignerTab
                  workflowTemplates={workflowTemplates}
                  workflowVersions={workflowVersions}
                  roleDefinitions={roleDefinitions}
                  isSuperAdmin={isSuperAdmin}
                  canEditDraft={canEditDraft}
                  busy={busy}
                  onActionStart={() => {
                    setBusy(true);
                    setErr(null);
                    setMsg(null);
                  }}
                  onSuccess={(m) => setMsg(m)}
                  onError={(m) => setErr(m)}
                  onActionEnd={() => setBusy(false)}
                />
              ) : (
                <PolicyLeaderboardTab
                  draft={localDraft}
                  isSuperAdmin={isSuperAdmin}
                  onChangeDraft={updateLocalDraft}
                />
              )}
            </div>
          )}

          {/* WEBSITE MANAGER (Readiness & Scope Transparency — No Fake Placeholders) */}
          {currentSection === 'website' && (
            <div className="portal-card p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Globe className="h-5 w-5 text-navy-800" />
                  <h2 className="font-serif text-xl font-bold text-navy-900">
                    Public Website Integration Readiness
                  </h2>
                </div>
                <span className="rounded-full border border-navy-200 bg-navy-50 px-3 py-1 text-[11px] font-semibold text-navy-800">
                  Scheduled in Stage 2.4
                </span>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                This workspace will connect the portal&apos;s branding, society announcements, and
                public editorial releases to your external public website once the CMS integration
                layer is enabled.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-2">
                  <p className="font-semibold text-navy-900">Configured Society Website Target</p>
                  <p className="font-mono text-navy-800 break-all">
                    {publishedConfig.branding.websiteUrl || 'Not configured yet'}
                  </p>
                  <button
                    type="button"
                    onClick={() => guardedNavigate('/admin/branding')}
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    Edit Website URL in Branding
                  </button>
                </div>

                <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1.5">
                  <p className="font-semibold text-navy-900">Currently Ready Foundations</p>
                  <ul className="space-y-1 text-slate-700">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      Versioned society branding &amp; theme colors
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      Structured academic session archives
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      Direct society logo asset hosting
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* SYSTEM & RECOVERY */}
          {currentSection === 'system' && (
            <div className="space-y-6">
              {/* Institutional Recovery & Invariants Diagnostics */}
              <div className="portal-card p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Shield className="h-5 w-5 text-navy-800" />
                  <h2 className="font-serif text-xl font-bold text-navy-900">
                    System Integrity &amp; Institutional Recovery
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1">
                    <p className="font-semibold uppercase text-slate-500 text-[10px]">
                      Bootstrap Custodian Lock
                    </p>
                    <p className="font-semibold text-navy-900">
                      {bootstrapInfo?.bootstrapLocked ? 'Locked Permanently' : 'Pending Claim'}
                    </p>
                    <p className="text-slate-600 truncate">
                      Custodian UID: {bootstrapInfo?.claimedByUid || 'Unclaimed'}
                    </p>
                  </div>
                  <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1">
                    <p className="font-semibold uppercase text-slate-500 text-[10px]">
                      Active Session Pointer
                    </p>
                    <p className="font-semibold text-navy-900">
                      {activeSessionPointer?.sessionId || activeSession?.id || 'Not Initialized'}
                    </p>
                    <p className="text-slate-600">
                      Rollover Version: #{activeSessionPointer?.rolloverVersion ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1">
                    <p className="font-semibold uppercase text-slate-500 text-[10px]">
                      Essential Recovery Modules
                    </p>
                    <p className="font-semibold text-emerald-800">Always Accessible</p>
                    <p className="text-slate-600">
                      Dashboard, Member Directory, and Admin Studio cannot be hidden.
                    </p>
                  </div>
                </div>
              </div>

              <VersionHistoryTab
                versions={versions}
                activeVersionNumber={publishedConfig.publishedVersionNumber}
                isSuperAdmin={isSuperAdmin}
                busy={busy}
                onRollback={async (ver) => {
                  setRollbackTarget(ver);
                }}
              />

              {isSuperAdmin && (
                <div className="portal-card p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileClock className="h-5 w-5 text-navy-800" />
                      <h2 className="font-serif text-xl font-bold text-navy-900">
                        Security &amp; Administrative Activity Log ({auditLogs.length})
                      </h2>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600">
                    Immutable chronological record of governance, session archival, credit, and
                    configuration actions. Expand any entry to inspect raw technical metadata.
                  </p>

                  <div className="divide-y divide-beige-100">
                    {auditLogs.map((log) => {
                      const formatted = formatAuditLogEntry(log);
                      const isExpanded = Boolean(expandedAuditIds[log.id]);
                      const toneBadge =
                        formatted.tone === 'emerald'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : formatted.tone === 'amber'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : formatted.tone === 'rose'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-navy-50 text-navy-800 border-navy-200';
                      return (
                        <div key={log.id} className="py-3.5 space-y-2 text-xs">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${toneBadge}`}
                                >
                                  {formatted.headline}
                                </span>
                                <RoleBadge role={log.actorRole} />
                                <span className="font-mono text-[11px] text-slate-500">
                                  {new Date(log.createdAt).toLocaleString('en-IN')}
                                </span>
                              </div>
                              <p className="text-slate-700">{formatted.description}</p>
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAuditIds((prev) => ({
                                  ...prev,
                                  [log.id]: !isExpanded,
                                }))
                              }
                              className="inline-flex items-center gap-1 self-start sm:self-center rounded-lg border border-beige-200 bg-white px-2.5 py-1 text-[11px] font-medium text-navy-800 hover:bg-beige-100 shrink-0"
                            >
                              {isExpanded ? (
                                <ChevronDown className="h-3.5 w-3.5" />
                              ) : (
                                <History className="h-3.5 w-3.5" />
                              )}
                              {isExpanded ? 'Hide Technical Details' : 'Technical Details'}
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="rounded-xl border border-beige-200 bg-beige-50 p-3 font-mono text-[11px] text-slate-700 overflow-x-auto space-y-1">
                              <p>
                                <strong>Event Code:</strong> {log.action} • <strong>Target:</strong>{' '}
                                {log.targetType}:{log.targetId} • <strong>Actor UID:</strong>{' '}
                                {log.actorUid}
                              </p>
                              <pre className="whitespace-pre-wrap break-all">
                                {JSON.stringify(log.details, null, 2)}
                              </pre>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {auditLogs.length === 0 && (
                      <p className="py-6 text-center text-xs text-slate-500">
                        No audit events recorded yet.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Modals */}
      <ConfirmActionModal
        open={confirmPublishOpen}
        title="Publish Changes Live?"
        description={`Publishing creates immutable configuration v${publishedConfig.publishedVersionNumber + 1} and updates branding, menus, policies, and categories immediately across the portal for all members.`}
        confirmLabel="Publish Live Now"
        tone="navy"
        busy={busy}
        onCancel={() => setConfirmPublishOpen(false)}
        onConfirm={() => void executePublish()}
      />

      <ConfirmActionModal
        open={confirmResetOpen}
        title="Reset Studio Editor to Live Settings?"
        description="This discards your current browser edits and copies the live published configuration back into the editor. Nothing changes publicly until you save and publish."
        confirmLabel="Reset Editor Values"
        tone="rose"
        busy={busy}
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={executeResetToPublished}
      />

      <ConfirmActionModal
        open={Boolean(rollbackTarget)}
        title={`Roll Back to Version v${rollbackTarget?.versionNumber ?? ''}?`}
        description={`This restores settings from v${rollbackTarget?.versionNumber ?? ''} ("${rollbackTarget?.changeSummary ?? ''}") by creating a new forward live version without erasing version history.`}
        confirmLabel="Confirm Rollback"
        tone="amber"
        busy={busy}
        onCancel={() => setRollbackTarget(null)}
        onConfirm={() => void executeRollback()}
      />

      <ConfirmActionModal
        open={Boolean(pendingNavRoute)}
        title="Leave With Unsaved Edits?"
        description="You have unsaved changes in the Administration Studio editor. Discard those browser edits and leave this page?"
        confirmLabel="Discard & Continue"
        cancelLabel="Stay Here"
        tone="rose"
        onCancel={() => setPendingNavRoute(null)}
        onConfirm={() => {
          const target = pendingNavRoute;
          setPendingNavRoute(null);
          setLocalDirty(false);
          setLocalDraft(draftConfig);
          if (target) navigate(target);
        }}
      />
    </div>
  );
};
