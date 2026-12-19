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
  ANNOUNCEMENT_ACKNOWLEDGEMENTS: 'announcement_acknowledgements',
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
  EVENT_TEMPLATES: 'event_templates',
  EVENT_SLOTS: 'event_slots',
  PUBLIC_EVENTS: 'public_events',
  FORM_DEFINITIONS: 'form_definitions',
  FORM_VERSIONS: 'form_versions',
  FORM_RESPONSES: 'form_responses',
  EVENT_REGISTRATIONS: 'event_registrations',
  COMPETITION_ENTRIES: 'competition_entries',
  EVENT_ENTRY_LINKS: 'event_entry_links',
  JUDGING_RUBRICS: 'judging_rubrics',
  RUBRIC_VERSIONS: 'rubric_versions',
  JUDGE_SCORES: 'judge_scores',
  COMPETITION_RESULTS: 'competition_results',
  WEBSITE_DRAFTS: 'website_drafts',
  WEBSITE_PUBLISHED: 'website_published',
  WEBSITE_RELEASES: 'website_releases',
  WEBSITE_PAGES: 'website_pages',
  WEBSITE_PAGE_VERSIONS: 'website_page_versions',
  PUBLICATIONS: 'publications',
  EDITORIAL_BOARDS: 'editorial_boards',
  MEDIA_ASSETS: 'media_assets',
  PUBLIC_ANNOUNCEMENTS: 'public_announcements',
  PUBLIC_ACHIEVEMENTS: 'public_achievements',
  PUBLIC_RESULTS: 'public_results',
  PROJECTS: 'projects',
  PROJECT_MILESTONES: 'project_milestones',
  PROJECT_UPDATES: 'project_updates',
  PROJECT_TEMPLATES: 'project_templates',
  CALENDAR_EVENTS: 'calendar_events',
  PERSONAL_REMINDERS: 'personal_reminders',
  MEETINGS: 'meetings',
  MEETING_COUNTERS: 'meeting_counters',
  MEETING_RSVPS: 'meeting_rsvps',
  MEETING_ATTENDANCE: 'meeting_attendance',
  MEETING_QR_CHALLENGES: 'meeting_qr_challenges',
  MEETING_MINUTES: 'meeting_minutes',
  MEETING_MINUTES_VERSIONS: 'meeting_minutes_versions',
  MEETING_RESOLUTIONS: 'meeting_resolutions',
  MEETING_ACTION_ITEMS: 'meeting_action_items',
  ROOM_BOOKINGS: 'room_bookings',
  ROOM_USAGE_REGISTERS: 'room_usage_registers',
  CONTRIBUTION_CLAIMS: 'contribution_claims',
  INSTITUTIONAL_REPORTS: 'institutional_reports',
  INSTITUTIONAL_REPORT_VERSIONS: 'institutional_report_versions',
  REPORT_TEMPLATES: 'report_templates',
  CERTIFICATE_TEMPLATES: 'certificate_templates',
  CERTIFICATE_TEMPLATE_VERSIONS: 'certificate_template_versions',
  CERTIFICATE_COUNTERS: 'certificate_counters',
  CERTIFICATE_DEDUPE: 'certificate_dedupe',
  CERTIFICATES: 'certificates',
  CERTIFICATE_VERSIONS: 'certificate_versions',
  CERTIFICATE_BATCHES: 'certificate_batches',
  CERTIFICATE_VERIFICATION_INDEX: 'certificate_verification_index',
  RECOGNITION_RECORDS: 'recognition_records',
  OFFICIAL_LETTERS: 'official_letters',
  OFFICIAL_LETTER_VERSIONS: 'official_letter_versions',
  CREDENTIAL_CORRECTION_REQUESTS: 'credential_correction_requests',
  BACKUP_RECORDS: 'backup_records',
  RECOVERY_LOGS: 'recovery_logs',
  HANDOVER_RECORDS: 'handover_records',
  INSTITUTIONAL_ASSETS: 'institutional_assets',
  EXPORT_MANIFESTS: 'export_manifests',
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
