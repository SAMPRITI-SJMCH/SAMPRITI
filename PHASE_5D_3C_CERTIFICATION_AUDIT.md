# SAMPRITI — Phase 5D.3C (Stage 1): Read-Only Architectural Audit
## Institutional Recognition, Certification & Member Credentials

- **Audit Date:** December 2026
- **Baseline Checkpoint:** `2fcdd6c` (branch `master`)
- **Workspace:** `D:\union`
- **Mode:** Strictly read-only architectural audit (no source code, Firestore rules, packages, or production resources modified)
- **Target Society:** SAMPRITI Journal Society, Shri Jagannath Medical College & Hospital, Puri
- **Hosting / Plan Assumption:** Standalone portal on Firebase Spark (`$0/month`, `STORAGE_UPLOADS_ENABLED = false` in production, `USE_CLOUD_FUNCTIONS = false` by default)

---

## Executive Summary

SAMPRITI already possesses **most of the foundational primitives** needed for a Spark-compatible, no-code Institutional Recognition, Certification & Member Credentials system: client-side A4 PDF generation (`jsPDF`), QR code generation (`qrcode`), transactional session-scoped numbering (`meeting_counters`), immutable version snapshot collections (`allow update, delete: if false`), multi-slot distinct-officer approval workflows (`single` / `joint` / `sequential` / `committee`), non-self-approval rule enforcement (`contribution_claims`), granular permissions with `isRestrictedBuiltInPerm`, a 14-category secret-stripped backup engine, and the Admin Studio Draft → Preview → Publish → Rollback pattern.

What is **missing** is the dedicated **certification, recognition, and official letter domain layer**—specifically: a no-code Certificate Designer, certificate/letter lifecycle state machines, immutable issued credential snapshots, a Member Document Vault, a minimal-disclosure verification index, evidence-based Recognition Records, and Official Letter templates.

**Key Spark Boundary:** Under Spark (`$0/month`), the portal can securely issue, snapshot, store, regenerate (without Cloud Storage), and internally verify credentials. It **cannot** provide cryptographically signed PDFs, legally certified digital signatures, or rate-limited/anti-enumerated public QR verification endpoints without a trusted backend (or Blaze Cloud Functions / external edge worker).

---

## 1. Existing Functionality (Verified in Repository)

| Area | Verified Implementation | Key Source Files |
|---|---|---|
| **Member Profiles & Academic Sessions** | Active `members/{uid}` docs are authoritative over custom claims (`effectiveRole()` in `firestore.rules`). Session isolation via `academic_sessions`. Private data isolated in `members/{uid}/private/{docId}`. | `firestore.rules` (L20–L56), `src/services/db/collections.ts` (L4, L20) |
| **Institutional Designations & Custom Permissions** | Designations are independent of security authority. Current Super Admin = `Assistant Secretary`; serving `Secretary` is a separate account. Granular permissions enforced via `role_definitions` and `isRestrictedBuiltInPerm`. | `firestore.rules` (L58–L160), `src/config/permissionCatalog.ts` (L27–L300) |
| **Competitions, Events & Results** | `events`, `event_templates`, `event_slots`, `public_events`, `form_definitions`, `form_versions`, `event_registrations`, `competition_entries`, `event_entry_links`, `judging_rubrics`, `rubric_versions`, `judge_scores`, `competition_results`, `public_results`. Blind entry UID links are isolated. | `src/services/db/collections.ts` (L8, L24–L36, L47) |
| **Tasks, Projects & Credits** | `tasks`, `task_submissions`, `credit_transactions` (immutable ledger), `workflow_templates`, `workflow_versions`, `projects`, `project_milestones`, `project_updates`, `project_templates`. Atomic reward patterns exist. | `src/services/db/collections.ts` (L9–L11, L22–L23, L48–L51) |
| **Meetings & Attendance** | `meetings`, `meeting_counters` (transactional `SMP/{cycle}/MTG/{NNN}` numbering), `meeting_rsvps`, `meeting_attendance`, `meeting_qr_challenges`, `meeting_minutes`, `meeting_minutes_versions` (immutable, `getAfter()`-coupled), `meeting_resolutions`, `meeting_action_items`, `room_bookings`, `room_usage_registers`. | `src/services/db/collections.ts` (L54–L64), `firestore.rules` (L3150–L3298) |
| **Contribution Portfolios, Claims & Reports** | `contribution_claims` (non-self-approval enforced in rules; revocation requires justification `>= 5` chars; credit stamping restricted to `contributions.credits.approve`), `institutional_reports`, `institutional_report_versions` (immutable), `report_templates` (restricted to `reports.templates.manage`). | `firestore.rules` (L3304–L3425), `src/services/db/collections.ts` (L65–L68) |
| **Client-Side PDF & QR Generation** | `jsPDF ^4.2.1` and `qrcode ^1.5.4` installed. A4 portrait PDF generation with header/footer, draft watermark, page numbers, signature blocks, and governance disclaimer. Formula-safe CSV via `sanitizeCsvCell`. | `package.json`, `src/utils/meetingDocumentExport.ts`, `src/utils/reportDocumentExport.ts` (L1–L151) |
| **Notifications & Safe Routing** | `notifications` collection with strict internal route allowlist `validInternalActionRoute()`. | `firestore.rules` (L179–L185) |
| **Admin Studio Dynamic Configuration** | Draft → Preview → Publish → Rollback via `config_drafts`, `config_published`, `config_versions`. | `src/services/db/collections.ts` (L17–L19) |
| **Backup, Recovery & Handover** | 14-category `BACKUP_CATEGORY_CATALOG` with `sanitizeRecordForExport` (strips passwords/tokens/keys/`phone`/`absenceReason`/`reviewerInternalNote`/`evidenceLinks`), canonical JSON + SHA-256 integrity checksums (explicitly not proof of authenticity). | `src/config/continuityEngine.ts` (L41–L225) |
| **Existing Collections Total** | **70 Firestore collections** defined in `COLLECTIONS`. | `src/services/db/collections.ts` (L3–L74) |

