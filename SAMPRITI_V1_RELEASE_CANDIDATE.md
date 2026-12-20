# SAMPRITI v1.0.0 local release candidate

- Branch `release/v1.0.0`, based on `669f735`.
- Portal `portal.sampriti.live`, project `union-management-system-e455e`. The public website uses a separate project.
- Starting evidence is [the production-readiness audit](./SAMPRITI_PRODUCTION_READINESS_669f735.md).

## Stabilization

Local Vite commands use a fixed demo profile and skip dotenv files. Release builds need a deliberately supplied portal profile and Git SHA; the compiled production client refuses unapproved origins. The local CLI default is the demo project and the production alias is named explicitly. Seeding verifies a live loopback Firebase hub, demo project and exact emulator binds. Administrative scripts require explicit project targeting, and write intent is checked separately. Firebase deployment hooks bind project, operation and the approved Hosting artifact.

For an interactive demo, launch a fresh group with `firebase emulators:exec --only auth,firestore,storage --project demo-sampriti-local-test "node tests/browser/local.mjs --preview"`. Keep the standard emulator ports free and use the synthetic sign-in file written by that runner.

The client and Spark session context recognize the audited legacy pointer aliases and prefer canonical fields. Rollover guards recognize the previous legacy ID and preserve the existing approval boundary. The portal needs no pointer migration for this release.

Institutional report approval is versioned. The creator cannot sign, a joint approver cannot occupy both slots, approval cannot edit the report body, and finalized content and the immutable version must be committed together. Legacy reports remain readable; an old pending slate cannot become official until it is reset. Newly finalized versions use the existing SHA-256 checksum helper. Certificate, Recognition and correspondence quorum requirements are maintained.

The corrected manifest contains **41 composite indexes**. The additive plan comprised 22 definitions previously observed and 19 additions covering `meetings` (4), `recognition_records` (3), `certificates` (2), `official_letters` (2), and one each for `meeting_minutes_versions`, `room_bookings`, `certificate_templates`, `certificate_template_versions`, `certificate_versions`, `certificate_batches`, `credential_correction_requests`, and `official_letter_versions`. The redundant `meeting_attendance` and `meeting_rsvps` definitions were removed from the local manifest. The operator reported completing the manual index deployment. Confirm index readiness in the approved release window. [Exact index definitions](./firestore.indexes.json)

Meeting minutes have separate create and update rules. Creation requires the initial revision token of 1. Updates require the next token from the existing document and continue to enforce approval, amendment, and snapshot requirements.

## Verification

| Check | Result |
| --- | --- |
| TypeScript | Passed |
| Unit tests | 87/87 passed, including legacy pointer and Firebase origin checks |
| Firebase isolation | Vite refused production in local serve mode and refused a release build without approval configuration. The unauthorized Hosting hook also failed before contacting Firebase. |
| Cloud Functions build | Passed |
| Demo and offline production-profile frontend builds | Passed. Vite emitted its chunk-size advisory. |
| Playwright | 70/70 passed in one isolated run. Existing desktop-only guards in two mobile entries were retained. |
| Firestore and Storage Rules | 63/63 passed after the final Rules correction. Meeting minutes coverage exercises creation, revision-token checks, unauthorized access, all six approval modes, amendments, and immutable snapshots. |
| Local Firestore compiler | The baseline reproduced warning `3182:73` about passing null where a map was expected. The corrected Rules compiled with zero issues. |
| Synthetic recovery rehearsal | Passed. A fresh emulator group imported the Auth and Firestore export and verified one Auth UID and seven documents, including an executive letter and its issued snapshot, a private contact, the legacy session pointer, the event and the counter. The transfer drill used Admin SDK access and disposable loopback emulators. Rules were verified separately. |

## Go decision

**Production NO-GO at the end of this local stabilization window.** Before any rollout, obtain release authorization, prove the live-data backup and restricted recovery coverage, recheck the index plan and current rules/Hosting versions, rehearse the legacy/current frontend compatibility and real OAuth flows, and approve enough independent officers for any workflows included in the pilot.

The audit observed 17 active members and one event. Release steps preserve their Firebase UIDs, roles and records and keep the same portal project. Reserve a staffed pilot window for optional sign-in recovery and workflow training. The Spark pilot avoids paid services within its normal quotas. The prior audit verified billing disabled. The final Rules correction was verified entirely locally. The production index deployment was reported separately by the operator.

[Deployment sequence](./SAMPRITI_V1_DEPLOYMENT_RUNBOOK.md) · [Backup and rollback](./SAMPRITI_V1_ROLLBACK_RUNBOOK.md) · [Feature profile](./SAMPRITI_V1_FEATURE_MATRIX.md)
