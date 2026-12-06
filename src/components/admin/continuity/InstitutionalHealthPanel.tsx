import React from 'react';
import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type { InstitutionalHealthReport } from '@/types/domain';

interface InstitutionalHealthPanelProps {
  report: InstitutionalHealthReport;
  onNavigateSection: (section: 'overview' | 'branding' | 'members' | 'sessions' | 'events' | 'workflows' | 'website' | 'system') => void;
  onJumpSubTab: (subTab: string) => void;
}

export const InstitutionalHealthPanel: React.FC<InstitutionalHealthPanelProps> = ({
  report,
  onNavigateSection,
  onJumpSubTab,
}) => {
  const verifiedCount = report.checks.filter((c) => c.severity === 'verified').length;
  const warningCount = report.checks.filter((c) => c.severity === 'warning').length;

  return (
    <div className="space-y-5">
      <div className="portal-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <Activity className="h-5 w-5 text-navy-800" />
              Institutional Health Overview
            </h3>
            <p className="text-xs text-slate-600 mt-1">
              Verifiable governance, custody, academic session, backup, and website readiness checks ({report.runtimeModeLabel}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-emerald-800">
              {verifiedCount} Verified
            </span>
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 font-semibold text-amber-800">
              {warningCount} Attention Needed
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
          {report.checks.map((chk) => {
            const badgeCls =
              chk.severity === 'verified'
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                : chk.severity === 'warning'
                  ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                  : 'border-slate-200 bg-slate-50 text-slate-800';
            const icon =
              chk.severity === 'verified' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
              ) : chk.severity === 'warning' ? (
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
              ) : (
                <Info className="h-4 w-4 text-slate-600 shrink-0 mt-0.5" />
              );

            return (
              <div key={chk.id} className={`rounded-xl border p-4 space-y-2 ${badgeCls}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    {icon}
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                        {chk.label}
                      </p>
                      <p className="font-semibold text-sm text-navy-900 mt-0.5">{chk.summary}</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-bold uppercase">
                    {chk.severity === 'verified' ? 'Verified' : chk.severity === 'warning' ? 'Warning' : 'Deferred'}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed opacity-90">{chk.detail}</p>
                {chk.actionSection && (
                  <button
                    type="button"
                    onClick={() => {
                      if (chk.actionSection === 'system') {
                        onJumpSubTab(chk.id === 'latest_backup' ? 'backup' : chk.id === 'handover_readiness' ? 'handover' : 'health');
                      } else {
                        onNavigateSection(chk.actionSection as 'overview' | 'branding' | 'members' | 'sessions' | 'events' | 'workflows' | 'website' | 'system');
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-navy-800 underline hover:text-navy-950"
                  >
                    Inspect Area <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="portal-card p-5 space-y-2.5 text-xs">
        <div className="flex items-center gap-2 font-semibold text-navy-900">
          <ShieldAlert className="h-4 w-4 text-amber-700" />
          Honest Capability &amp; Deferred Scope Boundaries
        </div>
        <ul className="list-disc pl-5 space-y-1 text-slate-700">
          {report.deferredCapabilities.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};
