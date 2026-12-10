# SAMPRITI Standalone Portal Release Checklist (`portal.sampriti.live`)

**Release Candidate Checkpoint:** Git tag `pre-standalone-portal-deployment` *(parent `d32bb85` / `pre-stage-3`)*  
**Target Firebase Project:** `union-management-system-e455e` (Spark `$0/month` mode)  
**Target Standalone Host:** `https://portal.sampriti.live` *(temporary Firebase preview URL: `https://union-management-system-e455e.web.app`)*  
**Preserved Original Website:** `https://sampriti.live` *(retained completely untouched)*  
**Current Execution State:** **STOPPED FOR EXPLICIT APPROVAL** — Zero production deployments, zero Firestore/Auth production writes, zero Blaze billing activation, zero IAM modifications, and zero DNS changes have been executed.

---

## 1. Verified Production Baseline & Institutional Ownership (`union-management-system-e455e`)

Every item below was verified via read-only inspection prior to release preparation:

| Area | Verified Production State | Release Readiness Status |
| :--- | :--- | :--- |
| **Firebase Project & Hosting** | Project `union-management-system-e455e`, Hosting site `https://union-management-system-e455e.web.app` active on Spark. `sampriti.live` is **not** bound to this Hosting site. | Ready (pending Hosting deploy approval) |
| **Firestore `(default)` Database** | Native `(default)` database currently contains **0 collections and 0 documents**. | Clean slate for one-time custodian bootstrap |
| **Firestore Security Rules** | Live deployed `cloud.firestore` ruleset (`rulesets/3aa02f24-ba94-4597-bb11-37810df3e75c`, updated `2026-12-05T14:50:47Z`) is an outdated **232-line** baseline lacking Stage 2.1–2.6, RBAC, workflow, CMS, continuity, and `export_manifests` rules. | **Blocker until `firestore.rules` + `firestore.indexes.json` deploy** |
| **Firebase Auth & Google Super Admin** | `1` Auth account present: UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2` (`provider: google.com`, `emailVerified: true`, `customAttributes: null`). | Verified UID; requires one-time custodian bootstrap + custom domain Auth allowlist |
| **Firebase Storage & Billing** | `firebasestorage.googleapis.com` API returns `403 PERMISSION_DENIED` (API disabled / no bucket provisioned); `firebase.storage` rules release returns `404 NOT_FOUND`. | **Binary Storage uploads disabled in production build (`STORAGE_UPLOADS_ENABLED = false`)** |
| **Institutional Control Planes** | Four distinct authorities must be tracked in Admin Studio → Asset Register after launch: (1) Portal Super Admin UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2`, (2) Firebase/GCP Project IAM Owner (currently Firebase CLI authenticates with institutional account), (3) `sampriti.live` Domain Registrar, (4) Git Repository Owner. | Confirm IAM Owner permissions match institutional custody |

---

## 2. Emulator Isolation & Production Bundle Verification

- **Local Production Env (`.env.local`):** Verified non-secret flags `VITE_USE_EMULATORS=false`, `VITE_USE_CLOUD_FUNCTIONS=false`, `VITE_FIREBASE_PROJECT_ID=union-management-system-e455e`, `VITE_BASE_PATH=/`, and `VITE_ENABLE_STORAGE_UPLOADS` unset (`false`).
- **Source Provenance (`src/config/exportEngine.ts`):** `PORTAL_PROVENANCE_REF.gitCheckpointTag` is updated to `'pre-standalone-portal-deployment'` so all institutional export manifests tie cleanly to this release candidate.
- **Seed & Quick-Login Guardrails:**
  - `EMULATOR_QUICK_ACCOUNTS` quick-login buttons and emulator host warnings in `src/components/auth/LoginPage.tsx` and `src/components/auth/AccessStates.tsx` render **only** when `USE_FIREBASE_EMULATORS === true`.
  - `src/services/firebase/client.ts` connects Auth/Firestore/Storage/Functions emulators **only** inside `if (USE_FIREBASE_EMULATORS && !emulatorsConnected)`.
  - `scripts/seed-emulator-demo.mjs` hardcodes project `demo-sampriti-local-test` and exits immediately with code `1` unless `FIREBASE_AUTH_EMULATOR_HOST` and `FIRESTORE_EMULATOR_HOST` point to `127.0.0.1`.
  - `vite.config.ts` disables public sourcemaps (`sourcemap: false`) and outputs clean production assets to `dist/`.
  - `.gitignore` excludes `.env*` (except `.env.example`), `.firebaserc`, `functions/.env`, `*.serviceAccountKey*.json`, `firebase-debug*.log`, `.firebase/`, and `dist/`.

