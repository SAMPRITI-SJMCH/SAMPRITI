# PHASE 5D.1.1 — CRITICAL BROWSER ACCEPTANCE CORRECTIONS REPORT

- **Baseline Checkpoint Preserved:** `4c2e87f` (`master`)
- **Environment Target:** Isolated Firebase Emulator Suite (`demo-sampriti-local-test`) + Vite Dev Server (`http://127.0.0.1:5173/`)
- **Production Safety:** Zero production deployments, zero production Firestore/IAM/DNS/Blaze modifications, and `sampriti.live` left untouched.

---

## 1. Part A — Root Cause Investigation & Fixes

### 1.1 Dashboard vs. My Work Assignment Discrepancy
Playwright reproduction (`member.demo@sampriti.local`) initially reproduced the exact reported discrepancy (Dashboard rendered `Loading your current assignments...` / `0` tasks after switching accounts, and `/my-work` displayed `0` across all tabs). Inspection identified four contributing root causes:
1. **Firestore Web SDK `11.10.0` Watch-Stream Crash (`INTERNAL ASSERTION FAILED: Unexpected state (ID: ca9) CONTEXT: {"ve":-1}`):**
   - `AuthContext.tsx` called `setIdentity(...)` twice inside `runProfileSync`, changing the `identity` object reference multiple times immediately after login.
   - `PortalDataContext.tsx` and `ConfigurationContext.tsx` depended directly on the unstable `identity` object reference instead of primitive values (`identityUid`, `identityEmailVerified`), while `React.StrictMode` mounted/unmounted/remounted ~25 `onSnapshot` listeners synchronously with `experimentalForceLongPolling: true` in `src/services/firebase/client.ts`.
   - Switching accounts in the same browser session without clearing Firestore client state left stale targets active across sign-out/sign-in.
   - **Fix:** Deduplicated `identity` updates (`setIdentityIfChanged`), switched context effect dependencies to primitive `identityUid` / `identityEmailVerified`, deferred snapshot registration past StrictMode double-mount cleanup via `window.setTimeout(..., 0)` + `clearTimeout`, switched `client.ts` to `experimentalAutoDetectLongPolling: true`, reset scoped data/loading flags on UID switch, and routed `signOut()` through `window.location.replace('/login')` for complete cross-account heap isolation.
2. **Strict Equality Session Filtering vs. Legacy Fallback Parity:**
   - `MyWorkPage.tsx` filtered tasks with `(t.sessionId || '') === sessionFilter`, whereas `DashboardOverviewPage.tsx` (`PortalDataContext.scopedTasks`) used `doesRecordBelongToSession(t.sessionId, selectedSessionId, legacyBaselineSessionId)`.
   - **Fix:** Updated `MyWorkPage.tsx` to reuse `doesRecordBelongToSession(...)`, guaranteeing identical session-scoping across Dashboard and My Work.
3. **Resubmission Schema & Defensive `workflowSnapshot` Crash:**
   - Playwright end-to-end resubmission uncovered `Cannot read properties of undefined (reading 'requireSummary')` in `src/services/functions/sparkFallback.ts` (`submitTaskWork`) caused by `scripts/seed-emulator-demo.mjs` assigning `buildWorkflowPreset(...)` (`{ id, definition }`) instead of `.definition` to `workflowEditorialDef`, combined with unguarded `wfSnapshot.submissionRequirements` property reads in `sparkFallback.ts`, `MyWorkPage.tsx`, and `TasksPage.tsx`.
   - **Fix:** Corrected `workflowEditorialDef = buildWorkflowPreset(...).definition` in `scripts/seed-emulator-demo.mjs` (and fixed idempotent `ensureDesignatedGoogleSuperAdmin` updates), added optional chaining on `wfSnapshot?.submissionRequirements` across `sparkFallback.ts`, `MyWorkPage.tsx`, and `TasksPage.tsx`, and guarded `workflowSnapshot?.stages` in `MyWorkPage.tsx`.
4. **Layout Toggle Snapshot Race:**
   - Calling `List` / `Board` (`handleLayoutSwitch`) triggered an async Firestore `workspacePrefs` write that previously reset local `layoutMode` while waiting on `profile` snapshots. Scoped `layoutMode` resync to `uid` changes so `List` <-> `Board` transitions stay responsive and persist cleanly.

---

## 2. Part B — Review Count Alignment & Proofreading Lead Least-Privilege Analysis

