import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, History, Lock, RotateCcw, ShieldCheck, Upload } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { parseAndValidateBackupBundle } from '@/config/continuityEngine';
import { ConfirmActionModal } from '@/components/admin/ConfirmActionModal';
import type {
  DraftPortalConfiguration,
  RecoveryLogEntry,
  RecoveryPreview,
  WebsiteDraftConfig,
  WebsitePage,
  WorkflowTemplate,
} from '@/types/domain';

interface RecoveryCentrePanelProps {
  canRecover: boolean;
  busy: boolean;
  liveState: {
    draftConfig: DraftPortalConfiguration;
    websiteDraft: WebsiteDraftConfig | null;
    workflowTemplates: WorkflowTemplate[];
    websitePages: WebsitePage[];
  };
  recoveryLogs: RecoveryLogEntry[];
  runAction: (fn: () => Promise<string>) => Promise<void>;
  onJumpRollbackTarget: (target: 'workflows' | 'website' | 'audit') => void;
}

export const RecoveryCentrePanel: React.FC<RecoveryCentrePanelProps> = ({
  canRecover,
  busy,
  liveState,
  recoveryLogs,
  runAction,
  onJumpRollbackTarget,
}) => {
  const [rawJson, setRawJson] = useState('');
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<RecoveryPreview | null>(null);
  const [confirmRestoreOpen, setConfirmRestoreOpen] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setFileName(file.name);
    setRawJson(text);
    const res = await parseAndValidateBackupBundle(text, liveState);
    setPreview(res.preview);
  };

  const executeRestore = () => {
    setConfirmRestoreOpen(false);
    void runAction(async () => {
      const log = await backendApi.executeNonDestructiveRecovery({
        rawJson,
        liveState,
      });
      return `Restored ${log.restoredTargets.length} non-destructive draft target(s) safely (${log.id}).`;
    });
  };

  return (
    <div className="space-y-5">
      <div className="portal-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <RotateCcw className="h-5 w-5 text-navy-800" />
              Recovery Centre &amp; Built-In Version Rollbacks
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              Validate backup integrity checksums and compatibility, preview diffs/conflicts, and safely restore drafts without bypassing authorization or overwriting custody, roles, ledgers, or archived terms.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <button type="button" onClick={() => onJumpRollbackTarget('audit')} className="btn-secondary py-1.5 px-3 text-xs">
              Config Version Rollback
            </button>
            <button type="button" onClick={() => onJumpRollbackTarget('workflows')} className="btn-secondary py-1.5 px-3 text-xs">
              Workflow Rollback
            </button>
            <button type="button" onClick={() => onJumpRollbackTarget('website')} className="btn-secondary py-1.5 px-3 text-xs">
              Website Release Rollback
            </button>
          </div>
        </div>

        {!canRecover ? (
          <div className="rounded-xl border border-beige-200 bg-beige-50 p-4 text-xs text-slate-600 flex items-center gap-2">
            <Lock className="h-4 w-4 text-slate-500" />
            Configuration recovery requires Super Admin or an explicit <code>continuity.recovery</code> grant.
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <label className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border-2 border-dashed border-beige-300 bg-beige-50/60 p-4 cursor-pointer hover:border-navy-400">
              <div className="flex items-center gap-2.5">
                <Upload className="h-5 w-5 text-navy-800" />
                <div>
                  <p className="font-semibold text-navy-900">
                    {fileName ? `Loaded: ${fileName}` : 'Select a SAMPRITI JSON Backup File (.json)'}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Runs SHA-256 checksum, schema v1 compatibility, and conflict detection before writing anything.
                  </p>
                </div>
              </div>
              <input type="file" accept=".json,application/json" onChange={handleFileChange} className="text-[11px]" />
            </label>

            {preview && (
              <div className="space-y-3 rounded-xl border border-beige-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold">
                    {preview.valid ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 text-rose-700" />
                    )}
                    <span className={preview.valid ? 'text-emerald-800' : 'text-rose-800'}>
                      {preview.valid
                        ? 'Backup Integrity Passed (Schema v1 Compatible)'
                        : 'Backup Validation Failed'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-600">
                    Schema v{preview.schemaVersion} • Checksum: {preview.checksumVerified ? 'PASS' : 'FAIL'}
                  </span>
                </div>

                {preview.errors.length > 0 && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-900 space-y-1">
                    {preview.errors.map((e) => (
                      <p key={e}>{e}</p>
                    ))}
                  </div>
                )}

                {preview.warnings.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-950 space-y-1">
                    {preview.warnings.map((w) => (
                      <p key={w}>{w}</p>
                    ))}
                  </div>
                )}

                {preview.conflicts.length > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3 space-y-1">
                    <p className="font-bold text-amber-950">Conflict Detection ({preview.conflicts.length})</p>
                    {preview.conflicts.map((c) => (
                      <p key={`${c.collection}:${c.docId}`} className="text-[11px] text-amber-900">
                        • {c.collection}/{c.docId}: {c.reason}
                      </p>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 space-y-1">
                    <p className="font-bold text-emerald-900">
                      Safe Non-Destructive Restorable Drafts ({preview.restorableItems.length})
                    </p>
                    {preview.restorableItems.map((it) => (
                      <p key={`${it.collection}:${it.docId}`} className="text-[11px] text-emerald-950">
                        • {it.label} ({it.action})
                      </p>
                    ))}
                    {preview.restorableItems.length === 0 && (
                      <p className="text-[11px] text-slate-500">None eligible.</p>
                    )}
                  </div>

                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                    <p className="font-bold text-slate-800">
                      Protected / Backend-Only Skipped Collections ({preview.protectedSkippedItems.length})
                    </p>
                    {preview.protectedSkippedItems.map((sk) => (
                      <p key={sk.collection} className="text-[11px] text-slate-700">
                        • <code>{sk.collection}</code> ({sk.count}): {sk.reason}
                      </p>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <p className="text-[11px] text-slate-600 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-navy-700" />
                    SHA-256 checks payload integrity (not cryptographic authenticity). All writes enforce live Firestore authorization, custody locks, ledger immutability, and archive protections.
                  </p>
                  <button
                    type="button"
                    disabled={busy || !preview.valid || preview.restorableItems.length === 0}
                    onClick={() => setConfirmRestoreOpen(true)}
                    className="btn-primary text-xs"
                  >
                    Restore Validated Drafts
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="portal-card p-6 space-y-3">
        <h4 className="font-serif text-lg font-bold text-navy-900 flex items-center gap-2">
          <History className="h-4 w-4 text-navy-800" />
          Recovery Execution History ({recoveryLogs.length})
        </h4>
        <div className="divide-y divide-beige-100 text-xs">
          {recoveryLogs.map((log) => (
            <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-semibold text-navy-900">
                  {log.id} from {log.backupId} • {log.restoredTargets.length} restored, {log.skippedTargets.length} protected skipped
                </p>
                <p className="text-slate-600">
                  By {log.actorEmail || log.actorUid} on {new Date(log.startedAt).toLocaleString('en-IN')}
                  {log.errorMessage ? ` — Error: ${log.errorMessage}` : ''}
                </p>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase self-start ${
                  log.status === 'completed'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : log.status === 'aborted' || log.status === 'failed'
                      ? 'bg-rose-50 text-rose-800 border border-rose-200'
                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {log.status}
              </span>
            </div>
          ))}
          {recoveryLogs.length === 0 && (
            <p className="py-4 text-slate-500 text-center">No recovery actions executed yet.</p>
          )}
        </div>
      </div>

      <ConfirmActionModal
        open={confirmRestoreOpen}
        title="Restore Configuration & Page Drafts?"
        description={`This applies ${preview?.restorableItems.length ?? 0} non-destructive draft restore(s) from ${fileName}. Live published config, published website releases, custody locks, member privileges, credit ledgers, and archived sessions will remain untouched.`}
        confirmLabel="Confirm Draft Recovery"
        tone="amber"
        busy={busy}
        onCancel={() => setConfirmRestoreOpen(false)}
        onConfirm={executeRestore}
      />
    </div>
  );
};
