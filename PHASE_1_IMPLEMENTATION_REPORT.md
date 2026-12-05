# Phase 1 Implementation Report — Security Hardening & Architectural Preparation

**Project:** SAMPRITI Independent Society Management Portal  
**Target Firebase Project:** `union-management-system-e455e` (Spark Plan)  
**Pre-Implementation Git Checkpoint:** Tag `pre-phase-1-security` (commit `d096046`)  
**Deployment Status:** **NOT DEPLOYED** (Stopped prior to production deployment, awaiting user approval)

---

## 1. Executive Summary

Phase 1 security hardening, architectural preparation, and full local emulator verification have been completed in `d:\union` while preserving the existing UI/design, Firebase Spark compatibility, and existing Firestore records. All TypeScript checks, production frontend/Cloud Functions builds, business-logic unit tests, and **all 16 isolated Firebase Emulator security rules tests** (`12` Firestore + `4` Storage) pass after all fixes. No paid Blaze services were enabled, no live Firebase IAM changes were made, no production deployment was performed, and the live SAMPRITI journal website was not modified.

---

## 2. Modified and Created Files

### Security Rules, Indexes & Test Config
- `firestore.rules` — Hardened authorization across members, private PII subcollections, enrollment requests, invites, tasks, submissions, credit ledger, notifications, audit logs, and bootstrap settings. Evaluates live `members/{uid}` status/role authoritatively when present (falling back to custom claims if absent) so secretary demotions and account suspensions take effect immediately even on Spark.
- `storage.rules` — Added single-evaluation cross-service Firestore lookup (`firestore.get(/databases/(default)/documents/members/$(request.auth.uid))`) alongside Firebase Auth Custom Claims so Storage rules work securely on Spark (`(default)` database) without hitting cross-service evaluation limits, and restricted profile/task brief/event reads to active members.
- `firestore.indexes.json` — Added composite indexes for `members` (`role + status`, `status + stats.totalCredits`, `role + stats.totalCredits`) and `enrollment_requests` (`status + requestedAt`).
- `functions/.env` *(gitignored)* — Preserved `BOOTSTRAP_SUPER_ADMIN_EMAIL=admin@example.org` and updated header comment to reference `union-management-system-e455e` (no raw credentials exposed).
- `package.json` & `package-lock.json` — Added `vitest` and `@firebase/rules-unit-testing@^4.0.1` (compatible with `firebase@^11.0.0`) to `devDependencies`, plus `test`, `test:unit`, and `test:rules` scripts.
- `vitest.config.ts` *(new)* — Configured `@` alias, `tests/**/*.test.ts` discovery, and `fileParallelism: false` so rule suites targeting the shared local emulator execute sequentially without cross-file state races.

### Data Models, Governance Guards & Backend Parity (Spark + Cloud Functions)
- `src/types/domain.ts` — Added `EnrollmentRequest`, `EnrollmentRequestStatus`, `PrivateContactInfo`, `BootstrapConfigInfo`, and `registrationMode: 'invite_only' | 'open'` on `PortalConfigSettings`.
- `src/services/db/collections.ts` — Added `ENROLLMENT_REQUESTS: 'enrollment_requests'`.
- `src/services/db/admin.repo.ts` — Set `DEFAULT_PORTAL_CONFIG.registrationMode` to `'invite_only'` and added `subscribeBootstrapInfo`.
- `src/services/db/members.repo.ts` — Added `subscribeMemberPrivateContact`, `subscribeEnrollmentRequests`, and `subscribeOwnEnrollmentRequest`.
- `src/services/functions/governanceGuards.ts` *(new)* — Extracted pure `assertRoleStatusChangeAllowed` guard shared by Spark logic and unit tests to block non-Super-Admin role assignment and prevent demoting or suspending the last active Super Admin.
- `src/services/functions/sparkFallback.ts` — Reconciled Spark authorization & workflow parity (`invite_only` default, single-use `bootstrap` lock, `submitEnrollmentRequest`, `reviewEnrollmentRequest`, `members/{uid}/private/contact` isolation, `secretaryMaxAwardPerAction` caps, already-approved immutability, secretary deduction block, last-active Super Admin guard, and `transferSuperAdminSuccession`).
- `functions/src/helpers.ts` — Added `ENROLLMENT_REQUESTS` collection constant.
- `functions/src/index.ts` — Reconciled `syncSelfMemberProfile`, `reviewTaskSubmission`, and `assignMemberRole` (including last-active Super Admin suspension guard), plus added `submitEnrollmentRequest`, `reviewEnrollmentRequest`, and `transferSuperAdminSuccession` (verifying `emailVerified === true` via Admin Auth before promoting).
- `src/services/functions/backendApi.ts` — Exposed `submitEnrollmentRequest`, `reviewEnrollmentRequest`, and `transferSuperAdminSuccession` wrappers.
- `src/services/storage/storage.service.ts` — Added actionable error reporting for `storage/unauthorized` and `storage/bucket-not-found` / `storage/unknown`.

