import type { SaveFollowUp } from '@/services/functions/saveFollowUps';

const warningMessages: Record<SaveFollowUp, string> = {
  memberStats: 'Some member statistics could not be updated.',
  projectProgress: 'Project progress could not be refreshed.',
  notifications: 'Some notifications could not be sent.',
  audit: 'The activity log entry could not be recorded.',
};

export interface SaveFeedbackMessage {
  message: string;
  warnings?: SaveFollowUp[];
}

export function SaveFeedback({ message, warnings }: SaveFeedbackMessage) {
  return (
    <div aria-live="polite" className="space-y-2">
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
        {message}
      </div>
      {warnings?.length ? (
        <ul className="space-y-1 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
          {warnings.map((warning) => <li key={warning}>{warningMessages[warning]}</li>)}
        </ul>
      ) : null}
    </div>
  );
}
