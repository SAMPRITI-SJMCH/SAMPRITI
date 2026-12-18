import jsPDF from 'jspdf';
import { DEFAULT_REPORT_CONFIG } from '@/config/defaultPortalConfig';
import { sanitizeCsvCell } from '@/utils/meetingEngine';
import type { InstitutionalReportRecord, ReportConfigSettings } from '@/types/domain';
import type { MemberPortfolioSummary } from '@/utils/contributionEngine';

export function exportInstitutionalReportPdf(params: {
  report: InstitutionalReportRecord;
  config?: ReportConfigSettings;
  isPersonalSelfDownload?: boolean;
}): void {
  const cfg = params.config || DEFAULT_REPORT_CONFIG;
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 16;
  const usableWidth = pageWidth - margin * 2;
  let y = 20;

  const drawHeaderFooter = (pageNum: number) => {
    pdf.setFontSize(8);
    pdf.setTextColor(100, 116, 139);
    if (params.report.status !== 'finalized' && params.report.status !== 'archived') {
      pdf.text(cfg.draftWatermark, pageWidth - margin, 10, { align: 'right' });
    }
    pdf.text(cfg.confidentialityLabel, margin, pageHeight - 10);
    if (cfg.showPageNumbers) {
      pdf.text(`Page ${pageNum}`, pageWidth - margin, pageHeight - 10, { align: 'right' });
    }
  };

  // Cover Header
  pdf.setFillColor(15, 41, 66);
  pdf.rect(0, 0, pageWidth, 34, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(14);
  pdf.text(cfg.institutionHeader, margin, 14);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9.5);
  pdf.text(cfg.institutionSubheader, margin, 21);
  pdf.setFontSize(8.5);
  pdf.text(
    params.isPersonalSelfDownload
      ? 'PERSONAL SELF-DOWNLOADED REPORT (NOT AN OFFICIAL APPROVED REPORT)'
      : `REF: ${params.report.referenceNumber} • v${params.report.currentVersion} • ${params.report.status.toUpperCase()}`,
    margin,
    28,
  );

  y = 46;
  pdf.setTextColor(15, 41, 66);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(16);
  const titleLines = pdf.splitTextToSize(params.report.title, usableWidth);
  pdf.text(titleLines, margin, y);
  y += titleLines.length * 7 + 3;

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.setTextColor(71, 85, 105);
  pdf.text(
    `Academic Session: ${params.report.sessionLabel || 'All'} • Generated: ${params.report.updatedAt.slice(0, 10)} • ${params.report.dataCompletenessNote}`,
    margin,
    y,
    { maxWidth: usableWidth },
  );
  y += 10;

  let pageNum = 1;
  drawHeaderFooter(pageNum);

  const visibleSections = [...params.report.sections]
    .filter((s) => s.visible)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  for (const section of visibleSections) {
    if (y > pageHeight - 36) {
      pdf.addPage();
      pageNum += 1;
      drawHeaderFooter(pageNum);
      y = 20;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 41, 66);
    pdf.text(`${section.title} [${section.kind === 'derived' ? 'Derived Data' : 'Editorial Narrative'}]`, margin, y);
    y += 5;

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9.5);
    pdf.setTextColor(30, 41, 59);
    const lines = pdf.splitTextToSize(section.body || '—', usableWidth);
    for (const line of lines) {
      if (y > pageHeight - 24) {
        pdf.addPage();
        pageNum += 1;
        drawHeaderFooter(pageNum);
        y = 20;
      }
      pdf.text(line, margin, y);
      y += 4.8;
    }
    y += 5;
  }

  // Signature block & verification notice
  if (y > pageHeight - 40) {
    pdf.addPage();
    pageNum += 1;
    drawHeaderFooter(pageNum);
    y = 22;
  }
  pdf.setDrawColor(203, 213, 225);
  pdf.line(margin, y + 10, margin + 70, y + 10);
  pdf.line(pageWidth - margin - 70, y + 10, pageWidth - margin, y + 10);
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(cfg.primarySignatureLabel, margin, y + 15);
  pdf.text(cfg.secondarySignatureLabel, pageWidth - margin - 70, y + 15);
  pdf.text(
    'Note: Portal approvals and checksums verify internal governance records, not legally certified digital signatures.',
    margin,
    y + 23,
  );

  const safeRef = params.report.referenceNumber.replace(/[/\\]/g, '-');
  pdf.save(`${safeRef}-v${params.report.currentVersion}.pdf`);
}

export function exportPersonalPortfolioCsv(
  memberName: string,
  portfolio: MemberPortfolioSummary,
): string {
  const rows: string[][] = [
    ['Member', memberName, 'Session', portfolio.sessionFilter],
    ['Completed Tasks', String(portfolio.completedTasks.length), 'Approved Claims', String(portfolio.approvedManualClaims.length)],
    ['Total Verified Credits', String(portfolio.totalVerifiedCredits), 'Self-Downloaded', 'Not an official signed report'],
    ['', '', '', ''],
    ['Date', 'Source', 'Title', 'Category', 'Status', 'Credits'],
    ...portfolio.timeline.map((t) => [
      t.date.slice(0, 10),
      t.source,
      t.title,
      t.category,
      t.status,
      String(t.credits),
    ]),
  ];
  return rows.map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
}
