import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Info, LayoutDashboard, Palette, Upload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { DEFAULT_DASHBOARD_PREFERENCES } from '@/config/defaultPortalConfig';
import { uploadBrandingLogo } from '@/services/storage/storage.service';
import type {
  DashboardConfigSettings,
  DashboardSectionKey,
  DraftPortalConfiguration,
  NavigationItemConfig,
} from '@/types/domain';

interface BrandingNavigationTabProps {
  draft: DraftPortalConfiguration;
  onChangeDraft: (updater: (prev: DraftPortalConfiguration) => DraftPortalConfiguration, section: string) => void;
}

export const BrandingNavigationTab: React.FC<BrandingNavigationTabProps> = ({
  draft,
  onChangeDraft,
}) => {
  const { identity } = useAuth();
  const { branding, navigation } = draft;
  const sortedNav = [...navigation.items].sort((a, b) => a.sortOrder - b.sortOrder);
  const [logoUploadBusy, setLogoUploadBusy] = useState(false);
  const [logoUploadError, setLogoUploadError] = useState<string | null>(null);

  const handleLogoFileUpload = async (file: File | undefined) => {
    if (!file || !identity) return;
    setLogoUploadBusy(true);
    setLogoUploadError(null);
    try {
      const ref = await uploadBrandingLogo(draft.societyId || 'sampriti', identity.uid, file);
      onChangeDraft(
        (prev) => ({ ...prev, branding: { ...prev.branding, logoUrl: ref.url } }),
        'branding',
      );
    } catch (err) {
      setLogoUploadError(
        err instanceof Error
          ? `${err.message} You can still paste an external https:// or /logo.png image URL below.`
          : 'Logo upload failed. Use a safe https:// image URL below as fallback.',
      );
    } finally {
      setLogoUploadBusy(false);
    }
  };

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
      <div className="rounded-2xl border border-navy-200 bg-navy-50/70 p-4 flex items-start gap-3 text-xs text-navy-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-navy-700" />
        <p className="leading-relaxed">
          Customize how SAMPRITI appears in the portal sidebar and header. Click{' '}
          <strong>Preview Changes</strong> above to test colors, masthead text, and menu ordering
          in your own browser before clicking <strong>Publish Live</strong> for all members.
        </p>
      </div>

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
          <div className="sm:col-span-2 lg:col-span-2">
            <label className="font-semibold uppercase text-navy-800">
              Society Logo (Direct Upload or Image Link)
            </label>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              {branding.logoUrl ? (
                <img
                  src={branding.logoUrl}
                  alt="Society logo preview"
                  className="h-11 w-11 rounded-xl border border-beige-300 bg-white object-cover shrink-0"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-beige-300 bg-beige-50 text-slate-400 shrink-0">
                  <ImagePlus className="h-5 w-5" />
                </div>
              )}
              <label
                title={
                  STORAGE_UPLOADS_ENABLED
                    ? 'Upload logo to Firebase Storage'
                    : 'Binary upload disabled on Spark without provisioned Storage bucket'
                }
                className={`btn-secondary py-1.5 px-3 text-xs shrink-0 ${
                  STORAGE_UPLOADS_ENABLED ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                }`}
              >
                <Upload className="h-3.5 w-3.5" />
                {!STORAGE_UPLOADS_ENABLED ? 'Upload Unavailable (Use URL)' : logoUploadBusy ? 'Uploading...' : 'Upload Logo'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  disabled={logoUploadBusy || !STORAGE_UPLOADS_ENABLED}
                  onChange={(e) => void handleLogoFileUpload(e.target.files?.[0])}
                />
              </label>
              <input
                value={branding.logoUrl || ''}
                onChange={(e) =>
                  onChangeDraft(
                    (prev) => ({ ...prev, branding: { ...prev.branding, logoUrl: e.target.value } }),
                    'branding',
                  )
                }
                placeholder="Or paste safe URL (https://... or /logo.png)"
                className="input-field flex-1 min-w-[200px]"
              />
              {branding.logoUrl && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeDraft(
                      (prev) => ({ ...prev, branding: { ...prev.branding, logoUrl: '' } }),
                      'branding',
                    )
                  }
                  className="btn-ghost py-1.5 px-2.5 text-xs text-rose-700"
                >
                  Clear
                </button>
              )}
            </div>
            {logoUploadError && (
              <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1">
                {logoUploadError}
              </p>
            )}
          </div>
          <div>
            <label className="font-semibold uppercase text-navy-800">Browser Tab Icon (Favicon URL)</label>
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
                    item.moduleKey === 'my_work' ||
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

      {/* Dashboard & Member Workspace Preferences (No-Code Configuration) */}
      <div className="portal-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <LayoutDashboard className="h-5 w-5 text-navy-800" />
          <div>
            <h2 className="font-serif text-xl font-bold text-navy-900">
              Dashboard &amp; Member Workspace Layout
            </h2>
            <p className="text-xs text-slate-600">
              Configure section visibility, ordering, welcome message, operational timezone, deadline
              lookahead window, quick actions, and default My Work view without touching source code.
            </p>
          </div>
        </div>

        {(() => {
          const dashPrefs: DashboardConfigSettings = {
            ...DEFAULT_DASHBOARD_PREFERENCES,
            ...(draft.dashboardPreferences || {}),
            visibleSections: {
              ...DEFAULT_DASHBOARD_PREFERENCES.visibleSections,
              ...(draft.dashboardPreferences?.visibleSections || {}),
            },
            quickActions: {
              ...DEFAULT_DASHBOARD_PREFERENCES.quickActions,
              ...(draft.dashboardPreferences?.quickActions || {}),
            },
          };
          const updateDash = (updater: (cur: DashboardConfigSettings) => DashboardConfigSettings) => {
            onChangeDraft(
              (prev) => ({
                ...prev,
                dashboardPreferences: updater({
                  ...DEFAULT_DASHBOARD_PREFERENCES,
                  ...(prev.dashboardPreferences || {}),
                  visibleSections: {
                    ...DEFAULT_DASHBOARD_PREFERENCES.visibleSections,
                    ...(prev.dashboardPreferences?.visibleSections || {}),
                  },
                  quickActions: {
                    ...DEFAULT_DASHBOARD_PREFERENCES.quickActions,
                    ...(prev.dashboardPreferences?.quickActions || {}),
                  },
                }),
              }),
              'dashboardPreferences',
            );
          };
          const sectionLabels: Record<DashboardSectionKey, string> = {
            welcome: 'Personalized Welcome Banner',
            my_day: 'My Day (Prioritized Action Queue)',
            upcoming_schedule: 'Upcoming Schedule (Today / Tomorrow / 7d Calendar Widget)',
            stats: 'Personal Statistics Cards',
            my_projects: 'My Active Projects',
            quick_actions: 'Permission-Aware Quick Actions',
            announcements: 'Recent Society Announcements',
            society_overview: 'Society Overview & Analytics Tab',
          };
          const moveSection = (index: number, delta: -1 | 1) => {
            const target = index + delta;
            if (target < 0 || target >= dashPrefs.sectionOrder.length) return;
            const copy = [...dashPrefs.sectionOrder];
            const tmp = copy[index];
            copy[index] = copy[target];
            copy[target] = tmp;
            updateDash((cur) => ({ ...cur, sectionOrder: copy }));
          };

          return (
            <div className="space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="sm:col-span-2">
                  <label className="font-semibold uppercase text-navy-800">
                    Custom Welcome Subtitle (Optional)
                  </label>
                  <input
                    value={dashPrefs.welcomeMessage || ''}
                    onChange={(e) => updateDash((cur) => ({ ...cur, welcomeMessage: e.target.value }))}
                    placeholder="Optional society notice or daily focus note"
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">
                    Operational Timezone
                  </label>
                  <input
                    value={dashPrefs.operationalTimezone}
                    onChange={(e) =>
                      updateDash((cur) => ({ ...cur, operationalTimezone: e.target.value }))
                    }
                    placeholder="Asia/Kolkata"
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">
                    Default My Work Layout
                  </label>
                  <select
                    value={dashPrefs.defaultMyWorkLayout}
                    onChange={(e) =>
                      updateDash((cur) => ({
                        ...cur,
                        defaultMyWorkLayout: e.target.value === 'kanban' ? 'kanban' : 'list',
                      }))
                    }
                    className="input-field mt-1"
                  >
                    <option value="list">Comfortable List View</option>
                    <option value="kanban">Personal Kanban View</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">
                    Upcoming Deadline Window (Days)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={dashPrefs.upcomingDeadlineWindowDays}
                    onChange={(e) =>
                      updateDash((cur) => ({
                        ...cur,
                        upcomingDeadlineWindowDays: Number(e.target.value) || 7,
                      }))
                    }
                    className="input-field mt-1"
                  />
                </div>
                <div>
                  <label className="font-semibold uppercase text-navy-800">
                    Recent Announcements Shown
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={dashPrefs.recentAnnouncementCount}
                    onChange={(e) =>
                      updateDash((cur) => ({
                        ...cur,
                        recentAnnouncementCount: Number(e.target.value) || 4,
                      }))
                    }
                    className="input-field mt-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <p className="font-bold uppercase text-navy-800">Dashboard Section Visibility &amp; Order</p>
                  {dashPrefs.sectionOrder.map((key, idx) => (
                    <div
                      key={key}
                      className="flex items-center justify-between gap-3 rounded-xl border border-beige-200 bg-beige-50/70 px-3.5 py-2"
                    >
                      <label className="flex items-center gap-2 font-medium text-navy-900">
                        <input
                          type="checkbox"
                          checked={Boolean(dashPrefs.visibleSections[key])}
                          onChange={(e) =>
                            updateDash((cur) => ({
                              ...cur,
                              visibleSections: {
                                ...cur.visibleSections,
                                [key]: e.target.checked,
                              },
                            }))
                          }
                        />
                        <span>{sectionLabels[key]}</span>
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSection(idx, -1)}
                          aria-label={`Move ${sectionLabels[key]} up`}
                          className="rounded-lg border border-beige-300 bg-white p-1 text-navy-800 hover:bg-beige-100 disabled:opacity-40"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === dashPrefs.sectionOrder.length - 1}
                          onClick={() => moveSection(idx, 1)}
                          aria-label={`Move ${sectionLabels[key]} down`}
                          className="rounded-lg border border-beige-300 bg-white p-1 text-navy-800 hover:bg-beige-100 disabled:opacity-40"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="space-y-2">
                  <p className="font-bold uppercase text-navy-800">Quick Action Shortcut Groups</p>
                  {(
                    [
                      ['showMemberShortcuts', 'Regular Member Shortcuts (My Work, Submit, Projects, Events)'],
                      ['showReviewerShortcuts', 'Reviewer Shortcuts (Review Inbox, Pending & Follow-ups)'],
                      ['showLeaderShortcuts', 'Team Leader Shortcuts (Led Teams & Progress)'],
                      ['showCoordinatorShortcuts', 'Project Coordinator Shortcuts (Workspaces, Milestones, Updates)'],
                      ['showAdminShortcuts', 'Secretary & Super Admin Shortcuts (Studio, Governance, System Health)'],
                    ] as const
                  ).map(([field, label]) => (
                    <label
                      key={field}
                      className="flex items-center gap-2 rounded-xl border border-beige-200 bg-beige-50/70 px-3.5 py-2.5 text-navy-900"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(dashPrefs.quickActions[field])}
                        onChange={(e) =>
                          updateDash((cur) => ({
                            ...cur,
                            quickActions: {
                              ...cur.quickActions,
                              [field]: e.target.checked,
                            },
                          }))
                        }
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
