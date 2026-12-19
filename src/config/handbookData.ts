export interface HandbookArticle {
  id: string;
  title: string;
  category:
    | 'Portal Operations'
    | 'Governance & Continuity'
    | 'Events, Competitions & Credits'
    | 'Website CMS & Media'
    | 'Maintenance & Limitations';
  studioSection: 'overview' | 'branding' | 'calendar' | 'meetings' | 'members' | 'sessions' | 'events' | 'workflows' | 'website' | 'system';
  summary: string;
  steps: string[];
  cautions: string[];
}

export const ADMINISTRATOR_HANDBOOK_ARTICLES: HandbookArticle[] = [
  {
    id: 'getting-started',
    title: '1. Getting Started with Administration Studio',
    category: 'Portal Operations',
    studioSection: 'overview',
    summary: 'How Secretaries and Super Admins navigate the portal without touching source code or terminal tools.',
    steps: [
      'Open Admin Studio from the main sidebar using an active Secretary, Super Admin, or custom-role account.',
      'Notice that Branding, Taxonomy, and Credit Limits edit a safe Draft first. Always Save Draft -> Preview Changes -> Publish Live.',
      'Sessions, Roles, Events, Workflows, Website Manager, and System & Recovery save directly into their dedicated governance tabs.',
    ],
    cautions: [
      'Do not rely on hiding navigation items as security; Firestore Security Rules enforce every permission at the database layer.',
    ],
  },
  {
    id: 'members',
    title: '2. Member Management & Invite-Only Access',
    category: 'Portal Operations',
    studioSection: 'members',
    summary: 'Pre-inviting members, reviewing enrollment requests, and protecting private contact phone numbers.',
    steps: [
      'Open Member Directory (/members) to issue invitations by lowercase email and pre-set role/designation.',
      'When an invited member signs in with Google or Email/Password using that exact email, their membership activates automatically.',
      'Super Admins can sign in directly without an invite via their designated verified custodian account.',
    ],
    cautions: [
      'Private phone numbers live in a separate isolated private record and are never exposed in public directory or website cards.',
    ],
  },
  {
    id: 'roles-permissions',
    title: '3. Dynamic Roles & Granular Permissions',
    category: 'Governance & Continuity',
    studioSection: 'members',
    summary: 'Separating institutional designations (Assistant Secretary, Secretary, Editor, etc.) from system security authorities and custom roles.',
    steps: [
      'Open Admin Studio -> Members & Governance -> Custom Roles & Permissions Matrix.',
      'Create or duplicate a role, select specific checkboxes (e.g., submissions.review, cms.content.edit), and preview effective capabilities.',
      'Assign custom roles to members or manage serving Secretaries independently; institutional display designations never grant or limit Super Admin custody.',
    ],
    cautions: [
      'Default Secretaries can edit Website drafts/media/publications, while cms.publish, continuity.backup, continuity.recovery, and continuity.assets remain restricted unless explicitly delegated.',
    ],
  },
  {
    id: 'tasks-workflows',
    title: '4. Task & Workflow Management',
    category: 'Events, Competitions & Credits',
    studioSection: 'workflows',
    summary: 'Designing multi-stage approval pipelines (Proofreading, Editorial Review, Photography) that lock per task.',
    steps: [
      'Open Admin Studio -> Workflows & Credits -> Workflow Template Designer to create or customize workflow stages and reviewer rules.',
      'Publish the template so new tasks pin an immutable workflow version snapshot.',
      'Reviewers inspect submissions from Tasks & Submissions; self-approval is always blocked by database rules.',
    ],
    cautions: [
      'Editing a workflow template never alters tasks already created under an older version.',
    ],
  },
  {
    id: 'events-competitions',
    title: '5. Events & Competitions Studio',
    category: 'Events, Competitions & Credits',
    studioSection: 'events',
    summary: 'Running workshops, literary contests, quizzes, and multi-round competitions with atomic seat limits.',
    steps: [
      'Open Admin Studio -> Events & Competitions -> Event & Competition Studio and start from Quick Setup or one of 7 starter templates.',
      'Set participant capacity, optional waitlist, schedule items, rounds, and assigned judges, then Publish.',
      'Use Duplicate to clone past annual competitions into a new academic session.',
    ],
    cautions: [
      'Archived competitions freeze edits, registrations, scores, and credit payouts permanently.',
    ],
  },
  {
    id: 'registration-forms',
    title: '6. Dynamic Registration & Feedback Forms',
    category: 'Events, Competitions & Credits',
    studioSection: 'events',
    summary: 'Building custom no-code event registration, submission, attendance, and feedback forms.',
    steps: [
      'Open Events & Competitions -> Dynamic Forms & Responses and customize or initialize starter forms.',
      'Publish the form to lock an immutable form version linked to events.',
      'Browse recorded submissions and export CSV files (formulas are automatically neutralized against spreadsheet injection).',
    ],
    cautions: [
      'Unauthenticated public registration on the external website remains disabled until Stage 3 App Check and Blaze anti-abuse guards are active.',
    ],
  },
  {
    id: 'judging-scoring',
    title: '7. Anonymous Judging, Scoring & Official Results',
    category: 'Events, Competitions & Credits',
    studioSection: 'events',
    summary: 'Fair blind judging without leaking participant identities, plus approving official standings.',
    steps: [
      'Enable Anonymous Judging on competition rounds so judges only see Anonymous Entry codes and opaque upload storage keys.',
      'Lock round scoring after judges finish, then compute round standings, Review & Approve, and Publish Official Results.',
      'Release verified competition credits directly from published results.',
    ],
    cautions: [
      'Under Spark mode, ranking calculations run in the coordinator browser as provisional previews until approved & published. Authoritative server calculation awaits Blaze Cloud Functions.',
    ],
  },
  {
    id: 'credits-leaderboard',
    title: '8. Credit Policies & Leaderboards',
    category: 'Events, Competitions & Credits',
    studioSection: 'workflows',
    summary: 'Configuring contribution points, Secretary credit caps, podium size, and achievement badges.',
    steps: [
      'Open Workflows & Credits -> Credit Limits, Access & Leaderboard to tune priority credit defaults, Secretary single-award cap, and badges.',
      'Save Draft and Publish Live so future awards follow the new caps immediately.',
    ],
    cautions: [
      'Past credit transactions remain immutable and are always preserved across academic sessions and leaderboards.',
    ],
  },
  {
    id: 'academic-sessions',
    title: '9. Academic Sessions & Historical Archives',
    category: 'Governance & Continuity',
    studioSection: 'sessions',
    summary: 'Managing academic years cleanly while preserving every volume’s frozen leaderboard and office bearers.',
    steps: [
      'Create the upcoming Academic Session under Admin Studio -> Academic Sessions.',
      'When the term ends, review preflight unfinished tasks/events, capture frozen snapshots, and execute Annual Rollover.',
      'Switch the sidebar session selector anytime to inspect archived volumes read-only.',
    ],
    cautions: [
      'Only one academic session may be active at a time, enforced atomically via system_settings/active_session.',
    ],
  },
  {
    id: 'website-pages',
    title: '10. Website Visual Page Builder',
    category: 'Website CMS & Media',
    studioSection: 'website',
    summary: 'Designing SAMPRITI web pages with 9 templates and 19 safe, structured content blocks.',
    steps: [
      'Open Admin Studio -> Website Manager -> 2. Pages & Layouts.',
      'Create or edit a page, insert blocks from the 19-component catalog, reorder sections with arrows or drag-and-drop, and inspect Desktop/Tablet/Mobile previews.',
      'Save page draft; unpublished edits never leak to public visitors.',
    ],
    cautions: [
      'Raw HTML, <script>, <iframe>, and javascript: links are stripped or blocked at both editor validation and Firestore rules.',
    ],
  },
  {
    id: 'publications-boards',
    title: '11. Publications & Session Editorial Boards',
    category: 'Website CMS & Media',
    studioSection: 'website',
    summary: 'Publishing magazines, journal issues, and immutable per-session editorial boards.',
    steps: [
      'Use 3. Publications to manage Volume/Issue numbers, tables of contents, cover images, PDFs, or verified HTTPS links.',
      'Use 4. Editorial Board to curate advisors and office bearers pinned to the active session. Use Import Profile only with explicit public approval.',
    ],
    cautions: [
      'Changing a member designation later never alters historical archived editorial boards.',
    ],
  },
  {
    id: 'media-library',
    title: '12. Central Media Library & Draft Isolation',
    category: 'Website CMS & Media',
    studioSection: 'website',
    summary: 'Organizing images and PDFs safely with draft vs. public separation and deletion locks.',
    steps: [
      'Upload files (or register verified https:// links) under 5. Media Library with descriptive alt text and folder tags.',
      'Keep sensitive media as Draft Only until ready, then promote to Approved for Public Website.',
    ],
    cautions: [
      'Production Firebase Storage uploads depend on Storage bucket availability/billing. Assets used by published pages, publications, boards, or releases cannot be deleted.',
    ],
  },
  {
    id: 'website-publishing',
    title: '13. Website Publishing, Preview & 1-Click Rollback',
    category: 'Website CMS & Media',
    studioSection: 'website',
    summary: 'Previewing drafts on /website-preview and publishing atomic releases with instant rollback.',
    steps: [
      'Open /website-preview to verify Draft vs Published views across Desktop, Tablet, and Mobile.',
      'Open 9. Preview & Publishing History, resolve any pre-publish warnings, write a release summary, and Publish Website Release.',
      'Use 1-Click Rollback on any historical release to mint a safe forward release restoring that state.',
    ],
    cautions: [
      'Current preview renders locally inside the portal; direct integration into sampriti.live occurs in Stage 3.',
    ],
  },
  {
    id: 'backup-recovery',
    title: '14. Backup & Non-Destructive Recovery',
    category: 'Governance & Continuity',
    studioSection: 'system',
    summary: 'Exporting verified JSON/CSV snapshots and restoring configuration drafts safely.',
    steps: [
      'Open Admin Studio -> System & Recovery -> Backup Centre to export category-scoped JSON backups (with SHA-256 checksums) or CSV tables.',
      'Under Recovery & Rollback, upload a JSON backup to verify its checksum, schema compatibility, and diff preview before restoring drafts.',
      'For full database disaster recovery, follow BACKUP_AND_DISASTER_RECOVERY_GUIDE.md using trusted Admin CLI tools.',
    ],
    cautions: [
      'Browser backups export metadata/documents only (not binary Storage files). Browser recovery never touches custody locks, roles, credit ledgers, or archived terms.',
      'The credentials category requires an active, email-verified Super Admin. Officers-only and executive-only correspondence stays out of browser backups. Recovery cannot replay correspondence or recognition history.',
    ],
  },
  {
    id: 'annual-handover',
    title: '15. Annual Office-Bearer Handover & Super Admin Custody Succession',
    category: 'Governance & Continuity',
    studioSection: 'system',
    summary: 'Coordinating session archival, backup verification, assets, and optional designation-agnostic Super Admin custody transfer.',
    steps: [
      'Open System & Recovery -> Annual Handover Centre and work through the outgoing, incoming, technical, and governance checklists.',
      'Run Academic Session Rollover (for the new year) and Two-Step Super Admin Succession (nominating any eligible, verified, active successor regardless of designation) independently.',
      'Complete and save the Handover Record after verifying a recent backup and reviewing the Institutional Asset Register.',
      'Review pending recognition and letter approvals before rollover and confirm the incoming officers hold the required correspondence permissions.',
    ],
    cautions: [
      'App Super Admin transfer does NOT transfer Google Cloud / Firebase Console IAM, domain registrar, or GitHub repository ownership — update those externally per INSTITUTIONAL_HANDOVER_GUIDE.md.',
    ],
  },
  {
    id: 'troubleshooting',
    title: '16. Troubleshooting Common Issues',
    category: 'Maintenance & Limitations',
    studioSection: 'system',
    summary: 'Diagnosing sign-in gates, permission messages, unpublished edits, and preview warnings.',
    steps: [
      'Pending Approval on designated Super Admin email: verify the email is verified, member doc exists under members/{uid}, and system_settings/bootstrap matches (or see auth linking settings).',
      'Missing or insufficient permissions: confirm deployed firestore.rules match the repository and the member holds active status + required role/custom permission.',
      'Website changes not visible on Published view: check Draft vs Published status in 9. Preview & Publishing History.',
    ],
    cautions: [
      'Check Institutional Health Overview first to verify whether an issue is a pending draft, archived lock, or environment mode mismatch.',
    ],
  },
  {
    id: 'institutional-maintenance',
    title: '17. Institutional Maintenance & Known Limitations',
    category: 'Maintenance & Limitations',
    studioSection: 'system',
    summary: 'Honest summary of external dependencies, asset register hygiene, and Stage 3 roadmap.',
    steps: [
      'Keep all official society emails, domain registrar, hosting, Firebase project ID, Git repository owner, and renewal dates updated in the Institutional Asset Register.',
      'Audit Super Admin succession, backup frequency (monthly & prior to handover), and custom role assignments each semester.',
    ],
    cautions: [
      'NEVER store passwords, API secrets, recovery codes, or service account JSON keys inside the Institutional Asset Register or Firestore.',
      'Current system boundaries: public registration stays disabled (false), Storage uploads in live production depend on bucket billing, and sampriti.live wiring is pending Stage 3.',
    ],
  },
  {
    id: 'daily-workspace',
    title: '18. Daily Workspace, My Work & Review Inbox',
    category: 'Portal Operations',
    studioSection: 'branding',
    summary: 'Customizing My Daily Workspace, using List vs Kanban in My Work, understanding deadline buckets, and scoping Reviewer Inbox access.',
    steps: [
      'Members land on Dashboard -> My Daily Workspace for a deduplicated priority feed (Overdue, Revisions Needed, Due Today, Pending Reviews, Prerequisites), clickable personal stats, and active My Projects.',
      'Open My Work (/my-work) to filter tasks by view, project, team, priority, deadline, or academic session, toggle subtasks, or move cards cleanly between workflow-allowed Kanban stages.',
      'Authorized Reviewers (Super Admin, holders of submissions.review, or explicitly appointed task reviewers) see Review Inbox (/reviews) with Pending, Newly Submitted, Resubmitted, Revision Follow-ups, and 3-Day Escalated queues.',
      'Customize welcome text, operational timezone (default Asia/Kolkata), upcoming deadline window, and homepage section order under Admin Studio -> Branding & Navigation -> Dashboard & Member Workspace Layout.',
    ],
    cautions: [
      'Team Leaders and Project Coordinators NEVER gain approval or credit-award rights automatically; only explicit reviewer designation or submissions.review permission grants Review Inbox actions, and self-approval is always blocked.',
    ],
  },
  {
    id: 'notifications-mentions-acknowledgements',
    title: '19. Notification Centre, @Mentions, Acknowledgements & Activity Feed',
    category: 'Portal Operations',
    studioSection: 'members',
    summary: 'Managing categorized notifications, @mention discussions, mandatory announcement receipts, task visibility separation (tasks.view_all), and personal preferences.',
    steps: [
      'Use the header Notification Bell dropdown for instant unread preview, Mark All Read, and contextual links, or open Notifications (/notifications) for chronological buckets (Today, Yesterday, Earlier This Week, Earlier This Month, Older), category tabs, priority/date filters, and archive/restore.',
      'In project discussions, type @ to tag teammates permitted under the selected visibility scope; Coordinator & Team Leader-only updates restrict @mention suggestions strictly to coordinators and leaders.',
      'When publishing official circulars under Announcements, set Priority (General/Important/Urgent), Audience scope, and Require Acknowledgement receipts; Track Receipts exports versioned compliance CSV tables cleanly.',
      'Under My Profile -> Personal Notification Preferences, opt out of optional categories while mandatory security, governance, revision, escalation, and required acknowledgement notices stay enabled.',
      'Under Admin Studio -> Roles & Governance, grant Read All Society Tasks (tasks.view_all) separately from submissions.review when reviewers should browse society-wide boards.',
    ],
    cautions: [
      'Under Firebase Spark mode, in-app persisted action alerts and live computed deadline/acknowledgement reminders work automatically; scheduled background offline Web Push digests remain deferred until Cloud Functions are enabled.',
    ],
  },
  {
    id: 'calendar-scheduling',
    title: '20. Unified Calendar, Recurring Schedules & Private Personal Reminders',
    category: 'Portal Operations',
    studioSection: 'calendar',
    summary: 'Planning across Month/Week/Day/Agenda views, managing recurring schedules and academic restriction windows, exporting .ics snapshots, and protecting private personal reminders.',
    steps: [
      'Open Calendar (/calendar) to switch between Month, Week, Day, and Agenda views, filter by scope (My Calendar, Society Calendar, Project Calendar, Team Calendar, and Leadership Calendar for authorized leads), or toggle Sunday/Monday first day of week.',
      'Authorized Secretary / Schedule Managers (calendar.manage) and active Project Coordinators (for their own project team scope) can create society schedules, configure bounded recurrences (daily, weekly, monthly, yearly), and cancel or edit single occurrences or entire series.',
      'Advisory Conflict & Academic Window warnings highlight overlapping room bookings, concurrent team schedules, same-day competing deadlines, and Examination Period / Holiday windows configured under Admin Studio -> Calendar & Scheduling.',
      'Any active member can create Private Personal Reminders (strictly owner-isolated via ownerUid == uid in Firestore rules), complete or snooze them, and view them inside My Calendar and My Day.',
      'Use Add to Calendar (.ics) to download standard RFC 5545 point-in-time snapshots for external apps without auto-syncing future portal changes.',
    ],
    cautions: [
      'Conflict checks only inspect schedules visible to your role (private personal reminders and restricted leadership calendars remain confidential), and room overlap warnings are advisory rather than transactional locks.',
      'Downloaded .ics files are static point-in-time snapshots; future reschedules in SAMPRITI require re-downloading.',
    ],
  },
  {
    id: 'meetings-records',
    title: '21. Meeting Management, Room Coordination, Attendance & Minutes',
    category: 'Portal Operations',
    studioSection: 'meetings',
    summary: 'Proposing and approving meetings, reserving the Journal Society Room, verifying attendance/QR check-ins, releasing attendance credits, approving Minutes, and converting action items to tasks.',
    steps: [
      'Any active member can propose a meeting under Meetings (/meetings); authorized approvers (meetings.approve) review, request changes, reschedule, or schedule without self-approval.',
      'Select the Journal Society Room (College Library, SJMCH Puri) to lock deterministic 30-minute reservation slots transactionally and record the digital Room Usage Register alongside the physical Library Register.',
      'Organizers open attendance, optionally display a temporary opaque QR check-in token (recording Pending Verification until verified), finalize attendance, and release per-meeting attendance credits (disabled by default) through atomic ledger transactions.',
      'Prepare structured Minutes of Meeting, submit through configured single or joint (Secretary + Super Admin) distinct-person approval workflows, track Resolutions, convert Action Items into workflow tasks, and export A4 PDFs or CSVs.',
    ],
    cautions: [
      'Portal room reservation approval does not replace official college administration authorization; the digital Room Usage Register supplements the physical Library Register.',
      'Account-based Minutes approval represents internal governance sign-off rather than legally certified cryptographic digital signatures.',
    ],
  },
];
