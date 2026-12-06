import type {
  CmsBlockType,
  CmsSectionAppearance,
  CmsSectionBlock,
  WebsiteDraftConfig,
  WebsitePage,
  WebsitePageTemplateId,
} from '@/types/domain';

export interface CmsComponentDefinition {
  type: CmsBlockType;
  label: string;
  category: 'Layout & Story' | 'Academic & People' | 'Events, Results & Interactive';
  description: string;
  defaultHeading: string;
  defaultSubheading?: string;
  defaultSettings: Record<string, unknown>;
}

export const DEFAULT_SECTION_APPEARANCE: CmsSectionAppearance = {
  tone: 'default',
  alignment: 'left',
  spacing: 'normal',
  maxWidth: 'standard',
};

export const CMS_COMPONENT_CATALOG: CmsComponentDefinition[] = [
  {
    type: 'hero_banner',
    label: 'Hero Banner',
    category: 'Layout & Story',
    description: 'Primary page masthead with title, subtitle, action buttons, and optional banner image.',
    defaultHeading: 'SAMPRITI — Literary, Scientific & Cultural Journal Society',
    defaultSubheading: 'Sri Jagannath Medical College & Hospital, Puri',
    defaultSettings: {
      eyebrow: 'Official Institutional Society',
      body: 'Advancing medical humanities, peer-reviewed student scholarship, and scientific expression across batches.',
      primaryCtaLabel: 'Explore Publications',
      primaryCtaSlug: 'publications',
      secondaryCtaLabel: 'Upcoming Events',
      secondaryCtaSlug: 'events',
      bannerAssetId: '',
      bannerUrl: '',
    },
  },
  {
    type: 'image_carousel',
    label: 'Image Carousel',
    category: 'Layout & Story',
    description: 'Multi-slide media showcase with captions and accessibility alt text.',
    defaultHeading: 'Campus & Society Highlights',
    defaultSettings: {
      slides: [
        {
          id: 'slide_1',
          caption: 'Annual Literary & Scientific Symposium',
          altText: 'Society symposium banner slide',
          mediaAssetId: '',
          imageUrl: '',
        },
      ],
    },
  },
  {
    type: 'rich_text',
    label: 'Rich Text Section',
    category: 'Layout & Story',
    description: 'Structured narrative paragraphs, callout quote, and optional bullet highlights.',
    defaultHeading: 'About SAMPRITI',
    defaultSettings: {
      paragraphs: [
        'Founded to cultivate critical inquiry, medical ethics reflection, and creative arts at SJMCH Puri, SAMPRITI brings together clinicians, faculty mentors, and students.',
      ],
      quote: 'Where clinical observation meets clear humanistic expression.',
      bullets: ['Annual College Magazine & Refereed Student Issues', 'Blind-Judged Literary & Debate Competitions'],
    },
  },
  {
    type: 'image_text',
    label: 'Image & Text Layout',
    category: 'Layout & Story',
    description: 'Two-column feature pairing an approved image alongside descriptive copy and CTA.',
    defaultHeading: 'Annual Journal Release',
    defaultSettings: {
      imagePosition: 'left',
      body: 'Read peer-reviewed student research summaries, clinical narratives, and visual essays compiled across the academic year.',
      mediaAssetId: '',
      imageUrl: '',
      imageAlt: 'Journal editorial spotlight',
      ctaLabel: 'Browse Issues',
      ctaSlug: 'publications',
    },
  },
  {
    type: 'info_cards',
    label: 'Information Cards',
    category: 'Layout & Story',
    description: '2-to-4 column structured cards for initiatives, clubs, or guidelines.',
    defaultHeading: 'Core Pillars',
    defaultSettings: {
      columns: 3,
      cards: [
        { id: 'c1', title: 'Academic Journal', body: 'Student research, reflective medicine, and commentary.', linkSlug: 'publications' },
        { id: 'c2', title: 'Literary & Debate', body: 'Anonymous jury-scored competitions and workshops.', linkSlug: 'events' },
        { id: 'c3', title: 'Cultural Archive', body: 'Annual magazine volumes, photography, and boards.', linkSlug: 'editorial-board' },
      ],
    },
  },
  {
    type: 'stats_counters',
    label: 'Statistics Counters',
    category: 'Layout & Story',
    description: 'Highlight verified milestones and institutional figures cleanly.',
    defaultHeading: 'SAMPRITI by the Numbers',
    defaultSettings: {
      counters: [
        { id: 'st1', value: '4+', label: 'Published Volumes' },
        { id: 'st2', value: '120+', label: 'Student Contributors' },
        { id: 'st3', value: '18+', label: 'Annual Competitions & Talks' },
      ],
    },
  },
  {
    type: 'publications_showcase',
    label: 'Publications Showcase',
    category: 'Academic & People',
    description: 'Displays published magazines, newsletters, journal issues, and articles from the Publications Manager.',
    defaultHeading: 'Latest Society Publications',
    defaultSubheading: 'Curated issues from current and historical academic sessions',
    defaultSettings: {
      categoryFilter: 'all',
      featuredOnly: false,
      maxItems: 6,
      selectedPublicationIds: [],
    },
  },
  {
    type: 'editorial_board',
    label: 'Editorial Board Cards',
    category: 'Academic & People',
    description: 'Displays curated office bearers and editorial committee members from published boards.',
    defaultHeading: 'Office Bearers & Editorial Committee',
    defaultSettings: {
      boardId: '',
      groupFilter: 'all',
      showBiographies: true,
    },
  },
  {
    type: 'faculty_advisors',
    label: 'Faculty Advisor Section',
    category: 'Academic & People',
    description: 'Dedicated faculty patrons and advisory panel spotlight from published boards.',
    defaultHeading: 'Faculty Advisors & Patrons',
    defaultSettings: {
      boardId: '',
      introNote: 'Guided by senior faculty mentors supporting academic rigor and institutional continuity.',
    },
  },
  {
    type: 'upcoming_events',
    label: 'Upcoming Events',
    category: 'Events, Results & Interactive',
    description: 'Displays sanitized public events (`public_events`) without exposing private links or member lists.',
    defaultHeading: 'Upcoming Events & Competitions',
    defaultSettings: {
      maxItems: 6,
      showClosedEvents: false,
      selectedEventIds: [],
    },
  },
  {
    type: 'published_results',
    label: 'Published Competition Results',
    category: 'Events, Results & Interactive',
    description: 'Displays ONLY officially approved public competition results (`public_results`). Draft/client rankings never appear.',
    defaultHeading: 'Official Competition Standings',
    defaultSettings: {
      maxItems: 4,
      selectedResultIds: [],
    },
  },
  {
    type: 'photo_gallery',
    label: 'Photo Galleries',
    category: 'Academic & People',
    description: 'Grid of approved public photographs with captions, alt text, and photographer attribution.',
    defaultHeading: 'Society Photo Gallery',
    defaultSettings: {
      folderFilter: 'all',
      maxItems: 9,
      selectedAssetIds: [],
    },
  },
  {
    type: 'achievements_showcase',
    label: 'Achievements Showcase',
    category: 'Events, Results & Interactive',
    description: 'Spotlights curated student awards and society milestones from approved public achievements.',
    defaultHeading: 'Honors & Society Achievements',
    defaultSettings: {
      featuredOnly: false,
      maxItems: 6,
      selectedAchievementIds: [],
    },
  },
  {
    type: 'timeline',
    label: 'Timeline',
    category: 'Layout & Story',
    description: 'Chronological milestones across editions, founding moments, or competition schedules.',
    defaultHeading: 'Our Journey & Editions',
    defaultSettings: {
      milestones: [
        { id: 'm1', dateLabel: '2023', title: 'Society Charter & Volume 1', description: 'Inaugural edition and medical humanities forum launched.' },
        { id: 'm2', dateLabel: '2025–2026', title: 'Volume 3 Archive & Digital Expansion', description: 'Peer-reviewed student research and campus arts showcase.' },
      ],
    },
  },
  {
    type: 'faq',
    label: 'Frequently Asked Questions',
    category: 'Events, Results & Interactive',
    description: 'Structured accordion of member submission, competition, and publication questions.',
    defaultHeading: 'Frequently Asked Questions',
    defaultSettings: {
      items: [
        {
          id: 'faq_1',
          question: 'Who can contribute articles or creative works to SAMPRITI?',
          answer: 'Enrolled students, interns, residents, and faculty of SJMCH Puri may submit works during open calls via the member portal.',
        },
        {
          id: 'faq_2',
          question: 'How are competition entries evaluated?',
          answer: 'Literary and essay competitions support blind judging using versioned criteria rubrics reviewed by assigned judges.',
        },
      ],
    },
  },
  {
    type: 'notice_banner',
    label: 'Notice Banner',
    category: 'Events, Results & Interactive',
    description: 'High-visibility circular banner fed by manual message or approved public announcements.',
    defaultHeading: 'Society Noticeboard',
    defaultSettings: {
      sourceMode: 'latest_announcements',
      customMessage: 'Call for Submissions for Volume 4 is open inside the Student Member Portal.',
      linkSlug: 'events',
      linkLabel: 'View Open Events',
      maxAnnouncements: 3,
    },
  },
  {
    type: 'contact_info',
    label: 'Contact Information',
    category: 'Events, Results & Interactive',
    description: 'Official institutional correspondence address, email desk, and office hours.',
    defaultHeading: 'Contact the Editorial Office',
    defaultSettings: {
      useSiteDefaults: true,
      email: 'editorial@sampriti.live',
      address: 'Sri Jagannath Medical College & Hospital, Puri, Odisha',
      officeHours: 'Mon–Sat • 04:00 PM – 05:30 PM',
      note: 'Public event registration intake remains handled inside the authenticated member portal until Stage 3.',
    },
  },
  {
    type: 'cta_buttons',
    label: 'Buttons & Links',
    category: 'Events, Results & Interactive',
    description: 'Focused callout strip with validated internal or approved external HTTPS action links.',
    defaultHeading: 'Quick Links',
    defaultSettings: {
      buttons: [
        { id: 'b1', label: 'Explore Journal Archive', linkType: 'internal_page', slug: 'publications', style: 'primary' },
        { id: 'b2', label: 'Meet Editorial Board', linkType: 'internal_page', slug: 'editorial-board', style: 'secondary' },
      ],
    },
  },
  {
    type: 'divider_spacer',
    label: 'Dividers & Spacing',
    category: 'Layout & Story',
    description: 'Clean visual separator or breathing room between sections.',
    defaultHeading: 'Section Divider',
    defaultSettings: {
      lineStyle: 'subtle',
      heightPx: 24,
    },
  },
];

