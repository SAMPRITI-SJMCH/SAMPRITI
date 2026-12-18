# PHASE 5D.2B — UNIFIED CALENDAR & SCHEDULING ENGINE SPECIFICATION

**Checkpoint Baseline:** `1c6aa5a` (`master`)
**Environment Boundary:** Isolated Firebase Emulator Suite (`demo-sampriti-local-test`) & Vite (`http://127.0.0.1:5173/`). Zero production deployments, zero Blaze activation, zero `sampriti.live` or DNS edits, and no Phase 5D.2C full meeting management yet.

---

## PART A — AUDIT OUTCOME & AUTHORITATIVE SOURCES

### 1. Authoritative Data Sources (No Duplicate Operational Records)
| Source Collection | Date / Schedule Fields | Calendar Entry Type | Permission Isolation |
|---|---|---|---|
| `tasks` | `deadline`, `createdAt`, `updatedAt`, `dependsOnTaskIds` | Task deadlines, revision deadlines, pending review deadlines | Filtered via existing `tasks.manage` / `tasks.view_all` / `projects.manage` / `assignedTo` / `leaderUid` / `reviewerUids` |
| `projects` & `project_milestones` | `projects.startDate`, `projects.deadline`, `project_milestones.dueDate` | Project spans & milestone targets | Scoped to accessible projects |
| `events` | `startAt`, `endAt`, `registrationOpenAt`, `registrationCloseAt`, `rounds[].submissionDeadline`, `roundRules[].scoringStatus` | Official events, registration windows, competition rounds, active judging windows | Draft events hidden from non-managers |
| `publications` | `publicationDate`, `publishedAt`, `status` | Publication release markers | Draft publications limited to CMS roles |
| `announcements` | `acknowledgementDeadline`, `requireAcknowledgement`, `audienceScope` | Mandatory acknowledgement deadlines | Audience-scoped (`all_members`, `staff_only`, `project_participants`) |
| `academic_sessions` & `config_published/sampriti.calendarConfig` | `startDate`, `endDate`, `academicPolicies[]` | Session boundaries, exams, holidays, restricted periods | Declarative config published live via Configuration Engine |
| `calendar_events` (new) | `startAt`, `endAt`, `recurrence`, `exceptions`, `status`, `visibility` | Independent society schedules, workshops, editorial planning | Rule-enforced visibility (`all_members`, `team_and_project`, `leadership_only`, `selected_participants`) |
| `personal_reminders` (new) | `dueDate`, `dueTime`, `startAt`, `snoozedUntil`, `recurrence`, `exceptions` | Private member reminders | Strictly owner-only (`ownerUid == request.auth.uid`); unreadable by admins/leaders |

### 2. Notification `actionRoute` Hardening Audit
- `^/.*` previously matched protocol-relative strings (`//evil.com`), backslashes (`/\evil.com`), CRLF/control sequences, and traversal (`..`).
- Fix: Enforce an explicit internal route whitelist (`/` or allowed top-level modules `/my-work`, `/reviews`, `/events`, `/tasks`, `/projects`, `/members`, `/profile`, `/credits`, `/leaderboard`, `/announcements`, `/notifications`, `/calendar`, `/admin`, `/website-preview` with safe slug/query characters) in **both** `firestore.rules` (`validInternalActionRoute`) and TypeScript `sanitizeInternalRoute`, with regression tests in Vitest and Firestore Emulator rules suites.

---

## PARTS B–P DESIGN SUMMARY

1. **Unified Calendar Page (`/calendar`):** Month, Week, Day, and Agenda views; Today/Prev/Next/Date Picker jump; Search; Configurable first day of week (Sunday/Monday); Persistent personal preferences (`workspacePrefs`); Mobile-responsive layout; Keyboard navigation.
2. **Five Calendar Scopes & Multi-Facet Filters:** `My Calendar`, `Society Calendar`, `Project Calendar`, `Team Calendar`, `Leadership Calendar` (permission-gated), plus Project, Team, Event, Category, Priority, Status, Academic Session, Date Range, and Show/Hide Completed toggles.
3. **Custom Society Scheduling (`calendar_events`) & Clean Phase 5D.2C Meeting Hook:** Supports Draft/Published/Rescheduled/Cancelled/Archived statuses, history trail, `meetingUrl` validation (`https://` or safe route), participants, locations, linked project/team, visibility, optional `meetingRef` stub, and `calendar.manage` permission.
4. **Private Personal Reminders (`personal_reminders`):** Owner-isolated CRUD, snooze, completion, recurrence, integrated into **My Day**, **Notification Centre**, and **My Calendar**.
5. **Bounded Recurring Schedules & Exceptions:** Daily, weekly (weekday bitmask), monthly (month-end clamping), yearly (Feb 29 leap fallback), interval, end date or max count (`<= 120` bounded expansion), editing single occurrence / this-and-future / entire series, individual cancellation exceptions.
6. **Conflict & Academic Restriction Engine:** Separates time-overlap schedule conflicts (personal, team, events, registered rooms, exam/holiday windows) from workload/prerequisite deadline warnings; clearly discloses visibility scope limitations and never claims database-level room locks.
7. **Calendar Notifications & RFC 5545 `.ics` Export:** Deterministic in-app reminders (`0m`, `15m`, `1h`, `1d`, `3d`, `7d`) with Spark live-tab notice; `.ics` exports for single item, My Calendar, Project Calendar, Date Range, and Society Calendar with snapshot disclaimer and strict privacy filtering.
8. **No-Code Admin Studio & Dashboard Widget:** Dedicated **Calendar & Scheduling** settings section inside Configuration Studio (`config_drafts` -> `config_published` -> `config_versions`), **Calendar** sidebar navigation item, and **Upcoming Schedule** (`upcoming_schedule`) Dashboard section configured dynamically.
9. **Scaling, Security & Tests:** Bounded date-window queries, no per-cell listeners, role/owner/archive rules, synthetic demo seed dataset, Vitest unit tests, Firebase Emulator rules tests, Playwright 9-account browser tests (Desktop & Mobile), 50/100/250 member Firestore cost model, docs & Git checkpoint.
