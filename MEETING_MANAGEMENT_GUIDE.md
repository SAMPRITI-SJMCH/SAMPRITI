# SAMPRITI Meeting Management & Institutional Records Guide

**Organization:** SAMPRITI — Journal Society, Shri Jagannath Medical College & Hospital, Puri  
**Modules:** `/meetings`, `/meetings/:meetingId`, `/admin/meetings`

---

## 1. Proposing & Scheduling Meetings
- **Propose Meeting (`meetings.propose`):** Any active member may propose a meeting with title, purpose, proposed date/time, format (`physical`, `online`, `hybrid`), venue, audience, and optional continuity items. Proposers cannot self-approve their own proposal.
- **Approve / Schedule (`meetings.approve` / `meetings.schedule`):** Authorized officers can approve & schedule, request modifications, reschedule, or reject with reason. Collision-safe references (`SMP/2026-27/MTG/001`) are allocated transactionally via `meeting_counters`.

## 2. Invitations, RSVP & Private Absence Explanations
- Organizers can invite the entire society, office bearers, project participants, selected teams, or individual members.
- RSVP responses (`attending`, `tentative`, `unable`, `awaiting`) are tracked separately from actual attendance. Optional absence explanations are readable only by the submitting member and authorized organizers (`meetings.manage`/`meetings.schedule`/organizer).

## 3. Journal Society Room & Usage Register
- Located in the **College Library, Shri Jagannath Medical College & Hospital, Puri**.
- Confirmed physical reservations lock deterministic 30-minute slots (`room_bookings/{roomId}__{slotKey}`) transactionally under Spark.
- **Important Institutional Notice:** Portal room approval does **not** replace official college administration authorization. The digital Room Usage Register (tracking library assistant intimation, Secretary/Assistant Secretary presence, physical register completion, key collection/return, and room condition) **supplements** the physical Library Register.

## 4. Attendance, Temporary QR Check-In & Attendance Credits
- Organizers open/close/finalize attendance under **5. Attendance & Credits**.
- Temporary QR codes encode only an opaque random challenge verified against `meeting_qr_challenges` (`active == true` and `expiresAtTimestamp > request.time`). QR check-in creates a `pending_verification` record until verified by an organizer; no GPS or biometric tracking is used.
- **Per-Meeting Attendance Credits** are **disabled by default**. When enabled on a meeting, credits can only be previewed and released after attendance is `finalized`, enforcing deterministic IDs (`mtg_att_{meetingId}_{uid}`), Secretary caps, and no self-awarding.

## 5. Minutes of Meeting, Resolutions & Follow-Up Actions
- Minutes support single, Secretary-only, Super Admin-only, joint (`Secretary + Super Admin` distinct-person rule enforced), sequential, and committee approval workflows.
- Account-based approvals represent internal institutional governance sign-offs (not legally certified cryptographic digital signatures).
- Approved historical minutes are immutable (`meeting_minutes_versions`); corrections create an amendment (`v2`, `v3`, ...) with a mandatory amendment reason.
- Resolutions are indexed in the searchable **Resolution Register** (`SMP/.../RES/...`), and Action Items convert cleanly into workflow tasks with duplicate prevention and bidirectional links.

## 6. Official Documents & Admin Studio Configuration
- Export A4 PDFs (`jsPDF`, zero Storage dependency) and formula-safe CSVs for Notice, Agenda, Attendance Sheet, Minutes, Resolution Summary, Follow-Up Report, Room Usage Register, and Participation Report.
- Configure categories, rooms, QR window, credit defaults, and headers live under **Admin Studio → Meetings & Rooms** (`/admin/meetings`).
