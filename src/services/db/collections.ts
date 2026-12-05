import { Timestamp } from 'firebase/firestore';

export const COLLECTIONS = {
  MEMBERS: 'members',
  MEMBER_INVITES: 'member_invites',
  ENROLLMENT_REQUESTS: 'enrollment_requests',
  TEAMS: 'teams',
  EVENTS: 'events',
  TASKS: 'tasks',
  TASK_SUBMISSIONS: 'task_submissions',
  CREDIT_TRANSACTIONS: 'credit_transactions',
  ANNOUNCEMENTS: 'announcements',
  NOTIFICATIONS: 'notifications',
  AUDIT_LOGS: 'audit_logs',
  SYSTEM_SETTINGS: 'system_settings',
  CONFIG_PUBLISHED: 'config_published',
  CONFIG_DRAFTS: 'config_drafts',
  CONFIG_VERSIONS: 'config_versions',
  ACADEMIC_SESSIONS: 'academic_sessions',
  ROLE_DEFINITIONS: 'role_definitions',
  WORKFLOW_TEMPLATES: 'workflow_templates',
  WORKFLOW_VERSIONS: 'workflow_versions',
} as const;

export function toIsoString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') {
    return value;
  }
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}
