# Stage B Production Hosting Deployment Report

**Deployment Timestamp:** 2026-12-10T17:02Z (`2026-12-10T22:32+05:30`)  
**Git Baseline Preserved:** `52d9bb6` *(Stage A report & script commit; tags `c9272b3` / `pre-standalone-portal-deployment` and `ab8e989` / `pre-standalone-portal-deployment-final` preserved)*  
**Target Firebase Project:** `union-management-system-e455e` (Project Number `560916674912`)  
**Live Preview URL:** `https://union-management-system-e455e.web.app`  
**Stage Scope Completed:** **Stage B Only** — Clean production build & Firebase Hosting deployment (`--only hosting`). **DNS for `portal.sampriti.live`, Cloud Functions, Storage, IAM, Blaze billing, and original `sampriti.live` (`sampriti-d6fcf`) were NOT modified.**

---

## 1. Firebase Hosting Release Identifiers

- **Site:** `sites/union-management-system-e455e` (`https://union-management-system-e455e.web.app`)
- **Release Name:** `sites/union-management-system-e455e/releases/1796922124734000`
- **Version Name:** `sites/union-management-system-e455e/versions/49ea0748812e877a`
- **Release Type & Status:** `DEPLOY` — `FINALIZED` (`7` files uploaded from `dist/`)

---

## 2. Pre-Deploy & Post-Deploy Infrastructure Verification

| Check Area | Verified State | Evidence / Result |
| :--- | :--- | :--- |
| **Target & Spark Preservation** | Verified Before & After Deploy | Cloud Billing API confirmed `billingEnabled: false`. Cloud Functions (`403` disabled) and Storage (`403` disabled) remain undeployed/unprovisioned. |
| **Legacy `sampriti.live` Preservation** | Verified Untouched | Original `https://sampriti.live/` returned `HTTP 200` (`SAMPRITI | The Scholarly Editorial of Shri Jagannath Medical College & Hospital (SJMCH), Puri`), completely separate from `union-management-system-e455e`. |
| **Firestore Rules & Indexes** | Verified Ready | Ruleset `projects/union-management-system-e455e/rulesets/df386a9d-f747-4684-bd0f-2780a76dbf66` (`2026-12-10T16:48:43.617241Z`) + **22 composite indexes** verified via `firebase firestore:indexes`. |
| **Custody & Invite-Only State** | Verified Unchanged | Single `members` record (`vyQyD9FUAYQlQ6psNkatF1BPR7o2`, `role: 'super_admin'`, `status: 'active'`), `system_settings/bootstrap.bootstrapLocked: true`, `registrationMode: 'invite_only'`, `config_published/sampriti` (`v1`), **0 synthetic demo accounts**. |
| **Production Build & Bundle Audit** | Verified Clean | `npm run build` bundled `2,126` modules cleanly with `.env.local` (`VITE_USE_EMULATORS=false`, `VITE_USE_CLOUD_FUNCTIONS=false`, `VITE_ENABLE_STORAGE_UPLOADS` unset). `dist/assets/*.js` contained `union-management-system-e455e` and **0 hits** for `superadmin.demo@sampriti.local`, `DemoPassword#2026`, `demo-sampriti-local-test`, `127.0.0.1:9099`, personal emails, or actual private keys (only the secret-blocking regex pattern). |

---

## 3. Deployed Route Verification (HTTPS & Browser Status)

### A. HTTPS SPA Rewrite Checks (Verified)
- `https://union-management-system-e455e.web.app/` → **HTTP 200** (exact match to `dist/index.html`)
- `https://union-management-system-e455e.web.app/admin` → **HTTP 200** (exact match to `dist/index.html`)
- `https://union-management-system-e455e.web.app/admin/website` → **HTTP 200** (exact match to `dist/index.html`)
- `https://union-management-system-e455e.web.app/admin/system` → **HTTP 200** (exact match to `dist/index.html`)
- `https://union-management-system-e455e.web.app/website-preview` → **HTTP 200** (exact match to `dist/index.html`)

