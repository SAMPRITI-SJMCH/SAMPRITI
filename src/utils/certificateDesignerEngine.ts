import { canonicalStringify } from '@/config/continuityEngine';
import { ALLOWED_CREDENTIAL_PLACEHOLDERS, validateCertificateTemplateElements } from '@/utils/credentialsEngine';
import type {
  CertificateTemplateElement,
  CertificateTemplateLayout,
  CertificateTemplateRecord,
  PortableCertificateTemplatePackage,
} from '@/types/domain';

export const PX_PER_MM_AT_96_DPI = 96 / 25.4;
export const FIRESTORE_TEMPLATE_WARN_BYTES = 700 * 1024;
export const FIRESTORE_TEMPLATE_MAX_BYTES = 900 * 1024;
export const MAX_EMBEDDED_IMAGE_BYTES = 350 * 1024;
export const SAMPLE_WATERMARK_TEXT = 'SAMPLE — NOT VALID FOR OFFICIAL USE';

export interface PlaceholderMeta {
  key: string;
  label: string;
  description?: string;
  group: 'Recipient' | 'Achievement' | 'Institution' | 'Signatories' | 'Verification';
  sampleShort: string;
  sampleLong: string;
}

export type PreviewScenarioId =
  | 'short'
  | 'long'
  | 'long_indian'
  | 'exceptionally_long'
  | 'long_competition'
  | 'long_contribution'
  | 'missing_optional';

export const PREVIEW_SCENARIOS: ReadonlyArray<{ id: PreviewScenarioId; label: string }> = [
  { id: 'short', label: 'Short Name' },
  { id: 'long_indian', label: 'Long Indian Name' },
  { id: 'exceptionally_long', label: 'Exceptionally Long Name' },
  { id: 'long_competition', label: 'Long Competition Title' },
  { id: 'long_contribution', label: 'Long Contribution' },
  { id: 'missing_optional', label: 'Missing Optional Data' },
];

export const PLACEHOLDER_CATALOG: PlaceholderMeta[] = [
  { key: 'recipientName', label: 'Recipient Full Name', description: 'Full printed name of the recipient.', group: 'Recipient', sampleShort: 'Ananya Mohanty', sampleLong: 'Dr. Subham Priyadarshan Pattanayak-Mohanty' },
  { key: 'preferredDisplayName', label: 'Preferred Display Name', description: 'Preferred name for informal certificates.', group: 'Recipient', sampleShort: 'A. Mohanty', sampleLong: 'Subham P. Pattanayak' },
  { key: 'membershipReference', label: 'Membership Reference', description: 'Society member identifier (non-private).', group: 'Recipient', sampleShort: 'SMP-M-2026-014', sampleLong: 'SMP-M-2026-0148-SJMCH' },
  { key: 'recipientDesignation', label: 'Institutional Designation', description: 'Role or title held during the session.', group: 'Recipient', sampleShort: 'Editorial Member', sampleLong: 'Senior Editorial Coordinator & Peer Reviewer' },
  { key: 'academicSession', label: 'Academic Session', description: 'Academic year / session cycle.', group: 'Achievement', sampleShort: '2026-27', sampleLong: '2026–2027' },
  { key: 'sessionLabel', label: 'Session Label', description: 'Formatted session display label.', group: 'Achievement', sampleShort: '2026-27', sampleLong: '2026–27 Annual Term' },
  { key: 'categoryLabel', label: 'Certificate Category', description: 'Category such as Participation or Achievement.', group: 'Achievement', sampleShort: 'Participation', sampleLong: 'Editorial & Research Contribution' },
  { key: 'title', label: 'Certificate Title', description: 'Main heading printed on the certificate.', group: 'Achievement', sampleShort: 'Certificate of Participation', sampleLong: 'Certificate of Distinguished Institutional Recognition' },
  { key: 'eventName', label: 'Event Name', description: 'Workshop, seminar, or society event title.', group: 'Achievement', sampleShort: 'Annual Symposium', sampleLong: 'Annual Medical Writing & Research Methodology Symposium 2026' },
  { key: 'competitionName', label: 'Competition Name', description: 'Name of the judged competition.', group: 'Achievement', sampleShort: 'Essay Competition', sampleLong: 'Inter-Batch Clinical Reflection & Medical Essay Competition 2026' },
  { key: 'positionRank', label: 'Position or Rank', description: 'Finalized prize or placement.', group: 'Achievement', sampleShort: 'First Position', sampleLong: 'First Runner-Up (Special Jury Commendation)' },
  { key: 'projectName', label: 'Project Name', description: 'Society project or publication edition.', group: 'Achievement', sampleShort: 'Winter Newsletter', sampleLong: 'SAMPRITI Winter Edition Newsletter & Digital Archive' },
  { key: 'contributionDescription', label: 'Contribution Description', description: 'Short summary of verified contribution.', group: 'Achievement', sampleShort: 'editorial proofreading and layout coordination', sampleLong: 'exemplary dedication across manuscript screening, peer proofreading, visual layout coordination, and timely editorial compilation throughout the academic term' },
  { key: 'publicationTitle', label: 'Publication Title', description: 'Journal issue, magazine, or article title.', group: 'Achievement', sampleShort: 'SAMPRITI Vol. IV', sampleLong: 'SAMPRITI Annual Journal Volume IV, Issue 2 (Winter Edition)' },
  { key: 'servicePeriod', label: 'Service Period', description: 'Duration of society service.', group: 'Achievement', sampleShort: '2026-27', sampleLong: 'July 2026 – June 2027' },
  { key: 'citation', label: 'Citation Body', description: 'Core recognition sentence (without trailing period).', group: 'Achievement', sampleShort: 'for active participation and valuable contribution to the society', sampleLong: 'in sincere recognition of outstanding intellectual contribution, editorial integrity, and collaborative leadership rendered to SAMPRITI Journal Society' },
  { key: 'societyName', label: 'Society Name', description: 'Official society title.', group: 'Institution', sampleShort: 'SAMPRITI Journal Society', sampleLong: 'SAMPRITI — The Journal Society' },
  { key: 'institutionName', label: 'Institution Name', description: 'College / hospital name.', group: 'Institution', sampleShort: 'SJMC&H, Puri', sampleLong: 'Shri Jagannath Medical College & Hospital, Puri' },
  { key: 'institutionHeader', label: 'Header Line', description: 'Top heading line.', group: 'Institution', sampleShort: 'SAMPRITI — JOURNAL SOCIETY', sampleLong: 'SAMPRITI — JOURNAL SOCIETY' },
  { key: 'institutionSubheader', label: 'Subheader Line', description: 'Institution subtitle line.', group: 'Institution', sampleShort: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI', sampleLong: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI' },
  { key: 'signatoryName1', label: 'Signatory 1 Name', description: 'Name of first session signatory.', group: 'Signatories', sampleShort: 'Serving Secretary', sampleLong: 'Name of Serving Secretary' },
  { key: 'signatoryDesignation1', label: 'Signatory 1 Designation', description: 'Designation of first signatory.', group: 'Signatories', sampleShort: 'Secretary, SAMPRITI', sampleLong: 'Secretary, SAMPRITI' },
  { key: 'signatoryName2', label: 'Signatory 2 Name', description: 'Name of second session signatory.', group: 'Signatories', sampleShort: 'Assistant Secretary', sampleLong: 'Name of Assistant Secretary' },
  { key: 'signatoryDesignation2', label: 'Signatory 2 Designation', description: 'Designation of second signatory.', group: 'Signatories', sampleShort: 'Assistant Secretary, SAMPRITI', sampleLong: 'Assistant Secretary, SAMPRITI' },
  { key: 'issueDate', label: 'Issue Date', description: 'Date printed on the issued certificate.', group: 'Verification', sampleShort: '19 Dec 2026', sampleLong: '19 December 2026' },
  { key: 'referenceNumber', label: 'Reference Number', description: 'Unique sequential reference code.', group: 'Verification', sampleShort: 'SAMPLE-REF-0000', sampleLong: 'SMP/2026-27/CERT/SAMPLE' },
  { key: 'verificationId', label: 'Verification ID', description: 'Internal verification identifier.', group: 'Verification', sampleShort: 'SAMPLE-NOT-ACTIVE', sampleLong: 'SAMPLE-PREVIEW-ID-NOT-ACTIVE' },
];

