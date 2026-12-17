export interface FormattedErrorDetail {
  friendlyMessage: string;
  technicalDetails: string;
}

const SOURCE_LABELS: Record<string, string> = {
  tasks: 'project & member tasks',
  task_submissions: 'submission reviews',
  projects: 'projects workspace',
  credit_transactions: 'credit ledger',
  members: 'member directory',
  events: 'events & competitions',
  announcements: 'society announcements',
  notifications: 'notifications',
};

/**
 * Logs technical diagnostics to the developer console while returning plain,
 * non-alarming user copy suitable for the portal interface.
 */
export function formatFriendlyError(
  err: unknown,
  fallback = 'Something went wrong while completing that action. Please try again.',
  contextLabel?: string,
): FormattedErrorDetail {
  const technicalDetails = err instanceof Error ? err.message : String(err || fallback);
  if (err) {
    console.error(`[SAMPRITI Developer Log]${contextLabel ? ` [${contextLabel}]` : ''}`, err);
  }
  const lower = technicalDetails.toLowerCase();

  if (lower.includes('evaluation error') || lower.includes('property ') && lower.includes('undefined')) {
    return {
      friendlyMessage:
        'Some workspace items could not finish loading due to a sync rule mismatch. Try retrying sync or contact an administrator if this persists.',
      technicalDetails,
    };
  }
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    return {
      friendlyMessage:
        'You do not have permission for this specific item or action. If your role recently changed, try retrying sync or signing in again.',
      technicalDetails,
    };
  }
  if (lower.includes('failed-precondition') || lower.includes('index')) {
    return {
      friendlyMessage:
        'Workspace data is still preparing a required view index. Please retry in a moment.',
      technicalDetails,
    };
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('failed to fetch')
  ) {
    return {
      friendlyMessage:
        'Unable to reach the workspace service right now. Check your connection and select Retry.',
      technicalDetails,
    };
  }
  if (lower.includes('archived')) {
    return {
      friendlyMessage:
        'This archived record is permanently locked and cannot be modified.',
      technicalDetails,
    };
  }
  if (lower.includes('prerequisite') || lower.includes('blocked')) {
    return {
      friendlyMessage:
        'This step is waiting on required prerequisite tasks to be approved first.',
      technicalDetails,
    };
  }
  if (lower.includes('circular') || lower.includes('itself')) {
    return {
      friendlyMessage:
        'Choose task prerequisites that follow a clean forward order without loops.',
      technicalDetails,
    };
  }

  // Strip raw Firestore internal codes if present while keeping helpful business validation copy
  const cleaned = technicalDetails
    .replace(/FirebaseError:\s*/gi, '')
    .replace(/\((auth|firestore|storage)\/[a-z0-9-]+\)\.?/gi, '')
    .trim();

  return {
    friendlyMessage: cleaned && !cleaned.includes('L15') ? cleaned : fallback,
    technicalDetails,
  };
}

export function formatFriendlySyncError(source: string, err: unknown): {
  source: string;
  friendlyMessage: string;
  technicalDetails: string;
} {
  const area = SOURCE_LABELS[source] || source.replace(/_/g, ' ');
  const detail = formatFriendlyError(
    err,
    `Could not refresh ${area} right now. Please select Retry Sync.`,
    source,
  );
  return {
    source,
    friendlyMessage: `Unable to refresh ${area} right now. ${detail.friendlyMessage}`,
    technicalDetails: `[${source}] ${detail.technicalDetails}`,
  };
}