export function createSectionBlockFromCatalog(
  type: CmsBlockType,
  sortOrder = 1,
  overrides: Partial<CmsSectionBlock> = {},
): CmsSectionBlock {
  const def = CMS_COMPONENT_CATALOG.find((c) => c.type === type) || CMS_COMPONENT_CATALOG[2];
  return {
    id: `sec_${type}_${sortOrder}_${Math.random().toString(36).slice(2, 6)}`,
    type: def.type,
    visible: true,
    sortOrder,
    heading: def.defaultHeading,
    ...(def.defaultSubheading ? { subheading: def.defaultSubheading } : {}),
    appearance: structuredClone(DEFAULT_SECTION_APPEARANCE),
    schemaVersion: 1,
    settings: structuredClone(def.defaultSettings),
    ...overrides,
  };
}

export interface WebsitePageTemplateSpec {
  id: WebsitePageTemplateId;
  name: string;
  defaultTitle: string;
  defaultSlug: string;
  description: string;
  sectionTypes: CmsBlockType[];
}

export const WEBSITE_PAGE_TEMPLATES: WebsitePageTemplateSpec[] = [
  {
    id: 'homepage',
    name: 'Homepage',
    defaultTitle: 'Home',
    defaultSlug: 'home',
    description: 'Institutional landing page with Hero Banner, Notices, Statistics, Publications, Upcoming Events & Achievements.',
    sectionTypes: ['hero_banner', 'notice_banner', 'stats_counters', 'publications_showcase', 'upcoming_events', 'achievements_showcase', 'cta_buttons'],
  },
  {
    id: 'about',
    name: 'About the Society',
    defaultTitle: 'About SAMPRITI',
    defaultSlug: 'about',
    description: 'Society charter, editorial mission, pillar cards, and historical edition timeline.',
    sectionTypes: ['hero_banner', 'rich_text', 'info_cards', 'timeline', 'cta_buttons'],
  },
  {
    id: 'publications',
    name: 'Publications',
    defaultTitle: 'Publications & Journal Archive',
    defaultSlug: 'publications',
    description: 'Featured journal issue highlight paired with searchable society magazines, newsletters, and articles.',
    sectionTypes: ['notice_banner', 'publications_showcase', 'image_text', 'faq'],
  },
  {
    id: 'editorial_board',
    name: 'Editorial Board',
    defaultTitle: 'Editorial Board & Faculty Patrons',
    defaultSlug: 'editorial-board',
    description: 'Faculty advisory board and session-scoped student editorial committee profiles.',
    sectionTypes: ['faculty_advisors', 'editorial_board', 'rich_text'],
  },
  {
    id: 'events',
    name: 'Events & Competitions',
    defaultTitle: 'Events & Competitions',
    defaultSlug: 'events',
    description: 'Upcoming public events, approved official standings, and participation FAQs.',
    sectionTypes: ['notice_banner', 'upcoming_events', 'published_results', 'faq'],
  },
  {
    id: 'achievements',
    name: 'Achievements',
    defaultTitle: 'Achievements & Honors',
    defaultSlug: 'achievements',
    description: 'Society honors, competition laurels, and verified milestone counters.',
    sectionTypes: ['stats_counters', 'achievements_showcase', 'published_results'],
  },
  {
    id: 'gallery',
    name: 'Photo Gallery',
    defaultTitle: 'Photo Gallery',
    defaultSlug: 'gallery',
    description: 'Carousel spotlight and approved campus/symposium photography gallery.',
    sectionTypes: ['image_carousel', 'photo_gallery'],
  },
  {
    id: 'contact',
    name: 'Contact & Information',
    defaultTitle: 'Contact & Information',
    defaultSlug: 'contact',
    description: 'Correspondence desk details, office hours, FAQs, and portal guidance.',
    sectionTypes: ['contact_info', 'faq', 'cta_buttons'],
  },
  {
    id: 'custom',
    name: 'General Custom Page',
    defaultTitle: 'Custom Information Page',
    defaultSlug: 'information',
    description: 'Flexible starter layout with structured text and action buttons.',
    sectionTypes: ['rich_text', 'info_cards', 'cta_buttons'],
  },
];

