import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  Calendar,
  ChevronDown,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Mail,
  MapPin,
  Monitor,
  Smartphone,
  Tablet,
  Trophy,
} from 'lucide-react';
import {
  SUPPORTED_WEBSITE_SCHEMA_VERSION,
  WEBSITE_TYPOGRAPHY_CHOICES,
  isSafeCmsUrl,
} from '@/config/websiteEngine';
import type {
  CmsSectionBlock,
  EditorialBoard,
  MediaAsset,
  PublicAchievementProjection,
  PublicAnnouncementProjection,
  PublicCompetitionResultProjection,
  PublicEventProjection,
  SocietyPublication,
  WebsiteAppearanceSettings,
  WebsiteDraftConfig,
  WebsiteNavItem,
  WebsitePage,
  WebsitePublishedManifest,
  WebsiteRelease,
} from '@/types/domain';

export type PreviewMode = 'draft' | 'published';
export type ViewportSize = 'desktop' | 'tablet' | 'mobile';

interface WebsitePreviewRendererProps {
  mode: PreviewMode;
  onModeChange?: (mode: PreviewMode) => void;
  viewport: ViewportSize;
  onViewportChange?: (vp: ViewportSize) => void;
  draftConfig: WebsiteDraftConfig | null;
  publishedManifest: WebsitePublishedManifest | null;
  latestRelease: WebsiteRelease | null;
  pages: WebsitePage[];
  publications: SocietyPublication[];
  boards: EditorialBoard[];
  mediaAssets: MediaAsset[];
  publicEvents: PublicEventProjection[];
  publicAnnouncements: PublicAnnouncementProjection[];
  publicAchievements: PublicAchievementProjection[];
  publicResults: PublicCompetitionResultProjection[];
  initialSlug?: string;
  compactToolbar?: boolean;
  onExitPreview?: () => void;
}