---

## 2. Partially Implemented Functionality

1. **Document Export & Branding:** `reportDocumentExport.ts` supports portrait A4 PDFs with configurable headers/footers/signature labels and watermarks, and `meetingDocumentExport.ts` generates meeting PDFs with QR codes—but there is **no** landscape A4 canvas, border/ornament renderer, dynamic placeholder engine (`{{memberName}}`, `{{sessionLabel}}`, etc.), multi-signatory coordinate layout, or embedded logo/signature image handling designed for certificates.
2. **Public Achievements Projection:** `public_achievements` exists in the CMS layer (`collections.ts` L46) for curated showcase entries, but it is **not** backed by an evidence-verified `recognition_records` approval workflow or revocation linkage.
3. **Immutable Version Pattern:** `meeting_minutes_versions` and `institutional_report_versions` prove the immutable snapshot pattern works in Firestore Rules, including strict `getAfter()` batch verification for minutes. However, there is no generic credential snapshot/supersedence model supporting `Revoked` / `Superseded` states with public-safe minimal verification records.
4. **Sequential Document Numbering:** `meeting_counters/{sessionKey}` handles session-scoped numbering for meetings, but there is no generalized or certificate-scoped counter (`certificate_counters`, `letter_counters`) supporting configurable prefixes (e.g., `SMP/2026-27/CERT/001`, `SMP/2026-27/LTR/001`).
5. **Approval Workflows:** `single`, `joint`, `sequential`, and `committee` approval patterns exist for minutes and reports, but **not** for certificates, recognitions, or official letters.

---

## 3. Missing Functionality

- **No Certificate Domain:** No collections, repositories, UI, or rules for certificate categories, templates, template versions, drafts, approvals, issuance, revocation, supersedence, or archival.
- **No-Code Certificate Designer:** No visual A4 portrait/landscape template editor, border/palette controls, dynamic field binding, signatory block positioning, live preview, template versioning, or test-PDF export.
- **No Bulk Issuance Engine:** No batch draft creation / eligibility preview / duplicate-prevention / transactional numbering loop for events, competitions, projects, or annual active service.
- **No Credential Verification Layer:** No non-guessable verification IDs, verification lookup index, status display (`Valid`, `Revoked`, `Superseded`), or minimal-disclosure verification view.
- **No Member Document Vault:** No personal `/documents` (or `/credentials`) hub consolidating earned certificates, approved recognitions, official letters, and correction requests with zero-Storage PDF regeneration.
- **No Evidence-Based Recognition System:** No `recognition_records` collection supporting nomination, evidence linking, committee review, revocation, and optional opt-in public showcase.
- **No Official Letters Module:** No controlled templates, reference numbering, signatory approvals, or privacy-restricted delivery for recommendation, NOC, appreciation, office-bearer verification, bonafide membership, or disciplinary/clarification notices.
- **No Credential Correction Requests:** No structured workflow allowing members to request spelling, designation, session, or category corrections without mutating immutable issued credentials.
- **No Backup Category for Credentials:** `BACKUP_CATEGORY_CATALOG` (14 categories) does not yet cover certificates, verification index metadata, recognitions, or official letters.
- **No Route Allowlist Entries:** `validInternalActionRoute()` in `firestore.rules` (L183) does not yet include routes for certificates, documents/vault, recognition, or letters.

---

## 4. Reusable Components & Patterns

Reuse directly—do **not** rebuild:

1. **`jsPDF` + `qrcode`** (`package.json`, `src/utils/meetingDocumentExport.ts`, `src/utils/reportDocumentExport.ts`) — client-side A4 PDF + QR rendering with zero Cloud Storage dependency.
2. **`sanitizeCsvCell`** (`src/utils/meetingEngine.ts`) — formula-injection-safe CSV export.
3. **Transactional session counter pattern** (`meeting_counters/{sessionKey}`) — adapt for `certificate_counters/{sessionKey__prefix}` and `letter_counters/{sessionKey__prefix}`.
4. **Immutable snapshot pattern** (`meeting_minutes_versions`, `institutional_report_versions`) — strict `allow update, delete: if false` paired with `getAfter()` state transition checks on the parent doc.
5. **Non-self-approval & justification rules** (`contribution_claims`, `firestore.rules` L3343–L3357) — creator/preparer/recipient cannot approve their own credential; revocation requires a non-empty reason.
6. **`isRestrictedBuiltInPerm`** (`firestore.rules` L73–L83) — gate high-trust capabilities explicitly so regular Secretaries do not inherit them silently.
7. **Multi-slot approval pattern** (`single` / `joint` / `sequential` / `committee`) — reuse directly for certificate, recognition, and letter approvals.
8. **Admin Studio Draft → Preview → Publish → Rollback** (`config_drafts` / `config_published` / `config_versions`) — host certificate category list, numbering formats, governance disclaimer text, and default signatory titles per academic session.
9. **`BACKUP_CATEGORY_CATALOG` & `sanitizeRecordForExport`** (`src/config/continuityEngine.ts`) — extend to a 15th category (`credentials_recognition`) or dedicated categories with secret/private-field stripping.
10. **Authorized data sources for eligibility & autofill:** `members`, `academic_sessions`, `events`, `event_registrations`, `competition_results` (finalized only—never unverified previews), `projects`, `meeting_attendance` (finalized only), `task_submissions` (approved only), `contribution_claims` (approved only), and `credit_transactions` (reference only—**never** auto-issue certificates solely on credit thresholds).

