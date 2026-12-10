# SAMPRITI Revised Strategy & Institutional Source & Data Portability Specification

**Baseline Checkpoint Preserved:** Commit `d32bb85` (`pre-stage-3`)  
**Target Subdomain (Proposed):** `portal.sampriti.live` (standalone Management Portal & CMS hosted separately from existing `sampriti.live`)

---

## Part 1 — Revised Project Strategy (Permanent Architectural Decisions)

Update [PROJECT_VISION.md](file:///d:/union/PROJECT_VISION.md), [AGENTS.md](file:///d:/union/AGENTS.md), and the project roadmap ([PHASE_2_CONFIGURATION_ENGINE_PLAN.md](file:///d:/union/PHASE_2_CONFIGURATION_ENGINE_PLAN.md)) to embed the following permanent decisions:

1. **Retain Original `sampriti.live`:** Preserve the existing `sampriti.live` website; do not replace or redesign it from scratch.
2. **Complete Management System & CMS Independently:** Finish and harden the management portal and CMS standalone first.
3. **Proposed Subdomain `portal.sampriti.live`:** Host the independent SAMPRITI Management Portal and CMS under `portal.sampriti.live` (subject to authorized DNS/Hosting rollout).
4. **Deferred Original Site Integration:** Integrate the original `sampriti.live` site only after recovering and inspecting its actual source repository in Stage 3+.
5. **Firebase Spark First:** Prefer Firebase Spark (`$0/month`) wherever security-critical rules can be enforced cleanly in `firestore.rules` / `storage.rules` / Hosting.
6. **Automated Firebase Hosting Asset Publishing Exploration:** Evaluate automated static asset publishing workflows (e.g., repository-backed Firebase Hosting asset deploy / curated HTTPS CDN paths) for public photographs and PDFs instead of mandatory paid Cloud Storage / Blaze.
7. **Preserve All Existing CMS Capabilities:** Retain the 9-section Website Studio, 19-block Page Builder, Publications, Editorial Board, Media Library, Appearance/Nav/SEO, and `/website-preview`.
8. **Permanent Institutional Source-Code Ownership & Data Portability:** Future Secretaries must be able to retrieve the latest website source, published CMS content, available media, and management system source through a secure institutional export mechanism.

---

## Part 2 — Institutional Source & Data Portability (`Admin Studio → System & Recovery → Institutional Export Centre`)

Reuse and extend the Stage 2.6 Backup & Recovery architecture with **six export modes**:

| Mode | Scope | Security & Feasibility Rule |
| :--- | :--- | :--- |
| **1. Public website source code + latest published CMS content** | Original `sampriti.live` repository + compiled `website_published` / `website_releases` snapshot | Original source unavailable & no trusted server repo-packager in Spark -> **Restricted / Deferred** (contract + manifest preview only; **no misleading fake download button**). |
| **2. Standalone static public website snapshot** | Self-contained offline-capable HTML/CSS/asset-manifest static website bundle compiled strictly from **published** CMS content (`website_releases`, `website_published`, `publications`, `editorial_boards`, `public_*`) | **Feasible & Implemented Locally (Published-Only + Strict XSS Escaping)** — requires zero continuous Firestore connectivity to render offline. |
| **3. Management system and CMS source code** | Authoritative management portal Git repository archive + dependency manifest + commit provenance | Client browser lacks trusted server Git tarball signer/packager in Spark -> **Restricted / Contract-Only** (verified Git repository provenance & manual/CI archive instructions; **no misleading fake download button**). |
| **4. Authorized institutional database export** | Paginated Stage 2.6 structured JSON / CSV backups with SHA-256 integrity checks & manifests | **Implemented & Enforced** (extends Stage 2.6 `continuity.backup` + strict private-contact opt-in isolation). |
| **5. Available media and publication files** | `media_assets` metadata, verified HTTPS URLs, Firebase Storage refs, plus client-accessible public asset download list where CORS permits | **Implemented (Metadata + Client Fetch Contract)**; clearly labels missing CORS/Storage bucket binaries vs full CLI archive (`gsutil` / Hosting bundle). |
| **6. Complete institutional recovery package** | Unified recovery bundle combining source repo refs, DB backup, media index, dependency manifest & DR instructions | Full server-signed source+DB+binary package requires trusted packaging runner -> **Restricted / Contract & Partial Client Package** (generates client-feasible metadata/DB/static-snapshot index & exact recovery runbook without claiming complete DR). |

Required metadata across exports & manifests:
- Version identifiers (`exportSchemaVersion`, `backupSchemaVersion`), Git repository & commit/tag reference, active CMS `releaseId` / `releaseNumber`, ISO timestamps, file/collection inventories, SHA-256 integrity checksums (explicitly described as integrity checks, **not** cryptographic authenticity), dependency manifest summary (`package.json` / Firebase SDK versions), and recovery instructions.
- Enforce complete-source & institutional export audit/access strictly for **verified active Super Admin authority** (`firestore.rules` + email-verified checks), beyond frontend visibility.
- Never expose private Git credentials, service account JSON keys, OAuth tokens, passwords, or `.env*` secrets.

---

## Part 3 — Audit & Deliverables (Strict Local Scope)

Deliver:
1. `INSTITUTIONAL_PORTABILITY_SPEC.md` (this file)
2. Updated [PROJECT_VISION.md](file:///d:/union/PROJECT_VISION.md), [AGENTS.md](file:///d:/union/AGENTS.md), and roadmap ([PHASE_2_CONFIGURATION_ENGINE_PLAN.md](file:///d:/union/PHASE_2_CONFIGURATION_ENGINE_PLAN.md))
3. `SOURCE_EXPORT_ARCHITECTURE.md` (architecture + future integration contracts for source retrieval, static generator, media packaging, and automated Hosting asset publishing)
4. `STANDALONE_PORTAL_DEPLOYMENT_PLAN.md` (production-readiness audit: Auth, Super Admin init, Firestore/Storage rules, Spark vs Blaze, institutional ownership, `portal.sampriti.live` plan)
5. Implementation & security verification report (`INSTITUTIONAL_PORTABILITY_IMPLEMENTATION_REPORT.md`) + automated unit & emulator rules tests for export authorization & data isolation.

Non-negotiable prohibitions:
- **Do not deploy**, activate Blaze billing, initialize production Firebase, change IAM or DNS, or modify `sampriti.live`.
- Stop after implementation and verification of supported functionality and await approval.
