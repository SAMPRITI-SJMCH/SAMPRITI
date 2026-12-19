# SAMPRITI — Phase 5D.3C-C Issuance Report
## Certificate Issuance Engine, Approval Workflows, Bulk Generation & Institutional Register

- **Baseline Checkpoint:** `5c2926f` (branch `master`)
- **Workspace:** `D:\union`
- **Scope:** Subphase 5D.3C-C only (no vault UI, no awards/letters UI, no public verification, no production changes)

---

## 1. Security Preflight & Enforcement Boundaries

| Control | Enforced By | Verified Location |
|---|---|---|
| Least-privilege reads on `certificate_templates`, `certificate_template_versions`, `certificate_batches`, `certificates` | **Firestore Security Rules** | `firestore.rules` |
| Approver cannot modify certificate content (`title`/`citation`/`templateVersionId`) while approving | **Firestore Security Rules (`affectedKeys().hasOnly(...)`)** | `firestore.rules` |
| Non-self-approval (`preparedByUid != auth.uid`) & non-self-recipient (`recipientUid != auth.uid`) | **Firestore Rules + Engine + Transaction** | `firestore.rules`, `credentialsEngine.ts`, `credentials.repo.ts` |
| High-trust keys (`certificates.issue`, `certificates.revoke`, `certificates.templates.manage`) blocked from default `secretary` | **Firestore Rules (`isRestrictedBuiltInPerm`)** | `firestore.rules` |
| Strictly monotonic session reference counters (never decremented/reused) | **Firestore Rules (`nextSeq > resource.data.nextSeq`) + Transaction** | `firestore.rules`, `credentials.repo.ts` |
| Immutable issued snapshots (`certificate_versions`) & dedupe locks (`certificate_dedupe`) | **Firestore Rules (`allow update, delete: if false`)** | `firestore.rules` |
| Internal verification anti-enumeration (`allow list: if false`, `allow get: if isActiveMember()`) | **Firestore Rules** | `firestore.rules` |
| Mandatory revocation reason (`>= 5` chars) & no reactivation of `revoked` docs | **Firestore Rules + Transaction** | `firestore.rules`, `credentials.repo.ts` |
| Multi-slot quorum count across arbitrary-length `approvalSlots` array | **Application Transaction + Policy** | Honest limit: requires fixed-slot rules or trusted backend for full DB-level quorum verification |
| Cryptographic digital signatures (PKI/DSC) & unauthenticated public QR endpoint | **Deferred (Trusted Backend Required)** | Explicitly disabled on Spark (`publicVerificationEnabled: false`) |

## 2. Implemented Capabilities & Acceptance Matrix
- **Certificate Issuance Centre (`/certificates`, lazy-loaded & guarded):** Overview, Individual Wizard (member + external non-member), Bulk UTF-8 CSV Preparation, Approvals Queue, Approved & Ready, Institutional Register (search/filter/CSV export/PDF regen/revoke), Internal Verification (minimal disclosure), Batch History.
- **CSV Engine (`certificateIssuanceEngine.ts`):** RFC-4180 quoted UTF-8 CSV parsing, row-level validation, formula-safe error CSV export, duplicate detection distinguishing identical external names via `registrationRef`/`contactEmail`, script warnings (Odia/Hindi).
- **Eligibility Guardrails:** Registration alone and CMS technical roles are explicitly **ineligible**; requires verified attendance, finalized competition results, or approved contributions.
- **Backup Coverage (`continuityEngine.ts`):** `credentials_recognition` (15th category) now includes `certificate_batches` and `certificate_dedupe` alongside templates, versions, counters, certificates, snapshots, recognitions, letters, and correction requests.

## 3. Spark Capacity Estimates (`$0/month`: 50k reads / 20k writes / 1 GiB)

| Recipients | Est. Writes | Est. Reads | Est. Storage | Safe Chunk Size | Spark Daily Write % |
|---:|---:|---:|---:|---:|---:|
| 10 | 54 | 60 | 45 KB | 10 | 0.3% |
| 50 | 256 | 280 | 220 KB | 15 | 1.3% |
| 100 | 510 | 540 | 440 KB | 15 | 2.6% |
| 250 | 1,270 | 1,320 | 1,100 KB | 20 | 6.4% |
| 500 | 2,540 | 2,620 | 2,200 KB | 20 | 12.7% |

## 4. Exact Observed Test Results
- `npm run typecheck` — **PASS (0 errors)**
- `npm run test:unit` — **PASS (79/79 tests across 7 files; +4 new tests in `certificateIssuance.test.ts`)**
- `npm --prefix functions run build` — **PASS (0 errors)**
- `npm run build` — **PASS (`built in 21.34s`; lazy chunks: `CertificatesPage` 10.47 kB gzip, `certificatePdfRenderer` 15.44 kB gzip, `CertificateStudioTab` 7.23 kB gzip, `CertificateDesignerPage` 15.17 kB gzip)**
- `npx firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` — **PASS (56/56: 46 Firestore + 10 Storage; `certificate_batches` rules & approver content-lock verified)**
- `npm run test:browser` — **PASS (60/60 desktop + mobile Playwright tests in 7.6m, including 4/4 new `certificateIssuance.spec.ts` tests; total: 195/195 automated tests passing across unit, rules, and browser suites)**
  - Note: An earlier run saw 59/60 due to a transient Firestore Emulator commit stall (`14,025.8 ms` on `[mobile] workflows.spec.ts:57` during concurrent room-booking contention). Clean rerun passed all 60/60 with zero code or assertion changes.
