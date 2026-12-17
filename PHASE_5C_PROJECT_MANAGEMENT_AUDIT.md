# Phase 5C — Project Management & Operational Workflow Audit

**Audit Date:** 2026-12-17  
**Preserved Checkpoint:** `dd386d7` *(Production `union-management-system-e455e`, Live Hosting release `1796922124734000`, Spark billing `false`, DNS, IAM, and `sampriti.live` completely untouched; zero source code or rules modified)*  
**Governance Context:** Assistant Secretary holds **Super Admin** authority (`role: 'super_admin'`); **Secretary** holds separate configurable operational authority (`role: 'secretary'` + delegated custom roles); custom designations remain decoupled from system authority.  
**Benchmark Scenario:** **Winter Edition Newsletter** involving four coordinated teams:
1. **Submission Collection Team**
2. **Editorial Team**
3. **Newsletter Design Team**
4. **Photography and Media Team**

---

## 1. Executive Summary

SAMPRITI currently has a **mature single-task, team-roster, and workflow-stage engine** (`teams`, `tasks`, `workflow_templates`, `workflow_versions`, `task_submissions`, `credit_transactions`, and CMS `publications`), backed by strict rule-enforced authorization in [firestore.rules](file:///d:/union/firestore.rules). However, it lacks a **multi-team parent Project orchestration layer**.

Attempting to run the **Winter Edition Newsletter** today requires creating disconnected individual tasks (optionally tied loosely to a calendar `events/{id}` document via `tasks[].eventId`) and coordinating cross-team handoffs manually outside the portal.

- **Implemented Foundations:** Per-task workflows (`workflow_versions`), sequential/revision stage validation, immutable reviewer/task-leader rules, individual progress states (`assigneeStates`), submission/revision histories, atomic credit ledger (`credit_transactions`), and CMS publication records (`publications` with category `'newsletter'`).
- **Partially Implemented:** Multi-team linkage (only one `teamId` per task; no multi-team project wrapper), Project Coordinator vs Team Leader distinction (`leaderUid` exists per task/team, no cross-team coordinator role), and completion/archival (individual tasks lock; year-end `academic_sessions` archives everything globally, but no single-project lock).
- **Missing Capabilities:** Parent `projects` entity, milestones & subtask hierarchies, cross-task blocking dependencies (e.g., *Editorial* blocked on *Submission Collection*, *Newsletter Design* blocked on *Editorial + Photography*), project-wide dashboard, project-scoped discussion feed, and reusable multi-team project blueprints.

---

## 2. Winter Edition Newsletter Walkthrough (Current Friction vs Target State)

| Newsletter Phase | Participating Team(s) | Today's Portal Behaviour (Observed) | Friction / Gap Identified |
| :--- | :--- | :--- | :--- |
| **Setup & Ownership** | All 4 teams | Must either overload one `SocietyEvent` (intended for calendar events/competitions) as an `eventId` folder or create 4 unrelated `SocietyTask` records. | Calendar `Events & Activities` list becomes cluttered; no `objective`, cross-team target deadline, or project-scoped Coordinator. |
| **Intake (Parallel Track A1)** | **Submission Collection Team** | `TasksPage` can assign one task to the team with a custom workflow & `leaderUid`; team leader can update brief & view team submissions. | Cannot aggregate sub-deliverables (call-for-entries circular, faculty columns, student articles) as tracked subtasks under Milestone 1. |
| **Visuals (Parallel Track A2)** | **Photography and Media Team** | Separate `Photography` workflow task runs concurrently with independent attachments/links review. *(Note: binary Firebase Storage uploads disabled on Spark production fallback to reference links.)* | No unified project readiness signal showing Photography assets cleared alongside articles before Design starts. |
| **Screening (Sequential Track B)** | **Editorial Team** | Separate `Editorial Review` / `Journal Article` workflow task; supports task-specific `reviewerUids` isolation & revision loops. | Cannot enforce dependency waiting on Submission Collection approval; reviewers can be manually assigned per task, not via project role templates. |
| **Layout & Release (Track C)** | **Newsletter Design Team** | Must wait for informal off-portal confirmation before executing layout task; final PDF/edition is created manually later in CMS `publications` (`category: 'newsletter'`). | Zero dependency gate (`dependsOnTaskIds`), zero linked release milestone to CMS Newsletter draft, and no single-project archival sign-off. |

---

## 3. Detailed 13-Point Capability Matrix

| # | Capability Audited | Status | Codebase Evidence (Verified) | Detailed Gap & Winter Edition Assessment |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **Parent projects with objectives and deadlines** | **Missing** | [collections.ts](file:///d:/union/src/services/db/collections.ts) has no `projects` collection; [SocietyTask](file:///d:/union/src/types/domain.ts#L380-L411) only links optionally via `eventId` and holds a single `deadline`. | No dedicated entity stores project title, editorial objective, launch deadline, target CMS publication ID, or overall status (`planning`, `active`, `completed`, `archived`). |
| **2** | **Multiple teams under one project** | **Partial** | [SocietyTeam](file:///d:/union/src/types/domain.ts#L369-L378) stores reusable team rosters; [TasksPage.tsx](file:///d:/union/src/pages/TasksPage.tsx) binds one `teamId`/`teamName` per task. | All 4 teams can exist in `teams/{id}` and receive separate tasks sharing an `eventId`, but nothing binds those 4 teams together as structured workstreams inside a single Project workspace. |
| **3** | **Project coordinators and team leaders** | **Partial** | Task & Team `leaderUid` rules enforced in [firestore.rules](file:///d:/union/firestore.rules) (`isTaskLeader`, `coordinateTaskAsLeader`, `teams` roster edit); governance tiers split `Super Admin` & `Secretary`. | **Team Leader (`leaderUid`) is strong**, but there is no **Project Coordinator** scope (`project.coordinatorUids[]`) allowing an appointed student editor/secretary to oversee all 4 teams of one newsletter without global `tasks.manage`. |
| **4** | **Milestones, subtasks and task dependencies** | **Missing** | [SocietyTask](file:///d:/union/src/types/domain.ts#L380-L411) is strictly single-level; zero `projectId`, `milestoneId`, `parentTaskId`, `checklistItems`, or `dependsOnTaskIds` fields exist. | Multi-step edition production cannot group deliverables into Milestones (e.g., *M1 Intake*, *M2 Editorial & Photography*, *M3 Layout & Proof*, *M4 Issue Sign-Off*) or mark tasks waiting on prerequisites. |
| **5** | **Sequential and parallel workflows** | **Partial** | [defaultWorkflows.ts](file:///d:/union/src/config/defaultWorkflows.ts) validates single-task stage DAGs (`start -> work -> submission -> review <-> revision -> approved/rejected`) with immutable `workflowSnapshot` & `ruleIndex`. | Intra-task stage flows and concurrent independent tasks work cleanly, **but cross-task sequential gates** (e.g., Design blocked until Collection + Photography milestones complete) do not exist. |
| **6** | **Individual and team progress tracking** | **Partial** | [TasksPage.tsx](file:///d:/union/src/pages/TasksPage.tsx) renders per-member badges (`assigneeStates[uid]`, stage label, overdue check via `isTaskOverdueForMember`). | Tracks each member within one task cleanly, **but lacks team-level % completion and multi-task rollups** (e.g., "Editorial Team: 4/6 articles approved (67%)"). |
| **7** | **Project-wide progress dashboard** | **Missing** | [DashboardOverviewPage.tsx](file:///d:/union/src/pages/DashboardOverviewPage.tsx) shows society-wide KPIs & `myTasks`; [EventsPage.tsx](file:///d:/union/src/pages/EventsPage.tsx#L321-L455) does not render a task progress cockpit either. | Coordinators, the Secretary, and the Assistant Secretary cannot open a single screen showing all 4 teams' status, blocked milestones, overdue deliverables, and ready-to-publish percentage. |
| **8** | **Submission review and revision history** | **Implemented** *(per-task)* | `task_submissions` + `assigneeStates[uid].history[]`, workflow `requireNotes`, checklists, external links, task-specific `reviewerUids`, and anti-self-approval (`memberUid != request.auth.uid`) enforced in [firestore.rules](file:///d:/union/firestore.rules#L360-L438). | Strong auditability and revision loops exist per task. Missing only a **unified project review feed** aggregating submissions across all 4 project teams (plus Spark note: file attachments use external URLs unless Storage billing is enabled). |
| **9** | **Project-specific discussions and updates** | **Missing** | [AnnouncementsPage.tsx](file:///d:/union/src/pages/AnnouncementsPage.tsx) publishes society-wide notices (`announcements.manage` write only, flat `eventId` tag, no replies/threads). | Team Leaders and members cannot post quick editorial questions, design feedback notes, or coordinator status updates inside a scoped newsletter thread without crowding global announcements. |
| **10** | **Individual contribution and credit tracking** | **Implemented** *(needs project tag)* | Immutable `credit_transactions` ledger (`task_reward`, `event_contribution`, caps via `secretaryCreditCap()`) synced atomically with `members/{uid}.stats` and session leaderboards. | Works reliably on Spark. Adding optional `projectId` / `milestoneId` on tasks & credit transactions allows generating per-project contributor certificates and edition credits cleanly. |
| **11** | **Final approval, completion and archival** | **Partial** | Tasks finalize individually; CMS [SocietyPublication](file:///d:/union/src/types/domain.ts#L1540-L1570) manages `'newsletter'` publishing; `academic_sessions` archives whole academic years globally. | Missing dedicated **Project Completion & Archive Lock** verifying all required milestones passed, optionally pre-filling a CMS `publications` draft, and freezing project records read-only mid-year. |
| **12** | **Reusable project templates** | **Missing** | `workflow_templates` and `event_templates` exist; no `project_templates` collection exists. | Setting up next term's *Spring Edition Newsletter* would require manually recreating the 4 teams, milestones, workflow bindings, and dependency links each issue. |
| **13** | **Browser-only administration without coding** | **Partial** | `ConfigurationContext`, `WorkflowDesignerTab`, `RolePermissionDesigner`, and `InstitutionalDesignationsPanel` operate 100% in-browser via Firestore. | Future Secretaries & Assistant Secretaries already have strong no-code studio habits; adding a no-code **Projects Studio & Template Designer** preserves `PROJECT_VISION.md`. |

---

## 4. Recommended Spark-Compatible Architecture (Reusing Existing Systems)

All gaps above can be closed cleanly on **$0/month Firebase Spark** using Firestore data modeling + Security Rules without requiring Blaze Cloud Functions or rewriting existing task/workflow code:

### A. Proposed Minimal Firestore Data Model

1. **`projects/{projectId}`** *(Parent Edition/Initiative Workspace)*
   - Fields: `id`, `title` (e.g., *"Winter Edition Newsletter 2026"*), `objective`, `category`, `status` (`'planning' | 'active' | 'final_review' | 'completed' | 'archived'`), `startDate`, `targetDeadline`, `coordinatorUids: string[]`, `participantTeamIds: string[]`, `participantMemberUids: string[]` *(derived union for efficient member read queries)*, `linkedEventId?`, `linkedPublicationId?`, `templateId?`, `sessionId`, `finalApproval: { approvedByUid?, approvedAt?, notes? }`, `createdByUid`, `updatedAt`.
   - **Rule Design:** Active members listed in `participantMemberUids` / `coordinatorUids` (or holders of global `tasks.manage` / `projects.manage`) read the project; edits locked immediately when `status == 'archived'` OR parent `academic_sessions/{sessionId}.status == 'archived'`.

2. **`project_milestones/{milestoneId}`** *(Ordered Phases & Team Tracks)*
   - Fields: `id`, `projectId`, `title` (e.g., *"Phase 1: Intake & Photo Curation"*, *"Phase 2: Editorial Review"*, *"Phase 3: Layout & Press Sign-Off"*), `sortOrder`, `dueDate`, `status` (`'upcoming' | 'in_progress' | 'completed'`), `dependsOnMilestoneIds: string[]` *(bounded max 5–10 prerequisites)*, `assignedTeamIds: string[]`, `sessionId`.

3. **Reuse `tasks/{taskId}` via Clean Additive Fields** *(Zero breaking changes to existing tasks!)*
   - Add optional: `projectId?: string`, `milestoneId?: string`, `dependsOnTaskIds?: string[]` *(prerequisite task IDs within the same project)*, `subtasks?: Array<{ id, title, assignedUid?, completed, completedByUid?, completedAt? }>` *(bounded checklist <= 25 items per task to avoid extra subcollections)*.
   - **Dependency Enforcement (Hybrid Client + Shallow Rules):**
     - `tasks.repo.ts` computes readiness deterministically: a task with non-empty `dependsOnTaskIds` checks whether all prerequisite tasks have at least one approved/completed deliverable (or `project_milestone` marked completed).
     - `firestore.rules` can enforce shallow single-hop prerequisite guards on `task_submissions` creation when `dependsOnTaskIds` is small (e.g. checking `prerequisiteTaskIds[0]` via direct `get()`, staying comfortably below Firestore's 10-`get()` and 1000-expression-evaluation limits!) rather than deep multi-hop recursion.
     - **Important Spark Rules Finding Observed During Phase 5B Testing:** Existing [firestore.rules](file:///d:/union/firestore.rules) negative-branch checks already approach the 1,000-expression limit in deep role+workflow rules (`"Unable to evaluate the expression as the maximum of 1000 expressions to evaluate has been reached"` logged in emulator stderr on rejected writes). Therefore, **new `projects` / `project_milestones` / `project_updates` rules MUST use flat helper predicates and shallow `get()` calls rather than extending deep nested helpers inside `tasks` updates**.

4. **`project_updates/{updateId}`** *(Scoped Project Discussion & Handoff Stream)*
   - Append-only scoped feed (`projectId`, `teamName?`, `authorUid`, `authorName`, `kind: 'update' | 'question' | 'handoff' | 'blocker'`, `body`, `createdAt`, `archived` lock via `get(/projects/$(projectId)).data.status != 'archived'`).
   - Queryable via `where('projectId', '==', projectId)` safely for project participants only, keeping society-wide `/announcements` clean!

5. **`project_templates/{templateId}`** *(Reusable No-Code Blueprints)*
   - Declarative JSON templates (like *"Newsletter Edition Blueprint"* pre-seeded with the 4 named teams, 3 sequential/parallel milestones, and links to existing `workflow_templates`: *Creative Writing*, *Photography*, *Editorial Review*, *General Task*).
   - Clicking **"Launch Project from Template"** instantiates `projects/{id}`, `project_milestones/*`, and initial `tasks/*` bound to current active `workflow_versions` inside an atomic client batch.

6. **Optional Granular Permission Key (`projects.manage`)**
   - Exposed in [permissionCatalog.ts](file:///d:/union/src/config/permissionCatalog.ts) + `RolePermissionDesigner`, granted by default to **Super Admin** and **Secretary** (customizable for custom coordinator roles), while keeping **Task-Specific Team Leaders (`leaderUid`)**, **Task-Specific Reviewers (`reviewerUids`)**, and **Project Coordinators (`coordinatorUids`)** scoped cleanly per project/task.

---

## 5. Phased Implementation Recommendation (Awaiting Approval)

If approved for **Phase 5C Implementation**, deliver in three isolated local steps without modifying production until separately signed off:

1. **Phase 5C-1 (Schema, Shallow Security Rules & Blueprints):** Add `projects`, `project_milestones`, `project_updates`, `project_templates`, additive `SocietyTask` / `CreditTransaction` `projectId` fields, `projects.manage` permission key, and the reusable **Newsletter Edition Project Template** (with *Submission Collection Team*, *Editorial Team*, *Newsletter Design Team*, and *Photography and Media Team*).
2. **Phase 5C-2 (Projects Command Centre & Workflow Orchestration UI):** Add **`/projects`** workspace featuring:
   - Project Creation Wizard (blank or from template) + Milestone/Dependency timeline (`Parallel` Intake/Photography -> `Sequential` Editorial -> `Sequential` Layout & Proof).
   - **Project Progress Dashboard:** Overall completion meter, per-team progress cards across all 4 teams, overdue/blocked indicators, project review queue, contributor credit breakdown, and scoped **Project Updates & Discussions** panel.
   - **One-Click Project Completion & Archive Lock** + **"Create Draft Publication in CMS"** handoff linking cleanly into Stage 2.5 Website Manager → Publications.
3. **Phase 5C-3 (Synthetic Winter Edition Seed & Security Verification):** Seed a realistic **Winter Edition Newsletter** project across the 4 emulator teams, verify coordinator/leader/reviewer/member rules isolation (`firestore.rules` + Spark unit tests), run all builds, and visually verify on local emulator (`127.0.0.1:5173`).

---

**Audit Status:** Complete (read-only). No source code, Firestore Rules, Storage Rules, production data, DNS, IAM, or billing were modified. Checkpoint `dd386d7` remains intact.
