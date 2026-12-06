import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  FilePlus,
  History,
  Home,
  Layout,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { backendApi } from '@/services/functions/backendApi';
import {
  CMS_COMPONENT_CATALOG,
  WEBSITE_PAGE_TEMPLATES,
  buildSectionsFromTemplate,
  createSectionBlockFromCatalog,
} from '@/config/websiteTemplates';
import { sanitizeWebsiteSlug } from '@/config/websiteEngine';
import { WebsitePreviewRenderer, type ViewportSize } from '@/components/website/WebsitePreviewRenderer';
import type {
  CmsBlockType,
  CmsSectionAppearance,
  CmsSectionBlock,
  EditorialBoard,
  MediaAsset,
  PublicAchievementProjection,
  PublicAnnouncementProjection,
  PublicCompetitionResultProjection,
  PublicEventProjection,
  SocietyPublication,
  WebsiteDraftConfig,
  WebsitePage,
  WebsitePageTemplateId,
  WebsitePageVersion,
} from '@/types/domain';

interface WebsitePagesBuilderPanelProps {
  pages: WebsitePage[];
  pageVersions: WebsitePageVersion[];
  draftConfig: WebsiteDraftConfig | null;
  mediaAssets: MediaAsset[];
  publications: SocietyPublication[];
  boards: EditorialBoard[];
  publicEvents: PublicEventProjection[];
  publicAnnouncements: PublicAnnouncementProjection[];
  publicAchievements: PublicAchievementProjection[];
  publicResults: PublicCompetitionResultProjection[];
  canManagePages: boolean;
  busy: boolean;
  runAction: (fn: () => Promise<string>) => Promise<void>;
}

