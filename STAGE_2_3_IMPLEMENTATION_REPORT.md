# Stage 2.3 Implementation Report — Dynamic Roles, Granular Permissions & Configurable Workflow Engine

**Project:** SAMPRITI Journal Society Management Portal (`union-management-system-e455e`)  
**Baseline Checkpoint:** Git commit `9c1120b` (tag `pre-stage-2-3`)  
**Scope:** Local Stage 2.3 implementation and isolated Firebase Emulator verification (no production deployment, no Blaze billing activation, no live IAM changes, no changes to `sampriti.live`).

---

## 1. Executive Summary

Stage 2.3 advances the **Permanent Project Objective** (`PROJECT_VISION.md` / `AGENTS.md`) by allowing future non-technical Secretaries and Super Admins to customize society operational roles, granular permissions, and task/editorial review workflows entirely from **Administration Studio** in the browser—without editing source code, running CLI commands, or rebuilding the application.

Both core modules are integrated directly with runtime Firestore documents and backed by **Firestore Security Rules** and **Firebase Storage Rules** on the Spark plan:
1. **Dynamic Roles & Granular Permissions (`role_definitions/{roleId}`):** Super Admins can create, rename, duplicate, preview, assign, and archive custom roles mapped to 8 allowlisted operational capabilities (`permissionCatalog.ts`).
2. **Configurable Workflow Engine (`workflow_templates/{templateId}` & `workflow_versions/{versionId}`):** Authorized staff can design workflow stages, transitions, submission requirements, and reviewer rules using a visual builder with graph validation, draft/publish versioning, 1-click rollback, and immutable per-task workflow snapshots.

---

## 2. Architecture Implemented

