import type {
  CmsSectionBlock,
  CompetitionResult,
  MediaAsset,
  PublicCompetitionResultProjection,
  WebsiteAppearanceSettings,
  WebsiteDraftConfig,
  WebsiteNavItem,
  WebsitePage,
  WebsiteRelease,
  WebsiteThemePresetId,
  WebsiteTypographyId,
} from '@/types/domain';

export const SUPPORTED_WEBSITE_SCHEMA_VERSION = 1;

export const WEBSITE_THEME_PRESETS: Array<{
  id: WebsiteThemePresetId;
  label: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}> = [
  {
    id: 'navy_cream_institutional',
    label: 'SAMPRITI Navy & Cream (Institutional Default)',
    primaryColor: '#102a43',
    secondaryColor: '#f5efe6',
    accentColor: '#9c7a3c',
  },
  {
    id: 'royal_ivory_journal',
    label: 'Royal Indigo & Warm Ivory',
    primaryColor: '#1e3a5f',
    secondaryColor: '#faf6ef',
    accentColor: '#b45309',
  },
  {
    id: 'clinical_slate_modern',
    label: 'Clinical Emerald & Parchment',
    primaryColor: '#134e4a',
    secondaryColor: '#f4f6f4',
    accentColor: '#0f766e',
  },
  {
    id: 'deep_burgundy_heritage',
    label: 'Academic Burgundy & Cream',
    primaryColor: '#5b1e2d',
    secondaryColor: '#fbf7f2',
    accentColor: '#92400e',
  },
];

export const WEBSITE_TYPOGRAPHY_CHOICES: Array<{
  id: WebsiteTypographyId;
  label: string;
  headingClass: string;
  bodyClass: string;
}> = [
  { id: 'serif_classic', label: 'Classic Editorial Serif + Clean Sans', headingClass: 'font-serif', bodyClass: 'font-sans' },
  { id: 'editorial_georgia', label: 'Academic Monograph Serif', headingClass: 'font-serif', bodyClass: 'font-serif' },
  { id: 'modern_sans', label: 'Contemporary Institutional Sans', headingClass: 'font-sans', bodyClass: 'font-sans' },
  { id: 'academic_paired', label: 'High-Contrast Society Headings + Sans Body', headingClass: 'font-serif tracking-tight', bodyClass: 'font-sans' },
];

const UNSAFE_MARKUP_RE = /(<\s*script|<\s*iframe|javascript:|vbscript:|data\s*:\s*text\/html|onerror\s*=|onload\s*=)/i;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function containsUnsafeMarkup(value: unknown): boolean {
  if (typeof value === 'string') {
    return UNSAFE_MARKUP_RE.test(value);
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsUnsafeMarkup(item));
  }
  if (value && typeof value === 'object') {
    return Object.values(value).some((v) => containsUnsafeMarkup(v));
  }
  return false;
}

