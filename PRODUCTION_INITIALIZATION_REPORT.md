# Stage A Production Database Initialization Report

**Execution Timestamp:** 2026-12-10T16:53Z (`2026-12-10T22:23+05:30`)  
**Release Candidate Baseline:** `ab8e989` (`pre-standalone-portal-deployment-final`, preserving `c9272b3` / `pre-standalone-portal-deployment`)  
**Target Firebase Project:** `union-management-system-e455e` (Project Number `560916674912`)  
**Stage Scope Completed:** **Stage A Only** — Production Firestore Rules + Composite Indexes deployment and atomic one-time Super Admin bootstrap. **Firebase Hosting, `portal.sampriti.live` DNS, Storage, Cloud Functions, IAM, and Billing remain untouched.**

---

## 1. Boundary & Untouched Resource Verification

| Resource / Control Plane | Verified State After Stage A | Evidence Summary |
| :--- | :--- | :--- |
| **Billing & Plan** | **Spark (`$0/month`) Preserved** | Cloud Billing API verified `billingEnabled: false`, `billingAccountName: ""` before and after Stage A. |
| **Legacy Project (`sampriti-d6fcf` / `sampriti.live`)** | **Untouched** | Exclusively `--project union-management-system-e455e` targeted (`sampriti-d6fcf` `#713815957205` and `sampriti.live` DNS untouched). |
| **Firebase Hosting** | **Undeployed (Stage B Pending)** | `hostingReleasesCount: 0` on site `union-management-system-e455e`; `portal.sampriti.live` DNS not yet modified. |
| **Firebase Storage & Cloud Functions** | **Undeployed / Disabled** | Neither `storage` nor `functions` deployed; production bundle keeps `STORAGE_UPLOADS_ENABLED = false` and `VITE_USE_CLOUD_FUNCTIONS = false`. |
| **IAM Policy** | **Untouched** | Read-only `testIamPermissions` confirmed institutional Firebase CLI `roles/owner` holds all required permissions; `iam.serviceAccounts.getAccessToken` was `403` (impersonation not enabled cleanly without IAM changes, so keyless CLI OAuth was used). |

---

## 2. Keyless Authentication & Script Security Verification

- **Keyless Admin Bootstrap (`--auth=cli-oauth`):**
  - Zero Service Account JSON keys were generated (`0` key files on disk; `%APPDATA%\gcloud\application_default_credentials.json` absent).
  - [scripts/bootstrap-super-admin.mjs](file:///d:/union/scripts/bootstrap-super-admin.mjs) authenticated in-memory using the institutional Firebase CLI OAuth session (`roles/owner`), passing short-lived Bearer credentials to `firebase-admin/auth` and `@google-cloud/firestore` (`preferRest: true`).
- **`--repair-claims` Authorization Hardening:**
  - Verified against an isolated Auth + Firestore emulator (`demo-sampriti-bootstrap-e2e`) that `--repair-claims` requires **all** of: `system_settings/bootstrap.bootstrapLocked === true`, `claimedByUid === user.uid`, matching `superAdminEmail`, `user.emailVerified === true`, and active `members/{uid}` with `role === 'super_admin'` and `status === 'active'`.
  - Confirmed non-zero refusal for: duplicate bootstrap after lock, unauthorized UIDs (even active Secretaries/Members), and previously demoted custodians.

---

## 3. Production Firestore Deployment (`union-management-system-e455e`)

1. **Preflight Dry Run:** Executed `scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --auth=cli-oauth --dry-run` (exited `0`, confirmed `emailVerified: true`, Google OAuth provider `google.com`, and empty Firestore `(default)`).
2. **Rules & Indexes Deploy:** Executed `firebase deploy --only firestore --project union-management-system-e455e --non-interactive` (exited `0`).
   - Compiled and released [firestore.rules](file:///d:/union/firestore.rules) to `projects/union-management-system-e455e/rulesets/df386a9d-f747-4684-bd0f-2780a76dbf66` (`updateTime: 2026-12-10T16:48:43.617241Z`).
   - Deployed all composite indexes from [firestore.indexes.json](file:///d:/union/firestore.indexes.json) to database `(default)`.

---

## 4. Atomic Bootstrap Execution & Post-Write Verification

Executed once atomically (`db.runTransaction(...)` + `auth.setCustomUserClaims(...)`):

| Target Document / Record | Verified Status | Sanitized Field Values |
| :--- | :--- | :--- |
| **Firebase Auth User (`vyQyD9FUAYQlQ6psNkatF1BPR7o2`)** | Verified | `emailVerified: true`, `providers: ['google.com']`, `customClaims: { role: 'super_admin' }` |
| **`members/vyQyD9FUAYQlQ6psNkatF1BPR7o2`** | Created Atomically | `role: 'super_admin'`, `status: 'active'` |
| **`system_settings/bootstrap`** | Created Atomically | `bootstrapLocked: true`, `claimedByUid: 'vyQyD9FUAYQlQ6psNkatF1BPR7o2'` |
| **`system_settings/portal_config`** | Created Atomically | `registrationMode: 'invite_only'` |
| **`system_settings/credit_policy`** | Created Atomically | `secretaryMaxAwardPerAction: 50` |
| **`system_settings/active_session`** | Created Atomically | `activeSessionId: 'session_2026_2027'`, `activeSessionLabel: '2026–2027'` |
| **`academic_sessions/session_2026_2027`** | Created Atomically | `status: 'active'` |
| **`config_published/sampriti`** | Created Atomically | `publishedVersionNumber: 1`, `publishedVersionId: 'sampriti_v1'` |
| **`config_drafts/sampriti`** | Created Atomically | `draftRevision: 1` |
| **`config_versions/sampriti_v1`** | Created Atomically | `versionNumber: 1` |
| **`audit_logs` entry** | Created Atomically | `auditCount: 1`, `action: 'system.super_admin_bootstrapped'` |
| **Repeat Bootstrap Guard Check** | Confirmed Blocked | Second `--dry-run` invocation after lock exited non-zero (`code 1`), refusing re-bootstrap |

---

## 5. Credential Cleanup & Hygiene

- Temporary in-memory Firebase CLI OAuth access token only used within process memory; no Service Account JSON keys or gcloud ADC files exist on disk (`Get-ChildItem *serviceAccount*.json` empty; `application_default_credentials.json` absent).
- Remaining CLI OAuth session in `~/.config/configstore/firebase-tools.json` stays under user OS profile strictly for upcoming authorized **Stage B (`firebase deploy --only hosting`)**, or can be signed out anytime via `npx firebase logout` when deployment concludes.

---

## 6. Stage B Readiness (Awaiting Explicit Authorization)

Stage A succeeded with zero anomalies. Proceed to **Stage B** only after explicit authorization:
1. Build production release candidate (`npm run build`) and deploy Firebase Hosting exclusively to site `union-management-system-e455e` (`firebase deploy --only hosting --project union-management-system-e455e`).
2. Verify Super Admin Google Sign-In (`vyQyD9FUAYQlQ6psNkatF1BPR7o2`), invite-only gating, and SPA routing on `https://union-management-system-e455e.web.app`.
3. Provision `portal.sampriti.live` custom domain and add subdomain-only DNS verification `TXT` + `A`/`CNAME` records at Name.com without altering root `sampriti.live` (`199.36.158.100`).
