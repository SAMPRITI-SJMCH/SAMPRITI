# SAMPRITI Standalone Portal Release Checklist (`portal.sampriti.live`)

**Baseline Checkpoints:** Preserved `c9272b3` (`pre-standalone-portal-deployment`) → Final Release Candidate Tag `pre-standalone-portal-deployment-final`  
**Target Firebase Project:** `union-management-system-e455e` (Project Number `560916674912`, Spark `$0/month`)  
**Target Standalone Host:** `https://portal.sampriti.live` *(default Hosting URL: `https://union-management-system-e455e.web.app`)*  
**Preserved Original Website Project:** `sampriti-d6fcf` (Project Number `713815957205`, Hosting `https://sampriti-d6fcf.web.app`, DNS `sampriti.live A 199.36.158.100`)  
**Current Execution State:** **STOPPED FOR EXPLICIT APPROVAL** — Zero production deployments, zero production Firestore/Auth writes, zero Blaze billing activation, zero IAM changes, and zero DNS changes have been executed.

---

## 1. Empirical Production & Pre-Deployment Verification Summary

All project-level facts below were verified via read-only CLI and Google Cloud / Firebase REST inspection:

| Requirement | Verified Status | Evidence & Enforcement Mechanism |
| :--- | :--- | :--- |
| **1. Unverified Official Results & Credits Lock** | **Enforced in `firestore.rules` + UI** | `competition_results` client writes are restricted to `draft` / `approved` with `verificationMode == 'spark_client_preview'` and `authorityVerified != true`. Clients cannot write `status: 'published'` or spoof `server_verified`. `competitionAwardConsistent(txData)` (`credit_transactions` `type == 'competition_award'`) and `public_results` both require `status == 'published'`, `verificationMode == 'server_verified'`, and `authorityVerified == true` (writable only via trusted Admin SDK / Blaze Functions). |
| **2. Atomic Super Admin Bootstrap** | **Implemented & Emulator-Verified** | `scripts/bootstrap-super-admin.mjs` commits all required baseline documents in **one atomic `db.runTransaction(...)`**: `members/{uid}`, `system_settings/bootstrap` (`bootstrapLocked: true`), `portal_config`, `credit_policy`, `academic_sessions/session_2026_2027`, `system_settings/active_session`, `config_published/sampriti`, `config_drafts/sampriti`, `config_versions/sampriti_v1`, and `audit_logs`, followed by `auth.setCustomUserClaims(...)` (`--repair-claims` safely restores missing claims on locked custodian retries without unlocking bootstrap). |
| **3. Emergency Lockdown Security Rules** | **Implemented & Compiler-Tested** | [firestore.emergency.rules](file:///d:/union/firestore.emergency.rules) (`allow read, write: if false;` on `/{document=**}`) replaces reverting to the stale 232-line historical ruleset during incidents, blocking all client reads/writes while preserving Admin SDK access. Verified via Firestore Rules Emulator compiler tests. |
| **4. Hosting Rollback, SPA Rewrites & OAuth** | **Verified Read-Only** | `firebase.json` configures SPA rewrite `source: "**" -> destination: "/index.html"` and cache headers. `firebase-tools@15.37.0` has no `hosting:rollback` command; verified CLI rollback is **`firebase hosting:clone <siteId>@<versionId> <siteId>:live`** (or Console → Hosting → Release History → Rollback after 2+ releases). Identity Toolkit config confirms `google.com` OAuth enabled (`enabled: true`, `clientIdSet: true`), `allowDuplicateEmails: false` (single account per verified email), and `authorizedDomains` containing `localhost`, `union-management-system-e455e.firebaseapp.com`, `union-management-system-e455e.web.app`, and **`portal.sampriti.live`**. |
| **5. Institutional IAM Ownership** | **Verified Read-Only** | Cloud Resource Manager `getIamPolicy` confirms **`roles/owner`** on `union-management-system-e455e` is held by the institutional society Firebase CLI account alongside standard Firebase service agents (`service-560916674912@*`, `firebase-adminsdk-fbsvc@...`), with zero unauthorized external owners. *(Note: `firebase.iam.owner` personal vs institutional recovery backup should still be recorded in Admin Studio → Asset Register after login.)* |
| **6. Spark Plan, Storage, Functions & Billing** | **Verified Read-Only & Guarded** | Cloud Billing API returns `billingEnabled: false`, `billingAccountName: ""` (strictly Spark `$0/month`). Cloud Functions API returns `403` disabled (zero Functions deployed). `firebasestorage.googleapis.com` returns `403` disabled. Client bundle uses `.env.local` flags `VITE_USE_EMULATORS=false`, `VITE_USE_CLOUD_FUNCTIONS=false`, `VITE_ENABLE_STORAGE_UPLOADS` unset (`STORAGE_UPLOADS_ENABLED = false`), disabling binary uploads cleanly. |
| **7. Independent Hosting & `sampriti.live` Isolation** | **Verified Read-Only** | `union-management-system-e455e` (`#560916674912`) hosts independent site `https://union-management-system-e455e.web.app` (`0` releases currently) and is completely isolated from `sampriti-d6fcf` (`#713815957205`, `https://sampriti-d6fcf.web.app`). Public DNS confirms `sampriti.live` resolves `A 199.36.158.100` (`ns1hwy.name.com`–`ns4ksy.name.com`) while `portal.sampriti.live` currently has no DNS records. |
| **8. Emulator Isolation & Source Provenance** | **Verified in `dist/` Bundle** | `PORTAL_PROVENANCE_REF.gitCheckpointTag` matches `'pre-standalone-portal-deployment-final'`. Production Vite bundle (`dist/assets/*.js`) verified with `0` hits for `superadmin.demo@sampriti.local`, `DemoPassword#2026`, `demo-sampriti-local-test`, and `127.0.0.1:9099`. |

---

## 2. Database & Spark Capability Boundaries

1. **Firebase Storage Binary Uploads (`STORAGE_UPLOADS_ENABLED = false` in production):**
   - Blocked in [storage.service.ts](file:///d:/union/src/services/storage/storage.service.ts) and [stage25Api.ts](file:///d:/union/src/services/functions/stage25Api.ts); file upload inputs are disabled in Media Library, Branding Logo, Member Profile Avatar, Tasks, and Competition Entries. Curated `https://` URLs and Hosting `/cms-assets/...` paths remain active.
2. **Official Competition Results & Credit Awards (`verificationMode != 'server_verified'`):**
   - Blocked at the Firestore Rules level (`firestore.rules`): coordinators can calculate/approve `draft` or `approved` `spark_client_preview` sheets internally, but cannot promote them to `published`, mint `competition_award` credits, or push them into `public_results` without trusted server verification (`Blaze Cloud Functions`).
3. **Unauthenticated Public Event Registration (`publicRegistrationEnabled: false`):**
   - Locked `false` in `websiteEngine.ts`, `stage25Api.ts`, `stage26Api.ts`, and `firestore.rules` pending App Check + Blaze Cloud Functions.

---

## 3. Safe Atomic Super Admin Initialization Procedure

**Target Verified Google Auth User:** UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2` (`provider: google.com`, `emailVerified: true`).

```powershell
# Step A — Read-only preflight verification (requires short-lived local ADC key; never commit keys)
node scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --email=<verified-google-email> --dry-run

# Step B — Single atomic Firestore transaction + Auth custom claims sync
node scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --email=<verified-google-email>

# Step C (only if interrupted after transaction commit before custom claims completed)
node scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --email=<verified-google-email> --repair-claims
```
*(Revoke and delete any temporary ADC Service Account key immediately after bootstrap completes.)*

---

## 4. Exact Proposed Deployment Sequence (Awaiting Explicit Approval)

**Do NOT run until owner approval is granted:**

1. **Verify Local Production Env:** Confirm `.env.local` sets `VITE_FIREBASE_PROJECT_ID=union-management-system-e455e`, `VITE_BASE_PATH=/`, `VITE_USE_CLOUD_FUNCTIONS=false`, `VITE_USE_EMULATORS=false`, and `VITE_ENABLE_STORAGE_UPLOADS` unset/`false`.
2. **Deploy Production Rules & Indexes Only:**
   ```powershell
   firebase deploy --only firestore --project union-management-system-e455e
   ```
   *(Do **not** deploy `storage` or `functions` on Spark.)*
3. **Run Atomic Custodian Bootstrap (Section 3):** Run `--dry-run` first, then commit once against `vyQyD9FUAYQlQ6psNkatF1BPR7o2`.
4. **Build & Deploy Independent Hosting Target:**
   ```powershell
   npm run build
   firebase deploy --only hosting --project union-management-system-e455e
   ```
5. **Pre-DNS Smoke Verification on `https://union-management-system-e455e.web.app`:**
   - Sign in with Google UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2`; confirm direct entry into the Dashboard (and confirm SPA deep-link refresh e.g. `/admin` resolves cleanly).
   - Confirm `system_settings/bootstrap.bootstrapLocked === true` and `config_published/sampriti` exists.
   - Verify unauthenticated / uninvited users hit `PendingApprovalScreen` and cannot enroll as Super Admin.
6. **Subdomain-Only DNS Configuration (`portal.sampriti.live` at Name.com):**
   - In Firebase Console (`union-management-system-e455e`) → Hosting → **Add custom domain** → `portal.sampriti.live`.
   - At Name.com DNS (`ns1hwy.name.com`–`ns4ksy.name.com`), add **only** the verification `TXT` record and subdomain `portal` `A`/`CNAME` records provided by Firebase Hosting.
   - **Mandatory Preservation:** Leave apex `@` (`sampriti.live` → `199.36.158.100`), `www`, `MX`, and existing site records completely untouched.

---

## 5. Verified Rollback & Incident Response Procedures

| Incident Scenario | Supported Rollback / Lockdown Command | Impact on `sampriti.live` |
| :--- | :--- | :--- |
| **Security rules defect / emergency incident** | Deploy emergency full-lockdown ruleset (never restore stale 232-line baseline):<br>`npx firebase deploy --only firestore:rules --project union-management-system-e455e -c <temp-emergency-config>` *(or paste `firestore.emergency.rules` in Firebase Console → Firestore Rules)* | Zero impact (`sampriti-d6fcf` isolated) |
| **Hosting frontend regression (with 2+ releases)** | Promote prior verified version:<br>`firebase hosting:clone union-management-system-e455e:<PREV_VERSION_ID> union-management-system-e455e:live --project union-management-system-e455e`<br>*(or Console → Hosting → Release History → **Rollback**)* | Zero impact |
| **Hosting regression on Release #1** | Deploy emergency maintenance static page or re-deploy `git checkout c9272b3 && npm run build && firebase deploy --only hosting --project union-management-system-e455e` | Zero impact |
| **Custodian / member incident** | Keep `registrationMode: 'invite_only'`, inspect `audit_logs`; never unlock bootstrap (`bootstrapLocked`) | Zero impact |
| **Subdomain DNS issue** | Remove `portal` subdomain record in Name.com DNS / Firebase Hosting custom domain panel | Zero impact on apex `sampriti.live` (`199.36.158.100`) |

---

## 6. Final Blockers Before Production Go-Live

1. **IAM Recovery / Secondary Custodian Review (Governance Choice):** Currently a single Google account holds `roles/owner` on `union-management-system-e455e`; confirm whether a second faculty/institutional owner should be added **or** document single-owner recovery procedures before launch.
2. **Short-Lived ADC Credentials for One-Time Bootstrap:** Running `scripts/bootstrap-super-admin.mjs` requires a temporary local Service Account JSON key (to be deleted immediately after bootstrap) — **not** stored in the repository.
3. **Name.com DNS Access for `portal` Subdomain:** Required only at Step 6 after `https://union-management-system-e455e.web.app` smoke tests pass.
4. **Explicit User Deployment Approval:** Required to lift the local-only stop gate and run `firebase deploy --only firestore,hosting` and custodian bootstrap.