export interface CertificateWordingPreset {
  id: string;
  label: string;
  categoryKey: string;
  text: string;
}

export const CERTIFICATE_WORDING_PRESETS: ReadonlyArray<CertificateWordingPreset> = [
  { id: 'participation', label: 'Participation', categoryKey: 'participation', text: 'For active participation in {{eventName}} held during the academic session {{academicSession}}.' },
  { id: 'achievement', label: 'Achievement', categoryKey: 'achievement', text: 'In recognition of outstanding achievement in {{eventName}} during the academic session {{academicSession}}.' },
  { id: 'position', label: '1st / 2nd / 3rd Position', categoryKey: 'competition_winner', text: 'For securing {{positionRank}} in {{competitionName}} held during the academic session {{academicSession}}.' },
  { id: 'editorial', label: 'Editorial Contribution', categoryKey: 'editorial_contribution', text: 'In appreciation of dedicated editorial contribution towards {{publicationTitle}} during the academic session {{academicSession}}.' },
  { id: 'research', label: 'Research Contribution', categoryKey: 'research_contribution', text: 'In recognition of valuable research contribution on {{publicationTitle}} during the academic session {{academicSession}}.' },
  { id: 'publication', label: 'Publication Contribution', categoryKey: 'publication_contribution', text: 'For contributing as author/editor to {{publicationTitle}}, published during {{academicSession}}.' },
  { id: 'membership', label: 'Membership', categoryKey: 'membership', text: 'Is an active member of {{societyName}}, {{institutionName}}, for the academic session {{academicSession}}.' },
  { id: 'volunteer', label: 'Volunteer Service', categoryKey: 'volunteer_service', text: 'In recognition of commendable volunteer service for {{eventName}} during the academic session {{academicSession}}.' },
  { id: 'leadership', label: 'Leadership', categoryKey: 'leadership_office_bearer', text: 'In recognition of dedicated leadership as {{recipientDesignation}} during the service period {{servicePeriod}}.' },
  { id: 'appreciation', label: 'Appreciation', categoryKey: 'appreciation', text: 'With sincere appreciation for {{contributionDescription}} during the academic session {{academicSession}}.' },
  { id: 'distinguished', label: 'Distinguished Service', categoryKey: 'active_service', text: 'For distinguished and sustained service to {{societyName}} during the academic session {{academicSession}}.' },
  { id: 'project', label: 'Project Completion', categoryKey: 'project_completion', text: 'For successfully completing {{projectName}} during the academic session {{academicSession}}.' },
];

export function formatFriendlyFieldToken(key: string): string {
  const found = PLACEHOLDER_CATALOG.find((p) => p.key === key);
  return found ? `[${found.label}]` : `[${key}]`;
}

export function buildSamplePlaceholderData(mode: PreviewScenarioId = 'short'): Record<string, string> {
  const isLong = mode === 'long' || mode === 'long_indian' || mode === 'long_competition' || mode === 'long_contribution' || mode === 'exceptionally_long';
  const map: Record<string, string> = {};
  for (const item of PLACEHOLDER_CATALOG) {
    map[item.key] = isLong ? item.sampleLong : item.sampleShort;
  }
  if (mode === 'exceptionally_long') {
    map.recipientName = 'Dr. Subham Priyadarshan Pattanayak-Mohanty Bhattacharyya';
  }
  if (mode === 'missing_optional') {
    map.recipientDesignation = '';
    map.membershipReference = '';
    map.eventName = '';
    map.positionRank = '';
    map.publicationTitle = '';
    map.citation = '';
  }
  return map;
}

/**
 * Cleans up duplicated punctuation (e.g., ". during", "..", " ,") and dangling whitespace
 * caused by combining optional dynamic fields with static sentence templates.
 */
