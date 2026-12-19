import { canonicalStringify } from '@/config/continuityEngine';
import { sanitizeCsvCell } from '@/utils/meetingEngine';
import { buildCredentialDedupeKey, sanitizeIdSegment } from '@/utils/credentialsEngine';
import { detectUnsupportedPdfCharacters } from '@/utils/certificateDesignerEngine';
import type { CertificateRecord } from '@/types/domain';

export const DEMO_ISSUED_WATERMARK = 'TEST / DEMO — NOT AN OFFICIAL RECORD';
export const MAX_BULK_BATCH_SIZE = 250;

export interface ParsedCsvRecipientRow {
  rowNumber: number;
  recipientName: string;
  institution: string;
  designation: string;
  categoryKey: string;
  eventOrProject: string;
  rankOrAchievement: string;
  issueDate: string;
  registrationRef: string;
  contactEmail: string;
  errors: string[];
  warnings: string[];
  isDuplicateInCsv: boolean;
  dedupeKey: string;
}

/**
 * RFC-4180-compatible UTF-8 CSV parser supporting quoted fields and escaped quotes ("").
 */
export function parseCsvText(raw: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const text = raw.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

const UNSAFE_CSV_CONTENT_RE = /<\s*\/?\s*[a-z!][^>]*>|javascript:|on\w+\s*=/i;
const DATE_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export function buildCsvImportTemplate(): string {
  const headers = [
    'recipientName',
    'institution',
    'designation',
    'categoryKey',
    'eventOrProject',
    'rankOrAchievement',
    'issueDate',
    'registrationRef',
    'contactEmail',
  ];
  const sample = [
    'Dr. Example Recipient',
    'SJMC&H, Puri',
    'Guest Participant',
    'participation',
    'Annual Literary Symposium 2026',
    'Active Participant',
    '2026-12-19',
    'EXT-2026-001',
    'example@institution.edu',
  ];
  return [headers, sample].map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
}

export function validateImportedRecipientCsv(params: {
  rawCsv: string;
  sessionId: string;
  allowedCategoryKeys: string[];
  existingDedupeKeys?: Set<string>;
}): { rows: ParsedCsvRecipientRow[]; headerError?: string } {
  const matrix = parseCsvText(params.rawCsv);
  if (matrix.length < 2) {
    return { rows: [], headerError: 'CSV must include a header row and at least one recipient row.' };
  }
  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const colIdx = (name: string) => headers.indexOf(name.toLowerCase());
  const iName = colIdx('recipientname');
  if (iName < 0) {
    return { rows: [], headerError: 'Missing mandatory column "recipientName".' };
  }

  const seenInFile = new Set<string>();
  const rows: ParsedCsvRecipientRow[] = [];

  for (let r = 1; r < matrix.length; r += 1) {
    if (rows.length >= MAX_BULK_BATCH_SIZE) break;
    const cols = matrix[r];
    const get = (name: string) => {
      const idx = colIdx(name);
      return idx >= 0 ? (cols[idx] || '').trim() : '';
    };

    const recipientName = get('recipientName');
    const institution = get('institution') || 'External Institution';
    const designation = get('designation');
    const categoryKey = get('categoryKey') || 'participation';
    const eventOrProject = get('eventOrProject') || 'Society Activity';
    const rankOrAchievement = get('rankOrAchievement');
    const issueDate = get('issueDate');
    const registrationRef = get('registrationRef');
    const contactEmail = get('contactEmail');

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!recipientName) errors.push('Missing recipientName.');
    if (recipientName.length > 120) errors.push('recipientName exceeds 120 characters.');
    if (eventOrProject.length > 180) errors.push('eventOrProject exceeds 180 characters.');
    if (UNSAFE_CSV_CONTENT_RE.test(recipientName) || UNSAFE_CSV_CONTENT_RE.test(eventOrProject) || UNSAFE_CSV_CONTENT_RE.test(rankOrAchievement)) {
      errors.push('Contains unsafe HTML/script content.');
    }
    if (params.allowedCategoryKeys.length > 0 && !params.allowedCategoryKeys.includes(categoryKey)) {
      errors.push(`Unsupported category "${categoryKey}".`);
    }
    if (issueDate && !DATE_ISO_RE.test(issueDate)) {
      errors.push(`Invalid issueDate "${issueDate}" (expected YYYY-MM-DD).`);
    }
    const scriptCheck = detectUnsupportedPdfCharacters(recipientName);
    if (scriptCheck.hasUnsupported) {
      warnings.push(`Contains ${scriptCheck.scripts.join('/')} characters that standard PDF fonts may not shape.`);
    }

    // Use registrationRef or contactEmail to distinguish unrelated external recipients with identical names!
    const uniqueRecipientToken = registrationRef || contactEmail.toLowerCase() || `${recipientName.toLowerCase()}__${institution.toLowerCase()}`;
    const dedupeKey = buildCredentialDedupeKey({
      kind: 'certificate',
      categoryKey,
      sessionId: params.sessionId,
      sourceId: sanitizeIdSegment(eventOrProject),
      recipientKey: uniqueRecipientToken,
    });

    const isDuplicateInCsv = seenInFile.has(dedupeKey);
    if (isDuplicateInCsv) {
      warnings.push('Duplicate recipient/category/event row inside this CSV.');
    } else {
      seenInFile.add(dedupeKey);
    }
    if (params.existingDedupeKeys?.has(dedupeKey)) {
      warnings.push('Already issued or reserved in Firestore (duplicate prevention lock exists).');
    }

    rows.push({
      rowNumber: r + 1,
      recipientName,
      institution,
      designation,
      categoryKey,
      eventOrProject,
      rankOrAchievement,
      issueDate,
      registrationRef,
      contactEmail,
      errors,
      warnings,
      isDuplicateInCsv,
      dedupeKey,
    });
  }

  return { rows };
}

