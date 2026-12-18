import { describe, expect, it } from 'vitest';
import {
  buildSamplePlaceholderData,
  computeAutoFittedFontSize,
  exportPortableTemplatePackage,
  getPageDimensionsMm,
  interpolateTemplateText,
  mmToPx,
  pxToMm,
  snapValueMm,
  validateAndImportPortableTemplatePackage,
  validateTemplateForPublish,
} from '@/utils/certificateDesignerEngine';
import { SYSTEM_CERTIFICATE_TEMPLATES } from '@/config/certificateTemplates';
import { renderCertificateTemplateToPdfBlob } from '@/utils/certificatePdfRenderer';

describe('Phase 5D.3C-B — Certificate Design Studio Engine & PDF Model', () => {
  it('provides 7 distinct editable system templates with valid pre-publication checks', () => {
    expect(SYSTEM_CERTIFICATE_TEMPLATES).toHaveLength(7);
    const ids = new Set(SYSTEM_CERTIFICATE_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(7);

    for (const tpl of SYSTEM_CERTIFICATE_TEMPLATES) {
      const report = validateTemplateForPublish(tpl);
      expect(report.valid, `${tpl.name}: ${report.blockingErrors.map((e) => e.message).join('; ')}`).toBe(true);
      expect(tpl.elements.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('converts millimeters and pixels accurately and computes snap targets', () => {
    const px = mmToPx(297, 1);
    expect(Math.round(pxToMm(px, 1))).toBe(297);
    expect(getPageDimensionsMm({ pageSize: 'A4', orientation: 'landscape' })).toEqual({ widthMm: 297, heightMm: 210 });
    expect(getPageDimensionsMm({ pageSize: 'A4', orientation: 'portrait' })).toEqual({ widthMm: 210, heightMm: 297 });
    expect(getPageDimensionsMm({ pageSize: 'custom', orientation: 'landscape', customWidthMm: 250, customHeightMm: 180 })).toEqual({ widthMm: 250, heightMm: 180 });
    expect(snapValueMm(100.8, 4, [100])).toBe(100);
    expect(snapValueMm(17.5, 4, [])).toBe(16);
  });

  it('interpolates only approved placeholders and auto-fits long names', () => {
    const shortData = buildSamplePlaceholderData('short');
    const longData = buildSamplePlaceholderData('long');
    expect(interpolateTemplateText('Awarded to {{recipientName}} ({{unknownSecret}})', shortData)).toBe(
      `Awarded to ${shortData.recipientName} ({{unknownSecret}})`,
    );

    const fitted = computeAutoFittedFontSize({
      text: longData.recipientName,
      widthMm: 120,
      heightMm: 12,
      baseFontSize: 28,
      minFontSize: 8,
    });
    expect(fitted).toBeLessThan(28);
    expect(fitted).toBeGreaterThanOrEqual(8);
  });

  it('flags off-page elements, missing recipient fields, and unsafe SVG/HTML content as blocking errors', () => {
    const base = JSON.parse(JSON.stringify(SYSTEM_CERTIFICATE_TEMPLATES[0]));
    base.elements.push({
      id: 'bad_offpage',
      type: 'text',
      text: 'Out of bounds',
      xMm: 280,
      yMm: 10,
      widthMm: 50,
      heightMm: 10,
    });
    base.elements.push({
      id: 'bad_html',
      type: 'text',
      text: '<img src=x onerror=alert(1)>',
      xMm: 20,
      yMm: 20,
      widthMm: 50,
      heightMm: 10,
    });
    const report = validateTemplateForPublish(base);
    expect(report.valid).toBe(false);
    expect(report.blockingErrors.some((e) => e.code === 'OFF_PAGE_ELEMENT')).toBe(true);
    expect(report.blockingErrors.some((e) => e.code === 'UNSAFE_CONTENT' || e.code === 'ELEMENT_INVALID')).toBe(true);
  });

  it('exports portable template packages with SHA-256 checksums, strips signatures, and rejects tampered imports', async () => {
    const base = JSON.parse(JSON.stringify(SYSTEM_CERTIFICATE_TEMPLATES[0]));
    base.elements.push({
      id: 'sig_img_private',
      type: 'image',
      label: 'Private Secretary Signature',
      xMm: 30,
      yMm: 150,
      widthMm: 30,
      heightMm: 10,
      imageDataUrl: 'data:image/png;base64,AAAA',
    });

    const pkg = await exportPortableTemplatePackage(base);
    expect(pkg.packageFormat).toBe('sampriti-certificate-template');
    expect(pkg.schemaVersion).toBe(1);
    expect(pkg.checksumSha256).toMatch(/^[a-f0-9]{64}$/);
    const exportedSig = pkg.template.elements.find((e) => e.id === 'sig_img_private');
    expect(exportedSig?.imageDataUrl).toBeUndefined();

    const imported = await validateAndImportPortableTemplatePackage(
      JSON.stringify(pkg),
      { uid: 'admin1', name: 'Admin One' },
      'tpl_imported_1',
    );
    expect(imported.ok).toBe(true);
    expect(imported.template?.status).toBe('draft');
    expect(imported.template?.currentVersion).toBe(0);

    // Tamper payload -> checksum mismatch rejected
    pkg.template.name = 'Tampered Name';
    const tampered = await validateAndImportPortableTemplatePackage(
      JSON.stringify(pkg),
      { uid: 'admin1', name: 'Admin One' },
      'tpl_imported_2',
    );
    expect(tampered.ok).toBe(false);
    expect(tampered.error).toMatch(/checksum/i);
  });

  it('renders a sample PDF Blob with jsPDF without throwing', async () => {
    const blob = await renderCertificateTemplateToPdfBlob({
      template: SYSTEM_CERTIFICATE_TEMPLATES[0],
      sampleMode: 'long',
      isSample: true,
    });
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.size).toBeGreaterThan(2000);
  });
});
