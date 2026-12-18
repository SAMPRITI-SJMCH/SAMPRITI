# PHASE 5D.2A — IMPLEMENTATION & VERIFICATION REPORT

**Baseline Checkpoint:** `980786f` (`master`)
**Target Environment:** Local Firebase Emulator Suite (`demo-sampriti-local-test`) & Vite dev server (`http://127.0.0.1:5173/`)
**Deployment Posture:** Production Firebase, live `firestore.rules`, Cloud Functions, DNS, Blaze billing, and `sampriti.live` remain untouched.

---

## 1. Parts A–M Implementation Status Matrix

| Section | Scope | Status | Verification Evidence |
|---|---|---|---|
| **Part A** | Existing Communication Audit | Implemented | Audited notifications, announcements, `PortalShell.tsx`, `firestore.rules`, `project_updates`, and recorded baseline in `PHASE_5D_2A_IMPLEMENTATION_SPEC.md`. |
| **Part B** | Granular Task Visibility (`tasks.view_all` separated from `submissions.review`) | Implemented | Added `'tasks.view_all'` in `permissionCatalog.ts`, `RolePermissionDesigner.tsx`, `PortalDataContext.tsx`, `ProjectWorkspacePage.tsx`, and `firestore.rules` (`roleCanReadTask`, `memberCanReadSubmission`, `credit_transactions`, `projects.progressSummary`). Verified via emulator rules tests & Playwright (`reviewer.demo`). |
| **Part C** | Central Notification Centre (`/notifications`) | Implemented | Upgraded `NotificationsPage.tsx` with 10 category tabs + `Archived`, search, priority & date filters, Read/Unread, Mark All Read, Archive/Restore, pagination (`Load More`), chronological grouping (`Today`, `Yesterday`, `Earlier This Week`, `Earlier This Month`, `Older`), deep links, and friendly sync/empty states. |
| **Part D** | Header Notification Bell Dropdown | Implemented | Upgraded `PortalShell.tsx` with accessible bell menu, `99+` unread badge cap, latest 6 priority-labeled alerts, `Mark all read`, `View all notifications`, Escape/outside-click close, and account-switch state reset. |
| **Part E** | Deterministic Operational Triggers | Implemented | Added chunked `dispatchInAppNotifications` with deterministic doc IDs (`buildDeterministicNotificationDocId`), safe `/...` route checks, self-suppression (`excludeUid`), and triggers across tasks (assign, reassign, deadline change, cancel), submissions/reviews, announcements, projects, milestones, completions, blockers, and `@mentions`. |
| **Part F** | Spark 3-Tier Delivery Architecture | Implemented / Deferred (Push) | Tier 1 persisted write-time alerts & Tier 2 live in-app derived alerts (`buildDerivedNotifications`: due soon, overdue, aged 3d+ reviews, unacknowledged required notices) active under Spark. Tier 3 scheduled offline background Web Push digests documented as deferred until Blaze Cloud Functions + VAPID keys. |
| **Part G** | `@mentions` inside Project Discussions | Implemented | Upgraded `ProjectDiscussionsTab` & `stage5cProjectsApi.ts` with visibility-filtered autocomplete (`all_participants` vs `coordinators_and_leaders`), keyboard nav, inline `@Name` chips, comment author editing with `diffNewMentionUids` (zero duplicate alerts), and rule-enforced participant validation. |
| **Part H** | Announcements & Versioned Acknowledgements | Implemented | Upgraded `AnnouncementsPage.tsx`, `announcements.repo.ts`, `sparkFallback.ts`, and `firestore.rules` with priority (`general`/`important`/`urgent`), scoped audiences (`all_members`, `staff_only`, `project_participants`), `announcementVersion`, immutable server-timestamped `announcement_acknowledgements` receipts, and formula-safe CSV export. Opening notices never auto-acknowledges. |
| **Part I** | Personal Notification Preferences (`My Profile`) | Implemented | Added `notificationPrefs` to `MemberProfile`, `members.repo.ts`, `firestore.rules` (key whitelist), `MemberProfilePage.tsx`, and preference filtering in `PortalDataContext.tsx` while keeping mandatory governance/security/revision/escalation/acknowledgement notices permanently enabled. |
| **Part J** | Scoped Activity Feed | Implemented | Added `buildPersonalizedActivityFeed(...)` inside `DashboardOverviewPage.tsx` (`Recent Activity Feed`) and `ProjectWorkspaceTabs.tsx` (`Project Recent Activity`), isolated from `audit_logs`, private contacts, third-party credit entries, and `coordinators_and_leaders`-only updates. |
| **Part K–M** | UX, Spark Cost Analysis, Automated & 9-Account Browser Tests, Handbook | Implemented | Updated handbook (`src/config/handbookData.ts` topic #19, `ADMINISTRATOR_HANDBOOK.md`), `ACCEPTANCE_TESTING_CHECKLIST.md`, unit tests, rules tests, and Playwright verification. |

---

## 2. Migration Consequence of `tasks.view_all` Separation (Part B)

- **Previous Behavior:** Any role granting `submissions.review: true` (such as custom role `proofreading_lead` / `demo_reviewer_1`) automatically passed `roleCanReadTask`, granting society-wide reads across all tasks, all `task_submissions`, `credit_transactions`, and `projects.progressSummary` sync permissions.
- **Updated Behavior:**
  - `roleCanReadTask` now requires `tasks.manage`, `tasks.view_all`, or `projects.manage`.
  - Built-in `super_admin` and `secretary` tiers retain `tasks.view_all: true` automatically.
  - Custom roles holding `submissions.review` alone can review submissions where named in `reviewerUids` (plus legacy unscoped submissions lacking `taskReviewerUids`), **without** browsing unrelated team tasks, third-party credit ledgers, or overwriting project-wide `progressSummary`.
  - Administrators who intentionally want a custom reviewer role to view all society tasks must toggle **Read All Society Tasks (`tasks.view_all`)** inside **Admin Studio → Members & Governance → Custom Roles & Permissions Matrix**.

---

## 3. Firebase Spark Scaling Analysis (50 / 100 / 250 Active Members)

**Design Choices Controlling Firestore Usage:**
- **Shared Announcement Documents + Separate Acknowledgement Receipts:** Instead of copying announcement payloads into `N` individual inbox documents for acknowledgement tracking, announcements remain a single shared `announcements/{id}` doc (`1` write on publish), and each acknowledger creates only `1` receipt under `announcement_acknowledgements/{annId}_v{ver}_{uid}` (`<= N` writes spread out as members read).
- **Bounded Listeners:** `notifications` subscribes `limit(150)` (`where('recipientUid', '==', uid)`), `announcements` subscribes `limit(100)` (`audienceScope`-filtered for regular members), and `announcement_acknowledgements` subscribes `where('uid', '==', uid)` for regular members.
- **Chunked WriteBatches:** Notification fan-outs execute in chunks of `400` operations (`writeBatch`) and derive deadline/aged-review/unacknowledged-notice alerts locally in memory (`0` Firestore writes for derived reminders!).

| Daily Workload Scenario | 50 Members | 100 Members | 250 Members | Spark Free Tier Ceiling (Daily) |
|---|---:|---:|---:|---|
| Morning login + real-time listeners (per member ~45 reads across core docs, announcements, notifications, scoped tasks) | ~2,250 reads | ~4,500 reads | ~11,250 reads | **50,000 reads/day** |
| 1 society-wide announcement + explicit acknowledgements from 80% of members | 1 + 50 + 40 = ~91 writes | 1 + 100 + 80 = ~181 writes | 1 + 250 + 200 = ~451 writes | **20,000 writes/day** |
| Daily operational volume (10 task/project updates, 15 @mentions, 10 reviews, 20 read/archive actions) | ~90 writes | ~110 writes | ~140 writes | **20,000 writes/day** |
| Derived live deadline / escalated review / missing acknowledgement reminders (in-memory Tier 2) | **0 writes** | **0 writes** | **0 writes** | No write cost |

All modeled workloads for **50**, **100**, and **250** members stay safely within Firebase Spark free-tier limits (`~23%` of daily reads and `<3%` of daily writes even at 250 active members opening the portal daily).

---

## 4. Security Rules Guarantees (`firestore.rules`)

1. **`notifications/{notificationId}`:**
   - Read restricted exclusively to `resource.data.recipientUid == request.auth.uid`.
   - Update restricted exclusively to recipient on `['read', 'readAt', 'archived', 'archivedAt']` with boolean/string validation; delete blocked (`false`).
   - Create blocks non-staff forgery (`governance`, `credit_adjusted`, `announcement`, `announcement_required`, `role_changed` unless explicitly permitted), enforces `actorUid == request.auth.uid`, validates `/...` internal `actionRoute`, restricts `@mention` writes to active participants inside non-archived projects (`validProjectMentionTarget`), and allows `submission_received` alerts for staff or explicitly named task reviewers/leaders/coordinators.
2. **`announcements/{announcementId}` & `announcement_acknowledgements/{ackId}`:**
   - Read isolation on `staff_only` and `project_participants` announcements.
   - Receipts require active eligible membership matching announcement `audienceScope`, `requireAcknowledgement == true`, exact `announcementVersion`, deterministic `{annId}_v{ver}_{uid}` document ID, and `acknowledgedAt == request.time`; updates and deletes are permanently denied (`false`), preserving v1 history when revised to v2.
3. **`project_updates/{updateId}`:**
   - Mention arrays capped at `<= 15` UIDs and constrained to active participants matching selected `visibility`; author edits restricted to `['body', 'mentionedUids', 'editedAt']` when the project is not archived.
4. **`members/{uid}.notificationPrefs`:**
   - Self-update strictly whitelists the 7 preference keys without allowing changes to `role`, `customRoleId`, `status`, or `stats`.

---

## 5. Modified & Added Files

- **New Files:**
  - `PHASE_5D_2A_IMPLEMENTATION_SPEC.md`
  - `PHASE_5D_2A_IMPLEMENTATION_REPORT.md`
  - `src/utils/notificationEngine.ts`
- **Modified Application & Configuration Files:**
  - `src/types/domain.ts`, `src/config/permissionCatalog.ts`, `src/config/handbookData.ts`
  - `src/services/db/collections.ts`, `src/services/db/notifications.repo.ts`, `src/services/db/announcements.repo.ts`, `src/services/db/projects.repo.ts`, `src/services/db/members.repo.ts`
  - `src/services/functions/sparkFallback.ts`, `src/services/functions/stage5cProjectsApi.ts`, `src/services/functions/backendApi.ts`
  - `src/contexts/PortalDataContext.tsx`
  - `src/components/layout/PortalShell.tsx`, `src/components/admin/RolePermissionDesigner.tsx`, `src/components/projects/ProjectWorkspaceTabs.tsx`
  - `src/pages/NotificationsPage.tsx`, `src/pages/AnnouncementsPage.tsx`, `src/pages/MemberProfilePage.tsx`, `src/pages/DashboardOverviewPage.tsx`, `src/pages/ProjectWorkspacePage.tsx`
- **Security Rules, Seeds, Docs & Tests:**
  - `firestore.rules`
  - `scripts/seed-emulator-demo.mjs`
  - `tests/unit/businessLogic.test.ts`, `tests/unit/stage26Continuity.test.ts`, `tests/rules/firestore.rules.test.ts`
  - `ADMINISTRATOR_HANDBOOK.md`, `ACCEPTANCE_TESTING_CHECKLIST.md`

---

## 6. Observed Verification Results

- **TypeScript (`npm run typecheck`):** Passed (`tsc --noEmit`, `0` errors).
- **Unit Tests (`npm run test:unit`):** **48/48 passed** across 3 files (`tests/unit/businessLogic.test.ts`: 38 tests; `tests/unit/stage26Continuity.test.ts`: 6 tests; `tests/unit/authSync.test.ts`: 4 tests).
- **Frontend Production Build (`npm run build`):** Passed (`vite build`, 2,140 modules bundled cleanly into `dist/`).
- **Cloud Functions TypeScript Build (`npm --prefix functions run build`):** Passed (`tsc`, `0` errors).
- **Isolated Firebase Emulator Security Rules (`firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"`):** **40/40 passed** (`tests/rules/firestore.rules.test.ts`: 30 tests; `tests/rules/storage.rules.test.ts`: 10 tests).
- **Playwright Real-Browser Acceptance (`verify-phase5d2a-browser.mjs`, headless Microsoft Edge):** **9/9 synthetic accounts passed** with zero console/page errors across Super Admin (Assistant Secretary), Secretary, Project Coordinator, Team Leader (`member.demo`), Task-Specific Reviewer (`scoped_reviewer`), Custom Role Reviewer (`proofreading_lead` verifying `tasks.view_all` isolation), Ordinary Member, Suspended Account, Pending Applicant, and Mobile (`390x844`) responsive viewport.
