import { useEffect, useRef, useState } from 'react';
import { actionButton } from './CredentialRegister';
import type { OfficialLetterRecord, OfficialLetterSnapshotVersion } from '@/types/domain';

export function LetterPdfButton({ load, label = 'Preview letter PDF' }: {
  load: () => Promise<{ letter: OfficialLetterRecord | OfficialLetterSnapshotVersion; status: string }>;
  label?: string;
}) {
  const [pdf, setPdf] = useState<{ url: string; filename: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf.url); }, [pdf]);

  async function preview() {
    setBusy(true);
    setError('');
    setPdf(undefined);
    try {
      const [{ renderOfficialLetter }, { letter, status }] = await Promise.all([import('@/utils/officialLetterPdf'), load()]);
      const blob = renderOfficialLetter(letter, {
        status, issuedAt: letter.issuedAt, signatories: 'signatories' in letter ? letter.signatories : letter.signatoriesSnapshot,
      });
      if (!mounted.current) return;
      setPdf({ url: URL.createObjectURL(blob), filename: `${(letter.referenceNumber || 'draft-letter').replace(/[^\w-]/g, '-')}.pdf` });
    } catch (err) { if (mounted.current) setError(err instanceof Error ? err.message : 'The PDF could not be generated.'); }
    finally { if (mounted.current) setBusy(false); }
  }

  return <div className="space-y-2">
    <button type="button" className={actionButton} onClick={() => void preview()} disabled={busy}>{busy ? 'Generating…' : label}</button>
    {error && <p role="alert" className="text-rose-700">{error}</p>}
    {pdf && <div className="space-y-2">
      <a className={`${actionButton} inline-block`} href={pdf.url} download={pdf.filename}>Download letter PDF</a>
      <object aria-label="Letter PDF preview" className="h-[50vh] w-full rounded border" data={pdf.url} type="application/pdf">
        <p>Use Download letter PDF to open the preview on this device.</p>
      </object>
    </div>}
  </div>;
}
