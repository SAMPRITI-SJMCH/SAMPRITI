import { FORMATS, readStoragePolicy, type SubmissionStoragePolicy } from '../../../submission-storage/policy';
import type { DraftPortalConfiguration } from '@/types/domain';

export function SubmissionStorageSettings({ draft, onChange }: {
  draft: DraftPortalConfiguration;
  onChange: (value: SubmissionStoragePolicy) => void;
}) {
  const policy = draft.submissionStorage as SubmissionStoragePolicy | undefined ?? readStoragePolicy(undefined);
  return (
    <fieldset className="card space-y-3 p-4">
      <legend className="font-semibold text-navy-900">Task submission storage</legend>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={policy.enabled}
          onChange={(event) => onChange({ ...policy, enabled: event.target.checked })} />
        Allow private file uploads
      </label>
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
