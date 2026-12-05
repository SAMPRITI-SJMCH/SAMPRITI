import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  FileClock,
  History,
  Palette,
  RefreshCw,
  Rocket,
  Save,
  Shield,
  Sliders,
  Tags,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { createInitialDraftFromPublished } from '@/config/defaultPortalConfig';
import { backendApi } from '@/services/functions/backendApi';
import { RoleBadge } from '@/components/ui/Badges';
import { RolesGovernanceTab } from '@/components/admin/RolesGovernanceTab';
import { BrandingNavigationTab } from '@/components/admin/BrandingNavigationTab';
import { TaxonomyConfigTab } from '@/components/admin/TaxonomyConfigTab';
import { PolicyLeaderboardTab } from '@/components/admin/PolicyLeaderboardTab';
import { VersionHistoryTab } from '@/components/admin/VersionHistoryTab';
import type { ConfigurationVersion, DraftPortalConfiguration } from '@/types/domain';

type StudioTab = 'roles' | 'branding' | 'taxonomy' | 'policy' | 'versions' | 'audit';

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
  const { members, auditLogs, bootstrapInfo, successionRecord } = usePortalData();
  const navigate = useNavigate();
  const location = useLocation();

  const isSuperAdmin = effectiveRole === 'super_admin';
  const isStaff = isSuperAdmin || effectiveRole === 'secretary';

  const currentTab: StudioTab = useMemo(() => {
    const seg = location.pathname.replace(/^\/admin\/?/, '').split('/')[0];
    if (seg === 'branding' || seg === 'taxonomy' || seg === 'policy' || seg === 'versions' || seg === 'audit') {
      return seg;
    }
    if (seg === 'roles') return 'roles';
    return isSuperAdmin ? 'roles' : 'branding';
  }, [location.pathname, isSuperAdmin]);

  const setTab = (tab: StudioTab) => {
    navigate(`/admin/${tab}`);
  };

  const [localDraft, setLocalDraft] = useState<DraftPortalConfiguration>(() => draftConfig);
  const [loadedRevision, setLoadedRevision] = useState<number | null>(
    draftConfig.draftRevision || null,
  );
  const [localDirty, setLocalDirty] = useState(false);
  const [changeSummary, setChangeSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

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

  if (!isStaff) {
    return (
      <div className="portal-card p-10 text-center text-sm text-rose-700">
        Administrative Studio is restricted to Super Admins and Secretaries.
      </div>
    );
  }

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
      setMsg(`Draft saved (rev ${res.draftRevision}). Ready to preview or publish.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to save draft.');
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await backendApi.publishConfigChanges({
        draft: localDraft,
        expectedBaseVersionNumber: publishedConfig.publishedVersionNumber,
        changeSummary: changeSummary || 'Updated portal configuration via Admin Studio',
      });
      setLocalDirty(false);
      setChangeSummary('');
      setPreviewMode(false);
      setMsg(
        `Published configuration v${res.versionNumber} (${res.versionId}). Live immediately across portal without rebuild.`,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Unable to publish configuration.');
    } finally {
      setBusy(false);
    }
  };

  const handleRollback = async (ver: ConfigurationVersion) => {
    if (
      !window.confirm(
        `Roll back live configuration to v${ver.versionNumber} (${ver.changeSummary})? This creates a new forward version.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await backendApi.rollbackConfigVersion({ targetVersionId: ver.id });
      setLocalDirty(false);
      setPreviewMode(false);
      setMsg(`Rolled back cleanly: created live version v${res.versionNumber}.`);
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
    setMsg('Reloaded latest draft state from Firestore.');
  };

  const handleResetToPublished = () => {
    setLocalDraft({
      ...createInitialDraftFromPublished(publishedConfig),
      draftRevision: draftConfig.draftRevision,
    });
    setLocalDirty(true);
    setMsg('Reset local draft edits to match currently published configuration.');
  };

  const incomingNominationActive = Boolean(
    successionRecord &&
      successionRecord.status === 'pending_acceptance' &&
      successionRecord.incomingUid === identity?.uid &&
      successionRecord.expiresAtMs > Date.now(),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold text-navy-900">
            Central Administration Studio
          </h1>
          <p className="text-sm text-slate-600">
            Configure branding, taxonomy, policies, roles, and versioned settings live—no code edits
            or redeployment required.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full border border-beige-300 bg-white px-3 py-1 font-mono text-navy-900">
            Live Version: {hasPublishedDoc ? `v${publishedConfig.publishedVersionNumber}` : 'Default Preset'}
          </span>
          <span className="rounded-full border border-beige-300 bg-white px-3 py-1 font-mono text-navy-700">
            Saved Draft #{loadedRevision ?? 0}
          </span>
          {(localDirty || (draftConfig.dirtySections?.length || 0) > 0) && (
            <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 font-semibold text-amber-900">
              Unpublished Draft Changes
            </span>
          )}
        </div>
      </div>

      {/* Draft -> Preview -> Publish Studio Toolbar */}
      <div className="portal-card-warm p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewMode(!isPreviewingDraft, !isPreviewingDraft ? localDraft : null)}
            className={isPreviewingDraft ? 'btn-primary text-xs' : 'btn-secondary text-xs'}
          >
            {isPreviewingDraft ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            {isPreviewingDraft ? 'Exit Live Preview' : 'Preview Draft'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleReloadLatest}
            className="btn-secondary text-xs"
            title="Reload latest draft from Firestore"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Reload
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleResetToPublished}
            className="btn-ghost text-xs"
          >
            Reset to Live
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

        {isSuperAdmin && (
          <div className="flex flex-wrap items-center gap-2 flex-1 xl:max-w-lg xl:justify-end">
            <input
              value={changeSummary}
              onChange={(e) => setChangeSummary(e.target.value)}
              placeholder="Change summary for version history..."
              className="input-field py-1.5 text-xs flex-1 min-w-[180px]"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePublish()}
              className="btn-primary text-xs shrink-0"
            >
              <Rocket className="h-3.5 w-3.5" />
              {busy ? 'Publishing...' : 'Publish Changes'}
            </button>
          </div>
        )}
      </div>

      {incomingNominationActive && currentTab !== 'roles' && (
        <div className="rounded-xl border border-navy-800 bg-beige-100 px-4 py-3 text-xs text-navy-900 flex items-center justify-between gap-2">
          <span>
            You have a pending Super Admin Succession nomination awaiting your verified acceptance.
          </span>
          <button type="button" onClick={() => setTab('roles')} className="btn-primary py-1 px-3 text-xs">
            Review &amp; Accept
          </button>
        </div>
      )}

      {/* Navigation Sub-Tabs under /admin/* */}
      <div className="flex flex-wrap gap-2">
        {(isSuperAdmin || incomingNominationActive) && (
          <button
            type="button"
            onClick={() => setTab('roles')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
              currentTab === 'roles' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
            }`}
          >
            <Shield className="h-4 w-4" />
            Roles &amp; Succession
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('branding')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
            currentTab === 'branding' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
          }`}
        >
          <Palette className="h-4 w-4" />
          Branding &amp; Nav
        </button>
        <button
          type="button"
          onClick={() => setTab('taxonomy')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
            currentTab === 'taxonomy' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
          }`}
        >
          <Tags className="h-4 w-4" />
          Categories &amp; Lists
        </button>
        <button
          type="button"
          onClick={() => setTab('policy')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
            currentTab === 'policy' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
          }`}
        >
          <Sliders className="h-4 w-4" />
          Policy &amp; Leaderboard
        </button>
        <button
          type="button"
          onClick={() => setTab('versions')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
            currentTab === 'versions' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
          }`}
        >
          <History className="h-4 w-4" />
          Versions ({versions.length})
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold ${
              currentTab === 'audit' ? 'bg-navy-800 text-white' : 'bg-white border border-beige-200 text-navy-800'
            }`}
          >
            <FileClock className="h-4 w-4" />
            Audit Logs ({auditLogs.length})
          </button>
        )}
      </div>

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

      {currentTab === 'roles' && (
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

      {currentTab === 'branding' && (
        <BrandingNavigationTab draft={localDraft} onChangeDraft={updateLocalDraft} />
      )}

      {currentTab === 'taxonomy' && (
        <TaxonomyConfigTab draft={localDraft} onChangeDraft={updateLocalDraft} />
      )}

      {currentTab === 'policy' && (
        <PolicyLeaderboardTab
          draft={localDraft}
          isSuperAdmin={isSuperAdmin}
          onChangeDraft={updateLocalDraft}
        />
      )}

      {currentTab === 'versions' && (
        <VersionHistoryTab
          versions={versions}
          activeVersionNumber={publishedConfig.publishedVersionNumber}
          isSuperAdmin={isSuperAdmin}
          busy={busy}
          onRollback={handleRollback}
        />
      )}

      {currentTab === 'audit' && isSuperAdmin && (
        <div className="portal-card p-6 overflow-x-auto">
          <h2 className="font-serif text-xl font-bold text-navy-900 mb-4">
            Immutable Security &amp; Configuration Audit Logs
          </h2>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-beige-200 uppercase tracking-wider text-slate-500">
                <th className="py-2.5 pr-4">Timestamp</th>
                <th className="py-2.5 pr-4">Actor</th>
                <th className="py-2.5 pr-4">Role</th>
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-beige-100">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-4 font-mono text-slate-500">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-navy-900">
                    {log.actorEmail || log.actorUid}
                  </td>
                  <td className="py-2.5 pr-4">
                    <RoleBadge role={log.actorRole} />
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-navy-800">{log.action}</td>
                  <td className="py-2.5 font-mono text-[11px] text-slate-500">
                    {JSON.stringify(log.details)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
