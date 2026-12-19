import { useState } from 'react';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import { actionButton, field, panel } from '@/components/credentials/CredentialRegister';
import type { CredentialsConfigSettings, DraftPortalConfiguration } from '@/types/domain';

export function CorrespondenceConfigEditor({ draft, onChangeDraft }: {
  draft: DraftPortalConfiguration;
  onChangeDraft: (update: (old: DraftPortalConfiguration) => DraftPortalConfiguration) => void;
}) {
  const cfg = draft.credentialsConfig ?? DEFAULT_CREDENTIALS_CONFIG;
  const templates = cfg.correspondenceTemplates ?? DEFAULT_CREDENTIALS_CONFIG.correspondenceTemplates ?? [];
  const [categoryLabel, setCategoryLabel] = useState('');
  function update(patch: Partial<CredentialsConfigSettings>) {
    onChangeDraft((old) => ({ ...old, credentialsConfig: { ...DEFAULT_CREDENTIALS_CONFIG, ...old.credentialsConfig, ...patch } }));
  }

  return <div className="space-y-3">
    <section className={panel}>
      <h3 className="font-bold text-navy-900">Recognition settings</h3>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={cfg.recognitionShowcaseEnabled === true}
          onChange={(e) => update({ recognitionShowcaseEnabled: e.target.checked })} />
        Allow new showcase publication after consent
      </label>
      {cfg.recognitionCategories.map((category, index) => <div key={category.key} className="flex flex-wrap items-center gap-2">
        <label className="min-w-48 flex-1">Category label<input className={field} value={category.label} maxLength={100} onChange={(e) => {
          update({ recognitionCategories: cfg.recognitionCategories.map((item, i) => i === index ? { ...item, label: e.target.value } : item) });
        }} /></label>
        <label className="flex items-center gap-2 p-2"><input type="checkbox" checked={category.enabled} onChange={(e) => {
          update({ recognitionCategories: cfg.recognitionCategories.map((item, i) => i === index ? { ...item, enabled: e.target.checked } : item) });
        }} /> Enabled</label>
      </div>)}
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex-1">New category label<input className={field} value={categoryLabel}
          maxLength={100} onChange={(e) => setCategoryLabel(e.target.value)} /></label>
        <button type="button" className={actionButton} disabled={!categoryLabel.trim()} onClick={() => {
          const key = 'custom_' + crypto.randomUUID();
          const sortOrder = Math.max(0, ...cfg.recognitionCategories.map((item) => item.sortOrder)) + 1;
          update({ recognitionCategories: [...cfg.recognitionCategories, {
            key, label: categoryLabel.trim(), kind: 'award', enabled: true, defaultApprovalMode: 'committee', defaultQuorum: 2, sortOrder,
          }] });
          setCategoryLabel('');
        }}>Add category</button>
      </div>
    </section>
    <section className={panel}>
      <h3 className="font-bold text-navy-900">Correspondence templates</h3>
      <p className="text-sm text-slate-700">Publishing updates templates for new drafts. Drafts and issued letters retain their recorded wording and letterhead.</p>
      <div className="grid gap-3 lg:grid-cols-2">
        <label>Letterhead heading<input className={field} value={cfg.institutionHeader} maxLength={160} onChange={(e) => update({ institutionHeader: e.target.value })} /></label>
        <label>Letterhead subheading<input className={field} value={cfg.institutionSubheader} maxLength={250} onChange={(e) => update({ institutionSubheader: e.target.value })} /></label>
      </div>
      {templates.map((template) => {
        const setTemplate = (patch: Partial<typeof template>) => update({
          correspondenceTemplates: templates.map((item) => item.key === template.key ? { ...item, ...patch } : item),
        });
        return <details key={template.key} className="rounded-lg border p-3">
          <summary className="cursor-pointer font-semibold">{template.label}</summary>
          <div className="mt-3 space-y-2">
            <label className="block">Template label<input className={field} value={template.label} maxLength={100} onChange={(e) => setTemplate({ label: e.target.value })} /></label>
            <label className="block">Default subject<input className={field} value={template.subject} maxLength={240} onChange={(e) => setTemplate({ subject: e.target.value })} /></label>
            <label className="block">Default body<textarea className={field} value={template.body} rows={3} maxLength={12000} onChange={(e) => setTemplate({ body: e.target.value })} /></label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={template.enabled} onChange={(e) => setTemplate({ enabled: e.target.checked })} /> Enabled</label>
          </div>
        </details>;
      })}
    </section>
  </div>;
}