---

## 3. Disabled & Restricted Capabilities on Spark (`$0/month`)

To uphold **AGENTS.md** and prevent silent failures or weakened security:

1. **Firebase Storage Binary Uploads (`STORAGE_UPLOADS_ENABLED = false` in production):**
   - `src/config/firebase.config.ts` exports `STORAGE_UPLOADS_ENABLED = USE_FIREBASE_EMULATORS || import.meta.env.VITE_ENABLE_STORAGE_UPLOADS === 'true'`.
   - `src/services/storage/storage.service.ts` and `src/services/functions/stage25Api.ts` throw an explicit error before attempting `uploadBytes` / `getBlob` if `!STORAGE_UPLOADS_ENABLED`.
   - File upload inputs in **Media Library** (`WebsiteMediaLibraryPanel.tsx`), **Branding Logo** (`BrandingNavigationTab.tsx`), **Profile Avatar** (`MemberProfilePage.tsx`), **Tasks Brief/Submission Attachments** (`TasksPage.tsx`), and **Competition Entries** (`EventParticipationSection.tsx`) are cleanly disabled or restricted in production Spark builds.
   - **Working Spark Alternative:** Media Library curated `https://` URLs and relative Firebase Hosting static paths (`/cms-assets/...`) remain fully enabled.
2. **Unauthenticated Public Event Registration (`publicRegistrationEnabled: false`):**
   - Locked `false` across `stage25Api.ts`, `stage26Api.ts`, `websiteTemplates.ts`, `WebsitePublicFeedsPanel.tsx`, and `firestore.rules`. External public registration remains disabled until Cloud Functions + App Check abuse protection are approved.
3. **Authoritative Backend-Verified Operations Deferred to Blaze:**
   - Client-side competition ranking calculations (`stage24Api.ts`) are explicitly labeled **Spark client previews** until approved and published (`competition_results.status == 'published'`).
   - Strict server-enforced registration race locks, server-side rubric score aggregation, automated Media binary zipping, Git source archive zipping (Modes 1, 3, and full Mode 6), and server push notifications require Blaze Cloud Functions / trusted CI infrastructure.

---

## 4. Safe One-Time Google Super Admin Initialization Procedure

**Target Auth Account:** Verified Google account UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2` (no email hardcoded in tracked source; verify `<verified-google-email>` matches `vyQyD9FUAYQlQ6psNkatF1BPR7o2` via dry run).

`scripts/bootstrap-super-admin.mjs` now enforces:
- Resolves `firebase-admin` reliably from `functions/package.json` (`createRequire`).
- Verifies `user.emailVerified === true` and optional `--uid` + `--email` cross-match.
- **Permanent Lock & Custody Guard:** Refuses execution if `system_settings/bootstrap.bootstrapLocked === true` **or** if any active `members` doc with `role == 'super_admin'` and `status == 'active'` already exists—preserving future Secretary two-step succession and preventing accidental overwrites.
- Creates (non-destructively via `.create()` / existence check) `members/vyQyD9FUAYQlQ6psNkatF1BPR7o2` (`role: 'super_admin'`, `status: 'active'`), `system_settings/bootstrap` (`bootstrapLocked: true`), `system_settings/portal_config`, `system_settings/credit_policy`, `academic_sessions/session_2026_2027`, `system_settings/active_session`, and an initial `audit_logs` record, plus sets Auth custom claim `{ role: 'super_admin' }`.

**Proposed Commands (Run ONLY After Rules Deploy & Explicit Owner Authorization):**
```powershell
# Step A — Preflight verification (read-only dry run; requires short-lived local Application Default Credentials)
node scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --email=<verified-google-email> --dry-run

