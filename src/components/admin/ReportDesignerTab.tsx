import React from 'react';
import { FileText, ShieldCheck } from 'lucide-react';
import { DEFAULT_CONTRIBUTION_CONFIG, DEFAULT_REPORT_CONFIG } from '@/config/defaultPortalConfig';
import type { DraftPortalConfiguration } from '@/types/domain';

interface ReportDesignerTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration, section: string) => void;
}

export const ReportDesignerTab: React.FC<ReportDesignerTabProps> = ({ draft, onChangeDraft }) => {
  const rCfg = draft.reportConfig || DEFAULT_REPORT_CONFIG;
  const cCfg = draft.contributionConfig || DEFAULT_CONTRIBUTION_CONFIG;

  const patchReport = (next: Partial<typeof rCfg>) => {
    onChangeDraft(
      (prev) => ({
        ...prev,
        reportConfig: { ...(prev.reportConfig || DEFAULT_REPORT_CONFIG), ...next },
      }),
      'reports',
    );
  };

  const patchContrib = (next: Partial<typeof cCfg>) => {
    onChangeDraft(
      (prev) => ({
        ...prev,
        contributionConfig: { ...(prev.contributionConfig || DEFAULT_CONTRIBUTION_CONFIG), ...next },
      }),
      'reports',
    );
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="portal-card p-6 space-y-2">
        <h2 className="font-serif text-2xl font-bold text-navy-900 flex items-center gap-2">
          <FileText className="h-6 w-6 text-navy-800" />
          No-Code Report Designer &amp; Contribution Policy
        </h2>
        <p className="text-slate-600">
          Customize official institutional headers, signatures, reference formats, approval defaults, and manual contribution claim categories. Manual contribution credits remain disabled by default.
        </p>
        <div className="rounded-xl border border-navy-200 bg-navy-50/60 p-3 flex items-start gap-2 text-navy-900">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
          <span>No executable scripts or raw HTML permitted; all documents render safely via structured A4 PDF templates.</span>
        </div>
      </div>

      <div className="portal-card p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Institution Header</span>
          <input value={rCfg.institutionHeader} onChange={(e) => patchReport({ institutionHeader: e.target.value })} className="input-field" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Institution Subheader</span>
          <input value={rCfg.institutionSubheader} onChange={(e) => patchReport({ institutionSubheader: e.target.value })} className="input-field" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Report Reference Format</span>
          <input value={rCfg.referenceFormat} onChange={(e) => patchReport({ referenceFormat: e.target.value })} className="input-field" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Default Approval Mode</span>
          <select value={rCfg.defaultApprovalMode} onChange={(e) => patchReport({ defaultApprovalMode: e.target.value as 'single' | 'joint' })} className="input-field">
            <option value="joint">Joint Approval (2 Distinct Officers)</option>
            <option value="single">Single Approver</option>
          </select>
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Primary Signature Label</span>
          <input value={rCfg.primarySignatureLabel} onChange={(e) => patchReport({ primarySignatureLabel: e.target.value })} className="input-field" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Secondary Signature Label</span>
          <input value={rCfg.secondarySignatureLabel} onChange={(e) => patchReport({ secondarySignatureLabel: e.target.value })} className="input-field" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Draft Watermark</span>
          <input value={rCfg.draftWatermark} onChange={(e) => patchReport({ draftWatermark: e.target.value })} className="input-field" />
        </label>
        <label className="space-y-1">
          <span className="font-semibold text-navy-800">Confidentiality Label</span>
          <input value={rCfg.confidentialityLabel} onChange={(e) => patchReport({ confidentialityLabel: e.target.value })} className="input-field" />
        </label>
      </div>

      <div className="portal-card p-6 space-y-4">
        <h3 className="font-serif text-lg font-bold text-navy-900">Manual Contribution Claims Policy</h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={cCfg.manualCreditsEnabled}
              onChange={(e) => patchContrib({ manualCreditsEnabled: e.target.checked })}
            />
            <span>Enable Manual Contribution Credits (Default: Off)</span>
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Max Credits / Claim</span>
            <input
              type="number"
              min={0}
              max={100}
              value={cCfg.maxCreditsPerClaim}
              onChange={(e) => patchContrib({ maxCreditsPerClaim: Math.max(0, Number(e.target.value) || 0) })}
              className="input-field"
            />
          </label>
          <label className="space-y-1">
            <span className="font-semibold">Max Credits / Session</span>
            <input
              type="number"
              min={0}
              max={500}
              value={cCfg.maxCreditsPerSession}
              onChange={(e) => patchContrib({ maxCreditsPerSession: Math.max(0, Number(e.target.value) || 0) })}
              className="input-field"
            />
          </label>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {cCfg.categories.map((cat) => (
            <label key={cat.id} className="flex items-center gap-2 rounded-lg border border-beige-200 px-2.5 py-1.5">
              <input
                type="checkbox"
                checked={cat.enabled}
                onChange={(e) =>
                  patchContrib({
                    categories: cCfg.categories.map((x) =>
                      x.id === cat.id ? { ...x, enabled: e.target.checked } : x,
                    ),
                  })
                }
              />
              <span>{cat.label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
};
