# Institutional Backup Coverage Matrix — Phase 5D.2C.2

**Scope:** SAMPRITI Management Portal & CMS (`BackupCentrePanel` + `stage26Api.exportSocietyBackup` + `BACKUP_CATEGORY_CATALOG`)  
**Schema Version:** `1` (`BACKUP_SCHEMA_VERSION`)

---

## 1. Collection Coverage Matrix (14 Categories)

| Category ID | Display Label | Included Firestore Collections | Notes & Scope |
|---|---|---|---|
| `contributions_reports` | Contribution Claims, Reports & Templates | `contribution_claims`, `institutional_reports`, `institutional_report_versions`, `report_templates` | Added in Phase 5D.3B. Strips `reviewerInternalNote` and `evidenceLinks`. |
| `config_branding` | Society Configuration & Branding | `config_published`, `config_drafts`, `config_versions` | Branding, navigation, policies, meeting & calendar config. |
| `members_roles` | Members, Custom Roles & Invites | `members`, `role_definitions`, `member_invites` | Private `phone` excluded unless `includePrivateContacts: true` (`super_admin` or `member_directory.manage` required). |
| `academic_sessions` | Academic Sessions & Historical Archives | `academic_sessions` | Session lifecycle, archived office-bearer snapshots. |
| `events_competitions` | Events, Competitions, Rubrics & Results | `events`, `public_events`, `event_templates`, `judging_rubrics`, `rubric_versions`, `competition_results`, `public_results` | Excludes `event_entry_links` and blind judge mappings. |
| `tasks_workflows` | Tasks, Submissions & Workflows | `tasks`, `task_submissions`, `teams`, `workflow_templates`, `workflow_versions` | Operational tasks and immutable workflow versions. |
| `projects_planning` | Projects, Milestones, Templates & Updates | `projects`, `project_milestones`, `project_templates`, `project_updates` | Added in Phase 5D.2C.2. |
| `meetings_governance` | Meetings, Attendance, Minutes & Rooms | `meetings` (includes `agendaItems`), `meeting_attendance`, `meeting_minutes`, `meeting_minutes_versions`, `meeting_resolutions`, `meeting_action_items`, `room_bookings`, `room_usage_registers` | Added in Phase 5D.2C.2. Excludes `meeting_qr_challenges` & `meeting_rsvps.absenceReason`. |
| `calendar_communications` | Calendar Events, Announcements & Acknowledgements | `calendar_events`, `announcements`, `announcement_acknowledgements` | Added in Phase 5D.2C.2. Excludes `personal_reminders`. |
| `forms_registrations` | Forms & Permitted Registrations | `form_definitions`, `form_versions`, `form_responses`, `event_registrations` | Dynamic form schemas and permitted registrations. |
| `credits_achievements` | Credit Transactions & Achievements | `credit_transactions` | Immutable credit ledger entries. |
| `website_content` | Website Pages, Drafts & Releases | `website_pages`, `website_page_versions`, `website_drafts`, `website_published`, `website_releases`, `public_announcements`, `public_achievements` | Versioned CMS pages and release manifests. |
| `publications_boards` | Publications & Editorial Boards | `publications`, `editorial_boards` | Magazines, newsletters, journals, editorial boards. |
| `media_metadata` | Media Metadata & Asset References | `media_assets` | Metadata, alt text, Storage paths/URLs only (no binary files). |

---

## 2. Explicitly Excluded Collections & Fields

1. **Authentication & Custody Secrets (Never Exported):** Firebase Auth passwords, OAuth/refresh/ID tokens, FCM device tokens, API keys, private keys, `system_settings/bootstrap`, `system_settings/succession`.
2. **Confidential Operational / Ephemeral Records:**
   - `meeting_qr_challenges` (active QR check-in challenge tokens).
   - `meeting_rsvps.absenceReason` (confidential member absence explanations; stripped by `sanitizeRecordForExport`).
   - `personal_reminders` (private member-only reminders).
   - `event_entry_links` and blind judging identity mappings.
3. **Binary Storage Files:** Only `media_assets` metadata and references are exported.

---

## 3. Integrity & Non-Destructive Recovery Boundaries

- **SHA-256 Checksum (`checksumSha256`):** Detects accidental file corruption or modification between export and preview; **not** proof of cryptographic authorship/authenticity.
- **Operational Export vs. Disaster Recovery:** Browser backups are application-level operational exports, **not** complete Firebase infrastructure disaster-recovery backups (see [BACKUP_AND_DISASTER_RECOVERY_GUIDE.md](BACKUP_AND_DISASTER_RECOVERY_GUIDE.md)).
- **Non-Destructive Recovery:** Browser recovery cannot overwrite institutional custody, elevate roles, alter finalized credit ledger transactions, overwrite finalized Minutes, or mutate archived academic sessions.
