# SAMPRITI — Phase 5D.3C-A Foundation Report
## Core Certification Schema, Permissions & Governance Foundation

- **Baseline Checkpoint:** `2fcdd6c` (branch `master`)
- **Workspace:** `D:\union`
- **Scope:** Subphase 5D.3C-A only (foundation layer; no designer/vault UI, no production changes, no deployment)

---

## 1. Implemented Architecture

- **Types & Schemas (`src/types/domain.ts`):** Added `CredentialKind`, `CredentialLifecycleStatus`, `CredentialApprovalMode`, `OfficialLetterType`, `LetterConfidentialityLevel`, `RecognitionStatus`, `CredentialCorrectionStatus`, `CredentialsConfigSettings`, `CertificateTemplateRecord`, `CertificateTemplateVersion`, `CertificateCounterRecord`, `CredentialDedupeLock`, `CertificateRecord`, `CertificateSnapshotVersion`, `CredentialVerificationIndexRecord`, `RecognitionRecord`, `OfficialLetterRecord`, `OfficialLetterSnapshotVersion`, `CredentialCorrectionRequest`. Extended `PublishedPortalConfiguration` with optional `credentialsConfig` and `BackupCategoryId` with `'credentials_recognition'`.
- **Collections (`src/services/db/collections.ts`):** Registered 11 new Firestore collections (bringing total from 70 to **81 collections**).
- **Backward-Compatible Config (`src/config/defaultPortalConfig.ts`):** Added `DEFAULT_CREDENTIALS_CONFIG` (13 built-in certificate categories, 9 recognition categories, session-scoped `sessionSignatories`, numbering formats `CERT`/`AWD`/`LTR`, governance disclaimer, and fail-safe `publicVerificationEnabled: false` on Spark).
- **Pure Domain Engine (`src/utils/credentialsEngine.ts`):** Implemented lifecycle transition guards, approval mode & quorum validation, non-self-approval/non-self-recipient/distinct-approver enforcement, content-revision approval invalidation, monotonic sequence formatting & bulk range reservation, deterministic `dedupeKey` builder, 128-bit CSPRNG `verificationId` generator, canonical SHA-256 checksum, minimal-disclosure verification serializer, declarative template element allowlist validator (blocks HTML/JS and unknown `{{placeholders}}`), and standard-backup letter confidentiality filter.
- **Paginated Spark Repository (`src/services/db/credentials.repo.ts`):** Cursor-paginated, on-demand Firestore operations (`listCertificateTemplates`, `saveCertificateTemplateDraft`, `publishCertificateTemplateVersion`, `allocateCredentialReferenceRange`, `issueApprovedCertificate` with idempotent retry + dedupe lock + collision check, `listCertificatesForMember`, `getVerificationIndexRecord`, `listRecognitionRecords`, `listOfficialLettersForMember`, `getOfficialLetterSnapshot`, `listCorrectionRequests`). Zero persistent background listeners.

## 2. Complete Permission Matrix

| Permission Key | Built-In `super_admin` | Built-In `secretary` | Built-In `member` | Custom Role | In `isRestrictedBuiltInPerm`? |
|---|---|---|---|---|---|
| `certificates.prepare` | Yes | Yes | No | Optional | No |
| `certificates.approve` | Yes | Yes | No | Optional | No |
| `certificates.issue` | Yes | **No (explicit grant only)** | No | Optional | **Yes** |
| `certificates.revoke` | Yes | **No (explicit grant only)** | No | Optional | **Yes** |
| `certificates.templates.manage` | Yes | **No (explicit grant only)** | No | Optional | **Yes** |
| `recognition.nominate` | Yes | Yes | No | Optional | No |
| `recognition.approve` | Yes | **No (explicit grant only)** | No | Optional | **Yes** |
| `letters.prepare` | Yes | Yes | No | Optional | No |
| `letters.approve` | Yes | Yes | No | Optional | No |
| `letters.issue` | Yes | **No (explicit grant only)** | No | Optional | **Yes** |

**Why 10 keys (without extra bloat):** Viewing own issued credentials is intrinsic to active membership; reviewing vs. signing is scoped inside `*.approve` with non-self-approval enforced; recognition policies and session signatories are governed via existing `config.edit_draft` + `super_admin` published configuration custody so custom roles cannot silently alter institutional governance. Project Coordinators, Team Leaders, Task Reviewers, Editors, Event Organizers, and ordinary members receive **zero** implicit certification authority.

## 3. Document Lifecycle & Transition Matrix

### Certificates & Official Letters (`CredentialLifecycleStatus`)
| From | Allowed Next States | Rule/Engine Guard |
|---|---|---|
| `draft` | `draft`, `pending_approval`, `archived` | Preparer only; `referenceNumber` and `verificationId` remain `null` |
| `pending_approval` | `pending_approval`, `revision_requested`, `approved`, `draft` | Approver ≠ Preparer ≠ Recipient; `contentRevision` unchanged; distinct officers required |
| `revision_requested` | `revision_requested`, `draft`, `pending_approval`, `archived` | Material edits increment `contentRevision` and invalidate all prior approval slots |
| `approved` | `approved`, `issued`, `draft`, `revision_requested` | Issuance requires `certificates.issue`/`letters.issue` + `approvedContentRevision == contentRevision` |
| `issued` | `revoked`, `superseded`, `archived` | Revocation requires `revocationReason >= 5` chars; supersession requires `supersededById` |
| `revoked` | `archived` | **Permanent — cannot be reactivated** |
| `superseded` | `archived` | Original snapshot preserved permanently |
| `archived` | `archived` | Read-only historical archive |

