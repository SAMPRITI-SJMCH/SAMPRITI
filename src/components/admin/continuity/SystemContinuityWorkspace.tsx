import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Archive,
  BookOpen,
  Building2,
  ChevronDown,
  ClipboardCheck,
  Database,
  FileClock,
  History,
  RotateCcw,
  Shield,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { buildInstitutionalHealthReport } from '@/config/continuityEngine';
import { formatAuditLogEntry } from '@/utils/auditFormatter';
import { RoleBadge } from '@/components/ui/Badges';
import { VersionHistoryTab } from '@/components/admin/VersionHistoryTab';
import { InstitutionalHealthPanel } from '@/components/admin/continuity/InstitutionalHealthPanel';
import { BackupCentrePanel } from '@/components/admin/continuity/BackupCentrePanel';
import { InstitutionalExportPanel } from '@/components/admin/continuity/InstitutionalExportPanel';
import { RecoveryCentrePanel } from '@/components/admin/continuity/RecoveryCentrePanel';
import { HandoverCentrePanel } from '@/components/admin/continuity/HandoverCentrePanel';
import { InstitutionalAssetsPanel } from '@/components/admin/continuity/InstitutionalAssetsPanel';
import { HandbookPanel } from '@/components/admin/continuity/HandbookPanel';
import type { ConfigurationVersion } from '@/types/domain';

type ContinuitySubTab = 'health' | 'backup' | 'export_centre' | 'recovery' | 'handover' | 'assets' | 'handbook' | 'audit';

interface SystemContinuityWorkspaceProps {
  isSuperAdmin: boolean;
  busy: boolean;
  initialSubTab?: ContinuitySubTab;
  initialHandbookTopic?: string;
  onActionStart: () => void;
  onSuccess: (msg: string) => void;
  onError: (msg: string) => void;
  onActionEnd: () => void;
  onNavigateSection: (section: 'overview' | 'branding' | 'calendar' | 'meetings' | 'members' | 'sessions' | 'events' | 'workflows' | 'website' | 'system') => void;
  onRollbackConfigVersion: (ver: ConfigurationVersion) => void;
}

