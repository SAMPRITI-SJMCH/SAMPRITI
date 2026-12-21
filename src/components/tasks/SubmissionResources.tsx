import { useState } from 'react';
import { downloadSubmissionFile } from './SubmissionUploads';
import type { TaskSubmission } from '@/types/domain';

function resourceUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    if (value.startsWith('/cms-assets/') && !value.includes('\\')) return value;
  }
  return null;
}

export function SubmissionResources({ submission }: {
  submission: Pick<TaskSubmission, 'id' | 'taskId' | 'attachments' | 'externalLinks' | 'submittedAt'>;
}) {
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const attachments = Array.isArray(submission.attachments) ? submission.attachments : [];
  const storedFiles = attachments.filter((file) => file?.provider === 'drive' &&
    typeof file.name === 'string' && typeof file.storagePath === 'string' &&
    Number.isSafeInteger(file.sizeBytes) && file.sizeBytes > 0 && typeof file.contentType === 'string');
  const links = Array.isArray(submission.externalLinks) ? submission.externalLinks : [];
  const resources = [
    ...attachments.filter((file) => file?.provider !== 'drive').map((file, index) => ({
      label: typeof file?.name === 'string' ? file.name : `Attachment ${index + 1}`,
      url: resourceUrl(file?.url),
    })),
    ...links.map((url, index) => ({
      label: `Collaboration link ${index + 1}`,
      url: resourceUrl(url),
    })),
  ];

  if (!resources.length && !storedFiles.length) return null;

  async function download(file: typeof storedFiles[number]) {
    setPending(true);
    setMessage('');
    try {
      await downloadSubmissionFile(submission.taskId, submission.id, file);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Download failed.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      <ul className="flex flex-wrap gap-2" aria-label="Submission resources">
        {storedFiles.map((file) => (
          <li key={file.storagePath} className="max-w-full text-xs text-slate-600">
            <button type="button" disabled={pending} className="btn-secondary break-all text-xs"
              onClick={() => void download(file)}>{file.name}</button>
            <div className="break-all">{file.sizeBytes.toLocaleString()} bytes · {file.contentType}</div>
            <time dateTime={submission.submittedAt}>{new Date(submission.submittedAt).toLocaleString()}</time>
          </li>
        ))}
        {resources.map(({ label, url }, index) => (
          <li key={index}>
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="inline-block break-all rounded-lg border border-beige-300 bg-beige-50 px-3 py-1 text-xs font-medium text-navy-900 hover:bg-beige-100">
                {label}
              </a>
            ) : (
              <span className="text-xs text-slate-600">{label} (invalid link)</span>
            )}
          </li>
        ))}
      </ul>
      {message && <p role="alert" className="text-xs">{message}</p>}
    </div>
  );
}