export const WebsitePreviewRenderer: React.FC<WebsitePreviewRendererProps> = ({
  mode,
  onModeChange,
  viewport,
  onViewportChange,
  draftConfig,
  publishedManifest,
  latestRelease,
  pages,
  publications,
  boards,
  mediaAssets,
  publicEvents,
  publicAnnouncements,
  publicAchievements,
  publicResults,
  initialSlug,
  compactToolbar = false,
  onExitPreview,
}) => {
  const [activeSlug, setActiveSlug] = useState<string>(initialSlug || '');
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);
  const [carouselIdxMap, setCarouselIdxMap] = useState<Record<string, number>>({});
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  const assetById = useMemo(() => new Map(mediaAssets.map((a) => [a.id, a])), [mediaAssets]);

  const resolveMediaUrl = (assetId?: unknown, fallbackUrl?: unknown): string => {
    if (typeof assetId === 'string' && assetId.trim()) {
      const a = assetById.get(assetId.trim());
      if (a?.url && isSafeCmsUrl(a.url)) return a.url;
    }
    if (typeof fallbackUrl === 'string' && fallbackUrl.trim() && isSafeCmsUrl(fallbackUrl.trim())) {
      return fallbackUrl.trim();
    }
    return '';
  };

  // Resolve data strictly according to mode ('draft' vs 'published')
  const resolved = useMemo(() => {
    if (mode === 'published') {
      if (!latestRelease && !publishedManifest) {
        return null;
      }
      const appearance = latestRelease?.appearance || publishedManifest!.appearance;
      const navigation = (latestRelease?.navigation || publishedManifest!.navigation || []).filter(
        (n) => n.visible,
      );
      const releasePages = latestRelease?.pages || [];
      const homepage = releasePages.find((p) => p.isHomepage) || releasePages[0] || null;
      const current =
        releasePages.find((p) => p.slug === activeSlug) ||
        (initialSlug ? releasePages.find((p) => p.slug === initialSlug) : undefined) ||
        homepage;
      return {
        schemaVersion: latestRelease?.schemaVersion || publishedManifest!.schemaVersion,
        releaseNumber: latestRelease?.releaseNumber || publishedManifest!.currentReleaseNumber,
        appearance,
        navigation,
        pages: releasePages.map((p) => ({
          id: p.pageId,
          title: p.title,
          slug: p.slug,
          sections: p.sections,
          seo: p.seo,
        })),
        currentPage: current
          ? {
            id: current.pageId,
            title: current.title,
            slug: current.slug,
            sections: current.sections,
            seo: current.seo,
          }
          : null,
        hasUnpublishedChanges: Boolean(draftConfig && draftConfig.dirtySections.length > 0),
      };
    }

    const activeDraftPages = pages.filter((p) => p.status !== 'archived');
    const homepage =
      activeDraftPages.find((p) => p.id === draftConfig?.homepagePageId || p.isHomepage) ||
      activeDraftPages[0] ||
      null;
    const current =
      activeDraftPages.find((p) => p.slug === activeSlug) ||
      (initialSlug ? activeDraftPages.find((p) => p.slug === initialSlug) : undefined) ||
      homepage;

    return {
      schemaVersion: draftConfig?.schemaVersion || 1,
      releaseNumber: draftConfig?.baseReleaseNumber || 0,
      appearance: draftConfig?.appearance || null,
      navigation: (draftConfig?.navigation || []).filter((n) => n.visible),
      pages: activeDraftPages.map((p) => ({
        id: p.id,
        title: p.title,
        slug: p.slug,
        sections: p.draftSections,
        seo: p.seo,
      })),
      currentPage: current
        ? {
          id: current.id,
          title: current.title,
          slug: current.slug,
          sections: current.draftSections,
          seo: current.seo,
        }
        : null,
      hasUnpublishedChanges: Boolean(draftConfig && draftConfig.dirtySections.length > 0),
    };
  }, [mode, latestRelease, publishedManifest, draftConfig, pages, activeSlug, initialSlug]);

  const typoChoice =
    WEBSITE_TYPOGRAPHY_CHOICES.find((t) => t.id === resolved?.appearance?.typography) ||
    WEBSITE_TYPOGRAPHY_CHOICES[0];

  const viewportWidthClass =
    viewport === 'mobile'
      ? 'max-w-[390px] mx-auto shadow-2xl border-x border-beige-300'
      : viewport === 'tablet'
        ? 'max-w-[780px] mx-auto shadow-xl border-x border-beige-300'
        : 'w-full';

  const navigateInternal = (slug?: string, pageId?: string) => {
    if (slug) {
      setActiveSlug(slug);
      setOpenDropdownId(null);
      return;
    }
    if (pageId && resolved) {
      const target = resolved.pages.find((p) => p.id === pageId);
      if (target) setActiveSlug(target.slug);
    }
    setOpenDropdownId(null);
  };

  const renderSectionBlock = (section: CmsSectionBlock, appearance: WebsiteAppearanceSettings) => {
    if (!section.visible) return null;

    if (section.schemaVersion !== SUPPORTED_WEBSITE_SCHEMA_VERSION) {
      return (
        <div key={section.id} className="mx-auto max-w-4xl my-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900">
          <AlertTriangle className="inline h-4 w-4 mr-1.5" />
          <strong>Unsupported Component Schema (v{section.schemaVersion}):</strong> Block "{section.type}" cannot render cleanly in this renderer version.
        </div>
      );
    }

    const s = section.settings || {};
    const toneClasses: Record<string, string> = {
      default: 'bg-white text-slate-800',
      beige: 'bg-[#fcfaf6] text-slate-900',
      white: 'bg-white text-slate-900',
      navy: 'text-white',
      highlight: 'bg-amber-50/70 text-navy-900',
    };
    const padClasses: Record<string, string> = {
      compact: 'py-6',
      normal: 'py-10',
      spacious: 'py-14',
    };
    const widthClasses: Record<string, string> = {
      narrow: 'max-w-3xl',
      standard: 'max-w-5xl',
      wide: 'max-w-6xl',
    };

    const isNavyTone = section.appearance.tone === 'navy';
    const wrapperStyle: React.CSSProperties = isNavyTone
      ? { backgroundColor: appearance.primaryColor }
      : section.appearance.tone === 'beige'
        ? { backgroundColor: appearance.secondaryColor }
        : {};

    const alignCenter = section.appearance.alignment === 'center';
    const containerClass = `mx-auto px-4 sm:px-6 ${widthClasses[section.appearance.maxWidth] || 'max-w-5xl'}`;

    switch (section.type) {
      case 'hero_banner': {
        const bannerUrl = resolveMediaUrl(s.bannerAssetId, s.bannerUrl);
        return (
          <section
            key={section.id}
            style={{ backgroundColor: appearance.primaryColor }}
            className="text-white py-12 sm:py-16 px-4 sm:px-6 relative overflow-hidden"
          >
            <div className={`${containerClass} grid gap-8 ${bannerUrl ? 'md:grid-cols-12 items-center' : ''}`}>
              <div className={`${bannerUrl ? 'md:col-span-7' : ''} space-y-4 ${alignCenter ? 'text-center mx-auto max-w-3xl' : ''}`}>
                {typeof s.eyebrow === 'string' && s.eyebrow && (
                  <p className="text-[11px] uppercase tracking-[0.18em] font-semibold opacity-80">
                    {s.eyebrow}
                  </p>
                )}
                <h1 className={`${typoChoice.headingClass} text-2xl sm:text-4xl font-bold leading-tight`}>
                  {section.heading}
                </h1>
                {section.subheading && (
                  <p className="text-sm sm:text-base opacity-90 font-medium">{section.subheading}</p>
                )}
                {typeof s.body === 'string' && s.body && (
                  <p className="text-xs sm:text-sm opacity-85 leading-relaxed max-w-2xl">
                    {s.body}
                  </p>
                )}
                <div className={`flex flex-wrap gap-3 pt-2 ${alignCenter ? 'justify-center' : ''}`}>
                  {typeof s.primaryCtaLabel === 'string' && s.primaryCtaLabel && (
                    <button
                      type="button"
                      onClick={() => navigateInternal(String(s.primaryCtaSlug || ''))}
                      style={{ backgroundColor: appearance.accentColor }}
                      className="rounded-xl px-4 py-2 text-xs font-bold text-white shadow hover:opacity-95 transition"
                    >
                      {s.primaryCtaLabel}
                    </button>
                  )}
                  {typeof s.secondaryCtaLabel === 'string' && s.secondaryCtaLabel && (
                    <button
                      type="button"
                      onClick={() => navigateInternal(String(s.secondaryCtaSlug || ''))}
                      className="rounded-xl border border-white/40 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 transition"
                    >
                      {s.secondaryCtaLabel}
                    </button>
                  )}
                </div>
              </div>
              {bannerUrl && (
                <div className="md:col-span-5">
                  <img
                    src={bannerUrl}
                    alt={section.heading || 'Hero Banner'}
                    className="w-full h-56 sm:h-64 object-cover rounded-2xl border border-white/20 shadow-lg"
                  />
                </div>
              )}
            </div>
          </section>
        );
      }

      case 'image_carousel': {
        const slides = Array.isArray(s.slides) ? (s.slides as Array<{ id: string; caption?: string; altText?: string; mediaAssetId?: string; imageUrl?: string }>) : [];
        const activeIdx = carouselIdxMap[section.id] || 0;
        const slide = slides[activeIdx % Math.max(slides.length, 1)];
        const slideUrl = slide ? resolveMediaUrl(slide.mediaAssetId, slide.imageUrl) : '';
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
              {slides.length > 0 ? (
                <div className="rounded-2xl border border-beige-300 overflow-hidden bg-slate-100">
                  {slideUrl ? (
                    <img src={slideUrl} alt={slide.altText || slide.caption || 'Slide'} className="w-full h-64 sm:h-80 object-cover" />
                  ) : (
                    <div className="h-52 flex flex-col items-center justify-center text-slate-500 text-xs gap-2">
                      <ImageIcon className="h-7 w-7 opacity-50" />
                      <span>Select a Media Library image for Slide {(activeIdx % slides.length) + 1}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between bg-white px-4 py-2.5 text-xs text-slate-700 border-t border-beige-200">
                    <span>{slide?.caption || `Slide ${(activeIdx % slides.length) + 1}`}</span>
                    {slides.length > 1 && (
                      <div className="flex gap-1.5">
                        {slides.map((sl, i) => (
                          <button
                            key={sl.id || i}
                            type="button"
                            onClick={() => setCarouselIdxMap((prev) => ({ ...prev, [section.id]: i }))}
                            className={`h-2.5 w-2.5 rounded-full ${i === activeIdx % slides.length ? 'bg-navy-900' : 'bg-beige-300'}`}
                            aria-label={`Slide ${i + 1}`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">No carousel slides configured.</p>
              )}
            </div>
          </section>
        );
      }

      case 'rich_text': {
        const paragraphs = Array.isArray(s.paragraphs) ? (s.paragraphs as string[]) : [];
        const bullets = Array.isArray(s.bullets) ? (s.bullets as string[]) : [];
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-3 ${alignCenter ? 'text-center' : ''}`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
              {section.subheading && <p className="text-sm opacity-80">{section.subheading}</p>}
              <div className="space-y-3 text-sm leading-relaxed">
                {paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
              {typeof s.quote === 'string' && s.quote.trim() && (
                <blockquote className="border-l-4 border-navy-700 pl-4 py-1 italic text-sm opacity-90">
                  "{s.quote}"
                </blockquote>
              )}
              {bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-1 text-sm text-left inline-block">
                  {bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        );
      }

      case 'image_text': {
        const imgUrl = resolveMediaUrl(s.mediaAssetId, s.imageUrl);
        const imgRight = s.imagePosition === 'right';
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} grid gap-6 md:grid-cols-12 items-center`}>
              <div className={`md:col-span-5 ${imgRight ? 'md:order-2' : ''}`}>
                {imgUrl ? (
                  <img src={imgUrl} alt={String(s.imageAlt || section.heading || 'Feature')} className="w-full h-56 object-cover rounded-2xl border border-beige-300" />
                ) : (
                  <div className="h-52 rounded-2xl border border-dashed border-beige-300 bg-beige-50 flex items-center justify-center text-xs text-slate-500">
                    Feature Media Placeholder
                  </div>
                )}
              </div>
              <div className={`md:col-span-7 space-y-3 ${imgRight ? 'md:order-1' : ''}`}>
                {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
                {typeof s.body === 'string' && <p className="text-sm leading-relaxed opacity-90">{s.body}</p>}
                {typeof s.ctaLabel === 'string' && s.ctaLabel && (
                  <button
                    type="button"
                    onClick={() => navigateInternal(String(s.ctaSlug || ''))}
                    style={{ backgroundColor: appearance.primaryColor }}
                    className="rounded-xl px-4 py-2 text-xs font-semibold text-white"
                  >
                    {s.ctaLabel}
                  </button>
                )}
              </div>
            </div>
          </section>
        );
      }

      case 'info_cards': {
        const cards = Array.isArray(s.cards) ? (s.cards as Array<{ id: string; title: string; body: string; linkSlug?: string }>) : [];
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-5`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {cards.map((c) => (
                  <div key={c.id} className="rounded-2xl border border-beige-300 bg-white p-5 text-slate-800 space-y-2 shadow-sm">
                    <h3 className={`${typoChoice.headingClass} text-base font-bold text-navy-900`}>{c.title}</h3>
                    <p className="text-xs leading-relaxed text-slate-600">{c.body}</p>
                    {c.linkSlug && (
                      <button type="button" onClick={() => navigateInternal(c.linkSlug)} className="text-xs font-semibold text-navy-800 hover:underline">
                        Learn more →
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'stats_counters': {
        const counters = Array.isArray(s.counters) ? (s.counters as Array<{ id: string; value: string; label: string }>) : [];
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl font-bold ${alignCenter ? 'text-center' : ''}`}>{section.heading}</h2>}
              <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
                {counters.map((cnt) => (
                  <div key={cnt.id} className="rounded-2xl border border-beige-300 bg-white p-5 text-center text-navy-900">
                    <p className="font-serif text-3xl font-bold" style={{ color: appearance.primaryColor }}>{cnt.value}</p>
                    <p className="mt-1 text-xs font-semibold text-slate-600">{cnt.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'publications_showcase': {
        const catFilter = String(s.categoryFilter || 'all');
        const featuredOnly = Boolean(s.featuredOnly);
        const selectedIds = Array.isArray(s.selectedPublicationIds) ? (s.selectedPublicationIds as string[]) : [];
        const maxItems = Number(s.maxItems || 6);
        const visiblePubs = publications
          .filter((p) => (mode === 'published' ? p.status === 'published' : p.status !== 'archived'))
          .filter((p) => (catFilter === 'all' ? true : p.category === catFilter))
          .filter((p) => (!featuredOnly ? true : p.featured))
          .filter((p) => (selectedIds.length > 0 ? selectedIds.includes(p.id) : true))
          .slice(0, maxItems);

        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-5`}>
              <div>
                {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
                {section.subheading && <p className="text-xs opacity-80 mt-0.5">{section.subheading}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {visiblePubs.map((pub) => {
                  const coverUrl = resolveMediaUrl(pub.coverImageAssetId, pub.coverImageUrl);
                  const pdfHref = resolveMediaUrl(pub.pdfAssetId, pub.pdfUrl);
                  return (
                    <article key={pub.id} className="rounded-2xl border border-beige-300 bg-white overflow-hidden text-slate-800 flex flex-col">
                      {coverUrl ? (
                        <img src={coverUrl} alt={pub.title} className="h-44 w-full object-cover" />
                      ) : (
                        <div className="h-32 bg-beige-100 flex items-center justify-center text-navy-800">
                          <BookOpen className="h-7 w-7 opacity-60" />
                        </div>
                      )}
                      <div className="p-4 flex-1 flex flex-col justify-between space-y-2">
                        <div className="space-y-1">
                          <span className="inline-block rounded-full bg-navy-50 px-2 py-0.5 text-[10px] font-bold uppercase text-navy-900">
                            {pub.categoryLabel} {pub.volume ? `• ${pub.volume}` : ''}
                          </span>
                          <h3 className={`${typoChoice.headingClass} text-sm font-bold text-navy-900`}>{pub.title}</h3>
                          <p className="text-xs text-slate-600 line-clamp-3">{pub.description}</p>
                        </div>
                        <div className="pt-2 border-t border-beige-200 flex items-center justify-between text-[11px] text-slate-500">
                          <span>{pub.publicationDate}</span>
                          {pdfHref && (
                            <a href={pdfHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-navy-800 hover:underline inline-flex items-center gap-1">
                              <FileText className="h-3 w-3" /> Read PDF
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
                {visiblePubs.length === 0 && (
                  <p className="text-xs text-slate-500 col-span-full">No matching publications available yet.</p>
                )}
              </div>
            </div>
          </section>
        );
      }

      case 'editorial_board':
      case 'faculty_advisors': {
        const isFacultyOnly = section.type === 'faculty_advisors';
        const targetBoardId = typeof s.boardId === 'string' && s.boardId ? s.boardId : '';
        const candidateBoards = boards.filter((b) => (mode === 'published' ? b.status === 'published' : b.status !== 'archived'));
        const activeBoard =
          candidateBoards.find((b) => b.id === targetBoardId) ||
          candidateBoards.find((b) => b.isCurrentBoard) ||
          candidateBoards[0];
        const groupFilter = String(s.groupFilter || 'all');
        const members = (activeBoard?.members || [])
          .filter((m) => m.approvedForPublicDisplay)
          .filter((m) => (isFacultyOnly ? m.groupType === 'faculty_advisors' : groupFilter === 'all' ? true : m.groupType === groupFilter))
          .sort((a, b) => a.sortOrder - b.sortOrder);

        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
                  {typeof s.introNote === 'string' && s.introNote && <p className="text-xs opacity-80 mt-0.5">{s.introNote}</p>}
                </div>
                {activeBoard && (
                  <span className="rounded-full border border-beige-300 bg-beige-50 px-2.5 py-0.5 text-[10px] font-bold text-navy-900">
                    {activeBoard.sessionLabel}
                  </span>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {members.map((m) => {
                  const photoUrl = resolveMediaUrl(m.photoAssetId, m.photoUrl);
                  return (
                    <div key={m.id} className="rounded-2xl border border-beige-300 bg-white p-4 text-slate-800 flex items-start gap-3">
                      {photoUrl ? (
                        <img src={photoUrl} alt={m.displayName} className="h-12 w-12 rounded-full object-cover shrink-0 border border-beige-300" />
                      ) : (
                        <div className="h-12 w-12 rounded-full bg-navy-900 text-white flex items-center justify-center text-sm font-bold shrink-0">
                          {m.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-sm font-bold text-navy-900 truncate">{m.displayName}</p>
                        <p className="text-[11px] font-semibold text-amber-800">{m.publicDesignation}</p>
                        <p className="text-[10px] text-slate-500">{m.groupLabel}{m.departmentOrBatch ? ` • ${m.departmentOrBatch}` : ''}</p>
                        {s.showBiographies !== false && m.bio && <p className="text-xs text-slate-600 pt-1">{m.bio}</p>}
                      </div>
                    </div>
                  );
                })}
                {members.length === 0 && <p className="text-xs text-slate-500">No approved public profiles published for this board yet.</p>}
              </div>
            </div>
          </section>
        );
      }

      case 'upcoming_events': {
        const selectedIds = Array.isArray(s.selectedEventIds) ? (s.selectedEventIds as string[]) : [];
        const maxItems = Number(s.maxItems || 6);
        const list = publicEvents
          .filter((ev) => (selectedIds.length > 0 ? selectedIds.includes(ev.id) : true))
          .filter((ev) => (s.showClosedEvents ? true : ev.status !== 'completed'))
          .slice(0, maxItems);
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold flex items-center gap-2`}><Calendar className="h-5 w-5" /> {section.heading}</h2>}
              <div className="grid gap-4 sm:grid-cols-2">
                {list.map((ev) => (
                  <div key={ev.id} className="rounded-2xl border border-beige-300 bg-white p-4 text-slate-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase text-navy-800">
                      <span>{ev.isCompetition ? 'Competition' : 'Society Event'} • {ev.format}</span>
                      <span>{ev.status}</span>
                    </div>
                    <h3 className={`${typoChoice.headingClass} text-base font-bold text-navy-900`}>{ev.title}</h3>
                    <p className="text-xs text-slate-600">{ev.description}</p>
                    <p className="text-[11px] text-slate-500 pt-1">
                      Venue: {ev.venue} • {new Date(ev.startAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                ))}
                {list.length === 0 && <p className="text-xs text-slate-500">No upcoming public events projected yet.</p>}
              </div>
            </div>
          </section>
        );
      }

      case 'published_results': {
        const selectedIds = Array.isArray(s.selectedResultIds) ? (s.selectedResultIds as string[]) : [];
        const list = publicResults
          .filter((r) => (selectedIds.length > 0 ? selectedIds.includes(r.id) : true))
          .slice(0, Number(s.maxItems || 4));
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold flex items-center gap-2`}><Trophy className="h-5 w-5" /> {section.heading}</h2>}
              <div className="grid gap-4 sm:grid-cols-2">
                {list.map((r) => (
                  <div key={r.id} className="rounded-2xl border border-beige-300 bg-white p-4 text-slate-800 space-y-2">
                    <p className="text-[10px] font-bold uppercase text-emerald-800">Verified Official Standings • {r.sessionLabel || ''}</p>
                    <h3 className={`${typoChoice.headingClass} text-base font-bold text-navy-900`}>{r.eventTitle}</h3>
                    <ul className="space-y-1 text-xs">
                      {r.winners.map((w) => (
                        <li key={w.rank} className="flex justify-between rounded-lg bg-beige-50 px-3 py-1.5">
                          <span className="font-semibold text-navy-900">#{w.rank} {w.displayName}</span>
                          <span className="uppercase text-[10px] font-bold text-amber-800">{w.placement || 'Merit'}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {list.length === 0 && <p className="text-xs text-slate-500">No officially approved competition results published yet.</p>}
              </div>
            </div>
          </section>
        );
      }

      case 'photo_gallery': {
        const selectedIds = Array.isArray(s.selectedAssetIds) ? (s.selectedAssetIds as string[]) : [];
        const folderFilter = String(s.folderFilter || 'all');
        const photos = mediaAssets
          .filter((m) => (mode === 'published' ? m.status === 'published' : m.status !== 'archived'))
          .filter((m) => m.assetType === 'image' || m.assetType === 'event_photo' || m.assetType === 'banner')
          .filter((m) => (folderFilter === 'all' ? true : m.folder === folderFilter))
          .filter((m) => (selectedIds.length > 0 ? selectedIds.includes(m.id) : true))
          .filter((m) => isSafeCmsUrl(m.url, false))
          .slice(0, Number(s.maxItems || 9));
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {photos.map((ph) => (
                  <figure key={ph.id} className="rounded-2xl border border-beige-300 bg-white overflow-hidden">
                    <img src={ph.url} alt={ph.altText} className="h-44 w-full object-cover" />
                    {(ph.caption || ph.attribution) && (
                      <figcaption className="p-3 text-[11px] text-slate-600">
                        {ph.caption && <span className="block font-semibold text-navy-900">{ph.caption}</span>}
                        {ph.attribution && <span>Photo: {ph.attribution}</span>}
                      </figcaption>
                    )}
                  </figure>
                ))}
                {photos.length === 0 && <p className="text-xs text-slate-500">No approved gallery images match this selection.</p>}
              </div>
            </div>
          </section>
        );
      }

      case 'achievements_showcase': {
        const selectedIds = Array.isArray(s.selectedAchievementIds) ? (s.selectedAchievementIds as string[]) : [];
        const list = publicAchievements
          .filter((a) => (!s.featuredOnly ? true : a.featured))
          .filter((a) => (selectedIds.length > 0 ? selectedIds.includes(a.id) : true))
          .slice(0, Number(s.maxItems || 6));
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold flex items-center gap-2`}><Award className="h-5 w-5" /> {section.heading}</h2>}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {list.map((ach) => (
                  <div key={ach.id} className="rounded-2xl border border-beige-300 bg-white p-4 text-slate-800 space-y-1.5">
                    <span className="text-[10px] font-bold uppercase text-amber-800">{ach.category}</span>
                    <h3 className={`${typoChoice.headingClass} text-sm font-bold text-navy-900`}>{ach.title}</h3>
                    <p className="text-xs font-semibold text-navy-800">{ach.recipientLabel}</p>
                    <p className="text-xs text-slate-600">{ach.description}</p>
                    <p className="text-[10px] text-slate-400">{ach.awardedDate}</p>
                  </div>
                ))}
                {list.length === 0 && <p className="text-xs text-slate-500">No curated achievements published yet.</p>}
              </div>
            </div>
          </section>
        );
      }

      case 'timeline': {
        const milestones = Array.isArray(s.milestones) ? (s.milestones as Array<{ id: string; dateLabel: string; title: string; description: string }>) : [];
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-4`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
              <div className="border-l-2 border-navy-300 pl-5 space-y-5">
                {milestones.map((m) => (
                  <div key={m.id} className="relative">
                    <p className="text-[11px] font-bold uppercase text-amber-800">{m.dateLabel}</p>
                    <h3 className={`${typoChoice.headingClass} text-base font-bold text-navy-900`}>{m.title}</h3>
                    <p className="text-xs text-slate-600 mt-0.5">{m.description}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        );
      }

      case 'faq': {
        const items = Array.isArray(s.items) ? (s.items as Array<{ id: string; question: string; answer: string }>) : [];
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-3`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl sm:text-2xl font-bold`}>{section.heading}</h2>}
              <div className="space-y-2">
                {items.map((item) => {
                  const isOpen = openFaqId === item.id;
                  return (
                    <div key={item.id} className="rounded-xl border border-beige-300 bg-white overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                        className="w-full px-4 py-3 text-left flex items-center justify-between text-xs sm:text-sm font-bold text-navy-900"
                      >
                        <span>{item.question}</span>
                        <ChevronDown className={`h-4 w-4 transition ${isOpen ? 'rotate-180' : ''}`} />
                      </button>
                      {isOpen && <p className="px-4 pb-3 text-xs text-slate-600 leading-relaxed">{item.answer}</p>}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      }

      case 'notice_banner': {
        const useAnnouncements = s.sourceMode === 'latest_announcements' && publicAnnouncements.length > 0;
        const shownAnnouncements = useAnnouncements ? publicAnnouncements.slice(0, Number(s.maxAnnouncements || 3)) : [];
        return (
          <section key={section.id} className="bg-amber-50 border-y border-amber-200 py-3.5 px-4">
            <div className={`${containerClass} flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950`}>
              <div className="space-y-1">
                <p className="font-bold">{section.heading || 'Noticeboard'}</p>
                {shownAnnouncements.length > 0 ? (
                  shownAnnouncements.map((a) => (
                    <p key={a.id} className="text-[11px]">
                      <strong>{a.title}:</strong> {a.summary}
                    </p>
                  ))
                ) : (
                  <p className="text-[11px]">{String(s.customMessage || '')}</p>
                )}
              </div>
              {typeof s.linkSlug === 'string' && s.linkSlug && (
                <button type="button" onClick={() => navigateInternal(String(s.linkSlug))} className="rounded-lg bg-amber-900 px-3 py-1 text-[11px] font-semibold text-white">
                  {String(s.linkLabel || 'Details')}
                </button>
              )}
            </div>
          </section>
        );
      }

      case 'contact_info': {
        const email = s.useSiteDefaults !== false ? appearance.contactInfo.email : String(s.email || appearance.contactInfo.email);
        const address = s.useSiteDefaults !== false ? appearance.contactInfo.address : String(s.address || appearance.contactInfo.address);
        const hours = s.useSiteDefaults !== false ? appearance.contactInfo.officeHours : String(s.officeHours || '');
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} rounded-2xl border border-beige-300 bg-white p-6 space-y-3 text-slate-800`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-xl font-bold text-navy-900`}>{section.heading}</h2>}
              <div className="grid gap-3 sm:grid-cols-2 text-xs">
                <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-navy-800" /> {email}</p>
                <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-navy-800" /> {address}</p>
              </div>
              {hours && <p className="text-xs text-slate-600">Office Hours: {hours}</p>}
              {typeof s.note === 'string' && s.note && <p className="text-[11px] text-slate-500 pt-1">{s.note}</p>}
            </div>
          </section>
        );
      }

      case 'cta_buttons': {
        const buttons = Array.isArray(s.buttons) ? (s.buttons as Array<{ id: string; label: string; linkType: 'internal_page' | 'external_url'; slug?: string; url?: string; style?: string }>) : [];
        return (
          <section key={section.id} style={wrapperStyle} className={`${toneClasses[section.appearance.tone]} ${padClasses[section.appearance.spacing]}`}>
            <div className={`${containerClass} space-y-3 ${alignCenter ? 'text-center' : ''}`}>
              {section.heading && <h2 className={`${typoChoice.headingClass} text-lg font-bold`}>{section.heading}</h2>}
              <div className={`flex flex-wrap gap-3 ${alignCenter ? 'justify-center' : ''}`}>
                {buttons.map((b) =>
                  b.linkType === 'external_url' && b.url && isSafeCmsUrl(b.url, false) ? (
                    <a
                      key={b.id}
                      href={b.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-xl border border-navy-300 bg-white px-4 py-2 text-xs font-semibold text-navy-900 hover:bg-beige-50"
                    >
                      {b.label} <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => navigateInternal(b.slug)}
                      style={b.style === 'primary' ? { backgroundColor: appearance.primaryColor } : {}}
                      className={`rounded-xl px-4 py-2 text-xs font-semibold ${
                        b.style === 'primary' ? 'text-white' : 'border border-navy-300 bg-white text-navy-900'
                      }`}
                    >
                      {b.label}
                    </button>
                  ),
                )}
              </div>
            </div>
          </section>
        );
      }

      case 'divider_spacer':
        return (
          <div key={section.id} className={containerClass} style={{ paddingTop: Number(s.heightPx || 24) / 2, paddingBottom: Number(s.heightPx || 24) / 2 }}>
            {s.lineStyle !== 'none' && <hr className="border-beige-300" />}
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-4">
      {/* Preview Frame Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-beige-300 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2.5">
          <Globe className="h-4 w-4 text-navy-800" />
          <span className="text-xs font-bold text-navy-900">
            Isolated Website Preview Reference
          </span>
          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
            mode === 'published' ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
          }`}>
            {mode === 'published' ? `Published Release #${resolved?.releaseNumber || 0}` : 'Working Draft Preview'}
          </span>
          {resolved?.hasUnpublishedChanges && (
            <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
              Unpublished Draft Edits Pending
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onModeChange && (
            <div className="inline-flex rounded-xl border border-beige-300 bg-beige-50 p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => onModeChange('draft')}
                className={`rounded-lg px-2.5 py-1 ${mode === 'draft' ? 'bg-navy-900 text-white' : 'text-slate-700'}`}
              >
                Draft
              </button>
              <button
                type="button"
                onClick={() => onModeChange('published')}
                className={`rounded-lg px-2.5 py-1 ${mode === 'published' ? 'bg-emerald-800 text-white' : 'text-slate-700'}`}
              >
                Published
              </button>
            </div>
          )}

          {!compactToolbar && onViewportChange && (
            <div className="inline-flex rounded-xl border border-beige-300 bg-beige-50 p-0.5 text-[11px]">
              {[
                { id: 'desktop' as const, icon: <Monitor className="h-3.5 w-3.5" />, label: 'Desktop' },
                { id: 'tablet' as const, icon: <Tablet className="h-3.5 w-3.5" />, label: 'Tablet' },
                { id: 'mobile' as const, icon: <Smartphone className="h-3.5 w-3.5" />, label: 'Mobile' },
              ].map((vp) => (
                <button
                  key={vp.id}
                  type="button"
                  onClick={() => onViewportChange(vp.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold ${
                    viewport === vp.id ? 'bg-white text-navy-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {vp.icon}
                  <span className="hidden sm:inline">{vp.label}</span>
                </button>
              ))}
            </div>
          )}

          {onExitPreview && (
            <button type="button" onClick={onExitPreview} className="btn-secondary py-1 px-3 text-xs">
              Back to Admin Studio
            </button>
          )}
        </div>
      </div>

      {/* Rendered Preview Surface */}
      {!resolved || !resolved.appearance ? (
        <div className="rounded-2xl border border-beige-300 bg-white p-10 text-center space-y-2">
          <Layers className="h-8 w-8 mx-auto text-slate-400" />
          <p className="font-serif text-base font-bold text-navy-900">
            {mode === 'published'
              ? 'No Published Website Release Yet'
              : 'Website Draft Not Initialized'}
          </p>
          <p className="text-xs text-slate-600">
            {mode === 'published'
              ? 'Publish Release #1 inside Preview & Publishing History or switch to Draft mode to inspect current edits.'
              : 'Click Initialize Website Starter Workspace inside Website Overview to create starter pages.'}
          </p>
        </div>
      ) : resolved.schemaVersion !== SUPPORTED_WEBSITE_SCHEMA_VERSION ? (
        <div className="rounded-2xl border border-rose-300 bg-rose-50 p-8 text-center text-xs text-rose-900">
          Unsupported website schema version v{resolved.schemaVersion}. Update the preview renderer before publishing.
        </div>
      ) : (
        <div className={`rounded-2xl border border-beige-300 overflow-hidden bg-white ${typoChoice.bodyClass} ${viewportWidthClass}`}>
          {/* Website Header */}
          <header
            style={{ backgroundColor: resolved.appearance.secondaryColor, borderColor: '#e5dfd3' }}
            className="border-b px-4 sm:px-6 py-3.5"
          >
            <div className="mx-auto max-w-6xl flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => navigateInternal(resolved.pages.find((p) => p.id === resolved.currentPage?.id)?.slug || resolved.pages[0]?.slug)}
                className="flex items-center gap-2.5 text-left"
              >
                {resolveMediaUrl(resolved.appearance.logoAssetId, resolved.appearance.logoUrl) ? (
                  <img
                    src={resolveMediaUrl(resolved.appearance.logoAssetId, resolved.appearance.logoUrl)}
                    alt="Logo"
                    className="h-9 w-9 rounded-lg object-cover border border-beige-300"
                  />
                ) : (
                  <div
                    style={{ backgroundColor: resolved.appearance.primaryColor }}
                    className="h-9 w-9 rounded-lg text-white flex items-center justify-center font-serif font-bold text-sm"
                  >
                    S
                  </div>
                )}
                <div>
                  <p className={`${typoChoice.headingClass} text-sm font-bold text-navy-900`}>
                    {resolved.appearance.siteTitle}
                  </p>
                  <p className="text-[10px] text-slate-600">{resolved.appearance.tagline}</p>
                </div>
              </button>

              <nav className="flex flex-wrap items-center gap-1.5 text-xs">
                {resolved.navigation.map((item: WebsiteNavItem) => {
                  const visibleChildren = (item.children || []).filter((c) => c.visible);
                  const isSelected = resolved.currentPage?.slug === item.slug || resolved.currentPage?.id === item.pageId;
                  return (
                    <div key={item.id} className="relative">
                      {item.linkType === 'external_url' && item.url && isSafeCmsUrl(item.url, false) ? (
                        <a
                          href={item.url}
                          target={item.openInNewTab ? '_blank' : '_self'}
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold text-navy-900 hover:bg-white/70"
                        >
                          {item.label} <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (visibleChildren.length > 0) {
                              setOpenDropdownId(openDropdownId === item.id ? null : item.id);
                            } else {
                              navigateInternal(item.slug, item.pageId);
                            }
                          }}
                          style={isSelected ? { backgroundColor: resolved.appearance!.primaryColor, color: '#ffffff' } : {}}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 font-semibold transition ${
                            isSelected ? '' : 'text-navy-900 hover:bg-white/80'
                          }`}
                        >
                          {item.label}
                          {visibleChildren.length > 0 && <ChevronDown className="h-3 w-3" />}
                        </button>
                      )}
                      {visibleChildren.length > 0 && openDropdownId === item.id && (
                        <div className="absolute right-0 mt-1 w-48 rounded-xl border border-beige-300 bg-white shadow-lg p-1 z-20 space-y-0.5">
                          <button
                            type="button"
                            onClick={() => navigateInternal(item.slug, item.pageId)}
                            className="w-full text-left rounded-lg px-3 py-1.5 text-xs font-semibold text-navy-900 hover:bg-beige-50"
                          >
                            {item.label} Overview
                          </button>
                          {visibleChildren.map((ch) =>
                            ch.linkType === 'external_url' && ch.url && isSafeCmsUrl(ch.url, false) ? (
                              <a
                                key={ch.id}
                                href={ch.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="block rounded-lg px-3 py-1.5 text-xs text-slate-700 hover:bg-beige-50"
                              >
                                {ch.label}
                              </a>
                            ) : (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => navigateInternal(ch.slug, ch.pageId)}
                                className="w-full text-left rounded-lg px-3 py-1.5 text-xs text-slate-700 hover:bg-beige-50"
                              >
                                {ch.label}
                              </button>
                            ),
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </nav>
            </div>
          </header>

          {/* Page Body */}
          <main className="min-h-[380px] bg-white">
            {resolved.currentPage ? (
              resolved.currentPage.sections.map((sec) => renderSectionBlock(sec, resolved.appearance!))
            ) : (
              <div className="p-10 text-center text-xs text-slate-500">Select a page to preview.</div>
            )}
          </main>

          {/* Website Footer */}
          <footer
            style={{ backgroundColor: resolved.appearance.primaryColor }}
            className="text-white px-4 sm:px-6 py-8 text-xs"
          >
            <div className="mx-auto max-w-6xl grid gap-6 sm:grid-cols-3">
              <div className="space-y-1.5">
                <p className={`${typoChoice.headingClass} text-sm font-bold`}>{resolved.appearance.siteTitle}</p>
                <p className="opacity-80 leading-relaxed">{resolved.appearance.footerSummary}</p>
              </div>
              <div className="space-y-1">
                <p className="font-bold uppercase text-[10px] tracking-wider opacity-75">Correspondence</p>
                <p>{resolved.appearance.contactInfo.email}</p>
                <p className="opacity-80">{resolved.appearance.contactInfo.address}</p>
              </div>
              <div className="space-y-1.5">
                <p className="font-bold uppercase text-[10px] tracking-wider opacity-75">Quick Navigation</p>
                <div className="flex flex-wrap gap-2">
                  {resolved.pages.slice(0, 6).map((p) => (
                    <button key={p.id} type="button" onClick={() => navigateInternal(p.slug)} className="opacity-85 hover:underline">
                      {p.title}
                    </button>
                  ))}
                </div>
                <p className="pt-2 text-[10px] opacity-65">{resolved.appearance.copyrightText}</p>
              </div>
            </div>
          </footer>
        </div>
      )}
    </div>
  );
};