---

## 5. Recommended Architecture

```
Admin Studio (No-Code Config)          Portal Modules (Authenticated)
├── Certificate Designer               ├── /certificates (admin & committee hub)
│   (Templates + Immutable Versions)   ├── /documents    (Member Document Vault)
├── Category & Numbering Config        ├── /recognition  (Nominations & Awards)
└── Session Signatory Assignments      └── /letters      (Official Letters)
          │                                      │
          └──────────────┬───────────────────────┘
                         ▼
         Firestore Collections (Spark-Compatible)
         ├── Template & Counter Layer (versioned, transactional)
         ├── Draft / Approval / Issued Lifecycle Layer (non-self-approval)
         ├── Immutable Snapshot Layer (allow update, delete: if false)
         ├── Minimal Verification Index (keyed by random token ID)
         └── Correction Requests Layer (supersede, never mutate in place)
                         │
                         ▼
         Client-Side Deterministic Renderer (jsPDF + qrcode)
         └── Regenerates PDF from Immutable Snapshot + Template Version
             (Zero Cloud Storage required in Spark mode)
```

### Architectural Principles
- **Snapshot-Driven Regeneration:** Every issued certificate/letter stores an **immutable resolved snapshot** (recipient name, designation, session, event/project title, reference number, issue date, signatory names/titles, template version ID, rendered dynamic fields). PDFs are regenerated deterministically on demand in the browser—no binary PDF storage needed on Spark.
- **Separation of Duties:** Preparation (`prepare`), approval (`approve`), issuance (`issue`), revocation (`revoke`), and template design (`templates.manage`) are independent permissions.
- **No Auto-Issuance on Credits:** Earning credits or completing tasks **suggests eligibility** at most; issuance always requires human review and explicit approval.
- **No In-Place Edits of Issued Credentials:** Corrections create a **new** credential linked via `supersedesCredentialId` / `supersededByCredentialId` and mark the old record `superseded`. Revocations set `status = 'revoked'` with mandatory `revocationReason` and preserve the historical snapshot.
- **Honest Integrity vs. Authenticity:** SHA-256 checksums and QR codes verify **internal portal record consistency**, not cryptographic digital signatures (PKI/DSC). Every generated PDF must carry a clear, configurable footer disclaimer.
- **Governance Separation:** Signatories are assigned **per academic session** by designation/UID (e.g., `Assistant Secretary`, `Secretary`, `Faculty Coordinator`, `Editor-in-Chief`), never hardcoded to `super_admin` or any individual email.

---

## 6. Proposed Firestore Schema

All collections below respect Firestore's **1 MiB document size limit** and **Spark-friendly read/write budgets**.

### 6.1 Certificate Categories & Configuration
Stored inside `config_published/sampriti` (drafted in `config_drafts/sampriti`) under `credentialsConfig`:
- `enabled`: boolean
- `categories[]`: 13 built-in categories + no-code custom categories:
  1. `membership` (Membership Certificate)
  2. `active_service` (Active Service Certificate)
  3. `participation` (Participation Certificate)
  4. `achievement` (Achievement Certificate)
  5. `competition_winner` (Competition Winner Certificate)
  6. `editorial_contribution` (Editorial Contribution Certificate)
  7. `research_contribution` (Research Contribution Certificate)
  8. `publication_contribution` (Publication Contribution Certificate)
  9. `project_completion` (Project Completion Certificate)
  10. `leadership_office_bearer` (Leadership & Office-Bearer Certificate)
  11. `appreciation` (Certificate of Appreciation)
  12. `volunteer_service` (Volunteer / Organizing Service Certificate)
  13. `custom` (Admin-defined custom category keys)
- `numberingFormats`: `{ certificate: 'SMP/{session}/CERT/{seq}', letter: 'SMP/{session}/LTR/{seq}' }`
- `defaultApprovalMode`: `'single' | 'joint' | 'sequential' | 'committee'`
- `sessionSignatories`: map of `sessionId -> [{ slotId, label, designation, uid }]`
- `verificationDisclaimer`: string (rendered in PDF footer)
- `publicVerificationEnabled`: boolean (**default `false`** on Spark until trusted backend exists)

