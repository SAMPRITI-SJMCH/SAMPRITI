import { describe, expect, it } from 'vitest';
import {
  alignElements,
  buildSamplePlaceholderData,
  CERTIFICATE_WORDING_PRESETS,
  cloneElementsWithFreshIds,
  computeAutoFittedFontSize,
  detectUnsupportedPdfCharacters,
  distributeElements,
  estimateEffectiveDpi,
  exportPortableTemplatePackage,
  formatFriendlyFieldToken,
  getPageDimensionsMm,
  groupElements,
  interpolateTemplateText,
  matchElementsSize,
  mmToPx,
  pxToMm,
  reorderElementZ,
  sanitizeInterpolatedSentence,
  snapValueMm,
  stripDecorativeBackgroundElements,
  ungroupElements,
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

  it('sanitizes duplicated punctuation, exposes 12 wording presets, and warns on unsupported Odia/Hindi text', () => {
    expect(CERTIFICATE_WORDING_PRESETS).toHaveLength(12);
    expect(sanitizeInterpolatedSentence('In recognition of dedicated service to SAMPRITI. during 2026-27..')).toBe(
      'In recognition of dedicated service to SAMPRITI during 2026-27.',
    );
    expect(formatFriendlyFieldToken('recipientName')).toBe('[Recipient Full Name]');

    const odia = detectUnsupportedPdfCharacters('ସମ୍ପ୍ରୀତି');
    expect(odia.hasUnsupported).toBe(true);
    expect(odia.scripts).toContain('Odia');

    const hindi = detectUnsupportedPdfCharacters('सम्मान पत्र');
    expect(hindi.hasUnsupported).toBe(true);
    expect(hindi.scripts).toContain('Hindi/Devanagari');

    expect(detectUnsupportedPdfCharacters('Ananya Mohanty').hasUnsupported).toBe(false);
  });

  it('supports alignment, distribution, size matching, grouping/ungrouping, z-reorder, cloning, DPI check, and frame stripping', () => {
    const els = [
      { id: 'a', type: 'text' as const, xMm: 10, yMm: 20, widthMm: 40, heightMm: 10 },
      { id: 'b', type: 'text' as const, xMm: 50, yMm: 30, widthMm: 60, heightMm: 12 },
      { id: 'c', type: 'text' as const, xMm: 130, yMm: 40, widthMm: 30, heightMm: 8 },
      { id: 'frame', type: 'border_frame' as const, xMm: 8, yMm: 8, widthMm: 281, heightMm: 194, locked: true },
    ];

    const aligned = alignElements({ elements: els, selectedIds: ['a', 'b', 'frame'], mode: 'left', pageWidthMm: 297, pageHeightMm: 210 });
    expect(aligned[0].xMm).toBe(10);
    expect(aligned[1].xMm).toBe(10);
    expect(aligned[3].xMm).toBe(8); // locked frame untouched

    const dist = distributeElements({ elements: els, selectedIds: ['a', 'b', 'c'], axis: 'horizontal' });
    expect(dist[1].xMm).toBe(70);

    const matched = matchElementsSize({ elements: els, selectedIds: ['a', 'b'], dimension: 'width' });
    expect(matched[1].widthMm).toBe(40);

    const grouped = groupElements(els, ['a', 'b']);
    expect(grouped.groupId).toBeTruthy();
    expect(grouped.elements[0].groupId).toBe(grouped.groupId);
    const ungrouped = ungroupElements(grouped.elements, ['a']);
    expect(ungrouped[0].groupId).toBeUndefined();
    expect(ungrouped[1].groupId).toBeUndefined();

    const moved = reorderElementZ(els, 'a', 'front');
    expect(moved[moved.length - 1].id).toBe('a');

    const cloned = cloneElementsWithFreshIds(grouped.elements.slice(0, 2), 6);
    expect(cloned[0].id).not.toBe('a');
    expect(cloned[0].xMm).toBe(16);

    expect(estimateEffectiveDpi({ pixelWidth: 1600, pixelHeight: 1130, pageWidthMm: 297, pageHeightMm: 210 })).toBeGreaterThanOrEqual(135);
    expect(stripDecorativeBackgroundElements(els).some((e) => e.id === 'frame')).toBe(false);
  });
});
