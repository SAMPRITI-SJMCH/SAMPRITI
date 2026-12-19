import { useCallback, useEffect, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import type { CredentialHistoryEntry } from '@/types/domain';

export const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm';
export const actionButton = 'rounded-lg border border-navy-200 bg-white px-3 py-2 text-sm font-semibold text-navy-900 hover:bg-beige-50 disabled:opacity-50';
export const panel = 'min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4';

export function useCredentialRegister<T>(load: (cursor: QueryDocumentSnapshot | null) => Promise<{ items: T[]; cursor: QueryDocumentSnapshot | null }>) {
  const [rows, setRows] = useState<T[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [generation, setGeneration] = useState(0);
  const [next, setNext] = useState<QueryDocumentSnapshot | null>(null);
  useEffect(() => {
    let current = true;
    setLoading(true);
    if (!next) { setRows([]); setCursor(null); }
    load(next).then((page) => {
      if (!current) return;
      setRows((before) => next ? [...before, ...page.items] : page.items);
      setCursor(page.cursor);
    }).catch((err: unknown) => {
      if (current) setError(err instanceof Error ? err.message : 'The register is unavailable.');
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [load, next, generation]);
  const refresh = useCallback(() => { setNext(null); setGeneration((value) => value + 1); }, []);
  async function perform(work: () => Promise<unknown>, success: string) {
    setError(''); setMessage(''); setLoading(true);
    try { await work(); setMessage(success); refresh(); return true; }
    catch (err) { setError(err instanceof Error ? err.message : 'The change could not be saved.'); setLoading(false); return false; }
  }
  return { rows, cursor, loading, message, error, perform, refresh, more: () => setNext(cursor) };
}

export function RegisterFeedback({ error, message }: { error: string; message: string }) {
  return <>{error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
    {message && <p role="status" className="text-sm text-emerald-800">{message}</p>}</>;
}

export function CredentialHistory({ entries }: { entries: CredentialHistoryEntry[] }) {
  return <details className="text-sm">
    <summary className="cursor-pointer font-semibold text-navy-900">History</summary>
    <ol className="mt-2 space-y-1 break-words">
      {[...entries].reverse().map((entry, index) => <li key={index}>
        {entry.at.slice(0, 10)} · {entry.actorName} · {entry.action.replaceAll('_', ' ')}{entry.note && ` · ${entry.note}`}
      </li>)}
    </ol>
  </details>;
}
