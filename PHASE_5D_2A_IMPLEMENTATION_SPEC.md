# PHASE 5D.2A — NOTIFICATION CENTRE, MENTIONS, ACKNOWLEDGEMENTS AND ACTIVITY FEED

**Checkpoint Baseline:** `980786f` (`master`)
**Environment Constraint:** Local emulator & Vite verification only; **no** Blaze activation, **no** Cloud Functions deploy, **no** production Firestore/IAM/DNS/`sampriti.live` modifications.

---

## PART A — EXISTING COMMUNICATION AUDIT

| Surface / Artifact | Current State Before Phase 5D.2A | Gaps Identified |
|---|---|---|
| `src/services/db/notifications.repo.ts` | Reads `notifications` (`where('recipientUid', '==', uid)`, `orderBy('createdAt', 'desc')`, `limit(60)`), supports only `markNotificationRead` / `markAllNotificationsRead` setting `{ read: true }`. | No `category`, `priority`, `archived`, `readAt`, `archivedAt`, `unread` action, pagination, or date filters. |
| `src/components/layout/PortalShell.tsx` | Bell icon navigates directly to `/notifications` with raw unread count. | No dropdown preview, no quick `Mark all read`, no priority indicator, no `99+` cap. |
| `src/pages/NotificationsPage.tsx` | Displays flat chronological list + Web Push status notice. | Missing category tabs, chronological grouping buckets, archive/restore, search, date filters, pagination, and rich empty states. |
| `src/services/functions/sparkFallback.ts` (`dispatchInAppNotifications`) | Uses random Firestore auto-IDs (`doc(collection(db, COLLECTIONS.NOTIFICATIONS))`) without caller-controlled idempotency. | Missing `id` / deterministic ID (`setDoc`) dedupe, missing actor/source/priority/category metadata, missing trigger coverage across projects/events/tasks/governance/credits. |
| `firestore.rules` (`notifications/{id}`) | `allow update` restricts recipients to `affectedKeys().hasOnly(['read'])`; `canWriteNotification` allows staff, custom roles with general permission, or `member` only writing `submission_received` to `super_admin`/`secretary`. | Blocks archive/restore (`archived`, `readAt`, `archivedAt`); does not allow scoped task reviewers (`reviewerUids`) to receive `submission_received` or scoped project participants to receive `@mention` alerts; allows custom roles broad types without type ceiling checks. |
| `firestore.rules` (`roleCanReadTask`) & `PortalDataContext.tsx` | Grants all-task + all-submission reads to `tasks.manage`, `submissions.review`, and `projects.manage`. | `submissions.review` silently grants society-wide task read visibility (e.g., Proofreading Lead seeing all 15 tasks across unrelated teams). |
| `src/pages/AnnouncementsPage.tsx` & `firestore.rules` (`announcements`) | Flat announcements collection readable by all active members (`isActiveMember()`), fields: `title`, `body`, `category`, `eventId`, `pinned`. | No `priority` (`general`/`important`/`urgent`), no audience scoping (`all_members`, `staff_only`, `project_participants`), no explicit version-aware `announcement_acknowledgements` receipts, no admin compliance metrics/CSV export. |
| `src/components/projects/ProjectWorkspaceTabs.tsx` & `stage5cProjectsApi.ts` (`project_updates`) | Supports `kind`, `visibility` (`all_participants` \| `coordinators_and_leaders`), `teamId`, `title`, `body`; `allow update: if false`. | No `@mentions` autocomplete, highlighting, or mention notification dispatch; no participant/visibility validation for mentions; no edit diffing protection. |
| `src/pages/MemberProfilePage.tsx` | Displays personal metrics, profile edit, achievements, and event participation. | No Personal Notification Preferences panel. |
| `DashboardOverviewPage.tsx` & `ProjectWorkspaceTabs.tsx` | Task list / My Day alerts + `audit_logs` restricted exclusively to Super Admin. | No scoped, member-safe **Activity Feed** distinct from personal notifications and privileged `audit_logs`. |

---

## PARTS B–M SPECIFICATION

### Part B — Granular Task Visibility (`tasks.view_all`)
- Introduce configurable permission `'tasks.view_all'` (`Read All Society Tasks`, under `Events, Tasks & Credits`) in `PERMISSION_CATALOG`, `emptyPermissionMap()`, and `getBuiltinTierPermissions()`.
- Built-in `super_admin` and `secretary` retain `tasks.view_all: true`; custom roles default `tasks.view_all: false` unless explicitly enabled.
- Separate:
  1. Reviewing explicitly assigned/unscoped submissions (`submissions.review`)
  2. Reading assigned tasks (`assignedTo`)
  3. Reading coordinated project tasks (`projectCoordinatorUids`)
  4. Reading led team tasks (`leaderUid`)
  5. Reading all society tasks (`tasks.view_all`, plus `tasks.manage` / `projects.manage`)
  6. Managing tasks (`tasks.manage`)
  7. Awarding credits (`credits.award`)
