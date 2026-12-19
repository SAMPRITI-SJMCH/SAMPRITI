import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { USE_FIREBASE_EMULATORS } from '@/config/firebase.config';
import { DEMO_ISSUED_WATERMARK } from '@/utils/certificateIssuanceEngine';
import {
  buildSamplePlaceholderData,
  computeAutoFittedFontSize,
  getPageDimensionsMm,
  interpolateTemplateText,
  SAMPLE_WATERMARK_TEXT,
} from '@/utils/certificateDesignerEngine';
import type { CertificateSnapshotVersion, CertificateTemplateRecord } from '@/types/domain';
import { certificateVerificationUrl } from '@/utils/documentVault';

function hexToRgb(hex?: string, fallback: [number, number, number] = [15, 41, 66]): [number, number, number] {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function mapFontFamily(family?: 'helvetica' | 'times' | 'courier'): 'helvetica' | 'times' | 'courier' {
  if (family === 'times' || family === 'courier') return family;
  return 'helvetica';
}

function mapFontStyle(weight?: 'normal' | 'bold', style?: 'normal' | 'italic'): 'normal' | 'bold' | 'italic' | 'bolditalic' {
  if (weight === 'bold' && style === 'italic') return 'bolditalic';
  if (weight === 'bold') return 'bold';
  if (style === 'italic') return 'italic';
  return 'normal';
}

function applyTextTransform(text: string, transform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize'): string {
  if (transform === 'uppercase') return text.toUpperCase();
  if (transform === 'lowercase') return text.toLowerCase();
  if (transform === 'capitalize') {
    return text.replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return text;
}

export async function renderCertificateTemplateToPdfBlob(params: {
  template: Pick<CertificateTemplateRecord, 'layout' | 'elements' | 'signatorySlots' | 'footerDisclaimer'>;
  values?: Record<string, string>;
  sampleMode?: 'short' | 'long';
  isSample?: boolean;
  verificationUrl?: string;
  historicalStatus?: 'revoked' | 'superseded' | 'unverified';
}): Promise<Blob> {
  const { template } = params;
  const isSample = params.isSample !== false;
  const values = params.values || buildSamplePlaceholderData(params.sampleMode || 'short');
  const { widthMm, heightMm } = getPageDimensionsMm(template.layout);

  const pdf = new jsPDF({
    orientation: widthMm >= heightMm ? 'landscape' : 'portrait',
    unit: 'mm',
    format: [widthMm, heightMm],
  });

  // Page background color
  const [bgR, bgG, bgB] = hexToRgb(template.layout.backgroundColorHex, [255, 255, 255]);
  pdf.setFillColor(bgR, bgG, bgB);
  pdf.rect(0, 0, widthMm, heightMm, 'F');

  // Optional imported background image (Canva/Photoshop flattened background)
  if (template.layout.backgroundImageDataUrl) {
    try {
      const fmt = template.layout.backgroundImageDataUrl.startsWith('data:image/png')
        ? 'PNG'
        : template.layout.backgroundImageDataUrl.startsWith('data:image/webp')
          ? 'WEBP'
          : 'JPEG';
      const x = template.layout.backgroundImageXMm ?? 0;
      const y = template.layout.backgroundImageYMm ?? 0;
      const scale = template.layout.backgroundImageScale ?? 1;
      pdf.addImage(
        template.layout.backgroundImageDataUrl,
        fmt,
        x,
        y,
        widthMm * scale,
        heightMm * scale,
        undefined,
        'FAST',
      );
    } catch {
      // Skip malformed image gracefully; validation centre flags invalid URIs before publishing.
    }
  }

  // Sort elements by zIndex (preserving insertion order on ties)
  const ordered = template.elements
    .map((el, idx) => ({ el, idx }))
    .filter(({ el }) => !el.hidden)
    .sort((a, b) => (a.el.zIndex ?? a.idx) - (b.el.zIndex ?? b.idx));

  for (const { el } of ordered) {
    const h = el.heightMm ?? 12;

    if (el.type === 'rect') {
      if (el.backgroundColorHex) {
        const [r, g, b] = hexToRgb(el.backgroundColorHex);
        pdf.setFillColor(r, g, b);
        pdf.rect(el.xMm, el.yMm, el.widthMm, h, 'F');
      }
      if (el.borderColorHex && (el.borderWidthMm || 0) > 0) {
        const [r, g, b] = hexToRgb(el.borderColorHex);
        pdf.setDrawColor(r, g, b);
        pdf.setLineWidth(el.borderWidthMm || 0.5);
        pdf.rect(el.xMm, el.yMm, el.widthMm, h, 'S');
      }
      continue;
    }

    if (el.type === 'border_frame') {
      const [pr, pg, pb] = hexToRgb(el.borderColorHex || template.layout.primaryColorHex);
      const [ar, ag, ab] = hexToRgb(el.colorHex || template.layout.accentColorHex);
      pdf.setDrawColor(pr, pg, pb);
      pdf.setLineWidth(el.borderWidthMm || 1.2);
      pdf.rect(el.xMm, el.yMm, el.widthMm, h, 'S');
      pdf.setDrawColor(ar, ag, ab);
      pdf.setLineWidth(0.5);
      pdf.rect(el.xMm + 2.5, el.yMm + 2.5, el.widthMm - 5, h - 5, 'S');
      continue;
    }

    if (el.type === 'divider') {
      const [r, g, b] = hexToRgb(el.colorHex || template.layout.accentColorHex);
      pdf.setDrawColor(r, g, b);
      pdf.setLineWidth(Math.max(0.3, el.heightMm || 0.7));
      pdf.line(el.xMm, el.yMm, el.xMm + el.widthMm, el.yMm);
      continue;
    }

    if (el.type === 'image' && el.imageDataUrl) {
      try {
        const fmt = el.imageDataUrl.startsWith('data:image/png')
          ? 'PNG'
          : el.imageDataUrl.startsWith('data:image/webp')
            ? 'WEBP'
            : 'JPEG';
        pdf.addImage(el.imageDataUrl, fmt, el.xMm, el.yMm, el.widthMm, h, undefined, 'FAST');
      } catch {
        // Ignore broken image in sample export
      }
      continue;
    }

    if (el.type === 'badge') {
      const [bgR2, bgG2, bgB2] = hexToRgb(el.backgroundColorHex || template.layout.primaryColorHex);
      pdf.setFillColor(bgR2, bgG2, bgB2);
      pdf.roundedRect(el.xMm, el.yMm, el.widthMm, h, el.borderRadiusMm ?? 2, el.borderRadiusMm ?? 2, 'F');
      const [txR, txG, txB] = hexToRgb(el.colorHex || '#FFFFFF', [255, 255, 255]);
      pdf.setTextColor(txR, txG, txB);
      pdf.setFont(mapFontFamily(el.fontFamily || template.layout.fontFamily), el.fontWeight === 'bold' ? 'bold' : 'normal');
      pdf.setFontSize(el.fontSize || 8);
      const label = interpolateTemplateText(el.text || '', values);
      pdf.text(label, el.xMm + el.widthMm / 2, el.yMm + h / 2 + 1.2, { align: 'center' });
      continue;
    }

    if (el.type === 'qr_box') {
      const qrContent = isSample
        ? 'SAMPLE-NOT-VALID-FOR-OFFICIAL-USE'
        : params.verificationUrl || `SAMPRITI-VERIFY:${values.verificationId || 'PENDING'}`;
      try {
        const qrDataUrl = await QRCode.toDataURL(qrContent, { width: 220, margin: 1 });
        pdf.addImage(qrDataUrl, 'PNG', el.xMm, el.yMm, el.widthMm, el.widthMm);
      } catch {
        pdf.setDrawColor(100, 116, 139);
        pdf.rect(el.xMm, el.yMm, el.widthMm, el.widthMm, 'S');
      }
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(5.5);
      pdf.setTextColor(71, 85, 105);
      pdf.text('Internal Record QR', el.xMm + el.widthMm / 2, el.yMm + el.widthMm + 2.8, { align: 'center' });
      continue;
    }

    if (el.type === 'signatory_block') {
      const slot: {
        label: string;
        officerName?: string;
        defaultDesignation: string;
        department?: string;
        lineWidthMm?: number;
        fontSize?: number;
      } = template.signatorySlots.find((s) => s.slotId === el.signatorySlotId) || {
        label: el.label || 'Authorized Officer',
        officerName: el.label || 'Authorized Officer',
        defaultDesignation: 'SAMPRITI Journal Society',
      };
      const [r, g, b] = hexToRgb(el.colorHex || template.layout.primaryColorHex);
      pdf.setDrawColor(r, g, b);
      pdf.setLineWidth(Math.max(0.3, slot.lineWidthMm || 0.45));
      pdf.line(el.xMm, el.yMm + 8, el.xMm + el.widthMm, el.yMm + 8);
      pdf.setTextColor(r, g, b);
      pdf.setFont(template.layout.fontFamily === 'times' || template.layout.fontFamily === 'courier' ? template.layout.fontFamily : 'helvetica', 'bold');
      pdf.setFontSize(slot.fontSize || 11.5);
      const anchorX = el.align === 'left' ? el.xMm : el.align === 'right' ? el.xMm + el.widthMm : el.xMm + el.widthMm / 2;
      pdf.text(slot.officerName || slot.label, anchorX, el.yMm + 13, { align: el.align || 'center' });
      pdf.setFont(template.layout.fontFamily === 'times' || template.layout.fontFamily === 'courier' ? template.layout.fontFamily : 'helvetica', 'normal');
      pdf.setFontSize(Math.max(9, (slot.fontSize || 11.5) - 2));
      pdf.setTextColor(71, 85, 105);
      pdf.text(slot.defaultDesignation, anchorX, el.yMm + 17.5, { align: el.align || 'center' });
      if (slot.department) {
        pdf.setFontSize(8.5);
        pdf.text(slot.department, anchorX, el.yMm + 21.2, { align: el.align || 'center' });
      }
      continue;
    }

    // text | heading | reference_slot | date_slot
    const rawText = applyTextTransform(interpolateTemplateText(el.text || '', values), el.textTransform);
    const baseFontSize = el.maxFontSize || el.fontSize || (el.type === 'heading' ? 28 : 13);
    const fontSize = el.autoFit
      ? computeAutoFittedFontSize({
          text: rawText,
          widthMm: el.widthMm,
          heightMm: h,
          baseFontSize,
          lineHeight: el.lineHeight || 1.25,
          minFontSize: el.minFontSize || 8,
        })
      : baseFontSize;
    const [r, g, b] = hexToRgb(el.colorHex || template.layout.primaryColorHex);
    pdf.setTextColor(r, g, b);
    const resolvedFamily = el.fontFamily === 'times' || el.fontFamily === 'courier'
      ? el.fontFamily
      : template.layout.fontFamily === 'times' || template.layout.fontFamily === 'courier'
        ? template.layout.fontFamily
        : 'helvetica';
    pdf.setFont(resolvedFamily, mapFontStyle(el.fontWeight, el.fontStyle));
    pdf.setFontSize(fontSize);

    const anchorX = el.align === 'left' ? el.xMm : el.align === 'right' ? el.xMm + el.widthMm : el.xMm + el.widthMm / 2;
    const lines = pdf.splitTextToSize(rawText, el.widthMm) as string[];
    const stepMm = fontSize * 0.3528 * (el.lineHeight || 1.25);
    const totalTextH = lines.length * stepMm;
    const startOffset =
      el.verticalAlign === 'middle'
        ? Math.max(0, (h - totalTextH) / 2)
        : el.verticalAlign === 'bottom'
          ? Math.max(0, h - totalTextH)
          : 0;
    const baselineY = el.yMm + startOffset + fontSize * 0.3528;
    lines.forEach((line, idx) => {
      const ly = baselineY + idx * stepMm;
      pdf.text(line, anchorX, ly, { align: el.align || 'left' });
      if (el.textDecoration === 'underline') {
        const lw = pdf.getTextWidth(line);
        const ux = el.align === 'center' ? anchorX - lw / 2 : el.align === 'right' ? anchorX - lw : anchorX;
        pdf.setDrawColor(r, g, b);
        pdf.setLineWidth(0.35);
        pdf.line(ux, ly + 0.8, ux + lw, ly + 0.8);
      }
    });
  }

  // Readable footer governance note (optional toggle)
  if (template.layout.showDisclaimer !== false && template.footerDisclaimer.trim()) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(template.footerDisclaimer, widthMm / 2, heightMm - 3.8, {
      align: 'center',
      maxWidth: widthMm - 24,
    });
  }

  if (params.historicalStatus) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.setTextColor(160, 36, 36);
    pdf.text(`${params.historicalStatus.toUpperCase()} - HISTORICAL COPY`, widthMm / 2, heightMm - 6, { align: 'center' });
  }

  // Mandatory watermark: SAMPLE for drafts/previews; unmistakable TEST/DEMO mark on emulator issued PDFs
  if (isSample) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(22);
    pdf.setTextColor(220, 38, 38);
    pdf.text(SAMPLE_WATERMARK_TEXT, widthMm / 2, heightMm / 2, {
      align: 'center',
      angle: 28,
    });
    pdf.setFontSize(7.5);
    pdf.text(SAMPLE_WATERMARK_TEXT, widthMm / 2, 7.5, { align: 'center' });
  } else if (USE_FIREBASE_EMULATORS) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(20);
    pdf.setTextColor(180, 83, 9);
    pdf.text(DEMO_ISSUED_WATERMARK, widthMm / 2, heightMm / 2, {
      align: 'center',
      angle: 26,
    });
    pdf.setFontSize(8);
    pdf.text(DEMO_ISSUED_WATERMARK, widthMm / 2, 7.5, { align: 'center' });
  }

  return pdf.output('blob');
}

