# SAMPRITI Backup & Disaster Recovery Guide

## 1. Browser Exports vs. Full Infrastructure Disaster Recovery
The portal's **Admin Studio → System & Recovery → Backup Centre** generates structured **JSON backups** (with canonical SHA-256 checksums and record manifests) and **formula-safe CSV exports** for all 13 society data categories (see [INSTITUTIONAL_BACKUP_COVERAGE.md](./INSTITUTIONAL_BACKUP_COVERAGE.md)).

**What a browser backup DOES cover:**
- Firestore portal documents (`config_*`, `members`, `role_definitions`, `academic_sessions`, `events`, `public_events`, `tasks`, `task_submissions`, `workflow_*`, `projects`, `project_milestones`, `project_templates`, `project_updates`, `meetings`, `meeting_attendance`, `meeting_minutes`, `meeting_minutes_versions`, `meeting_resolutions`, `meeting_action_items`, `room_bookings`, `room_usage_registers`, `calendar_events`, `announcements`, `announcement_acknowledgements`, `form_*`, `event_registrations`, `credit_transactions`, `website_*`, `publications`, `editorial_boards`).
- Media asset **metadata, captions, alt text, usage arrays, and Storage paths/URLs** (`media_assets`).
- Explicitly authorized `members/{uid}/private/contact` phone numbers ONLY when opted in by a Super Admin or dual `continuity.backup` + `member_directory.manage` holder.

**What a browser backup does NOT cover:**
- Firebase Auth user accounts, password hashes, OAuth providers, or custom claims.
- Binary files stored inside Google Cloud / Firebase Storage (`cms_media/*`, `/events/*`, `/tasks/*`, `/competition_entries/*`).
- Bootstrapped custody locks (`system_settings/bootstrap`, `system_settings/succession`), anonymous judging UID mappings (`event_entry_links`), active QR tokens (`meeting_qr_challenges`), confidential RSVP absence notes (`meeting_rsvps.absenceReason`), and private reminders (`personal_reminders`).
- **A browser export is NOT a complete Firebase disaster-recovery backup.**

---

## 2. Safe Non-Destructive Browser Recovery (`Recovery Centre`)
1. Open **Admin Studio → System & Recovery → Recovery & Rollback**.
2. Upload a `.json` backup exported from SAMPRITI (`backupSchemaVersion == 1`).
3. Confirm that the **SHA-256 Integrity Checksum** passes and inspect the **Restorable Drafts** vs **Protected Skipped Collections** and **Conflicts**.
   - **Important:** The SHA-256 checksum is strictly an **integrity check** (detecting accidental file corruption or mismatches against the manifest), **not** cryptographic proof of authorship or authenticity. Compare against your logged `backup_records` manifest checksum inside System & Recovery before trusting external files.
   - Browser recovery runs under your authenticated role and **cannot bypass Firestore Security Rules, custody locks (`bootstrap` / `succession`), privilege protections (`members` / `role_definitions`), finalized credit transactions, or historical archive locks**.
4. Confirm restoration to write **only non-destructive draft targets** (`config_drafts/sampriti`, `website_drafts/sampriti`, non-archived `website_pages`, non-archived `workflow_templates`).
5. Review drafts and **Publish** normally, or use built-in **Config Version Rollback**, **Workflow Rollback**, and **Website Release Rollback**.

If an error or interruption occurs mid-recovery, `recovery_logs/{logId}` transitions cleanly from `in_progress` to `aborted` without corrupting live published settings, custody locks, member privileges, credit ledgers, or archived academic terms.

---

## 3. Trusted-Backend Full Disaster Recovery Procedure (Super Admin / Technical Custodian)
Full project disaster recovery requires trusted server credentials (never browser-side restoration):
1. **Managed Firestore Export/Import:** Use `gcloud firestore export gs://<backup-bucket>` / `gcloud firestore import` with an authorized Firebase/Google Cloud IAM Owner account (`firebase_iam_owner`).
2. **Firebase Storage Binary Backup:** Sync Storage buckets via `gsutil -m rsync -r gs://<bucket> <secure-institutional-archive>`.
3. **Auth & Custodian Rebinding:** After restoring Auth users or migrating projects, re-verify `members/{uid}`, `system_settings/bootstrap`, and `system_settings/active_session` via [bootstrap-super-admin.mjs](file:///d:/union/scripts/bootstrap-super-admin.mjs) or Admin SDK scripts using verified custodian UIDs.