export function isSafeCmsUrl(url: string | undefined | null, allowEmpty = true): boolean {
  if (url === undefined || url === null) return allowEmpty;
  const trimmed = String(url).trim();
  if (!trimmed) return allowEmpty;
  if (containsUnsafeMarkup(trimmed)) return false;
  if (trimmed.startsWith('/')) return true;
  if (trimmed.startsWith('https://')) return true;
  // Allow Firebase Storage Emulator local download URLs in emulator mode cleanly
  if (/^http:\/\/127\.0\.0\.1:\d+\//.test(trimmed)) return true;
  if (/^http:\/\/localhost:\d+\//.test(trimmed)) return true;
  return false;
}

export function sanitizeWebsiteSlug(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-+/g, '-')
    .slice(0, 64);
  return clean;
}

export function isValidWebsiteSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

export function validateAppearanceSettings(appearance: WebsiteAppearanceSettings): string[] {
  const errors: string[] = [];
  if (!appearance.siteTitle?.trim() || appearance.siteTitle.trim().length < 2) {
    errors.push('Website title must be at least 2 characters.');
  }
  if (!HEX_COLOR_RE.test(appearance.primaryColor || '')) {
    errors.push('Primary color must be a valid 6-digit hex code (e.g., #102a43).');
  }
  if (!HEX_COLOR_RE.test(appearance.secondaryColor || '')) {
    errors.push('Secondary color must be a valid 6-digit hex code (e.g., #f5efe6).');
  }
  if (!HEX_COLOR_RE.test(appearance.accentColor || '')) {
    errors.push('Accent color must be a valid 6-digit hex code.');
  }
  if (!isSafeCmsUrl(appearance.logoUrl, true) || !isSafeCmsUrl(appearance.faviconUrl, true)) {
    errors.push('Logo and favicon URLs must use HTTPS or relative safe paths.');
  }
  for (const soc of appearance.socialLinks || []) {
    if (soc.url && !isSafeCmsUrl(soc.url, false) && !soc.url.startsWith('mailto:')) {
      errors.push(`Social link "${soc.label}" must be a valid https:// or mailto: URL.`);
    }
  }
  if (containsUnsafeMarkup(appearance)) {
    errors.push('Appearance settings contain disallowed script or HTML event markup.');
  }
  return errors;
}

export function collectMediaAssetIdsFromSection(section: CmsSectionBlock): string[] {
  const ids = new Set<string>();
  const s = section.settings || {};
  const singleKeys = ['bannerAssetId', 'mediaAssetId', 'imageAssetId', 'coverImageAssetId'];
  for (const key of singleKeys) {
    const val = s[key];
    if (typeof val === 'string' && val.trim()) ids.add(val.trim());
  }
  if (Array.isArray(s.slides)) {
    for (const slide of s.slides) {
      if (slide && typeof slide === 'object' && typeof (slide as { mediaAssetId?: unknown }).mediaAssetId === 'string') {
        const val = String((slide as { mediaAssetId: string }).mediaAssetId).trim();
        if (val) ids.add(val);
      }
    }
  }
  if (Array.isArray(s.selectedAssetIds)) {
    for (const id of s.selectedAssetIds) {
      if (typeof id === 'string' && id.trim()) ids.add(id.trim());
    }
  }
  return Array.from(ids);
}

export function validateCmsSectionBlock(section: CmsSectionBlock): string[] {
  const errors: string[] = [];
  if (section.schemaVersion !== SUPPORTED_WEBSITE_SCHEMA_VERSION) {
    errors.push(`Section "${section.heading || section.type}" uses unsupported schema v${section.schemaVersion}.`);
  }
  if (containsUnsafeMarkup(section)) {
    errors.push(`Section "${section.heading || section.type}" contains prohibited HTML/script/iframe markup.`);
  }
  const s = section.settings || {};
  const urlKeys = ['bannerUrl', 'imageUrl'];
  for (const key of urlKeys) {
    if (typeof s[key] === 'string' && !isSafeCmsUrl(String(s[key]), true)) {
      errors.push(`Section "${section.heading || section.type}" contains an unsafe image URL.`);
    }
  }
  if (Array.isArray(s.slides)) {
    for (const slide of s.slides) {
      const slideUrl = (slide as { imageUrl?: string })?.imageUrl;
      if (slideUrl && !isSafeCmsUrl(slideUrl, true)) {
        errors.push(`Image carousel slide in "${section.heading || 'Carousel'}" has an unsafe URL.`);
      }
    }
  }
  if (Array.isArray(s.buttons)) {
    for (const btn of s.buttons) {
      const b = btn as { label?: string; linkType?: string; url?: string };
      if (b.linkType === 'external_url' && !isSafeCmsUrl(b.url, false)) {
        errors.push(`Button "${b.label || 'Link'}" must use a valid https:// external URL.`);
      }
    }
  }
  return errors;
}

export interface WebsitePublishValidationReport {
  valid: boolean;
  errors: string[];
  warnings: string[];
  referencedMediaAssetIds: string[];
  activePageCount: number;
}

export function validateWebsiteForPublish(params: {
  draft: WebsiteDraftConfig;
  pages: WebsitePage[];
  mediaAssets: MediaAsset[];
}): WebsitePublishValidationReport {
  const { draft, pages, mediaAssets } = params;
  const errors: string[] = [];
  const warnings: string[] = [];

  errors.push(...validateAppearanceSettings(draft.appearance));

  if (!isSafeCmsUrl(draft.seo.canonicalBaseUrl, false)) {
    errors.push('SEO canonical base URL must be a valid https:// URL.');
  }
  if (containsUnsafeMarkup(draft.seo)) {
    errors.push('SEO metadata contains prohibited markup.');
  }

  const activePages = pages.filter((p) => p.status !== 'archived');
  if (activePages.length === 0) {
    errors.push('At least one non-archived website page is required before publishing.');
  }

  const homepage = activePages.find((p) => p.id === draft.homepagePageId || p.isHomepage);
  if (!homepage) {
    errors.push('A non-archived Homepage must be selected before publishing.');
  }

  // Duplicate slug check across active pages
  const seenSlugs = new Set<string>();
  const activeSlugSet = new Set<string>();
  const activePageIdSet = new Set<string>();
  for (const page of activePages) {
    if (!isValidWebsiteSlug(page.slug)) {
      errors.push(`Page "${page.title}" has invalid URL slug "${page.slug}".`);
    }
    if (seenSlugs.has(page.slug)) {
      errors.push(`Duplicate active page slug "/${page.slug}" detected.`);
    }
    seenSlugs.add(page.slug);
    activeSlugSet.add(page.slug);
    activePageIdSet.add(page.id);

    for (const sec of page.draftSections || []) {
      errors.push(...validateCmsSectionBlock(sec));
    }
  }

  // Validate navigation links against active pages (bounded depth 1)
  if ((draft.navigation || []).length > 10) {
    errors.push('Top-level navigation cannot exceed 10 items.');
  }
  const validateNavItem = (item: Pick<WebsiteNavItem, 'label' | 'linkType' | 'pageId' | 'slug' | 'url' | 'visible'>, isChild = false) => {
    if (!item.visible) return;
    if (containsUnsafeMarkup(item.label)) {
      errors.push(`Navigation label "${item.label}" contains unsafe markup.`);
    }
    if (item.linkType === 'internal_page') {
      const targetExists = (item.pageId && activePageIdSet.has(item.pageId)) || (item.slug && activeSlugSet.has(item.slug));
      if (!targetExists) {
        errors.push(`Visible navigation link "${item.label}" points to an archived or missing page.`);
      }
    } else if (!isSafeCmsUrl(item.url, false)) {
      errors.push(`External navigation link "${item.label}" must start with https://.`);
    }
    if (!isChild && 'children' in item && Array.isArray((item as WebsiteNavItem).children)) {
      const children = (item as WebsiteNavItem).children || [];
      if (children.length > 10) {
        errors.push(`Dropdown menu under "${item.label}" exceeds the 10-item limit.`);
      }
      for (const ch of children) {
        validateNavItem(ch, true);
      }
    }
  };
  for (const nav of draft.navigation || []) {
    validateNavItem(nav, false);
  }

  // Check referenced media assets are present and non-archived
  const refAssetIds = new Set<string>();
  if (draft.appearance.logoAssetId) refAssetIds.add(draft.appearance.logoAssetId);
  if (draft.appearance.faviconAssetId) refAssetIds.add(draft.appearance.faviconAssetId);
  if (draft.seo.defaultSocialImageAssetId) refAssetIds.add(draft.seo.defaultSocialImageAssetId);
  for (const page of activePages) {
    if (page.seo.socialImageAssetId) refAssetIds.add(page.seo.socialImageAssetId);
    for (const sec of page.draftSections || []) {
      for (const mid of collectMediaAssetIdsFromSection(sec)) {
        refAssetIds.add(mid);
      }
    }
  }

  const assetMap = new Map(mediaAssets.map((a) => [a.id, a]));
  for (const aid of refAssetIds) {
    const found = assetMap.get(aid);
    if (!found) {
      errors.push(`Referenced media asset "${aid}" is missing from Central Media Library.`);
    } else if (found.status === 'archived') {
      errors.push(`Media asset "${found.title}" is archived and cannot be included in a published website release.`);
    } else if (found.status === 'draft') {
      warnings.push(`Media asset "${found.title}" is currently in draft status and will be auto-approved for public release on publish.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    referencedMediaAssetIds: Array.from(refAssetIds),
    activePageCount: activePages.length,
  };
}

export function buildPublicResultProjection(params: {
  result: CompetitionResult;
  actorUid: string;
  nowIso?: string;
}): PublicCompetitionResultProjection {
  const { result, actorUid, nowIso = new Date().toISOString() } = params;
  if (result.status !== 'published') {
    throw new Error('Only explicitly published official competition results may be projected to the public website.');
  }
  return {
    id: result.id,
    sourceResultId: result.id,
    eventId: result.eventId,
    eventTitle: result.eventTitle,
    ...(result.roundName ? { roundName: result.roundName } : {}),
    scope: result.scope,
    publishedAt: result.publishedAt || nowIso,
    ...(result.sessionId ? { sessionId: result.sessionId } : {}),
    ...(result.sessionLabel ? { sessionLabel: result.sessionLabel } : {}),
    winners: (result.rows || [])
      .filter((r) => r.placement === 'winner' || r.placement === 'runner_up' || r.placement === 'third_place' || r.rank <= 3)
      .slice(0, 10)
      .map((r) => ({
        rank: r.rank,
        displayName: r.displayName,
        ...(r.placement ? { placement: r.placement } : {}),
        ...(r.teamName ? { teamName: r.teamName } : {}),
      })),
    approvedByUid: actorUid,
    updatedAt: nowIso,
  };
}

export function buildSitemapUrls(releaseOrManifest: Pick<WebsiteRelease, 'sitemapEntries'> | null, baseUrl: string): string[] {
  if (!releaseOrManifest) return [];
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return (releaseOrManifest.sitemapEntries || [])
    .filter((entry) => !entry.noIndex)
    .map((entry) => (entry.isHomepage ? `${cleanBase}/` : `${cleanBase}/${entry.slug}`));
}

export async function maybeCompressImageForCms(
  file: File,
  maxWidth = 1600,
  quality = 0.84,
): Promise<{ file: File; width?: number; height?: number; compressed: boolean }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    return { file, compressed: false };
  }
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') {
    return { file, compressed: false };
  }
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const scale = width > maxWidth ? maxWidth / width : 1;
    const targetW = Math.round(width * scale);
    const targetH = Math.round(height * scale);

    if (scale === 1 && file.size <= 350 * 1024) {
      bitmap.close();
      return { file, width, height, compressed: false };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return { file, width, height, compressed: false };
    }
    ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    bitmap.close();

    const targetType = file.type === 'image/png' && file.size < 900 * 1024 ? 'image/png' : 'image/webp';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, targetType, quality));
    if (!blob || blob.size >= file.size) {
      return { file, width, height, compressed: false };
    }
    const ext = targetType === 'image/png' ? 'png' : 'webp';
    const nextName = file.name.replace(/\.[^.]+$/, '') + `.${ext}`;
    return {
      file: new File([blob], nextName, { type: targetType }),
      width: targetW,
      height: targetH,
      compressed: true,
    };
  } catch {
    return { file, compressed: false };
  }
}