### Recognition Records (`RecognitionStatus`)
`draft` → `nominated` → `under_review` → (`approved` | `rejected` | `nominated`) → (`revoked` | `archived`). Revocation requires reason `>= 5` chars and is irreversible.

## 4. Security Guarantees

- Active Firestore membership (`members/{uid}.status == 'active'`) is always authoritative; suspended members get zero permissions even with a custom role.
- `isRestrictedBuiltInPerm` prevents built-in `secretary` and ordinary roles from issuing, revoking, managing templates, approving recognitions, or issuing letters without explicit grant.
- Strict non-self-approval and non-self-recipient enforcement in both `credentialsEngine.ts` and `firestore.rules`.
- Monotonic reference counters (`request.resource.data.nextSeq > resource.data.nextSeq` in `firestore.rules`) prevent resetting or reusing issued/reserved numbers.
- Immutable snapshot collections (`certificate_template_versions`, `certificate_versions`, `official_letter_versions`, `certificate_dedupe`) enforce `allow update, delete: if false`.
- `certificate_verification_index` enforces `allow get: if isActiveMember()` and `allow list: if false` (zero unauthenticated exposure, zero bulk enumeration).
- `official_letters` with `confidentialityLevel == 'executive_only'` are strictly isolated to `isSuperAdmin()` (hidden from both ordinary members and regular serving Secretaries).
- `validInternalActionRoute()` updated to allow `/certificates`, `/documents`, `/recognition`, `/letters`, `/verify` (alongside `/contributions` and `/reports`).

## 5. Remaining Trusted-Backend Limitations

1. **Cryptographic Digital Signatures (PKI / X.509 / DSC):** Client-side SHA-256 checksums verify internal record integrity only, **not** legal or cryptographic authenticity against forged PDFs.
2. **Unauthenticated Public QR Verification:** Spark Firestore Rules cannot enforce IP rate limiting, CAPTCHA, or abuse telemetry on unauthenticated `get` requests. `publicVerificationEnabled` is fail-safe locked to `false` until a trusted backend proxy is approved.
3. **High-Contention Concurrent Bulk Issuance:** Range reservation mitigates contention dramatically, but server-side task queues are needed for truly massive simultaneous multi-officer bursts.
4. **Unused Reserved Numbers After Failed Bulk Operations:** Because counters are strictly monotonic and never decremented, any sequence number reserved for a bulk batch that fails mid-way remains permanently **unissued/gap** rather than being reused. This preserves auditability and prevents accidental double-assignment.

## 6. Firestore Collection & Index Requirements

**New Collections (11):** `certificate_templates`, `certificate_template_versions`, `certificate_counters`, `certificate_dedupe`, `certificates`, `certificate_versions`, `certificate_verification_index`, `recognition_records`, `official_letters`, `official_letter_versions`, `credential_correction_requests`.

**Composite Indexes Added (`firestore.indexes.json`):**
- `certificate_templates`: `(kind ASC, status ASC, updatedAt DESC)`
- `certificates`: `(recipientUid ASC, status ASC, updatedAt DESC)`
- `recognition_records`: `(sessionId ASC, recipientUid ASC, updatedAt DESC)`
- `official_letters`: `(recipientUid ASC, confidentialityLevel ASC, status ASC, updatedAt DESC)`
- `credential_correction_requests`: `(requestedByUid ASC, updatedAt DESC)`

## 7. Spark Compatibility (`$0/month`)

- Zero Cloud Functions, Cloud Storage, paid APIs, external PDF services, or Blaze dependencies added.
- All queries are cursor-paginated and on-demand (zero permanent listeners).
- Snapshots stay well under Firestore's 1 MiB limit by storing declarative JSON layout and referencing logos/seals once in `certificate_template_versions` instead of duplicating binary assets per issued certificate.

## 8. Backup & Recovery Coverage

Added 15th backup category **`credentials_recognition`** to `BACKUP_CATEGORY_CATALOG` (`src/config/continuityEngine.ts`):
- **Included:** `certificate_templates`, `certificate_template_versions`, `certificate_counters`, `certificates`, `certificate_versions`, `recognition_records`, `official_letters`, `official_letter_versions`, `credential_correction_requests`.
- **Intentionally Excluded / Stripped:** `certificate_verification_index` (rebuilt from issued snapshots; avoids dumping token lists), `executive_only` letters & `clarification_notice` letters (`isOfficialLetterAllowedInStandardBackup`), plus stripped fields: `reviewerInternalNote`, `internalCommitteeNote`, `recipientEmailLower`, `handwrittenSignatureUrl`, `signatureDataUri`, `signatureImage`, `verificationSecret`.

## 9. Exact Observed Test Results

- `npm run typecheck` — **PASS (0 errors)**
- `npm run test:unit` — **PASS (66/66 tests across 5 files; +8 new tests in `tests/unit/credentialsEngine.test.ts`, updated `stage26Continuity.test.ts` category count 14 → 15)**
- `npm run build` — **PASS (`built in 23.45s`)**
- `npm --prefix functions run build` — **PASS (0 errors)**
- `npx firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` — **PASS (56/56 tests: 46 Firestore + 10 Storage; +1 comprehensive Phase 5D.3C-A suite)**
- `npm run test:browser` — **PASS (50/50 tests across desktop & mobile in 5.0m)**
- **Total Verified Automated Tests:** **172 / 172 PASS**

## 10. Remaining Risks & Deferred Work

- Visual no-code Certificate & Letter Designer UI (`5D.3C-B`).
- Bulk/individual issuance UI (`5D.3C-C`).
- Member Document Vault UI & authenticated `/verify/:verificationId` lookup page (`5D.3C-D`).
- Recognition & Official Letters UI (`5D.3C-E`).
- Unauthenticated public verification proxy and PKI/DSC signing (deferred pending trusted backend approval).
