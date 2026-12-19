import { describe, expect, it } from 'vitest';
import {
  buildCsvImportTemplate,
  CERTIFICATE_SPARK_ESTIMATES,
  computeBatchManifestChecksum,
  evaluateSourceEligibility,
  exportCertificateRegisterCsv,
  exportCsvErrorRows,
  parseCsvText,
  validateImportedRecipientCsv,
} from '@/utils/certificateIssuanceEngine';
import { BACKUP_CATEGORY_CATALOG } from '@/config/continuityEngine';

describe('Phase 5D.3C-C — Certificate Issuance Engine, CSV, Eligibility & Spark Estimates', () => {
  it('parses UTF-8 quoted CSVs and validates duplicates, missing names, bad categories, bad dates, and unsafe HTML', () => {
    const template = buildCsvImportTemplate();
    expect(parseCsvText(template)).toHaveLength(2);

    const raw = [
      'recipientName,institution,designation,categoryKey,eventOrProject,rankOrAchievement,issueDate,registrationRef,contactEmail',
      '"Dr. A. Mohanty, Jr.",SJMC&H,Guest,participation,Symposium 2026,Participant,2026-12-19,EXT-1,a@example.org',
      '"Dr. A. Mohanty, Jr.",SJMC&H,Guest,participation,Symposium 2026,Participant,2026-12-19,EXT-1,a@example.org',
      '"Dr. A. Mohanty, Jr.",Other College,Guest,participation,Symposium 2026,Participant,2026-12-19,EXT-2,b@example.org',
      ',SJMC&H,Student,bad_cat,Symposium 2026,,19-12-2026,,',
      '<script>alert(1)</script>,SJMC&H,Student,participation,Symposium 2026,,2026-12-19,,',
    ].join('\n');

    const res = validateImportedRecipientCsv({
      rawCsv: raw,
      sessionId: '2026-27',
      allowedCategoryKeys: ['participation', 'achievement'],
    });
    expect(res.headerError).toBeUndefined();
    expect(res.rows).toHaveLength(5);
    expect(res.rows[0].recipientName).toBe('Dr. A. Mohanty, Jr.');
    expect(res.rows[1].isDuplicateInCsv).toBe(true);
    // Identical name with DIFFERENT registrationRef must NOT be merged as a duplicate!
    expect(res.rows[2].isDuplicateInCsv).toBe(false);
    expect(res.rows[3].errors.some((e) => e.includes('recipientName'))).toBe(true);
    expect(res.rows[3].errors.some((e) => e.includes('bad_cat'))).toBe(true);
    expect(res.rows[3].errors.some((e) => e.includes('issueDate'))).toBe(true);
    expect(res.rows[4].errors.some((e) => e.includes('unsafe HTML'))).toBe(true);

    const errCsv = exportCsvErrorRows(res.rows);
    expect(errCsv).toContain('rowNumber');
    expect(errCsv).toContain('bad_cat');
  });

  it('distinguishes registration vs verified participation and blocks automatic CMS-role awards', () => {
    expect(evaluateSourceEligibility({ sourceType: 'registration_only' }).eligible).toBe(false);
    expect(evaluateSourceEligibility({ sourceType: 'cms_role_only' }).eligible).toBe(false);
    expect(evaluateSourceEligibility({ sourceType: 'verified_attendance' }).eligible).toBe(true);
    expect(evaluateSourceEligibility({ sourceType: 'finalized_competition' }).eligible).toBe(true);
    expect(evaluateSourceEligibility({ sourceType: 'approved_contribution' }).eligible).toBe(true);
  });

  it('computes deterministic batch manifest checksums and formula-safe register CSVs', async () => {
    const c1 = await computeBatchManifestChecksum([{ b: 2, a: 1 }]);
    const c2 = await computeBatchManifestChecksum([{ a: 1, b: 2 }]);
    expect(c1).toBe(c2);
    expect(c1).toMatch(/^[a-f0-9]{64}$/);

    const csv = exportCertificateRegisterCsv([
      {
        id: 'c1',
        kind: 'certificate',
        categoryKey: 'participation',
        categoryLabel: 'Participation',
        sessionId: '2026-27',
        sessionLabel: '2026-27',
        templateId: 't1',
        templateVersionId: 't1__v1',
        recipientUid: null,
        recipientName: '=HYPERLINK("bad")',
        title: 'Test',
        citation: 'Test',
        dedupeKey: 'dk1',
        referenceNumber: 'SMP/2026-27/CERT/0001',
        verificationId: '0123456789abcdef0123456789abcdef',
        status: 'issued',
        contentRevision: 1,
        approvalMode: 'single',
        committeeQuorum: 1,
        approvalSlots: [],
        signatoriesSnapshot: [],
        preparedByUid: 'sec1',
        preparedByName: 'Sec',
        issuedByUid: 'admin1',
        issuedByName: 'Admin',
        issuedAt: '2026-12-19T00:00:00.000Z',
        history: [],
        createdAt: '2026-12-19T00:00:00.000Z',
        updatedAt: '2026-12-19T00:00:00.000Z',
      },
    ]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('External');
  });

  it('includes certificate_batches and certificate_dedupe in backup catalog and Spark estimates for 10–500 recipients', () => {
    const cat = BACKUP_CATEGORY_CATALOG.find((c) => c.id === 'credentials_recognition');
    expect(cat?.collections).toContain('certificate_batches');
    expect(cat?.collections).toContain('certificate_dedupe');
    expect(CERTIFICATE_SPARK_ESTIMATES.map((r) => r.recipients)).toEqual([10, 50, 100, 250, 500]);
  });
});