export function buildSectionsFromTemplate(templateId: WebsitePageTemplateId): CmsSectionBlock[] {
  const tpl = WEBSITE_PAGE_TEMPLATES.find((t) => t.id === templateId) || WEBSITE_PAGE_TEMPLATES[8];
  return tpl.sectionTypes.map((type, idx) => createSectionBlockFromCatalog(type, idx + 1));
}

export function createInitialWebsiteDraft(actorUid: string, actorName = 'Admin'): WebsiteDraftConfig {
  const now = new Date().toISOString();
  return {
    id: 'sampriti',
    schemaVersion: 1,
    homepagePageId: 'page_home',
    appearance: {
      siteTitle: 'SAMPRITI — SJMCH Puri',
      tagline: 'Literary, Scientific & Cultural Journal Society',
      institutionName: 'Sri Jagannath Medical College & Hospital, Puri',
      themePreset: 'navy_cream_institutional',
      primaryColor: '#102a43',
      secondaryColor: '#f5efe6',
      accentColor: '#9c7a3c',
      typography: 'serif_classic',
      headerStyle: 'institutional_bar',
      showDraftNoticeBanner: false,
      footerSummary: 'Official public journal, editorial archive & literary competition portal of SAMPRITI, SJMCH Puri.',
      copyrightText: '© SAMPRITI Journal Society, SJMCH Puri',
      socialLinks: [
        { id: 'soc_web', platform: 'website', label: 'sampriti.live', url: 'https://sampriti.live' },
      ],
      contactInfo: {
        email: 'editorial@sampriti.live',
        address: 'Sri Jagannath Medical College & Hospital, Puri, Odisha',
        officeHours: 'Mon–Sat • 04:00 PM – 05:30 PM',
      },
    },
    navigation: [
      { id: 'nav_home', label: 'Home', linkType: 'internal_page', pageId: 'page_home', slug: 'home', visible: true, sortOrder: 1, children: [] },
      { id: 'nav_about', label: 'About', linkType: 'internal_page', pageId: 'page_about', slug: 'about', visible: true, sortOrder: 2, children: [] },
      { id: 'nav_pubs', label: 'Publications', linkType: 'internal_page', pageId: 'page_publications', slug: 'publications', visible: true, sortOrder: 3, children: [] },
      { id: 'nav_board', label: 'Editorial Board', linkType: 'internal_page', pageId: 'page_editorial_board', slug: 'editorial-board', visible: true, sortOrder: 4, children: [] },
      { id: 'nav_events', label: 'Events', linkType: 'internal_page', pageId: 'page_events', slug: 'events', visible: true, sortOrder: 5, children: [] },
      { id: 'nav_gallery', label: 'Gallery', linkType: 'internal_page', pageId: 'page_gallery', slug: 'gallery', visible: true, sortOrder: 6, children: [] },
      { id: 'nav_contact', label: 'Contact', linkType: 'internal_page', pageId: 'page_contact', slug: 'contact', visible: true, sortOrder: 7, children: [] },
    ],
    seo: {
      titleTemplate: '%page% | SAMPRITI — SJMCH Puri',
      defaultDescription: 'Official journal publications, editorial board, literary competitions, and society updates of SAMPRITI at SJMCH Puri.',
      canonicalBaseUrl: 'https://sampriti.live',
      allowIndexing: true,
      robotsPolicy: 'index,follow',
    },
    publicFeeds: {
      featuredEventIds: [],
      featuredAnnouncementIds: [],
      featuredPublicationIds: [],
      featuredBoardIds: [],
      featuredAchievementIds: [],
      featuredResultIds: [],
      publicRegistrationEnabled: false,
    },
    baseReleaseNumber: 0,
    draftRevision: 1,
    dirtySections: [],
    lastEditedByUid: actorUid,
    lastEditedByName: actorName,
    lastEditedAt: now,
  };
}

export function createStarterPageFromSpec(
  spec: WebsitePageTemplateSpec,
  id: string,
  navOrder: number,
  actorUid: string,
  sessionId?: string,
  sessionLabel?: string,
): WebsitePage {
  const now = new Date().toISOString();
  return {
    id,
    title: spec.defaultTitle,
    slug: spec.defaultSlug,
    templateId: spec.id,
    isHomepage: spec.id === 'homepage',
    status: 'draft',
    showInNav: true,
    navOrder,
    seo: {
      metaTitle: `${spec.defaultTitle} — SAMPRITI`,
      metaDescription: spec.description,
      canonicalPath: spec.id === 'homepage' ? '/' : `/${spec.defaultSlug}`,
      noIndex: false,
    },
    draftSections: buildSectionsFromTemplate(spec.id),
    latestPublishedVersionNumber: 0,
    draftRevision: 1,
    lastEditedByUid: actorUid,
    lastEditedAt: now,
    ...(sessionId ? { sessionId } : {}),
    ...(sessionLabel ? { sessionLabel } : {}),
    createdByUid: actorUid,
    createdAt: now,
    updatedAt: now,
  };
}
