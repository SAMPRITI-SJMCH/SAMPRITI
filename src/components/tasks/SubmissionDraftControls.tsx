import { useEffect, useRef, useState } from 'react';
import { deleteDoc, doc, getDocFromServer, setDoc } from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';

interface SubmissionDraft {
  summary: string;
  links: string;
  checklistAcknowledged: boolean;
}

function draftRef(uid: string, taskId: string) {
  return doc(getFirebaseClient().db, 'members', uid, 'submission_drafts', taskId);
}

interface Props {
  uid: string;
  taskId: string;
  value: SubmissionDraft;
  onRestore: (draft: SubmissionDraft) => void;
  disabled?: boolean;
}

export function SubmissionDraftControls({ uid, taskId, value, onRestore, disabled }: Props) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const currentValue = useRef(value);
  currentValue.current = value;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function save() {
    if (value.summary.length > 4000 || value.links.length > 12000) {
      setMessage('Use up to 4,000 characters for notes and 12,000 for links.');
      return;
    }
    setPending(true);
    try {
      await setDoc(draftRef(uid, taskId), value);
      setMessage('Draft saved to your account.');
    } catch {
      setMessage('Could not save the draft. Your edits are still in this form.');
    } finally {
      setPending(false);
    }
  }

  async function restore() {
    setPending(true);
    try {
      const snapshot = await getDocFromServer(draftRef(uid, taskId));
      if (!mounted.current) return;
      if (snapshot.exists()) {
        if (value.summary !== currentValue.current.summary || value.links !== currentValue.current.links ||
            value.checklistAcknowledged !== currentValue.current.checklistAcknowledged) {
          setMessage('The form changed while loading. Restore again to replace the current edits.');
          return;
        }
        onRestore(snapshot.data() as SubmissionDraft);
        setMessage('Draft restored.');
      } else {
        setMessage('There is no saved draft for this task.');
      }
    } catch {
      setMessage('Could not load the draft. Check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  async function discard() {
    setPending(true);
    try {
      await deleteDoc(draftRef(uid, taskId));
      setMessage('Saved draft discarded. Your edits are still in this form.');
    } catch {
      setMessage('Could not discard the draft.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2 text-xs text-slate-600">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-secondary text-xs" disabled={disabled || pending} onClick={() => void save()}>
          Save Draft
        </button>
        <button type="button" className="btn-ghost text-xs" disabled={disabled || pending} onClick={() => void restore()}>
          Restore Saved Draft
        </button>
        <button type="button" className="btn-ghost text-xs" disabled={disabled || pending} onClick={() => void discard()}>
          Discard Saved Draft
        </button>
      </div>
      <p>Drafts save notes, links, and checklist choices. Keep a copy of any files you plan to attach.</p>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
