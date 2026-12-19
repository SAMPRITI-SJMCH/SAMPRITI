# Phase 5D.3C-D — Vault Report

**Baseline:** `85faa58`. Phase 5D.3C-D adds the member certificate vault, correction review, and authenticated QR verification. It does not start recognition or letter issuance.

## What changed

- **Member vault:** Recipient-scoped, paginated queries read immutable issuance snapshots. Members can search and filter loaded certificates, browse by academic session, inspect issuance and lifecycle history, and regenerate or download a PDF locally. The browser never needs access to the source template. Current verification status is checked on the server before regenerating a copy.
- **Correction workflow:** Only a certificate's recipient can submit a request. The workflow records review, withdrawal, rejection or replacement. A replacement is separately approved and issued. Linking it updates both certificate records, the original verification entry and the request in one transaction. Both issuance snapshots remain unchanged.
- **Internal QR:** `/verify/:verificationId` requires active portal membership. Rules allow a point lookup but deny listing; the page shows the minimal verification record, not the underlying document or request. The lookup also accepts legacy QR text.
- **Rules review:** The previous application-only quorum is now checked by Firestore Rules for the supported approval modes. The rules bind a decision to one slot and the current authenticated actor; they prevent self-approval, duplicate approvals, reordering sequential approvals, and issuance from stale workflow state. Issuance requires the matching snapshot and verification entry. Snapshot content and layout are checked against the approved record and pinned template. Official lifecycle transitions retain existing history and append an actor-bound event.
- **Continuity:** Certificates, immutable versions, counters, and correction requests remain in the existing credentials backup category. Lookup tokens are not exported as an index. No changes to retention policy, production infrastructure, or billing.

## Limits and compatibility

- The rules support the wizard's fixed maximum of three approval slots, not arbitrary committees. Earlier pending or approved records must go through **Resubmit for approval** before new official issuance. Already issued documents remain available.
- The legacy snapshot schema did not capture institution header text. Only those missing fields fall back to current configuration; new issuance snapshots preserve them. PDF rendering is local and is not a claim of byte-identical regenerated files or cryptographic signing.
- If a legacy certificate record contains protected staff notes or contact details, the member sees the issuance snapshot and verification status without access to the staff record. Legacy verification entries are bound to their certificate when revoked or superseded.
- Browser backup remains metadata/document export, not a full Firebase recovery backup. Public verification and digital signatures remain out of scope.

## Verification

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm run test:unit` | 81/81 passed |
| Firestore and Storage rules via `demo-sampriti-rules-test` | 58/58 passed |
| `npm --prefix functions run build` | Passed |
| `npm run build` (production-mode bundle with isolated demo settings for preview) | Passed; Vite emitted its chunk-size advisory |
| `npm run test:browser` via `demo-sampriti-local-test` | 66/66 passed, including all six new desktop/mobile vault cases; 7.9 minutes |

Dedicated tests cover peer and anonymous snapshot denial, confidential staff fields, distinct approval slots, atomic issuance, unauthorized correction changes, PDF regeneration without templates, correction withdrawal, replacement, and revocation verification. The existing acceptance artifacts were left untouched.
