# Phase 5D.2C.1 — independent verification and security hardening

## Baseline recorded before application or rules edits

18 December 2026, master 59c4a15. Added the harness and test-only seeding first. Edge, Auth/Firestore/Storage emulators, demo-sampriti-local-test. Initial 18 cases failed the console guard: intentionally blocked external font CSS generated resource errors; one additional HTTP 400 was observed, not reproduced on the clean baseline rerun. Vite also watched generated reports. Stubbed only the font stylesheet locally, retained all console assertions. Rerun: 18/18 passed in 2.0 min, no console or uncaught page errors. Super Admin, Secretary, Coordinator, Team Leader, scoped reviewer, custom reviewer, ordinary member, suspended member and applicant each passed at 1440×900 and 390×844. Seven active identities: meeting directory, executive title presence/absence and editorial meeting detail. Suspended and pending: correct gates. This is a new reproduction of access checks, not recovery of the missing historical script or proof of all A–T workflows.

## Security and functional findings

The classifications below distinguish verified local enforcement from deployment, performance and integration work.

| ID | Finding | Classification | Evidence and limits |
|---|---|---|---|
| S1 | Stale authentication privileges | Resolved and tested | [Rules tests](tests/rules/firestore.rules.test.ts), [authority unit tests](tests/unit/authority.test.ts) and [browser session tests](tests/browser/session.spec.ts) cover active membership, demotion, missing profiles and custom-role revocation. The [callable guard](functions/src/helpers.ts) uses the active member record; live callable integration was not exercised. |
| S2 | Member document creation protections | Resolved and tested | Rules tests cover authority and field allowlists, initial statistics, authenticated email, server timestamps on creation, joined-date immutability, enrollment/invites and private contact isolation. Callable provisioning and bootstrap changes were compiled, not exercised through callable integration. |
| S3 | Meeting proposal self-approval | Resolved and tested | Rules tests exercise the published switch, default denial, ordinary proposers and the active Super Admin exception. |
| S4 | Minutes approval enforcement | Resolved and tested | Rules tests exercise single, joint, sequential and committee decisions, revision constraints, immutable snapshots and amendments. The browser signs the seeded joint record with two distinct accounts. |
| S5 | Meeting configuration and authorization | Resolved and tested | Rules require an active recognized member and the published member-proposal setting; all active built-in tiers have baseline proposal permission. Rules also enforce lifecycle privileges, meeting visibility and organizer field restrictions. Browser navigation visibility is not an authorization boundary. |
| F1 | Project meeting query disjunctions | Resolved but awaiting verification | [Queries](src/services/db/meetings.repo.ts) use two project IDs × 13 statuses (26 alternatives per query). The browser suite does not specifically exercise a single account with more than two projects. |
| F2 | Room booking atomicity | Resolved but awaiting verification | Creation and rescheduling now update the meeting and slot locks transactionally; the browser tests concurrent creation with one winner. Failed replacement preserving old slots and legacy-slot cases were not independently exercised. |
| F3 | Attendance credit batch scaling | Resolved and tested | One transaction per recipient replaces the large batch. Rules and browser verify eligible release and duplicate protection. A release is not all-or-nothing across recipients, and 250-recipient throughput was not measured. |
| F4 | Ordinary-member agenda suggestions | Resolved and tested | Rules restrict which fields and actor can suggest; the browser verifies that an ordinary member's suggestion persists. |
| F5 | Minutes autosave and concurrency | Partially resolved | Manual edits compare the revision inside a transaction; rules reject stale changes. Autosave, draft recovery and a multi-editor browser scenario are not delivered. |
| F6 | Official document export permission | Resolved and tested | Eight downloadable PDFs and account permission changes are covered. The application gates document generation; it cannot prevent copying data a user may otherwise read. |
| F7 | Backup catalogue coverage | Deferred | Meeting-related collections are not covered by the existing operational backup catalogue. A browser export is not a full Firebase recovery backup. |
| F8 | Missing meeting indexes | Resolved but awaiting verification | Meeting composite definitions are tracked in [firestore.indexes.json](firestore.indexes.json). Emulator success does not prove index provisioning or query execution on a deployed project. |
| F9 | Fixed listener limits | Partially resolved | Attendance and RSVP detail caps were raised to 250. Pagination, date windows and overflow indicators are not implemented. |

## WebChannel incident

