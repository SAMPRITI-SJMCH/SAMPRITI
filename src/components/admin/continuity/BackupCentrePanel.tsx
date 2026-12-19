import React, { useState } from 'react';
import { CheckSquare, Database, Download, FileSpreadsheet, Info, Lock, ShieldCheck } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { BACKUP_CATEGORY_CATALOG, generateCsvFromRecords } from '@/config/continuityEngine';
import type { BackupBundle, BackupCategoryId, BackupRecord } from '@/types/domain';

interface BackupCentrePanelProps {
  backupRecords: BackupRecord[];
  canExportBackup: boolean;
  canExportCredentials: boolean;
  canIncludePrivateContacts: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const BackupCentrePanel: React.FC<BackupCentrePanelProps> = ({
  backupRecords,
  canExportBackup,
  canExportCredentials,
  canIncludePrivateContacts,
  busy,
  runAction,
}) => {
  const allowedCategories = BACKUP_CATEGORY_CATALOG.filter((item) => item.id !== 'credentials_recognition' || canExportCredentials);
  const [selectedCategories, setSelectedCategories] = useState<BackupCategoryId[]>(() => allowedCategories.map((item) => item.id));
  const [includePrivateContacts, setIncludePrivateContacts] = useState(false);
  const [notes, setNotes] = useState('');
  const [lastExportBundle, setLastExportBundle] = useState<BackupBundle | null>(null);

  const toggleCategory = (id: BackupCategoryId) => {
    setSelectedCategories((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleExport = (format: 'json' | 'csv') => {
    void runAction(async () => {
      const { bundle, record } = await backendApi.exportSocietyBackup({
        categories: selectedCategories.filter((id) => id !== 'credentials_recognition' || canExportCredentials),
        format,
        includePrivateContacts: canIncludePrivateContacts && includePrivateContacts,
        notes,
      });
      setLastExportBundle(bundle);
      const stamp = record.createdAt.slice(0, 10);
      if (format === 'json') {
        triggerDownload(
          `sampriti-backup-${stamp}-${record.id}.json`,
          JSON.stringify(bundle, null, 2),
          'application/json;charset=utf-8',
        );
      } else {
        // Export separate CSVs per populated collection or combined summary + primary collections
        const firstCol = Object.keys(bundle.data).find((k) => bundle.data[k]?.length > 0);
        if (firstCol) {
          for (const [col, rows] of Object.entries(bundle.data)) {
            if (!rows || rows.length === 0) continue;
            triggerDownload(
              `sampriti-${col}-${stamp}.csv`,
              generateCsvFromRecords(rows),
              'text/csv;charset=utf-8',
            );
          }
        } else {
          triggerDownload(
            `sampriti-manifest-${stamp}.csv`,
            generateCsvFromRecords([record as unknown as Record<string, unknown>]),
            'text/csv;charset=utf-8',
          );
        }
      }
      setNotes('');
      return `Exported ${record.totalRecords} records (${format.toUpperCase()}) with SHA-256 checksum ${record.checksumSha256.slice(0, 12)}…`;
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-950 space-y-1.5">
        <p className="font-bold flex items-center gap-1.5">
          <Info className="h-4 w-4 shrink-0" />
          Important Export Scope: Application Data &amp; Media Metadata (Not Full Infrastructure DR)
        </p>
        <p className="leading-relaxed">
          Browser backups export paginated Firestore records, SHA-256 payload integrity checksums (to detect accidental corruption — not proof of cryptographic authorship/authenticity), and{' '}
          <strong>media_assets metadata / Storage paths</strong>. They do <strong>not</strong>{' '}
          include binary Firebase Storage image/PDF files, Auth passwords, tokens, or service account
          secrets. For complete disaster recovery, follow{' '}
          <code>BACKUP_AND_DISASTER_RECOVERY_GUIDE.md</code>.
        </p>
      </div>

      {!canExportBackup ? (
        <div className="portal-card p-6 text-xs text-slate-600 flex items-center gap-2">
          <Lock className="h-4 w-4 text-slate-500" />
          Exporting institutional backups requires Super Admin or an explicit <code>continuity.backup</code> grant.
        </div>
      ) : (
        <div className="portal-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
                <Database className="h-5 w-5 text-navy-800" />
                Centralized Backup &amp; Portability Centre
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Select categories for paginated JSON or CSV export with canonical SHA-256 integrity checksums.
              </p>
            </div>
            <div className="flex gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSelectedCategories(allowedCategories.map((c) => c.id))}
                className="btn-secondary py-1 px-2.5 text-[11px]"
              >
                Select All ({allowedCategories.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedCategories([])}
                className="btn-secondary py-1 px-2.5 text-[11px]"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {BACKUP_CATEGORY_CATALOG.map((cat) => {
              const allowed = cat.id !== 'credentials_recognition' || canExportCredentials;
              const checked = allowed && selectedCategories.includes(cat.id);
              return (
                <label
                  key={cat.id}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${
                    checked ? 'border-navy-400 bg-navy-50/40' : 'border-beige-200 bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={!allowed}
                    onChange={() => toggleCategory(cat.id)}
                    className="mt-1"
                  />
                  <div className="space-y-0.5">
                    <p className="font-semibold text-navy-900">
                      {cat.label}
                      {cat.containsMetadataOnly && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                          Metadata Only
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-600 leading-relaxed">{cat.description}</p>
                  </div>
                </label>
              );
            })}
          </div>

          <div className="rounded-xl border border-beige-200 bg-beige-50/70 p-4 space-y-3 text-xs">
            <label className={`flex items-start gap-2.5 ${canIncludePrivateContacts ? 'cursor-pointer' : 'opacity-60'}`}>
              <input
                type="checkbox"
                disabled={!canIncludePrivateContacts}
                checked={canIncludePrivateContacts && includePrivateContacts}
                onChange={(e) => setIncludePrivateContacts(e.target.checked)}
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-navy-900">
                  Include Private Member Contact Subcollections (Authorized Opt-In Only)
                </p>
                <p className="text-[11px] text-slate-600">
                  {canIncludePrivateContacts
                    ? 'When enabled, members/{uid}/private/contact phone numbers are included alongside directory records. Store the exported file securely.'
                    : 'Disabled: requires member_directory.manage or Super Admin alongside continuity.backup.'}
                </p>
              </div>
            </label>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 mb-1">
                Backup Note (Optional)
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Pre-handover archive before 2026–2027 session rollover"
                className="input-field"
              />
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                disabled={busy || selectedCategories.length === 0}
                onClick={() => handleExport('json')}
                className="btn-primary text-xs"
              >
                <Download className="h-4 w-4" />
                Export JSON Backup (Integrity Checksum)
              </button>
              <button
                type="button"
                disabled={busy || selectedCategories.length === 0}
                onClick={() => handleExport('csv')}
                className="btn-secondary text-xs"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Export Formula-Safe CSV Tables
              </button>
            </div>
          </div>

          {lastExportBundle && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs space-y-1.5">
              <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4" /> Latest Generated Manifest ({lastExportBundle.manifest.backupId})
              </p>
              <p className="text-emerald-950 font-mono text-[11px] break-all">
                SHA-256: {lastExportBundle.manifest.checksumSha256}
              </p>
              <p className="text-emerald-900">
                Included: {lastExportBundle.manifest.includedCollections.join(', ')} ({lastExportBundle.manifest.totalRecords} total records)
              </p>
              <p className="text-emerald-800 text-[11px]">
                Excluded: {lastExportBundle.manifest.excludedData.join(' • ')}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="portal-card p-6 space-y-3">
        <h4 className="font-serif text-lg font-bold text-navy-900 flex items-center gap-2">
          <CheckSquare className="h-4 w-4 text-navy-800" />
          Recorded Backup Manifests ({backupRecords.length})
        </h4>
        <div className="divide-y divide-beige-100 text-xs">
          {backupRecords.map((rec) => (
            <div key={rec.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-semibold text-navy-900">
                  {rec.id} • {rec.format.toUpperCase()} • {rec.totalRecords} records (v{rec.schemaVersion})
                </p>
                <p className="text-slate-600">
                  By {rec.createdByEmail || rec.createdByUid} on {new Date(rec.createdAt).toLocaleString('en-IN')}
                  {rec.notes ? ` — "${rec.notes}"` : ''}
                </p>
                <p className="font-mono text-[10px] text-slate-500">
                  SHA-256: {rec.checksumSha256.slice(0, 28)}… • Private contacts: {rec.includePrivateContacts ? 'Included' : 'Excluded'}
                </p>
              </div>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 self-start">
                Checksum Logged
              </span>
            </div>
          ))}
          {backupRecords.length === 0 && (
            <p className="py-4 text-slate-500 text-center">No backups recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
};