export function exportCsvErrorRows(rows: ParsedCsvRecipientRow[]): string {
  const header = ['rowNumber', 'recipientName', 'institution', 'categoryKey', 'eventOrProject', 'errors', 'warnings'];
  const bad = rows.filter((r) => r.errors.length > 0 || r.warnings.length > 0);
  const body = bad.map((r) => [
    String(r.rowNumber),
    r.recipientName,
    r.institution,
    r.categoryKey,
    r.eventOrProject,
    r.errors.join('; '),
    r.warnings.join('; '),
  ]);
  return [header, ...body].map((line) => line.map(sanitizeCsvCell).join(',')).join('\r\n');
}

export function exportCertificateRegisterCsv(certs: CertificateRecord[]): string {
  const header = [
    'referenceNumber',
    'status',
    'categoryLabel',
    'recipientName',
    'recipientType',
    'sessionLabel',
    'title',
    'issuedAt',
    'issuedByName',
  ];
  const body = certs.map((c) => [
    c.referenceNumber || 'UNISSUED',
    c.status,
    c.categoryLabel,
    c.recipientName,
    c.recipientUid ? 'Member' : 'External',
    c.sessionLabel,
    c.title,
    c.issuedAt ? c.issuedAt.slice(0, 10) : '',
    c.issuedByName || '',
  ]);
  return [header, ...body].map((line) => line.map(sanitizeCsvCell).join(',')).join('\r\n');
}

export async function computeBatchManifestChecksum(items: Array<Record<string, unknown>>): Promise<string> {
  const canonical = canonicalStringify(items);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface SparkScaleEstimateRow {
  recipients: number;
  estimatedWrites: number;
  estimatedReads: number;
  estimatedStorageKb: number;
  recommendedChunkSize: number;
  sparkDailyWritePct: string;
}

/**
 * Honest Spark ($0/month: 50k reads/day, 20k writes/day, 1 GiB storage) issuance estimates.
 * Assumes ~5 writes per issued cert (cert update, snapshot, dedupe lock, verification index, counter share)
 * and shared immutable template versions (no duplicated large background images per recipient).
 */
export const CERTIFICATE_SPARK_ESTIMATES: ReadonlyArray<SparkScaleEstimateRow> = [
  { recipients: 10, estimatedWrites: 54, estimatedReads: 60, estimatedStorageKb: 45, recommendedChunkSize: 10, sparkDailyWritePct: '0.3%' },
  { recipients: 50, estimatedWrites: 256, estimatedReads: 280, estimatedStorageKb: 220, recommendedChunkSize: 15, sparkDailyWritePct: '1.3%' },
  { recipients: 100, estimatedWrites: 510, estimatedReads: 540, estimatedStorageKb: 440, recommendedChunkSize: 15, sparkDailyWritePct: '2.6%' },
  { recipients: 250, estimatedWrites: 1270, estimatedReads: 1320, estimatedStorageKb: 1100, recommendedChunkSize: 20, sparkDailyWritePct: '6.4%' },
  { recipients: 500, estimatedWrites: 2540, estimatedReads: 2620, estimatedStorageKb: 2200, recommendedChunkSize: 20, sparkDailyWritePct: '12.7%' },
];

export function evaluateSourceEligibility(params: {
  sourceType: 'registration_only' | 'verified_attendance' | 'finalized_competition' | 'approved_contribution' | 'cms_role_only';
}): { eligible: boolean; label: string; reason: string } {
  switch (params.sourceType) {
    case 'registration_only':
      return {
        eligible: false,
        label: 'Registered Only (Not Eligible)',
        reason: 'Event registration alone does not verify participation. Confirm verified attendance before issuing.',
      };
    case 'cms_role_only':
      return {
        eligible: false,
        label: 'Technical Access Only (Not Eligible)',
        reason: 'Holding CMS or technical authority does not automatically qualify for a leadership certificate.',
      };
    case 'verified_attendance':
      return {
        eligible: true,
        label: 'Eligible (Verified Attendance)',
        reason: 'Finalized verified attendance record supports participation certificate.',
      };
    case 'finalized_competition':
      return {
        eligible: true,
        label: 'Eligible (Finalized Result)',
        reason: 'Authoritative finalized competition result supports winner/achievement certificate.',
      };
    case 'approved_contribution':
      return {
        eligible: true,
        label: 'Eligible (Approved Contribution)',
        reason: 'Approved contribution claim or task submission supports contribution certificate.',
      };
  }
}
