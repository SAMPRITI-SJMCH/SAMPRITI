import React, { useState } from 'react';
import { Building2, Lock, Plus, ShieldAlert, Trash2 } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import type { InstitutionalAssetCategory, InstitutionalAssetRecord } from '@/types/domain';

interface InstitutionalAssetsPanelProps {
  assets: InstitutionalAssetRecord[];
  canManageAssets: boolean;
  isSuperAdmin: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

const ASSET_CATEGORIES: Array<{ id: InstitutionalAssetCategory; label: string }> = [
  { id: 'official_email', label: 'Official Society Email' },
  { id: 'domain', label: 'Website Domain' },
  { id: 'registrar', label: 'Domain Registrar' },
  { id: 'hosting', label: 'Hosting Provider' },
  { id: 'firebase_project', label: 'Firebase Project ID' },
  { id: 'git_repository', label: 'Git Repository' },
  { id: 'media_storage', label: 'Media Storage Provider' },
  { id: 'subscription_renewal', label: 'Subscription & Renewal' },
  { id: 'institutional_contact', label: 'Responsible Institutional Contact' },
];

const AUTHORITY_LABELS: Record<InstitutionalAssetRecord['authorityScope'], string> = {
  app_super_admin: 'App Super Admin Custody (SAMPRITI Portal)',
  firebase_iam_owner: 'Firebase / Google Cloud IAM Owner (Console)',
  domain_registrar_owner: 'Domain Registrar Account Owner (External)',
  git_repo_owner: 'Git Repository Organization / Owner (GitHub)',
  institutional_official: 'SJMCH Institutional Authority / Faculty Advisor',
};

export const InstitutionalAssetsPanel: React.FC<InstitutionalAssetsPanelProps> = ({
  assets,
  canManageAssets,
  isSuperAdmin,
  busy,
  runAction,
}) => {
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [category, setCategory] = useState<InstitutionalAssetCategory>('domain');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [provider, setProvider] = useState('');
  const [authorityScope, setAuthorityScope] = useState<InstitutionalAssetRecord['authorityScope']>('domain_registrar_owner');
  const [ownerOrCustodian, setOwnerOrCustodian] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [renewalCycle, setRenewalCycle] = useState('');
  const [nextRenewalDate, setNextRenewalDate] = useState('');
  const [maintenanceUrl, setMaintenanceUrl] = useState('');
  const [maintenanceNotes, setMaintenanceNotes] = useState('');

  const resetForm = () => {
    setEditingId(undefined);
    setName('');
    setIdentifier('');
    setProvider('');
    setOwnerOrCustodian('');
    setContactEmail('');
    setRenewalCycle('');
    setNextRenewalDate('');
    setMaintenanceUrl('');
    setMaintenanceNotes('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    void runAction(async () => {
      const res = await backendApi.saveInstitutionalAsset({
        id: editingId,
        category,
        name,
        identifier,
        provider,
        authorityScope,
        ownerOrCustodian,
        contactEmail,
        renewalCycle,
        nextRenewalDate,
        maintenanceUrl,
        maintenanceNotes,
      });
      resetForm();
      return `Saved Institutional Asset Register entry (${res.assetId}).`;
    });
  };

