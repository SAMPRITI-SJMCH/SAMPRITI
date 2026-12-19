import { jsPDF } from 'jspdf';
import { getFirebaseWebConfig } from '@/config/firebase.config';
import type { OfficialLetterRecord, OfficialLetterSnapshotVersion } from '@/types/domain';

type Printable = Pick<OfficialLetterSnapshotVersion, 'recipientName' | 'subject' | 'bodyParagraphs' | 'letterhead' | 'referenceNumber'>
  | Pick<OfficialLetterRecord, 'recipientName' | 'subject' | 'bodyParagraphs' | 'letterhead' | 'referenceNumber'>;

export function renderOfficialLetter(letter: Printable, options: {
  status: string; issuedAt?: string; signatories?: OfficialLetterSnapshotVersion['signatories'];
}) {
  const pdf = new jsPDF({ format: 'a4', unit: 'mm' });
  const ink = letter.letterhead?.color || '#102542';
  const mark = [getFirebaseWebConfig().projectId?.startsWith('demo-') ? 'DEMO' : '',
    options.status === 'issued' ? '' : options.status.toUpperCase().replaceAll('_', ' ')].filter(Boolean).join(' · ');
  const margin = 22;
  const contentWidth = 166;
  let y = 24;
  function decoratePage() {
    pdf.setDrawColor(ink);
    pdf.line(margin, 15, margin + contentWidth, 15);
    pdf.setTextColor(ink);
    pdf.setFontSize(8);
    if (mark) pdf.text(mark, margin, 12);
    if (letter.letterhead?.footer) {
      const footer = pdf.splitTextToSize(letter.letterhead.footer, contentWidth).slice(0, 3) as string[];
      pdf.text(footer, margin, 276);
    }
  }
  function write(value: string, size: number, bold = false) {
    pdf.setFont('helvetica', bold ? 'bold' : 'normal');
    pdf.setFontSize(size);
    const lines = pdf.splitTextToSize(value, contentWidth) as string[];
    for (const line of lines) {
      if (y > 265) { pdf.addPage(); decoratePage(); y = 24; }
      pdf.setFontSize(size);
      pdf.setTextColor(ink);
      pdf.text(line, margin, y);
      y += size * 0.45;
    }
    y += 3;
  }

  decoratePage();
  if (letter.letterhead?.heading) write(letter.letterhead.heading, 18, true);
  if (letter.letterhead?.subheading) write(letter.letterhead.subheading, 11);
  write([letter.referenceNumber || 'Draft', options.issuedAt?.slice(0, 10)].filter(Boolean).join(' · '), 10);
  write(letter.recipientName, 11);
  write(letter.subject, 14, true);
  for (const paragraph of letter.bodyParagraphs) write(paragraph, 11);
  for (const signatory of options.signatories || []) write([signatory.displayName, signatory.designation].filter(Boolean).join(' · '), 10, true);
  return pdf.output('blob');
}
