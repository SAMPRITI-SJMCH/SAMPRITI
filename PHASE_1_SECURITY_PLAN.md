# Phase 1 Implementation Plan: Security Hardening & Architectural Preparation

**Project:** SAMPRITI – Independent Society Management Portal (V1)  
**Scope:** Phase 1 Security Hardening, Authorization Parity, Invite-Only Enrollment, Storage Alignment, and Automated Rules Testing  
**Status:** Planning Only — **Awaiting Explicit Approval Before Any Code, Rule, or Dependency Changes**

---

## 1. Corrections & Clarifications to `MANAGEMENT_SYSTEM_AUDIT.md`

After inspecting the full repository source code and Firebase platform rules behavior, the following items in [MANAGEMENT_SYSTEM_AUDIT.md](file:///d:/union/MANAGEMENT_SYSTEM_AUDIT.md) are inaccurate, outdated, or incomplete:

| Location in Audit | Audit Claim | Verified Reality in Codebase / Firebase |
| :--- | :--- | :--- |
| **Section 5 (line 147)** | *"10 top-level collections and 1 subcollection"* | There are **11 top-level collections** (`members`, `member_invites`, `teams`, `events`, `tasks`, `task_submissions`, `credit_transactions`, `announcements`, `notifications`, `audit_logs`, `system_settings`) plus **1 subcollection** (`members/{uid}/devices`). |
| **Section 5 (line 162)** | *"9 composite indexes covering tasks, task_submissions, credit_transactions, notifications, and announcements"* | Incomplete: `firestore.indexes.json` defines 9 indexes, **but** [members.repo.ts](file:///d:/union/src/services/db/members.repo.ts#L77-L81) (`subscribeActiveLeaderboard`), [functions/src/notifications.ts](file:///d:/union/functions/src/notifications.ts#L101-L106) (`getStaffUids`), and [functions/src/index.ts](file:///d:/union/functions/src/index.ts#L423-L427) execute 3 additional multi-field/filtered queries on `members` (`status + stats.totalCredits`, `role in [...] + status`) that lack composite index definitions in [firestore.indexes.json](file:///d:/union/firestore.indexes.json). |
| **Section 14, #1 (line 323)** | *"Cloud Storage rules cannot perform `get()` calls to Firestore; custom claims are mandatory for Storage RBAC."* | **Outdated/Inaccurate:** Firebase Storage Security Rules v2 **does** support cross-service `firestore.get()` and `firestore.exists()` (up to 2 calls per evaluation, billed as Firestore reads). **However**, `firestore.get()` in Storage Rules **only works against the `(default)` Firestore database**—it cannot query a named Firestore database (such as the one configured via `VITE_FIREBASE_DATABASE_ID`). |
| **Section 14, #5 (line 332)** | Focused only on `member_invites` overwrite risk | Missed a **Critical** privilege-escalation bug: in [firestore.rules](file:///d:/union/firestore.rules#L67-L73) & [L107-L113](file:///d:/union/firestore.rules#L107-L113), `isBootstrapSuperAdminCaller()` never checks whether an active `super_admin` already exists or whether the bootstrap doc was already claimed. If a bootstrapped `super_admin` is later demoted, they can re-promote themselves back to `super_admin` via `members/{uid}` `allow update`. |
| **Section 14 (Spark parity)** | Highlighted `secretaryMaxAwardPerAction` gap only | Missed that [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts#L400-L435) `assignMemberRole` also omits the **last-active-Super-Admin demotion guard** that exists in [functions/src/index.ts](file:///d:/union/functions/src/index.ts#L422-L434), and [firestore.rules](file:///d:/union/firestore.rules#L100-L112) allows `isSecretary()` to update *any* member's `name`, `email`, `designation`, `bio`, or `avatarUrl` instead of restricting secretary updates strictly to `stats` and `achievements`. |

---

## 2. Verified Security Issues Inventory

| ID | Severity | File & Line Reference | Verified Vulnerability |
| :--- | :--- | :--- | :--- |
| **SEC-01** | **Critical** | [firestore.rules](file:///d:/union/firestore.rules#L67-L81), [L107-L113](file:///d:/union/firestore.rules#L107-L113) | **Bootstrap Self-Re-Promotion:** `isBootstrapSuperAdminCaller()` remains `true` permanently while `system_settings/bootstrap` exists. A demoted initial Super Admin can call `updateDoc` on `members/{uid}` to restore `role: 'super_admin'`. |
| **SEC-02** | **Critical** | [storage.rules](file:///d:/union/storage.rules#L8-L67) | **Storage Rules / Spark Claims Mismatch & Broad Reads:** `storage.rules` checks `request.auth.token.role` (unset on Spark without Admin SDK), blocking Spark-created staff from uploading task briefs/event assets, while `allow read: if isSignedIn();` exposes `profiles/`, `tasks/`, and `events/` files to any signed-in outsider. |
| **SEC-03** | **High** | [firestore.rules](file:///d:/union/firestore.rules#L88-L96), [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts#L243), [functions/src/index.ts](file:///d:/union/functions/src/index.ts#L88-L94) | **Open Self-Registration Default:** Unlisted sign-ups automatically receive `role: 'member'`, granting immediate read access to the entire `members` directory, `events`, `teams`, `announcements`, and `system_settings`. |
| **SEC-04** | **High** | [firestore.rules](file:///d:/union/firestore.rules#L154-L163) | **Cross-Member `assigneeStates` Tampering:** `tasks/{taskId}` update rule verifies `request.resource.data.assigneeStates[request.auth.uid]` invariants, but fails to verify `assigneeStates.diff(resource.data.assigneeStates).affectedKeys().hasOnly([request.auth.uid])` or prevent reopening an `'approved'` state. |
| **SEC-05** | **High** | [firestore.rules](file:///d:/union/firestore.rules#L176-L185), [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts#L897-L927), [L979-L1005](file:///d:/union/src/services/functions/sparkFallback.ts#L979-L1005) | **Unenforced Secretary Credit Caps & Actor Forgery:** In Spark mode, neither `firestore.rules` nor `sparkFallback.ts` enforces `secretaryMaxAwardPerAction`, `amount` bounds (`-1000..1000`), `issuedByUid == request.auth.uid`, `issuedByRole == effectiveRole()`, or deterministic `task_{taskId}_{memberUid}` ID enforcement on `task_reward`. |
| **SEC-06** | **High** | [firestore.rules](file:///d:/union/firestore.rules#L202-L218) | **Notification Spoofing & Audit Log Forgery:** `notifications` allows any `isActiveMember()` to create notifications for *any* `recipientUid`. `audit_logs` allows any `isSignedIn()` user to create entries with arbitrary `actorRole` or `action` strings. |
| **SEC-07** | **Medium** | [firestore.rules](file:///d:/union/firestore.rules#L126-L135), [L107-L113](file:///d:/union/firestore.rules#L107-L113) | **Repeatable / Loose Invite Claiming:** `member_invites` self-claim rule does not check `!('claimedByUid' in resource.data)` (allowing re-writes to `claimedAt`), and `members/{uid}` self-update does not verify `resource.data.role == 'member'` before claiming an invite. |
| **SEC-08** | **Medium** | [firestore.rules](file:///d:/union/firestore.rules#L86), [members.repo.ts](file:///d:/union/src/services/db/members.repo.ts#L55-L75) | **PII Exposure & Excessive Secretary Mutation Scope:** All active members can read `email` and `phone` fields of every member; `isSecretary()` update rule on `members/{uid}` does not restrict updates solely to `stats` and `achievements`. |
| **SEC-09** | **Medium** | [firestore.rules](file:///d:/union/firestore.rules#L165-L172), [L144-L148](file:///d:/union/firestore.rules#L144-L148) | **Unvalidated Submission & Task Integrity:** `task_submissions` `create` does not verify the caller is assigned to `taskId` or lock `submitted` records from tampering once `approved`; `tasks` `update` does not prevent a secretary from editing `leaderUid` or `creditValue` beyond policy limits. |
| **SEC-10** | **Medium** | [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts#L400-L435) | **Spark vs. Functions Parity Gaps:** `sparkFallback.ts` omits the last-Super-Admin demotion guard and `secretaryMaxAwardPerAction` checks present in [functions/src/index.ts](file:///d:/union/functions/src/index.ts). |

---

## 3. Proposed Phase 1 Implementation Plan (By File)

### 3.1 Firestore Security Rules ([firestore.rules](file:///d:/union/firestore.rules))
1. **Bootstrap Lock (`SEC-01`):**
   - Require `system_settings/bootstrap` to be unclaimed (`!('claimedByUid' in bootstrapData) || bootstrapData.claimedByUid == null`) inside `isBootstrapSuperAdminCaller()`.
   - Add a restricted rule on `system_settings/bootstrap` allowing the initial verified bootstrap caller to set `claimedByUid == request.auth.uid` and `claimedAt` **once** (only when `'claimedByUid'` is not yet set).
   - Once claimed, `isBootstrapSuperAdminCaller()` permanently evaluates to `false`, preventing re-promotion after demotion.
2. **Invite-Only Enrollment & Controlled Approval (`SEC-03`):**
   - Add helper `registrationMode()` reading `system_settings/portal_config.data.registrationMode` with default `'invite_only'` when absent.
   - Add `match /enrollment_requests/{uid}`:
     - `read`: `isStaff() || (isSignedIn() && request.auth.uid == uid)`
     - `create`: `isSignedIn() && request.auth.uid == uid && request.resource.data.uid == uid && request.resource.data.status == 'pending' && request.resource.data.email.lower() == emailLower()`
     - `update`: `isStaff()` (to transition `pending` → `approved` / `rejected` with reviewer UID & timestamp) or owner updating only `['name', 'designation', 'batchOrDepartment', 'note', 'updatedAt']` while `resource.data.status == 'pending'`.
     - `delete`: `isSuperAdmin()`
   - Update `members/{uid}` `allow create`:
     - When `registrationMode() == 'invite_only'` (the new default), **disallow** unlisted self-creation of `members/{uid}` (`allowedInitialRoleForSelf()` must be backed by `isBootstrapSuperAdminCaller()` or an unclaimed `member_invites/{emailLower()}` doc, OR an approved `enrollment_requests/{uid}` doc!).
     - When `registrationMode() == 'open'`, preserve open `'member'` self-creation.
3. **Private Member Data Protection (`SEC-08`):**
   - Add subcollection `match /members/{uid}/private/{docId}` (`allow read, write: if (isSignedIn() && request.auth.uid == uid) || isStaff();`) to hold `phone` and private contact metadata.
   - Restrict `isSecretary()` `update` on `members/{uid}` strictly to `affectedKeys().hasOnly(['stats', 'achievements', 'updatedAt'])`.
   - Keep `members/{uid}` `read` restricted to `isActiveMember() || (isSignedIn() && request.auth.uid == uid)` (so pending/rejected users cannot read the directory).
4. **Task Assignment State Isolation (`SEC-04`):**
   - On `tasks/{taskId}` `allow update` for non-staff assigned members:
     - Require `request.resource.data.assigneeStates.diff(resource.data.assigneeStates).affectedKeys().hasOnly([request.auth.uid])`.
     - Require `resource.data.assigneeStates[request.auth.uid].status != 'approved'`.
     - Require `request.resource.data.assigneeStates[request.auth.uid].uid == request.auth.uid`, `creditsAwarded == resource.data.assigneeStates[request.auth.uid].creditsAwarded`, and `creditAwardedTxId == resource.data.assigneeStates[request.auth.uid].get('creditAwardedTxId', null)` (or unchanged).
     - Enforce `secretaryMaxAwardPerAction` when `isSecretary()` creates/updates `tasks/{taskId}.creditValue`.
5. **Submissions & Credit Policy Integrity (`SEC-05`, `SEC-09`):**
   - On `task_submissions/{submissionId}`:
     - `create`: verify `exists(tasks/$(request.resource.data.taskId))`, `request.auth.uid in get(tasks/$(request.resource.data.taskId)).data.assignedTo`, `memberUid == request.auth.uid`, and `status == 'submitted'`.
     - `update`: `isStaff() && resource.data.memberUid != request.auth.uid && resource.data.status != 'approved'`; if `secretary` sets `status == 'approved'`, enforce `creditsAwarded <= creditPolicyMax()`.
   - On `credit_transactions/{txId}` `create`:
     - Verify `issuedByUid == request.auth.uid`, `issuedByRole == effectiveRole()`, `memberUid` exists in `members`, `amount is number && amount != 0 && amount >= -1000 && amount <= 1000`.
     - For `type == 'task_reward'`, enforce `txId == ('task_' + request.resource.data.taskId + '_' + request.resource.data.memberUid)` and `amount > 0`.
     - For `isSecretary()`, enforce `amount > 0 && amount <= creditPolicyMax() && type != 'admin_deduction'`.
6. **Notifications & Audit Logs Hardening (`SEC-06`):**
   - `notifications/{notificationId}` `create`: allow if `isStaff()` (with `type in ['task_assigned', 'submission_approved', 'submission_revision', 'submission_rejected', 'credit_adjusted', 'announcement', 'event_update', 'role_changed', 'enrollment_approved']`), **or** if `isActiveMember()` creating ONLY `type == 'submission_received'` where `recipientUid != request.auth.uid` and `memberDocData(request.resource.data.recipientUid).role in ['super_admin', 'secretary']`.
   - `audit_logs/{logId}` `create`: require `actorUid == request.auth.uid`, `actorRole == effectiveRole()`, and `actorRole == 'member'` restricted to `action in ['member.self_provisioned', 'member.auto_matched_role', 'task.work_submitted', 'enrollment.requested']`.
7. **Non-Repeatable Invites (`SEC-07`):**
   - `member_invites/{emailKey}` self-claim `update`: require `!('claimedByUid' in resource.data) || resource.data.claimedByUid == null`, `isEmailVerified()`, and `request.resource.data.claimedByUid == request.auth.uid`.
   - `members/{uid}` self-upgrade `update`: require `resource.data.role == 'member'`, `isEmailVerified()`, and valid unclaimed `member_invites/{emailLower()}` match.

---

### 3.2 Enrollment & Member Approval Flow ([domain.ts](file:///d:/union/src/types/domain.ts), [collections.ts](file:///d:/union/src/services/db/collections.ts), [admin.repo.ts](file:///d:/union/src/services/db/admin.repo.ts), [AuthContext.tsx](file:///d:/union/src/contexts/AuthContext.tsx), [AccessStates.tsx](file:///d:/union/src/components/auth/AccessStates.tsx), [MembersDirectoryPage.tsx](file:///d:/union/src/pages/MembersDirectoryPage.tsx), [AdminSettingsPage.tsx](file:///d:/union/src/pages/AdminSettingsPage.tsx))
- **Rationale:** Preserve existing UI and data while enforcing `registrationMode: 'invite_only'` by default.
- **Changes:**
  1. Add `registrationMode: 'invite_only' | 'open'` to `PortalConfigSettings` (default `'invite_only'`), configurable in [AdminSettingsPage.tsx](file:///d:/union/src/pages/AdminSettingsPage.tsx) by `super_admin`.
  2. Add `EnrollmentRequest` type and `ENROLLMENT_REQUESTS: 'enrollment_requests'` collection repository methods (`subscribeEnrollmentRequests`, `submitEnrollmentRequest`, `reviewEnrollmentRequest`).
  3. Update `syncSelfMemberProfile` (both [functions/src/index.ts](file:///d:/union/functions/src/index.ts) and [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts)):
     - If `members/{uid}` already exists → proceed normally (preserves 100% of existing members).
     - If `members/{uid}` does not exist and user matches `member_invites/{email}`, unclaimed `bootstrap`, or an `'approved'` `enrollment_requests/{uid}` → create `members/{uid}` and lock the invite/bootstrap/request.
     - Otherwise, if `registrationMode === 'invite_only'` → return `{ created: false, enrollmentRequired: true }` without creating `members/{uid}`.
  4. Add `'pending_approval'` state in [AuthContext.tsx](file:///d:/union/src/contexts/AuthContext.tsx) and a clean **Pending Enrollment Approval** screen in [AccessStates.tsx](file:///d:/union/src/components/auth/AccessStates.tsx) allowing the signed-in user to submit/update their access request (`name`, `designation`, `batchOrDepartment`, optional note) or Sign Out.
  5. Add a **Pending Access Requests** approval panel in [MembersDirectoryPage.tsx](file:///d:/union/src/pages/MembersDirectoryPage.tsx) for `super_admin` and `secretary` to approve (with role selection) or reject requests in one click.

---

### 3.3 Private Member Info Migration & Parity ([sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts), [functions/src/index.ts](file:///d:/union/functions/src/index.ts), [members.repo.ts](file:///d:/union/src/services/db/members.repo.ts))
- **Rationale:** Prevent non-staff members from reading private contact info (`phone`) while keeping existing `members/{uid}` records readable without destructive migration.
- **Changes:**
  - Store new `phone` updates in `members/{uid}/private/contact` (readable only by owner `uid` and `isStaff()`), and stop populating `phone` on top-level `members/{uid}` for new records.
  - Enforce `secretaryMaxAwardPerAction` (`credit_policy`) and `last active super_admin` protection inside [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts) so Spark mode matches [functions/src/index.ts](file:///d:/union/functions/src/index.ts).
  - Update `syncSelfMemberProfile` in both [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts) and [functions/src/index.ts](file:///d:/union/functions/src/index.ts) to atomically mark `system_settings/bootstrap` with `claimedByUid` on initial super admin provisioning.
  - Add the 3 missing composite indexes in [firestore.indexes.json](file:///d:/union/firestore.indexes.json) (`members`: `role + status`, `status + stats.totalCredits`).

---

### 3.4 Storage Authorization Mismatch Solution ([storage.rules](file:///d:/union/storage.rules), [storage.service.ts](file:///d:/union/src/services/storage/storage.service.ts))
**Investigation Summary:**
- `storage.rules` currently checks `request.auth.token.role`, which is absent for Spark-created users (blocking staff from uploading `tasks/*/brief/*` and `events/*/*`), while `allow read: if isSignedIn()` permits non-members to read internal assets.
- Firebase Storage Rules v2 cross-service `firestore.get()` **only supports the `(default)` Firestore database**—it cannot query the project's current named database (`VITE_FIREBASE_DATABASE_ID`), and `storage.rules` cannot reference custom database IDs.

**Proposed Solution (Compatible with Current Spark & Named Database Constraints):**
1. **Harden [storage.rules](file:///d:/union/storage.rules) (No Blaze Required):**
   - Tighten reads on `profiles/`, `tasks/`, and `events/` from bare `isSignedIn()` to `roleClaim() in ['super_admin', 'secretary', 'member'] || request.auth.uid == uid` so unapproved/outsider Auth accounts cannot read society files.
   - Keep `isStaff()` (`roleClaim() in ['super_admin', 'secretary']`) for `tasks/{taskId}/brief/*` and `events/{eventId}/*` writes, and add optional documented `(default)`-DB `firestore.get()` fallback template comments for projects using `(default)` Firestore.
2. **Zero-Cost Spark Custom-Claims Sync Script (`scripts/sync-custom-claims.mjs`):**
   - Provide an Admin SDK utility script that reads active `members/{uid}` from the configured Firestore database (`FIRESTORE_DATABASE_ID` or `(default)`) and syncs `{ role }` custom claims onto Firebase Auth users (runs locally via Service Account on Spark without Blaze or Cloud Functions).
3. **Graceful Client Error Handling ([storage.service.ts](file:///d:/union/src/services/storage/storage.service.ts)):**
   - Map `storage/unauthorized` to an actionable message explaining whether Storage rules or custom-claim sync is needed, instead of raw Firebase error codes.

---

## 4. Testing Strategy & Local Runtime Requirements

### 4.1 Local Runtime Requirements
| Tool | Recommended Version | Current Environment Status | Purpose |
| :--- | :--- | :--- | :--- |
| **Node.js** | **22 LTS** (supported: 20 LTS / 22 LTS) | `v26.0.0` installed (triggers `EBADENGINE` on `functions/package.json` `"node": "22"`) | Vite build, Cloud Functions TS build, Vitest test runner |
| **Java JDK** | **JDK 21 LTS** (minimum JDK 11+) | **Not installed** (`java` missing on `PATH`) | **Required** to run Firebase Firestore & Storage Local Emulators |
| **Firebase CLI** | `firebase-tools` `v13+` | Installed globally | `firebase emulators:exec` for automated rules tests |

### 4.2 Automated Test Suite (Requires Dev-Dependency & JDK Approval)
- **Dev Dependencies Proposed (only 2 packages):** `vitest` and `@firebase/rules-unit-testing` (plus `firebase-admin` / `firebase` already installed).
- **Firestore Security Rules Test Suite (`tests/rules/firestore.rules.test.ts`):**
  - Unauthenticated access denied across all 12 collections/subcollections.
  - Pending/uninvited user denied read on `members`, `events`, `tasks`, `teams`, `announcements`, `system_settings/credit_policy`; allowed only to create/read own `enrollment_requests/{uid}`.
  - Bootstrap Super Admin claim succeeds once and **fails** if attempted again after demotion (`SEC-01`).
  - Invite claim is strictly one-time and requires verified email for `secretary`/`super_admin` (`SEC-07`).
  - Member cannot tamper with another member's `assigneeStates` key or reopen `'approved'` tasks (`SEC-04`).
  - Secretary cannot exceed `secretaryMaxAwardPerAction`, issue negative credits, or approve own submission (`SEC-05`).
  - Member cannot spoof `notifications` to peers or forge admin `audit_logs` (`SEC-06`).
  - `credit_transactions` and `audit_logs` remain strictly immutable (`update`/`delete` denied).
- **Storage Security Rules Test Suite (`tests/rules/storage.rules.test.ts`):**
  - Enforces 5 MB image / 15 MB doc limits, MIME allowlists, outsider read denial, and owner/staff path isolation.
- **Business Logic Unit Tests (`tests/unit/`):**
  - Tests `computeEffectiveEventStatus`, `isTaskOverdueForMember`, `validateAttachmentFile`, and credit policy boundary helpers.

---

## 5. Potential Regressions & Mitigations

| Risk / Potential Regression | Impact | Mitigation |
| :--- | :--- | :--- |
| **Existing active members under `invite_only` default** | Low if handled; High if overlooked | `syncSelfMemberProfile` and `firestore.rules` check `members/{uid}` existence first. Existing users with `members/{uid}` docs are **never** blocked by `invite_only`. |
| **Existing `system_settings/bootstrap` doc** | Initial Super Admin already exists | Mark existing `system_settings/bootstrap` with `claimedByUid` during rollout (or via Admin SDK/Console) so `SEC-01` closes immediately without disrupting the current Super Admin. |
| **Spark Staff Storage Uploads** | Secretaries/Admins without custom claims cannot upload event/brief files until claims sync | Document and run `scripts/sync-custom-claims.mjs` once for existing Spark staff; show clear error message in `storage.service.ts` if claim is missing. |
| **Queries on `members` (`status + totalCredits`, `role + status`)** | Index error on first query if unindexed | Add missing composite indexes to [firestore.indexes.json](file:///d:/union/firestore.indexes.json) before deploying indexes. |

---

## 6. Rollback Strategy

1. **Source Code Rollback:** Create a clean git commit/tag (`pre-phase-1-security`) before applying Phase 1 edits so `git revert` or `git checkout` restores all frontend/backend code instantaneously.
2. **Firestore & Storage Rules Rollback:** Firebase Console retains versioned Rules history for both Firestore and Storage; any rule regression can be rolled back in one click via **Firebase Console → Rules → Version History**.
3. **Non-Destructive Schema:** Phase 1 only adds optional fields (`registrationMode`, `claimedByUid`) and new collections (`enrollment_requests`, `members/{uid}/private`). Existing `members`, `tasks`, `events`, `teams`, `task_submissions`, and `credit_transactions` documents remain untouched and readable under both old and new code.

---

## 7. Items Requiring Explicit User Approval Before Implementation

Please review and confirm approval for the following before I edit any source files:

1. **Code & Rules Implementation:** Approval to modify [firestore.rules](file:///d:/union/firestore.rules), [storage.rules](file:///d:/union/storage.rules), [firestore.indexes.json](file:///d:/union/firestore.indexes.json), [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts), [functions/src/index.ts](file:///d:/union/functions/src/index.ts), `src/types/domain.ts`, `src/contexts/AuthContext.tsx`, `src/services/db/*`, `src/services/storage/storage.service.ts`, `src/components/auth/AccessStates.tsx`, `src/pages/MembersDirectoryPage.tsx`, `src/pages/AdminSettingsPage.tsx`, and add `scripts/sync-custom-claims.mjs`.
2. **Invite-Only Default Behavior:** Confirm enforcing `registrationMode: 'invite_only'` by default (existing members stay active; unlisted new sign-ups enter an **Access Pending Approval** queue reviewed in Member Directory).
3. **Testing Dev Dependencies:** Approval to add `vitest` and `@firebase/rules-unit-testing` to `devDependencies` in `package.json` for automated rules and logic tests.
4. **Local Emulator Runtime (Java JDK):** Confirm whether you want to install **Java JDK 21 LTS** locally so automated Firebase Emulator Rules tests can execute on this machine (without Java, business logic tests still run via `vitest`, while live emulator rules tests require JDK 11+).
5. **Storage Rules Strategy on Spark:** Confirm whether you prefer **Option A** (keep claim-based `storage.rules` + run `scripts/sync-custom-claims.mjs` on Spark for staff uploads with named DB) or **Option B** (migrate Firestore data to `(default)` DB later so Storage Rules can use `firestore.get()`).
