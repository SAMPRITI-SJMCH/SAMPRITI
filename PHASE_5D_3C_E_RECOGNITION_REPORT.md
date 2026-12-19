# Phase 5D.3C-E — Recognition and Correspondence Report

Baseline `30d7b16`. The portal extends the existing credential, permission, continuity and Spark architecture.

## Delivered

- **Recognition** supports configurable categories, individual and team nominations, session-matched approved evidence, reviewer recusal, two distinct committee approvals, rejection, withdrawal and revocation. The existing certificate wizard accepts approved awards and binds the source to each recipient. Members retrieve the resulting certificates in the document vault.
- **Showcase** starts disabled. Publication requires consent from every named recipient and an explicit action by a conflict-free CMS publisher. Withdrawal of consent, revocation and unpublishing remove the public projection atomically. The projection holds the approved title, display label, category, session and dates.
- **Correspondence** includes six configurable plain-text templates, institutional letterhead, role-scoped registers, draft PDF preview, distinct approvals, atomic reference and snapshot issuance, recipient PDF downloads, and revocation and replacement history.
- **Continuity** keeps session-bound histories available after rollover, adds a handover checklist item, and exports eligible credential records through the existing verified Super Admin backup category. The recovery plan skips historical correspondence, recognition, counters and immutable snapshots.

## Authorization and limits

- Certificates retain the previous one-slot, two-slot joint or sequential, and two-of-three committee rules. Recognition uses two of three, and correspondence uses two distinct approvers. Larger committees, dynamically assigned voting policies and alternative quorums would require additional Rules design or a trusted backend.
- Recognition records support up to four named active members and one to three approved contribution claims. The committee evaluates the substance of the evidence. A later change to supporting evidence or recognition can be handled through the corresponding revocation workflow, including certificate revocation where already issued.
- Recipient-visible correspondence is scoped to portal members. Executive access requires `letters.executive` plus an applicable letter permission. A replacement inherits the recipient and classification of the original and receives a new reference. References use the session and an atomic letter sequence.
- Rules bind actors to approvals and append-only lifecycle entries. Displayed timestamps come from the caller. PDFs carry the recorded text and letterhead and use the standard PDF font repertoire. Additional script coverage would require an embedded font. Previously downloaded files retain the status visible when generated.
- The standard backup requires active, email-verified Super Admin and excludes officers-only and executive-only correspondence and legacy clarification notices. Browser recovery protects all correspondence records and snapshots. Full disaster recovery is a separate trusted-admin operation and must preserve access controls and counters.

## Verification

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm run test:unit` | 85/85 passed |
| Firestore and Storage rules on `demo-sampriti-rules-test` | 60/60 passed |
| `npm --prefix functions run build` | Passed |
| `npm run build` | Passed with the Vite chunk-size advisory. The production-mode bundle uses isolated demo settings. |
| Playwright on `demo-sampriti-local-test` | Full run 67/70. Targeted desktop/mobile rerun 6/6, covering every initial failure. All 70 cases passed across the two runs. |

The isolated Rules cases cover direct unauthorized writes, evidence and conflict checks, distinct votes, team consent, confidential query boundaries, standalone counter/snapshot denial, atomic issuance and replacement, and immutable original snapshots. The continuity unit test covers both selective export and rejection of a browser restore containing only confidential records and snapshots.

The full run found two mobile create acknowledgements replayed after the emulator had stored the corresponding records. The client now treats a failed acknowledgement as success only when a fresh server read returns the exact submitted record. Unit tests cover both recovery and genuine denial. The targeted browser rerun covered these workflows and the existing mobile room-booking and agenda test that timed out in the full run. Existing acceptance artifacts were preserved.
