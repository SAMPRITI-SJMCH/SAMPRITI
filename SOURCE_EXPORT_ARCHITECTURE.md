# Institutional Source & Data Portability Architecture (`SOURCE_EXPORT_ARCHITECTURE.md`)

**Baseline:** Commit `d32bb85` (`pre-stage-3`)  
**Target Architecture:** Standalone Portal & CMS at **`portal.sampriti.live`** alongside preserved original **`sampriti.live`**.

---

## 1. Six Export Modes — Implemented vs. Restricted Matrix

| Mode | Availability | Mechanism & Output | Security Boundary |
| :--- | :--- | :--- | :--- |
| **1. Public Website Source + Published CMS Content** | **Restricted (Trusted Packager + Recovered Source Required)** | No fake download button rendered. Shows release reference (`website_published/sampriti`), Git checkpoint metadata, and integration contract until original `sampriti.live` source is recovered & inspected. | Verified active Super Admin only (`export_manifests`). |
| **2. Standalone Static Public Website Snapshot** | **Implemented (`available_client_export`)** | `compileStandaloneStaticWebsiteSnapshot()` compiles self-contained offline `.html` + `.json` from strictly **published** releases, pages, publications, boards, media, events, announcements, achievements, and results. Works offline without Firestore connectivity. | Strict HTML escaping (`escapeHtml`), `isSafeCmsUrl()`, zero draft leakage, zero private member data. |
| **3. Management System & CMS Source Code** | **Restricted (Trusted Git / CI Packager Required)** | No fake browser download button. Shows pinned `PORTAL_DEPENDENCY_MANIFEST`, `gitCheckpointTag`, and CLI `git archive` instruction. | Verified active Super Admin only; zero Git tokens, `.env*`, or service keys exposed. |
| **4. Authorized Institutional Database Export** | **Implemented (`available_client_export`)** | Delegates directly to Stage 2.6 **Backup Centre** (`stage26Api.exportSocietyBackup`): paginated `limit(200)` + `startAfter`, JSON + formula-safe CSV, SHA-256 payload integrity checksum. | Enforced by `continuity.backup` + dual `member_directory.manage` check for `members/{uid}/private/*`; never claims full Firebase DR. |
| **5. Available Media & Publication Files** | **Implemented (Metadata & Public Inventory)** | `buildPublishedMediaInventoryExport()` builds sanitized JSON manifest of **published** `media_assets` & published `publications` PDFs with URLs, folders, attribution & Hosting/Storage paths. | Draft media (`/cms_media/draft/*`) is strictly excluded (`excludedDraftCount` reported). Full binary archival uses Hosting/CLI sync. |
| **6. Complete Institutional Recovery Package** | **Partial Manifest (Full Source+Binary Requires Trusted Runner)** | Produces a labeled **Partial Client Recovery Index & Offline HTML Snapshot** linking DB backup ref, CMS release ref, dependency manifest, Git provenance, and CLI runbook. | Explicitly refuses claiming full DR or bundling Auth hashes/Git secrets/Cloud Storage binaries in browser. |

---

## 2. Database Enforcement (`firestore.rules`)

- Helper `isVerifiedSuperAdmin()` enforces `isSuperAdmin() && isEmailVerified()` directly against active `members/{uid}`.
- Collection **`export_manifests/{exportId}`** is readable and creatable **strictly** by `isVerifiedSuperAdmin()`, validates `exportSchemaVersion == 1`, `exportedByUid == request.auth.uid`, valid `mode`, non-empty `checksumSha256`, and rejects any secret fields (`hasNoSecretFields`) or PEM/key patterns (`textHasNoSecretPattern`). All `update` and `delete` operations are denied (`if false;`).
- Regular `member` accounts, `secretary` accounts, stale `customClaims`, and even active custom-role holders with `continuity.*` permissions are denied access to `export_manifests`.

---

## 3. Future Integration Contracts (Stage 3+ Readiness)

### A. Trusted Source-Code Retrieval Contract
When Blaze Cloud Functions or an authenticated GitHub Actions / Cloud Run packager is introduced later:
1. Client sends an ID token from an `isVerifiedSuperAdmin()` session (`members/{uid}.role == 'super_admin'` and `email_verified == true`).
2. Trusted server/workflow verifies institutional GitHub App / deploy-key authentication **server-side** (never stored in Firestore or client JS), archives the target branch/tag (`git archive`) excluding `.env*`, `.firebaserc`, and service keys, and streams a signed `.zip` + SHA-256 digest.

### B. Static Website Generator & Recovered `sampriti.live` Contract
1. Original `sampriti.live` source files will be inspected **before** designing build adapters (zero premature assumptions about bundler/framework).
2. Read-only adapters consume solely published projections: `website_published/sampriti`, `website_releases/{id}`, `publications` (`status == 'published'`), `editorial_boards` (`status == 'published'`), `media_assets` (`status == 'published'`), `public_events`, `public_announcements`, `public_achievements`, and `public_results`.

### C. Automated Firebase Hosting Asset Publishing Contract (Spark-Friendly Media Alternative)
Because production audit showed `firebasestorage.googleapis.com` is currently unprovisioned on `union-management-system-e455e` while Firebase Hosting is active on Spark (`$0/month`):
1. Future automation (GitHub Actions workflow / CLI publish script) syncs approved public photographs and magazine PDFs into a clean static folder (e.g., `public/cms-assets/<assetId>/<filename>`) inside the Hosting target (`portal.sampriti.live` or `sampriti.live` Hosting site) and deploys via `firebase deploy --only hosting`.
2. `media_assets` documents store clean relative Hosting paths (`/cms-assets/...`) passing `isSafeCmsUrl()`, enabling zero-Blaze static CDN delivery for public photos/PDFs without needing paid Cloud Storage buckets. (Private task/blind-judging uploads remain separate from public Hosting assets.)

### D. Media Packaging Contract
- Automated archive pipeline reads published `media_assets` URLs (`sourceType == 'hosting_static'` or `storage` / curated `https://`), downloads accessible binaries in CI/CLI (`gsutil` / `curl`), bundles them with `sampriti-published-media-index.json`, and verifies SHA-256 integrity sums.