export function sanitizeInterpolatedSentence(raw: string): string {
  return raw
    .replace(/\.\s+(during|for|in|towards|held|of|at|on|with|by)\b/gi, ' $1')
    .replace(/\.{2,}/g, '.')
    .replace(/,{2,}/g, ',')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+(during|for|towards|held|in|of)\s*\.$/i, '.')
    .trim();
}

export function interpolateTemplateText(raw: string, values: Record<string, string>): string {
  const replaced = raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) => {
    if (!ALLOWED_CREDENTIAL_PLACEHOLDERS.has(key)) return match;
    return values[key] ?? '';
  });
  return sanitizeInterpolatedSentence(replaced);
}

/**
 * Detects characters outside standard Latin-1/WinAnsi (such as Odia or Devanagari/Hindi)
 * so administrators get an honest warning before PDF export.
 */
export function detectUnsupportedPdfCharacters(text: string): { hasUnsupported: boolean; scripts: string[] } {
  const scripts: string[] = [];
  if (/[\u0B00-\u0B7F]/.test(text)) scripts.push('Odia');
  if (/[\u0900-\u097F]/.test(text)) scripts.push('Hindi/Devanagari');
  if (/[^\x00-\xFF\u2010-\u2027\u2030-\u205E\u20AC]/.test(text) && scripts.length === 0) {
    scripts.push('Non-Latin Unicode');
  }
  return { hasUnsupported: scripts.length > 0, scripts };
}

export function estimateEffectiveDpi(params: {
  pixelWidth?: number;
  pixelHeight?: number;
  pageWidthMm: number;
  pageHeightMm: number;
}): number | null {
  if (!params.pixelWidth || !params.pixelHeight || params.pageWidthMm <= 0 || params.pageHeightMm <= 0) {
    return null;
  }
  const dpiX = params.pixelWidth / (params.pageWidthMm / 25.4);
  const dpiY = params.pixelHeight / (params.pageHeightMm / 25.4);
  return Math.round(Math.min(dpiX, dpiY));
}

export type AlignmentMode =
  | 'left'
  | 'center'
  | 'right'
  | 'top'
  | 'middle'
  | 'bottom'
  | 'center_page';

export function alignElements(params: {
  elements: CertificateTemplateElement[];
  selectedIds: string[];
  mode: AlignmentMode;
  pageWidthMm: number;
  pageHeightMm: number;
  relativeToPage?: boolean;
}): CertificateTemplateElement[] {
  const targets = params.elements.filter((el) => params.selectedIds.includes(el.id) && !el.locked);
  if (targets.length === 0) return params.elements;

  const usePage = params.relativeToPage || targets.length === 1 || params.mode === 'center_page';
  const minX = usePage ? 0 : Math.min(...targets.map((e) => e.xMm));
  const maxX = usePage ? params.pageWidthMm : Math.max(...targets.map((e) => e.xMm + e.widthMm));
  const minY = usePage ? 0 : Math.min(...targets.map((e) => e.yMm));
  const maxY = usePage ? params.pageHeightMm : Math.max(...targets.map((e) => e.yMm + (e.heightMm ?? 12)));

  return params.elements.map((el) => {
    if (!params.selectedIds.includes(el.id) || el.locked) return el;
    const h = el.heightMm ?? 12;
    switch (params.mode) {
      case 'left':
        return { ...el, xMm: Number(minX.toFixed(1)) };
      case 'center':
        return { ...el, xMm: Number(((minX + maxX) / 2 - el.widthMm / 2).toFixed(1)) };
      case 'right':
        return { ...el, xMm: Number((maxX - el.widthMm).toFixed(1)) };
      case 'top':
        return { ...el, yMm: Number(minY.toFixed(1)) };
      case 'middle':
        return { ...el, yMm: Number(((minY + maxY) / 2 - h / 2).toFixed(1)) };
      case 'bottom':
        return { ...el, yMm: Number((maxY - h).toFixed(1)) };
      case 'center_page':
        return {
          ...el,
          xMm: Number((params.pageWidthMm / 2 - el.widthMm / 2).toFixed(1)),
          yMm: Number((params.pageHeightMm / 2 - h / 2).toFixed(1)),
        };
      default:
        return el;
    }
  });
}

export function distributeElements(params: {
  elements: CertificateTemplateElement[];
  selectedIds: string[];
  axis: 'horizontal' | 'vertical';
}): CertificateTemplateElement[] {
  const targets = params.elements
    .filter((el) => params.selectedIds.includes(el.id) && !el.locked)
    .sort((a, b) => (params.axis === 'horizontal' ? a.xMm - b.xMm : a.yMm - b.yMm));
  if (targets.length < 3) return params.elements;

  const first = targets[0];
  const last = targets[targets.length - 1];
  const updates = new Map<string, { xMm?: number; yMm?: number }>();

  if (params.axis === 'horizontal') {
    const start = first.xMm;
    const end = last.xMm;
    const step = (end - start) / (targets.length - 1);
    targets.forEach((t, idx) => updates.set(t.id, { xMm: Number((start + idx * step).toFixed(1)) }));
  } else {
    const start = first.yMm;
    const end = last.yMm;
    const step = (end - start) / (targets.length - 1);
    targets.forEach((t, idx) => updates.set(t.id, { yMm: Number((start + idx * step).toFixed(1)) }));
  }

  return params.elements.map((el) => {
    const u = updates.get(el.id);
    return u ? { ...el, ...u } : el;
  });
}

export function matchElementsSize(params: {
  elements: CertificateTemplateElement[];
  selectedIds: string[];
  dimension: 'width' | 'height';
}): CertificateTemplateElement[] {
  const targets = params.elements.filter((el) => params.selectedIds.includes(el.id) && !el.locked);
  if (targets.length < 2) return params.elements;
  const ref = targets[0];
  return params.elements.map((el) => {
    if (!params.selectedIds.includes(el.id) || el.locked) return el;
    return params.dimension === 'width'
      ? { ...el, widthMm: ref.widthMm }
      : { ...el, heightMm: ref.heightMm ?? 12 };
  });
}