1. **Resolution of Super Admin Review Count Discrepancy (`5` vs. `3` vs. `3`):**
   - Previously, `canCallerReviewSubmission` in `src/utils/workspaceHelpers.ts` only excluded `'approved'` and `'rejected'` (counting `'revision_required'` in the Sidebar badge = `5`), whereas `buildMyDayFeed` pre-filtered to `'submitted' | 'under_review'` (`3`).
   - **Fix:** Restricted `canCallerReviewSubmission` strictly to actionable review statuses (`sub.status === 'submitted' || sub.status === 'under_review'`), introduced the shared authoritative selector `getPendingReviewSubmissionsForCaller(...)`, and applied it uniformly across `PortalShell.tsx` (Sidebar badge), `DashboardOverviewPage.tsx` (Welcome count + My Day Reviews filter), and `ReviewInboxPage.tsx` (`Awaiting My Review`).
2. **Proofreading Lead (`demo_reviewer_1`) Access Verification:**
   - Verified `role_definitions/proofreading_lead` grants `'submissions.review': true`.
   - In `firestore.rules` (`roleCanReadTask` and `roleCanReadSubmission`) and `PortalDataContext.tsx:345` (`canReadAllTasks`), `'submissions.review'` intentionally grants collection-wide read access to `tasks` and `task_submissions` so global peer reviewers can inspect deliverables across non-scoped queues.
   - Least-privilege remains strictly preserved on writes: `demo_reviewer_1` lacks `'tasks.manage'`, `'credits.award'`, `'projects.manage'`, and `'admin'` authority, cannot approve self-authored work, and cannot approve workflow stages outside `ruleIndex.customRoleAllowedByDecision` or tasks scoped explicitly via `reviewerUids` excluding them.

---

## 3. Parts C & D — Loading/Empty States & UI Refinements Implemented

- **Part C (Six Distinct States in `src/pages/MyWorkPage.tsx`):**
  1. **Loading assignments:** Spinner + accessible `role="status"` banner (`Loading your assignments…`) and loading tab counts (`…`) while `tasksLoading` is true.
  2. **No assigned work:** Clean `No assigned work yet` state with `Browse Projects` shortcut when `allMyAssignedTasks.length === 0`.
  3. **No matching filtered assignments:** Contextual `No matching filtered assignments` card with total session task count and `Reset Filters` action.
  4. **Subscription failure:** Amber `Unable to load assignments right now` card surfacing friendly message + `Retry` button (`retrySync`).
  5. **Permission denied:** Rose `Permission denied loading assignments` card when `tasks` listener reports permission denial + `Retry Sync` button.
  6. **All work completed:** `All work completed` / celebratory completion state when all session assignments are finalized (`approved`/`rejected`).