### B. Interactive Chrome Browser Verification Status (Manual Owner Verification Required)
- **What Could Not Be Automated:** Connecting the browser subagent via Chrome DevTools MCP failed because Google Chrome was not running with remote debugging enabled (`DevToolsActivePort` ENOENT), and production Google OAuth authentication for UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2` requires interactive human login.
- **Manual Owner Verification Checklist (Run Before Authorizing Stage C):**
  1. Open **`https://union-management-system-e455e.web.app`** in Chrome. Confirm the login page shows **no** emulator quick-login buttons (`Super Admin (Emulator)` etc.).
  2. Click **Continue with Google** and sign in with your designated Super Admin Google account (`vyQyD9FUAYQlQ6psNkatF1BPR7o2`). Confirm direct entry into the portal **Dashboard** (no redirect to `PendingApprovalScreen`).
  3. Navigate directly (and test browser refresh) on:
     - **`/admin`** (Administration Studio & Role/Workflow/Event builders)
     - **`/admin/website`** (Website Manager & Media Library — confirm binary Storage file upload is disabled with Spark unprovisioned notice, and Competition official Result Publish button is locked disabled)
     - **`/admin/system`** (System & Recovery — Health, Backup Centre, Asset Register, Export Centre confirming Git checkpoint & Super Admin gate)
     - **`/website-preview`** (Isolated website preview renderer)
  4. In an **Incognito** window, sign in with a separate non-invited Google account (or test uninvited sign-in) and verify it is gated at **Request SAMPRITI Portal Access** (`invite_only`) and cannot read `/admin` or write protected collections.

---

## 4. Maintenance-Page Recovery Procedure (Release #1 Safeguard)

Because `sites/union-management-system-e455e/releases/1796922124734000` (`version 49ea0748812e877a`) is the **first** Hosting release, there is no prior Hosting version ID available for `firebase hosting:clone`. If an immediate Hosting takedown or maintenance screen is required before Release #2 exists:

1. Build or swap a static maintenance directory cleanly outside `dist/` (e.g., temporary directory `maint_dist/index.html` showing a static *"SAMPRITI Management Portal — Scheduled Maintenance"* notice with HTTP meta/branding and zero Firebase write logic):
   ```powershell
   mkdir maint_dist -Force
   @"
   <!doctype html><html lang="en"><head><meta charset="utf-8"><title>SAMPRITI Portal — Maintenance</title></head><body style="font-family:sans-serif;max-width:540px;margin:80px auto;padding:24px;color:#102542;"><h1>SAMPRITI Management Portal</h1><p>Scheduled maintenance is in progress. Please check back shortly.</p></body></html>
   "@ | Set-Content maint_dist/index.html -Encoding utf8
   ```
2. Deploy ONLY that static maintenance directory to `union-management-system-e455e` (or temporarily write `{"hosting":{"public":"maint_dist","rewrites":[{"source":"**","destination":"/index.html"}]}}` to a temp config file `firebase.maintenance.json`):
   ```powershell
   npx firebase deploy --only hosting --project union-management-system-e455e -c firebase.maintenance.json
   ```
3. To lock Firestore simultaneously if needed during an incident, deploy [firestore.emergency.rules](file:///d:/union/firestore.emergency.rules) (never restore the outdated 232-line ruleset).
4. Clean up `maint_dist` / `firebase.maintenance.json` and restore full functionality via `npm run build && firebase deploy --only hosting --project union-management-system-e455e` once verified. Once Release #2+ exists, future rollbacks use:
   ```powershell
   npx firebase hosting:clone union-management-system-e455e:<PREV_VERSION_ID> union-management-system-e455e:live --project union-management-system-e455e
   ```

---

## 5. Remaining Blockers Before Stage C (`portal.sampriti.live` Custom Domain Cutover)

1. **Interactive Owner Verification (Section 3B):** Owner must sign in at **`https://union-management-system-e455e.web.app`** with Google UID `vyQyD9FUAYQlQ6psNkatF1BPR7o2`, verify `/admin`, `/admin/website`, `/admin/system`, `/website-preview`, disabled Spark controls, and uninvited-user gating.
2. **Name.com DNS Control Access:** Required when authorized to add the subdomain-only `TXT` verification + `portal` `A`/`CNAME` records without disturbing `sampriti.live` (`199.36.158.100`).
3. **Explicit Stage C Authorization:** Required before adding custom domain `portal.sampriti.live` in Firebase Console Hosting and applying subdomain DNS records.
