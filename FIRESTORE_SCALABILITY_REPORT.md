# Firestore Scalability, Index Readiness & Spark Compatibility Report — Phase 5D.2C.2

**Target Project:** `union-management-system-e455e` (Firebase Spark `$0/month` — Verified on Local Emulators Only)

---

## 1. Multi-Project Query Architecture (F1)

- `subscribeMeetings` uses `buildProjectMeetingChunks(projectIds, NON_DRAFT_MEETING_STATUSES.length, 30)` to chunk project IDs into groups of **2** (`2 × 13 = 26 <= 30` Firestore disjunctions).
- Tested for **1, 3, 5, 10, 25, and 50 project memberships** in unit tests and **10 projects** in live Firestore Emulator rules tests (`tests/rules/firestore.rules.test.ts`):
  - Zero duplicate records across chunks (deduplicated by `meeting.id`).
  - Zero unassigned-project or `draft` leakage.
  - Clean unsubscribe & bucket reset on project membership removal or account switching.

---

## 2. Composite Indexes Tracked Locally (F8 — `firestore.indexes.json`)

| Collection | Fields & Order | Query Supported | Deployment Prerequisite |
|---|---|---|---|
| `meetings` | `visibility ASC, status ASC` | Non-admin directory `all_members` / `executive_only` | Deploy `firestore.indexes.json` before production use |
| `meetings` | `invitedUids CONTAINS, status ASC` | Non-admin invited meetings | Deploy `firestore.indexes.json` |
| `meetings` | `visibility ASC, projectId ASC, status ASC` | Chunked `project_and_team` meetings | Deploy `firestore.indexes.json` |
| `meetings` | `sessionId ASC, startAt DESC` | Session-scoped paginated meeting directory | Deploy `firestore.indexes.json` |
| `meeting_attendance` | `meetingId ASC, __name__ ASC` | Cursor-paginated attendance (`limit(pageSize + 1)`) | Deploy `firestore.indexes.json` |
| `meeting_rsvps` | `meetingId ASC, __name__ ASC` | Cursor-paginated RSVPs (`limit(pageSize + 1)`) | Deploy `firestore.indexes.json` |
| `meeting_minutes_versions` | `meetingId ASC, versionNumber DESC` | Immutable Minutes version history | Deploy `firestore.indexes.json` |
| `room_bookings` | `roomId ASC, dateKey ASC, status ASC` | Room schedule availability & legacy slot lookup | Deploy `firestore.indexes.json` |

*Note: Local emulator success does not verify production index provisioning; `firebase deploy --only firestore:indexes` (explicitly approved separately) is required before production query execution.*

---

## 3. Bounded Pagination & Large Datasets (F9)

- `subscribeMeetings` and `subscribeMeetingDetailBundle` use `limit(cap + 1)` to detect overflow (`hasMore`) and expose **Load More** controls + incomplete-data banners (`MeetingsPage.tsx`, `MeetingDetailPage.tsx`).
- Cursor-based pagination helpers (`fetchMeetingsPage`, `fetchMeetingAttendancePage`, `fetchAllMeetingAttendance`, `fetchMeetingRsvpsPage`, `fetchAllMeetingRsvps`, `fetchMeetingResolutionsPage`) use `orderBy` + `startAfter(cursor)` + `limit(pageSize + 1)`.
- Verified in emulator rules tests over **260 synthetic `meeting_attendance` records** (`3` pages: `100 + 100 + 60`, `260` unique IDs, zero duplicates or boundary omissions).
- Official PDF/CSV exports (`MeetingDetailPage.tsx`) call `fetchAllMeetingAttendance` whenever `detailMeta.attendanceHasMore` is true, guaranteeing complete exports independently of visible page size.

---

## 4. Observed Emulator Timing & Spark Read/Write Estimates (50 / 100 / 250 Members)

### Observed Emulator Benchmark (Phase 5D.2C.2 Rules Suite)
- **250-recipient atomic per-recipient credit release** (`credit_transactions` + `members/{uid}` + `meeting_attendance/{id}` per transaction, with single-document `meetings/{id}` update decoupled): **14,855 ms** total (~59 ms/recipient in local Firestore Emulator; **751 total writes** vs 1,000 previously).
- *Distinction:* Local emulator latency does not guarantee production WAN throughput; large 250-recipient releases run sequentially in ~15–35s over typical connections with live progress (`totalEligible`, `processedCount`, `alreadyProcessedCount`, `failedCount`, `remainingCount`) and idempotent retry.

### Estimated Spark Daily Budget Usage
*(Spark free tier: 50,000 reads/day, 20,000 writes/day)*

| Operation | 50 Members | 100 Members | 250 Members |
|---|---|---|---|
| **Initial Login & Core Subscriptions** | ~180–250 reads | ~240–320 reads | ~380–480 reads |
| **Meeting Directory Access (`limit(150)`)** | ~25–60 reads | ~40–90 reads | ~80–150 reads |
| **Attendance Loading (`limit(150)`)** | ~50 reads | ~100 reads | ~150 reads (+100 on Load More) |
| **RSVP Update** | 1 write | 1 write | 1 write |
| **Minutes Autosave (debounced 1.8s)** | 1 read + 1 write / save | 1 read + 1 write / save | 1 read + 1 write / save |
| **Attendance Credit Release** | 150 reads + 151 writes | 300 reads + 301 writes | 750 reads + 751 writes |
| **Calendar Subscriptions** | 0 extra meeting reads (derived) | 0 extra meeting reads | 0 extra meeting reads |
| **Full Backup Export (13 categories)** | ~450–700 reads | ~850–1,300 reads | ~2,000–3,200 reads |
| **Estimated Typical Active Day Total** | **~8–14% Spark reads, ~2% writes** | **~18–28% reads, ~4% writes** | **~45–65% reads, ~10% writes** |