  const loadForEdit = (asset: InstitutionalAssetRecord) => {
    setEditingId(asset.id);
    setCategory(asset.category);
    setName(asset.name);
    setIdentifier(asset.identifier);
    setProvider(asset.provider);
    setAuthorityScope(asset.authorityScope);
    setOwnerOrCustodian(asset.ownerOrCustodian);
    setContactEmail(asset.contactEmail || '');
    setRenewalCycle(asset.renewalCycle || '');
    setNextRenewalDate(asset.nextRenewalDate || '');
    setMaintenanceUrl(asset.maintenanceUrl || '');
    setMaintenanceNotes(asset.maintenanceNotes);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-xs text-rose-950 space-y-1.5">
        <p className="font-bold flex items-center gap-1.5">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          Strict No-Secrets Policy &amp; External Authority Separation
        </p>
        <p className="leading-relaxed">
          NEVER enter passwords, API secrets, recovery codes, private keys, or service-account JSONs here (rejected automatically by UI &amp; Security Rules). Also remember: portal <strong>Super Admin</strong> authority is distinct from <strong>Firebase Console IAM</strong>, <strong>GitHub Repository Ownership</strong>, and <strong>Domain Registrar Ownership</strong>.
        </p>
      </div>

      {!canManageAssets ? (
        <div className="portal-card p-6 text-xs text-slate-600 flex items-center gap-2">
          <Lock className="h-4 w-4 text-slate-500" />
          Restricted to Super Admin or explicitly authorized <code>continuity.assets</code> holders.
        </div>
      ) : (
        <>
          <form onSubmit={handleSave} className="portal-card p-6 space-y-4 text-xs">
            <h3 className="font-serif text-xl font-bold text-navy-900 flex items-center gap-2">
              <Building2 className="h-5 w-5 text-navy-800" />
              {editingId ? `Edit Asset (${editingId})` : 'Add Institutional Asset Entry'}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value as InstitutionalAssetCategory)} className="input-field">
                  {ASSET_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Asset Name *</label>
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., SAMPRITI Primary Domain" className="input-field" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Identifier / Resource ID *</label>
                <input required value={identifier} onChange={(e) => setIdentifier(e.target.value)} placeholder="e.g., sampriti.live or project ID" className="input-field" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Provider *</label>
                <input required value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="e.g., Google Firebase, GitHub, Registrar" className="input-field" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Authority Scope *</label>
                <select value={authorityScope} onChange={(e) => setAuthorityScope(e.target.value as InstitutionalAssetRecord['authorityScope'])} className="input-field">
                  {Object.entries(AUTHORITY_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>{lbl}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Responsible Custodian *</label>
                <input required value={ownerOrCustodian} onChange={(e) => setOwnerOrCustodian(e.target.value)} placeholder="Name / Office Designation" className="input-field" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Contact Email</label>
                <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="custodian@sjmch.edu" className="input-field" />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Renewal Cycle / Next Due Date</label>
                <div className="grid grid-cols-2 gap-2">
                  <input value={renewalCycle} onChange={(e) => setRenewalCycle(e.target.value)} placeholder="Annual" className="input-field" />
                  <input value={nextRenewalDate} onChange={(e) => setNextRenewalDate(e.target.value)} placeholder="2027-06-01" className="input-field" />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Maintenance Doc URL (HTTPS only)</label>
                <input value={maintenanceUrl} onChange={(e) => setMaintenanceUrl(e.target.value)} placeholder="https://..." className="input-field" />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Maintenance &amp; Handover Documentation Notes (Zero Secrets)</label>
              <textarea
                rows={2}
                value={maintenanceNotes}
                onChange={(e) => setMaintenanceNotes(e.target.value)}
                placeholder="Where administrative control lives, billing status, and renewal steps (never passwords)."
                className="input-field"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className="btn-primary text-xs">
                <Plus className="h-4 w-4" />
                {editingId ? 'Save Asset Changes' : 'Save Asset Entry'}
              </button>
              {editingId && (
                <button type="button" onClick={resetForm} className="btn-secondary text-xs">
                  Cancel Edit
                </button>
              )}
            </div>
          </form>

          <div className="portal-card p-6 space-y-3">
            <h4 className="font-serif text-lg font-bold text-navy-900">
              Documented Institutional Assets ({assets.length})
            </h4>
            <div className="divide-y divide-beige-100 text-xs">
              {assets.map((asset) => (
                <div key={asset.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-navy-900">{asset.name}</span>
                      <span className="rounded-full bg-navy-50 border border-navy-200 px-2 py-0.5 text-[10px] font-bold text-navy-800">
                        {ASSET_CATEGORIES.find((c) => c.id === asset.category)?.label || asset.category}
                      </span>
                      <span className="rounded-full bg-beige-100 border border-beige-300 px-2 py-0.5 text-[10px] font-semibold text-navy-900">
                        {AUTHORITY_LABELS[asset.authorityScope]}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-700">
                      Identifier: {asset.identifier} • Provider: {asset.provider}
                    </p>
                    <p className="text-slate-600">
                      Custodian: <strong>{asset.ownerOrCustodian}</strong>
                      {asset.contactEmail ? ` (${asset.contactEmail})` : ''}
                      {asset.renewalCycle ? ` • Renewal: ${asset.renewalCycle}${asset.nextRenewalDate ? ` (Next: ${asset.nextRenewalDate})` : ''}` : ''}
                    </p>
                    {asset.maintenanceNotes && <p className="text-slate-700">{asset.maintenanceNotes}</p>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button type="button" onClick={() => loadForEdit(asset)} className="btn-secondary py-1 px-2.5 text-[11px]">
                      Edit
                    </button>
                    {isSuperAdmin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.deleteInstitutionalAsset(asset.id);
                            return `Removed asset entry (${asset.name}).`;
                          })
                        }
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {assets.length === 0 && (
                <p className="py-4 text-center text-slate-500">No institutional asset entries documented yet.</p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