### 6.2 `certificate_templates/{templateId}` & `certificate_template_versions/{versionId}`
- **Parent (`certificate_templates`):** `id`, `name`, `categoryKey`, `kind` (`'certificate' | 'letter'`), `status` (`'draft' | 'active' | 'archived'`), `currentVersion`, `orientation` (`'portrait' | 'landscape'`), `updatedByUid`, `updatedAt`.
- **Immutable Version (`certificate_template_versions`, `allow update, delete: if false`):**
  - `id` (`{templateId}__v{N}`), `templateId`, `versionNumber`, `publishedAt`, `publishedByUid`
  - `layout`: `{ pageSize: 'A4', orientation, margins, themeColors: { primary, accent, background }, borderStyle, fontFamily }`
  - `elements[]`: declarative JSON descriptors only (no HTML/JS, no `dangerouslySetInnerHTML`): text blocks with `{{placeholder}}` allowlist, horizontal rules, corner frames, QR placeholder box, reference number slot, issue date slot
  - `signatorySlots[]`: `{ slotId, label, defaultDesignation, xMm, yMm, widthMm, align }`
  - `assetRefs`: `{ logoAssetKey?, watermarkAssetKey?, sealAssetKey? }` (see Section 9 for Spark asset handling)
  - `footerDisclaimer`: string

### 6.3 `certificate_counters/{sessionKey__prefix}`
- Mirrors `meeting_counters`: `{ sessionId, prefix, nextSeq, updatedAt }`.
- Updated inside `runTransaction()` strictly during **issuance** (never on draft creation) to guarantee gap-minimized, unique sequential reference numbers (`SMP/2026-27/CERT/0001`).

### 6.4 `certificates/{certificateId}` & `certificate_versions/{versionId}`
- **Lifecycle Status:** `draft` → `pending_approval` → `revision_requested` → `approved` → `issued` → (`revoked` | `superseded`) → `archived`.
- **Parent (`certificates`):**
  - `id`, `kind` (`'certificate'`), `categoryKey`, `sessionId`, `sessionLabel`
  - `templateId`, `templateVersionId` (pinned at issuance)
  - `recipientUid` (nullable for external/non-member recipients), `recipientName`, `recipientEmailLower` (restricted read), `recipientDesignation`
  - `sourceRef`: `{ module: 'event' | 'competition' | 'project' | 'meeting' | 'publication' | 'claim' | 'manual', id, label }`
  - `dedupeKey`: deterministic key (e.g., `{categoryKey}__{sessionId}__{sourceId}__{recipientUid}`) — **prevents accidental duplicate issuance**
  - `referenceNumber` (null until `issued`), `verificationId` (random 128-bit base32/hex ID, null until `issued`)
  - `status`, `preparedByUid`, `preparedAt`, `issuedByUid`, `issuedAt`
  - `approvalConfig`: `{ mode, requiredSlots, approvals: [{ slotId, approverUid, approverName, designation, decision, comment, decidedAt }] }`
  - `supersedesId` / `supersededById` (nullable)
  - `revocationReason` (required `>= 5` chars when `revoked`), `revokedByUid`, `revokedAt`
  - `snapshotHashSha256` (integrity check over canonical snapshot JSON)
- **Immutable Snapshot (`certificate_versions`, `allow update, delete: if false`):**
  - Created atomically on `issued` transition (and on `revoked`/`superseded` addendum log, or stored as `eventType: 'issued' | 'revoked' | 'superseded'`).
  - Contains the **complete resolved payload** required to regenerate the exact PDF years later without reading mutable `members`, `events`, or `certificate_templates` documents.

### 6.5 `certificate_verification_index/{verificationId}`
- Keyed **strictly** by non-guessable 128-bit random `verificationId` (never sequential ref number, never UID).
- Contains **minimal disclosure only**:
  - `verificationId`, `referenceNumber`, `status` (`'valid' | 'revoked' | 'superseded'`)
  - `credentialType` (e.g., `'Participation Certificate'`), `categoryLabel`, `sessionLabel`
  - `recipientDisplayName` (or masked/initials if recipient opts out of full name)
  - `title` (event/project/award title), `issuedDate` (YYYY-MM-DD), `revokedDate?`, `revocationSummary?` (sanitized, non-sensitive), `supersededByRef?`
  - `issuerLine` (`'SAMPRITI Journal Society, SJMC&H Puri'`), `snapshotHashSha256`
- **No** email, **no** phone, **no** internal UID, **no** private reviewer notes, **no** evidence links.
- Firestore Rule: `allow list: if false;` (strictly `allow get: if isActiveMember();` on Spark; unauthenticated public `get` only if explicitly enabled AND reviewed—see Section 8).

### 6.6 `recognition_records/{recognitionId}`
- 9 configurable categories: `editorial_excellence`, `research_merit`, `best_contributor`, `leadership_service`, `event_excellence`, `community_outreach`, `innovation_initiative`, `rising_member`, `special_mention` (+ custom admin categories).
- Fields: `id`, `sessionId`, `categoryKey`, `recipientUid`, `recipientName`, `title`, `citation`, `evidenceRefs[]` (links to approved tasks/submissions/claims/projects/publications—no auto-count awards), `nominatedByUid`, `status` (`draft | nominated | under_review | approved | rejected | revoked | archived`), `approvalConfig`, `publicShowcaseOptIn` (boolean), `linkedCertificateId?`, `revocationReason?`.
- Private rationale stored in `recognition_records/{id}/private/{docId}` or restricted fields.

