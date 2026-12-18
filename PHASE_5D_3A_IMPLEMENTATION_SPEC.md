# Phase 5D.3A Implementation Specification — Leadership Dashboard & Operational Intelligence

**Baseline Checkpoint:** `439cd77` (Phase 5D.2C.2)  
**Firebase Mode:** Spark (`$0/month` — Isolated Local Emulators Only)

## Requirements

1. **Leadership Route & Permission:** Add granular `'leadership.view'` permission (`super_admin` & `secretary` default enabled; delegatable to custom roles) and `/leadership` route (`PortalModuleKey: 'leadership'`).
2. **Independent `tasks.view_all` Enforcement:** Holding `leadership.view` MUST NOT grant `tasks.view_all` or expose unauthorized task details.
3. **Pagination-Honest Analytics:** Never calculate or display society-wide metrics from incomplete/partially loaded collections; surface explicit `complete | partial | scoped` badges when `meetingsMeta.hasMore` or `!hasPermission('tasks.view_all')`.
4. **Meeting Attendance Funnel (6 Distinct States):** Clearly distinguish `Invited`, `RSVP Confirmed`, `Verified Present`, `Late`, `Excused`, and `Absent` using authoritative `attendanceStatus === 'finalized'` records loaded on demand via `fetchAllMeetingAttendance` / `fetchAllMeetingRsvps`.
5. **Privacy & Executive Isolation:** Preserve `personal_reminders` isolation, `meeting_rsvps.absenceReason` privacy, `members/{uid}/private/contact` isolation, and `executive_only` meeting visibility rules.
6. **Zero New Collections / Preserve 13-Category Backup:** Derive all analytics read-only from existing authorized collections (`0` additional Firestore writes, `0` extra background listeners on initial login).
7. **Operational Intelligence Panels & Charts:** Executive KPIs, Project Health Matrix (`progressSummary`), Meeting Attendance Funnel, Credit Distribution by source type, Room Booking utilization, Governance & Continuity Signals (academic session, custody lock, latest backup, unpublished drafts, CMS status), and formula-safe summary CSV export.
8. **Regression & Documentation:** Preserve all `147` baseline automated tests (`55` unit, `44` Firestore rules, `10` Storage rules, `38` Playwright), extend unit + Playwright tests for `/leadership`, document Firestore read/write impact and Spark limitations, and stop after Phase 5D.3A.
