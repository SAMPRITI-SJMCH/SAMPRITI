# Phase 5C — Project Management Engine Implementation Specification

**Created:** 2026-12-17  
**Baseline Checkpoint:** `dd386d7` *(Assistant Secretary = Super Admin custody; Secretary = separate operational authority)*  
**Status:** Authorized for isolated local implementation and verification (zero production writes, zero deployments, zero Blaze activation, zero DNS/IAM/`sampriti.live` changes).

---

## Combined Requirements (Messages 1–3)

### 1. Core Projects Module & Data Architecture (Message 1)
- Add a dedicated **Projects** module accessible from the main management portal sidebar (`/projects` + `/projects/:projectId`), preserving backward compatibility with standalone tasks and historical records.
- Each project supports:
  - Title, description, and objectives.
  - Project category and academic session association (`sessionId`, `sessionLabel`).
  - Start date and target deadline.
  - Project coordinators (`coordinatorUids`).
  - Multiple independent teams (each with team leader and assigned members).
  - Milestones (`project_milestones`) and bounded subtasks (`SocietyTask.subtasks`).
  - Linked existing tasks (`SocietyTask.projectId`, `milestoneId`, `dependsOnTaskIds`, `isRequiredForCompletion`) and published `workflow_versions`.
  - Project-specific updates and discussions (`project_updates`).
  - Project status and explicit completion approval.
  - Reusable project templates (`project_templates`) and project archives.
- Supported project lifecycle states:
  `draft`, `planned`, `active`, `on_hold`, `under_final_review`, `completed`, `archived`.
- Reuse existing task, team, workflow, submission, notification, and credit systems.

### 2. Per-Project 9-Tab Workspace & Operational Mechanics (Message 2)
Provide a dedicated workspace for every project (`/projects/:projectId`) with responsive navy-and-ivory SAMPRITI styling:
1. **Overview:** Objectives, status, dates, coordinators, overall & team-wise progress indicators, upcoming/overdue deadlines, blocked task alerts, recent activity.
2. **Teams and Members:** Assigned workstream teams, team leaders, member rosters, individual contribution tracking.
3. **Tasks and Subtasks:** Linked tasks filtered by team/milestone/search/sort, bounded subtask checklists, dependency badges (`Blocked` vs `Ready`), create/link task modal.
4. **Kanban Board:** Columns mapped cleanly to workflow lifecycle stages with accessible stage move buttons/selectors — never bypassing published `workflow_versions` transitions or reviewer permissions (`member` can only advance own work to `in_progress`/`submitted`; only authorized reviewers/custom roles/task-specific reviewers can move to review/approval/revision/rejected).
5. **Timeline and Milestones:** Ordered project phases (`project_milestones`), milestone completion tracking, parallel vs sequential visual flow, overdue markers.
6. **Submissions and Reviews:** Unified per-project submission queue aggregating `task_submissions` for project tasks, full revision history, anti-self-approval, reviewer isolation.
7. **Discussions and Updates:** Scoped `project_updates` stream supporting updates, comments, blocker notices, and project-scoped announcements with explicit visibility controls (`all_participants` vs `coordinators_and_leaders`).
8. **Contributions and Credits:** Per-member credit & deliverable breakdown for the project (`credit_transactions` tagged with `projectId` alongside task progress).
9. **Project Settings:** Edit metadata, coordinators, teams, lifecycle transitions, explicit final approval, archival lock, duplicate project (clean copy **without** historical submissions, assignee progress states, participant identities if reset, or awarded credits), and save/reuse templates.

Operational & calculation guarantees:
- Calculate overall & team progress deterministically from **completed/approved required tasks** using documented rules (handling standalone optional tasks, rejected exclusions, and partial weighted/status rollups transparently).
- Support parallel and sequential task dependencies (`dependsOnTaskIds`), preventing self-dependencies and circular dependency graphs at save time.
- Browser-only administration without coding (`projects.manage` configurable via custom roles & templates).

### 3. Security, Firebase Spark Boundaries, Synthetic Demo & Verification (Message 3)
- Implement database-enforced project permissions in `firestore.rules`:
  - Preserve separation between institutional designation (`Assistant Secretary`, `Secretary`, `Team Leader`, `Editor`, `Reviewer`, etc.) and security authority (`super_admin`, `secretary`, `member`, `customRoleId`).
  - Restrict non-admin coordinators (`coordinatorUids`) strictly to their assigned `projectId` (zero cross-project escalation).
  - Restrict team leaders strictly to their authorized teams/tasks (`leaderUid`).
  - Enforce member PII privacy (`members/{uid}/private/*`), reviewer isolation, duplicate credit prevention, immutable workflow versions, and archived project/session locks.
  - Respect Spark `firestore.rules` expression (`<= 1,000`) & document-read (`<= 10`) limits: avoid recursive rules and unrestricted collection listeners (query projects by membership/coordinator scope when non-staff; scope milestone/update/task reads cleanly).
  - Explicitly distinguish **advisory dependencies** (client UI gating + multi-task DAG checks) from **database-enforced shallow prerequisites** where cross-doc rule evaluation stays within Spark bounds, and document any remaining restrictions transparently.
- Seed a synthetic **Winter Edition Newsletter** project in the isolated emulator (`demo-sampriti-local-test`) featuring all four teams:
  - **Submission Collection**
  - **Editorial**
  - **Newsletter Design**
  - **Photography and Media**
  including parallel template design + content collection + photography/media capture, proofreading, compilation, and final approval.
- Retain all previous automated tests and add Phase 5C unit + emulator rules tests covering lifecycle transitions, scoped coordinator/team-leader/reviewer permissions, circular/self-dependency prevention, progress calculation correctness, concurrent updates/credit duplication guard, project archival, clean duplication, and historical preservation.
- Run `npm run typecheck`, `npm run test:unit`, `npm run build`, `npm --prefix functions run build`, and `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"`.
- Deliver `PHASE_5C_IMPLEMENTATION_REPORT.md` and updated `ACCEPTANCE_TESTING_CHECKLIST.md`. Stop after local verification and await approval.
