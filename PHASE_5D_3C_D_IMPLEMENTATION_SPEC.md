# Phase 5D.3C-D — Member Document Vault and Internal Verification

**Baseline:** `85faa58`. Scope is issued certificates, their corrections, and authenticated verification. Recognition and letter issuance are not part of this phase.

## Architecture and authorization

| Path | Contract |
| --- | --- |
| `/documents` | Active members query immutable issuance snapshots by their own recipient UID, newest first, 25 at a time. Search and filters apply to loaded results. Group by the session recorded at issuance. |
| PDF preview and download | Generate locally from the original snapshot (including layout, fields and pinned signatories). No editable template fetch or Storage upload. Preserve a demo watermark in emulators; mark revoked, superseded and unverified historical copies. |
| Corrections | The recipient requests a change to an issued certificate or withdraws a pending request. Eligible officers review or reject with a reason. Corrected content goes through a separate preparation, approval and issuance cycle. A revocation-authorized officer links the issued replacement; one transaction records both links, invalidates the old verification, and resolves the request. |
| `/verify/:verificationId` | Use a server point-read of the existing minimal verification index after active membership is established. Never list the index or expose the certificate, template, correction request or private contact data. Support older text-only QR payloads through the lookup form. |
| Approval and issuance | Validate the existing one-slot, two-slot joint/sequential, and two-of-three committee modes in Firestore Rules. Approve one slot as the authenticated actor, without forging or changing other decisions. Reset votes on submission and require the rules version plus quorum before issuance. Link issuance to its immutable snapshot and verification entry. |

## Compatibility and constraints

- Existing issued snapshots remain in place. A pre-hardening approval must be resubmitted through the register before issuance. Previously issued certificates do not require new approval.
- New snapshots capture institution header text. Legacy snapshots without those fields use the current configured text for those placeholders only.
- Correction replacements consume new references, preserve previous snapshots and leave the active-session issuance policy intact. The old certificate remains issued until the replacement is linked.
- The continuity catalog already includes certificates, snapshots, and correction requests. The verification index is deliberately excluded from browser backup. No backup category, production migration, backend, paid service, or deployment is introduced.
