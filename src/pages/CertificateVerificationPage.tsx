import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import { getVerificationIndexRecord } from '@/services/db/credentials.repo';
import type { CredentialVerificationIndexRecord } from '@/types/domain';
import { parseCertificateVerificationId } from '@/utils/documentVault';

export function CertificateVerificationPage() {
  const { verificationId } = useParams();
  const id = parseCertificateVerificationId(verificationId || '');
  const navigate = useNavigate();
  const { publishedConfig } = useConfiguration();
  const [input, setInput] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [result, setResult] = useState<{
    id: string; record?: CredentialVerificationIndexRecord | null; error?: boolean;
  }>();

  useEffect(() => {
    if (!id) return;
    let current = true;
    getVerificationIndexRecord(id).then(
      (record) => { if (current) setResult({ id, record }); },
      () => { if (current) setResult({ id, error: true }); },
    );
    return () => { current = false; };
  }, [id]);
  const current = result?.id === id ? result : undefined;
  const record = current?.record;

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <Link className="text-sm font-semibold text-navy-700 underline" to="/documents">My Documents</Link>
      <h1 className="text-2xl font-bold text-navy-900">Internal certificate verification</h1>
      <form className="flex flex-wrap items-end gap-2 rounded-2xl bg-white p-4 shadow-sm" onSubmit={(event) => {
        event.preventDefault();
        const next = parseCertificateVerificationId(input);
        setInvalid(!next);
        if (next) navigate(`/verify/${next}`);
      }}>
        <label className="min-w-0 flex-1 text-sm font-semibold">
          Verification ID or QR text
          <input className="mt-1 w-full rounded-lg border border-slate-300 p-2" value={input}
            onChange={(event) => setInput(event.target.value)} required />
        </label>
        <button className="rounded-lg bg-navy-800 px-4 py-2 text-sm font-semibold text-white">Verify</button>
      </form>
      {(invalid || (verificationId && !id)) && <p role="alert">Enter a valid certificate verification ID or QR link.</p>}
      {id && !current && <p role="status">Checking certificate…</p>}
      {current?.error && <p role="alert">Verification is unavailable. Please try again.</p>}
      {current?.record === null && <p role="status">No record found for that verification ID.</p>}
      {record && (
        <article className="space-y-2 break-words rounded-2xl border border-beige-200 bg-white p-5 shadow-sm">
          <p className="font-semibold capitalize text-navy-900">Status: {record.status}</p>
          <h2 className="text-xl font-bold text-navy-900">{record.title}</h2>
          <p>{record.recipientDisplayName} · {record.categoryLabel}</p>
          <p>{record.referenceNumber} · {record.sessionLabel} · Issued {record.issuedDate}</p>
          {record.revokedDate && <p>Revoked {record.revokedDate}</p>}
          {record.supersededByRef && <p>Replacement: {record.supersededByRef}</p>}
          <p className="text-sm text-slate-600">{record.issuerLine}</p>
        </article>
      )}
      <p className="text-sm text-slate-600">
        {(publishedConfig?.credentialsConfig || DEFAULT_CREDENTIALS_CONFIG).verificationDisclaimer}
      </p>
    </section>
  );
}
