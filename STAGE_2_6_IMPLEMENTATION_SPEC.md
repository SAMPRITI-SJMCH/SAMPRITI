# Stage 2.6 Complete Implementation Specification — Institutional Continuity, Backup, Recovery & Administrator Handbook

**Baseline Checkpoint:** Commit `f720a7a` (`pre-stage-2-6`)  
**Baseline Test Count:** 31 unit tests + 31 emulator security rules tests (62 total automated tests)  
**Permanent Governance Objective:** Continue following [PROJECT_VISION.md](file:///d:/union/PROJECT_VISION.md) and [AGENTS.md](file:///d:/union/AGENTS.md) so SAMPRITI can continue operating across future generations of Secretaries without depending on the original developer for routine administration. Integrate all capabilities under **Administration Studio → System & Recovery** (and contextual help across **Administration Studio**).

---

## Non-Negotiable Constraints

- Preserve Git checkpoint `f720a7a` (`pre-stage-2-6`) and all existing Stage 1–2.5 functionality.
- Gracefully stop local development services if required during implementation/testing, then restart the isolated demonstration environment.
- Do NOT deploy to production (`firebase deploy`).
- Do NOT activate Blaze billing.
- Do NOT modify production Firebase records (`union-management-system-e455e`).
- Do NOT change IAM, DNS, or hosting.
- Do NOT modify `sampriti.live` or begin Stage 3.
- Do NOT weaken `firestore.rules` or `storage.rules` to maintain Spark compatibility. Explicitly restrict or defer functionality that cannot be implemented securely without a trusted backend.

---

## Part A — Backup & Data Portability

Implement a centralized **Backup Centre** supporting authorized exports of:
- Society configuration and branding (`config_published`, `config_drafts`, `config_versions`).
- Members and organizational roles (`members`, `role_definitions`, `member_invites` where authorized, and explicitly authorized `members/{uid}/private/*` contact records).
- Academic sessions and historical archives (`academic_sessions`).
- Events and competitions (`events`, `public_events`, `event_templates`, `judging_rubrics`, `rubric_versions`, `competition_results`, `public_results`).
- Tasks and workflows (`tasks`, `task_submissions`, `workflow_templates`, `workflow_versions`).
- Forms and permitted registration records (`form_definitions`, `form_versions`, `form_responses`, `event_registrations` strictly scoped to authorized staff permissions without leaking blind judging `event_entry_links` unless explicitly permitted/needed, and sanitized).
- Credit transactions and achievements (`credit_transactions`, member `achievements`).
- Website pages and content (`website_drafts`, `website_published`, `website_releases`, `website_pages`, `website_page_versions`, `public_announcements`, `public_achievements`).
- Publications and editorial boards (`publications`, `editorial_boards`).
- Media metadata and asset references (`media_assets`).

Requirements:
- Support structured JSON backups and human-readable CSV exports where appropriate.
- Include backup timestamps, schema versions (`backupSchemaVersion`), record counts, integrity checks (SHA-256 checksum over canonical payload), and a manifest of included and excluded data.
- Handle pagination and large datasets without exceeding Firebase limits (`limit` / `startAfter` cursor pagination across collections).
- Keep private information restricted to explicitly authorized exports (`includePrivateContacts` opt-in gated strictly by `member_directory.manage` + `continuity.backup.export` / `super_admin` rules).
- Never include passwords, authentication tokens, service account credentials, or other secrets.
- Clearly distinguish metadata exports (`media_assets` metadata & Storage paths/URLs) from actual media-file binary backups.
- Do not describe a browser export as a complete Firebase disaster-recovery backup.

---

## Part B — Recovery Centre

Implement:
- Backup file validation (schema version, checksum verification, structural validation).
- Restoration previews (comparing backup records against current live state: creates, updates, skipped/immutable items, conflicts).
- Compatibility checks (`backupSchemaVersion`, supported collection schemas, session state checks).
- Configuration recovery (safe non-destructive restoration of portal configuration draft / workflow template draft / website draft rather than blindly mutating live published state or immutable versions).
- Existing website and workflow rollback integration (direct integration with `website_releases` rollback, `config_versions` rollback, and `workflow_versions` rollback).
- Conflict detection (`expectedVersion` / existing live record divergence reporting).
- Recovery history (`recovery_logs` / `continuity_logs` recorded in Firestore + audit log entries).
- Clear confirmation dialogs before any recovery write.

Security & Safety Rules:
- Provide non-destructive recovery wherever possible (for example, restoring configurations/pages into Draft state rather than force-overwriting published releases or archived records).
- Never allow an imported backup to overwrite institutional custody (`system_settings/bootstrap`, `system_settings/succession`), grant unauthorized privileges (`members.role`, `role_definitions`), alter finalized `credit_transactions`, or bypass historical archive protections (`academic_sessions` archived, `editorial_boards` archived, archived events/tasks/results).
- Where secure full database restoration (e.g., Auth UID rebinding, full Firestore disaster-recovery import, finalized ledger repair, binary Storage recovery) requires a trusted backend or institutional administrator, document the procedure instead of providing an unsafe browser-based restoration mechanism.
- Test interrupted recovery and invalid or manipulated backup files.

---

## Part C — Institutional Health Dashboard

Create a health overview displaying verifiable information about:
- Current administrative custody (`system_settings/bootstrap` email/UID claim lock, active `super_admin` count, pending `system_settings/succession` state).
- Academic session integrity (`system_settings/active_session` match, active session presence, rollover in-progress status).
- Outstanding handover requirements (pending rollover, active tasks/events, incomplete checklist).
- Latest recorded backup (`backup_records` latest verified timestamp, scope, operator, checksum).
- Unpublished configuration changes (`config_drafts/sampriti` dirty sections & draft revision vs published).
- Website release status (`website_published/sampriti` current release vs `website_drafts/sampriti` / page draft changes).
- Missing media and broken references (`validateWebsiteForPublish` media & nav link integrity checks).
- Pending membership requests (`enrollment_requests` pending count).
- Available service capabilities (Auth, Firestore, Storage emulator/Spark client mode status, Cloud Functions mode flag).
- Deferred or restricted features (e.g., `publicRegistrationEnabled: false`, Spark client-side scoring preview vs Blaze callable verification, Storage bucket billing dependency, pending `sampriti.live` Stage 3 wiring).

Constraints:
- Clearly distinguish verified status, unavailable information, and warnings.
- Do not fabricate Firebase usage statistics or billing information.

---

## Part D — Annual Handover Centre

Extend the existing academic session and succession functionality into a unified handover experience, including:
- Outgoing Secretary checklist.
- Incoming Secretary onboarding.
- Previous session archival.
- Outstanding tasks and events.
- Office-bearer records (`editorial_boards` / `officeBearersSnapshot` + `members`).
- Website and publication review.
- Backup verification (verifying recent backup timestamp/checksum before handover completion).
- Administrative authority transfer (integrating cleanly with existing two-step verified succession in `system_settings/succession` and custody guards).
- Institutional asset review (linking/checking Part E asset register currency).
- Handover completion record (`handover_records/{handoverId}` persisting checklist progress, sign-off summary, backup verification ref, session link).

Constraints:
- Keep academic rollover and ownership succession independently executable.
- Preserve the existing verified two-step succession and emergency custody safeguards.
- Reuse existing functionality rather than creating duplicate succession or academic rollover systems.

---

## Part E — Institutional Asset Register

Create a restricted administrative register (`institutional_assets/{assetId}`) documenting:
- Official society email accounts.
- Website domains.
- Domain registrar.
- Hosting provider.
- Firebase project identifiers.
- Git repository ownership.
- Media storage providers.
- Subscription and renewal information.
- Responsible institutional contacts.
- Relevant maintenance documentation.

Security & Rules:
- Allow authorized administrators (strictly `super_admin` or explicitly authorized custom-role continuity permission, gated in Firestore Rules and separate from regular members) to view/update these records online.
- Never store passwords, API secrets, recovery codes, private keys, or sensitive credentials (enforced in both UI validation & Firestore Rules!).
- Clearly distinguish application Super Admin authority from Firebase IAM, repository ownership, and domain ownership.

---

## Part F — Administrator Handbook

Create a searchable, built-in handbook explaining all implemented features in simple, nontechnical language, covering:
1. Getting started
2. Member management
3. Roles and permissions
4. Task and workflow management
5. Events and competitions
6. Registration forms
7. Judging and scoring
8. Credit policies and leaderboards
9. Academic sessions
10. Website page builder
11. Publications and editorial boards
12. Media library
13. Website publishing and rollback
14. Backup and recovery
15. Annual Secretary succession
16. Troubleshooting
17. Institutional maintenance

Requirements:
- Include contextual help links throughout the Administration Studio (jumping directly to the relevant handbook topic).
- Document current limitations accurately, including public registration (`publicRegistrationEnabled: false`), authoritative competition scoring (Spark client preview vs Blaze trusted backend), production Storage requirements, and pending live website integration (`sampriti.live` Stage 3).

---

## Part G — Security & Verification

- Enforce backup, recovery, handover records, and asset-register permissions at the database (`firestore.rules`) or trusted backend level.
- Add tests covering:
  - Unauthorized data exports.
  - Private information isolation.
  - Manipulated backup files.
  - Unsupported schema versions.
  - Unauthorized restoration.
  - Privilege escalation through imported data.
  - Historical record preservation.
  - Interrupted recovery.
  - Existing succession security.
  - Compatibility with all previous development stages.
- Retain all previous automated test coverage (Stage 2.5 baseline: `31` unit tests + `31` emulator security tests).
- Run `npm run typecheck`, `npm run build`, `npm --prefix functions run build`, `npm run test:unit`, and `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"`.
- Restart the isolated local demonstration environment for acceptance testing.
- Do not weaken security to maintain Spark compatibility. Restrict or defer unsafe browser recovery paths cleanly. Preserve existing institutional design, Administration Studio navigation, and working functionality.

---

## Deliverables

1. `STAGE_2_6_IMPLEMENTATION_REPORT.md` (with complete Parts A–G Acceptance Matrix distinguishing completed, partially implemented, restricted, and deferred functionality)
2. `BACKUP_AND_DISASTER_RECOVERY_GUIDE.md`
3. `INSTITUTIONAL_HANDOVER_GUIDE.md`
4. `ADMINISTRATOR_HANDBOOK.md`
5. Updated `ACCEPTANCE_TESTING_CHECKLIST.md`
6. Updated `PHASE_2_CONFIGURATION_ENGINE_PLAN.md`