### Auth Gate, Access UI & Admin Controls (Existing Design Preserved)
- `src/contexts/AuthContext.tsx` — Added `'pending_approval'` gate state for uninvited sign-ins under `invite_only` mode.
- `src/components/auth/AccessStates.tsx` — Added `PendingApprovalScreen`.
- `src/App.tsx` — Wired `gateState === 'pending_approval'` to `<PendingApprovalScreen />`.
- `src/contexts/PortalDataContext.tsx` — Subscribed pending `enrollmentRequests` (staff) and `bootstrapInfo` (`super_admin`).
- `src/pages/MembersDirectoryPage.tsx` — Added **Pending Access Requests** staff review panel.
- `src/pages/MemberProfilePage.tsx` — Added `members/{uid}/private/contact` phone read/edit restricted to owner and staff (preserving fallback read of legacy `member.phone`).
- `src/pages/AdminSettingsPage.tsx` — Added **Member Registration Mode** (`invite_only` / `open`) policy setting and **Super Admin Succession & Institutional Ownership** controls.

### Tooling, Documentation & Test Suites
- `scripts/bootstrap-super-admin.mjs` — Initializes `registrationMode: 'invite_only'` and locks `system_settings/bootstrap`.
- `scripts/sync-custom-claims.mjs` *(new)* — Optional Admin SDK helper to sync Firestore roles to Firebase Auth Custom Claims on Spark.
- `docs/FIREBASE_SETUP.md` — Documented Node.js 22 LTS, Java JDK 21 LTS, isolated emulator testing, Spark Storage capabilities/limitations, and invite-only flow.
- `tests/unit/businessLogic.test.ts` *(new)* — 11 pure TypeScript tests covering defaults, event lifecycle computation, upload MIME/size validation, timestamps, and last-active Super Admin governance guards.
- `tests/rules/firestore.rules.test.ts` *(new)* — 12 isolated emulator tests (`demo-sampriti-rules-test`) covering every role and Phase 1 authorization requirement.
- `tests/rules/storage.rules.test.ts` *(new)* — 4 isolated emulator tests (`demo-sampriti-rules-test`) verifying Spark cross-service lookups, peer isolation, suspended-user denial, and immediate secretary revocation.

---

## 3. Emulator Verification & Root-Cause Issues Resolved

Java JDK 21 LTS (`openjdk version "21.0.13.1" 2026-11-17 LTS`, Eclipse Temurin) is installed and verified locally alongside Firebase CLI (`singleProjectMode: true`, offline demo project `demo-sampriti-rules-test`, emulators on `127.0.0.1:8080` and `127.0.0.1:9199` — zero connection to production `union-management-system-e455e`).

Two real technical issues uncovered during initial emulator runs were fixed **without weakening any security check**:

1. **`storage.rules` cross-service lookup budget on staff uploads:** `isStaff()` previously evaluated `effectiveRole() == 'super_admin' || effectiveRole() == 'secretary'`, triggering repeated `firestore.exists` / `firestore.get` expressions when checking secretary uploads on `/events/{eventId}/{folder}/{fileName}` and failing with `storage/unauthorized`. Simplifying `isStaff()` to `effectiveRole() in ['super_admin', 'secretary']` and `isActiveMember()` to `effectiveRole() in ['super_admin', 'secretary', 'member']` cut cross-service calls cleanly while tightening token-claim handling so `members/{uid}` status/role is authoritative whenever the member doc exists.
2. **Vitest cross-file emulator race & immediate revocation parity:** Because both `firestore.rules.test.ts` and `storage.rules.test.ts` clean the single emulated database in `beforeEach`, Vitest's default `fileParallelism: true` caused intermittent state wipes mid-test. Disabling cross-file parallelism (`fileParallelism: false` in `vitest.config.ts`) and updating `effectiveRole()` in both `firestore.rules` and `storage.rules` to prioritize live `members/{uid}` status/role immediately resolved stale-claim secretary retention and test races.

### Final Verification Matrix

| Check | Command | Result | Scope & Coverage |
| :--- | :--- | :--- | :--- |
| TypeScript Typecheck | `npm run typecheck` | **Passed** (`exit 0`) | Strict check across `src/` |
| Production Frontend Build | `npm run build` | **Passed** (`exit 0`) | `tsc -b && vite build` |
| Cloud Functions Build | `npm --prefix functions run build` | **Passed** (`exit 0`) | `tsc` inside `functions/` |
| Unit & Governance Tests | `npm run test:unit` | **Passed (11/11)** | `tests/unit/businessLogic.test.ts` (including `assertRoleStatusChangeAllowed` last-Super-Admin guard) |
| Firestore Rules Suite | `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"` | **Passed (12/12)** | Unauthenticated, uninvited/invite-only, pending enrollment + staff approval, invite single-claim replay prevention, secretary invite restriction, single-use bootstrap lock, Super Admin succession, outgoing secretary revocation (even with stale token claim), private PII isolation + legacy record compatibility, cross-member/approved task immutability, credit caps/deterministic IDs/actor spoofing, notifications & audit log integrity |
| Storage Rules Suite | *(same isolated emulator run)* | **Passed (4/4)** | Spark cross-service `(default)` role resolution, suspended/unauthenticated blocks, member upload rejection on event paths, owner/staff isolation on `task_submissions`, and immediate outgoing secretary revocation despite stale claims |

