import React, { useRef, useState } from 'react';
import { ImagePlus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import { compressImageFileToDataUrl } from '@/utils/certificateDesignerEngine';
import type { CertificateBrandingKit, DraftPortalConfiguration } from '@/types/domain';

interface CertificateBrandingKitTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration) => void;
  onSaveConfig?: () => Promise<void>;
}

export const CertificateBrandingKitTab: React.FC<CertificateBrandingKitTabProps> = ({
  draft,
  onChangeDraft,
  onSaveConfig,
}) => {
  const societyLogoRef = useRef<HTMLInputElement>(null);
  const instLogoRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const kit: CertificateBrandingKit = {
    ...DEFAULT_CREDENTIALS_CONFIG.brandingKit!,
    ...(draft.credentialsConfig?.brandingKit || {}),
  };

  const updateKit = (patch: Partial<CertificateBrandingKit>) => {
    onChangeDraft((prev) => ({
      ...prev,
      credentialsConfig: {
        ...DEFAULT_CREDENTIALS_CONFIG,
        ...(prev.credentialsConfig || {}),
        brandingKit: {
          ...DEFAULT_CREDENTIALS_CONFIG.brandingKit!,
          ...(prev.credentialsConfig?.brandingKit || {}),
          ...patch,
          updatedAt: new Date().toISOString(),
        },
      },
    }));
  };

  const handleLogoUpload = async (
    file: File | undefined,
    field: 'societyLogoDataUrl' | 'institutionLogoDataUrl',
  ) => {
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, {
        maxWidth: 420,
        maxHeight: 420,
        quality: 0.85,
      });
      updateKit({ [field]: compressed.dataUrl });
      setMsg({
        kind: 'ok',
        text: `Uploaded ${field === 'societyLogoDataUrl' ? 'society' : 'institution'} logo (${Math.round(compressed.byteSize / 1024)} KB). Publish Configuration to share with all admins.`,
      });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Logo upload failed.' });
    }
  };

  const handleReset = () => {
    updateKit({
      ...DEFAULT_CREDENTIALS_CONFIG.brandingKit!,
      societyLogoDataUrl: undefined,
      institutionLogoDataUrl: undefined,
    });
    setMsg({ kind: 'ok', text: 'Branding Kit reset to defaults. Publish Configuration to save.' });
  };

  return (
    <div className="space-y-5 rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-lg font-bold text-navy-900">Institutional Certificate Branding Kit</h3>
          <p className="mt-0.5 text-xs text-slate-600">
            Configure shared logos, colors, typography, and default footer wording once. Updating this kit never modifies immutable published templates or previously issued certificates.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Branding
          </button>
          {onSaveConfig && (
            <button
              type="button"
              onClick={() => void onSaveConfig()}
              className="inline-flex items-center gap-1 rounded-xl bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-800"
            >
              <Save className="h-3.5 w-3.5" /> Save to Draft
            </button>
          )}
        </div>
      </div>

      {msg && (
        <div className={`rounded-xl border px-3 py-2 text-xs font-medium ${msg.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-rose-200 bg-rose-50 text-rose-900'}`}>
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="space-y-3 text-xs">
          <label className="block font-semibold text-navy-900">
            Society Name
            <input type="text" value={kit.societyName} onChange={(e) => updateKit({ societyName: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="block font-semibold text-navy-900">
            Institution Name
            <input type="text" value={kit.institutionName} onChange={(e) => updateKit({ institutionName: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="block font-semibold text-navy-900">
            Default Subtitle
            <input type="text" value={kit.institutionSubtitle} onChange={(e) => updateKit({ institutionSubtitle: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" />
          </label>
          <label className="block font-semibold text-navy-900">
            Default Certificate Footer
            <textarea rows={2} value={kit.defaultFooterWording} onChange={(e) => updateKit({ defaultFooterWording: e.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-normal" />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="font-semibold text-navy-900">Primary <input type="color" value={kit.primaryColorHex} onChange={(e) => updateKit({ primaryColorHex: e.target.value })} className="mt-1 h-9 w-full rounded border" /></label>
            <label className="font-semibold text-navy-900">Accent <input type="color" value={kit.accentColorHex} onChange={(e) => updateKit({ accentColorHex: e.target.value })} className="mt-1 h-9 w-full rounded border" /></label>
            <label className="font-semibold text-navy-900">Canvas <input type="color" value={kit.backgroundColorHex} onChange={(e) => updateKit({ backgroundColorHex: e.target.value })} className="mt-1 h-9 w-full rounded border" /></label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="font-semibold text-navy-900">
              Heading Font
              <select value={kit.defaultHeadingFont || kit.defaultFontFamily} onChange={(e) => updateKit({ defaultHeadingFont: e.target.value as 'helvetica' | 'times' | 'courier' })} className="mt-1 w-full rounded-xl border border-slate-300 px-2 py-2 font-normal">
                <option value="times">Academic Serif</option>
                <option value="helvetica">Contemporary Sans</option>
                <option value="courier">Monospace</option>
              </select>
            </label>
            <label className="font-semibold text-navy-900">
              Default Signatories
              <select value={kit.defaultSignatoryCount || 2} onChange={(e) => updateKit({ defaultSignatoryCount: Number(e.target.value) as 1 | 2 | 3 | 4 })} className="mt-1 w-full rounded-xl border border-slate-300 px-2 py-2 font-normal">
                <option value={1}>1 Signatory</option>
                <option value={2}>2 Signatories</option>
                <option value={3}>3 Signatories</option>
                <option value={4}>4 Signatories</option>
              </select>
            </label>
          </div>

          {/* Official Logos (zero invented logos — explicit empty states!) */}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-xl border border-dashed border-slate-300 p-3 text-center">
              <p className="mb-2 text-[11px] font-bold text-navy-900">Official Society Logo</p>
              {kit.societyLogoDataUrl ? (
                <div className="space-y-2">
                  <img src={kit.societyLogoDataUrl} alt="Society logo" className="mx-auto h-14 object-contain" />
                  <button type="button" onClick={() => updateKit({ societyLogoDataUrl: undefined })} className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700"><Trash2 className="h-3 w-3" /> Remove</button>
                </div>
              ) : (
                <p className="mb-2 text-[10px] text-slate-500">Not configured yet</p>
              )}
              <input ref={societyLogoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void handleLogoUpload(e.target.files?.[0], 'societyLogoDataUrl'); e.target.value = ''; }} />
              <button type="button" onClick={() => societyLogoRef.current?.click()} className="mt-1 inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[10px] font-semibold text-navy-800 hover:bg-beige-50">
                <ImagePlus className="h-3 w-3" /> Upload PNG/JPG
              </button>
            </div>

            <div className="rounded-xl border border-dashed border-slate-300 p-3 text-center">
              <p className="mb-2 text-[11px] font-bold text-navy-900">Authorized College Logo</p>
              {kit.institutionLogoDataUrl ? (
                <div className="space-y-2">
                  <img src={kit.institutionLogoDataUrl} alt="College logo" className="mx-auto h-14 object-contain" />
                  <button type="button" onClick={() => updateKit({ institutionLogoDataUrl: undefined })} className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700"><Trash2 className="h-3 w-3" /> Remove</button>
                </div>
              ) : (
                <p className="mb-2 text-[10px] text-slate-500">Not configured yet</p>
              )}
              <input ref={instLogoRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void handleLogoUpload(e.target.files?.[0], 'institutionLogoDataUrl'); e.target.value = ''; }} />
              <button type="button" onClick={() => instLogoRef.current?.click()} className="mt-1 inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[10px] font-semibold text-navy-800 hover:bg-beige-50">
                <ImagePlus className="h-3 w-3" /> Upload PNG/JPG
              </button>
            </div>
          </div>
        </div>

        {/* Live Branding Preview Card */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-slate-100 p-6">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-slate-500">Live Branding Preview</p>
          <div
            className="flex w-full max-w-md flex-col items-center justify-between rounded-lg border-4 p-6 text-center shadow-lg"
            style={{
              backgroundColor: kit.backgroundColorHex,
              borderColor: kit.primaryColorHex,
              fontFamily: kit.defaultHeadingFont === 'helvetica' ? 'Inter, sans-serif' : kit.defaultHeadingFont === 'courier' ? 'monospace' : 'Georgia, serif',
            }}
          >
            <div className="flex w-full items-center justify-center gap-4">
              {kit.societyLogoDataUrl && <img src={kit.societyLogoDataUrl} alt="" className="h-10 object-contain" />}
              <div>
                <p className="text-sm font-bold tracking-wider" style={{ color: kit.primaryColorHex }}>{kit.societyName}</p>
                <p className="text-[9px] text-slate-600">{kit.institutionSubtitle}</p>
              </div>
              {kit.institutionLogoDataUrl && <img src={kit.institutionLogoDataUrl} alt="" className="h-10 object-contain" />}
            </div>
            <div className="my-4 h-0.5 w-24" style={{ backgroundColor: kit.accentColorHex }} />
            <p className="text-xl font-bold" style={{ color: kit.primaryColorHex }}>Certificate of Merit</p>
            <p className="mt-1 text-lg font-bold" style={{ color: kit.accentColorHex }}>Ananya Mohanty</p>
            <p className="mt-4 text-[8px] text-slate-500">{kit.defaultFooterWording}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
