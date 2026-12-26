# SAMPRITI Portal — Stage 2.2 Local Acceptance Testing Checklist (Isolated Emulators)

> **Environment Isolation Guarantee:** All URLs and credentials below connect solely to local Firebase Emulators (`Auth :9099`, `Firestore :8080`, `Storage :9199`, `Emulator UI :4000`) with `.env.emulator.local` (`projectId=demo-[REDACTED_PROJECT_IDENTIFIER]`). **Zero production data (`[PRODUCTION_FIREBASE_PROJECT_ID]`) or `sampriti.live` resources are accessed.**

---

## Quick Access Details

- **Portal URL:** http://127.0.0.1:5173/
- **Central Administration Studio URL:** http://127.0.0.1:5173/admin
- **Website Manager URL:** http://127.0.0.1:5173/admin/website
- **Isolated Website Preview Renderer URL:** http://127.0.0.1:5173/website-preview
- **Firebase Emulator UI URL:** http://127.0.0.1:4000/

### Emulator-Only Test Accounts
| Role | Email | Password | Seeded Session Ledger Credits |
| :--- | :--- | :--- | :--- |
| **Super Admin (Primary Demo)** | `superadmin.demo@sampriti.local` | `[Use locally seeded emulator credentials; do not publish a shared password]` | `85` (2025–2026) + `35` (2026–2027) = `120` lifetime |
| **Designated Google Super Admin (Optional Emulator-Only)** | Configured via `--use-functions-bootstrap` / `EMULATOR_DESIGNATED_SUPER_ADMIN_EMAIL` | Simulated Google Sign-In (`demo_google_super_admin_1`) | `0` (verified `google.com` provider + synced `bootstrap.claimedByUid`) |
| **Secretary (Nominee #2)** | `secretary.demo@sampriti.local` | `[Use locally seeded emulator credentials; do not publish a shared password]` | `50` (2025–2026) + `35` (2026–2027) = `85` lifetime |
| **Editorial Member** | `member.demo@sampriti.local` | `[Use locally seeded emulator credentials; do not publish a shared password]` | `40` (2026–2027) = `40` lifetime |
| **Pending Applicant** | `applicant.demo@sampriti.local` | `[Use locally seeded emulator credentials; do not publish a shared password]` | `0` (pending access request in `/members`) |

*(To reset demo data at any time: run `node scripts/seed-emulator-demo.mjs` against running local emulators, or `node scripts/seed-emulator-demo.mjs --use-functions-bootstrap` / `--designated-email=<email>` to also link the optional simulated Google Super Admin account strictly in the emulator.)*

---

## Step-by-Step Verification Checklist

### 1. Administration Studio Organization & Usability Refinements
- [ ] Sign in at http://127.0.0.1:5173/ with **`superadmin.demo@sampriti.local`** / **`[Use locally seeded emulator credentials; do not publish a shared password]`**.
- [ ] Click **Admin Studio** in the sidebar to open `/admin`.
- [ ] Confirm the scalable left sidebar shows all 8 institutional sections (`Overview`, `Appearance & Branding`, `Members & Governance`, `Academic Sessions`, `Events & Competitions`, `Workflows & Credits`, `Website Manager`, `System & Recovery`) plus a prominent **Back to Portal** button.
- [ ] Confirm `Overview`, `Members & Governance`, `Academic Sessions`, `Website Manager`, and `System & Recovery` do **not** show the Draft/Preview/Publish toolbar.
- [ ] Open **Website Manager** (`/admin/website`) and confirm it transparently shows readiness status for Stage 2.4 without misleading placeholder buttons.

### 2. Unsaved Edits Warning, Direct Logo Upload & Confirmation Modals
- [ ] Open **Appearance & Branding** (`/admin/branding`).
- [ ] Upload a PNG/JPG logo using **Upload Logo** (or paste a safe `/logo.png` URL). Confirm thumbnail preview appears and upload errors fall back cleanly to the URL input if needed.
- [ ] Edit a label without saving -> Confirm the rose **Unsaved Browser Edits** badge appears.
- [ ] Click another Admin Studio section -> Confirm the styled **"Leave With Unsaved Edits?"** modal dialog intercepts accidental navigation. Stay, click **Save Draft**, confirm **Saved Draft Pending Publish** badge appears.
- [ ] Click **Preview Changes** -> Confirm **Preview Mode Active** badge and amber preview banner appear.
- [ ] Click **Publish Live** -> Confirm the styled **"Publish Changes Live?"** confirmation modal opens cleanly -> Confirm -> Verify live update without rebuild.
- [ ] Open **Reset to Live Settings** and confirm the confirmation modal opens before discarding edits.

### 3. Dashboard Charts, Empty States & Credit Ledger Accuracy
- [ ] Return to **Dashboard** (`/`).
- [ ] Verify **Top Credit Contributors** shows readable names (`A. Patnaik`, `R. Mohanty`, `S. Dash`) on the X-axis and rich tooltips displaying role, designation, session credits, and lifetime total.
- [ ] Verify **Verified Society Credits** card matches the exact sum of the ledger entries shown for the selected session (`75` in `2026–2027` across 3 entries; `245` cumulative lifetime sum across all active members).
- [ ] Switch the sidebar **Academic Session** selector to **`2025–2026 (Archived)`** -> Confirm historical navy archive banner renders cleanly, Dashboard shows Volume 3 archive stats (`135` session credits), and Leaderboard shows the frozen snapshot alongside lifetime totals. Switch back to `2026–2027`.

### 4. Academic Sessions, Resumable Annual Rollover & Handover
- [ ] Open **Admin Studio → Academic Sessions** (`/admin/sessions`).
- [ ] Review preflight summary under `2026–2027` (`1` unfinished task `Copyedit Original Research Manuscripts`, `1` ongoing/upcoming event `Annual Journal Volume Release`).
- [ ] Choose next session **`2027–2028`**, select **`Carry forward unfinished tasks into next session`**, click **Save Step 1 Checkpoint**. Reload the browser page (`F5`) and verify **"Saved Progress: preflight reviewed (Safe to Resume)"** persists cleanly!
- [ ] Click **Capture Snapshots Now** -> Confirm **Complete Annual Rollover** confirmation modal -> Confirm.
- [ ] Verify **`2026–2027`** moves to **Historical Session Archives** with frozen office bearers and session leaderboard snapshots, **`2027–2028`** becomes the single Active Session, the carried-forward task appears in `2027–2028`, and member lifetime totals (`120`, `85`, `40`) remain preserved intact without deletion or recalculation.

### 5. Audit Explorer, Rollback & Mobile Check
- [ ] Open **Admin Studio → System & Recovery** (`/admin/system`).
- [ ] Confirm **Security & Administrative Activity Log** shows plain-English activity headlines + descriptions, with a working **Technical Details** toggle that reveals raw JSON metadata.
- [ ] Test **Rollback** confirmation modal on configuration history (`v1`).
- [ ] Verify two-step Super Admin Succession in **Members & Governance** (`/admin/members`) works independently of session rollover.
- [ ] Resize viewport to ~`390px` width and confirm mobile Admin Studio horizontal pill bar, sidebar drawer, modals, and tables remain accessible without overflow.

---

## Stage 2.3 Verification — Dynamic Roles, Granular Permissions & Configurable Workflow Engine

### Demo Custom Role Account
- Sign in as `reviewer.demo@sampriti.local` (`[Use locally seeded emulator credentials; do not publish a shared password]`), who holds `role: "member"` plus the custom **`Proofreading Lead`** (`proofreading_lead`) role granting **`submissions.review`** only.
- Confirm:
  - The member can access Tasks & Submissions, inspect peer submissions in the Review Queue, and approve or request revisions on workflows allowing `proofreading_lead` (e.g., `Journal Article Publication`).
  - Self-approval on own submissions is blocked, and non-granted controls (Event Management, Member Directory management, Publish Config, Academic Sessions, Roles) remain hidden and blocked at rule level.

### Role & Permission Matrix (`Admin Studio -> Members & Governance`)
- Sign in as `superadmin.demo@sampriti.local` (`[Use locally seeded emulator credentials; do not publish a shared password]`) and open `/admin/members`.
- Open the **Custom Roles & Permissions Matrix** sub-tab (`RolePermissionDesigner`) and verify the 3 seeded roles (`Proofreading Lead`, `Event & Symposium Convener`, and archived `Previous Volume Liaison`).
- Verify reserved Website CMS permission (`website.manage_reserved`) is shown as locked/reserved and cannot be activated.
- Create or duplicate a custom role with selected permissions (e.g., `events.manage` + `announcements.manage`), click **Access Preview** to inspect granted vs. restricted capabilities, and assign it to `member.demo@sampriti.local`.
- Archive the temporary custom role and confirm active members assigned to it are immediately cleared and lose granted privileges.

### Visual Workflow Builder (`Admin Studio -> Workflows & Credits`)
- Open `/admin/policy` and verify the **Workflow Template Designer** sub-tab (`WorkflowDesignerTab`).
- Inspect the 6 seeded published workflow presets (`General Task Assignment`, `Journal Article Publication`, `Creative Writing`, `Photography`, `Research Activities`, `Editorial Review`).
- Load or edit a workflow template: add/rename/reorder a stage, configure transitions, toggle submission requirements (`requireAttachment`, `minSummaryLength`, `checklistPrompt`), and inspect live **Flow Preview** and validation checks (rejects missing start stage, unreachable completion stage, or dead-end non-terminal stage).
- Save Draft -> Publish -> verify new immutable `workflow_versions` entry -> test **1-Click Rollback** to `v1`.

### Workflow Task Binding, Validation & Archived Session Lock
- Navigate to **Tasks** (`/tasks`) and create a new task bound to a published workflow (e.g., `Photography` or `Journal Article Publication`) assigned to `member.demo@sampriti.local`.
- Verify editing the task later locks its pinned `workflowVersionId` / `workflowSnapshot` selector so in-flight rules cannot be mutated silently.
- Sign in as `member.demo@sampriti.local`, open the task submission dialog, and confirm submission requirements (e.g., checklist confirmation, minimum summary length, allowed attachment types) are enforced before submit.
- Verify tasks and submissions belonging to the archived academic session (`2025-2026` / `Academic Session 2025–2026 (Volume 3)`) cannot be edited or re-scored while historical credits remain intact.

---

## Stage 2.4 Verification — Events, Competitions, Dynamic Forms, Judging & Results

### Universal Event & Competition Studio (`Admin Studio -> Events & Competitions`)
- Sign in as `superadmin.demo@sampriti.local` (`[Use locally seeded emulator credentials; do not publish a shared password]`) and navigate to `/admin/events-config`.
- Verify **Quick Setup** vs **Advanced & Rounds** progressive disclosure toggle simplifies routine event creation while keeping multi-round forms, rubrics, judges, schedule, and reusable templates one click away.
- On **Event & Competition Studio**, inspect the 7 starter blueprints (literary, quiz, debate, research, photography, workshop, general event), duplicate or create a draft event, toggle online/offline/hybrid format, multi-day schedule, team size limits, waitlist, registration dates, rounds, pinned rubrics, assigned judges, and credit policy.
- Save Draft -> Publish -> verify the event becomes visible to active members under `/events`, and confirm archived events lock cleanly with a read-only banner (`Duplicate` remains available).

### No-Code Dynamic Form Builder & Response Browser
- Switch to **Dynamic Forms & Responses** under `/admin/events-config`.
- Click **Initialize Starter Forms** (or inspect seeded `Annual Literary Contest Registration`), reorder fields, toggle required/validation constraints, test **Interactive Preview**, publish a new version (`form_versions`), filter recorded responses, and export a sanitized CSV.

### Participant Registration, Capacity/Waitlist & Anonymous Judging Security
- Sign in as `member.demo@sampriti.local`, open `/events`, inspect **`Volume 4 Medical Humanities Essay Contest`**, verify your approved registration & non-UID random Unique ID (`SMP-84Q9KP`), and verify your submitted entry lock for Round 1 (`ENT-R1-401`).
- Verify atomic `event_slots` capacity protection (capacity increments atomically in `runTransaction`; waitlists trigger only when capacity is full and `enableWaitlist` is enabled) and confirm anonymous file uploads use opaque `uploadKey` paths with zero UID/filename leakage.
- Sign in as **`reviewer.demo@sampriti.local`** (assigned judge with zero `events.manage` access):
  - Open `/events` and inspect the **Judge Evaluation Desk**.
  - Confirm **only** your assigned anonymous entry (`Anonymous Entry #ENT-R1-401`) appears, with **zero** participant name/email/UID exposed anywhere.
  - Score all rubric criteria and verify deterministic weighted points calculate and save cleanly.

### Draft Results -> Approve -> Publish -> Correction & Credits
- Sign back in as `superadmin.demo@sampriti.local` under `/admin/events-config` -> **Participants, Rubrics & Results**.
- Read the **Official Standings vs Spark Client Aggregation Preview** callout confirming unsaved/`draft` standings are provisional previews until explicitly **Approved & Published**.
- Select `Volume 4 Medical Humanities Essay Contest`, lock scoring on `round_1`, click **Compute Round Results** (verify identity unmasked for staff via isolated `event_entry_links`!), **Approve Results**, **Publish Results**, test **Controlled Correction** with audit reason, and click **Release Credits** (linked by `resultId`) to award verified competition credits atomically.
- Confirm historical template/rubric modifications never mutate previously published competition results, and archived competitions permanently freeze scores, results, and credit payouts.

### Public Event Contract (`public_events` — Safe Stage 2.5 Prerequisite)
- Verify unauthenticated access to `events/*` is denied (`PERMISSION_DENIED`), while sanitized `public_events/*` projections contain zero `meetingLink`, `organizerUids`, or `roundRules` and enforce `publicRegistrationEnabled: false` by default prior to Stage 2.5 CMS + App Check integration.

---

## Stage 2.5 Verification — Website CMS, Visual Page Builder, Publications, Editorial Board & Media Library

### 1. Permissions Separation (`Admin Studio -> Members & Governance -> Custom Roles`)
- Confirm default Secretary privileges include editing `cms.content.edit`, `cms.pages.manage`, `cms.publications.manage`, `cms.board.manage`, and `cms.media.manage`, while `cms.publish` remains disabled unless caller is Super Admin or holds an explicitly active `cms.publish` custom role grant.
- Confirm deprecated wildcard flag `website.manage_reserved` cannot be enabled anywhere and is rejected in `firestore.rules`.

### 2. Website Manager 9 Subsections (`Admin Studio -> Website Manager`)
- Sign in as `superadmin.demo@sampriti.local` (`[Use locally seeded emulator credentials; do not publish a shared password]`) and navigate to `/admin/website`.
- Verify all 9 subsections render cleanly with zero raw JSON or technical path leaks: **1. Website Overview**, **2. Pages & Layouts**, **3. Publications**, **4. Editorial Board**, **5. Media Library**, **6. Events & Public Content**, **7. Appearance & Navigation**, **8. SEO & Website Settings**, **9. Preview & Publishing History**.

### 3. Visual Page Builder & Inline Preview (`2. Pages & Layouts`)
- Load starter pages (`Home`, `About`, `Publications`, `Editorial Board`, `Events`, `Gallery`, `Contact`), create a page from one of the **9 starter templates**, insert blocks from the **19-component library**, reorder using drag-and-drop AND accessible move-up/move-down buttons, toggle visibility without deleting content, toggle Desktop/Tablet/Mobile preview modes, and save page draft.
- Verify restoring an older snapshot from **Immutable Published Page History** loads cleanly into draft without overwriting live published release.

### 4. Publications, Editorial Board & Safe Member Import
- Under **3. Publications**, filter by category, edit a Volume/Issue publication with Table of Contents rows, cover image & verified link/Media Library PDF, and publish.
- Under **4. Editorial Board**, inspect `SAMPRITI Editorial Board 2026–2027` and archived `Historical Editorial Board 2025–2026 (Volume 3)` (read-only lock banner shown on archived session).
- Test **Import Profile (Private Fields Excluded)** to import non-private fields only (must manually opt into **Approved for Public Website Display**).

### 5. Central Media Library & Deletion Protection
- Under **5. Media Library**, upload an image (verify optional client-side resize/compression), test uploading/registering draft vs published media, and verify `Protected` badge prevents deleting/archiving published assets referenced by active pages, publications, boards, or releases (`deleteMediaAsset` only allowed for unused drafts).

### 6. Events & Public Content Integration (`6. Events & Public Content`)
- Inspect `public_events` (`Public Registration Enabled: false`), approve an announcement into `public_announcements`, add an entry under `public_achievements`, and verify draft/unofficial competition results cannot be exposed (only `status == 'published'` results can be promoted to `public_results`).

### 7. Appearance, Bounded Navigation, SEO, Atomic Release & Isolated Preview
- Under **7. Appearance & Navigation**, switch theme presets/hex swatches/font pairs, add bounded dropdown links, and confirm archived pages never appear as valid targets.
- Under **8. SEO & Website Settings**, inspect `titleTemplate`, canonical base URL, `index,follow` vs `noindex` controls, and the live **Sitemap Data Contract** list.
- Under **9. Preview & Publishing History**, verify pre-publish checks (broken links, missing media, unsafe URLs), type a release summary, confirm, and publish Release `v2`; then click **1-Click Rollback** to verify Release `v3` restores `v1` without mutating immutable history.
- Click **Open Full Website Preview** (`/website-preview`) — verify responsive Desktop/Tablet/Mobile rendering across **Draft vs Published** modes and confirm opening `/website-preview` signed-out shows ONLY published content with zero draft leakage.

---

### Automated vs. Manual Browser Acceptance Status (Track 2 Verification)
- **Automated Verification Executed:** All `36` unit tests (`authSync.test.ts` + `businessLogic.test.ts` + `stage26Continuity.test.ts`), all `32` emulator Firestore/Storage security rules tests (`firestore.rules.test.ts` + `storage.rules.test.ts`), `tsc --noEmit`, `vite build`, `functions` build, Vite route HTTP `200` checks, and live Emulator Auth + Google credential sign-in verification passed cleanly.
- **Manual Browser UI Checks Remaining (`DevToolsActivePort` Unavailable):** Automated Chrome DevTools UI clicks could not execute because Chrome remote debugging was not enabled; manually inspect Stages 2.5 and 2.6 in your browser at `http://127.0.0.1:5173/admin/website`, `http://127.0.0.1:5173/website-preview`, and `http://127.0.0.1:5173/admin/system` before approving any production deployment.

---

## Stage 2.6 Verification — Institutional Continuity, Backup, Recovery, Handover, Assets & Handbook (`Admin Studio -> System & Recovery`)

### 1. Permissions & Continuity Restrictions
- Confirm `secretary.demo@sampriti.local` does **not** automatically receive `continuity.backup`, `continuity.recovery`, or `continuity.assets`, and unauthorized writes to `backup_records`, `recovery_logs`, `handover_records`, and `institutional_assets` fail at database level.

### 2. Institutional Health Overview (`Health Overview`)
- Sign in as `superadmin.demo@sampriti.local` (`[Use locally seeded emulator credentials; do not publish a shared password]`) and navigate to `/admin/system`.
- Verify all 10 verifiable health cards render with distinct **Verified**, **Warning**, and **Deferred** badges (zero fabricated billing/quota telemetry).

### 3. Backup Centre (`Backup Centre`)
- Select categories and run **Export Verified JSON Backup** and **Export Formula-Safe CSV Tables**.
- Verify the manifest lists included/excluded data, SHA-256 checksum, metadata-only caveat for `media_assets`, and private contacts exclusion unless explicitly opted in.

### 4. Recovery & Rollback (`Recovery & Rollback`)
- Upload the exported JSON backup and verify **Checksum: PASS**, schema `v1`, restorable draft targets (`config_drafts`, `website_drafts`, `website_pages`, `workflow_templates`), and protected skipped collections (`system_settings/bootstrap`, `members`, `credit_transactions`, archived sessions/boards).
- Modify 1 character in a test JSON copy and confirm validation fails with checksum integrity rejection.
- Click quick-jump buttons to Config Version Rollback, Workflow Rollback, and Website Release Rollback.

### 5. Annual Handover, Asset Register & Built-In Handbook
- Under **Annual Handover**, review the unified outgoing/incoming/technical/governance checklist linked to independent **Academic Session Rollover** and **Two-Step Custody Succession**.
- Under **Asset Register**, verify seeded assets (`sampriti.live`, `demo-[REDACTED_PROJECT_IDENTIFIER]`) distinguish Portal Super Admin from Firebase IAM / Git / Registrar ownership, and confirm entering an API key pattern (`AIza...`) or secret is rejected cleanly.
- Click **Handbook Guide** in the top Studio header from any section and confirm the 17-topic searchable **Admin Handbook** opens to the relevant topic with accurate system limitation callouts.

---

## Phase 5C Verification — Multi-Team Projects Workspace & Winter Edition Newsletter (`/projects`)

### 1. Project Directory, Blueprint Launch & Synthetic Winter Edition Newsletter
- Sign in to the isolated emulator as Assistant Secretary (`Super Admin`, designation `Assistant Secretary`, authority `Super Admin`) or Secretary (`secretary`) and click **Projects** (`/projects`) in the main portal sidebar.
- Confirm the seeded **Winter Edition Newsletter 2026** (`proj_winter_newsletter_2026`, `Active`) appears with four configured teams: **Submission Collection**, **Editorial**, **Newsletter Design**, and **Photography and Media**.
- Test launching a new project from the **Newsletter Edition Blueprint** (`newsletter_edition`) and creating a standalone custom project, confirming coordinators, multi-team allocations, milestones, and parallel/sequential linked tasks initialize cleanly without modifying standalone tasks (`/tasks`).

### 2. Nine-Tab Project Workspace & Progress Calculations
- Open **Winter Edition Newsletter 2026** (`/projects/proj_winter_newsletter_2026`) and verify all 9 tabs render cleanly on desktop and mobile widths:
  1. **Overview** (overall progress bar computed from completed required tasks, team-wise breakdown, upcoming/overdue milestones, pending review counts).
  2. **Teams & Members** (coordinator list, 4 team rosters, team leader designations, member counts).
  3. **Tasks & Subtasks** (expandable subtask checklist toggling, assignee-scoped completion, optional vs required task indicator).
  4. **Kanban Board** (accessible move-stage controls wired to the task's immutable workflow template transitions rather than bypassing stage guards).
  5. **Timeline & Milestones** (chronological milestones, due-date indicators, milestone status updates).
  6. **Submissions & Reviews** (pending approval queue, submission review & revision actions scoped to authorized coordinators/reviewers/leaders).
  7. **Discussions & Updates** (updates feed with explicit visibility selector: `All project participants` vs `Coordinators & team leaders only`).
  8. **Contributions & Credits** (member contribution ledger linked to project credit awards without duplicate payouts).
  9. **Project Settings** (lifecycle status changes across `Draft`, `Planned`, `Active`, `On Hold`, `Under Final Review`, `Completed`, `Archived`, duplication, template saving, and final approval/archival).

### 3. Dependencies, Scoped Authorization, Visibility Isolation & Archival
- Attempt to submit or advance the sequential compilation task (`task_winter_compile`) while prerequisite tasks (`task_winter_proofing`, `task_winter_template`, `task_winter_photos`) remain incomplete; verify the prerequisite lock blocks submission both in the UI and for primary prerequisite `#0` in Firestore Security Rules.
- Attempt to add a self-dependency or circular dependency (`A -> B -> A`) and verify `validateTaskDependencies` rejects it with a clear explanation.
- Post a coordinator-and-leader-only update (`coordinators_and_leaders`) and verify an ordinary team member cannot read that update either in the UI or via direct Firestore query (`where('visibility', '==', 'all_participants')` enforcement).
- Verify an ordinary member or unrelated team leader cannot move another team's task, approve submissions without reviewer/coordinator scope, or finalize/archive the project.
- Duplicate **Winter Edition Newsletter 2026** and confirm structure/teams/tasks copy cleanly with zero copied historical submissions, participant identities, or awarded credits.
- Archive a test project (`Archived`) and confirm subsequent task updates, subtask edits, milestone edits, and submissions are rejected cleanly without rewriting historical credit transactions.

---

## Phase 5D.1 Verification — Personalized Daily Workspace, My Work (`/my-work`) & Review Inbox (`/reviews`)

### 1. Personalized Daily Workspace (`/`) & No-Code Dashboard Configuration
- Sign in as any active account (`Super Admin / Assistant Secretary`, `Secretary`, `Project Coordinator`, `Team Leader`, `Task-Specific Reviewer`, `Custom Role Reviewer`, `Ordinary Member`) and verify `/` opens **My Daily Workspace** by default while preserving **Society Overview & Analytics** as a clean tab.
- Confirm the **Personalized Welcome** displays time-appropriate greeting (in configured timezone, default `Asia/Kolkata`), display name, separated Institutional Designation vs System Authority badge, active Academic Session, and attention summary.
- Confirm **My Day** never duplicates a single task across multiple buckets (e.g., an overdue + revision-requested task appears once under highest-priority Overdue), and **Personal Statistics** shows accurate current-session vs lifetime credits separately.
- Under **Admin Studio -> Branding & Navigation -> Dashboard & Member Workspace Layout**, customize welcome copy, timezone, section order/visibility, and upcoming deadline window; publish and confirm live Dashboard updates without redeployment.

### 2. Dedicated My Work Workspace (`/my-work`) & Workflow-Enforced Kanban
- Navigate to `/my-work` across Ordinary Member, Team Leader, and Coordinator accounts; verify all 8 views (`All My Work`, `To Do`, `In Progress`, `Awaiting Review`, `Revision Requested`, `Approved / Completed`, `Blocked`, `Overdue`) and filters (`Project`, `Event`, `Team`, `Priority`, `Deadline`, `Workflow Stage`, `Academic Session`).
- Verify deadline rules cleanly: approved tasks show completion timing rather than Overdue; submitted/under-review tasks show Pending Review; prerequisite-blocked tasks show Waiting Prerequisite rather than Overdue; assigned past-due tasks show `Overdue by X Days`.
- Toggle between **Comfortable List** and **Personal Kanban** and verify moving an item to `Awaiting Review` opens the mandatory submission checklist/modal, while dragging directly to `Approved / Closed` or out of archived sessions is rejected.
- Verify standalone non-project tasks (`task_standalone_new`, `task_standalone_approved`) and optional project tasks (`task_winter_optional`) behave cleanly alongside Winter Edition Newsletter assignments.

### 3. Scoped Review Inbox (`/reviews`) & 9-Account Governance Boundaries
- Sign in as **Ordinary Member** (`ordinary.demo@sampriti.local`), **Team Leader** (`member.demo@sampriti.local`), and **Project Coordinator** (`coordinator.demo@sampriti.local`) WITHOUT review permissions: verify `/reviews` is hidden from sidebar navigation and returns `AccessDeniedScreen` on direct navigation, and Firestore Rules reject direct SDK approval attempts.
- Sign in as **Task-Specific Reviewer** (`scoped_reviewer.demo@sampriti.local`, `role: 'member'`, no `submissions.review`): verify `/reviews` appears with ONLY tasks naming them in `reviewerUids`, showing `Newly Submitted`, `Resubmitted After Revision`, `Revision Follow-ups`, and `Escalated (3d+)` queues, while excluding unrelated tasks and self-authored submissions.
- Sign in as **Custom Role Reviewer** (`reviewer.demo@sampriti.local`, `proofreading_lead` granting `submissions.review`), **Secretary**, and **Assistant Secretary (Super Admin)**: verify authorized scope, reviewer notes enforcement for revisions/rejections, and single-payout credit awards without duplicates.
- Sign in as **Suspended Account** (`suspended.demo@sampriti.local`) and **Pending Applicant** (`applicant.demo@sampriti.local`): confirm portal access remains gated off cleanly.

### Phase 5D.1 Automated vs. Manual Browser Acceptance Status
- **Automated Verification Executed:** `tsc --noEmit` (`0` errors), Vite production build (`dist/`), Cloud Functions build (`functions/lib/`), `46/46` Vitest unit tests (`businessLogic.test.ts`, `stage26Continuity.test.ts`, `authSync.test.ts`), `39/39` isolated Firebase Emulator rules tests (`29` Firestore + `10` Storage), live Vite dev route HTTP `200` checks (`/`, `/my-work`, `/reviews`), and live SDK authentication & Firestore rule enforcement across all `9/9` synthetic emulator accounts (`superadmin.demo`, `secretary.demo`, `coordinator.demo`, `member.demo`, `scoped_reviewer.demo`, `reviewer.demo`, `ordinary.demo`, `suspended.demo`, `applicant.demo`).
- **Manual Browser UI Inspection Remaining (`DevToolsActivePort` Unavailable):** Automated Chrome DevTools DOM clicks could not run because Chrome remote debugging (`DevToolsActivePort`) was unavailable on the workstation; inspect `http://127.0.0.1:5173/`, `http://127.0.0.1:5173/my-work`, and `http://127.0.0.1:5173/reviews` directly in your browser before deployment approval.

---

## Phase 5D.2A Verification — Notification Centre, `@Mentions`, Acknowledgements & Scoped Visibility

### 1. Granular Task Visibility (`tasks.view_all` vs. `submissions.review`)
- Inspect **Admin Studio -> Members & Governance -> Custom Roles & Permissions Matrix** (`RolePermissionDesigner.tsx`) and confirm `Read All Society Tasks` (`tasks.view_all`) appears separately from `Review & Approve Submissions` (`submissions.review`), `Manage Tasks`, `Projects`, and `Award Credits`, with an accurate Effective Access Preview explaining least-privilege reviewer scope.
- Sign in as **Custom Role Reviewer** (`reviewer.demo@sampriti.local`, holding `proofreading_lead` with `submissions.review: true` and `tasks.view_all: false`): confirm `/tasks` shows only assigned/led/coordinated/reviewed tasks rather than unrelated society tasks (`task_standalone_approved` hidden).

### 2. Header Notification Bell Dropdown & Notification Centre (`/notifications`)
- Click the top-right **Notification Bell** (`PortalShell.tsx`): confirm accurate unread badge (`99+` cap), priority badges, direct deep links (`/projects/:id`, `/reviews`, `/announcements`, `/my-work`, `/admin`), `Mark all read`, Escape/click-outside dismissal, and clean reset upon account switching.
- Open **Notifications** (`/notifications`): test all 10 category tabs (`All Notifications`, `Unread`, `Tasks`, `Projects`, `Reviews`, `Announcements`, `Events`, `Mentions`, `Credits`, `Administration`) plus `Archived`, priority/date/search filters, chronological buckets (`Today`, `Yesterday`, `Earlier This Week`, `Earlier This Month`, `Older`), `Mark Read`, `Mark Unread`, `Archive`, `Restore`, pagination (`Load More`), and Spark 3-tier delivery transparency banner.

### 3. `@Mentions` inside Project Discussions (`project_updates`)
- Open **Winter Edition Newsletter 2026–2027** -> **7. Discussions** as **Project Coordinator** (`coordinator.demo@sampriti.local`).
- Switch Visibility to `Coordinators & Team Leaders` and type `@`: confirm autocomplete strictly excludes ordinary project members (`N. Nayak`) while offering eligible coordinators and team leaders (`S. Dash`) with keyboard `ArrowUp`/`ArrowDown`/`Enter`/`Escape` selection.
- Post `@S. Dash` and confirm highlighted pill rendering, `@mention` notification delivery to `member.demo`, and zero duplicate notifications when editing a comment without adding new `@mentions`.

### 4. Audience-Scoped Announcements & Versioned Acknowledgements (`/announcements`)
- Sign in as **Member / Team Leader** (`member.demo@sampriti.local`): confirm `staff_only` notices (`Staff Governance Reminder`) are absent with zero Firestore permission errors, verify opening `/announcements` never auto-acknowledges `demo_ann_ack_winter`, click **Acknowledge Notice**, and reload to confirm persisted `Acknowledged (v1)` status.
- Sign in as **Super Admin** (`superadmin.demo@sampriti.local`): inspect `Receipts` compliance breakdown (Audience, Acknowledged, Pending, Completion %) and export formula-safe CSV; optionally test Material Revision (`bumpRevision`) to increment `announcementVersion` to `v2` while preserving `v1` receipts.

### 5. Personal Notification Preferences & Scoped Activity Feed
- Open **My Profile -> Personal Notification Preferences**: toggle off optional category (`Events & Competitions`), save, reload to confirm persisted opt-out, and verify mandatory security/governance, revision, escalation, and required-acknowledgement notifications remain locked enabled.
- Inspect Dashboard **Recent Activity Feed** and Project Overview **Project Recent Activity** across `ordinary.demo` and `coordinator.demo` to confirm coordinators-only handoff notes, third-party credit entries, and `audit_logs` remain strictly isolated.

---

## Phase 5D.2B Verification — Unified Calendar & Scheduling Engine

### 1. Hardened Notification Route Validation & Navigation Safety
- Confirm `sanitizeInternalRoute` and Firestore `validInternalActionRoute` reject `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `/tasks/../admin`, and encoded traversal paths while permitting valid internal portal routes such as `/calendar?date=2026-12-20`.

### 2. Dedicated Calendar Module (`/calendar`), Layouts & Scopes
- Open `/calendar` from the sidebar and verify **Month**, **Week**, **Day**, and **Agenda** layouts, **Today** / **Prev** / **Next**, date jump picker, search, Sunday/Monday first-day-of-week toggle, and reload persistence of personal preferences (`workspacePrefs`).
- Verify all 5 scopes: `My Calendar`, `Society Calendar`, `Project Calendar`, `Team Calendar`, and restricted `Leadership Calendar` (absent for ordinary members without leadership/coordinator/manager permissions), plus project, category, priority, session, completed, and cancelled filters.

### 3. Automatic Derivation, Custom Schedules, Recurrence & Conflict Advisories
- Verify live duplicate-free derivation from authorized tasks, project starts/targets, project milestones, events/registration windows/rounds/judging, publications, announcement acknowledgement deadlines, academic sessions, and academic policies.
- Create/edit custom society/project schedules (`calendar_events`), test bounded recurring series (`daily`, `weekly`, `monthly`, `yearly`), cancel or modify a single occurrence (`this_occurrence`) vs `this_and_future` / `entire_series`, and verify advisory warnings for overlapping venues (`SJMCH Auditorium, Puri`) and active academic policy windows (`2nd Prof Internal Assessments`).

### 4. Owner-Only Personal Reminders (`personal_reminders`) & `.ics` Snapshot Export
- Create, complete, snooze, and reload-verify a Private Personal Reminder as `member.demo`; confirm `superadmin.demo`, `secretary.demo`, `coordinator.demo`, `scoped_reviewer.demo`, `reviewer.demo`, and `ordinary.demo` cannot read or query another user's private reminders in the UI or via direct Firestore SDK requests.
- Trigger **Add to Calendar (.ics)** (`My Calendar`, `Authorized Society Calendar`, `Filtered`, `Single`) and confirm RFC 5545 `.ics` download with static point-in-time snapshot disclosure.

### 5. Admin Studio `Calendar & Scheduling` & Dashboard `Upcoming Schedule`
- Open **Admin Studio -> Calendar & Scheduling** (`/admin/calendar`), modify defaults/locations/categories/academic policies, save draft, and publish cleanly.
- Confirm `/` Dashboard displays **Upcoming Schedule (Next 7 Days)** without duplicating task deadline cards already shown in **My Day**.

---

## Phase 5D.2C Verification — Meeting Management, Attendance, Rooms & Institutional Records

### 1. Meeting Directory (`/meetings`), Proposals & Non-Self-Approval
- Sign in as **Member / Team Leader** (`member.demo@sampriti.local`), submit a meeting proposal under `/meetings`, and verify **Approve & Schedule** is unavailable for self-approval (and rejected by `firestore.rules`).
- Sign in as **Super Admin** (`superadmin.demo@sampriti.local`) or **Secretary** (`secretary.demo@sampriti.local`), approve or request changes on the proposal, test rescheduling/cancellation history, and confirm `SMP/2026-27/MTG/NNN` reference numbers.

### 2. Journal Society Room Reservation & Usage Register
- Attempt to schedule a meeting in **Journal Society Room** overlapping `mtg_room_reserved`: confirm the room slot conflict warning blocks double-booking and `room_bookings/{roomId}__{slotKey}` prevents concurrent overlap transactionally.
- Inspect **4. Room & Register** and verify the notice that the digital register supplements the physical Library Register and does not constitute official college administration authorization.

### 3. Attendance, Temporary QR Check-In & Per-Meeting Attendance Credits
- Open attendance on `mtg_winter_editorial`, generate/rotate a temporary opaque QR challenge, submit a QR check-in (lands in `pending_verification`), verify as organizer, and finalize attendance.
- On `mtg_attendance_credits`, confirm attendance credits are disabled by default for normal meetings, preview eligible awards (blocking self-award and unverified check-ins), and release credits atomically into `credit_transactions` + `members.stats`.

### 4. Configurable Minutes Approval, Resolutions, Action Items & Official Documents
- On `mtg_awaiting_minutes`, complete joint approval (`Super Admin` + `Secretary` distinct-person slots) into immutable `meeting_minutes_versions` (`finalized`), and verify historical minutes require an authorized amendment reason (`v2`).
- Record a resolution, convert an action item into a workflow task (**Convert to Task** with duplicate prevention), verify Calendar & Notification integration, and export A4 PDFs + formula-safe CSVs (`8. Official Documents`).
- Open **Admin Studio -> Meetings & Rooms** (`/admin/meetings`) and verify no-code configuration of categories, room registry, QR window, and Minutes approval defaults.

### Phase 5D.2C.1 local release gate

- [x] Run all 32 cases using the [local browser acceptance guide](./BROWSER_ACCEPTANCE_GUIDE.md): nine fresh account contexts per viewport, zero unexpected browser errors, desktop mutations and mobile persistence.
- [x] Verify the Secretary-to-ordinary account switch on the same page: the executive meeting entry disappears and ordinary meeting access remains; official exports stay denied to the ordinary account.
- [x] Run typecheck, both builds, unit tests and the Firestore/Storage emulator rules suite against the same implementation revision.
- [x] Record the [hardening findings and limits](./PHASE_5D_2C_1_SECURITY_HARDENING_REPORT.md). Emulator results do not establish deployed indexes, production OAuth, physical-device behavior, load capacity or full backup recoverability.

### Phase 5D.2C.2 Reliability, Scalability & Institutional Recovery

- [x] Multi-project query chunking (`buildProjectMeetingChunks`) verified for 1, 3, 5, 10, 25, and 50 projects in unit tests and 10 live projects in Firestore Emulator rules tests.
- [x] Atomic room rescheduling preserves original confirmed reservations on conflict and cleans up legacy `room_bookings` records inside the same transaction.
- [x] Large-scale attendance credit release decouples single-document `meetings` metadata updates, tracks live progress (`totalEligible`, `processedCount`, `alreadyProcessedCount`, `failedCount`, `remainingCount`), supports idempotent retry, and is verified at 250 recipients in the Firestore Emulator.
- [x] Minutes Editor provides debounced autosave, `beforeunload` unsaved-changes guard, session-scoped draft recovery across reload, and non-destructive Concurrent Editor Conflict resolution.
- [x] Backup Centre covers 13 categories (`projects_planning`, `meetings_governance`, `calendar_communications` added) while excluding `meeting_qr_challenges`, `personal_reminders`, and `meeting_rsvps.absenceReason`.
- [x] Cursor-based pagination and overflow indicators (`Load More`) verified over 260 attendance records, with complete export fetches independent of visible page size.

### Phase 5D.3A Leadership Dashboard & Operational Intelligence

- [x] Added granular `leadership.view` permission (independent of `tasks.view_all`), `/leadership` route, and sidebar link (`Leadership Intel`).
- [x] Verified pagination-honest KPI badges (`partial`, `scoped`, `complete`), 6-state authoritative meeting attendance funnel (`Invited`, `RSVP Confirmed`, `Verified Present`, `Late`, `Excused`, `Absent`), and formula-safe summary CSV export.
- [x] Verified zero extra Firestore writes / zero extra background listeners on initial login and preserved the 13-category backup architecture.
- [x] Verified 152/152 automated tests (`56` unit, `44` Firestore rules, `10` Storage rules, `42` Playwright browser tests).

### Phase 5D.3A.1 Leadership Completeness Audit & Operational Refinement

- [x] Scoped leadership access verified (`society_wide`, `project_coordinator`, `team_leader`, `none`) without granting society-wide KPIs or `tasks.view_all`.
- [x] Project Health Monitoring (7 states), Team & Member Workload (neutral indicators), Review Bottlenecks (avg/median turnaround + sample size `n`), deduplicated Attention Required Centre, Quick Actions & cooldown-protected Reminders, global period/project/team/member filters, and Admin Studio `/admin/leadership` config tab verified.

### Phase 5D.3B Contribution Portfolios, Claims & Institutional Reporting

- [x] `/contributions` portfolio, 14 customizable categories, PHI warning, validated HTTPS links, non-self-approval, advisory duplicate warnings, and revocation-with-reason verified.
- [x] `/reports` Central Report Centre (11 report types), joint approval slots, immutable `institutional_report_versions`, A4 PDF/CSV export, and `/admin/reports` Report Designer verified.
- [x] Backup Centre expanded to 14 categories (`contributions_reports`), stripping `reviewerInternalNote` and `evidenceLinks`.