export const SystemContinuityWorkspace: React.FC<SystemContinuityWorkspaceProps> = ({
  isSuperAdmin,
  busy,
  initialSubTab,
  initialHandbookTopic,
  onActionStart,
  onSuccess,
  onError,
  onActionEnd,
  onNavigateSection,
  onRollbackConfigVersion,
}) => {
  const { identity, effectiveRole } = useAuth();
  const { publishedConfig, draftConfig, versions } = useConfiguration();
  const {
    hasPermission,
    members,
    sessions,
    activeSession,
    activeSessionPointer,
    bootstrapInfo,
    successionRecord,
    workflowTemplates,
    websiteDraft,
    websitePublished,
    websiteReleases,
    websitePages,
    publications,
    editorialBoards,
    mediaAssets,
    publicEvents,
    publicAnnouncements,
    publicAchievements,
    publicResults,
    enrollmentRequests,
    auditLogs,
    backupRecords,
    recoveryLogs,
    handoverRecords,
    institutionalAssets,
    exportManifests,
  } = usePortalData();

  const [subTab, setSubTab] = useState<ContinuitySubTab>(initialSubTab || 'health');
  const [handbookTopic, setHandbookTopic] = useState<string | undefined>(initialHandbookTopic);
  const [expandedAuditIds, setExpandedAuditIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (initialSubTab) setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (initialHandbookTopic) {
      setHandbookTopic(initialHandbookTopic);
      setSubTab('handbook');
    }
  }, [initialHandbookTopic]);

  const canBackup = hasPermission('continuity.backup');
  const canRecover = hasPermission('continuity.recovery');
  const canAssets = hasPermission('continuity.assets');
  const canIncludePrivateContacts = canBackup && (isSuperAdmin || hasPermission('member_directory.manage'));

  const runAction = async (fn: () => Promise<string>) => {
    onActionStart();
    try {
      const m = await fn();
      onSuccess(m);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Continuity operation failed.');
    } finally {
      onActionEnd();
    }
  };

  const healthReport = useMemo(
    () =>
      buildInstitutionalHealthReport({
        bootstrapInfo,
        successionRecord,
        members,
        sessions,
        activeSessionPointer,
        publishedConfig,
        draftConfig,
        websiteDraft,
        websitePublished,
        websitePages,
        mediaAssets,
        enrollmentRequests,
        backupRecords,
        handoverRecords,
        assetRecords: institutionalAssets,
      }),
    [
      bootstrapInfo,
      successionRecord,
      members,
      sessions,
      activeSessionPointer,
      publishedConfig,
      draftConfig,
      websiteDraft,
      websitePublished,
      websitePages,
      mediaAssets,
      enrollmentRequests,
      backupRecords,
      handoverRecords,
      institutionalAssets,
    ],
  );

  const unpublishedWebsite =
    Boolean(websiteDraft && websitePublished && websiteDraft.baseReleaseNumber !== websitePublished.currentReleaseNumber) ||
    websitePages.some((p) => p.status === 'draft' || p.draftRevision > p.latestPublishedVersionNumber);

  const TABS: Array<{ id: ContinuitySubTab; label: string; icon: React.ReactNode }> = [
    { id: 'health', label: 'Health Overview', icon: <Activity className="h-3.5 w-3.5" /> },
    { id: 'backup', label: 'Backup Centre', icon: <Database className="h-3.5 w-3.5" /> },
    { id: 'export_centre', label: 'Institutional Export', icon: <Archive className="h-3.5 w-3.5" /> },
    { id: 'recovery', label: 'Recovery & Rollback', icon: <RotateCcw className="h-3.5 w-3.5" /> },
    { id: 'handover', label: 'Annual Handover', icon: <ClipboardCheck className="h-3.5 w-3.5" /> },
    { id: 'assets', label: 'Asset Register', icon: <Building2 className="h-3.5 w-3.5" /> },
    { id: 'handbook', label: 'Admin Handbook', icon: <BookOpen className="h-3.5 w-3.5" /> },
    { id: 'audit', label: 'Versions & Audit Log', icon: <FileClock className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="space-y-5">
      <div className="portal-card p-3 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              subTab === t.id
                ? 'bg-navy-900 text-white shadow-sm'
                : 'bg-beige-50 text-navy-900 hover:bg-beige-100 border border-beige-200'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'health' && (
        <InstitutionalHealthPanel
          report={healthReport}
          onNavigateSection={onNavigateSection}
          onJumpSubTab={(t) => setSubTab(t as ContinuitySubTab)}
        />
      )}

      {subTab === 'backup' && (
        <BackupCentrePanel
          backupRecords={backupRecords}
          canExportBackup={canBackup}
          canExportCredentials={effectiveRole === 'super_admin' && identity?.emailVerified === true}
          canIncludePrivateContacts={canIncludePrivateContacts}
          busy={busy}
          runAction={runAction}
        />
      )}

      {subTab === 'export_centre' && (
        <InstitutionalExportPanel
          isVerifiedSuperAdmin={isSuperAdmin && Boolean(identity?.emailVerified)}
          busy={busy}
          publishedManifest={websitePublished}
          latestRelease={
            websiteReleases.find((r) => r.id === websitePublished?.currentReleaseId) || websiteReleases[0] || null
          }
          publications={publications}
          boards={editorialBoards}
          mediaAssets={mediaAssets}
          publicEvents={publicEvents}
          publicAnnouncements={publicAnnouncements}
          publicAchievements={publicAchievements}
          publicResults={publicResults}
          backupRecords={backupRecords}
          assetRecords={institutionalAssets}
          exportManifests={exportManifests}
          runAction={runAction}
          onOpenBackupCentre={() => setSubTab('backup')}
        />
      )}

      {subTab === 'recovery' && (
        <RecoveryCentrePanel
          canRecover={canRecover}
          busy={busy}
          liveState={{ draftConfig, websiteDraft, workflowTemplates, websitePages }}
          recoveryLogs={recoveryLogs}
          runAction={runAction}
          onJumpRollbackTarget={(target) => {
            if (target === 'audit') setSubTab('audit');
            else onNavigateSection(target);
          }}
        />
      )}

      {subTab === 'handover' && (
        <HandoverCentrePanel
          isSuperAdmin={isSuperAdmin}
          busy={busy}
          activeSession={activeSession}
          sessions={sessions}
          members={members}
          bootstrapInfo={bootstrapInfo}
          successionRecord={successionRecord}
          backupRecords={backupRecords}
          assetRecords={institutionalAssets}
          handoverRecords={handoverRecords}
          unpublishedWebsiteChanges={unpublishedWebsite}
          runAction={runAction}
          onNavigateSection={onNavigateSection}
          onJumpSubTab={(t) => setSubTab(t as ContinuitySubTab)}
        />
      )}

      {subTab === 'assets' && (
        <InstitutionalAssetsPanel
          assets={institutionalAssets}
          canManageAssets={canAssets}
          isSuperAdmin={isSuperAdmin}
          busy={busy}
          runAction={runAction}
        />
      )}

      {subTab === 'handbook' && (
        <HandbookPanel
          initialTopicId={handbookTopic}
          onNavigateSection={onNavigateSection}
        />
      )}

      {subTab === 'audit' && (
        <div className="space-y-6">
          <div className="portal-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-navy-800" />
              <h3 className="font-serif text-xl font-bold text-navy-900">
                System Integrity &amp; Core Invariants
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1">
                <p className="font-semibold uppercase text-slate-500 text-[10px]">Bootstrap Custodian Lock</p>
                <p className="font-semibold text-navy-900">
                  {bootstrapInfo?.bootstrapLocked ? 'Locked Permanently' : 'Pending Claim'}
                </p>
                <p className="text-slate-600 truncate">Custodian UID: {bootstrapInfo?.claimedByUid || 'Unclaimed'}</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1">
                <p className="font-semibold uppercase text-slate-500 text-[10px]">Active Session Pointer</p>
                <p className="font-semibold text-navy-900">
                  {activeSessionPointer?.sessionId || activeSession?.id || 'Not Initialized'}
                </p>
                <p className="text-slate-600">Rollover Version: #{activeSessionPointer?.rolloverVersion ?? 0}</p>
              </div>
              <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 space-y-1">
                <p className="font-semibold uppercase text-slate-500 text-[10px]">Essential Recovery Modules</p>
                <p className="font-semibold text-emerald-800">Always Accessible</p>
                <p className="text-slate-600">Dashboard, Member Directory, and Admin Studio cannot be hidden.</p>
              </div>
            </div>
          </div>

          <VersionHistoryTab
            versions={versions}
            activeVersionNumber={publishedConfig.publishedVersionNumber}
            isSuperAdmin={isSuperAdmin}
            busy={busy}
            onRollback={async (ver) => {
              onRollbackConfigVersion(ver);
            }}
          />

          {isSuperAdmin && (
            <div className="portal-card p-6 space-y-4">
              <div className="flex items-center gap-2">
                <FileClock className="h-5 w-5 text-navy-800" />
                <h3 className="font-serif text-xl font-bold text-navy-900">
                  Security &amp; Administrative Activity Log ({auditLogs.length})
                </h3>
              </div>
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
                            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${toneBadge}`}>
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
                          {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <History className="h-3.5 w-3.5" />}
                          {isExpanded ? 'Hide Technical Details' : 'Technical Details'}
                        </button>
                      </div>
                      {isExpanded && (
                        <div className="rounded-xl border border-beige-200 bg-beige-50 p-3 font-mono text-[11px] text-slate-700 overflow-x-auto space-y-1">
                          <p>
                            <strong>Event Code:</strong> {log.action} • <strong>Target:</strong> {log.targetType}:{log.targetId} • <strong>Actor UID:</strong> {log.actorUid}
                          </p>
                          <pre className="whitespace-pre-wrap break-all">{JSON.stringify(log.details, null, 2)}</pre>
                        </div>
                      )}
                    </div>
                  );
                })}
                {auditLogs.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500">No audit events recorded yet.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