# Step B — Execute one-time custodian initialization (writes lock permanently)
node scripts/bootstrap-super-admin.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --email=<verified-google-email>
```
*(Delete or revoke any temporary Service Account JSON key immediately after Step B completes; never place keys inside `d:\union`.)*

---

## 5. Exact Proposed Deployment Sequence (Awaiting Approval)

**Do NOT run any command below until explicit deployment authorization is given:**

1. **Pre-Flight Local Checks (Clean Production Environment):**
   - Confirm `.env.local` has `VITE_USE_EMULATORS=false`, `VITE_USE_CLOUD_FUNCTIONS=false`, `VITE_FIREBASE_PROJECT_ID=union-management-system-e455e`, `VITE_BASE_PATH=/`, and `VITE_ENABLE_STORAGE_UPLOADS` unset or `false`.
   - Confirm Firebase Console → Authentication → Settings:
     - **Authorized domains:** Add `portal.sampriti.live` (keep `union-management-system-e455e.web.app` and `union-management-system-e455e.firebaseapp.com`).
     - **User account linking:** Verify **Link accounts that use the same email** is enabled.
     - **Google provider:** Confirm Google Sign-In is enabled with Web SDK configuration matching `.env.local`.
2. **Deploy Firestore Security Rules & Composite Indexes ONLY:**
   ```powershell
   firebase deploy --only firestore --project union-management-system-e455e
   ```
   *(Do **not** deploy `storage` unless Storage bucket & billing policy are explicitly enabled; do **not** deploy `functions` on Spark.)*
3. **Run One-Time Google Super Admin Bootstrap (Section 4):**
   - Run Step A (`--dry-run`), verify UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2` and verified Google email match, then run Step B once.
4. **Build Production Release Candidate & Deploy Hosting:**
   ```powershell
   npm run build
   firebase deploy --only hosting --project union-management-system-e455e
   ```
5. **Pre-DNS Smoke Verification (`https://union-management-system-e455e.web.app`):**
   - Sign in with Google UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2`. Confirm direct entry into the portal **Dashboard** (never `PendingApprovalScreen`).
   - Confirm `system_settings/bootstrap.bootstrapLocked === true` and confirm Guest/Invite-Only enrollment rejects uninvited accounts.
   - Verify disabled Storage notice renders gracefully and System & Recovery → Asset Register + Backup Centre work cleanly.
6. **Subdomain-Only DNS Cutover (`portal.sampriti.live`):**
   - In Firebase Console → Hosting → **Add custom domain** → enter `portal.sampriti.live`.
   - Add **only** the subdomain `TXT` ownership verification record and `A` (or `CNAME`) record specified by Firebase for host `portal` at the DNS registrar.
   - **Preservation Check:** Leave root `@` (`sampriti.live`), `www`, `MX`, `SPF`, and any existing website records completely untouched.
7. **Post-Cutover Sign-Off (`https://portal.sampriti.live`):**
   - Repeat Google Sign-In on `https://portal.sampriti.live`, populate **Admin Studio → System & Recovery → Institutional Asset Register**, execute an initial JSON backup manifest, and confirm original `https://sampriti.live` loads identically.

---

## 6. Rollback Procedures

| Failure Mode | Immediate Rollback Action | Impact on `sampriti.live` |
| :--- | :--- | :--- |
| **Hosting UI / bundle issue** | Run `firebase hosting:rollback --project union-management-system-e455e` (or deploy prior checkpoint `git checkout pre-stage-3 && npm run build && firebase deploy --only hosting`) | Zero impact on `sampriti.live` |
| **Security rules regression** | Restore previous rules snapshot or lock writes temporarily via Firebase Console Rules history (`rulesets/3aa02f24-ba94-4597-bb11-37810df3e75c` prior baseline) | Zero impact on `sampriti.live` |
| **Custodian / member state issue before public onboarding** | Pause invites (`registrationMode: 'invite_only'`), inspect `audit_logs`, never unlock bootstrap for arbitrary users | Zero impact on `sampriti.live` |
| **Subdomain DNS misconfiguration** | Remove `portal` subdomain record / custom domain binding in Firebase Hosting | Zero impact on apex `sampriti.live` |

---

## 7. Remaining Blockers & Pre-Approval Checklist

- [ ] **Owner IAM Confirmation:** Verify whether institutional CLI account or owner Google account holds **Owner / Editor** IAM role on `union-management-system-e455e` to run `firebase deploy` and mint short-lived bootstrap credentials.
- [ ] **Firebase Auth Console Setup:** `portal.sampriti.live` added to Auth → Authorized Domains & Google Sign-In enabled.
- [ ] **Decision on Storage Uploads:** Confirm launch proceeds on Spark `$0/month` with binary Storage uploads disabled (`STORAGE_UPLOADS_ENABLED = false`, using external `https://` URLs & future Hosting `/cms-assets/`), **or** defer go-live if binary file uploads are required Day 1.
- [ ] **Explicit User Authorization:** Owner approval required before running `firebase deploy`, `bootstrap-super-admin.mjs` against production, or DNS updates for `portal.sampriti.live`.
