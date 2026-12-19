import { describe, expect, it } from 'vitest';
import {
  alignElements,
  applyAspectRatioResize,
  applyBrandingKitToTemplate,
  buildSamplePlaceholderData,
  CERTIFICATE_WORDING_PRESETS,
  cloneElementsWithFreshIds,
  computeAutoFittedFontSize,
  detectUnsupportedPdfCharacters,
  diffTemplateVersions,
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
  selectElementsInMarquee,
  serializeInlineTokens,
  snapValueMm,
  stripDecorativeBackgroundElements,
  tokenizeTextForInlineEditor,
  ungroupElements,
  validateAndImportPortableTemplatePackage,
  validateTemplateForPublish,
} from '@/utils/certificateDesignerEngine';
import { stripUndefinedDeep } from '@/services/db/credentials.repo';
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

  it('enforces aspect-ratio lock, marquee group expansion, inline token round-trip, version diff, branding kit, and stripUndefinedDeep safety', () => {
    // Aspect-ratio locked resize
    const resized = applyAspectRatioResize({
      origWidthMm: 40,
      origHeightMm: 20,
      nextWidthMm: 60,
      nextHeightMm: 99,
      aspectRatioLocked: true,
      driver: 'width',
    });
    expect(resized).toEqual({ widthMm: 60, heightMm: 30 });

    // Unlocked resize
    const free = applyAspectRatioResize({
      origWidthMm: 40,
      origHeightMm: 20,
      nextWidthMm: 60,
      nextHeightMm: 50,
      aspectRatioLocked: false,
    });
    expect(free).toEqual({ widthMm: 60, heightMm: 50 });

    // Marquee selection skips locked/hidden and expands grouped siblings
    const els = [
      { id: 'g1', type: 'text' as const, xMm: 10, yMm: 10, widthMm: 20, heightMm: 10, groupId: 'grp1' },
      { id: 'g2', type: 'text' as const, xMm: 200, yMm: 150, widthMm: 20, heightMm: 10, groupId: 'grp1' },
      { id: 'lk', type: 'text' as const, xMm: 12, yMm: 12, widthMm: 15, heightMm: 8, locked: true },
      { id: 'hd', type: 'text' as const, xMm: 12, yMm: 12, widthMm: 15, heightMm: 8, hidden: true },
    ];
    const hits = selectElementsInMarquee(els, { x1: 5, y1: 5, x2: 35, y2: 25 });
    expect(hits).toEqual(expect.arrayContaining(['g1', 'g2']));
    expect(hits).not.toContain('lk');
    expect(hits).not.toContain('hd');

    // Inline dynamic field token round-trip
    const raw = 'Awarded to {{recipientName}} for {{eventName}}.';
    const tokens = tokenizeTextForInlineEditor(raw);
    expect(tokens.some((t) => t.kind === 'field' && t.key === 'recipientName')).toBe(true);
    expect(serializeInlineTokens(tokens)).toBe(raw);

    // Version diff detects text, position, added, removed & branding changes
    const base = SYSTEM_CERTIFICATE_TEMPLATES[0];
    const changed = JSON.parse(JSON.stringify(base));
    changed.layout.primaryColorHex = '#111111';
    changed.elements[1].text = 'Updated Header';
    changed.elements[1].xMm += 5;
    changed.elements.push({ id: 'extra_1', type: 'text', text: 'New Note', xMm: 20, yMm: 20, widthMm: 40, heightMm: 10 });
    const diffs = diffTemplateVersions(base, changed);
    expect(diffs.some((d) => d.category === 'branding')).toBe(true);
    expect(diffs.some((d) => d.category === 'text')).toBe(true);
    expect(diffs.some((d) => d.category === 'position')).toBe(true);
    expect(diffs.some((d) => d.category === 'added')).toBe(true);

    // Branding kit application updates layout without mutating original
    const branded = applyBrandingKitToTemplate(base, {
      societyName: 'SAMPRITI',
      institutionName: 'SJMC&H',
      institutionSubtitle: 'Puri',
      primaryColorHex: '#123456',
      accentColorHex: '#ABCDEF',
      backgroundColorHex: '#FFFFFF',
      defaultFontFamily: 'helvetica',
      defaultFooterWording: 'Custom footer',
    });
    expect(branded.layout.primaryColorHex).toBe('#123456');
    expect(base.layout.primaryColorHex).not.toBe('#123456');

    // ungroupElements deletes groupId cleanly (never leaves undefined)
    const ungrouped = ungroupElements(els, ['g1']);
    expect('groupId' in ungrouped[0]).toBe(false);

    // stripUndefinedDeep strips undefined in plain objects while preserving Date instances
    const d = new Date('2026-12-19T00:00:00.000Z');
    const cleaned = stripUndefinedDeep({ a: 1, b: undefined, c: { d: undefined, e: 'ok' }, dt: d });
    expect('b' in cleaned).toBe(false);
    expect('d' in cleaned.c).toBe(false);
    expect(cleaned.dt).toBe(d);
  });
});
