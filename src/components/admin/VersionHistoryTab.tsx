import React from 'react';
import { History, RotateCcw } from 'lucide-react';
import type { ConfigurationVersion } from '@/types/domain';

interface VersionHistoryTabProps {
  versions: ConfigurationVersion[];
  activeVersionNumber: number;
  isSuperAdmin: boolean;
  busy: boolean;
  onRollback: (version: ConfigurationVersion) => Promise<void>;
}

export const VersionHistoryTab: React.FC<VersionHistoryTabProps> = ({
  versions,
  activeVersionNumber,
  isSuperAdmin,
  busy,
  onRollback,
}) => (
  <div className="portal-card p-6 space-y-4">
    <div>
      <div className="flex items-center gap-2">
        <History className="h-5 w-5 text-navy-800" />
        <h2 className="font-serif text-xl font-bold text-navy-900">
          Immutable Configuration Version History
        </h2>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        Every published change creates an immutable version snapshot. Rolling back creates a new
        forward version restoring that exact configuration cleanly.
      </p>
    </div>

    {versions.length === 0 ? (
      <p className="rounded-xl border border-beige-200 bg-beige-50 p-6 text-center text-xs text-slate-600">
        No published configuration versions recorded yet. Click Publish Changes above to create v1.
      </p>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-beige-200 uppercase tracking-wider text-slate-500">
              <th className="py-2.5 pr-4">Version</th>
              <th className="py-2.5 pr-4">Published</th>
              <th className="py-2.5 pr-4">Publisher</th>
              <th className="py-2.5 pr-4">Change Summary</th>
              <th className="py-2.5">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-beige-100">
            {versions.map((ver) => (
              <tr key={ver.id}>
                <td className="py-3 pr-4 font-mono font-bold text-navy-900">
                  v{ver.versionNumber}
                  {ver.versionNumber === activeVersionNumber && (
                    <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                      LIVE
                    </span>
                  )}
                </td>
                <td className="py-3 pr-4 font-mono text-slate-500">
                  {new Date(ver.publishedAt).toLocaleString('en-IN')}
                </td>
                <td className="py-3 pr-4 font-medium text-navy-900">{ver.publishedByName}</td>
                <td className="py-3 pr-4 text-slate-700">
                  {ver.changeSummary}
                  {ver.rolledBackFromVersionId && (
                    <span className="ml-2 font-mono text-[10px] text-amber-800">
                      (rollback from {ver.rolledBackFromVersionId})
                    </span>
                  )}
                </td>
                <td className="py-3">
                  {isSuperAdmin && ver.versionNumber !== activeVersionNumber && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRollback(ver)}
                      className="btn-secondary py-1 px-2.5 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Rollback
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )}
  </div>
);
