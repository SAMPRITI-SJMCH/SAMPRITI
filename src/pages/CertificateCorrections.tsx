import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  listCertificatesForMember, listCorrectionRequests, submitCertificateCorrection, updateCertificateCorrection,
  type PaginatedResult,
} from '@/services/db/credentials.repo';
import type { CertificateRecord, CredentialCorrectionRequest } from '@/types/domain';

type Field = CredentialCorrectionRequest['requestedFields'][number];
type Action = Parameters<typeof updateCertificateCorrection>[0]['action'];
const fields: Field[] = ['spelling', 'designation', 'session', 'category', 'citation', 'other'];
const control = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
const primary = 'rounded-lg bg-navy-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';

export function CertificateCorrectionForm({ credentialId, uid, name, onDone }: {
  credentialId: string; uid: string; name: string; onDone: () => void;
}) {
  const [field, setField] = useState<Field>('spelling');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await submitCertificateCorrection({ credentialId, uid, name, field, description });
      setSent(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not submit the request.');
    } finally {
      setBusy(false);
    }
  }
  if (sent) return <p role="status">Correction request submitted. <button className="underline" onClick={onDone}>Done</button></p>;
  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-2 rounded-xl bg-beige-50 p-3">
      <label className="grid gap-1 text-sm font-semibold">Field to correct
        <select className={control} value={field} onChange={(event) => setField(event.target.value as Field)}>
          {fields.map((value) => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-semibold">Requested change
        <textarea className={control} value={description} minLength={5} maxLength={2000} required
          onChange={(event) => setDescription(event.target.value)} />
      </label>
      <button className={primary} disabled={busy}>Submit correction request</button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}

function RequestCard({ item, uid, name, review, canPrepare, canReplace, onUpdated }: {
  item: CredentialCorrectionRequest; uid: string; name: string; review: boolean; canPrepare: boolean; canReplace: boolean;
  onUpdated: () => void;
}) {
  const [note, setNote] = useState('');
  const [replacementId, setReplacementId] = useState('');
  const [choices, setChoices] = useState<PaginatedResult<CertificateRecord>>();
  const [candidates, setCandidates] = useState<CertificateRecord[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canAct = review && item.requestedByUid !== uid;

  async function change(action: Action) {
    setBusy(true);
    setError('');
    try {
      await updateCertificateCorrection({ id: item.id, uid, name, action, note, replacementId });
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the request.');
    } finally {
      setBusy(false);
    }
  }
  async function loadReplacements() {
    setBusy(true);
    setError('');
    try {
      const next = await listCertificatesForMember({ recipientUid: item.requestedByUid, cursor: choices?.lastCursor });
      setChoices(next);
      setCandidates((current) => [...current, ...next.items.filter(
        (cert) => cert.replacementForId === item.credentialId && cert.status === 'issued' && !cert.supersedesId,
      )]);
    } catch {
      setError('Could not load replacement certificates.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="space-y-3 break-words rounded-2xl border border-beige-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-bold capitalize text-navy-900">{item.requestedFields.join(', ')} correction</h3>
        <span className="text-sm capitalize">{item.status.replaceAll('_', ' ')}</span>
      </div>
      <p className="text-xs text-slate-600">{item.requestedByName} · {item.createdAt.slice(0, 10)} · {item.credentialId}</p>
      <p className="whitespace-pre-wrap text-sm">{item.description}</p>
      {item.resolutionNote && <p className="text-sm">Resolution: {item.resolutionNote}</p>}
      {item.replacementCredentialId && <p className="text-sm">Replacement record: {item.replacementCredentialId}</p>}
      {!review && ['open', 'under_review'].includes(item.status) && (
        <button className={control} disabled={busy} onClick={() => void change('withdrawn')}>Withdraw request</button>
      )}
      {canAct && item.status === 'open' && (
        <button className={primary} disabled={busy} onClick={() => void change('under_review')}>Start review</button>
      )}
      {canAct && item.status === 'under_review' && (
        <div className="grid gap-2">
          <label className="grid gap-1 text-sm font-semibold">Resolution note
            <textarea className={control} value={note} maxLength={2000} onChange={(event) => setNote(event.target.value)} />
          </label>
          {canPrepare && <Link className="text-sm font-semibold text-navy-700 underline"
            to={`/certificates?replace=${item.credentialId}`}>Prepare replacement certificate</Link>}
          {canReplace && (
            <>
              <p className="text-sm text-slate-600">Issue a separate corrected certificate before linking it. The original PDF and record will be retained.</p>
              {(!choices || choices.hasMore) && <button className={control} disabled={busy}
                onClick={() => void loadReplacements()}>{choices ? 'Load more replacements' : 'Find issued replacements'}</button>}
              {choices && (
                <label className="grid gap-1 text-sm font-semibold">Issued replacement
                  <select className={control} value={replacementId} onChange={(event) => setReplacementId(event.target.value)}>
                    <option value="">{candidates.length ? 'Select replacement' : 'No eligible replacements loaded'}</option>
                    {candidates.map((cert) => <option key={cert.id} value={cert.id}>{cert.referenceNumber} · {cert.title}</option>)}
                  </select>
                </label>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <button className={control} disabled={busy || note.trim().length < 5}
              onClick={() => void change('rejected')}>Reject request</button>
            {canReplace && <button className={primary} disabled={busy || !replacementId || note.trim().length < 5}
              onClick={() => void change('approved_superseded')}>Link replacement and supersede original</button>}
          </div>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </article>
  );
}

export function CertificateCorrectionRequests({ uid, name, review, canPrepare, canReplace }: {
  uid: string; name: string; review: boolean; canPrepare: boolean; canReplace: boolean;
}) {
  const [items, setItems] = useState<CredentialCorrectionRequest[]>([]);
  const [page, setPage] = useState<PaginatedResult<CredentialCorrectionRequest>>();
  const [cursor, setCursor] = useState<PaginatedResult<CredentialCorrectionRequest>['lastCursor']>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    listCorrectionRequests({ requestedByUid: review ? undefined : uid, cursor }).then((next) => {
      if (!current) return;
      setPage(next);
      setItems((previous) => cursor ? [...previous, ...next.items] : next.items);
    }).catch(() => { if (current) setError(true); });
    return () => { current = false; };
  }, [uid, review, cursor, refresh]);
  return (
    <div className="space-y-3">
      {error && <p role="alert">Could not load correction requests.</p>}
      {!page && !error && <p role="status">Loading requests…</p>}
      {page && !items.length && <p>No correction requests.</p>}
      {items.filter((item) => item.credentialKind === 'certificate').map((item) => (
        <RequestCard key={item.id} item={item} uid={uid} name={name} review={review} canPrepare={canPrepare} canReplace={canReplace}
          onUpdated={() => { setCursor(null); setRefresh(refresh + 1); }} />
      ))}
      {page?.hasMore && <button className={control} disabled={page.lastCursor === cursor}
        onClick={() => setCursor(page.lastCursor)}>Load more requests</button>}
    </div>
  );
}