### Part A — Dynamic Roles & Granular Permissions
- **Categorized Permission Catalog ([permissionCatalog.ts](file:///d:/union/src/config/permissionCatalog.ts)):**
  - `Members & Governance`: `member_directory.manage`, `membership.approve`
  - `Events, Tasks & Credits`: `events.manage`, `tasks.manage`, `submissions.review`, `credits.award`
  - `Notices & Studio`: `announcements.manage`, `config.edit_draft`
  - `RESERVED_FUTURE_PERMISSIONS`: `website.manage_reserved` (target Stage 2.4; kept non-functional in UI and explicitly blocked in `firestore.rules`).
- **Role Definition Lifecycle ([RolePermissionDesigner.tsx](file:///d:/union/src/components/admin/RolePermissionDesigner.tsx), [roles.repo.ts](file:///d:/union/src/services/db/roles.repo.ts)):**
  - Located under **Admin Studio → Members & Governance → Custom Roles & Permissions Matrix** (`/admin/members`).
  - Supports create, edit, duplicate, **Access Preview** (rendered granted vs. restricted capabilities before saving/assigning), member assignment (with optional designation sync), and archival.
  - Archiving a custom role atomically marks `role_definitions/{roleId}.status = 'archived'` and clears `customRoleId`, `customRoleName`, and `customRoleBadgeColor` from assigned member documents, immediately revoking delegated access in both UI and rules.
- **Permission-Scoped Subscriptions & Guards ([PortalDataContext.tsx](file:///d:/union/src/contexts/PortalDataContext.tsx), [App.tsx](file:///d:/union/src/App.tsx), [PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx)):**
  - Effective permissions are derived reactively from active `members/{uid}` + active `role_definitions/{customRoleId}`.
  - Task and submission listeners (`subscribeTasks`, `subscribeTaskSubmissions` in [tasks.repo.ts](file:///d:/union/src/services/db/tasks.repo.ts)) scope queries dynamically by `tasks.manage` / `submissions.review` so delegated reviewers only subscribe to what Firestore Rules allow.
  - `config.edit_draft` grants entry to non-privileged draft editing inside **Admin Studio** while locking security/governance tabs (`super_admin` / custodian only).

### Part B — Configurable Workflow Engine
- **Graph Model & Validation ([defaultWorkflows.ts](file:///d:/union/src/config/defaultWorkflows.ts)):**
  - `validateWorkflowDefinition` rejects missing start (`kind: 'start'`) stages, unreachable completion (`kind: 'approved'`) stages, non-terminal dead ends, broken transition endpoints, or non-declarative script payloads before draft save or publish.
  - Strictly declarative JSON data; zero arbitrary JavaScript expressions or unsanitized HTML (`AGENTS.md`).
- **6 Built-In Society Presets (`BUILTIN_WORKFLOW_TEMPLATES`):**
  1. `general_task` — **General Task Assignment**
  2. `journal_article` — **Journal Article Publication**
  3. `creative_writing` — **Creative Writing**
  4. `photography` — **Photography**
  5. `research_activity` — **Research Activities**
  6. `editorial_review` — **Editorial Review**
- **Visual Builder & Version Lifecycle ([WorkflowDesignerTab.tsx](file:///d:/union/src/components/admin/WorkflowDesignerTab.tsx), [workflows.repo.ts](file:///d:/union/src/services/db/workflows.repo.ts)):**
  - Located under **Admin Studio → Workflows & Credits → Workflow Template Designer** (`/admin/policy`).
  - Supports stage creation, rename, kind assignment, and reordering; transition labeling, actor rules (`assignee` vs. `reviewer`), and note requirements; per-stage reviewer tier & custom role targeting (`reviewerCustomRoleIds`); submission checklist prompts, minimum summary lengths, attachment requirements & MIME categories (`pdf`, `doc`, `image`, `text`); and live **Flow Preview**.
  - Versioned Draft → Publish (writes append-only `workflow_versions/{templateId}_vNNNN`) → **1-Click Rollback** to any previous published snapshot.

### Part C — Task Integration & Immutable Workflow Snapshots
- **Task Binding & Immutability ([TasksPage.tsx](file:///d:/union/src/pages/TasksPage.tsx), [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts)):**
  - Creating a task selects a published workflow template and pins `workflowTemplateId`, `workflowVersionId`, `workflowVersionNumber`, and a frozen `workflowSnapshot`.
  - Editing an existing task locks its bound `workflowVersionId` / `workflowSnapshot`; publishing a new workflow version never alters historical tasks or completed submissions.
- **Submission & Review Isolation:**
  - `submitTaskWork` validates required summary length, checklist confirmation, external link, attachment requirements, and allowed attachment extensions/MIME types defined in the task's pinned snapshot.
  - `reviewTaskSubmission` checks `canUserReviewStage`, enforces peer-review isolation (blocking self-approval even for staff/delegated reviewers), prevents re-crediting already-approved submissions, and records deterministic `task_${taskId}_${memberUid}` credit ledger transactions.
- **Historical & Archived Session Preservation:**
  - Tasks, events, announcements, and submissions linked to an `archived` academic session (`sessionNotArchived`) cannot be created, updated, deleted, or re-scored in `firestore.rules`.

---

## 3. Security Rules & Spark-Plan Honest Boundaries

### Enforced Directly in `firestore.rules` & `storage.rules` (Verified on Emulator)
1. **Stale Claim Rejection + Active Role Lookup:** `hasPermission(perm)` checks `members/{uid}.status == 'active'` AND `role_definitions/{customRoleId}.status == 'active'` directly in Firestore (and cross-service `firestore.get` in Storage). Removing/suspending a member or archiving a custom role revokes permissions immediately on the next request without waiting for token refresh.
2. **Escalation Ceiling:** `role_definitions` writes are restricted exclusively to verified active `super_admin` callers and forbid granting `website.manage_reserved`. Super Admin governance (`config_published`, `workflow_templates` publish/archive, `academic_sessions`, `system_settings/succession`) cannot be delegated to custom roles.
3. **Immutable Workflow History & Task Pinning:** `workflow_versions` cannot be updated or deleted (`allow update, delete: if false`). Once `workflowVersionId != null` on a task, updating `workflowVersionId`, `workflowTemplateId`, `workflowVersionNumber`, or `workflowSnapshot` is rejected in `firestore.rules`.
4. **Self-Approval Ban & Deterministic Credit Ledger:** Reviewers cannot approve their own `task_submissions` (`resource.data.memberUid != request.auth.uid`) or modify their own `assigneeStates` credit state on `tasks`. `credit_transactions` for `task_reward` require deterministic ID `task_${taskId}_${memberUid}` inside configured `secretaryCreditCap()`.
5. **Archived Session Lock:** `sessionNotArchived(sessionId)` blocks writes to archived-session `tasks`, `task_submissions`, `events`, and `announcements`.
6. **Storage Rule Coverage:** Delegated custom role permissions (`events.manage`, `tasks.manage`, `submissions.review`, `config.edit_draft`) apply to `/events/*`, `/tasks/*`, `/task_submissions/*`, and `/branding/*` in [storage.rules](file:///d:/union/storage.rules).

### Spark-Plan Boundary (Trusted Backend Note)
Because `union-management-system-e455e` runs on the **Firebase Spark Plan** (no deployed Cloud Functions):
- Complex multi-element array inspections within a workflow's `workflowSnapshot` (such as verifying dynamic per-stage `reviewerCustomRoleIds` list membership, per-workflow `minSummaryLength`, `checklistPrompt`, and dynamic MIME allowlists) are validated in the application service layer ([sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts)) and UI ([TasksPage.tsx](file:///d:/union/src/pages/TasksPage.tsx)).
- When Stage 3 or future Blaze upgrade is approved by the Society, equivalent server-side Cloud Function validators in [functions/src/index.ts](file:///d:/union/functions/src/index.ts) can enforce dynamic stage-by-stage state machines via Admin SDK without changing the Firestore schema.

---

## 4. Files Modified & Created

### New Files
- [src/config/permissionCatalog.ts](file:///d:/union/src/config/permissionCatalog.ts)
- [src/config/defaultWorkflows.ts](file:///d:/union/src/config/defaultWorkflows.ts)
- [src/services/db/roles.repo.ts](file:///d:/union/src/services/db/roles.repo.ts)
- [src/services/db/workflows.repo.ts](file:///d:/union/src/services/db/workflows.repo.ts)
- [src/components/admin/RolePermissionDesigner.tsx](file:///d:/union/src/components/admin/RolePermissionDesigner.tsx)
- [src/components/admin/WorkflowDesignerTab.tsx](file:///d:/union/src/components/admin/WorkflowDesignerTab.tsx)
- [STAGE_2_3_IMPLEMENTATION_REPORT.md](file:///d:/union/STAGE_2_3_IMPLEMENTATION_REPORT.md)

### Modified Files
- Security & Indexes: [firestore.rules](file:///d:/union/firestore.rules), [storage.rules](file:///d:/union/storage.rules), [firestore.indexes.json](file:///d:/union/firestore.indexes.json)
- Types, Repositories & Contexts: [src/types/domain.ts](file:///d:/union/src/types/domain.ts), [src/services/db/collections.ts](file:///d:/union/src/services/db/collections.ts), [src/services/db/members.repo.ts](file:///d:/union/src/services/db/members.repo.ts), [src/services/db/tasks.repo.ts](file:///d:/union/src/services/db/tasks.repo.ts), [src/contexts/PortalDataContext.tsx](file:///d:/union/src/contexts/PortalDataContext.tsx), [src/utils/auditFormatter.ts](file:///d:/union/src/utils/auditFormatter.ts)
- Service Layer: [src/services/functions/sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts), [src/services/functions/backendApi.ts](file:///d:/union/src/services/functions/backendApi.ts)
- Routing, Navigation & Pages: [src/App.tsx](file:///d:/union/src/App.tsx), [src/components/layout/PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx), [src/components/ui/Badges.tsx](file:///d:/union/src/components/ui/Badges.tsx), [src/pages/AdminSettingsPage.tsx](file:///d:/union/src/pages/AdminSettingsPage.tsx), [src/pages/TasksPage.tsx](file:///d:/union/src/pages/TasksPage.tsx), [src/pages/MembersDirectoryPage.tsx](file:///d:/union/src/pages/MembersDirectoryPage.tsx), [src/pages/EventsPage.tsx](file:///d:/union/src/pages/EventsPage.tsx), [src/pages/AnnouncementsPage.tsx](file:///d:/union/src/pages/AnnouncementsPage.tsx), [src/pages/PerformanceCreditsPage.tsx](file:///d:/union/src/pages/PerformanceCreditsPage.tsx)
- Demo Seed, Docs & Tests: [scripts/seed-emulator-demo.mjs](file:///d:/union/scripts/seed-emulator-demo.mjs), [ACCEPTANCE_TESTING_CHECKLIST.md](file:///d:/union/ACCEPTANCE_TESTING_CHECKLIST.md), [PHASE_2_CONFIGURATION_ENGINE_PLAN.md](file:///d:/union/PHASE_2_CONFIGURATION_ENGINE_PLAN.md), [tests/unit/businessLogic.test.ts](file:///d:/union/tests/unit/businessLogic.test.ts), [tests/rules/firestore.rules.test.ts](file:///d:/union/tests/rules/firestore.rules.test.ts), [tests/rules/storage.rules.test.ts](file:///d:/union/tests/rules/storage.rules.test.ts)

---

## 5. Verification Results (Observed After Final Code & Rules Edits)

| Verification Command | Outcome | Exact Coverage Observed |
| :--- | :--- | :--- |
| `npm run typecheck` | Passed (exit `0`) | Full frontend + test TypeScript check (`tsc --noEmit`) |
| `npm run test:unit` | Passed (`19/19`) | [businessLogic.test.ts](file:///d:/union/tests/unit/businessLogic.test.ts) — includes custom permission preview/resolution and workflow graph validator + stage resolution checks |
| `npm run build` | Passed (exit `0`) | `tsc -b && vite build` — 2,089 modules bundled cleanly |
| `npm --prefix functions run build` | Passed (exit `0`) | Cloud Functions TypeScript compilation (`tsc`) |
| `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` | Passed (`23/23`) | `16` tests in [firestore.rules.test.ts](file:///d:/union/tests/rules/firestore.rules.test.ts) + `7` tests in [storage.rules.test.ts](file:///d:/union/tests/rules/storage.rules.test.ts) covering stale claim rejection, bootstrap lock, custody protection, two-step succession, Stage 2.1 config versions, Stage 2.2 sessions, Stage 2.3 `role_definitions` permission checks + instant archival revocation, and Stage 2.3 immutable `workflow_versions` / task workflow snapshot lock / self-approval ban / archived-session lock |
| Local Emulator Seed & Vite Dev Server | Running | `demo-sampriti-local-test` seeded via [seed-emulator-demo.mjs](file:///d:/union/scripts/seed-emulator-demo.mjs); Vite dev server responding HTTP `200` at `http://127.0.0.1:5173/` |

---

## 6. Migration & Rollback Safety

- **Backward Compatibility:** Existing tasks created before Stage 2.3 (without `workflowVersionId` / `workflowSnapshot`) continue using the standard built-in status lifecycle cleanly. Members without `customRoleId` retain their standard base role permissions (`super_admin`, `secretary`, `member`).
- **Firestore Index Readiness:** Publishing/querying version history in `workflow_versions` requires the added composite index `(templateId ASC, versionNumber DESC)` defined in [firestore.indexes.json](file:///d:/union/firestore.indexes.json) when eventually deployed.
- **Safe Code Rollback:** The complete Stage 2.2 baseline is preserved in Git at commit `9c1120b` (`git tag pre-stage-2-3`). Any workflow template update can also be rolled back individually in 1 click inside **Admin Studio → Workflows & Credits → Workflow Template Designer**.