- **Part D (UI Refinements):**
  1. Simplified primary My Work filter row (`Search`, `Project`, `Priority`, `Sort`, `More Filters`, `Reset Filters`) with secondary filters (`Team`, `Deadline`, `Linked Event`, `Workflow Stage`, `Academic Session`) inside a toggleable `More Filters` panel.
  2. Renamed layout toggle labels to **`List`** and **`Board`**.
  3. Widened Sort selector (`lg:col-span-3`) so sorting labels (`Sort: Earliest Deadline`, etc.) never truncate on desktop or mobile.
  4. Removed unnecessary technical `Operational Timezone: Asia/Kolkata` text from Dashboard and My Work headers.
  5. Reduced Dashboard Welcome card padding/spacing (`p-4 sm:p-5 gap-4`) for higher viewport density.
  6. Added optional `preferredName` support (`MemberProfile.preferredName`, `resolvePreferredDisplayName`, editable in [MemberProfilePage.tsx](file:///d:/union/src/pages/MemberProfilePage.tsx) and persisted via `syncSelfMemberProfile`).
  7. Added `whitespace-nowrap shrink-0` to `RoleBadge` in [Badges.tsx](file:///d:/union/src/components/ui/Badges.tsx) and `flex-wrap` footer spacing in [PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx) so `Super Admin` renders on a single line without wrapping.
  8. Prioritized `Overdue Review` (`ageDays >= 3` via `evaluateReviewAttentionStatus`) ahead of regular `Pending My Review` items in My Day.
  9. Implemented all 4 timezone-aware greeting windows in [deadlineEngine.ts](file:///d:/union/src/utils/deadlineEngine.ts): `05:00–11:59` (`Good morning`), `12:00–16:59` (`Good afternoon`), `17:00–21:59` (`Good evening`), and `22:00–04:59` (`Welcome back`), with appropriate greeting iconography (`SunMedium` vs. `Sparkles`).

---

## 4. Part E — Playwright 9-Account Real Browser Verification

Executed via isolated Playwright (`playwright-core` driving headless Microsoft Edge) against live `demo-sampriti-local-test` Firebase Emulators and Vite dev server (`http://127.0.0.1:5173/`) (`task-5174`, exit `0`, zero uncaught page errors):

1. **`superadmin.demo@sampriti.local` (`Super Admin` / `Assistant Secretary`):** Unified pending review count (`Sidebar = Welcome = My Day = Review Inbox Awaiting My Review`), technical timezone label hidden, single-line `Super Admin` sidebar badge verified via screenshot.
2. **`member.demo@sampriti.local` (`Editorial Member / Team Leader`):** Switched cleanly in same browser context from Super Admin with zero stale Super Admin exposure (`Review Inbox` & `Admin Studio` hidden); Dashboard attention = `6 tasks requiring attention`; My Work = `All My Work 8` on both in-app navigation and direct browser reload; `More Filters` + Priority `urgent` (`1`) + filtered empty state + `Reset Filters` (`8`); `List` -> `Board` persistence across route navigation; end-to-end **Resubmit Revision** modal -> live Firestore submission (`Work submitted for ...`); direct `/reviews` navigation blocked (`Review Inbox Restricted`); mobile (`390x844`) responsive rendering verified via screenshot.
3. **`secretary.demo@sampriti.local` (`Secretary`):** `reviewNav=true`, `myWork="All My Work 4"`, `/reviews` accessible.
4. **`coordinator.demo@sampriti.local` (`Project Coordinator`):** `reviewNav=false`, `No assigned work yet` cleanly shown (`0`), direct `/reviews` blocked (`Review Inbox Restricted`).
5. **`scoped_reviewer.demo@sampriti.local` (`Task-Specific Reviewer`):** `reviewNav=true`, `myWork="All My Work 0"`, `/reviews` strictly isolated (unrelated `Parallel Newsletter Layout Template & Grid` excluded), live **`Mark Under Review`** action succeeded (`Submission marked Under Review`).
6. **`reviewer.demo@sampriti.local` (`Custom Role Reviewer` / `proofreading_lead`):** `reviewNav=true`, `myWork="All My Work 1"`, `/reviews` accessible.
7. **`ordinary.demo@sampriti.local` (`Ordinary Member`):** `reviewNav=false`, `myWork="All My Work 4"`, direct `/reviews` blocked (`Review Inbox Restricted`).
8. **`suspended.demo@sampriti.local` (`Suspended Account`):** Gated cleanly at `Membership Suspended`.
9. **`applicant.demo@sampriti.local` (`Pending Applicant`):** Gated cleanly at `Awaiting Administrative Approval`.

---

## 5. Part F — Automated Checks & Modified Files

| Check | Outcome | Exact Scope |
| --- | --- | --- |
| `npm run typecheck` | **PASS** | `tsc --noEmit` (`0` errors) |
| `npm run test:unit` | **PASS** | **47 / 47** passed (`businessLogic.test.ts`: 37, `stage26Continuity.test.ts`: 6, `authSync.test.ts`: 4) |
| `npm --prefix functions run build` | **PASS** | `tsc` (`0` errors) |
| `npm run build` | **PASS** | `tsc -b && vite build` (`dist/` built in 15.95s) |
| `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` | **PASS** | **39 / 39** passed (`firestore.rules.test.ts`: 29, `storage.rules.test.ts`: 10) |
| Playwright 9-Account Browser Suite (`verify-phase5d11-browser.mjs`) | **PASS** | **9 / 9** synthetic accounts verified end-to-end (`task-5174`, exit `0`) |

### Modified Source Files
- `scripts/seed-emulator-demo.mjs`
- `src/components/layout/PortalShell.tsx`, `src/components/ui/Badges.tsx`
- `src/contexts/AuthContext.tsx`, `src/contexts/ConfigurationContext.tsx`, `src/contexts/PortalDataContext.tsx`
- `src/pages/DashboardOverviewPage.tsx`, `src/pages/MemberProfilePage.tsx`, `src/pages/MyWorkPage.tsx`, `src/pages/TasksPage.tsx`
- `src/services/db/members.repo.ts`, `src/services/firebase/client.ts`
- `src/services/functions/backendApi.ts`, `src/services/functions/sparkFallback.ts`
- `src/types/domain.ts`, `src/utils/deadlineEngine.ts`, `src/utils/workspaceHelpers.ts`
- `tests/unit/businessLogic.test.ts`
- `PHASE_5D_1_1_CORRECTIONS_REPORT.md`

---

## 6. Remaining Limitations & Boundaries
- Storage uploads remain disabled in production Spark configuration (`STORAGE_UPLOADS_ENABLED = false` outside emulators).
- `sampriti.live` integration, production Hosting deploys (`portal.sampriti.live`), Blaze billing, and Phase 5D.2 remain intentionally untouched pending explicit owner approval.
