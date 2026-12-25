# PROJECT_VISION.md — Permanent Architectural Objective

## Founding Mandate

**The original developer must be the last Secretary who needs to modify source code for routine society administration.**

Future Secretaries and society leaders of **SAMPRITI — The Journal Society** (Shri Jagannath Medical College and Hospital, Puri) must be able to independently operate, administer, configure, export, and sustain the management portal and public society platform without editing source code, paying for AI coding tools, running routine terminal commands, opening Firebase Console, or performing manual code redeployments for any supported administrative operation.

## Permanent Strategic Decisions (Pre-Stage 3 Revised Mandate)

1. **Retain Original `sampriti.live`:** Preserve the existing `sampriti.live` public website; do not build an unsolicited replacement website.
2. **Independent Portal & CMS Completion:** Complete, harden, and operate the SAMPRITI Management Portal and WordPress-style CMS independently under **`portal.sampriti.live`** (proposed production subdomain).
3. **Recovered-Source Integration Later:** Integrate the original `sampriti.live` website with live CMS feeds only after its source files are recovered and inspected.
4. **Firebase Spark First & Automated Hosting Asset Publishing:** Prefer Firebase Spark (`$0/month`) wherever securely feasible; explore automated Firebase Hosting static asset publishing pipelines for public photographs and PDFs instead of mandatory paid Cloud Storage / Blaze.
5. **Preserve CMS Customization Capabilities:** Retain all Page Builder, Publications, Editorial Board, Media Library, Appearance/Nav/SEO, and `/website-preview` capabilities.
6. **Institutional Source Ownership & Data Portability:** Establish institutional source-code custody (authoritative Git repository ownership) and complete data/website portability (`Backup Centre` + `Institutional Export Centre`) as permanent objectives so future Secretaries can retrieve source references, published CMS content, offline website snapshots, available media, and authorized data exports cleanly.

## Permanent Architectural Principles

1. **Runtime Configurability Over Hardcoding:**
   - Branding, logos, favicons, themes, academic sessions, event & announcement categories, default venues/designations, credit policies, achievement milestones, leaderboard behavior, navigation visibility/ordering, workflows, and CMS content must resolve at runtime from versioned Firestore configuration documents (`config_published/sampriti`) with safe fallback defaults.
2. **Draft -> Isolated Preview -> Atomic Publish -> Versioned Rollback:**
   - All administrative edits occur safely in `config_drafts/sampriti`, support non-destructive live in-browser preview for staff, publish atomically with monotonic version tracking (`config_versions/{versionId}`), and allow 1-click rollback via creation of a new immutable version.
3. **Database-Enforced Authorization (Zero UI-Only Security):**
   - Navigation visibility or hidden buttons must never act as security boundaries. Every role custody rule, credit cap, PII separation boundary, succession state transition, and draft/publish restriction must be enforced directly in Firebase Security Rules (`firestore.rules`, `storage.rules`) and server callables when active.
4. **Institutional Continuity & Safe Annual Handover:**
   - Super Admin ownership is bound to the official institutional society account (`admin@example.org`) rather than an individual developer's personal account, with rule-enforced custody protection, two-step verified online succession, immediate outgoing privilege revocation, and permanent bootstrap lock.
5. **Firebase Spark Compatibility & Fiscal Discipline:**
   - Prioritize zero-cost Spark compatibility (the configured production Firebase project on the `(default)` Firestore database) for all supported administration workflows. Never introduce unnecessary paid services, Blaze billing triggers, or overengineered infrastructure without explicit user approval.
6. **Safe Data Evolution:**
   - Maintain backward compatibility with existing Firestore records (`members`, `tasks`, `events`, `credit_transactions`, `audit_logs`), execute private-data migrations safely and idempotently, and preserve immutable audit and version history trails.