The earlier 31/32 run's Desktop Super Admin failure occurred during the initial authenticated membership lookup, before meeting-detail navigation. The emulator accepted the WebChannel handshake, then returned HTTP 400 on the receive request for the session it had issued; the SDK retried successfully. The zero-console-error assertion correctly failed on the HTTP error and the SDK's blocked external connectivity probe. Stage A passed 6/6 isolated Desktop Super Admin runs without any fix. The reason the session became unavailable remains unconfirmed. No assertion was suppressed and no transport setting was changed.

### Replayed minutes finalization in the first Stage B run

The freshly seeded suite passed all 18 account-access cases; the original Listen HTTP 400 did not recur. The suite finished 31/32 because the desktop joint-minutes case failed on the second signature. One Super Admin click sent the revision-3 finalization via a Firestore Write WebChannel at 14:22:05 UTC. The trace shows termination and reinitialization of that write stream, followed by replay of the same three-document finalization at 14:22:06 UTC. The emulator logged the denial at 19:52:06 IST. The error snapshot already showed the finalized record and mobile independently confirmed persistence. The evidence identifies the replay and denial, not why the original Write acknowledgement was lost.

The [Spark approval path](src/services/functions/stage5d2cMeetingApi.ts) now uses a Firestore transaction instead of the streaming write batch. It reads the current meeting and minutes, checks the reviewed revision, and commits the decision, immutable version and meeting state together. This avoids replay of the finalization through the Write WebChannel and rejects stale decisions without treating them as successful. The application still dispatches publication notifications only after the decision commits. No rules, transport settings, retry settings or existing assertions were relaxed.

## Final browser acceptance — 18 December 2026

**32/32 passed:** 16 desktop and 16 mobile-emulated cases, on a freshly seeded isolated emulator group. The suite used the existing zero-unexpected-console-and-page-error guard. The original Listen HTTP 400 did not recur.

| Account | Desktop | Mobile emulation | Verified access |
|---|---|---|---|
| Super Admin (Assistant Secretary designation) | Pass | Pass | Directory, executive entry, editorial detail |
| Serving Secretary | Pass | Pass | Directory, executive entry, editorial detail |
| Project coordinator | Pass | Pass | Directory and editorial detail; no executive entry |
| Team leader | Pass | Pass | Directory and editorial detail; no executive entry |
| Scoped reviewer | Pass | Pass | Directory and editorial detail; no executive entry |
| Custom reviewer | Pass | Pass | Directory and editorial detail; no executive entry |
| Ordinary member | Pass | Pass | Directory and editorial detail; no executive entry |
| Suspended member | Pass | Pass | Suspension gate; no meeting content |
| Pending applicant | Pass | Pass | Approval gate; no meeting content |

The 14 additional cases verify fresh authentication and account switching, workspace navigation, live custom-role changes, eight PDF downloads, Secretary-to-ordinary data isolation without a reload, joint signing and persistence, room contention, agenda suggestions, task conversion and attendance credit release. Desktop performs the shared mutations; mobile checks persistence and duplicate protection. Neither run exercises production OAuth, deployed indexes, physical phones or large institutional datasets. The harness is maintained in the repository; see the [browser acceptance guide](BROWSER_ACCEPTANCE_GUIDE.md).

## Final verification on the checkpoint source

| Check | Result |
|---|---|
| TypeScript typecheck | Passed |
| Portal production build | Passed |
| Cloud Functions build | Passed |
| Unit tests | 54/54 passed |
| Firestore rules | 43/43 passed |
| Storage rules | 10/10 passed |
| Expanded Playwright suite | 32/32 passed (16 desktop, 16 mobile) |

No production access, deployment, billing, IAM or DNS changes were performed. This checkpoint preserves baseline `59c4a15` as its parent. Known non-blocking verification limits are listed in the findings matrix; neither Phase 5D.2C.2 nor 5D.3A was started.

## Recommended Phase 5D.2C.2 scope

Prioritize emulator-backed reschedule rollback and legacy-record tests, multi-project query coverage, and recipient-scale measurements. Then design bounded meeting pagination, explicit draft autosave/recovery, and an incremental meeting-record backup catalogue that preserves private-data boundaries and the distinction between operational exports and disaster recovery. Validate callable integration separately. Production index verification, deployment and any billing or infrastructure work require separate authorization.