- Update `firestore.rules` (`roleCanReadTask`, `memberCanReadSubmission`, `credit_transactions`, `projects` `progressSummary` sync) and `PortalDataContext.tsx` so `submissions.review` alone no longer expands read visibility to unrelated tasks, project progress aggregates, or third-party credit ledgers.
- Upgrade `RolePermissionDesigner.tsx` with a clear **Effective Task & Visibility Scope Preview** + migration callout.

### Part C & D — Central Notification Centre & Header Bell
- `/notifications` categories: `All Notifications`, `Unread`, `Tasks`, `Projects`, `Reviews`, `Announcements`, `Events`, `Mentions`, `Credits`, `Administration`.
- Mark read/unread, Mark all read, Archive/Restore, Search, Category filters, Date range filters (`all`, `today`, `7d`, `30d`), Chronological grouping (`Today`, `Yesterday`, `Earlier This Week`, `Earlier This Month`, `Older`), Pagination (`20` per page + Load More / Page controls), priority indicators, direct navigation links, accessible empty states.
- Header bell dropdown in `PortalShell.tsx`: unread counter capped at `99+`, top recent notifications, quick mark-read / mark-all-read, priority badges, contextual navigation, View All link, Escape/click-outside dismissal, full state reset on account switch.

### Part E & F — Deterministic Operational Triggers & 3-Tier Spark Architecture
- Deterministic notification IDs via sanitized `dedupeKey` + recipient UID using batch `set(..., { merge: false })` or dedupe guard so retries/re-renders never duplicate alerts.
- Triggers across Tasks, Reviews, Projects, Events, Credits, and Governance; self-actions suppressed unless explicit accountability receipt applies.
- 3-Tier Spark delivery model:
  1. **Persisted operational notifications** created in authorized WriteBatches/calls.
  2. **Derived live alerts (`buildDerivedNotifications`)** computed safely in memory from active synced deadlines, overdue/aged reviews, and unacknowledged mandatory announcements.
  3. **Deferred background push / scheduled offline digests** (explicitly documented as unavailable on Spark without Blaze Cloud Functions / scheduled workers).

### Part G — `@mentions` in Project Discussions
- In `project_updates`, autocomplete triggers on `@` strictly over `eligibleParticipants` permitted for the active `visibility` (`all_participants` vs `coordinators_and_leaders`).
- Keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Tab`/`Escape`), highlighted `@Name` pills in rendered updates, duplicate-free `mentionedUids` extraction (max 15), mention notification dispatch (`type: 'mention'`, deterministic ID `mention_${updateId}_${uid}`), no re-notification on unchanged edits, zero PII exposure.

### Part H — Important Announcements & Acknowledgements
- `announcements` supports `priority` (`general` | `important` | `urgent`), `pinned`, `requireAcknowledgement`, `acknowledgementDeadline`, `audienceScope` (`all_members` | `staff_only` | `project_participants`), `audienceProjectId`, `announcementVersion`, `lastRevisedAt`.
- Separate `announcement_acknowledgements` collection with deterministic doc ID `${announcementId}_v${version}_${uid}` enforced in `firestore.rules` using `request.time`. Opening/reading never auto-acknowledges.
- Material revisions can increment `announcementVersion` cleanly without deleting historical acknowledgement records. Admin view shows audience count, acknowledged count, pending count, completion percentage, member status breakdown, and formula-safe CSV export.

### Part I — Personal Notification Preferences
- `members/{uid}.notificationPrefs` stores optional category toggles (`taskUpdates`, `projectDiscussions`, `mentions`, `eventUpdates`, `creditUpdates`, `generalAnnouncements`, `updatedAt`) editable only by the active owner in `MemberProfilePage.tsx`, rule-validated to prevent escalation.
- Mandatory categories (`security`, `governance`, `revision_required`, `review_escalated`, `announcement_ack_required`, blocked deadlines) remain locked enabled with clear UI explanation.

### Part J — Personalized Activity Feed
- Safe, role-scoped `buildPersonalizedActivityFeed(...)` for Dashboard (`DashboardOverviewPage.tsx`) and Project Workspaces (`ProjectWorkspaceTabs.tsx`), strictly distinct from `notifications` and never reading `audit_logs`, private contacts, confidential submissions, unpublished scores, or unauthorized projects.

### Part K–M — UX, Scaling Analysis, Automated & Browser Tests, Documentation
- Analyze 50 / 100 / 250 member Spark Firestore read/write impact in `PHASE_5D_2A_IMPLEMENTATION_REPORT.md`.
- Maintain all existing unit & emulator security rules coverage, add comprehensive Phase 5D.2A unit + Firestore rules tests, verify all 9 synthetic accounts across Desktop & Mobile in headless Edge (`playwright-core`), update `ADMINISTRATOR_HANDBOOK.md`, `src/config/handbookData.ts`, and `ACCEPTANCE_TESTING_CHECKLIST.md`, create clean Git checkpoint, and restart seeded local emulators + Vite.
