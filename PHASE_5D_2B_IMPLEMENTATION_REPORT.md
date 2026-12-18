# Phase 5D.2B Implementation Report — Unified Calendar & Scheduling Engine

**Baseline Checkpoint:** `1c6aa5a` (`master`)  
**Target Environment:** Isolated Firebase Emulator Suite (`demo-sampriti-local-test`) & Local Vite (`127.0.0.1:5173`)  
**Status:** Locally Implemented & Verified (No Production Deploy, No Blaze Billing, No `sampriti.live` Changes)

---

## 1. Executive Summary

Phase 5D.2B delivers a unified, permission-aware **Calendar & Scheduling Engine** (`/calendar`) integrated with SAMPRITI's Dynamic Configuration Engine (`Admin Studio -> Calendar & Scheduling`), Dashboard (`Upcoming Schedule`), Notification Centre, and Firestore security rules—while keeping all operations compatible with **Firebase Spark (`$0/month`)**.

---

## 2. Parts A–P Acceptance Matrix

| Part | Scope | Status | Verification Evidence |
| :--- | :--- | :--- | :--- |
| **Part A** | Authoritative date audit & hardened internal `actionRoute` validation | **Completed** | `PHASE_5D_2B_IMPLEMENTATION_SPEC.md`, `sanitizeInternalRoute` & `sanitizeMeetingUrl` in `notificationEngine.ts`, `validInternalActionRoute` in `firestore.rules`, unit + rules regression tests |
| **Part B** | Dedicated `/calendar` module (Month, Week, Day, Agenda, Today/Prev/Next, Date Jump, Search, Sun/Mon toggle, persistent prefs, mobile responsive, zero paid libraries) | **Completed** | `src/pages/CalendarPage.tsx`, `src/App.tsx`, `src/components/layout/PortalShell.tsx`, Playwright Desktop `1440x900` + Mobile `390x844` |
| **Part C** | 5 Scopes (`My`, `Society`, `Project`, `Team`, `Leadership`) + multi-facet filters | **Completed** | `filterUnifiedCalendarItems` in `calendarEngine.ts`, verified across all 9 emulator accounts |
| **Part D** | Live duplicate-free derivation from tasks, projects, milestones, events, rounds, judging, publications, announcement acks, sessions, academic policies | **Completed** | `deriveUnifiedCalendarItems` in `calendarEngine.ts`, contextual detail drawer with direct route navigation |
| **Part E** | Custom `calendar_events` (`draft`/`published`/`rescheduled`/`cancelled`/`archived`), validated `meetingUrl`, `meetingRef` Phase 5D.2C hook, audit history | **Completed** | `calendar.repo.ts`, `stage5d2bCalendarApi.ts`, `firestore.rules`, Playwright create/edit/cancel |
| **Part F** | Strictly owner-isolated `personal_reminders` (`ownerUid == uid`), snooze, complete, recurrence, integrated into My Calendar & My Day | **Completed** | `firestore.rules` (`personal_reminders`), `workspaceHelpers.ts`, Playwright + Rules tests proving admin/secretary/coordinator/peer denial |
| **Part G** | Bounded recurrence (`daily`/`weekly`/`monthly`/`yearly`, month-end & leap-year clamping, `MAX_RECURRENCE_EXPANSION = 120`), `this_occurrence` / `this_and_future` / `entire_series` | **Completed** | `expandRecurringOccurrences` in `calendarEngine.ts`, `stage5d2bCalendarApi.ts`, Vitest unit tests |
| **Part H & I** | Advisory overlap/location/workload/dependency warnings + no-code Academic Planning policies (exams, holidays, batch targeting) | **Completed** | `detectScheduleConflicts` in `calendarEngine.ts`, `CalendarConfigTab.tsx`, Playwright conflict modal check |
| **Part J & K** | Spark Tier-2 reminder intervals (`0..10080` min) + RFC 5545 `.ics` static snapshot export (`Single`, `My`, `Society`, `Filtered`) with non-sync disclosure | **Completed** | `buildDerivedCalendarNotifications`, `buildIcsExport` in `calendarEngine.ts`, Playwright `.ics` download verification |
| **Part L & M** | Admin Studio `Calendar & Scheduling` config (`config_drafts` -> `config_published` -> `config_versions`) + Dashboard `Upcoming Schedule` widget | **Completed** | `CalendarConfigTab.tsx`, `AdminSettingsPage.tsx`, `DashboardOverviewPage.tsx` (deduplicated against My Day task cards) |
| **Part N** | Bounded queries (`limit(100..250)`), scaling model, zero per-cell polling | **Completed** | `calendar.repo.ts`, `projects.repo.ts`, Section 4 scaling analysis below |
| **Part O & P** | Synthetic demo fixtures, Vitest + Firestore/Storage rules + 9-account Playwright, handbook & checklist updates | **Completed** | `seed-emulator-demo.mjs`, `handbookData.ts`, `ADMINISTRATOR_HANDBOOK.md`, `ACCEPTANCE_TESTING_CHECKLIST.md` |

---

## 3. Architecture & Data Contracts

