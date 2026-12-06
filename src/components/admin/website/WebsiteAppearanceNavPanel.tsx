import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Navigation, Palette, Plus, Save, Trash2 } from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import { WEBSITE_THEME_PRESETS, WEBSITE_TYPOGRAPHY_CHOICES } from '@/config/websiteEngine';
import type {
  MediaAsset,
  WebsiteDraftConfig,
  WebsiteNavItem,
  WebsitePage,
  WebsiteThemePresetId,
  WebsiteTypographyId,
} from '@/types/domain';

interface WebsiteAppearanceNavPanelProps {
  draftConfig: WebsiteDraftConfig | null;
  pages: WebsitePage[];
  mediaAssets: MediaAsset[];
  canEditContent: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

export const WebsiteAppearanceNavPanel: React.FC<WebsiteAppearanceNavPanelProps> = ({
  draftConfig,
  pages,
  mediaAssets,
  canEditContent,
  busy,
  runAction,
}) => {
  const [localDraft, setLocalDraft] = useState<WebsiteDraftConfig | null>(draftConfig);
  const [loadedRevision, setLoadedRevision] = useState<number | null>(draftConfig?.draftRevision || null);

  useEffect(() => {
    if (draftConfig && (!localDraft || draftConfig.draftRevision !== loadedRevision)) {
      setLocalDraft(draftConfig);
      setLoadedRevision(draftConfig.draftRevision);
    }
  }, [draftConfig, loadedRevision, localDraft]);

  if (!localDraft) {
    return <p className="text-xs text-slate-500">Initialize the Website Workspace from Overview first.</p>;
  }

  const activePages = pages.filter((p) => p.status !== 'archived');
  const usableMedia = mediaAssets.filter((m) => m.status !== 'archived' && m.assetType !== 'publication_pdf');

  const applyPreset = (presetId: WebsiteThemePresetId) => {
    const preset = WEBSITE_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setLocalDraft({
      ...localDraft,
      appearance: {
        ...localDraft.appearance,
        themePreset: preset.id,
        primaryColor: preset.primaryColor,
        secondaryColor: preset.secondaryColor,
        accentColor: preset.accentColor,
      },
    });
  };

  const moveNav = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= localDraft.navigation.length) return;
    const copy = [...localDraft.navigation];
    const [picked] = copy.splice(idx, 1);
    copy.splice(target, 0, picked);
    setLocalDraft({
      ...localDraft,
      navigation: copy.map((n, i) => ({ ...n, sortOrder: i + 1 })),
    });
  };

  const handleSave = () => {
    void runAction(async () => {
      const res = await backendApi.saveWebsiteDraftConfig({
        draft: localDraft,
        expectedDraftRevision: loadedRevision,
        dirtySection: 'appearance_navigation',
      });
      setLoadedRevision(res.draftRevision);
      return `Saved Website Appearance & Navigation draft (rev ${res.draftRevision}).`;
    });
  };

  return (
    <div className="space-y-6 text-xs">
      {/* Branding & Theme */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
          <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
            <Palette className="h-4 w-4" /> Website Branding, Palette &amp; Typography
          </h3>
          {canEditContent && (
            <button type="button" disabled={busy} onClick={handleSave} className="btn-primary py-1.5 px-4 text-xs">
              <Save className="h-3.5 w-3.5" /> Save Appearance Draft
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Website Title</label>
            <input
              value={localDraft.appearance.siteTitle}
              onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, siteTitle: e.target.value } })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Subtitle / Tagline</label>
            <input
              value={localDraft.appearance.tagline}
              onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, tagline: e.target.value } })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Theme Preset</label>
            <select
              value={localDraft.appearance.themePreset}
              onChange={(e) => applyPreset(e.target.value as WebsiteThemePresetId)}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            >
              {WEBSITE_THEME_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Typography Pairing</label>
            <select
              value={localDraft.appearance.typography}
              onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, typography: e.target.value as WebsiteTypographyId } })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            >
              {WEBSITE_TYPOGRAPHY_CHOICES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>

          <div className="sm:col-span-2 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Primary Color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={localDraft.appearance.primaryColor} onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, primaryColor: e.target.value } })} className="h-8 w-10 rounded" />
                <input value={localDraft.appearance.primaryColor} onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, primaryColor: e.target.value } })} className="flex-1 rounded-xl border border-beige-300 px-2.5 py-1.5 font-mono" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Surface / Cream Color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={localDraft.appearance.secondaryColor} onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, secondaryColor: e.target.value } })} className="h-8 w-10 rounded" />
                <input value={localDraft.appearance.secondaryColor} onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, secondaryColor: e.target.value } })} className="flex-1 rounded-xl border border-beige-300 px-2.5 py-1.5 font-mono" />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">Accent Color</label>
              <div className="flex items-center gap-2">
                <input type="color" value={localDraft.appearance.accentColor} onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, accentColor: e.target.value } })} className="h-8 w-10 rounded" />
                <input value={localDraft.appearance.accentColor} onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, accentColor: e.target.value } })} className="flex-1 rounded-xl border border-beige-300 px-2.5 py-1.5 font-mono" />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Website Logo (Media Library)</label>
            <select
              value={localDraft.appearance.logoAssetId || ''}
              onChange={(e) => {
                const chosen = usableMedia.find((m) => m.id === e.target.value);
                setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, logoAssetId: e.target.value, logoUrl: chosen?.url || '' } });
              }}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            >
              <option value="">Institutional Monogram Badge</option>
              {usableMedia.map((m) => <option key={m.id} value={m.id}>{m.title} ({m.status})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Contact Email (Public)</label>
            <input
              value={localDraft.appearance.contactInfo.email}
              onChange={(e) => setLocalDraft({
                ...localDraft,
                appearance: {
                  ...localDraft.appearance,
                  contactInfo: { ...localDraft.appearance.contactInfo, email: e.target.value },
                },
              })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-700 mb-1">Footer Institutional Summary</label>
            <input
              value={localDraft.appearance.footerSummary}
              onChange={(e) => setLocalDraft({ ...localDraft, appearance: { ...localDraft.appearance, footerSummary: e.target.value } })}
              className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
            />
          </div>
        </div>
      </div>

      {/* Navigation Menu Builder (Bounded Depth-1 Dropdowns) */}
      <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
              <Navigation className="h-4 w-4" /> Navigation Menu &amp; Dropdowns ({localDraft.navigation.length}/10)
            </h3>
            <p className="text-[11px] text-slate-500">Archived pages are automatically excluded from valid internal targets.</p>
          </div>
          {canEditContent && localDraft.navigation.length < 10 && (
            <button
              type="button"
              onClick={() => {
                const firstPage = activePages[0];
                const newItem: WebsiteNavItem = {
                  id: `nav_${Date.now().toString(36)}`,
                  label: 'New Link',
                  linkType: 'internal_page',
                  pageId: firstPage?.id,
                  slug: firstPage?.slug || 'home',
                  visible: true,
                  sortOrder: localDraft.navigation.length + 1,
                  children: [],
                };
                setLocalDraft({ ...localDraft, navigation: [...localDraft.navigation, newItem] });
              }}
              className="btn-secondary py-1.5 px-3 text-xs"
            >
              <Plus className="h-3.5 w-3.5" /> Add Menu Item
            </button>
          )}
        </div>

        <div className="space-y-3">
          {localDraft.navigation.map((nav, idx) => (
            <div key={nav.id} className="rounded-xl border border-beige-300 bg-beige-50/50 p-3 space-y-2.5">
              <div className="grid gap-2 sm:grid-cols-12 items-center">
                <input
                  value={nav.label}
                  onChange={(e) =>
                    setLocalDraft({
                      ...localDraft,
                      navigation: localDraft.navigation.map((n, i) => i === idx ? { ...n, label: e.target.value } : n),
                    })
                  }
                  className="sm:col-span-3 rounded-lg border border-beige-300 bg-white px-2.5 py-1.5 font-semibold"
                />
                <select
                  value={nav.linkType}
                  onChange={(e) =>
                    setLocalDraft({
                      ...localDraft,
                      navigation: localDraft.navigation.map((n, i) => i === idx ? { ...n, linkType: e.target.value as 'internal_page' | 'external_url' } : n),
                    })
                  }
                  className="sm:col-span-3 rounded-lg border border-beige-300 bg-white px-2.5 py-1.5"
                >
                  <option value="internal_page">Website Page</option>
                  <option value="external_url">External HTTPS Link</option>
                </select>
                {nav.linkType === 'internal_page' ? (
                  <select
                    value={nav.pageId || ''}
                    onChange={(e) => {
                      const chosen = activePages.find((p) => p.id === e.target.value);
                      setLocalDraft({
                        ...localDraft,
                        navigation: localDraft.navigation.map((n, i) => i === idx ? { ...n, pageId: chosen?.id, slug: chosen?.slug } : n),
                      });
                    }}
                    className="sm:col-span-3 rounded-lg border border-beige-300 bg-white px-2.5 py-1.5"
                  >
                    {activePages.map((p) => <option key={p.id} value={p.id}>{p.title} (/{p.slug})</option>)}
                  </select>
                ) : (
                  <input
                    value={nav.url || ''}
                    placeholder="https://..."
                    onChange={(e) =>
                      setLocalDraft({
                        ...localDraft,
                        navigation: localDraft.navigation.map((n, i) => i === idx ? { ...n, url: e.target.value } : n),
                      })
                    }
                    className="sm:col-span-3 rounded-lg border border-beige-300 bg-white px-2.5 py-1.5"
                  />
                )}
                <div className="sm:col-span-3 flex items-center justify-end gap-1.5">
                  <label className="text-[11px] flex items-center gap-1 mr-1">
                    <input
                      type="checkbox"
                      checked={nav.visible}
                      onChange={(e) =>
                        setLocalDraft({
                          ...localDraft,
                          navigation: localDraft.navigation.map((n, i) => i === idx ? { ...n, visible: e.target.checked } : n),
                        })
                      }
                    /> Visible
                  </label>
                  <button type="button" disabled={idx === 0} onClick={() => moveNav(idx, -1)} className="rounded p-1 hover:bg-white disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" disabled={idx === localDraft.navigation.length - 1} onClick={() => moveNav(idx, 1)} className="rounded p-1 hover:bg-white disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
                  <button
                    type="button"
                    onClick={() =>
                      setLocalDraft({
                        ...localDraft,
                        navigation: localDraft.navigation.filter((_, i) => i !== idx),
                      })
                    }
                    className="rounded p-1 text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
