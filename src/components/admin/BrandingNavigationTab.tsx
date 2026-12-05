import React from 'react';
import { ArrowDown, ArrowUp, Palette } from 'lucide-react';
import type { DraftPortalConfiguration, NavigationItemConfig } from '@/types/domain';

interface BrandingNavigationTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration, section: string) => void;
}

export const BrandingNavigationTab: React.FC<BrandingNavigationTabProps> = ({
  draft,
  onChangeDraft,
}) => {
  const { branding, navigation } = draft;
  const sortedNav = [...navigation.items].sort((a, b) => a.sortOrder - b.sortOrder);

  const moveNav = (index: number, delta: -1 | 1) => {
    const swapIdx = index + delta;
    if (swapIdx < 0 || swapIdx >= sortedNav.length) return;
    const copy = [...sortedNav];
    const tmp = copy[index];
    copy[index] = copy[swapIdx];
    copy[swapIdx] = tmp;
    const reindexed: NavigationItemConfig[] = copy.map((item, i) => ({
      ...item,
      sortOrder: i + 1,
    }));
    onChangeDraft(
      (prev) => ({ ...prev, navigation: { items: reindexed } }),
      'navigation',
    );
  };

  return (
    <div className="space-y-6">
      <div className="portal-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Palette className="h-5 w-5 text-navy-800" />
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Society Identity, Logos &amp; Theme
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-semibold uppercase text-navy-800">Full Society Name</label>
            <input
              value={branding.societyName}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, branding: { ...prev.branding, societyName: e.target.value } }),
                  'branding',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Masthead Short Name</label>
            <input
              value={branding.shortName}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, branding: { ...prev.branding, shortName: e.target.value } }),
                  'branding',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Sidebar Subtitle</label>
            <input
              value={branding.subtitle}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, branding: { ...prev.branding, subtitle: e.target.value } }),
                  'branding',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="font-semibold uppercase text-navy-800">Institution Name</label>
            <input
              value={branding.institutionName}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({
                    ...prev,
                    branding: { ...prev.branding, institutionName: e.target.value },
                  }),
                  'branding',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Public Website URL</label>
            <input
              type="url"
              value={branding.websiteUrl}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, branding: { ...prev.branding, websiteUrl: e.target.value } }),
                  'branding',
                )
              }
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Official Logo URL</label>
            <input
              value={branding.logoUrl || ''}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, branding: { ...prev.branding, logoUrl: e.target.value } }),
                  'branding',
                )
              }
              placeholder="https://... or /logo.png"
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Browser Favicon URL</label>
            <input
              value={branding.faviconUrl || ''}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, branding: { ...prev.branding, faviconUrl: e.target.value } }),
                  'branding',
                )
              }
              placeholder="https://... or /favicon.ico"
              className="input-field mt-1"
            />
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Contact Email</label>
            <input
              type="email"
              value={branding.contactEmail}
              onChange={(e) =>
                onChangeDraft(
                  (prev) => ({ ...prev, branding: { ...prev.branding, contactEmail: e.target.value } }),
                  'branding',
                )
              }
              placeholder="journal@sjmch.edu"
              className="input-field mt-1"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-beige-200 pt-4 text-xs">
          <div>
            <label className="font-semibold uppercase text-navy-800">Primary Color</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                aria-label="Primary theme color picker"
                value={branding.theme.primaryColor}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        theme: { ...prev.branding.theme, primaryColor: e.target.value },
                      },
                    }),
                    'branding',
                  )
                }
                className="h-9 w-12 rounded border border-beige-300 cursor-pointer"
              />
              <input
                value={branding.theme.primaryColor}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        theme: { ...prev.branding.theme, primaryColor: e.target.value },
                      },
                    }),
                    'branding',
                  )
                }
                className="input-field font-mono"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Accent Color</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                aria-label="Accent theme color picker"
                value={branding.theme.accentColor}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        theme: { ...prev.branding.theme, accentColor: e.target.value },
                      },
                    }),
                    'branding',
                  )
                }
                className="h-9 w-12 rounded border border-beige-300 cursor-pointer"
              />
              <input
                value={branding.theme.accentColor}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        theme: { ...prev.branding.theme, accentColor: e.target.value },
                      },
                    }),
                    'branding',
                  )
                }
                className="input-field font-mono"
              />
            </div>
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Surface Background</label>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                aria-label="Surface background color picker"
                value={branding.theme.surfaceColor}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        theme: { ...prev.branding.theme, surfaceColor: e.target.value },
                      },
                    }),
                    'branding',
                  )
                }
                className="h-9 w-12 rounded border border-beige-300 cursor-pointer"
              />
              <input
                value={branding.theme.surfaceColor}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({
                      ...prev,
                      branding: {
                        ...prev.branding,
                        theme: { ...prev.branding.theme, surfaceColor: e.target.value },
                      },
                    }),
                    'branding',
                  )
                }
                className="input-field font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="portal-card p-6 space-y-4">
        <div>
          <h2 className="font-serif text-xl font-bold text-navy-900">
            Navigation Labels, Ordering &amp; Module Visibility
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Customize sidebar labels and presentation order. Navigation visibility affects UI
            layout only—security rules independently enforce authorization on every route and collection.
          </p>
        </div>

        <div className="space-y-2">
          {sortedNav.map((item, idx) => (
            <div
              key={item.moduleKey}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50/70 px-4 py-2.5 text-xs"
            >
              <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                <span className="font-mono text-[11px] text-slate-500 w-24">{item.moduleKey}</span>
                <input
                  value={item.label}
                  onChange={(e) =>
                    onChangeDraft(
                      (prev) => ({
                        ...prev,
                        navigation: {
                          items: prev.navigation.items.map((x) =>
                            x.moduleKey === item.moduleKey ? { ...x, label: e.target.value } : x,
                          ),
                        },
                      }),
                      'navigation',
                    )
                  }
                  className="input-field py-1 max-w-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {(() => {
                  const isEssential =
                    item.moduleKey === 'admin' ||
                    item.moduleKey === 'dashboard' ||
                    item.moduleKey === 'members';
                  return (
                    <label
                      className="inline-flex items-center gap-1.5 font-semibold text-navy-800"
                      title={
                        isEssential
                          ? 'Essential recovery & governance modules remain locked visible'
                          : 'Toggle module visibility in sidebar'
                      }
                    >
                      <input
                        type="checkbox"
                        aria-label={`Show ${item.label} in navigation`}
                        disabled={isEssential}
                        checked={isEssential ? true : item.visible}
                        onChange={(e) =>
                          onChangeDraft(
                            (prev) => ({
                              ...prev,
                              navigation: {
                                items: prev.navigation.items.map((x) =>
                                  x.moduleKey === item.moduleKey
                                    ? { ...x, visible: e.target.checked }
                                    : x,
                                ),
                              },
                            }),
                            'navigation',
                          )
                        }
                      />
                      {isEssential ? 'Locked Visible' : 'Visible'}
                    </label>
                  );
                })()}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${item.label} up`}
                    disabled={idx === 0}
                    onClick={() => moveNav(idx, -1)}
                    className="rounded-lg border border-beige-300 bg-white p-1.5 text-navy-800 hover:bg-beige-100 disabled:opacity-40"
                    title="Move Up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${item.label} down`}
                    disabled={idx === sortedNav.length - 1}
                    onClick={() => moveNav(idx, 1)}
                    className="rounded-lg border border-beige-300 bg-white p-1.5 text-navy-800 hover:bg-beige-100 disabled:opacity-40"
                    title="Move Down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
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
