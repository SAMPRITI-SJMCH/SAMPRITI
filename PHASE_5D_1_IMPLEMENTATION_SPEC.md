# Phase 5D.1 — Personalized Member Experience & Daily Workspace Specification

**Baseline Checkpoint:** `837f465` (`master`)  
**Scope:** Local development and isolated Firebase Emulator verification (`demo-sampriti-local-test`) only. Zero production deployment, zero Blaze billing activation, zero changes to `union-management-system-e455e` production Firestore, IAM, DNS, or `sampriti.live`.  
**Governance Invariant:** Assistant Secretary holds current `Super Admin` custody; serving `Secretary` retains separate configurable operational authority. Institutional designation and security authority remain strictly independent.

---

## Part A — Pre-Implementation Verification & Hardening
1. Verify clean Git checkpoint `837f465` and working tree.
2. Audit `projects/{projectId}.progressSummary`:
   - Enforce monotonic `revision` compare-and-swap transactional synchronization so concurrent task approvals cannot overwrite newer progress.
   - Block standard members and unauthorized callers from modifying `progressSummary`.
   - Block authorized task-specific reviewers with limited task visibility from recomputing/overwriting `progressSummary` using incomplete task collections.
   - Keep `taskCompleted` and `progressSummary` synchronized across task creation, deletion, reassignment, approval, reopening/revision, and required/optional changes.
   - Represent stale or unavailable aggregates honestly with explicit UI indicators and timestamps.
3. Verify and document why `demo_reviewer_1` (`customRoleId: 'proofreading_lead'`, `submissions.review: true`) reads all five newsletter tasks while task-specific reviewers without `submissions.review` remain isolated to their appointed tasks.
4. Confirm removal of `is list` and `.size()` in Firestore **read** predicates did not weaken write validation or unauthorized read isolation, and enforce list-type checks on project writes.
5. Add Part A regression tests before building dependent Phase 5D.1 features.

## Part B — Personalized Dashboard (`/`)
Refine the existing dashboard into an intuitive daily workspace with navy-and-ivory SAMPRITI editorial styling:
1. **Personalized Welcome:** Time-appropriate greeting, member display name, institutional designation, current academic session, today's date (`DD MMM YYYY`), concise count of items needing attention.
2. **My Day:** Deduplicated prioritized actionable queue covering overdue tasks, revision requests, tasks due today, due within the next configured window (default 7 days), pending review responsibilities, blocked tasks with prerequisite reasons, newly assigned tasks, and upcoming events — each linking directly to the target task, review item, project, or event.
3. **Personal Statistics:** Clickable KPI cards (Active Assignments, Completed Assignments, Pending Revisions, Upcoming Deadlines, Active Projects, Current Session Credits, and Lifetime Credits shown separately from authoritative records).
4. **My Projects:** Accessible active projects with Overall Project Progress (via Phase 5C.1 aggregates), My Assigned Work Progress, teams, member responsibilities, upcoming milestone, deadline, and Open Project button.
5. **Quick Actions:** Strictly permission-aware and role-responsibility-aware shortcuts (Member, Reviewer, Team Leader, Project Coordinator, Secretary/Admin, Super Admin).
6. **Recent Announcements:** Configurable compact list with publication dates, priority badges, and direct links.
7. **Society Overview:** Secondary section/tab preserving existing charts, contributor leaderboard charts, and society credit analytics without cluttering daily tasks.

## Part C — Dedicated My Work Module (`/my-work`)
- Configurable sidebar entry **My Work** (`/my-work`), preserving existing **Task Management** (`/tasks`) for operational administration and keeping backward compatibility with standalone tasks.
- Views: `All My Work`, `To Do`, `In Progress`, `Awaiting Review`, `Revision Requested`, `Approved / Completed`, `Blocked`, `Overdue`.
- Filters: `Project`, `Event`, `Team`, `Priority`, `Deadline`, `Workflow stage`, `Academic session`, plus search and sort.
- Layouts: **Comfortable List View** and **Personal Kanban View** (transitions strictly constrained by existing workflow rules, dependencies, and permissions — no unrestricted status manipulation).
- Task details & contextual actions (`Start Work`, `Continue Work`, `View Instructions`, `Submit Work`, `Resubmit Revision`, `View Feedback`, `View Submission History`, `Open Related Project`, inline subtask toggle) reusing existing task and submission repositories without duplicate records.

## Part D — Dedicated Review Inbox (`/reviews`)
- Centralized `/reviews` inbox accessible only to members with legitimate review responsibilities (`super_admin`, `submissions.review`, or appointed `task.reviewerUids`) or authorized administrative access.
- Views: `Awaiting My Review`, `Newly Submitted`, `Resubmitted After Revision`, `Reviews Completed by Me`, `Revision Follow-ups`, `Escalated / Aged Reviews`.
- Enforces anti-self-approval, task-specific reviewer isolation, custom role permissions, workflow `ruleIndex` transition permissions, credit caps, atomic credit ledger integrity, duplicate reward prevention, archived project/session locks, and required decision feedback notes.
- Team Leaders, Institutional Designations, and Project Coordinators never receive automatic unrestricted review or credit award authority.

## Part E — Overdue & Deadline Intelligence
- Shared pure utilities with default `Asia/Kolkata` timezone (and future configurable `operationalTimezone`): `Due Today`, `Due Tomorrow`, `Due in X Days`, `Overdue by X Days`, `No Deadline`, `Completed On Time`, `Completed After Deadline`, with `DD MMM YYYY` formatting.
- Approved tasks are never marked currently overdue; member delays caused by pending reviews (`submitted`/`under_review`) or unmet prerequisite dependencies are never marked as member overdue; distinguishes submission vs reviewer attention deadlines without automatic credit deductions.

## Part F — No-Code Administration & User Experience (Part G)
- Integrate dashboard preferences (`visibleSections`, `sectionOrder`, `welcomeMessage`, `upcomingDeadlineWindowDays`, `quickActionVisibility`, `recentAnnouncementCount`, `defaultMyWorkLayout`, `operationalTimezone`) into `config_drafts/sampriti` -> `config_published/sampriti` with Draft, Preview, Publish, Version History, Rollback, safe hydration of existing published configs, and protection for essential navigation (`dashboard`, `my_work`, `members`, `admin`).
- Safe personal display preferences (`workspacePrefs`) stored cleanly on `members/{uid}` without privilege escalation.
- Clean responsive UI with empty states, loading skeletons, keyboard accessibility, retry controls, and friendly error messages.

## Part H, I & J — Spark Compatibility, Acceptance Testing & Deliverables
- Zero Blaze/Cloud Functions/Cloud Storage/polling/unrestricted collection reads; reuse scoped `PortalDataContext` listeners.
- Extend `Winter Edition Newsletter 2026` + standalone demo seed to cover all 11 task/workflow scenarios and verify all 9 user/role/status personas (`Super Admin / Assistant Secretary`, `Secretary`, `Project Coordinator`, `Team Leader`, `Task-Specific Reviewer`, `Custom Role Reviewer`, `Ordinary Member`, `Suspended Member`, `Pending Applicant`).
- Deliver `PHASE_5D_1_IMPLEMENTATION_REPORT.md`, updated `ACCEPTANCE_TESTING_CHECKLIST.md`, `ADMINISTRATOR_HANDBOOK.md`, and in-app handbook articles (`src/config/handbookData.ts`), run all automated builds & tests + Playwright browser verification if available, commit clean Phase 5D.1 checkpoint, and restart/seed isolated local demo servers.