### 6.7 `official_letters/{letterId}` & `official_letter_versions/{versionId}`
- 6 supported letter types:
  1. `recommendation` (Letter of Recommendation)
  2. `noc` (No Objection Certificate)
  3. `appreciation` (Official Appreciation Letter)
  4. `office_bearer_verification` (Office-Bearer Verification Letter)
  5. `bonafide_membership` (Bonafide Membership Letter)
  6. `clarification_notice` (Formal Clarification / Disciplinary Notice — strictly confidential)
- Same lifecycle & immutable snapshot model as certificates, plus `confidentialityLevel` (`'recipient_and_officers' | 'officers_only' | 'executive_only'`).
- Disciplinary/clarification notices are **never** indexed in `certificate_verification_index`.

### 6.8 `credential_correction_requests/{requestId}`
- Fields: `id`, `credentialId`, `credentialKind` (`'certificate' | 'letter' | 'recognition'`), `requestedByUid`, `requestedFields[]` (e.g., `spelling`, `designation`, `session`, `category`), `description`, `supportingNote`, `status` (`open | under_review | approved_superseded | rejected | withdrawn`), `resolvedByUid`, `resolvedAt`, `replacementCredentialId?`.

---

## 7. Permission Matrix

Add these granular keys to `src/config/permissionCatalog.ts` under a new category `'Credentials, Recognition & Letters'`:

| Permission Key | Description | Built-In `super_admin` | Built-In `secretary` | Custom Role | Added to `isRestrictedBuiltInPerm`? |
|---|---|---|---|---|---|
| `certificates.prepare` | Create & edit draft certificates, run eligibility previews | Yes | Yes | Optional | No |
| `certificates.approve` | Sign approval slots (non-self-approval enforced) | Yes | Yes | Optional | No |
| `certificates.issue` | Issue approved certificates & consume sequence counters | Yes | **Explicit grant only** | Optional | **Yes** |
| `certificates.revoke` | Revoke/supersede issued certificates (mandatory reason) | Yes | **Explicit grant only** | Optional | **Yes** |
| `certificates.templates.manage` | Design, version & archive certificate/letter templates | Yes | **Explicit grant only** | Optional | **Yes** |
| `recognition.nominate` | Submit evidence-based recognition nominations | Yes | Yes | Optional | No |
| `recognition.approve` | Approve/reject/revoke recognition records | Yes | **Explicit grant only** | Optional | **Yes** |
| `letters.prepare` | Draft official letters | Yes | Yes | Optional | No |
| `letters.approve` | Approve official letters (non-self-approval enforced) | Yes | Yes | Optional | No |
| `letters.issue` | Issue official letters & access verification index | Yes | **Explicit grant only** | Optional | **Yes** |

**Important Rule Invariants:**
1. Ordinary `member` can **read only their own** issued certificates, letters (excluding `executive_only`), recognitions, and correction requests—never drafts or other members' records.
2. **Non-self-approval:** `request.auth.uid != resource.data.preparedByUid` AND `request.auth.uid != resource.data.recipientUid` for `certificates.approve`, `recognition.approve`, and `letters.approve`.
3. **No silent privilege expansion:** Adding high-trust keys to `isRestrictedBuiltInPerm` ensures the serving Secretary does not automatically receive issuance/revocation/template authority unless explicitly delegated by a custom role.
4. **Route allowlist update:** Extend `validInternalActionRoute()` in `firestore.rules` (L183) to include `certificates|documents|recognition|letters`.

---

## 8. Security & Privacy Risks

| Risk | Severity | Spark / Rules Mitigation | Residual Limit (Requires Trusted Backend) |
|---|---|---|---|
| **Unauthorized issuance / self-issuance** | High | `certificates.issue` in `isRestrictedBuiltInPerm`; non-self-approval & non-self-recipient checks in Firestore Rules. | None for authenticated portal rules. |
| **Tampering with issued PDFs** | High | Client-generated PDFs carry a QR pointing to `verificationId` + explicit disclaimer that PDFs are **not** cryptographically signed. Visual verification relies on checking the live portal record. | True tamper-proof PDFs require server-side PKI/DSC signing (X.509 certificate in a secure backend/KMS). |
| **Public QR verification enumeration / scraping** | High | Use 128-bit random `verificationId` (unguessable); `allow list: if false;` in Firestore Rules; keep `publicVerificationEnabled = false` by default on Spark. | Spark Firestore Rules cannot enforce IP rate limiting, CAPTCHAs, or audit logging on unauthenticated reads. |
| **Unauthenticated Firestore read quota exhaustion** | Medium–High | Keep public unauthenticated `get` disabled by default; require sign-in for verification on Spark unless fronted by a rate-limited edge proxy. | Requires Cloud Functions / Cloudflare Worker with rate limiting. |
| **PII leakage via verification index** | High | Strictly minimal fields (no email, phone, UID, internal notes, or disciplinary notices). | None when enforced via separate `certificate_verification_index` doc. |
| **Duplicate issuance / racing sequence numbers** | Medium | Deterministic `dedupeKey` doc ID (or lock doc `certificate_dedupe/{dedupeKey}`) + `runTransaction()` on `certificate_counters`. | High-contention concurrent bulk batches (50+ simultaneous officers) are smoother on a backend queue. |
| **Unsafe HTML/JS in templates** | High | Declarative JSON element schema only (strict field/type allowlist); zero `dangerouslySetInnerHTML`. | None. |
| **Private rationale leakage in recognitions/letters** | Medium | Isolate `confidentialityLevel == 'executive_only'` and `clarification_notice` strictly from general members and verification index. | None. |
| **Forged bulk issuance** | Medium | Require per-batch review before `pending_approval` → `approved` → `issued`. Never allow issuing unapproved drafts. | Server-side verification of eligibility criteria. |

