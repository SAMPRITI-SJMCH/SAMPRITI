# SAMPRITI Portal Administrator Handbook

> This handbook is also built directly into **Administration Studio → System & Recovery → Admin Handbook** (with contextual **Handbook Guide** links across all Admin Studio tabs).

## Topics Covered (21 Plain-Language Guides)
1. **Getting Started with Administration Studio:** Navigating left-rail sections; Draft → Preview → Publish workflow for Branding/Taxonomy/Credits vs direct governance sections.
2. **Member Management & Invite-Only Access:** Issuing lowercase email invitations, approving enrollment requests, Super Admin direct sign-in, and private phone isolation (`members/{uid}/private/*`).
3. **Dynamic Roles & Granular Permissions:** Designing custom roles with effective access preview; instant privilege revocation upon role archival; keeping `cms.publish` and `continuity.*` restricted unless explicitly delegated.
4. **Task & Workflow Management:** Creating custom multi-stage workflows; immutable `workflowSnapshot` pinning per task; peer-review rules and self-approval ban.
5. **Events & Competitions Studio:** Using Quick Setup or 7 starter blueprints; atomic seat capacities, waitlists, schedules, and archive locking.
6. **Dynamic Registration & Feedback Forms:** Building 12-field no-code forms, immutable `form_versions`, and formula-safe CSV exports.
7. **Anonymous Judging, Scoring & Official Results:** Blind `Anonymous Entry #...` evaluation, opaque `uploadKey` files, coordinator approval/publication, and post-publish corrections.
8. **Credit Policies & Leaderboards:** Adjusting task priority credits, Secretary award caps, podium size, and milestone badges while preserving historical ledger transactions.
9. **Academic Sessions & Historical Archives:** Activating a new academic term cleanly with single-active-session enforcement and read-only archived Volume views.
10. **Website Visual Page Builder:** 9 reusable page templates, 19 safe structured content blocks, drag/reorder controls, and Desktop/Tablet/Mobile previews.
11. **Publications & Session Editorial Boards:** Publishing magazines/journal issues with tables of contents; pinning historical editorial boards safely per academic session.
12. **Central Media Library & Draft Isolation:** Separating `/cms_media/draft/*` from `/cms_media/public/*`, alt text & attribution, optional image compression, and referenced media deletion protection.
13. **Website Publishing, Preview & 1-Click Rollback:** Reviewing `/website-preview` (Draft vs Published) and executing atomic releases or sequential rollbacks.
14. **Backup & Non-Destructive Recovery:** Exporting SHA-256 verified JSON/CSV backups, validating backups against manipulation/unsupported schemas, and restoring drafts safely.
15. **Annual Office-Bearer Handover & Super Admin Custody Succession:** Coordinating checklists across Backup, Rollover, designation-agnostic Two-Step Custody Succession, Website review, and Asset Register sign-off (keeping institutional Designations such as Secretary or Assistant Secretary independent from system Authority).
16. **Troubleshooting Common Issues:** Checking Institutional Health Overview, verifying email verification tokens, deployed `firestore.rules`, and emulator-vs-production mode flags.
17. **Institutional Maintenance & Asset Register:** Documenting domains, hosting, Firebase IDs, Git repo ownership, and renewals strictly without passwords or secrets.
18. **Daily Workspace, My Work & Review Inbox:** Role-aware daily priorities (`My Day`), timezone-aware deadline badges (`Asia/Kolkata`), `/my-work` (Comfortable List & workflow-locked Personal Kanban), scoped `/reviews` Review Inbox (never automatically granted to Team Leaders or Coordinators, zero self-approval), and no-code Dashboard layout controls under Admin Studio → Branding & Navigation.
19. **Notification Centre, @Mentions, Acknowledgements & Activity Feed:** Header Notification Bell dropdown (`99+` cap), `/notifications` chronological hub (`Today`, `Yesterday`, `Earlier This Week`, `Earlier This Month`, `Older`) with archive/restore and category filters, visibility-scoped `@mentions` in project discussions, audience-scoped & versioned required announcement acknowledgements with formula-safe CSV compliance export, separated `tasks.view_all` society-wide task visibility, My Profile Personal Notification Preferences, and scoped Dashboard/Project Recent Activity feeds.
20. **Unified Calendar, Recurring Schedules & Private Personal Reminders:** Planning across Month, Week, Day, and Agenda views (`/calendar`) with persistent personal preferences, 5 calendar scopes (`My Calendar`, `Society Calendar`, `Project Calendar`, `Team Calendar`, and restricted `Leadership Calendar`), automatic duplicate-free derivation from tasks, projects, milestones, events, publications, announcements, and academic sessions, bounded recurring schedules (`daily`/`weekly`/`monthly`/`yearly`) with single-occurrence or series edits, advisory overlap/academic-window conflict warnings (`Admin Studio → Calendar & Scheduling`), strictly owner-isolated Private Personal Reminders (`ownerUid == uid`), and RFC 5545 `.ics` static snapshot exports.
21. **Meeting Management, Room Coordination, Attendance & Minutes:** Proposing and approving meetings (`/meetings`, `/meetings/:meetingId`) with non-self-approval guards, deterministic 30-minute slot locking for the Journal Society Room (College Library, SJMCH Puri) and digital Room Usage Register supplementing the physical Library Register, manual/organizer-verified/temporary opaque QR attendance check-in, per-meeting attendance credits (disabled by default), configurable single/joint/sequential/committee Minutes approval workflows, searchable Resolution Register, Convert Action Item to Task, and 8 A4 PDF/CSV institutional documents.