export function renderIssuedCertificate(
  snapshot: CertificateSnapshotVersion,
  options: { institutionHeader: string; institutionSubheader: string; historicalStatus?: 'revoked' | 'superseded' | 'unverified' },
): Promise<Blob> {
  return renderCertificateTemplateToPdfBlob({
    template: {
      layout: snapshot.layoutSnapshot,
      elements: snapshot.elementsSnapshot,
      signatorySlots: snapshot.signatorySlotsSnapshot.map((slot) => {
        const signed = snapshot.signatories.find((entry) => entry.slotId === slot.slotId);
        return signed ? { ...slot, officerName: signed.displayName, defaultDesignation: signed.designation } : slot;
      }),
      footerDisclaimer: snapshot.footerDisclaimer,
    },
    isSample: false,
    historicalStatus: options.historicalStatus,
    verificationUrl: certificateVerificationUrl(snapshot.verificationId),
    values: {
      recipientName: snapshot.recipientName,
      recipientDesignation: snapshot.recipientDesignation || '',
      academicSession: snapshot.sessionLabel,
      sessionLabel: snapshot.sessionLabel,
      categoryLabel: snapshot.categoryLabel,
      title: snapshot.title,
      citation: snapshot.citation,
      eventName: snapshot.sourceRef?.label || '',
      referenceNumber: snapshot.referenceNumber,
      verificationId: snapshot.verificationId,
      issueDate: snapshot.issuedAt.slice(0, 10),
      institutionHeader: snapshot.institutionHeader ?? options.institutionHeader,
      institutionSubheader: snapshot.institutionSubheader ?? options.institutionSubheader,
    },
  });
}

export async function downloadSampleCertificatePdf(params: {
  template: CertificateTemplateRecord;
  sampleMode?: 'short' | 'long';
}): Promise<void> {
  const blob = await renderCertificateTemplateToPdfBlob({
    template: params.template,
    sampleMode: params.sampleMode || 'short',
    isSample: true,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = params.template.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'template';
  a.href = url;
  a.download = `SAMPLE-${safeName}.pdf`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
