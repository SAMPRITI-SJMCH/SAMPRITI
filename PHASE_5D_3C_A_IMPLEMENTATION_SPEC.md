# SAMPRITI — Phase 5D.3C-A Implementation Specification
## Core Certification Schema, Permissions & Governance Foundation

- **Baseline Checkpoint:** `2fcdd6c` (branch `master`)
- **Workspace:** `D:\union`
- **Prerequisite Audit:** `PHASE_5D_3C_CERTIFICATION_AUDIT.md`
- **Scope:** Subphase 5D.3C-A **only** (core TypeScript models, Firestore collections, pure lifecycle/numbering/verification engine, paginated Spark-friendly repository, granular permissions, Firestore Security Rules, composite indexes, 15th backup category, unit & emulator rules tests, documentation, and local checkpoint).

## Out of Scope (Strictly Deferred to Later Subphases)
- Visual no-code Certificate / Letter Designer UI (Subphase 5D.3C-B)
- Bulk/individual issuance UI (Subphase 5D.3C-C)
- Member Document Vault UI & authenticated `/verify/:verificationId` page (Subphase 5D.3C-D)
- Recognition & Official Letters UI (Subphase 5D.3C-E)
- Unauthenticated public verification endpoints, PKI/DSC digital signatures, Cloud Storage binary PDFs, ID cards, CMS redesign, production Firebase writes, deployments, Blaze billing, IAM, DNS, or `sampriti.live` changes.

## Requirements Summary (Parts A–K)
- **Part A — Core Data Architecture:** `certificate_templates`, `certificate_template_versions`, `certificate_counters`, `certificate_dedupe`, `certificates`, `certificate_versions`, `certificate_verification_index`, `recognition_records`, `official_letters`, `official_letter_versions`, `credential_correction_requests`, plus backward-compatible `credentialsConfig` hydration in `config_published/sampriti`.
- **Part B — Granular Permissions:** 10 least-privilege keys (`certificates.prepare`, `certificates.approve`, `certificates.issue`, `certificates.revoke`, `certificates.templates.manage`, `recognition.nominate`, `recognition.approve`, `letters.prepare`, `letters.approve`, `letters.issue`), with high-trust keys added to `isRestrictedBuiltInPerm` in `firestore.rules`.
- **Part C — Institutional Governance:** Designation-agnostic signatories configured per academic session (`sessionSignatories`); Assistant Secretary = current Super Admin, Secretary = separate serving account; external signatories receive zero CMS access and signatory labels never prove approval.
- **Part D — Approval & Lifecycle Engine:** Validated transitions across `draft`, `pending_approval`, `revision_requested`, `approved`, `issued`, `revoked`, `superseded`, `archived`; modes `single`, `joint`, `sequential`, `committee` (with quorum); non-self-approval, non-self-recipient, distinct-approver rules, content revision invalidation, mandatory revocation reason (`>= 5` chars), no reactivation of revoked credentials.
- **Part E — Reference Numbering:** Transaction-safe per-session/per-kind monotonic counters (`SMP/{SESSION}/CERT/{NNNN}`, `AWD`, `LTR`), bulk range reservation (`reserveSequenceRange`), duplicate locks (`certificate_dedupe`), idempotent retry handling, and never-reuse policy for failed/unused reserved numbers.
- **Part F — Immutability & Historical Accuracy:** Immutable snapshot versions (`certificate_versions`, `official_letter_versions`, `certificate_template_versions`) with `allow update, delete: if false`.
- **Part G — Verification Foundation:** Cryptographically random 128-bit hex `verificationId`, collision check, minimal-disclosure index (`allow get: if isActiveMember()`, `allow list: if false`), canonical SHA-256 checksum (integrity only, NOT PKI/DSC).
- **Part H — Privacy & Backup:** 15th backup category `credentials_recognition` in `BACKUP_CATEGORY_CATALOG`; excludes `certificate_verification_index` and `executive_only`/clarification notices; strips `reviewerInternalNote`, `internalCommitteeNote`, `recipientEmailLower`, `handwrittenSignatureUrl`, `signatureDataUri`, `signatureImage`, and `verificationSecret`.
- **Part I — Spark Compatibility:** Zero Blaze/Cloud Functions/Storage/paid API dependencies; bounded cursor pagination (`limit(25)`); zero background listeners.
- **Part J — Testing:** Unit tests, isolated Firestore/Storage rules tests, frontend/functions builds, and permanent Playwright browser regression suite.
- **Part K — Documentation & Checkpoint:** Spec, foundation report, clean local Git checkpoint including `PHASE_5D_3C_CERTIFICATION_AUDIT.md`.