### Meeting governance and recovery

- Change proposal policy, room settings and the default minutes workflow in **Admin Studio → Meetings & Rooms**, then publish the configuration. Leave proposal self-approval off unless the society authorizes the active Super Admin exception. The setting does not let other proposers approve their own meetings.
- Use distinct authorized reviewers for joint or sequential minutes. Committee approval supports two or three designated reviewers and requires unanimity. Save drafts explicitly; if another editor has saved a newer revision, reload and reconcile before saving. Amend finalized minutes with a recorded reason; do not overwrite the approved version.
- On Spark, a QR check-in requires organizer verification before attendance credits are eligible. When a credit release is interrupted, refresh and review the remaining eligible entries before retrying. Completed individual awards are recorded and are not issued twice.
- Official document generation requires the relevant export permission. Meeting, project, and calendar records are included across the 13 Backup Centre categories (excluding active QR tokens, private reminders, and confidential RSVP absence notes), though browser exports still do not constitute a complete Firebase infrastructure recovery backup.

---

## Current Operational Limitations (Honest Scope Summary)
- **Public Registration Disabled (`publicRegistrationEnabled: false`):** Unauthenticated visitor registration intake from `sampriti.live` stays locked off until Stage 3 + App Check / Blaze Cloud Functions are enabled.
- **Competition Scoring Finality (Spark Mode):** Coordinator ranking previews run in the browser on Spark; moving weighted tie-breaker computation to Cloud Functions requires Blaze billing later.
- **Firebase Storage Bucket Dependency:** Live media file uploads depend on Storage bucket provisioning/billing in production; verified `https://` URLs remain available as fallback.
- **Pending Live Website Integration (`sampriti.live`):** Stage 2.5/2.6 include the isolated `/website-preview` renderer and versioned release contracts; live frontend wiring happens in Stage 3 once `sampriti.live` source code is inspected.
- **Browser Backup Scope:** Browser JSON exports cover application metadata/documents (not binary Storage objects) and never replace managed server disaster recovery.
- **Offline Push / Scheduled Digests (Spark Mode):** Persisted operational alerts and in-app computed live reminders (`deadline_reminder`, `task_overdue`, `review_escalated`, `announcement_required`) operate fully under Spark; scheduled background offline Web Push digests remain deferred until Cloud Functions are deployed under Blaze.