1. **New Collections (`src/services/db/collections.ts`):**
   - `calendar_events`: Custom society and project schedules with `visibility` (`all_members`, `team_and_project`, `leadership_only`, `selected_participants`), `status` (`draft`, `published`, `rescheduled`, `cancelled`, `archived`), bounded `recurrence`, per-date `exceptions`, `meetingRef` (clean Phase 5D.2C hook), and `history`.
   - `personal_reminders`: Strictly owner-isolated (`ownerUid == request.auth.uid`) personal reminders with `completed`, `snoozedUntil`, optional `recurrence`, and `reminderIntervalsMinutes`.
2. **Permission Extension (`src/config/permissionCatalog.ts`):**
   - Added `calendar.manage` (default enabled for `super_admin` and `secretary`; assignable to custom roles).
   - Active Project Coordinators can create/edit `team_and_project` schedules scoped strictly to their non-archived assigned projects when `calendarConfig.allowCoordinatorProjectScheduling` is enabled.
3. **Configuration Schema (`src/config/defaultPortalConfig.ts`):**
   - `calendarConfig` (`defaultView`, `firstDayOfWeek`, `defaultReminderIntervals`, `defaultVisibility`, `allowCoordinatorProjectScheduling`, `locations`, `categories`, `academicPolicies`).
   - `dashboardPreferences.sectionOrder` & `visibleSections` extended with `upcoming_schedule` and hydrated safely for existing configs.

---

## 4. Spark Scaling & Read/Write Cost Analysis (50 / 100 / 250 Active Members)

All calendar listeners install **once per session** inside `PortalDataContext` using bounded `limit(...)` queries—never per-calendar-cell listeners or polling timers:
- **Manager (`calendar.manage`):** 1 bounded `calendar_events` listener (`limit(250)`) + 1 `personal_reminders` listener (`ownerUid == uid`, `limit(150)`).
- **Standard Member (scoped):** 4–5 bounded `calendar_events` listeners (`all_members` `limit(150)`, `participantUids` `limit(100)`, `organizerUid` `limit(100)`, `createdByUid` `limit(100)`, and project chunks `limit(100)`), plus 1 `personal_reminders` listener (`limit(150)`).
- **Estimated Daily Read Volume (1 active session/day/member, ~10–15 changed docs/day):**
  - **50 Members:** ~12,500–18,000 reads/day (well within Spark 50,000 reads/day quota).
  - **100 Members:** ~25,000–36,000 reads/day (fits Spark; recommend keeping inactive historical sessions out of active subscriptions via session archival).
  - **250 Members:** ~62,500–90,000 reads/day if all 250 open the portal concurrently multiple times/day—would exceed Spark's 50,000 reads/day free tier and warrant Blaze billing or tighter date-windowed queries at that scale.
- **Write Volume:** Only explicit schedule/reminder/preference mutations write to Firestore (typically `< 500` writes/day across 250 members, well below Spark's 20,000 writes/day limit).

---

## 5. Security Guarantees Verified

- **Internal Route Hardening:** `validInternalActionRoute` in `firestore.rules` and `sanitizeInternalRoute` in `notificationEngine.ts` restrict notification `actionRoute` and `meetingUrl` targets, rejecting `//evil.com`, `/\evil.com`, `https://...` in `actionRoute`, `javascript:...`, `..` traversal, and `%2f`.
- **Owner-Private Reminders:** `personal_reminders` rules enforce `isActiveMember() && resource.data.ownerUid == request.auth.uid` on read/update/delete and `request.resource.data.ownerUid == request.auth.uid` on create—blocking Super Admins, Secretaries, Project Coordinators, Team Leaders, and peers.
- **Schedule Scoping & Immediate Revocation:** Draft schedules stay private to creator / `calendar.manage`; `leadership_only` schedules exclude ordinary members; archived schedules (`status == 'archived'`) and archived academic sessions lock mutations; archiving a custom role revokes `calendar.manage` immediately in `firestore.rules`.
- **Honest Spark Boundaries:** `.ics` exports are explicitly labeled static snapshots (no background CalDAV/two-way sync), room overlap checks are advisory across visible schedules, and offline scheduled push notifications remain deferred to Phase 3/Blaze Cloud Functions. Phase 5D.2C formal meeting agendas/minutes/attendance are intentionally deferred (`meetingRef` stub only).

---

## 6. Automated & Browser Verification Results

- **`npm run typecheck`:** Passed (`0` errors).
- **`npm run test:unit` (`vitest run tests/unit`):** `3` test files, `51/51` tests passed (`businessLogic.test.ts` 41, `stage26Continuity.test.ts` 6, `authSync.test.ts` 4).
- **`npm run build`:** Passed (`dist/` built cleanly).
- **`npm --prefix functions run build`:** Passed (`functions/lib/` compiled cleanly).
- **Isolated Firebase Emulator Security Rules (`npm run test:rules` on `demo-sampriti-rules-test`):** `2` test files, `41/41` tests passed (`31` Firestore rules tests + `10` Storage rules tests).
- **Real 9-Account Playwright Acceptance (`msedge.exe`, Desktop `1440x900` + Mobile `390x844`):** `9/9` synthetic accounts verified (`superadmin.demo`, `secretary.demo`, `coordinator.demo`, `member.demo`, `scoped_reviewer.demo`, `reviewer.demo`, `ordinary.demo`, `suspended.demo`, `applicant.demo`) with **0 console/page errors**.