---

## 9. Spark Compatibility Assessment (`$0/month`)

| Capability | Spark (`$0/month`) Verdict | Notes |
|---|---|---|
| No-code Certificate / Letter Designer | **Fully Feasible** | Pure Firestore JSON + client React canvas + live `jsPDF` preview. |
| Individual PDF & QR Generation | **Fully Feasible** | Uses already-installed `jsPDF` + `qrcode`. Zero server compute, zero Storage. |
| Member Document Vault (zero-Storage PDF regen) | **Fully Feasible** | Regenerates PDF deterministically from immutable `certificate_versions` snapshot. |
| Logos / Seals / Signature Assets | **Feasible with Constraint** | Production has `STORAGE_UPLOADS_ENABLED = false`. Embed small optimized **PNG/SVG-to-PNG data URIs or compressed base64** (`<= 150 KB` each) in `certificate_template_versions` (staying well under Firestore's 1 MiB limit), **or** host public society logos via Firebase Hosting static assets (`/assets/branding/...`). **Never** store private personal handwritten signature images in publicly accessible Hosting folders! |
| Approval Workflows & Immutable Snapshots | **Fully Feasible** | Proven by `meeting_minutes_versions` and `institutional_report_versions`. |
| Session-Scoped Sequential Numbering | **Fully Feasible** | Proven by `meeting_counters` + `runTransaction()`. |
| Bulk Issuance (10–200 certificates) | **Feasible with Chunking** | Chunk in client-side sequential batches of `<= 15–20` records with progress bar and resumable state so browser memory and Firestore contention stay bounded. |
| Authenticated Internal QR Verification | **Fully Feasible** | Signed-in members verify via `/verify/:verificationId` (`allow get: if isActiveMember()`). |
| **Unauthenticated Public QR Verification** | **Restricted / Deferred** | Cannot rate-limit or defend against read-quota abuse on Spark without a trusted proxy. Keep disabled by default. |
| **Cryptographically Signed PDFs (PKI/DSC)** | **Not Feasible on Spark** | Requires server-side private key storage (KMS / Cloud Functions on Blaze). |
| **Server-Side Bulk ZIP of PDFs** | **Client-Side Only (Optional)** | Client can generate sequentially or offer per-file download; server ZIP needs backend compute. |

---

## 10. Cost & Scalability Estimates (Spark `$0/month` Budget)

Firebase Spark daily quotas: **50,000 reads/day**, **20,000 writes/day**, **1 GiB total Firestore storage**, **10 GiB/month Hosting egress**.

Assuming an active academic year issues ~**3 certificates per member** + ~**0.5 official letters** + ~**0.2 recognition records** per member, with ~**1 template version** per category:

| Society Size | Annual Issued Docs (`certs + letters + recognitions`) | Firestore Storage Footprint (~4 KB/issued + snapshot = ~8 KB/credential) | One-Day Bulk Issuance Burst (e.g., Annual Day: 1 cert/member) | Vault PDF Re-downloads (10% active/day) | Spark Quota Fit |
|---:|---:|---:|---:|---:|---|
| **50 members** | ~185 / yr | ~1.5 MB / yr | ~250 writes, ~150 reads | ~15 reads / day | **Comfortable** (< 2% daily quota) |
| **100 members** | ~370 / yr | ~3.0 MB / yr | ~500 writes, ~300 reads | ~30 reads / day | **Comfortable** (< 3% daily quota) |
| **250 members** | ~925 / yr | ~7.4 MB / yr | ~1,250 writes, ~750 reads | ~75 reads / day | **Comfortable** (~6% daily burst) |
| **500 members** | ~1,850 / yr | ~14.8 MB / yr | ~2,500 writes, ~1,500 reads | ~150 reads / day | **Feasible** (~12.5% daily write burst; **chunked batches required** to avoid counter contention) |

### Scalability Bottlenecks & Mitigations
1. **Single Counter Hot-Spot:** For 500 concurrent writes, `runTransaction` on `certificate_counters/{sessionKey__prefix}` serializes retries. **Mitigation:** Bulk issuance reserves a **range** of sequence numbers in **one** transaction (`nextSeq += batchCount`), then writes individual issued docs in parallel chunks of 15–20 (under Firestore's 500-op batch limit).
2. **Signature / Logo Payload Size:** A 150 KB logo duplicated across 1,850 snapshots would waste **~277 MB/year**. **Mitigation:** Store logos/signatures **once** inside `certificate_template_versions/{versionId}` (referenced by ID from snapshots), **never** copy binary/base64 assets into individual `certificates` or `certificate_versions` docs.
3. **Pagination:** Member Document Vault and Admin Certificate List must use cursor pagination (`limit(25)`) and session filters—never unrestricted collection listeners.
4. **Concurrent Duplicate Prevention:** Use deterministic lock doc `certificate_dedupe/{dedupeKey}` created inside the issuance batch/transaction so two officers issuing the same event certificate simultaneously cannot mint duplicates.

---

## 11. Recommended Approval Workflows

Reuse the existing multi-slot approval engine (`single` | `joint` | `sequential` | `committee`):

| Credential Type | Recommended Default Workflow | Non-Self-Approval Rule | Minimum Required Slots |
|---|---|---|---|
| **Participation / Volunteer Certificate** | `single` (Authorized Event/Project Coordinator or Secretary) | Preparer ≠ Approver ≠ Recipient | 1 |
| **Competition Winner / Achievement Certificate** | `joint` (Event Lead + Secretary / Faculty Liaison) | Preparer ≠ Approver ≠ Recipient; requires **finalized** `competition_results` | 2 |
| **Leadership / Office-Bearer Certificate** | `joint` (Serving Secretary + Assistant Secretary / Custodian) | Recipient cannot sign their own slot | 2 |
| **Editorial / Research / Publication Certificate** | `sequential` (Editorial Lead → Secretary) | Requires linked published/approved source | 2 |
| **Recognition Award (`recognition_records`)** | `committee` (minimum 2 distinct approvers) | Nominator ≠ Approver ≠ Recipient | 2 |
| **Bonafide / Appreciation / Verification Letter** | `single` or `joint` (configurable per letter type) | Preparer ≠ Approver ≠ Recipient | 1–2 |
| **Clarification / Disciplinary Notice** | `joint` (executive-only visibility; no verification index) | Never public; confidential archive | 2 |

**Annual Handover Rule:** Signatory slots reference **session assignments** (`config_published/sampriti.credentialsConfig.sessionSignatories`), so when a new Secretary or Assistant Secretary takes over next year, previously issued certificates **retain** the historical signatories who actually approved them.

---

## 12. Administrative Customization Capabilities (No-Code)

Future Secretaries manage everything from Admin Studio without code edits or redeployment:
- Create, rename, reorder, enable/disable, and archive **certificate categories** (13 built-in + custom).
- Create, duplicate, edit, preview, publish, version, and archive **certificate and letter templates** (portrait/landscape A4, borders, theme palette, typography, dynamic `{{placeholder}}` fields, QR placement, signatory slots).
- Configure **reference numbering formats** per session (`SMP/{session}/CERT/{seq}`).
- Assign **default signatories** and **approval modes** (`single` / `joint` / `sequential` / `committee`) per category and academic session.
- Toggle **public verification flag** (locked off / warning shown while on Spark without backend proxy).
- Manage **recognition categories** and citation guidelines.
- Run **test-PDF previews** stamped with a mandatory `SPECIMEN / NOT VALID` watermark (never consumes a counter or creates a verification record).
- Customize **governance disclaimer text** printed on all issued PDFs.

---

## 13. Backup & Recovery Implications

Extend `BACKUP_CATEGORY_CATALOG` (`src/config/continuityEngine.ts`) from **14 categories → 15 categories**:

- **New Category 15:** `credentials_recognition` — *"Certificates, Recognition, Official Letters & Templates"*
  - Included collections: `certificate_templates`, `certificate_template_versions`, `certificate_counters`, `certificates`, `certificate_versions`, `recognition_records`, `official_letters`, `official_letter_versions`, `credential_correction_requests`.
  - **Excluded / Stripped:**
    - `certificate_verification_index` (rebuilt deterministically from issued `certificate_versions` if needed; avoids exposing bulk token lists in routine exports).
    - `official_letters` where `confidentialityLevel == 'executive_only'` unless exported by an active verified Super Admin with explicit opt-in.
    - Private rationale notes (`internalCommitteeNote`, `reviewerInternalNote`) and personal emails stripped by `sanitizeRecordForExport`.
- **Backup Integrity vs. Authenticity:** Continue clearly documenting that SHA-256 checksums verify file integrity, **not** cryptographic authenticity.
- **Recovery Safeguard:** Restored backups must **never** reactivate a `revoked` or `superseded` credential, reset `certificate_counters` below the highest existing issued sequence number, or overwrite immutable `certificate_versions`.

---

## 14. Recommended Implementation Subphases

| Subphase | Scope | Dependencies | Est. Complexity |
|---|---|---|---|
| **5D.3C-A** | **Core Schema, Permissions & Rules Foundation:** New collections in `collections.ts`, 10 permission keys (`isRestrictedBuiltInPerm`), `credentialsConfig` in `defaultPortalConfig.ts`, `firestore.rules` (non-self-approval, immutable snapshots, route allowlist, `allow list: if false` on verification index), unit + rules tests. | Audit approval | Medium |
| **5D.3C-B** | **No-Code Certificate & Letter Designer:** `/admin/certificates` template editor (portrait/landscape A4, declarative JSON elements, `{{placeholder}}` allowlist, border styles, session signatories, versioning, `SPECIMEN` test-PDF preview via `jsPDF` + `qrcode`). | 5D.3C-A | Medium–High |
| **5D.3C-C** | **Issuance Engine & Lifecycle:** Individual + chunked bulk issuance with range-reserved `certificate_counters`, `certificate_dedupe` locks, multi-slot approval workflows, immutable `certificate_versions`, mandatory-reason revocation, supersedence links, internal notifications. | 5D.3C-B | High |
| **5D.3C-D** | **Member Document Vault & Internal Verification:** `/documents` personal vault (zero-Storage PDF regen from immutable snapshots, tabs for Certificates / Recognitions / Letters / Requests), correction request workflow, authenticated `/verify/:verificationId` lookup view. | 5D.3C-C | Medium |
| **5D.3C-E** | **Recognition & Official Letters + Backup Integration:** `/recognition` (9 categories, evidence-based nominations, committee approvals, optional `public_achievements` opt-in), `/letters` (6 types, confidentiality tiers), 15th backup category (`credentials_recognition`), Handbook updates, full Playwright E2E acceptance suite. | 5D.3C-D | Medium |

---

## 15. Acceptance Testing Plan

1. **Unit Tests (`vitest`):**
   - Placeholder renderer allowlist (blocks HTML/script injection and unknown keys).
   - Reference numbering formatter & range reservation math.
   - Canonical snapshot SHA-256 checksum determinism.
   - Duplicate `dedupeKey` generation across individual & bulk drafts.
   - Revocation / supersedence state transition guards.
   - CSV formula sanitization on exported credential registers.
   - Verification minimal-disclosure serializer (asserts zero PII/UID/email leakage).
2. **Firestore Security Rules Tests (`@firebase/rules-unit-testing`):**
   - Non-self-approval & non-self-recipient enforcement on `certificates`, `recognition_records`, `official_letters`.
   - `isRestrictedBuiltInPerm` denies serving `secretary` from issuing/revoking/managing templates unless explicitly granted.
   - Ordinary member cannot read drafts, other members' credentials, or `executive_only` letters.
   - Immutable `certificate_versions`, `certificate_template_versions`, `official_letter_versions` reject `update` and `delete`.
   - `certificate_verification_index` rejects `list` queries and restricts `get` appropriately.
   - Revocation fails without non-empty `revocationReason` (`>= 5` chars).
   - Backup sanitization excludes executive-only notices and verification token lists.
3. **Playwright E2E Browser Tests (Permanent Infrastructure):**
   - Super Admin (`Assistant Secretary`) creates & versions a landscape certificate template and exports a `SPECIMEN` test PDF.
   - Separate serving `Secretary` prepares a draft certificate, submits for approval, and verifies self-approval is blocked.
   - Authorized approver signs, issuer issues (consuming sequence counter once), and recipient immediately downloads the regenerated PDF from `/documents`.
   - Duplicate issuance attempt for same recipient/source/session is blocked cleanly.
   - Revocation requires reason and immediately updates verification view status to `Revoked`.
   - Correction request creates a superseding credential while preserving the old snapshot as `Superseded`.
   - Evidence-based recognition nomination → committee approval → opt-in showcase works across distinct accounts.
   - Responsive mobile checks on `/documents` and `/verify/:id`.

---

## 16. Features That Should Be Deferred

1. **Cryptographically Signed PDFs (PKI / X.509 / DSC):** Requires server-side private key vault (KMS / trusted backend); cannot run safely on Spark or in the browser.
2. **Unauthenticated Public QR Verification Endpoint (`verify.sampriti.live`):** Deferred until a rate-limited trusted backend (Cloud Function / edge worker) is approved to prevent read-quota abuse and enumeration.
3. **Physical / Digital Member ID Cards:** Explicitly out of scope for Phase 5D.3C.
4. **Automated Issuance Based on Credit Thresholds:** Explicitly discouraged to avoid gaming and unhealthy competition; issuance stays evidence-based and human-approved.
5. **Cloud Storage Binary PDF Archiving:** Deferred—snapshot-based client PDF regeneration removes any need for paid Cloud Storage on Spark.
6. **Direct CMS Redesign / `sampriti.live` Integration:** Preserved for Stage 3 once the original website source is inspected.

---

## 17. Independent Recommendations for Improvement

1. **Reserve Sequence Ranges in Bulk Issuance:** Rather than running one Firestore transaction per certificate during Annual Day (e.g., 250–500 awards), reserve `nextSeq .. nextSeq + N - 1` in a **single** transaction and emit issued docs in parallel batches of 15–20. This prevents transaction retry storms and cuts write contention dramatically.
2. **Asset Deduplication via Template Versions:** Keep compressed logos/seals (`<= 150 KB` PNG) strictly inside `certificate_template_versions` rather than duplicating them inside every issued `certificate_versions` snapshot—saving hundreds of megabytes over multi-year operation.
3. **Strict Opt-In for Handwritten Signatures:** Never store personal handwritten signature images in public Hosting paths or unencrypted backups. Prefer **typed verified officer approval stamps** (`Digitally Approved in Portal by <Name>, <Designation> on <Date>`) for Spark deployments, with optional uploaded signature image strictly restricted to private/authenticated template versions.
4. **Recipient Name Lock Notice:** Before a batch of certificates moves to `pending_approval`, display a "Verify Recipient Spelling" checklist step so 95% of correction requests are avoided before issuance.
5. **Honest QR Caption:** Print *"Scan or visit portal to confirm record status (internal society record — not a PKI-signed certificate)"* directly beneath the QR code to set accurate institutional expectations for recipients and external verifiers.
6. **Unify `validInternalActionRoute()` Test Coverage:** Add a single source-of-truth route list test ensuring every new route (`/certificates`, `/documents`, `/recognition`, `/letters`, `/verify`) stays synchronized between React Router and `firestore.rules`.

---

*End of Phase 5D.3C Stage 1 Read-Only Architectural Audit. No source files, security rules, packages, or production resources were modified. Awaiting owner approval before beginning Subphase 5D.3C-A.*
