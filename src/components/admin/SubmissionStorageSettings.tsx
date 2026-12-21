import { useEffect, useState } from 'react';
import { doc, getDocFromServer, runTransaction } from 'firebase/firestore';
import { FORMATS, PILOT_UID, ROLLOUT_PATH, readStoragePolicy, type SubmissionStoragePolicy } from '../../../submission-storage/policy';
import { getFirebaseClient } from '@/services/firebase/client';
import type { MemberProfile } from '@/types/domain';

export function SubmissionStorageSettings({ members, legacyPolicy }: {
  members: MemberProfile[];
  legacyPolicy: unknown;
}) {
  const [policy, onChange] = useState<SubmissionStoragePolicy>(() => readStoragePolicy(legacyPolicy));
  const [revision, setRevision] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const term = search.trim().toLowerCase();
  const candidates = members.filter((member) => member.status === 'active' && PILOT_UID.test(member.uid) &&
    [member.name, member.preferredName, member.email, member.uid].some((value) => value?.toLowerCase().includes(term)));

  useEffect(() => {
    let cancelled = false;
    const { db } = getFirebaseClient();
    void Promise.all([
      getDocFromServer(doc(db, ROLLOUT_PATH, 'policy')),
      getDocFromServer(doc(db, ROLLOUT_PATH, 'pilot_roster')),
    ]).then(([live, roster]) => {
      if (cancelled) return;
      const data = live.data();
      if (live.exists()) onChange(readStoragePolicy(data));
      const pilot = roster.data();
      if (data && pilot?.revision === data.revision && typeof pilot?.uids === 'string') {
        setSelected(pilot.uids.split(',').filter((uid: string) => PILOT_UID.test(uid)));
      }
      setRevision(typeof data?.revision === 'string' ? data.revision : '');
    }).catch(() => {
      if (!cancelled) setMessage('Could not load the published storage settings.');
    });
    return () => { cancelled = true; };
  }, []);

  async function publish() {
    if (saving || revision === null) return;
    const nextRevision = crypto.randomUUID();
    const nextPolicy = { mode: policy.mode, maxFiles: policy.maxFiles, maxFileBytes: policy.maxFileBytes,
      formats: policy.formats, revision: nextRevision };
    const uids = selected.join(',');
    const validated = readStoragePolicy(nextPolicy);
    if (validated.revision !== nextRevision || validated.mode !== policy.mode ||
        uids.length > 65536 || (policy.mode === 'pilot' && !selected.length)) {
      setMessage('Choose valid file limits and formats, and select members for Pilot mode.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const { db } = getFirebaseClient();
      const ref = doc(db, ROLLOUT_PATH, 'policy');
      await runTransaction(db, async (tx) => {
        const current = (await tx.get(ref)).data()?.revision;
        if ((typeof current === 'string' ? current : '') !== revision) {
          throw new Error('Storage settings changed. Reload before publishing.');
        }
        tx.set(ref, nextPolicy);
        tx.set(doc(db, ROLLOUT_PATH, 'pilot_roster'), { revision: nextRevision, uids });
        tx.set(doc(db, ROLLOUT_PATH, 'pilot_gate'), { revision: nextRevision });
      });
      setRevision(nextRevision);
      setMessage('Storage rollout published.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not publish the storage rollout.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <fieldset className="card space-y-3 p-4" disabled={saving || revision === null}>
      <legend className="font-semibold text-navy-900">Task submission storage</legend>
      <label className="block text-sm">
        Upload rollout
        <select className="input-field mt-1" value={policy.mode}
          onChange={(event) => onChange({ ...policy, mode: event.target.value as SubmissionStoragePolicy['mode'] })}>
          <option value="disabled">Disabled</option>
          <option value="pilot">Pilot (selected members only)</option>
          <option value="all">All eligible members</option>
        </select>
      </label>
      {policy.mode === 'pilot' && (
        <div className="space-y-2">
          <label className="block text-xs">Search pilot members
            <input type="search" className="input-field mt-1" value={search}
              onChange={(event) => setSearch(event.target.value)} />
          </label>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {candidates.map((member) => (
              <label key={member.uid} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selected.includes(member.uid)} onChange={(event) =>
                  setSelected(event.target.checked ? [...selected, member.uid] : selected.filter((uid) => uid !== member.uid))} />
                {member.name} ({member.email})
              </label>
            ))}
            {!candidates.length && <p className="text-xs">No matching active members.</p>}
          </div>
          <ul className="space-y-1 text-xs">
            {selected.map((uid) => (
              <li key={uid}>
                <button type="button" className="btn-ghost" onClick={() => setSelected(selected.filter((item) => item !== uid))}>
                  Remove {members.find((member) => member.uid === uid)?.name ?? uid} from pilot
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs">Files per submission
          <input className="input-field mt-1" type="number" min={1} max={5} value={policy.maxFiles || ''}
            onChange={(event) => onChange({ ...policy, maxFiles: Number(event.target.value) })} />
        </label>
        <label className="text-xs">Maximum file size (MB)
          <input className="input-field mt-1" type="number" min={1} max={20} value={policy.maxFileBytes / 1048576 || ''}
            onChange={(event) => onChange({ ...policy, maxFileBytes: Number(event.target.value) * 1048576 })} />
        </label>
      </div>
      <button type="button" className="btn-primary" onClick={() => void publish()}>Publish storage rollout</button>
      {message && <p role="status" className="text-sm">{message}</p>}
      <div className="flex flex-wrap gap-3">
        {(Object.keys(FORMATS) as SubmissionStoragePolicy['formats']).map((format) => (
          <label key={format} className="flex items-center gap-1 text-xs">
            <input type="checkbox" checked={policy.formats.includes(format)} onChange={(event) => onChange({
              ...policy,
              formats: event.target.checked ? [...policy.formats, format] : policy.formats.filter((item) => item !== format),
            })} />
            {format.toUpperCase()}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