export const WebsitePagesBuilderPanel: React.FC<WebsitePagesBuilderPanelProps> = ({
  pages,
  pageVersions,
  draftConfig,
  mediaAssets,
  publications,
  boards,
  publicEvents,
  publicAnnouncements,
  publicAchievements,
  publicResults,
  canManagePages,
  busy,
  runAction,
}) => {
  const activePages = useMemo(() => pages.filter((p) => p.status !== 'archived'), [pages]);
  const [selectedPageId, setSelectedPageId] = useState<string>(() => activePages[0]?.id || '');

  const currentPage = useMemo(
    () => pages.find((p) => p.id === selectedPageId) || activePages[0] || null,
    [pages, activePages, selectedPageId],
  );

  // Editable form state synced when user selects a page
  const [editId, setEditId] = useState<string | undefined>(currentPage?.id);
  const [title, setTitle] = useState(currentPage?.title || 'Home');
  const [slug, setSlug] = useState(currentPage?.slug || 'home');
  const [templateId, setTemplateId] = useState<WebsitePageTemplateId>(currentPage?.templateId || 'homepage');
  const [isHomepage, setIsHomepage] = useState(Boolean(currentPage?.isHomepage));
  const [showInNav, setShowInNav] = useState(currentPage?.showInNav ?? true);
  const [navOrder, setNavOrder] = useState(currentPage?.navOrder || 1);
  const [seoTitle, setSeoTitle] = useState(currentPage?.seo?.metaTitle || '');
  const [seoDesc, setSeoDesc] = useState(currentPage?.seo?.metaDescription || '');
  const [noIndex, setNoIndex] = useState(Boolean(currentPage?.seo?.noIndex));
  const [sections, setSections] = useState<CmsSectionBlock[]>(currentPage?.draftSections || []);
  const [selectedSectionId, setSelectedSectionId] = useState<string>(
    currentPage?.draftSections?.[0]?.id || '',
  );
  const [blockToAdd, setBlockToAdd] = useState<CmsBlockType>('rich_text');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [showInlinePreview, setShowInlinePreview] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<ViewportSize>('desktop');

  const loadPage = (p: WebsitePage, duplicate = false) => {
    setEditId(duplicate ? undefined : p.id);
    setTitle(duplicate ? `${p.title} Copy` : p.title);
    setSlug(duplicate ? `${p.slug}-copy` : p.slug);
    setTemplateId(p.templateId);
    setIsHomepage(duplicate ? false : p.isHomepage);
    setShowInNav(p.showInNav);
    setNavOrder(duplicate ? activePages.length + 1 : p.navOrder);
    setSeoTitle(p.seo?.metaTitle || '');
    setSeoDesc(p.seo?.metaDescription || '');
    setNoIndex(Boolean(p.seo?.noIndex));
    const cloned = structuredClone(p.draftSections || []);
    setSections(cloned);
    setSelectedSectionId(cloned[0]?.id || '');
    if (!duplicate) setSelectedPageId(p.id);
  };

  const startNewFromTemplate = (tplId: WebsitePageTemplateId) => {
    const spec = WEBSITE_PAGE_TEMPLATES.find((t) => t.id === tplId) || WEBSITE_PAGE_TEMPLATES[8];
    const uniqueSuffix = Date.now().toString(36).slice(-3);
    const nextSlug = activePages.some((p) => p.slug === spec.defaultSlug)
      ? `${spec.defaultSlug}-${uniqueSuffix}`
      : spec.defaultSlug;
    setEditId(undefined);
    setTitle(spec.defaultTitle);
    setSlug(nextSlug);
    setTemplateId(spec.id);
    setIsHomepage(false);
    setShowInNav(true);
    setNavOrder(activePages.length + 1);
    setSeoTitle(`${spec.defaultTitle} — SAMPRITI`);
    setSeoDesc(spec.description);
    setNoIndex(false);
    const secs = buildSectionsFromTemplate(tplId);
    setSections(secs);
    setSelectedSectionId(secs[0]?.id || '');
  };

  const selectedSection = sections.find((s) => s.id === selectedSectionId) || sections[0] || null;
  const publishedMedia = useMemo(
    () => mediaAssets.filter((m) => m.status !== 'archived'),
    [mediaAssets],
  );

  const moveSection = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [picked] = copy.splice(idx, 1);
    copy.splice(target, 0, picked);
    setSections(copy.map((s, i) => ({ ...s, sortOrder: i + 1 })));
  };

  const updateSelectedSection = (updater: (sec: CmsSectionBlock) => CmsSectionBlock) => {
    if (!selectedSection) return;
    setSections((prev) => prev.map((s) => (s.id === selectedSection.id ? updater(s) : s)));
  };

  const pageHistory = useMemo(
    () => (editId ? pageVersions.filter((v) => v.pageId === editId) : []),
    [pageVersions, editId],
  );

  // Temporary synthetic page object for inline WYSIWYG draft preview
  const livePreviewPages: WebsitePage[] = useMemo(() => {
    const draftPage: WebsitePage = {
      id: editId || 'preview_temp',
      title,
      slug,
      templateId,
      isHomepage,
      status: 'draft',
      showInNav,
      navOrder,
      seo: { metaTitle: seoTitle, metaDescription: seoDesc, noIndex },
      draftSections: sections,
      latestPublishedVersionNumber: currentPage?.latestPublishedVersionNumber || 0,
      draftRevision: (currentPage?.draftRevision || 0) + 1,
      createdByUid: 'preview',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const others = activePages.filter((p) => p.id !== editId);
    return [draftPage, ...others];
  }, [editId, title, slug, templateId, isHomepage, showInNav, navOrder, seoTitle, seoDesc, noIndex, sections, currentPage, activePages]);

  return (
    <div className="space-y-5">
      {/* Create Page from Template Bar */}
      <div className="rounded-2xl border border-beige-300 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif text-base font-bold text-navy-900">
              Page Builder &amp; Reusable Templates
            </h3>
            <p className="text-xs text-slate-600">
              Create structured website pages from 9 pre-validated SAMPRITI layouts, customize sections safely, and preview desktop/tablet/mobile responsiveness.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowInlinePreview((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-navy-300 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy-900"
          >
            <Eye className="h-3.5 w-3.5" />
            {showInlinePreview ? 'Hide Inline Layout Preview' : 'Inline Visual Preview'}
          </button>
        </div>

        {canManagePages && (
          <div className="flex flex-wrap gap-1.5">
            {WEBSITE_PAGE_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => startNewFromTemplate(tpl.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-beige-300 bg-beige-50 px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-beige-100"
              >
                <FilePlus className="h-3 w-3" /> {tpl.name}
              </button>
            ))}
          </div>
        )}
      </div>

      {showInlinePreview && (
        <WebsitePreviewRenderer
          mode="draft"
          viewport={previewViewport}
          onViewportChange={setPreviewViewport}
          draftConfig={draftConfig}
          publishedManifest={null}
          latestRelease={null}
          pages={livePreviewPages}
          publications={publications}
          boards={boards}
          mediaAssets={mediaAssets}
          publicEvents={publicEvents}
          publicAnnouncements={publicAnnouncements}
          publicAchievements={publicAchievements}
          publicResults={publicResults}
          initialSlug={slug}
        />
      )}

      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left Column: Page List & Section Stack */}
        <div className="xl:col-span-4 space-y-4">
          <div className="rounded-2xl border border-beige-300 bg-white p-4 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-navy-800">
              Website Pages ({activePages.length})
            </p>
            {activePages.map((p) => (
              <div
                key={p.id}
                className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                  editId === p.id ? 'border-navy-900 bg-navy-50/70' : 'border-beige-200 bg-beige-50/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => loadPage(p, false)}
                  className="text-left min-w-0 flex-1"
                >
                  <p className="text-xs font-bold text-navy-900 truncate flex items-center gap-1">
                    {p.isHomepage && <Home className="h-3 w-3 text-amber-700 shrink-0" />}
                    {p.title}
                  </p>
                  <p className="text-[10px] text-slate-500">
                    /{p.slug} • {p.status} • {p.draftSections.length} sections
                  </p>
                </button>
                {canManagePages && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title="Duplicate page"
                      onClick={() => loadPage(p, true)}
                      className="rounded p-1 text-slate-600 hover:bg-white"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    {!p.isHomepage && draftConfig?.homepagePageId !== p.id && (
                      <button
                        type="button"
                        title="Archive page"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.archiveWebsitePage({ pageId: p.id });
                            return `Archived page "${p.title}".`;
                          })
                        }
                        className="rounded p-1 text-rose-700 hover:bg-rose-50"
                      >
                        <Archive className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Section Stack with Drag & Accessible Reordering */}
          <div className="rounded-2xl border border-beige-300 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-navy-800">
                Page Sections ({sections.length})
              </p>
            </div>
            <div className="flex gap-1.5">
              <select
                value={blockToAdd}
                onChange={(e) => setBlockToAdd(e.target.value as CmsBlockType)}
                className="flex-1 rounded-xl border border-beige-300 px-2.5 py-1.5 text-xs"
              >
                {CMS_COMPONENT_CATALOG.map((comp) => (
                  <option key={comp.type} value={comp.type}>
                    {comp.label} ({comp.category})
                  </option>
                ))}
              </select>
              {canManagePages && (
                <button
                  type="button"
                  onClick={() => {
                    const nextSec = createSectionBlockFromCatalog(blockToAdd, sections.length + 1);
                    setSections([...sections, nextSec]);
                    setSelectedSectionId(nextSec.id);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-navy-900 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              )}
            </div>

            <div className="space-y-2">
              {sections.map((sec, idx) => (
                <div
                  key={sec.id}
                  draggable={canManagePages}
                  onDragStart={() => setDragIdx(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIdx === null || dragIdx === idx) return;
                    const copy = [...sections];
                    const [picked] = copy.splice(dragIdx, 1);
                    copy.splice(idx, 0, picked);
                    setSections(copy.map((x, i) => ({ ...x, sortOrder: i + 1 })));
                    setDragIdx(null);
                  }}
                  className={`rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
                    selectedSection?.id === sec.id ? 'border-navy-900 bg-navy-50/70' : 'border-beige-200 bg-beige-50/40'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSectionId(sec.id)}
                    className="text-left min-w-0 flex-1"
                  >
                    <p className={`text-xs font-bold truncate ${sec.visible ? 'text-navy-900' : 'text-slate-400 line-through'}`}>
                      {idx + 1}. {sec.heading || sec.type}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {CMS_COMPONENT_CATALOG.find((c) => c.type === sec.type)?.label || sec.type}
                    </p>
                  </button>
                  {canManagePages && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        aria-label="Move section up"
                        disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        className="rounded p-1 text-slate-600 hover:bg-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Move section down"
                        disabled={idx === sections.length - 1}
                        onClick={() => moveSection(idx, 1)}
                        className="rounded p-1 text-slate-600 hover:bg-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={sec.visible ? 'Hide section' : 'Show section'}
                        onClick={() =>
                          setSections((prev) =>
                            prev.map((x) => (x.id === sec.id ? { ...x, visible: !x.visible } : x)),
                          )
                        }
                        className="rounded p-1 text-slate-600 hover:bg-white"
                      >
                        {sec.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-amber-700" />}
                      </button>
                      <button
                        type="button"
                        aria-label="Remove section"
                        onClick={() => setSections((prev) => prev.filter((x) => x.id !== sec.id))}
                        className="rounded p-1 text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Page Details & Schema-Safe Section Inspector */}
        <div className="xl:col-span-8 space-y-5">
          <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
              <div>
                <h4 className="font-serif text-base font-bold text-navy-900 flex items-center gap-1.5">
                  <Layout className="h-4 w-4" /> Page Details &amp; SEO
                </h4>
                <p className="text-[11px] text-slate-500">
                  Saving updates the Page Draft only. Public visitors see changes after an authorized Release is published.
                </p>
              </div>
              {canManagePages && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(async () => {
                      const res = await backendApi.saveWebsitePageDraft({
                        pageId: editId,
                        title,
                        slug,
                        templateId,
                        isHomepage,
                        showInNav,
                        navOrder,
                        seo: {
                          metaTitle: seoTitle,
                          metaDescription: seoDesc,
                          canonicalPath: isHomepage ? '/' : `/${sanitizeWebsiteSlug(slug || title)}`,
                          noIndex,
                        },
                        draftSections: sections,
                      });
                      setEditId(res.pageId);
                      setSelectedPageId(res.pageId);
                      return `Saved page draft "${title}" (/${res.slug}).`;
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-navy-900 px-4 py-2 text-xs font-semibold text-white hover:bg-navy-800"
                >
                  <Save className="h-3.5 w-3.5" /> Save Page Draft
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Page Title</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">URL Slug</label>
                <input
                  value={slug}
                  onChange={(e) => setSlug(sanitizeWebsiteSlug(e.target.value))}
                  className="w-full rounded-xl border border-beige-300 px-3 py-1.5 font-mono"
                />
              </div>
              <div className="flex flex-col justify-end gap-1.5">
                <label className="inline-flex items-center gap-1.5 font-semibold text-navy-900">
                  <input type="checkbox" checked={isHomepage} onChange={(e) => setIsHomepage(e.target.checked)} />
                  Set as Website Homepage
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-700">
                  <input type="checkbox" checked={noIndex} onChange={(e) => setNoIndex(e.target.checked)} />
                  Hide from Search Indexing (noindex)
                </label>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">SEO Meta Title</label>
                <input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">SEO Description</label>
                <input value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} className="w-full rounded-xl border border-beige-300 px-3 py-1.5" />
              </div>
            </div>
          </div>

          {/* Selected Component Block Editor */}
          {selectedSection && (
            <div className="rounded-2xl border border-beige-300 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-beige-200 pb-3">
                <div>
                  <h4 className="font-serif text-base font-bold text-navy-900">
                    Section Editor: {CMS_COMPONENT_CATALOG.find((c) => c.type === selectedSection.type)?.label || selectedSection.type}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {CMS_COMPONENT_CATALOG.find((c) => c.type === selectedSection.type)?.description}
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Section Heading</label>
                  <input
                    value={selectedSection.heading || ''}
                    onChange={(e) => updateSelectedSection((s) => ({ ...s, heading: e.target.value }))}
                    className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Subheading (Optional)</label>
                  <input
                    value={selectedSection.subheading || ''}
                    onChange={(e) => updateSelectedSection((s) => ({ ...s, subheading: e.target.value }))}
                    className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
                  />
                </div>

                {/* Safe Appearance Controls */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">Background Tone</label>
                  <select
                    value={selectedSection.appearance.tone}
                    onChange={(e) =>
                      updateSelectedSection((s) => ({
                        ...s,
                        appearance: { ...s.appearance, tone: e.target.value as CmsSectionAppearance['tone'] },
                      }))
                    }
                    className="w-full rounded-xl border border-beige-300 px-3 py-1.5"
                  >
                    <option value="default">Default Clean White</option>
                    <option value="beige">Institutional Cream</option>
                    <option value="navy">Primary Navy Band</option>
                    <option value="highlight">Warm Highlight</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Alignment</label>
                    <select
                      value={selectedSection.appearance.alignment}
                      onChange={(e) =>
                        updateSelectedSection((s) => ({
                          ...s,
                          appearance: { ...s.appearance, alignment: e.target.value as 'left' | 'center' },
                        }))
                      }
                      className="w-full rounded-xl border border-beige-300 px-2 py-1.5"
                    >
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Spacing</label>
                    <select
                      value={selectedSection.appearance.spacing}
                      onChange={(e) =>
                        updateSelectedSection((s) => ({
                          ...s,
                          appearance: { ...s.appearance, spacing: e.target.value as CmsSectionAppearance['spacing'] },
                        }))
                      }
                      className="w-full rounded-xl border border-beige-300 px-2 py-1.5"
                    >
                      <option value="compact">Compact</option>
                      <option value="normal">Standard</option>
                      <option value="spacious">Spacious</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Schema-Typed Settings Fields */}
              <div className="rounded-xl border border-beige-200 bg-beige-50/60 p-4 space-y-3 text-xs">
                {typeof selectedSection.settings.body === 'string' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Body Copy (Plain Safe Text)</label>
                    <textarea
                      rows={3}
                      value={String(selectedSection.settings.body || '')}
                      onChange={(e) =>
                        updateSelectedSection((s) => ({
                          ...s,
                          settings: { ...s.settings, body: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-beige-300 bg-white px-3 py-1.5"
                    />
                  </div>
                )}

                {Array.isArray(selectedSection.settings.paragraphs) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Paragraphs (one paragraph per blank line)
                    </label>
                    <textarea
                      rows={4}
                      value={(selectedSection.settings.paragraphs as string[]).join('\n\n')}
                      onChange={(e) =>
                        updateSelectedSection((s) => ({
                          ...s,
                          settings: {
                            ...s.settings,
                            paragraphs: e.target.value.split(/\n{2,}/).map((x) => x.trim()).filter(Boolean),
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-beige-300 bg-white px-3 py-1.5"
                    />
                  </div>
                )}

                {typeof selectedSection.settings.customMessage === 'string' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Fallback Notice Message</label>
                    <input
                      value={String(selectedSection.settings.customMessage || '')}
                      onChange={(e) =>
                        updateSelectedSection((s) => ({
                          ...s,
                          settings: { ...s.settings, customMessage: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-beige-300 bg-white px-3 py-1.5"
                    />
                  </div>
                )}

                {('bannerAssetId' in selectedSection.settings || 'mediaAssetId' in selectedSection.settings) && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Select Media Library Asset
                    </label>
                    <select
                      value={String(selectedSection.settings.bannerAssetId || selectedSection.settings.mediaAssetId || '')}
                      onChange={(e) => {
                        const chosen = publishedMedia.find((m) => m.id === e.target.value);
                        const assetField = 'bannerAssetId' in selectedSection.settings ? 'bannerAssetId' : 'mediaAssetId';
                        const urlField = 'bannerUrl' in selectedSection.settings ? 'bannerUrl' : 'imageUrl';
                        updateSelectedSection((s) => ({
                          ...s,
                          settings: {
                            ...s.settings,
                            [assetField]: e.target.value,
                            [urlField]: chosen?.url || '',
                          },
                        }));
                      }}
                      className="w-full rounded-xl border border-beige-300 bg-white px-3 py-1.5"
                    >
                      <option value="">None / Use Layout Default</option>
                      {publishedMedia
                        .filter((m) => m.assetType !== 'publication_pdf' && m.assetType !== 'document')
                        .map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.title} ({m.status})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {typeof selectedSection.settings.maxItems === 'number' && (
                  <div className="sm:w-48">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">Maximum Items Shown</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={Number(selectedSection.settings.maxItems || 6)}
                      onChange={(e) =>
                        updateSelectedSection((s) => ({
                          ...s,
                          settings: { ...s.settings, maxItems: Number(e.target.value) },
                        }))
                      }
                      className="w-full rounded-xl border border-beige-300 bg-white px-3 py-1.5"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Page Version History */}
          {pageHistory.length > 0 && (
            <div className="rounded-2xl border border-beige-300 bg-white p-4 space-y-2.5">
              <p className="text-xs font-bold text-navy-900 flex items-center gap-1.5">
                <History className="h-3.5 w-3.5" /> Immutable Published Page History ({pageHistory.length})
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                {pageHistory.map((ver) => (
                  <div key={ver.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-beige-200 bg-beige-50 px-3 py-1.5">
                    <span>
                      <strong>v{ver.versionNumber}</strong> — {ver.changeSummary} ({ver.publishedByName})
                    </span>
                    {canManagePages && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            await backendApi.restorePageVersionToDraft({ versionId: ver.id });
                            return `Restored "${ver.pageTitle}" v${ver.versionNumber} into draft editor.`;
                          })
                        }
                        className="text-navy-800 font-semibold hover:underline"
                      >
                        Restore to Draft
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
