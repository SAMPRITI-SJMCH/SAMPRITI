import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { usePortalData } from '@/contexts/PortalDataContext';
import { DEFAULT_CREDENTIALS_CONFIG } from '@/config/defaultPortalConfig';
import {
  getCertificateLifecycle, getVerificationIndexRecord, listMemberCertificateSnapshots, type PaginatedResult,
} from '@/services/db/credentials.repo';
import type { CertificateRecord, CertificateSnapshotVersion } from '@/types/domain';
import { certificateVerificationUrl, groupVaultCertificates, type VaultCertificate } from '@/utils/documentVault';
import { CertificateCorrectionForm, CertificateCorrectionRequests } from './CertificateCorrections';
import { MemberCorrespondence } from './CorrespondencePage';

const control = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const button = 'rounded-lg bg-navy-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

function CertificateDetail({ entry, uid }: { entry: VaultCertificate; uid: string }) {
  const { snapshot, verification } = entry;
  const { identity } = useAuth();
  const { publishedConfig } = useConfiguration();
  const settings = publishedConfig?.credentialsConfig || DEFAULT_CREDENTIALS_CONFIG;
  const [record, setRecord] = useState<CertificateRecord | null>(null);
  const [qr, setQr] = useState('');
  const [pdf, setPdf] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requesting, setRequesting] = useState(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    let current = true;
    getCertificateLifecycle(snapshot.credentialId).then(
      (value) => { if (current) setRecord(value); },
      () => { /* Legacy staff-only metadata remains protected. */ },
    );
    QRCode.toDataURL(certificateVerificationUrl(snapshot.verificationId)).then(
      (value) => { if (current) setQr(value); },
      () => { /* The text verification link remains available. */ },
    );
    return () => { current = false; mounted.current = false; };
  }, [snapshot]);
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf); }, [pdf]);

  async function openPdf() {
    setError('');
    setBusy(true);
    try {
      const { renderIssuedCertificate } = await import('@/utils/certificatePdfRenderer');
      let status = await getVerificationIndexRecord(snapshot.verificationId).then(
        (value) => value?.status ?? 'unverified', () => 'unverified' as const,
      );
      if (status === 'valid' && (record?.status === 'revoked' || record?.status === 'superseded')) status = record.status;
      const blob = await renderIssuedCertificate(snapshot, {
        ...settings, historicalStatus: status === 'valid' ? undefined : status,
      });
      if (mounted.current) setPdf(URL.createObjectURL(blob));
    } catch {
      setError('Could not generate the PDF from the issuance snapshot.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-4 border-t border-slate-100 pt-3">
      <p className="whitespace-pre-wrap break-words text-sm">{snapshot.citation}</p>
      {snapshot.sourceRef?.module === 'recognition' && <p className="break-words text-sm">
        Recognition · {snapshot.sourceRef.label}
      </p>}
      <div className="flex flex-wrap items-start gap-5">
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold text-navy-900">Issuance history</h4>
          <ul className="mt-1 space-y-1 break-words text-sm text-slate-700">
            <li>Issued {snapshot.issuedAt.slice(0, 10)} by {snapshot.issuedByName}</li>
            {(record?.revokedAt || verification?.revokedDate) && (
              <li>Revoked {(record?.revokedAt || verification?.revokedDate)?.slice(0, 10)}</li>
            )}
            {verification?.supersededByRef && <li>Replaced by {verification.supersededByRef}</li>}
            {record?.supersedesId && <li>Replaces an earlier certificate in your vault.</li>}
          </ul>
        </div>
        <Link className="text-sm font-semibold text-navy-700 underline" to={`/verify/${snapshot.verificationId}`}>
          {qr && <img alt="Internal verification QR" className="mb-1 h-24 w-24" src={qr} />}
          Verify certificate
        </Link>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={() => void openPdf()}>{busy ? 'Generating…' : 'Preview PDF'}</button>
        {verification?.status === 'valid' && (!record || record.status === 'issued') && (
          <button className={control} onClick={() => setRequesting(!requesting)}>
            {requesting ? 'Cancel correction' : 'Request correction'}
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      {pdf && (
        <div className="space-y-2">
          <a className="inline-block rounded-lg bg-navy-800 px-3 py-2 text-sm text-white" href={pdf}
            download={`${snapshot.referenceNumber.replace(/[^\w-]/g, '-')}.pdf`}>Download PDF</a>
          <object aria-label="Certificate PDF preview" className="h-[55vh] w-full rounded-lg border" data={pdf} type="application/pdf">
            <p>Inline preview is unavailable on this device. Use Download PDF.</p>
          </object>
        </div>
      )}
      {requesting && <CertificateCorrectionForm credentialId={snapshot.credentialId} uid={uid}
        name={identity?.displayName || 'Member'} onDone={() => setRequesting(false)} />}
    </div>
  );
}

export function MemberDocumentVaultPage() {
  const { identity, effectiveRole } = useAuth();
  const { hasPermission } = usePortalData();
  const uid = identity?.uid || '';
  const [tab, setTab] = useState<'certificates' | 'letters' | 'requests' | 'review'>('certificates');
  const [entries, setEntries] = useState<VaultCertificate[]>([]);
  const [page, setPage] = useState<PaginatedResult<CertificateSnapshotVersion>>();
  const [cursor, setCursor] = useState<PaginatedResult<CertificateSnapshotVersion>['lastCursor']>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', session: '' });
  const canReplace = effectiveRole === 'super_admin' || hasPermission('certificates.revoke');
  const canPrepare = effectiveRole === 'super_admin' || hasPermission('certificates.prepare');
  const canReview = canReplace || canPrepare;
  useEffect(() => {
    if (!uid) return;
    let current = true;
    listMemberCertificateSnapshots(uid, cursor).then(async (next) => {
      const loaded = await Promise.all(next.items.map(async (snapshot) => ({
        snapshot, verification: await getVerificationIndexRecord(snapshot.verificationId).catch(() => null),
      })));
      if (!current) return;
      setEntries((existing) => cursor ? [...existing, ...loaded] : loaded);
      setPage(next);
    }).catch(() => { if (current) setError('Could not load certificates. Please refresh to try again.'); });
    return () => { current = false; };
  }, [uid, cursor]);

  const sessions = new Map(entries.map(({ snapshot }) => [snapshot.sessionId, snapshot.sessionLabel]));
  const grouped = groupVaultCertificates(entries, filters);
  const items = [
    { key: 'certificates', label: 'Certificates' },
    { key: 'letters', label: 'Official letters' },
    { key: 'requests', label: 'My correction requests' },
    ...(canReview ? [{ key: 'review', label: 'Review requests' } as const] : []),
  ] as const;

  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-bold text-navy-900">Member Document Vault</h1>
      <div className="flex flex-wrap gap-2">
        {items.map(({ key, label }) => (
          <button key={key} aria-pressed={key === tab} className={key === tab ? button : control}
            onClick={() => setTab(key)}>{label}</button>
        ))}
        <Link to="/verify" className={control}>Verify a certificate</Link>
      </div>
      {tab === 'letters' && <MemberCorrespondence />}
      {(tab === 'requests' || (tab === 'review' && canReview)) && (
        <CertificateCorrectionRequests key={tab} uid={uid} name={identity?.displayName || 'Member'}
          review={tab === 'review'} canPrepare={canPrepare} canReplace={canReplace} />
      )}
      {tab === 'certificates' && (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <input className={control} aria-label="Search certificates" placeholder="Search loaded certificates"
              value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} />
            <select className={control} aria-label="Academic session" value={filters.session}
              onChange={(event) => setFilters({ ...filters, session: event.target.value })}>
              <option value="">All academic sessions</option>
              {[...sessions].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
            <select className={control} aria-label="Certificate status" value={filters.status}
              onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
              <option value="">All statuses</option><option value="valid">Issued</option>
              <option value="revoked">Revoked</option><option value="superseded">Superseded</option>
              <option value="unverified">Status unavailable</option>
            </select>
          </div>
          {error && <p role="alert">{error}</p>}
          {!page && !error && <p role="status">Loading your certificates…</p>}
          {page && !grouped.size && <p>No certificates match.</p>}
          {[...grouped].map(([session, rows]) => (
            <section key={session} className="space-y-2">
              <h2 className="text-lg font-semibold text-navy-900">{sessions.get(session)}</h2>
              {rows.map((entry) => {
                const { snapshot, verification } = entry;
                return (
                  <article key={snapshot.id} className="rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 break-words">
                        <h3 className="font-bold text-navy-900">{snapshot.title}</h3>
                        <p className="text-sm text-slate-600">{snapshot.referenceNumber} · {snapshot.categoryLabel}</p>
                        <p className="text-sm font-medium capitalize">{verification?.status === 'valid' ? 'Issued' : verification?.status || 'Status unavailable'}</p>
                      </div>
                      <button className={control} aria-expanded={selected === snapshot.id}
                        aria-label={`${selected === snapshot.id ? 'Close' : 'Open'} ${snapshot.title}`}
                        onClick={() => setSelected(selected === snapshot.id ? '' : snapshot.id)}>
                        {selected === snapshot.id ? 'Close' : 'Details'}
                      </button>
                    </div>
                    {selected === snapshot.id && <CertificateDetail key={snapshot.id} entry={entry} uid={uid} />}
                  </article>
                );
              })}
            </section>
          ))}
          {page?.hasMore && <button className={button} disabled={page.lastCursor === cursor}
            onClick={() => { setError(''); setCursor(page.lastCursor); }}>Load more certificates</button>}
        </>
      )}
    </section>
  );
}
