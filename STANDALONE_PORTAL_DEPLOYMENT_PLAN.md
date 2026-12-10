# Standalone Portal Production-Readiness Audit & Deployment Plan (`portal.sampriti.live`)

**Audit Date:** 2026-12-10  
**Target Firebase Project:** `union-management-system-e455e` (Firestore `(default)`, STANDARD Native)  
**Proposed Portal Subdomain:** `portal.sampriti.live` *(original `sampriti.live` retained separately)*  
**Current Action Status:** Read-only audit complete. Zero production writes, deployments, Blaze activation, IAM changes, or DNS changes performed.

---

## 1. Empirical Production-Readiness Audit Findings (`union-management-system-e455e`)

| Audit Area | Current Observed State (Verified Read-Only) | Required Action Before `portal.sampriti.live` Launch |
| :--- | :--- | :--- |
| **1. Authentication & Google Sign-In** | `1` Auth user exists (`uid: vyQyD9FUAYQlQ6psNkatF1BPR7o2`, `google.com`, `emailVerified: true`, `customAttributes: null`). | Verify **Link accounts that use the same email** in Firebase Auth Settings + add `portal.sampriti.live` under **Authorized domains** before launch. |
| **2. Super Admin Bootstrap & Firestore DB** | Firestore `(default)` currently contains **0 collections and 0 documents** (`members`, `system_settings/bootstrap`, `portal_config`, `credit_policy`, `active_session` absent). `.env.local` runs Spark mode (`VITE_USE_CLOUD_FUNCTIONS=false`), so `functions/.env` is not read client-side. | With explicit user approval, run one-time custodian bootstrap creating `members/vyQyD9FUAYQlQ6psNkatF1BPR7o2` (`role: 'super_admin'`, `status: 'active'`), locked `system_settings/bootstrap`, `portal_config` (`invite_only`), `credit_policy`, initial `academic_sessions`, and `config_published/sampriti`. |
| **3. Firestore & Storage Security Rules** | Deployed `cloud.firestore` ruleset (`rulesets/3aa02f24-ba94-4597-bb11-37810df3e75c`, updated `2026-12-05T14:50:47Z`) is an older **232-line** file lacking Stages 2.1–2.6 rules (`enrollment_requests`, `export_manifests`, CMS, etc.). `firebase.storage` rules returned `404 NOT_FOUND`. | Deploy repository [firestore.rules](file:///d:/union/firestore.rules) and [firestore.indexes.json](file:///d:/union/firestore.indexes.json). Deploy [storage.rules](file:///d:/union/storage.rules) only if/when Storage bucket is enabled. |
| **4. Firebase Storage & Billing Eligibility** | `firebasestorage.googleapis.com` API returned `403 PERMISSION_DENIED` (API disabled / Storage bucket not provisioned on current Spark project). | Keep Storage **optional** on Spark: use curated `https://` URLs or Hosting static assets (`/cms-assets/...`) for public photographs/PDFs unless/until Blaze billing + Storage bucket provisioning is explicitly approved. |
| **5. Spark Mode Compatibility** | Management Portal, Roles, Workflows, Configuration Engine, CMS Page Builder, Static Snapshot Export, Health/Backup/Recovery/Handover/Assets, and `export_manifests` all enforce security via `firestore.rules` on Spark (`$0/month`). | Keep `VITE_USE_CLOUD_FUNCTIONS=false`. Clearly keep client-side competition ranking previews (`stage24Api.ts`) labeled provisional until coordinator Publish, and keep `publicRegistrationEnabled: false`. |
| **6. Institutional Ownership** | Firebase CLI currently authenticates with the institutional CLI account; `.firebaserc` points to `union-management-system-e455e`. | Document all 4 separate control planes in **Institutional Asset Register**: (a) Portal Super Admin, (b) Firebase/GCP IAM Owner, (c) `sampriti.live` Domain Registrar, (d) GitHub Org/Repo Owner. |
| **7. `portal.sampriti.live` Hosting Config** | Firebase Hosting site `union-management-system-e455e` (`https://union-management-system-e455e.web.app`) is active on Spark. `sampriti.live` is not bound to this Hosting site. `vite.config.ts` supports `VITE_BASE_PATH=/`. | When authorized: either link custom domain `portal.sampriti.live` to Firebase Hosting site (via registrar DNS `A`/`TXT` records) or provision dedicated Hosting target (`firebase target:apply hosting portal ...`) without touching root `sampriti.live` DNS `A` records! |

---

## 2. Controlled Rollout Sequence for Standalone `portal.sampriti.live` (Future Authorized Phase)

1. **Governance Sign-Off:** Obtain explicit authorization from the Faculty Advisor / Super Admin to initialize production Firebase rules & custodian bootstrap.
2. **Pre-Flight Build & Environment Check:** Confirm `.env.local` (`VITE_FIREBASE_PROJECT_ID=union-management-system-e455e`, `VITE_BASE_PATH=/`, `VITE_USE_CLOUD_FUNCTIONS=false`, `VITE_USE_EMULATORS=false`). Add `portal.sampriti.live` to Firebase Authentication → Authorized Domains.
3. **Rules & Indexes Rollout:**
   - `firebase deploy --only firestore --project union-management-system-e455e`
   - *(Only if Storage bucket enabled)*: `firebase deploy --only storage --project union-management-system-e455e`
4. **One-Time Custodian & Baseline Seed:** Bind `members/vyQyD9FUAYQlQ6psNkatF1BPR7o2` + locked `system_settings/bootstrap` + `portal_config` + `credit_policy` + active `academic_sessions` (`2026-2027`). Verify Google Sign-In enters Dashboard directly without `PendingApprovalScreen`.
5. **Hosting Deploy & Subdomain DNS (`portal.sampriti.live`):**
   - `npm run build` && `firebase deploy --only hosting --project union-management-system-e455e`
   - Verify on `https://union-management-system-e455e.web.app` first; then add **subdomain-only** DNS records for `portal.sampriti.live` (leaving apex `@` / `www` pointing strictly to the original `sampriti.live` host!).
6. **Post-Launch Continuity Check:** Seed non-secret entries in **Admin Studio → System & Recovery → Asset Register**, run an initial **Backup Centre** JSON export, and test Mode 2 **Offline Static Snapshot** export.