---

## 4. Backward Compatibility & Deployment Impact Analysis

### Existing Firestore Records Compatibility
- **Existing active `members/{uid}` records** remain active under `registrationMode: 'invite_only'`.
- **Legacy `members/{uid}.phone` fields:** Reads continue unaffected (`MemberProfilePage` reads `privateContact?.phone ?? member.phone`), and profile updates on permitted fields (`name`, `designation`, `batchOrDepartment`, `bio`, `avatarUrl`, `avatarStoragePath`) succeed without touching root `phone`. Newly created profiles exclude `phone` from public `members/{uid}` and store phone strictly in `members/{uid}/private/contact`.
- **Existing `tasks`, `task_submissions`, `credit_transactions`, `events`, `teams`, `announcements`, `notifications`, and `audit_logs`:** Compatible without destructive migration. Secretaries cannot approve already-`approved` submissions or apply negative credit deductions.
- **Bootstrap Institutional Transition (`admin@example.org`):** If `system_settings/bootstrap` currently points to the previous personal Super Admin email (or was already claimed), `admin@example.org` should sign in and receive Super Admin privileges either via the new **Super Admin Succession** control (run by the outgoing Super Admin after Phase 1 deployment) or via a pre-staged `super_admin` invite / non-destructive bootstrap document update before the previous Super Admin steps down.

### Will Deploying Rules Before Frontend or Migration Interrupt Functionality?
**Yes — deploying out of order can cause temporary interruptions:**
1. **Deploying `firestore.rules` BEFORE the updated frontend (`dist/`) WOULD interrupt:**
   - **Uninvited new signups:** Hardened rules default to `invite_only`, causing the legacy frontend (which lacks `PendingApprovalScreen` and `enrollmentRequired` handling) to show a generic error screen instead of the enrollment request flow.
   - **Invited new signups on legacy UI:** Legacy `sparkFallback.ts` wrote `phone: ''` inside initial `members/{uid}` creation, which new `firestore.rules` (`!('phone' in request.resource.data)`) rejects.
2. **Deploying the updated frontend BEFORE `firestore.rules` and `firestore.indexes.json` WOULD interrupt:**
   - **Private phone updates (`MemberProfilePage`):** Legacy `firestore.rules` has no rule allowing `members/{uid}/private/contact`.
   - **Enrollment Queue & Governance Queries (`MembersDirectoryPage`, `PendingApprovalScreen`, `AdminSettingsPage`):** Legacy rules reject `enrollment_requests`, and queries such as `enrollment_requests (status + requestedAt)` and `members (role + status)` fail with `failed-precondition` until the new composite indexes finish building.

### Recommended Safe Deployment Sequence (When Approved)
1. **Deploy Firestore Indexes First (Non-Breaking / Additive):**
   ```powershell
   firebase deploy --only firestore:indexes --project union-management-system-e455e
   ```
   Wait in Firebase Console → Firestore → Indexes until all 4 new composite indexes status = **Enabled**.
2. **Deploy Hardened Rules & Updated Frontend Together (Same Maintenance Window):**
   ```powershell
   npm run build
   firebase deploy --only firestore:rules,storage,hosting --project union-management-system-e455e
   ```
3. **Execute Institutional Super Admin Transition (Live Verification):**
   - Have `admin@example.org` sign in (verify email if using Email/Password).
   - If the outgoing Super Admin account is active, use **Administration & Settings → Role Governance → Super Admin Succession** to promote & lock `admin@example.org` as Super Admin before optionally stepping down the previous account.
4. **Optional Non-Destructive Legacy Cleanup (Post-Rollout):**
   - Optionally migrate any existing non-empty `members/{uid}.phone` values into `members/{uid}/private/contact` via an Admin SDK script and delete `phone` from root `members/{uid}` documents.
   - Optionally run `node scripts/sync-custom-claims.mjs` on Spark to populate Auth custom claims.

---

## 5. Remaining Limitations & Rollback

- **Firestore Security Rules vs. Query Constraints:** Security rules validate single documents cleanly, whereas cross-document cardinality (blocking removal of the last active `super_admin`) is enforced by `assignMemberRole` / `assertRoleStatusChangeAllowed` (`sparkFallback.ts`, `functions/src/index.ts`, `governanceGuards.ts`) alongside rules preventing `delete` on `members` and non-Super-Admin self-role changes.
- **Spark Mode vs. Server-Only Verification:** In Spark mode (`VITE_USE_CLOUD_FUNCTIONS=false`), `audit_logs` enforce authenticated caller identity and allowed action names, and Storage bucket availability depends on the bucket being initialized in `union-management-system-e455e`. Full server-enforced Admin Auth checks (such as server-side `emailVerified` verification of another UID during succession) activate when Cloud Functions (`functions/`) are deployed on Blaze.
- **Git Rollback Baseline:** Tag `pre-phase-1-security` (commit `d096046`). Run `git checkout pre-phase-1-security` to revert locally. No production rules, indexes, functions, or database documents have been changed.
