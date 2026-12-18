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
  group: 'Recipient' | 'Achievement' | 'Institution' | 'Signatories' | 'Verification';
  sampleShort: string;
  sampleLong: string;
}

export const PLACEHOLDER_CATALOG: PlaceholderMeta[] = [
  { key: 'recipientName', label: 'Recipient Full Name', group: 'Recipient', sampleShort: 'A. Mohanty', sampleLong: 'Dr.Subham Priyadarshan Pattanayak-Mohanty' },
  { key: 'preferredDisplayName', label: 'Preferred Display Name', group: 'Recipient', sampleShort: 'A. Mohanty', sampleLong: 'Subham P. Pattanayak' },
  { key: 'membershipReference', label: 'Membership Reference', group: 'Recipient', sampleShort: 'SMP-M-2026-014', sampleLong: 'SMP-M-2026-0148-SJMC' },
  { key: 'recipientDesignation', label: 'Institutional Designation', group: 'Recipient', sampleShort: 'Editorial Member', sampleLong: 'Senior Editorial Coordinator & Peer Reviewer' },
  { key: 'academicSession', label: 'Academic Session', group: 'Achievement', sampleShort: '2026-27', sampleLong: 'Academic Session 2026–2027' },
  { key: 'sessionLabel', label: 'Session Label', group: 'Achievement', sampleShort: '2026-27', sampleLong: '2026–27 Annual Term' },
  { key: 'categoryLabel', label: 'Certificate Category', group: 'Achievement', sampleShort: 'Participation', sampleLong: 'Editorial & Research Contribution' },
  { key: 'title', label: 'Certificate Title', group: 'Achievement', sampleShort: 'Certificate of Merit', sampleLong: 'Certificate of Distinguished Institutional Recognition' },
  { key: 'eventName', label: 'Event Name', group: 'Achievement', sampleShort: 'Annual Symposium', sampleLong: 'Annual Medical Writing & Research Methodology Symposium 2026' },
  { key: 'competitionName', label: 'Competition Name', group: 'Achievement', sampleShort: 'Essay Competition', sampleLong: 'Inter-Batch Clinical Reflection & Essay Competition' },
  { key: 'positionRank', label: 'Position or Rank', group: 'Achievement', sampleShort: 'First Prize', sampleLong: 'First Runner-Up (Special Jury Commendation)' },
  { key: 'projectName', label: 'Project Name', group: 'Achievement', sampleShort: 'Winter Newsletter', sampleLong: 'SAMPRITI Winter Edition Newsletter & Journal Archive' },
  { key: 'contributionDescription', label: 'Contribution Description', group: 'Achievement', sampleShort: 'Editorial proofreading and layout coordination.', sampleLong: 'For exemplary dedication across manuscript screening, peer proofreading, visual layout coordination, and timely editorial compilation throughout the academic term.' },
  { key: 'publicationTitle', label: 'Publication Title', group: 'Achievement', sampleShort: 'SAMPRITI Vol. 4', sampleLong: 'SAMPRITI Annual Journal Volume IV, Issue 2 (Winter Edition)' },
  { key: 'servicePeriod', label: 'Service Period', group: 'Achievement', sampleShort: '2026-27', sampleLong: 'July 2026 – June 2027' },
  { key: 'citation', label: 'Citation Body', group: 'Achievement', sampleShort: 'In recognition of dedicated service to SAMPRITI.', sampleLong: 'In sincere recognition of outstanding intellectual contribution, editorial integrity, and collaborative leadership rendered to SAMPRITI Journal Society during the academic session.' },
  { key: 'societyName', label: 'Society Name', group: 'Institution', sampleShort: 'SAMPRITI Journal Society', sampleLong: 'SAMPRITI — The Journal Society' },
  { key: 'institutionName', label: 'Institution Name', group: 'Institution', sampleShort: 'SJMC&H, Puri', sampleLong: 'Shri Jagannath Medical College & Hospital, Puri' },
  { key: 'institutionHeader', label: 'Header Line', group: 'Institution', sampleShort: 'SAMPRITI — JOURNAL SOCIETY', sampleLong: 'SAMPRITI — JOURNAL SOCIETY' },
  { key: 'institutionSubheader', label: 'Subheader Line', group: 'Institution', sampleShort: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI', sampleLong: 'SHRI JAGANNATH MEDICAL COLLEGE & HOSPITAL, PURI' },
  { key: 'signatoryName1', label: 'Signatory 1 Name', group: 'Signatories', sampleShort: 'Serving Secretary', sampleLong: 'Name of Serving Secretary' },
  { key: 'signatoryDesignation1', label: 'Signatory 1 Designation', group: 'Signatories', sampleShort: 'Secretary', sampleLong: 'Secretary, SAMPRITI' },
  { key: 'signatoryName2', label: 'Signatory 2 Name', group: 'Signatories', sampleShort: 'Assistant Secretary', sampleLong: 'Name of Assistant Secretary' },
  { key: 'signatoryDesignation2', label: 'Signatory 2 Designation', group: 'Signatories', sampleShort: 'Assistant Secretary', sampleLong: 'Assistant Secretary, SAMPRITI' },
  { key: 'issueDate', label: 'Issue Date', group: 'Verification', sampleShort: '19 Dec 2026', sampleLong: '19 December 2026' },
  { key: 'referenceNumber', label: 'Reference Number', group: 'Verification', sampleShort: 'SAMPLE-REF-0000', sampleLong: 'SMP/2026-27/CERT/SAMPLE' },
  { key: 'verificationId', label: 'Verification ID', group: 'Verification', sampleShort: 'SAMPLE-NOT-ACTIVE', sampleLong: 'SAMPLE-PREVIEW-ID-NOT-ACTIVE' },
];

export function buildSamplePlaceholderData(mode: 'short' | 'long' = 'short'): Record<string, string> {
  const map: Record<string, string> = {};
  for (const item of PLACEHOLDER_CATALOG) {
    map[item.key] = mode === 'long' ? item.sampleLong : item.sampleShort;
  }
  return map;
}

export function interpolateTemplateText(raw: string, values: Record<string, string>): string {
  return raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key: string) => {
    if (!ALLOWED_CREDENTIAL_PLACEHOLDERS.has(key)) return match;
    return values[key] ?? '';
  });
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