export function groupElements(
  elements: CertificateTemplateElement[],
  selectedIds: string[],
): { elements: CertificateTemplateElement[]; groupId: string | null } {
  const eligible = elements.filter((el) => selectedIds.includes(el.id) && !el.locked);
  if (eligible.length < 2) return { elements, groupId: null };
  const groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    groupId,
    elements: elements.map((el) =>
      selectedIds.includes(el.id) && !el.locked ? { ...el, groupId } : el,
    ),
  };
}

export function ungroupElements(
  elements: CertificateTemplateElement[],
  selectedIds: string[],
): CertificateTemplateElement[] {
  const groupIds = new Set(
    elements
      .filter((el) => selectedIds.includes(el.id) && el.groupId)
      .map((el) => el.groupId!),
  );
  if (groupIds.size === 0) return elements;
  return elements.map((el) => {
    if (!el.groupId || !groupIds.has(el.groupId)) return el;
    const { groupId: _removed, ...rest } = el;
    void _removed;
    return rest;
  });
}

export function reorderElementZ(
  elements: CertificateTemplateElement[],
  elementId: string,
  action: 'forward' | 'backward' | 'front' | 'back',
): CertificateTemplateElement[] {
  const idx = elements.findIndex((e) => e.id === elementId);
  if (idx < 0) return elements;
  const copy = [...elements];
  const [item] = copy.splice(idx, 1);
  if (action === 'front') copy.push(item);
  else if (action === 'back') copy.unshift(item);
  else if (action === 'forward') copy.splice(Math.min(copy.length, idx + 1), 0, item);
  else copy.splice(Math.max(0, idx - 1), 0, item);
  return copy.map((el, i) => ({ ...el, zIndex: i }));
}

