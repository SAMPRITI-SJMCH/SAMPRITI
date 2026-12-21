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
  submission: Pick<TaskSubmission, 'attachments' | 'externalLinks'>;
}) {
  const resources = [
    ...submission.attachments.map((file, index) => ({
      label: typeof file?.name === 'string' ? file.name : `Attachment ${index + 1}`,
      url: resourceUrl(file?.url),
    })),
    ...(submission.externalLinks ?? []).map((url, index) => ({
      label: `Collaboration link ${index + 1}`,
      url: resourceUrl(url),
    })),
  ];

  if (!resources.length) return null;

  return (
    <ul className="flex flex-wrap gap-2" aria-label="Submission resources">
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
  );
}
