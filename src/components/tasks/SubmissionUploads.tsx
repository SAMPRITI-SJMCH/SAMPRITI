import { useEffect, useRef, useState } from 'react';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { USE_CLOUD_FUNCTIONS, USE_FIREBASE_EMULATORS } from '@/config/firebase.config';
import { getFirebaseClient } from '@/services/firebase/client';
import type { AttachmentRef } from '@/types/domain';
import { readStoragePolicy, validateFileDeclaration } from '../../../submission-storage/policy';

const WORKER = 'https://sampriti-cms-storage.editorialteamsampriti.workers.dev';
const localWorker = import.meta.env.VITE_LOCAL_SUBMISSION_WORKER;

function endpoint(task: string, version: string, id: string) {
  const origin = USE_FIREBASE_EMULATORS ? localWorker : WORKER;
  if (!origin || (USE_FIREBASE_EMULATORS && !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin))) {
    throw new Error('Local submission storage is unavailable.');
  }
  return `${origin}/v1/submissions/${encodeURIComponent(task)}/${encodeURIComponent(version)}/${encodeURIComponent(id)}`;
}

async function token() {
  const user = getFirebaseClient().auth.currentUser;
  if (!user) throw new Error('Sign in to access submission files.');
  return user.getIdToken();
}

export async function downloadSubmissionFile(task: string, version: string, file: AttachmentRef) {
  const response = await fetch(endpoint(task, version, file.storagePath), {
    headers: { Authorization: `Bearer ${await token()}` },
    redirect: 'error',
  });
  if (!response.ok) throw new Error('This attachment is currently unavailable.');
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

interface Entry {
  id: string;
  file: File;
  progress: number;
  attachment?: AttachmentRef;
  error?: string;
}

export function useSubmissionUploads(taskId: string | undefined) {
  const { publishedConfig } = useConfiguration();
  const policy = readStoragePolicy(publishedConfig.submissionStorage);
  const enabled = policy.enabled && !USE_CLOUD_FUNCTIONS && (!USE_FIREBASE_EMULATORS || !!localWorker);
  const [version, setVersion] = useState(() => crypto.randomUUID());
  const [files, setFiles] = useState<Entry[]>([]);
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState(false);
  const active = useRef<AbortController | null>(null);

  function reset() {
    active.current?.abort();
    active.current = null;
    setUploading(false);
    setFiles([]);
    setMessage('');
    setVersion(crypto.randomUUID());
  }

  useEffect(() => {
    reset();
    return () => active.current?.abort();
  }, [taskId]);

  function update(id: string, change: Partial<Entry>) {
    setFiles((current) => current.map((entry) => entry.id === id ? { ...entry, ...change } : entry));
  }

  async function upload(entries: Entry[]) {
    if (!taskId || active.current || !enabled) return;
    const controller = new AbortController();
    active.current = controller;
    setUploading(true);
    try {
      for (const entry of entries) {
        if (controller.signal.aborted) {
          update(entry.id, { error: 'Upload cancelled.' });
          continue;
        }
        update(entry.id, { error: undefined, progress: 0 });
        try {
          const bearer = await token();
          const attachment = await new Promise<AttachmentRef>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('PUT', endpoint(taskId, version, entry.id));
            xhr.responseType = 'json';
            xhr.timeout = 300_000;
            xhr.setRequestHeader('Authorization', `Bearer ${bearer}`);
            xhr.setRequestHeader('X-File-Name', encodeURIComponent(entry.file.name));
            xhr.setRequestHeader('X-File-Size', String(entry.file.size));
            xhr.setRequestHeader('Content-Type', 'application/octet-stream');
            xhr.upload.onprogress = (event) => update(entry.id, {
              progress: Math.min(99, Math.floor(100 * event.loaded / entry.file.size)),
            });
            xhr.onload = () => {
              if (xhr.status === 200 && xhr.response?.storagePath === entry.id) resolve(xhr.response);
              else reject(new Error(xhr.response?.error || 'Upload failed. Try again.'));
            };
            xhr.onerror = xhr.ontimeout = () => reject(new Error('Connection interrupted. Retry this file.'));
            xhr.onabort = () => reject(new Error('Upload cancelled.'));
            const abort = () => xhr.abort();
            xhr.onloadend = () => controller.signal.removeEventListener('abort', abort);
            if (controller.signal.aborted) {
              reject(new Error('Upload cancelled.'));
              return;
            }
            controller.signal.addEventListener('abort', abort, { once: true });
            xhr.send(entry.file);
          });
          if (active.current === controller) update(entry.id, { attachment, progress: 100 });
        } catch (error) {
          if (active.current === controller) update(entry.id, {
            error: error instanceof Error ? error.message : 'Upload failed.',
          });
        }
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        setUploading(false);
      }
    }
  }

  function select(selected: FileList | null) {
    if (!selected?.length || active.current) return;
    try {
      if (files.length + selected.length > policy.maxFiles) {
        throw new Error(`Choose up to ${policy.maxFiles} files per submission.`);
      }
      const next = [...selected].map((file) => {
        validateFileDeclaration(policy, file.name, file.size);
        return { file, id: crypto.randomUUID(), progress: 0 };
      });
      setMessage('');
      setFiles((current) => [...current, ...next]);
      void upload(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not select files.');
    }
  }

  return {
    policy, enabled, version, files, message, uploading, select, reset,
    blocked: uploading || files.some((file) => !file.attachment),
    attachments: files.flatMap((file) => file.attachment ? [file.attachment] : []),
    cancel: () => active.current?.abort(),
    retry: (entry: Entry) => void upload([entry]),
  };
}

export function SubmissionUploadControls({ uploads, disabled }: {
  uploads: ReturnType<typeof useSubmissionUploads>;
  disabled: boolean;
}) {
  if (!uploads.enabled && !uploads.files.length) return null;
  const { policy } = uploads;
  return (
    <fieldset className="space-y-2 text-xs text-slate-600" disabled={disabled}>
      <label className="block font-medium text-navy-800">
        Supporting files
        <input type="file" multiple className="mt-1 block w-full" disabled={uploads.uploading || !uploads.enabled}
          accept={policy.formats.flatMap((format) => format === 'jpg' ? ['.jpg', '.jpeg'] : ['.' + format]).join(',')}
          onChange={(event) => { uploads.select(event.target.files); event.target.value = ''; }} />
      </label>
      <p>Up to {policy.maxFiles} files, {Math.floor(policy.maxFileBytes / 1024 / 1024 * 10) / 10} MB each.</p>
      {uploads.message && <p role="alert">{uploads.message}</p>}
      <ul className="space-y-2">
        {uploads.files.map((entry) => (
          <li key={entry.id} className="break-all">
            <div>{entry.file.name} · {entry.file.size.toLocaleString()} bytes</div>
            {entry.error ? <div role="status">{entry.error}</div> :
              entry.attachment ? <div>Uploaded</div> :
              <progress aria-label={`Uploading ${entry.file.name}`} value={entry.progress} max={100} />}
            {entry.error && <button type="button" className="btn-ghost text-xs" onClick={() => uploads.retry(entry)}
              disabled={uploads.uploading || !uploads.enabled}>Retry file</button>}
          </li>
        ))}
      </ul>
      {uploads.uploading && <button type="button" className="btn-secondary text-xs" onClick={uploads.cancel}>Cancel upload</button>}
      {uploads.files.length > 0 && !uploads.uploading &&
        <button type="button" className="btn-ghost text-xs" onClick={uploads.reset}>Clear files</button>}
    </fieldset>
  );
}
