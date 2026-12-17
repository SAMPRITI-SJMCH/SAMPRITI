# SAMPRITI Phase 5C Implementation Report — Multi-Team Project Management Engine

**Date:** December 17, 2026  
**Baseline Checkpoint Preserved:** `dd386d7` (`master`)  
**Target Environment:** Local Development & Isolated Firebase Emulator (`demo-sampriti-local-test`)  
**Production Impact:** None (`firebase deploy` not run; Blaze billing disabled; `union-management-system-e455e`, IAM, DNS, and `sampriti.live` untouched)

---

## 1. Executive Summary

Phase 5C introduces a dedicated, browser-managed **Projects** workspace (`/projects` and `/projects/:projectId`) integrated into the SAMPRITI management portal sidebar while preserving backward compatibility with standalone tasks, existing workflows, academic sessions, and historical records.

Key governance alignment preserved throughout Phase 5C:
- Institutional designation (`Assistant Secretary`) remains independent of security authority (`Super Admin`).
- `Secretary` remains a separate configurable operational authority and role.
- All database permissions use Spark-compatible shallow rules (`get()` on parent project and primary prerequisite `#0` without recursive traversal or collection-wide wildcard listeners).

---

## 2. Implemented Capabilities & Architecture

### 2.1 Collections & Domain Model
Defined in [collections.ts](file:///d:/union/src/services/db/collections.ts) and [domain.ts](file:///d:/union/src/types/domain.ts):

- `projects` (`SocietyProject`): Supports title, description, objectives, category, academic session context (`sessionId`, `sessionLabel`), timeline (`startDate`, `deadline`), `coordinatorUids`, multi-team `teams: ProjectTeamAllocation[]`, derived `leaderUids` / `participantMemberUids`, 7 lifecycle states (`draft`, `planned`, `active`, `on_hold`, `under_final_review`, `completed`, `archived`), `finalApproval`, and optional `clonedFromProjectId`.
- `project_milestones` (`ProjectMilestone`): Per-project chronological milestones (`sortOrder`, `startDate`, `dueDate`, `teamIds`, `dependsOnMilestoneIds`, `status`).
- `project_updates` (`ProjectUpdate`): Discussion posts, milestone notes, and coordination announcements with scoped visibility (`all_participants` vs `coordinators_and_leaders`).
- `project_templates` (`ProjectTemplate`): Reusable declarative blueprints (`BUILTIN_PROJECT_TEMPLATES` in [defaultProjectTemplates.ts](file:///d:/union/src/config/defaultProjectTemplates.ts), including `newsletter_edition` and `annual_journal_volume`).
- Additive fields on `SocietyTask`, `TaskSubmission`, and `CreditTransaction`:
  - `SocietyTask`: `projectId`, `projectTitle`, `projectTeamId`, `projectTeamName`, `projectCoordinatorUids`, `milestoneId`, `dependsOnTaskIds`, `isRequiredForCompletion`, `subtasks: TaskSubtaskItem[]`, `taskCompleted`.
  - `TaskSubmission`: `projectId`, `projectCoordinatorUids`.
  - `CreditTransaction`: `projectId` for per-project contribution attribution.

### 2.2 Permissions, Navigation & Portal Integration
- Added granular permission `'projects.manage'` to [permissionCatalog.ts](file:///d:/union/src/config/permissionCatalog.ts) (enabled in built-in `super_admin` and `secretary` permission maps, assignable via custom roles).
- Added sidebar navigation item `{ moduleKey: 'projects', label: 'Projects', route: '/projects' }` in [defaultPortalConfig.ts](file:///d:/union/src/config/defaultPortalConfig.ts) and `hydratePublishedConfig()` so previously published Firestore portal configurations display **Projects** cleanly.
- Rendered `FolderKanban` navigation icon in [PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx) and registered routes `/projects` and `/projects/:projectId` in [App.tsx](file:///d:/union/src/App.tsx).
- Added scoped repository subscriptions in [projects.repo.ts](file:///d:/union/src/services/db/projects.repo.ts), [tasks.repo.ts](file:///d:/union/src/services/db/tasks.repo.ts), and [PortalDataContext.tsx](file:///d:/union/src/contexts/PortalDataContext.tsx):
  - `project_milestones` and `project_updates` subscribe strictly per active `projectId` inside [ProjectWorkspacePage.tsx](file:///d:/union/src/pages/ProjectWorkspacePage.tsx), avoiding unrestricted collection-wide listeners.
  - Non-coordinator/non-leader project members query `project_updates` with `where('visibility', '==', 'all_participants')` so Firestore Security Rules validate list queries statically.

### 2.3 Dedicated Nine-Tab Project Workspace & Directory
Implemented in [ProjectsPage.tsx](file:///d:/union/src/pages/ProjectsPage.tsx), [ProjectWorkspacePage.tsx](file:///d:/union/src/pages/ProjectWorkspacePage.tsx), and [ProjectWorkspaceTabs.tsx](file:///d:/union/src/components/projects/ProjectWorkspaceTabs.tsx), backed by transactional application logic in [stage5cProjectsApi.ts](file:///d:/union/src/services/functions/stage5cProjectsApi.ts):

1. **Overview:** Overall completion progress, team-by-team progress bars, deadline and overdue counters, pending review metrics, and active milestone status.
2. **Teams & Members:** Coordinator assignments, independent teams (`teams[]`), team leader designations, and assigned member rosters.
3. **Tasks & Subtasks:** Linked project tasks referencing immutable workflow versions, dependency badges, optional vs required completion flags, and bounded inline subtask checklists (`toggleTaskSubtask`).
4. **Kanban Board:** Accessible stage-move controls wired through `moveProjectTaskKanbanStage()` — transitions respect each task's immutable workflow template stages and authorization rules rather than bypassing workflow state checks.
5. **Timeline & Milestones:** Ordered milestones with dates, status transitions, and team coverage.
6. **Submissions & Reviews:** Pending review queue and approval/revision flow preserving existing reviewer eligibility and duplicate-credit guards.
7. **Discussions & Updates:** Scoped project updates (`all_participants` vs `coordinators_and_leaders`).
8. **Contributions & Credits:** Aggregated participant task activity and immutable project credit awards (`credit_transactions` filtered by `projectId`).
9. **Project Settings:** Lifecycle state controls (`draft` -> `planned` -> `active` -> `on_hold` -> `under_final_review` -> `completed` -> `archived`), clean duplication (`duplicateProject` — copies structure, teams, milestones, and tasks without historical submissions, participant responses, or awarded credits), save-as-template (`saveProjectTemplate`), final approval (`approveAndCompleteProject`), and archival (`archiveProject`).

### 2.4 Documented Progress & Dependency Rules
- **Progress Calculation (`computeProjectProgress` in [projects.repo.ts](file:///d:/union/src/services/db/projects.repo.ts)):** Progress is deterministically computed across tasks marked `isRequiredForCompletion !== false` (`completedRequiredTasks / requiredTasks`). Optional enrichment tasks excluded from required completion never stall overall completion metrics.
- **Cycle & Self-Dependency Rejection (`validateTaskDependencies`):** Rejects self-dependencies and circular dependency chains (`A -> B -> A`) before persisting updates.

---

## 3. Security Enforcement Matrix & Spark Limitations

All project security guarantees in [firestore.rules](file:///d:/union/firestore.rules) operate without Blaze Cloud Functions or recursive `get()` loops:

| Capability / Control | Enforcement Level | Notes & Spark Boundary |
|---|---|---|
| Project read/write & lifecycle authority | **Database Rules** | `projects`, `project_milestones`, `project_templates` require active membership (`isActiveMember()`), `projects.manage`, or assigned project coordinator authority; Super Admin custody tiers remain isolated. |
| Archived project immutability | **Database Rules** | `projectNotArchivedData()` and `taskProjectNotArchived()` reject task creation, task updates, subtask toggles, milestone edits, updates, and submissions once `status == 'archived'`. |
| Confidential discussion isolation (`coordinators_and_leaders`) | **Database Rules** | Non-coordinator, non-leader members cannot `get` or `list` `coordinators_and_leaders` documents; static query filter `visibility == 'all_participants'` is required. |
| Scoped task & submission access for coordinators | **Database Rules** | `projectCoordinatorUids` on tasks and submissions grants project-scoped coordinators access without granting global admin rights across unrelated projects or tasks. |
| Primary prerequisite dependency lock (`dependsOnTaskIds[0]`) | **Database Rules** | `taskPrimaryPrerequisiteMet()` blocks submitting work on a dependent task until its primary prerequisite task has `taskCompleted == true`. |
| Multi-prerequisite checks (`dependsOnTaskIds[1..N]`) & cycle DFS | **Advisory / Spark App Logic** | Because Firestore Security Rules cap document evaluations at 10 `get()` calls and 1,000 expressions without arbitrary array iteration, prerequisite `#0` is database-enforced while secondary prerequisites `[1..N]` and cycle detection (`validateTaskDependencies`) run in transactional client logic ([stage5cProjectsApi.ts](file:///d:/union/src/services/functions/stage5cProjectsApi.ts)). |
| Multi-team Kanban transitions & credit idempotency | **Database Rules + Spark App Logic** | Stage rules require valid stage transitions and authorized reviewers; duplicate-credit guards preserve existing credit ledger invariants (`credit_transactions` immutable historical totals). |

---

## 4. Synthetic Emulator Dataset — Winter Edition Newsletter 2026

Updated [seed-emulator-demo.mjs](file:///d:/union/scripts/seed-emulator-demo.mjs) seeds **Winter Edition Newsletter 2026** (`proj_winter_newsletter_2026`, `Active`) under the isolated emulator (`demo-sampriti-local-test`) with:
- **Four Teams:**
  1. **Submission Collection**
  2. **Editorial**
  3. **Newsletter Design**
  4. **Photography and Media**
- **Three Milestones (`ms_winter_m1`–`ms_winter_m3`):** Parallel Foundation -> Editorial Proofreading -> Final Compilation & Sign-Off.
- **Five Sequential & Parallel Tasks:** Intake completed with verified `+25` credit award (`task_winter_collect`), parallel template design submitted (`task_winter_template`), parallel photography in progress (`task_winter_photos`), sequential proofreading unlocked after intake (`task_winter_proofing`), and final compilation locked pending proofreading, template, and photography completion (`task_winter_compile`).
- **Scoped Updates:** Includes both `all_participants` and `coordinators_and_leaders` discussion records.

---

## 5. Modified & Added Files

### Added Files
- [PHASE_5C_IMPLEMENTATION_SPEC.md](file:///d:/union/PHASE_5C_IMPLEMENTATION_SPEC.md)
- [PHASE_5C_PROJECT_MANAGEMENT_AUDIT.md](file:///d:/union/PHASE_5C_PROJECT_MANAGEMENT_AUDIT.md)
- [PHASE_5C_IMPLEMENTATION_REPORT.md](file:///d:/union/PHASE_5C_IMPLEMENTATION_REPORT.md)
- [src/config/defaultProjectTemplates.ts](file:///d:/union/src/config/defaultProjectTemplates.ts)
- [src/services/db/projects.repo.ts](file:///d:/union/src/services/db/projects.repo.ts)
- [src/services/functions/stage5cProjectsApi.ts](file:///d:/union/src/services/functions/stage5cProjectsApi.ts)
- [src/components/projects/ProjectWorkspaceTabs.tsx](file:///d:/union/src/components/projects/ProjectWorkspaceTabs.tsx)
- [src/pages/ProjectsPage.tsx](file:///d:/union/src/pages/ProjectsPage.tsx)
- [src/pages/ProjectWorkspacePage.tsx](file:///d:/union/src/pages/ProjectWorkspacePage.tsx)

### Modified Files
- [ACCEPTANCE_TESTING_CHECKLIST.md](file:///d:/union/ACCEPTANCE_TESTING_CHECKLIST.md)
- [firestore.rules](file:///d:/union/firestore.rules)
- [scripts/seed-emulator-demo.mjs](file:///d:/union/scripts/seed-emulator-demo.mjs)
- [src/App.tsx](file:///d:/union/src/App.tsx)
- [src/components/layout/PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx)
- [src/config/defaultPortalConfig.ts](file:///d:/union/src/config/defaultPortalConfig.ts)
- [src/config/permissionCatalog.ts](file:///d:/union/src/config/permissionCatalog.ts)
- [src/contexts/PortalDataContext.tsx](file:///d:/union/src/contexts/PortalDataContext.tsx)
- [src/services/db/collections.ts](file:///d:/union/src/services/db/collections.ts)
- [src/services/db/credits.repo.ts](file:///d:/union/src/services/db/credits.repo.ts)
- [src/services/db/tasks.repo.ts](file:///d:/union/src/services/db/tasks.repo.ts)
- [src/services/functions/backendApi.ts](file:///d:/union/src/services/functions/backendApi.ts)
- [src/services/functions/sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts)
- [src/types/domain.ts](file:///d:/union/src/types/domain.ts)
- [src/utils/auditFormatter.ts](file:///d:/union/src/utils/auditFormatter.ts)
- [tests/rules/firestore.rules.test.ts](file:///d:/union/tests/rules/firestore.rules.test.ts)
- [tests/unit/businessLogic.test.ts](file:///d:/union/tests/unit/businessLogic.test.ts)

---

## 6. Verification & Automated Test Results

All checks ran cleanly after the final source, rules, and test edit (only markdown documentation files were added/updated afterwards):

| Check Command | Scope | Result |
|---|---|---|
| `npm run typecheck` | Full TypeScript strict check | **Passed** (0 errors) |
| `npm run build` | Production Vite + `tsc -b` bundle | **Passed** (`2133` modules transformed) |
| `npm --prefix functions run build` | Cloud Functions TypeScript build | **Passed** (0 errors) |
| `npm run test:unit` | Unit tests (`businessLogic.test.ts`: 31, `stage26Continuity.test.ts`: 6, `authSync.test.ts`: 4) | **41/41 passed** |
| `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` | Firestore (27) + Storage (10) security rules, including Test #17 Phase 5C scoped coordinators, dependencies, visibility & archival | **37/37 passed** (exit `0`) |

### Manual / Visual Inspection Status
- Automated rules, unit logic, TypeScript compilation, and production builds all passed.
- Interactive live browser walkthrough of all 9 project tabs on desktop and mobile viewports at `http://127.0.0.1:5173/projects` remains queued for owner visual acceptance in the restarted emulator environment.

---

## 7. Migration, Backward Compatibility & Rollback

- **Backward Compatibility:** Standalone tasks without `projectId`, pre-existing credit transactions, historical academic session archives, and legacy workflows remain untouched and queryable. Missing `projects` nav entries in pre-existing Firestore `config_published/sampriti` documents are dynamically filled by `hydratePublishedConfig()`.
- **Production Rollback:** Zero production changes were deployed; production release remains unchanged at `dd386d7`. Local workspace rollback can return cleanly to `dd386d7` via Git without touching production Firebase, IAM, DNS, or `sampriti.live`.

---

## 8. Phase 5C.1 Workspace & Security Corrections (Post-Inspection Regression Fixes)

### Priority 1 — Root Cause & Resolution of `[tasks]` Member Query Error
- **Root Cause Found:** Standard members (`canReadAllTasks == false`) execute four scoped queries in `subscribeTasks` (`assignedTo`, `leaderUid`, `reviewerUids`, `projectCoordinatorUids`). In [firestore.rules](file:///d:/union/firestore.rules), the unguarded `request.auth.uid in resource.data.assignedTo` predicate threw `evaluation error ... Property assignedTo is undefined on object.` whenever Firestore's query analyzer evaluated `leaderUid`, `reviewerUids`, or `projectCoordinatorUids` queries (or legacy tasks without `assignedTo`). Additionally, adding `is list` or `.size() > 0` inside static `array-contains` read rules is rejected by Firestore's symbolic `QueryConstraints` analyzer.
- **Fix Applied:** Unified `memberCanReadTask` and `memberCanReadSubmission` into single-lookup helpers (cutting caller `members/{uid}` lookups cleanly) with explicit `'field' in tData` / `'field' in sData` presence guards and clean `array-contains`-compatible list checks.
- **Regression Coverage:** Added Test #18 in [tests/rules/firestore.rules.test.ts](file:///d:/union/tests/rules/firestore.rules.test.ts) reproducing all four `subscribeTasks` member queries, all four `subscribeTaskSubmissions` member queries, legacy task docs missing `assignedTo`, `projects` `participantMemberUids` queries, and `progressSummary` integrity rules.

### Priority 2 — Consistent Project Progress Metrics Without Task Leakage
- **Root Cause Found:** Scoped members receive only assigned/led tasks in `tasks` (`2/5` tasks on **Winter Edition Newsletter 2026**), yet `computeProjectProgress` computed `Overall Progress` directly from that partial array (`50%` = `1/2`), whereas coordinators/Super Admin saw `20%` (`1/5`).
- **Fix Applied:** Added non-sensitive `progressSummary` aggregates (`ProjectAggregateSummary`) on `projects/{projectId}`, synchronized via [stage5cProjectsApi.ts](file:///d:/union/src/services/functions/stage5cProjectsApi.ts), [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts), and [seed-emulator-demo.mjs](file:///d:/union/scripts/seed-emulator-demo.mjs), and enforced via `validProjectProgressSummary` in [firestore.rules](file:///d:/union/firestore.rules). Updated [projects.repo.ts](file:///d:/union/src/services/db/projects.repo.ts), [ProjectsPage.tsx](file:///d:/union/src/pages/ProjectsPage.tsx), [ProjectWorkspacePage.tsx](file:///d:/union/src/pages/ProjectWorkspacePage.tsx), and [ProjectWorkspaceTabs.tsx](file:///d:/union/src/components/projects/ProjectWorkspaceTabs.tsx) to separate:
  1. **Overall Project Progress** (read from authorized project-wide tasks or `project.progressSummary`; explicitly marked `"Scoped View"` rather than fabricating `%` if an aggregate is missing).
  2. **My Assigned Work** (strictly the signed-in caller's assigned tasks).
  3. **Team-Wise Progress** (live team sums for coordinators/staff or `teamAggregates` for scoped members).

### Priority 3 — Workspace Usability, Formatting, Contrasts & Friendly Errors
- **Sticky Header & Modal Spacing:** Added `html { scroll-padding-top: 6.5rem; }` in [index.css](file:///d:/union/src/index.css), `scroll-mt-28` on workspace headings, top scroll reset on project switches, and scrollable modal containers (`items-start sm:items-center overflow-y-auto py-8`) across [ProjectsPage.tsx](file:///d:/union/src/pages/ProjectsPage.tsx) and [ProjectWorkspacePage.tsx](file:///d:/union/src/pages/ProjectWorkspacePage.tsx).
- **Responsive Tab Navigation:** Added a mobile workspace selector dropdown (`md:hidden`) paired with a wrapping accessible tab bar (`hidden md:flex flex-wrap`) in [ProjectWorkspacePage.tsx](file:///d:/union/src/pages/ProjectWorkspacePage.tsx).
- **Plain Language & `DD MMM YYYY` Dates:** Created [dateFormat.ts](file:///d:/union/src/utils/dateFormat.ts) (`DD MMM YYYY` / `DD MMM YYYY, HH:MM AM/PM`) and replaced technical formula/schema tokens (`isRequiredForCompletion !== false`, `workflow_versions`) across [ProjectWorkspaceTabs.tsx](file:///d:/union/src/components/projects/ProjectWorkspaceTabs.tsx) and [ProjectsPage.tsx](file:///d:/union/src/pages/ProjectsPage.tsx).
- **Objectives Distinction:** Added `completedObjectiveIndices` on `SocietyProject` and interactive **Completed** vs **In Progress** objective states in `ProjectOverviewTab`.
- **Sidebar Profile Visibility:** Added `variant="sidebar"` contrast pills in [Badges.tsx](file:///d:/union/src/components/ui/Badges.tsx) and brightened Designation/Authority typography in [PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx).
- **Friendly Error Banners & Retry Controls:** Created [errorMessages.ts](file:///d:/union/src/utils/errorMessages.ts) and added `retrySync()` + structured `dataErrorDetails` in [PortalDataContext.tsx](file:///d:/union/src/contexts/PortalDataContext.tsx), [PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx), [ProjectsPage.tsx](file:///d:/union/src/pages/ProjectsPage.tsx), and [ProjectWorkspacePage.tsx](file:///d:/union/src/pages/ProjectWorkspacePage.tsx), retaining `console.error('[SAMPRITI Developer Log]', ...)` diagnostics and collapsible technical details.

### Updated Phase 5C.1 Verification Results
- `npm run typecheck`: **Passed** (0 errors)
- `npm run test:unit`: **43/43 passed** (`businessLogic.test.ts`: 33, `stage26Continuity.test.ts`: 6, `authSync.test.ts`: 4)
- `npm --prefix functions run build`: **Passed** (0 errors)
- `npm run build`: **Passed** (`2135` modules transformed)
- `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"`: **38/38 passed** (28 Firestore + 10 Storage)
- **Live Emulator Multi-Account Check (`demo-sampriti-local-test`):** Verified via Firebase Client SDK across `demo_member_1`, `demo_reviewer_1`, `demo_secretary_1`, and `demo_super_admin_1`: all 4 see `Overall 1/5 (20%)` consistently with zero `tasks` query errors, while `demo_member_1` simultaneously sees `My Assigned 1/2 (50%)`. *(Interactive Chrome DevTools browser verification was blocked because Chrome remote debugging / `DevToolsActivePort` was not active in the host Chrome profile.)*