export function cloneElementsWithFreshIds(
  source: CertificateTemplateElement[],
  offsetMm = 6,
): CertificateTemplateElement[] {
  const groupMap = new Map<string, string>();
  const stamp = Date.now().toString(36);
  return source.map((el, idx) => {
    let nextGroupId = el.groupId;
    if (el.groupId) {
      if (!groupMap.has(el.groupId)) {
        groupMap.set(el.groupId, `grp_${stamp}_${idx}`);
      }
      nextGroupId = groupMap.get(el.groupId);
    }
    return {
      ...el,
      id: `${el.type}_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      xMm: Number((el.xMm + offsetMm).toFixed(1)),
      yMm: Number((el.yMm + offsetMm).toFixed(1)),
      locked: false,
      ...(nextGroupId ? { groupId: nextGroupId } : {}),
    };
  });
}

export function stripDecorativeBackgroundElements(
  elements: CertificateTemplateElement[],
): CertificateTemplateElement[] {
  return elements.filter(
    (el) =>
      el.type !== 'border_frame' &&
      !(el.type === 'rect' && (el.widthMm >= 180 || (el.heightMm ?? 0) >= 180)),
  );
}

export function getPageDimensionsMm(layout: Pick<CertificateTemplateLayout, 'pageSize' | 'orientation' | 'customWidthMm' | 'customHeightMm'>): {
  widthMm: number;
  heightMm: number;
} {
  if (layout.pageSize === 'custom' && layout.customWidthMm && layout.customHeightMm) {
    return {
      widthMm: Math.min(450, Math.max(80, layout.customWidthMm)),
      heightMm: Math.min(450, Math.max(80, layout.customHeightMm)),
    };
  }
  return layout.orientation === 'portrait'
    ? { widthMm: 210, heightMm: 297 }
    : { widthMm: 297, heightMm: 210 };
}

export function mmToPx(mm: number, scale = 1): number {
  return mm * PX_PER_MM_AT_96_DPI * scale;
}

export function pxToMm(px: number, scale = 1): number {
  return px / (PX_PER_MM_AT_96_DPI * Math.max(0.05, scale));
}

export function snapValueMm(val: number, gridMm: number, targets: number[], thresholdMm = 2.5): number {
  for (const t of targets) {
    if (Math.abs(val - t) <= thresholdMm) return Number(t.toFixed(1));
  }
  if (gridMm > 0) {
    return Number((Math.round(val / gridMm) * gridMm).toFixed(1));
  }
  return Number(val.toFixed(1));
}

export function estimateSerializedBytes(value: unknown): number {
  const str = JSON.stringify(value);
  return new TextEncoder().encode(str).length;
}

export function estimateWrappedLines(text: string, widthMm: number, fontSizePt: number): number {
  if (!text) return 1;
  // Conservative Helvetica/Times average glyph width ~0.52 * fontSizePt (1pt = 0.3528mm)
  const avgCharWidthMm = Math.max(0.8, fontSizePt * 0.3528 * 0.52);
  const charsPerLine = Math.max(1, Math.floor(widthMm / avgCharWidthMm));
  return text
    .split(/\r?\n/)
    .reduce((acc, para) => acc + Math.max(1, Math.ceil(para.length / charsPerLine)), 0);
}

export function computeAutoFittedFontSize(params: {
  text: string;
  widthMm: number;
  heightMm: number;
  baseFontSize: number;
  lineHeight?: number;
  minFontSize?: number;
}): number {
  const minPt = params.minFontSize ?? 8;
  const lh = params.lineHeight ?? 1.25;
  let pt = params.baseFontSize;
  while (pt > minPt) {
    const lines = estimateWrappedLines(params.text, params.widthMm, pt);
    const totalHeightMm = lines * (pt * 0.3528 * lh);
    if (totalHeightMm <= params.heightMm) break;
    pt -= 1;
  }
  return Math.max(minPt, pt);
}

export type ValidationSeverity = 'error' | 'warning';

export interface TemplateValidationFinding {
  id: string;
  severity: ValidationSeverity;
  code: string;
  message: string;
  elementId?: string;
  suggestedFix?: string;
}

export interface TemplateValidationReport {
  valid: boolean;
  blockingErrors: TemplateValidationFinding[];
  warnings: TemplateValidationFinding[];
  serializedBytes: number;
}

const ALLOWED_IMAGE_DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const UNSAFE_DATA_OR_SCRIPT_RE = /<\s*\/?\s*[a-z!][^>]*>|javascript:|on\w+\s*=|data:text\/html|data:image\/svg\+xml/i;

export function validateTemplateForPublish(
  template: CertificateTemplateRecord,
): TemplateValidationReport {
  const findings: TemplateValidationFinding[] = [];
  const { widthMm, heightMm } = getPageDimensionsMm(template.layout);
  const safeMargin = template.layout.safeMarginMm ?? template.layout.marginMm ?? 10;

  if (!template.name.trim()) {
    findings.push({ id: 'name_missing', severity: 'error', code: 'NAME_REQUIRED', message: 'Template name is required.' });
  }
  if (!template.footerDisclaimer.trim()) {
    findings.push({ id: 'disclaimer_missing', severity: 'error', code: 'DISCLAIMER_REQUIRED', message: 'Governance verification disclaimer text is required.' });
  }

  const baseElCheck = validateCertificateTemplateElements(template.elements);
  if (!baseElCheck.valid) {
    baseElCheck.errors.forEach((msg, i) => {
      findings.push({ id: `el_err_${i}`, severity: 'error', code: 'ELEMENT_INVALID', message: msg });
    });
  }

  if (template.layout.backgroundImageDataUrl) {
    if (!ALLOWED_IMAGE_DATA_URI_RE.test(template.layout.backgroundImageDataUrl)) {
      findings.push({
        id: 'bg_invalid',
        severity: 'error',
        code: 'INVALID_BACKGROUND_ASSET',
        message: 'Background image must be a validated PNG, JPEG, or WebP data URI (SVG/HTML data URIs are blocked for security).',
      });
    }
    const bgBytes = template.layout.backgroundImageDataUrl.length;
    if (bgBytes > MAX_EMBEDDED_IMAGE_BYTES * 1.4) {
      findings.push({
        id: 'bg_large',
        severity: 'warning',
        code: 'LARGE_BACKGROUND_ASSET',
        message: 'Embedded background image is large. Compress further to stay well within Firestore document size limits.',
        suggestedFix: 'Re-import with tighter compression.',
      });
    }
    const dpi = estimateEffectiveDpi({
      pixelWidth: template.layout.backgroundImageNaturalWidth,
      pixelHeight: template.layout.backgroundImageNaturalHeight,
      pageWidthMm: widthMm,
      pageHeightMm: heightMm,
    });
    if (dpi !== null && dpi < 140) {
      findings.push({
        id: 'bg_low_dpi',
        severity: 'warning',
        code: 'LOW_PRINT_RESOLUTION',
        message: `Background image effective print resolution is ~${dpi} DPI (below 140 DPI). Prints may look soft.`,
        suggestedFix: 'Upload a higher-resolution PNG/JPEG background.',
      });
    }
    if (template.layout.backgroundImageFit === 'stretch') {
      findings.push({
        id: 'bg_stretch',
        severity: 'warning',
        code: 'BACKGROUND_STRETCHED',
        message: 'Background image uses Stretch mode, which may distort aspect ratio.',
        suggestedFix: 'Switch Fit Mode to Cover or Contain.',
      });
    }
  }

  const hasRecipientPlaceholder = template.elements.some(
    (el) => el.text && /\{\{\s*(recipientName|preferredDisplayName)\s*\}\}/.test(el.text),
  );
  if (!hasRecipientPlaceholder) {
    findings.push({
      id: 'missing_recipient',
      severity: 'error',
      code: 'MISSING_RECIPIENT_FIELD',
      message: 'Template must include a {{recipientName}} or {{preferredDisplayName}} placeholder.',
    });
  }

  const hasQr = template.elements.some((el) => el.type === 'qr_box' && !el.hidden);
  if (!hasQr) {
    findings.push({
      id: 'missing_qr',
      severity: 'warning',
      code: 'MISSING_QR_BOX',
      message: 'No verification QR placeholder is placed on the canvas.',
    });
  }

  if (!template.signatorySlots || template.signatorySlots.length === 0) {
    findings.push({
      id: 'missing_signatory',
      severity: 'warning',
      code: 'MISSING_SIGNATORY',
      message: 'No signatory slot is configured on this template.',
    });
  }

  const longSample = buildSamplePlaceholderData('long');
  const importantBoxes: Array<{ id: string; x1: number; y1: number; x2: number; y2: number }> = [];

  for (const el of template.elements) {
    if (el.hidden) continue;
    const h = el.heightMm ?? 12;

    if (el.imageDataUrl && !ALLOWED_IMAGE_DATA_URI_RE.test(el.imageDataUrl)) {
      findings.push({
        id: `img_bad_${el.id}`,
        severity: 'error',
        code: 'INVALID_IMAGE_ASSET',
        elementId: el.id,
        message: `Image element "${el.label || el.id}" must use PNG, JPEG, or WebP.`,
      });
    }
    if (el.text && UNSAFE_DATA_OR_SCRIPT_RE.test(el.text)) {
      findings.push({
        id: `unsafe_${el.id}`,
        severity: 'error',
        code: 'UNSAFE_CONTENT',
        elementId: el.id,
        message: `Element "${el.label || el.id}" contains unsafe HTML, SVG, or script syntax.`,
      });
    }
    if (el.xMm < 0 || el.yMm < 0 || el.xMm + el.widthMm > widthMm + 0.5 || el.yMm + h > heightMm + 0.5) {
      findings.push({
        id: `offpage_${el.id}`,
        severity: 'error',
        code: 'OFF_PAGE_ELEMENT',
        elementId: el.id,
        message: `Element "${el.label || el.id}" extends outside the page boundary (${widthMm}×${heightMm} mm).`,
      });
    } else if (
      el.type !== 'border_frame' &&
      (el.xMm < safeMargin - 0.5 ||
        el.yMm < safeMargin - 0.5 ||
        el.xMm + el.widthMm > widthMm - safeMargin + 0.5 ||
        el.yMm + h > heightMm - safeMargin + 0.5)
    ) {
      findings.push({
        id: `margin_${el.id}`,
        severity: 'warning',
        code: 'SAFE_MARGIN_WARNING',
        elementId: el.id,
        message: `Element "${el.label || el.id}" sits outside the ${safeMargin} mm safe printing margin.`,
      });
    }

    if (el.type === 'text' || el.type === 'heading') {
      const renderedLong = interpolateTemplateText(el.text || '', longSample);
      const fontSize = el.fontSize || 12;
      const lh = el.lineHeight || 1.25;
      const lines = estimateWrappedLines(renderedLong, el.widthMm, fontSize);
      const estHeight = lines * (fontSize * 0.3528 * lh);
      if (el.heightMm && estHeight > el.heightMm * 1.15 && !el.autoFit) {
        findings.push({
          id: `overflow_${el.id}`,
          severity: 'warning',
          code: 'TEXT_OVERFLOW_LONG_NAME',
          elementId: el.id,
          message: `Element "${el.label || el.id}" may overflow with long recipient names/text. Enable Auto-Fit or increase height.`,
        });
      }
      if (/\{\{\s*(recipientName|referenceNumber)\s*\}\}/.test(el.text || '')) {
        importantBoxes.push({ id: el.id, x1: el.xMm, y1: el.yMm, x2: el.xMm + el.widthMm, y2: el.yMm + h });
      }
      const scriptCheck = detectUnsupportedPdfCharacters(el.text || '');
      if (scriptCheck.hasUnsupported) {
        findings.push({
          id: `unicode_${el.id}`,
          severity: 'warning',
          code: 'UNSUPPORTED_PDF_SCRIPT',
          elementId: el.id,
          message: `Element "${el.label || el.id}" contains ${scriptCheck.scripts.join(', ')} characters. Standard PDF fonts may not shape these scripts correctly.`,
          suggestedFix: 'Use Latin script text until Indic font embedding is enabled.',
        });
      }
    }

    if (el.type === 'qr_box') {
      if (el.widthMm < 14 || h < 14) {
        findings.push({
          id: `qr_small_${el.id}`,
          severity: 'warning',
          code: 'QR_TOO_SMALL',
          elementId: el.id,
          message: 'QR verification box is smaller than 14×14 mm and may not scan reliably in print.',
        });
      }
      importantBoxes.push({ id: el.id, x1: el.xMm, y1: el.yMm, x2: el.xMm + el.widthMm, y2: el.yMm + h });
    }
  }

  // Overlap check across critical fields (recipient, reference, QR)
  for (let i = 0; i < importantBoxes.length; i += 1) {
    for (let j = i + 1; j < importantBoxes.length; j += 1) {
      const a = importantBoxes[i];
      const b = importantBoxes[j];
      const overlaps = a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
      if (overlaps) {
        findings.push({
          id: `overlap_${a.id}_${b.id}`,
          severity: 'warning',
          code: 'OVERLAPPING_FIELDS',
          message: `Important fields (${a.id} and ${b.id}) overlap on the canvas.`,
        });
      }
    }
  }

  const serializedBytes = estimateSerializedBytes(template);
  if (serializedBytes > FIRESTORE_TEMPLATE_MAX_BYTES) {
    findings.push({
      id: 'size_block',
      severity: 'error',
      code: 'DOCUMENT_SIZE_EXCEEDED',
      message: `Template payload is ${(serializedBytes / 1024).toFixed(0)} KB, exceeding the safe ${FIRESTORE_TEMPLATE_MAX_BYTES / 1024} KB Firestore limit.`,
    });
  } else if (serializedBytes > FIRESTORE_TEMPLATE_WARN_BYTES) {
    findings.push({
      id: 'size_warn',
      severity: 'warning',
      code: 'DOCUMENT_SIZE_WARNING',
      message: `Template payload is ${(serializedBytes / 1024).toFixed(0)} KB. Consider compressing images further.`,
    });
  }

  const blockingErrors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warning');
  return {
    valid: blockingErrors.length === 0,
    blockingErrors,
    warnings,
    serializedBytes,
  };
}

async function computeSha256Hex(payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalStringify(payload));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function exportPortableTemplatePackage(
  template: CertificateTemplateRecord,
): Promise<PortableCertificateTemplatePackage> {
  // Never export private signature images or recipient personal data.
  const sanitizedElements: CertificateTemplateElement[] = template.elements.map((el) => {
    const copy = { ...el };
    if (copy.imageDataUrl && /signature/i.test(copy.label || copy.id)) {
      delete copy.imageDataUrl;
    }
    return copy;
  });

  const body: PortableCertificateTemplatePackage['template'] = {
    name: template.name,
    description: template.description,
    kind: template.kind,
    categoryKey: template.categoryKey,
    orientation: template.orientation,
    layout: { ...template.layout },
    elements: sanitizedElements,
    signatorySlots: template.signatorySlots.map((s) => ({ ...s })),
    footerDisclaimer: template.footerDisclaimer,
    ...(template.tags ? { tags: [...template.tags] } : {}),
  };

  const checksumSha256 = await computeSha256Hex(body);
  return {
    packageFormat: 'sampriti-certificate-template',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    checksumSha256,
    template: body,
  };
}

export async function validateAndImportPortableTemplatePackage(
  rawJson: string,
  actor: { uid: string; name: string },
  newId: string,
): Promise<{ ok: boolean; template?: CertificateTemplateRecord; error?: string }> {
  if (rawJson.length > 1_200_000) {
    return { ok: false, error: 'Template package exceeds the 1.2 MB import limit.' };
  }
  let parsed: PortableCertificateTemplatePackage;
  try {
    parsed = JSON.parse(rawJson) as PortableCertificateTemplatePackage;
  } catch {
    return { ok: false, error: 'Invalid JSON syntax in template package.' };
  }
  if (parsed.packageFormat !== 'sampriti-certificate-template') {
    return { ok: false, error: 'Unrecognized template package format.' };
  }
  if (parsed.schemaVersion !== 1) {
    return { ok: false, error: `Unsupported template schema version: ${String(parsed.schemaVersion)}.` };
  }
  if (!parsed.template || typeof parsed.template !== 'object') {
    return { ok: false, error: 'Missing template definition in package.' };
  }
  const actualChecksum = await computeSha256Hex(parsed.template);
  if (parsed.checksumSha256 !== actualChecksum) {
    return { ok: false, error: 'Template integrity checksum mismatch. File may be corrupted or modified.' };
  }

  const now = new Date().toISOString();
  const draft: CertificateTemplateRecord = {
    id: newId,
    name: `${parsed.template.name} (Imported Draft)`.slice(0, 120),
    description: String(parsed.template.description || '').slice(0, 400),
    kind: parsed.template.kind || 'certificate',
    categoryKey: String(parsed.template.categoryKey || 'custom'),
    status: 'draft',
    currentVersion: 0,
    revisionToken: 1,
    orientation: parsed.template.orientation === 'portrait' ? 'portrait' : 'landscape',
    layout: parsed.template.layout,
    elements: Array.isArray(parsed.template.elements) ? parsed.template.elements : [],
    signatorySlots: Array.isArray(parsed.template.signatorySlots) ? parsed.template.signatorySlots : [],
    footerDisclaimer: String(parsed.template.footerDisclaimer || 'Portal approvals verify internal society record integrity only, not cryptographic digital signatures.'),
    isSystemTemplate: false,
    tags: parsed.template.tags || [],
    createdByUid: actor.uid,
    updatedByUid: actor.uid,
    lastEditedByName: actor.name,
    createdAt: now,
    updatedAt: now,
  };

  const check = validateTemplateForPublish(draft);
  if (check.blockingErrors.some((e) => e.code === 'UNSAFE_CONTENT' || e.code === 'INVALID_BACKGROUND_ASSET' || e.code === 'INVALID_IMAGE_ASSET' || e.code === 'ELEMENT_INVALID')) {
    return {
      ok: false,
      error: `Imported template rejected for security reasons: ${check.blockingErrors[0]?.message}`,
    };
  }

  return { ok: true, template: draft };
}

export function uidScopedRecoveryKey(uid: string, templateId: string): string {
  return `sampriti_cert_draft_${uid}_${templateId}`;
}

export async function compressImageFileToDataUrl(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; quality?: number } = {},
): Promise<{ dataUrl: string; width: number; height: number; byteSize: number }> {
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) {
    throw new Error('Only PNG, JPEG, and WebP images are supported for Spark-safe template imports.');
  }
  const maxW = options.maxWidth ?? 1600;
  const maxH = options.maxHeight ?? 1200;
  const quality = options.quality ?? 0.82;

  const dataUrlRaw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to decode image file.'));
    el.src = dataUrlRaw;
  });

  const ratio = Math.min(1, maxW / img.width, maxH / img.height);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');
  ctx.drawImage(img, 0, 0, w, h);

  const output = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl: output, width: w, height: h, byteSize: output.length };
}

// ============================================================================
// PHASE 5D.3C-B.3 — ASPECT RATIO, MARQUEE, INLINE TOKENS, DIFF & BRANDING KIT
// ============================================================================

export function applyAspectRatioResize(params: {
  origWidthMm: number;
  origHeightMm: number;
  nextWidthMm: number;
  nextHeightMm: number;
  aspectRatioLocked?: boolean;
  driver?: 'width' | 'height' | 'corner';
}): { widthMm: number; heightMm: number } {
  const safeOrigW = Math.max(1, params.origWidthMm);
  const safeOrigH = Math.max(1, params.origHeightMm);
  const minW = 8;
  const minH = 4;

  if (!params.aspectRatioLocked) {
    return {
      widthMm: Math.max(minW, Number(params.nextWidthMm.toFixed(1))),
      heightMm: Math.max(minH, Number(params.nextHeightMm.toFixed(1))),
    };
  }

  const ratio = safeOrigW / safeOrigH;
  if (params.driver === 'height') {
    const h = Math.max(minH, params.nextHeightMm);
    return {
      widthMm: Math.max(minW, Number((h * ratio).toFixed(1))),
      heightMm: Number(h.toFixed(1)),
    };
  }

  const w = Math.max(minW, params.nextWidthMm);
  return {
    widthMm: Number(w.toFixed(1)),
    heightMm: Math.max(minH, Number((w / ratio).toFixed(1))),
  };
}

export interface MarqueeRectMm {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export function selectElementsInMarquee(
  elements: CertificateTemplateElement[],
  rect: MarqueeRectMm,
): string[] {
  const left = Math.min(rect.x1, rect.x2);
  const right = Math.max(rect.x1, rect.x2);
  const top = Math.min(rect.y1, rect.y2);
  const bottom = Math.max(rect.y1, rect.y2);
  if (Math.abs(right - left) < 1 && Math.abs(bottom - top) < 1) return [];

  const directIds = new Set<string>();
  const groupIds = new Set<string>();

  for (const el of elements) {
    if (el.locked || el.hidden) continue;
    const h = el.heightMm ?? 12;
    const overlaps =
      el.xMm < right &&
      el.xMm + el.widthMm > left &&
      el.yMm < bottom &&
      el.yMm + h > top;
    if (overlaps) {
      directIds.add(el.id);
      if (el.groupId) groupIds.add(el.groupId);
    }
  }

  // Expand selection to include all unlocked, visible siblings of any selected group.
  if (groupIds.size > 0) {
    for (const el of elements) {
      if (!el.locked && !el.hidden && el.groupId && groupIds.has(el.groupId)) {
        directIds.add(el.id);
      }
    }
  }

  return Array.from(directIds);
}

export type InlineTokenSegment =
  | { kind: 'text'; value: string }
  | { kind: 'field'; key: string };

export function tokenizeTextForInlineEditor(raw: string): InlineTokenSegment[] {
  const segments: InlineTokenSegment[] = [];
  const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: raw.slice(lastIndex, match.index) });
    }
    const key = match[1];
    if (ALLOWED_CREDENTIAL_PLACEHOLDERS.has(key)) {
      segments.push({ kind: 'field', key });
    } else {
      segments.push({ kind: 'text', value: match[0] });
    }
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < raw.length) {
    segments.push({ kind: 'text', value: raw.slice(lastIndex) });
  }
  return segments;
}

export function serializeInlineTokens(segments: InlineTokenSegment[]): string {
  return segments
    .map((s) => (s.kind === 'field' ? `{{${s.key}}}` : s.value))
    .join('');
}

export interface TemplateVersionDiffItem {
  category:
    | 'added'
    | 'removed'
    | 'text'
    | 'position'
    | 'typography'
    | 'branding'
    | 'signatory'
    | 'background';
  label: string;
  detail: string;
}

export function diffTemplateVersions(
  older: {
    layout: CertificateTemplateLayout;
    elements: CertificateTemplateElement[];
    signatorySlots: Array<{ slotId: string; label: string; officerName?: string; defaultDesignation: string }>;
    footerDisclaimer: string;
  },
  newer: {
    layout: CertificateTemplateLayout;
    elements: CertificateTemplateElement[];
    signatorySlots: Array<{ slotId: string; label: string; officerName?: string; defaultDesignation: string }>;
    footerDisclaimer: string;
  },
): TemplateVersionDiffItem[] {
  const diffs: TemplateVersionDiffItem[] = [];

  // Branding & layout colors / fonts / disclaimer
  if (
    older.layout.primaryColorHex !== newer.layout.primaryColorHex ||
    older.layout.accentColorHex !== newer.layout.accentColorHex ||
    older.layout.backgroundColorHex !== newer.layout.backgroundColorHex ||
    older.layout.fontFamily !== newer.layout.fontFamily ||
    older.footerDisclaimer !== newer.footerDisclaimer
  ) {
    diffs.push({
      category: 'branding',
      label: 'Branding & Theme',
      detail: 'Colors, default font family, or footer wording changed.',
    });
  }

  // Background image change
  if (
    (older.layout.backgroundImageDataUrl || '') !== (newer.layout.backgroundImageDataUrl || '') ||
    (older.layout.backgroundImageFit || 'cover') !== (newer.layout.backgroundImageFit || 'cover')
  ) {
    diffs.push({
      category: 'background',
      label: 'Background Image',
      detail: newer.layout.backgroundImageDataUrl
        ? `Updated (${newer.layout.backgroundImageName || 'imported image'}, fit: ${newer.layout.backgroundImageFit || 'cover'}).`
        : 'Background image removed.',
    });
  }

  // Signatories
  if (JSON.stringify(older.signatorySlots) !== JSON.stringify(newer.signatorySlots)) {
    diffs.push({
      category: 'signatory',
      label: 'Signatory Slots',
      detail: `Changed from ${older.signatorySlots.length} slot(s) to ${newer.signatorySlots.length} slot(s) or updated officer designations.`,
    });
  }

  // Elements diff
  const oldMap = new Map(older.elements.map((e) => [e.id, e]));
  const newMap = new Map(newer.elements.map((e) => [e.id, e]));

  for (const [id, el] of newMap) {
    if (!oldMap.has(id)) {
      diffs.push({ category: 'added', label: el.label || el.type, detail: `Added ${el.type} element.` });
    }
  }
  for (const [id, oldEl] of oldMap) {
    const newEl = newMap.get(id);
    if (!newEl) {
      diffs.push({ category: 'removed', label: oldEl.label || oldEl.type, detail: `Removed ${oldEl.type} element.` });
      continue;
    }
    const name = newEl.label || oldEl.label || newEl.type;
    if ((oldEl.text || '') !== (newEl.text || '')) {
      diffs.push({ category: 'text', label: name, detail: `"${(oldEl.text || '').slice(0, 32)}" → "${(newEl.text || '').slice(0, 32)}"` });
    }
    if (
      oldEl.xMm !== newEl.xMm ||
      oldEl.yMm !== newEl.yMm ||
      oldEl.widthMm !== newEl.widthMm ||
      oldEl.heightMm !== newEl.heightMm ||
      (oldEl.rotationDeg || 0) !== (newEl.rotationDeg || 0)
    ) {
      diffs.push({
        category: 'position',
        label: name,
        detail: `(${oldEl.xMm},${oldEl.yMm} ${oldEl.widthMm}×${oldEl.heightMm ?? 12}mm) → (${newEl.xMm},${newEl.yMm} ${newEl.widthMm}×${newEl.heightMm ?? 12}mm)`,
      });
    }
    if (
      oldEl.fontSize !== newEl.fontSize ||
      oldEl.fontFamily !== newEl.fontFamily ||
      oldEl.fontWeight !== newEl.fontWeight ||
      oldEl.fontStyle !== newEl.fontStyle ||
      oldEl.colorHex !== newEl.colorHex
    ) {
      diffs.push({ category: 'typography', label: name, detail: 'Font size, family, style, or color updated.' });
    }
  }

  return diffs;
}

export function applyBrandingKitToTemplate(
  template: CertificateTemplateRecord,
  kit: import('@/types/domain').CertificateBrandingKit,
): CertificateTemplateRecord {
  const updatedElements = template.elements.map((el) => {
    if (el.locked && el.type !== 'border_frame') return el;
    if (el.type === 'border_frame') {
      return { ...el, borderColorHex: kit.primaryColorHex, colorHex: kit.accentColorHex };
    }
    if (el.type === 'divider') {
      return { ...el, colorHex: kit.accentColorHex };
    }
    if (el.type === 'heading' && kit.defaultHeadingFont) {
      const isRecipient = Boolean(el.text && /\{\{\s*recipientName\s*\}\}/.test(el.text));
      return {
        ...el,
        fontFamily: isRecipient && kit.defaultRecipientFont ? kit.defaultRecipientFont : kit.defaultHeadingFont,
        colorHex: isRecipient ? kit.accentColorHex : kit.primaryColorHex,
      };
    }
    if (el.type === 'text' && kit.defaultBodyFont) {
      return { ...el, fontFamily: kit.defaultBodyFont };
    }
    return el;
  });

  return {
    ...template,
    footerDisclaimer: kit.defaultFooterWording || template.footerDisclaimer,
    layout: {
      ...template.layout,
      primaryColorHex: kit.primaryColorHex,
      accentColorHex: kit.accentColorHex,
      backgroundColorHex: kit.backgroundColorHex,
      fontFamily: kit.defaultFontFamily,
    },
    elements: updatedElements,
  };
}
