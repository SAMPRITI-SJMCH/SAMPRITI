# Institutional Portability & Strategy Alignment Implementation & Security Verification Report

**Baseline Checkpoint:** `d32bb85` (`pre-stage-3`)  
**Scope:** Implementation of Revised Project Strategy (Retain `[INSTITUTIONAL_DOMAIN]`, Independent `[INSTITUTIONAL_DOMAIN]` Management & CMS, Spark First, Automated Hosting Asset Strategy, Source & Data Portability) and verified client-safe Institutional Export Centre under **Admin Studio → System & Recovery**.

---

## 1. Delivered Functionality vs. Intentionally Restricted Scope

- **Strategy & Governance Updates:**
  - Updated [PROJECT_VISION.md](./PROJECT_VISION.md), [AGENTS.md](./AGENTS.md), and [PHASE_2_CONFIGURATION_ENGINE_PLAN.md](./PHASE_2_CONFIGURATION_ENGINE_PLAN.md) with all 8 strategic decisions (`[INSTITUTIONAL_DOMAIN]`, retain original `[INSTITUTIONAL_DOMAIN]`, Spark-first architecture, Hosting static asset publishing exploration, and source/data portability custody).
  - Recorded complete spec in [INSTITUTIONAL_PORTABILITY_SPEC.md](./INSTITUTIONAL_PORTABILITY_SPEC.md).
- **Institutional Export Centre ([exportEngine.ts](./src/config/exportEngine.ts), [InstitutionalExportPanel.tsx](./src/components/admin/continuity/InstitutionalExportPanel.tsx), [stage26Api.ts](./src/services/functions/stage26Api.ts), [SystemContinuityWorkspace.tsx](./src/components/admin/continuity/SystemContinuityWorkspace.tsx)):**
  - **Implemented Downloadable Modes:**
    - Mode 2: Standalone Offline Static Public Website Snapshot (`.html` + `.json`, compiled strictly from published releases/content with HTML escaping and URL sanitization — works offline without Firestore).
    - Mode 4: Authorized Institutional Database Export (delegates directly to Stage 2.6 Backup Centre).
    - Mode 5: Available Published Media & PDF Inventory (exports only `status == 'published'` media/PDF references; `/cms_media/draft/*` strictly omitted).
    - Mode 6 (Partial Client Manifest): Recovery Index + Offline Snapshot + Dependency Manifest + CLI Runbook (explicitly refuses claiming full DR or bundling secrets/source tarballs).
  - **Explicitly Restricted Modes (No Misleading Download Buttons):**
    - Mode 1 (`public_website_with_cms`) & Mode 3 (`portal_cms_source`) display verified Git/CMS provenance, `PORTAL_DEPENDENCY_MANIFEST`, and `git archive` CLI instructions while blocking browser-side download because original `[INSTITUTIONAL_DOMAIN]` source is unrecovered and trusted server/CI tarball signing is absent on Spark.
- **Database-Enforced Authorization ([firestore.rules](./firestore.rules)):**
  - Added `isVerifiedSuperAdmin()` (`isSuperAdmin() && isEmailVerified()`) and immutable `export_manifests/{exportId}` rules blocking non-Super-Admins, custom-role delegates, stale custom claims, unverified admins, and secret-like fields/patterns.

---

## 2. Modified & Created Files

- **Specs, Strategy & Architecture Docs:** [INSTITUTIONAL_PORTABILITY_SPEC.md](./INSTITUTIONAL_PORTABILITY_SPEC.md), [PROJECT_VISION.md](./PROJECT_VISION.md), [AGENTS.md](./AGENTS.md), [PHASE_2_CONFIGURATION_ENGINE_PLAN.md](./PHASE_2_CONFIGURATION_ENGINE_PLAN.md), [SOURCE_EXPORT_ARCHITECTURE.md](./SOURCE_EXPORT_ARCHITECTURE.md), [STANDALONE_PORTAL_DEPLOYMENT_PLAN.md](./STANDALONE_PORTAL_DEPLOYMENT_PLAN.md), [INSTITUTIONAL_PORTABILITY_IMPLEMENTATION_REPORT.md](./INSTITUTIONAL_PORTABILITY_IMPLEMENTATION_REPORT.md)
- **Source & Rules:** [domain.ts](./src/types/domain.ts), [collections.ts](./src/services/db/collections.ts), [exportEngine.ts](./src/config/exportEngine.ts), [continuity.repo.ts](./src/services/db/continuity.repo.ts), [sparkFallback.ts](./src/services/functions/sparkFallback.ts), [stage26Api.ts](./src/services/functions/stage26Api.ts), [PortalDataContext.tsx](./src/contexts/PortalDataContext.tsx), [auditFormatter.ts](./src/utils/auditFormatter.ts), [InstitutionalExportPanel.tsx](./src/components/admin/continuity/InstitutionalExportPanel.tsx), [SystemContinuityWorkspace.tsx](./src/components/admin/continuity/SystemContinuityWorkspace.tsx), [AdminSettingsPage.tsx](./src/pages/AdminSettingsPage.tsx), [firestore.rules](./firestore.rules)
- **Tests:** [stage26Continuity.test.ts](./tests/unit/stage26Continuity.test.ts), [firestore.rules.test.ts](./tests/rules/firestore.rules.test.ts)

---

## 3. Standalone Portal Production Audit & Security Verification Summary

- Historical infrastructure audit details are intentionally omitted from this publication-safe summary; consult restricted institutional records for current custody and deployment evidence.
- Test results verified after final code/rules edits: see verification command outputs reported cleanly at handoff (`npm run typecheck`, `npm run test:unit`, `npm run build`, `npm --prefix functions run build`, and `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"`).
