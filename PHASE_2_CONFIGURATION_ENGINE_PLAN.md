# Phase 2 Architecture Plan — Dynamic Configuration Engine & Central Administration Portal

**Target System:** SAMPRITI Journal Society Ecosystem (`[FIREBASE_PROJECT_ID]` hosting standalone portal at proposed `[INSTITUTIONAL_DOMAIN]` + future recovered-source integration with existing `[INSTITUTIONAL_DOMAIN]`)  
**Phase Objective:** Enable future non-technical Secretaries and society administrators to configure branding, workflows, academic sessions, forms, policies, modules, and public website content online—**zero source-code edits, zero terminal commands, zero redeployments**.  
**Infrastructure Strategy:** Firebase Spark-compatible core using versioned Firestore configuration documents and CDN-friendly reads, avoiding unnecessary third-party SaaS or premature multi-tenant overengineering while keeping clean society namespacing (`sampriti` first).

---

## 1. Comprehensive Inventory of Existing Hardcoded Configurations

Audit of the current repository (`d:\union\src\`) shows the following hardcoded values that must become runtime-configurable through the Phase 2 Configuration Engine:

| Domain | Current File(s) | Hardcoded Values / Behavior |
| :--- | :--- | :--- |
| **Society Identity & Branding** | `src/config/app.config.ts`, `src/components/layout/PortalShell.tsx`, `src/components/auth/LoginPage.tsx`, `src/services/db/admin.repo.ts`, `index.html`, `tailwind.config.js` | `'SAMPRITI'`, `'The Journal Society'`, `'Shri Jagannath Medical College and Hospital, Puri'`, `'Journal Society • SJMCH Puri'`, placeholder `'member@sjmch.edu'`, fixed navy/beige palette, absence of configurable logo/seal URLs |
| **Academic Sessions & Handover** | `src/services/db/admin.repo.ts`, `src/components/layout/PortalShell.tsx`, `src/pages/LeaderboardPage.tsx` | Single flat string `academicCycle: '2026–2027'`; no session status (`active` / `archived`), annual rollover wizard, archived snapshots, or session-scoped statistics/leaderboards |
| **Event & Announcement Categories** | `src/types/domain.ts`, `src/pages/EventsPage.tsx`, `src/pages/AnnouncementsPage.tsx` | Fixed TypeScript unions (`'journal_release' \| 'workshop' \| 'editorial_meet' \| 'symposium' \| 'general'` and `'general' \| 'editorial' \| 'event' \| 'urgent'`); hardcoded default venue `'SJMCH Auditorium, Puri'` |
| **Roles, Designations & Permissions** | `src/types/domain.ts`, `src/components/ui/Badges.tsx`, `src/pages/*`, `functions/src/index.ts`, `sparkFallback.ts` | Static 3-role model (`super_admin`, `secretary`, `member`) with hardcoded role checks in UI; hardcoded default designations (`'Super Admin / Chief Editor'`, `'Society Secretary'`, `'Editorial Member'`) |
| **Task Workflows, Priorities & Submissions** | `src/types/domain.ts`, `src/services/storage/storage.service.ts`, `src/pages/TasksPage.tsx` | Fixed priorities (`low`, `medium`, `high`, `urgent`), workflow labels, max attachment limits (`15 MB` / `5 MB`), allowed MIME list, and fixed submission form fields |
| **Credits, Achievements & Leaderboard** | `src/services/db/admin.repo.ts`, `src/pages/LeaderboardPage.tsx`, `src/pages/PerformanceCreditsPage.tsx` | Seeded milestones (`first_contribution`, `editorial_fellow`, `society_pillar`, `laureate_scribe`), hardcoded tie-breaker (`totalCredits` then `completedTasks`), hardcoded top-3 podium count, non-configurable leaderboard visibility |
| **Event Templates & Dynamic Registration** | `src/pages/EventsPage.tsx` | No reusable event/competition templates (editorial symposiums, quiz/article competitions), no dynamic public registration form builder, no participant submission/registration storage |
| **Module Visibility & Navigation** | `src/components/layout/PortalShell.tsx` | Hardcoded `navItems` routes, labels, ordering, and role visibility |
| **Public Website Content (`[INSTITUTIONAL_DOMAIN]`)** | *(Not yet connected)* | No Firestore-backed CMS schema for hero banners, publications/journal issues, editorial board rosters, public event showcase, photo galleries, FAQs, or drafts/preview/publish |
| **Admin Documentation & Onboarding** | `docs/FIREBASE_SETUP.md` | Developer-only markdown file; no in-portal SOP handbook, configuration help drawer, or handover guide for incoming non-technical Secretaries |

---

## 2. Core Architectural Principles

1. **Preserve Visual Design & Existing Operations:** Keep the refined editorial serif/navy/beige portal layout and existing operational workflows intact. Configurable themes alter CSS variables (`--brand-primary`, `--brand-accent`, `--brand-surface`), logos, and copy without rewriting React layouts.
2. **Draft -> Preview -> Publish -> Rollback Pipeline:** Every configuration edit happens in a **Draft** workspace (`config_drafts/sampriti`), can be previewed live in-browser (`?previewConfig=draft` client state for staff only) without affecting active members or `[INSTITUTIONAL_DOMAIN]`, and becomes live only upon explicit **Publish**, creating an immutable **Version Snapshot** (`config_versions/{versionId}`) enabling 1-click rollback.
3. **Consolidated Single-Document Reads (Quota Efficiency):** Instead of reading 15 separate settings docs on every page load, publishing compiles validated settings into a single `config_published/sampriti` document (plus small dedicated CMS collections for unbounded lists like publications and galleries). Each active portal client listens to `config_published/sampriti` (`1` real-time listener per session) so updates apply instantaneously without rebuilds or refreshes.
4. **Security Tiers Separate Display Flexibility From Rule Safety:** Secretaries can define custom role labels/titles and granular UI/module permissions (e.g., *Treasurer*, *Joint Secretary*, *Managing Editor*), while Firestore Rules continue anchoring writes cleanly to verified security tiers (`super_admin`, `secretary`/`staff` with permission map, `member`) so custom role names never open rule-bypass holes.
5. **SAMPRITI First, Society-Namespaced by Design:** All configuration paths live under society key `'sampriti'` (`config_published/sampriti`, `societies/sampriti/...`). Future committees can onboard onto the exact same architecture simply by adding another key without refactoring SAMPRITI's data.

---

## 3. Target High-Level System Architecture

```
+-------------------------------------------------------------------+
|                   Central Administration Portal                   |
|        (Admin Workspace UI / Integrated /admin Studio Tabs)       |
|  - Branding & Theme Studio      - Workflow & Credit Rules         |
|  - Session & Handover Wizard    - Role & Permission Matrix        |
|  - Form & Event Template Studio - CMS (Issues, Board, Galleries)  |
|  - Draft / Live Preview / Publish / Version History & Rollback    |
+---------------------------------+---------------------------------+
                                  | Reads/Writes Drafts & Versions
                                  v
+-------------------------------------------------------------------+
|                     Cloud Firestore (Spark Core)                  |
|                                                                   |
|  [Operational Layer]            [Configuration Engine]            |
|  - members/{uid}                - config_drafts/sampriti          |
|  - members/{uid}/private/*      - config_published/sampriti       |
|  - enrollment_requests          - config_versions/{vId}           |
|  - tasks, submissions           - academic_sessions/{sessionId}   |
|  - credit_transactions          - event_templates/{tplId}         |
|  - audit_logs                   - form_definitions/{formId}       |
|                                                                   |
|  [Public Website & Registration Layer (for [INSTITUTIONAL_DOMAIN])]        |
|  - cms_drafts/sampriti_*        - cms_published/sampriti_*        |
|  - publications/{issueId}       - galleries/{albumId}             |
|  - event_registrations/{regId}  - admin_handbook/{topicId}        |
+----------------+----------------------------------+---------------+
                 | Real-time snapshot               | Public read API
                 v                                  v
+---------------------------------+  +------------------------------+
|  SAMPRITI Management Portal     |  |  [INSTITUTIONAL_DOMAIN] Public Site   |
|  (Auth-gated Portal Consuming   |  |  (Consumes cms_published,    |
|   config_published/sampriti &   |  |   publications, editorial    |
|   preview override cleanly)     |  |   board, galleries & forms)  |
+---------------------------------+  +------------------------------+
```

---

## 4. Validated, Versioned Firestore Configuration Schema

### A. `config_published/{societyId}` (e.g., `sampriti`) — Runtime Source of Truth
```typescript
interface PublishedPortalConfiguration {
  schemaVersion: number;            // e.g., 1
  societyId: string;                // 'sampriti'
  publishedVersionId: string;       // Points to config_versions/{versionId}
  publishedVersionNumber: number;   // Monotonic integer: 1, 2, 3...
  publishedAt: string;
  publishedByUid: string;
  publishedByName: string;

  branding: {
    societyName: string;
    shortName: string;
    subtitle: string;
    institutionName: string;
    contactEmail: string;
    websiteUrl: string;             // 'https://[INSTITUTIONAL_DOMAIN]'
    logoUrl?: string;
    sealUrl?: string;
    faviconUrl?: string;
    theme: {
      primaryColor: string;         // Default '#102542'
      accentColor: string;          // Default '#D8C39E'
      surfaceColor: string;         // Default '#F7F3EA'
    };
  };

  session: {
    activeSessionId: string;        // e.g., '2026-2027'
    activeSessionLabel: string;     // e.g., 'Academic Session 2026–2027'
    registrationMode: 'invite_only' | 'open';
    allowSelfProfileEdit: boolean;
    enablePushNotifications: boolean;
  };

  taxonomy: {
    eventCategories: Array<{
      id: string;                   // 'journal_release' (stable slug)
      label: string;                // 'Journal Release'
      colorToken: string;
      enabled: boolean;
      sortOrder: number;
    }>;
    announcementCategories: Array<{
      id: string;
      label: string;
      badgeTone: 'navy' | 'amber' | 'rose' | 'emerald';
      enabled: boolean;
      sortOrder: number;
    }>;
    defaultVenues: string[];
    defaultDesignations: string[];
  };

  rolesAndPermissions: {
    customRoles: Array<{
      id: string;                   // e.g., 'joint_secretary', 'managing_editor'
      label: string;
      baseSecurityTier: 'super_admin' | 'secretary' | 'member';
      permissions: {
        manageEvents: boolean;
        manageTasks: boolean;
        reviewSubmissions: boolean;
        approveEnrollments: boolean;
        awardCredits: boolean;
        publishAnnouncements: boolean;
        manageWebsiteContent: boolean;
        editDraftConfig: boolean;
        publishConfig: boolean;     // Restricted to super_admin tier unless explicitly delegated
      };
    }>;
  };

  workflowAndCredits: {
    secretaryMaxAwardPerAction: number;
    deadlineReminderHoursBefore: number;
    priorities: Array<{
      id: 'low' | 'medium' | 'high' | 'urgent';
      label: string;
      defaultCredits: number;
    }>;
    maxAttachmentSizeMb: number;    // Guarded <= 15 MB on Spark
    maxAvatarSizeMb: number;        // Guarded <= 5 MB
    requireExternalLinkOnSubmit: boolean;
    requireAttachmentOnSubmit: boolean;
    leaderboard: {
      enabled: boolean;
      podiumSize: number;           // Default 3 (range 1–10)
      showCompletionRate: boolean;
      tieBreaker: 'completed_tasks' | 'earliest_joined';
      sessionScopedOnly: boolean;
    };
    achievementMilestones: Array<{
      badgeCode: string;
      title: string;
      description: string;
      iconName?: string;
      minCredits?: number;
      minCompletedTasks?: number;
      enabled: boolean;
    }>;
  };

  navigation: {
    items: Array<{
      moduleKey: 'dashboard' | 'events' | 'tasks' | 'members' | 'credits' | 'leaderboard' | 'announcements' | 'cms' | 'registrations' | 'admin' | 'handbook';
      label: string;
      route: string;
      visible: boolean;
      minTier: 'member' | 'secretary' | 'super_admin';
      sortOrder: number;
    }>;
  };
}
```

### B. `config_drafts/{societyId}` & `config_versions/{versionId}`
- `config_drafts/{societyId}` mirrors `PublishedPortalConfiguration` plus `dirtySections: string[]`, `lastEditedByUid`, `lastEditedAt`, and `baseVersionNumber` (for optimistic conflict detection when two admins edit concurrently).
- `config_versions/{versionId}` stores `{ id, societyId, versionNumber, changeSummary, publishedAt, publishedByUid, publishedByName, snapshot: PublishedPortalConfiguration, rolledBackFromVersionId?: string }`.
- Publishing validates schema constraints (`non-empty labels`, `podiumSize between 1 and 10`, `secretaryMaxAwardPerAction >= 0 && <= 1000`, `baseSecurityTier in ['super_admin', 'secretary', 'member']`), increments `versionNumber`, writes `config_versions/{vId}` (append-only immutable), and updates `config_published/{societyId}` atomically via batch/transaction.

### C. Academic Sessions & Annual Handover (`academic_sessions/{sessionId}`)
- Fields: `{ id, societyId, label, startDate, endDate, status: 'upcoming' | 'active' | 'archived', officerSummary, statsSnapshot, archivedAt, archivedByUid }`.
- **Annual Handover Wizard:** Guides outgoing leadership step-by-step:
  1. Freeze/snapshot final leaderboard, achievements, and credit totals for the closing session into `academic_sessions/{sessionId}.statsSnapshot`.
  2. Archive closed tasks/announcements/events by `sessionId` tag (never deleting historical audit trails or member credit history).
  3. Open new `academic_sessions/{nextId}` and update `session.activeSessionId`.
  4. Transfer officer designations & execute verified **Two-Step Super Admin Succession**.

### D. Event/Competition Templates & Dynamic Registration Forms
- `event_templates/{templateId}`:
  `{ id, title, categoryId, defaultVenue, defaultScheduleTemplate, defaultTaskBlueprints[], defaultRegistrationFormId, rulesMarkdown, visibility: 'internal' | 'public' }`.
- `form_definitions/{formId}`:
  ```typescript
  interface DynamicFormDefinition {
    id: string;
    societyId: string;
    title: string;
    description: string;
    status: 'draft' | 'published' | 'closed';
    linkedEventId?: string;
    maxSubmissions?: number;
    closesAt?: string;
    fields: Array<{
      id: string;
      label: string;
      type: 'text' | 'email' | 'phone' | 'number' | 'select' | 'multiselect' | 'textarea' | 'checkbox' | 'file';
      required: boolean;
      placeholder?: string;
      options?: string[];
      validation?: { minLength?: number; maxLength?: number; pattern?: string };
      sortOrder: number;
    }>;
  }
  ```
- `event_registrations/{regId}`:
  Stores submissions cleanly against `formId` & `eventId` with `status: 'submitted' | 'shortlisted' | 'approved' | 'rejected'`, internal notes, and CSV export!

### E. Public Website CMS Schema (`[INSTITUTIONAL_DOMAIN]` Integration Without Assuming Source Code)
To allow non-technical Secretaries to manage `[INSTITUTIONAL_DOMAIN]` independently of its current codebase:
- **Draft vs. Published Separation:**
  - `cms_drafts/{societyId}` + `cms_published/{societyId}` (single consolidated document for Hero Banners, Society Overview, Homepage Notice Ticker, Footer Links, Featured Issue ID, and Announcement Settings).
  - `publications/{issueId}` (`status: 'draft' | 'published' | 'archived'`, volume/issue number, publication date, cover image URL, PDF Storage/URL, article TOC array, editorial note, featured flag).
  - `editorial_boards/{boardId}` (academic session label, board title, ordered member/advisor cards with photos, roles, designations, affiliations).
  - `media_galleries/{albumId}` (event/album title, sessionId, cover image, ordered `{ url, caption, credit }` photo array, `published: boolean`).
- **Contract-First `[INSTITUTIONAL_DOMAIN]` Integration (Code-Agnostic):**
  - `[INSTITUTIONAL_DOMAIN]` simply reads the **publicly readable** `cms_published/sampriti`, `publications` (`where('status', '==', 'published')`), `editorial_boards` (`where('status', '==', 'published')`), `media_galleries` (`where('published', '==', true)`), and `form_definitions` (`where('status', '==', 'published')`) via Firestore REST/SDK!
  - Zero coupling to `[INSTITUTIONAL_DOMAIN]`'s framework (React, Next.js, static HTML, Vite, etc.)—whether `[INSTITUTIONAL_DOMAIN]` fetches JSON over Firestore REST API (`https://firestore.googleapis.com/v1/...`) or Firebase Web SDK, it consumes one clean public contract.

### F. Built-in Administrator Handbook (`admin_handbook/{topicId}`)
- Pre-populated interactive documentation topics (*Annual Handover Checklist*, *Reviewing Enrollment Requests*, *Publishing a Journal Issue*, *Creating Event Registration Forms*, *Managing Credits & Leaderboard*, *Emergency Rollback Guide*) rendered inside an in-portal **Admin Guide** tab/drawer, editable by Super Admins for society-specific institutional SOPs.

---

## 5. Security Considerations for the Dynamic Engine

1. **Strict Rule Isolation Between Public CMS, Staff Drafts, and Private Operational Data:**
   - `config_published/{societyId}` and `cms_published/*` contain strictly non-sensitive display/config data; `allow read: if true` only for `cms_published/*`, `publications` (`status == 'published'`), `editorial_boards` (`status == 'published'`), `media_galleries` (`published == true`), and `form_definitions` (`status == 'published'`).
   - `config_drafts/*` and `cms_drafts/*` are **never publicly readable** (`allow read, write: if isStaff()`).
   - `config_versions/*` is **append-only immutable** (`allow update, delete: if false`); only Super Admin / authorized publisher creates new versions.
   - `event_registrations`: unauthenticated or public registrants can `allow create` ONLY when the parent `form_definitions/{formId}.status == 'published'` (checked via `get()` in rules!) and cannot `allow read` other applicants' registrations (`allow read, update: if isStaff()`).
2. **Preventing Privilege Escalation Through Dynamic Roles (`role_definitions`):**
   - Custom role definitions (`role_definitions/{roleId}`) store human-readable titles, descriptions, badge colors, and 8 explicitly allowlisted operational boolean flags (`member_directory.manage`, `membership.approve`, `events.manage`, `tasks.manage`, `submissions.review`, `credits.award`, `announcements.manage`, `config.edit_draft`). Reserved future CMS flags (`website.manage_reserved`) are rejected directly by `firestore.rules`.
   - Operational authorization checks (`hasPermission(perm)`) evaluate both active membership status (`members/{uid}.status == 'active'`) and active role definition (`role_definitions/{customRoleId}.status == 'active'`) directly inside `firestore.rules` and `storage.rules` (even if Firebase Auth custom claims are stale). Only Super Admins can create, modify, archive, or assign custom roles, and archiving a role revokes access immediately.
   - Dynamic custom roles are strictly capped below Super Admin governance authorities (`config.publish` / `sessions.manage` / `roles.manage` / `succession.manage` remain `super_admin`-only).
3. **Rule-Level Bounds Validation:**
   - Even with dynamic configuration, `firestore.rules` enforces hard upper/lower bounds (`secretaryMaxAwardPerAction <= 1000`, `maxAttachmentSizeMb <= 15`, `podiumSize <= 10`, immutable `versions`).
4. **Anti-Spam / Abuse Mitigation for Public Registration Forms (`[INSTITUTIONAL_DOMAIN]`):**
   - Without Blaze Cloud Functions / App Check, public `event_registrations` `create` is protected by rule-level field validation (strict field size limits, `status == 'submitted'`, parent form `'published'` check, optional `closesAt` timestamp validation via `request.time`). Enabling **Firebase App Check (reCAPTCHA v3 / Enterprise)** is recommended before opening high-traffic public registration forms on `[INSTITUTIONAL_DOMAIN]`.
5. **Two-Step Super Admin Succession Integration (Carried From Phase 1 Review):**
   - Incorporate `system_settings/succession` (nomination -> verified incoming acceptance -> `bootstrap` & `members` switch) directly into the **Annual Handover Wizard**.

---

## 6. Central Administration Portal UI Modules

Rather than building a fragmented separate repo that duplicates auth and design tokens, deliver the **Central Administration Portal** cleanly as an expandable Studio workspace (`/admin/*`) sharing SAMPRITI's design language (and optionally mountable standalone if needed in Phase 3+):

1. **Branding & Navigation Studio:** Live form + instant color swatch preview, logo uploader, custom nav labels/visibility/order toggles.
2. **Session & Annual Handover Wizard:** Create/activate/archive academic sessions, generate end-of-year credit snapshots, and execute 2-step Super Admin succession.
3. **Taxonomy & Workflow Builder:** Add/rename/reorder event & announcement categories, default venues, task priority defaults, and submission requirements.
4. **Role & Permission Matrix:** Define custom society role titles (e.g., *Assistant Secretary*, *Creative Lead*) mapped to base security tiers and module checkboxes.
5. **Credits & Achievements Designer:** Manage credit caps, milestone badges, podium count, and session-scoped leaderboard rules.
6. **Event Templates & Dynamic Registration Studio:** Drag/reorder form builder (`FormBuilder`), link forms to events/competitions, inspect & export registrations (CSV).
7. **Website CMS (`[INSTITUTIONAL_DOMAIN]`) Manager:** Sub-modules for Hero Banners, Journal Publications/PDF Issues, Editorial Board Members, and Event Media Galleries—each supporting **Save Draft -> Live Preview -> Publish**.
8. **Publish Bar & Version History Timeline:** Persistent top bar showing unpublished draft badge, **Preview as Member**, **Publish Changes** modal requiring change summary note, diff summary, and **1-Click Rollback** to any previous version.
9. **Admin Handbook:** Searchable built-in administrator documentation & SOP checklist.

---

## 7. Phased Implementation Stages

| Stage | Scope | Key Deliverables | Spark Compatible? |
| :--- | :--- | :--- | :--- |
| **Stage 2.1: Core Config Engine & Versioning** *(Implemented & Verified Locally)* | Versioned schema (`config_drafts`, `config_published`, `config_versions`), Draft/Preview/Publish/Rollback workflow, Branding, Logos/Theme, Navigation, Event/Announcement Categories, Default Venues/Designations, Credit/Leaderboard settings | `ConfigurationContext`, `/admin/*` Central Administration Studio, single authoritative `config_published/sampriti`, updated `firestore.rules` + emulator & unit tests | **Yes (100% Spark)** |
| **Stage 2.2: Academic Sessions, Archives, Handover & Studio Organization** *(Implemented & Verified Locally)* | Scalable left-rail Administration Studio (`/admin/*` sections), academic session lifecycle (`upcoming` / `active` / `archived`) with rule-enforced single active session invariant, annual rollover & snapshot export, compact dashboard refinements | `academic_sessions` rules & guards, Annual Rollover Wizard inside Studio, Historical Archives Viewer, searchable Admin Handbook baseline, responsive mobile & desktop Admin Studio | **Yes (100% Spark)** |
| **Stage 2.3: Dynamic Roles, Granular Permissions & Configurable Workflow Engine** *(Implemented & Verified Locally)* | Rule-enforced custom roles (`role_definitions/{roleId}`), 8-key categorized permission matrix with escalation ceiling & instant archival revocation, visual Workflow Template Designer (`workflow_templates` + immutable `workflow_versions`), 6 built-in society presets, immutable `workflowSnapshot` pinning on tasks, reviewer isolation & self-approval ban, archived-session write locks | `permissionCatalog.ts`, `defaultWorkflows.ts`, `RolePermissionDesigner.tsx`, `WorkflowDesignerTab.tsx`, Firestore & Storage rules cross-service `hasPermission()` + immutable version tests | **Yes (Spark Rules + Client App; see Stage/Blaze note below)** |
| **Stage 2.4: Universal Events, Competitions, Dynamic Forms, Judging, Results & Safe Public Contract** *(Implemented & Verified Locally)* | Event/Competition Builder (Simple + Advanced), 12-field Form Builder + immutable `form_versions`, individual/team registration + atomic `event_slots` capacity & waitlist, blind judging with opaque `uploadKey` & random `participantCode`, weighted rubrics, deterministic tie-breakers, controlled corrections, `published` `resultId`-gated `competition_award` credits, `public_events` non-PII contract (`publicRegistrationEnabled: false`), archived competition locks | `competitionEngine.ts`, `formEngine.ts`, `stage24Api.ts`, `EventCompetitionStudioTab.tsx`, `FormBuilderTab.tsx`, `JudgingResultsStudioTab.tsx`, `EventParticipationSection.tsx`, `JudgeEvaluationDesk.tsx` | **Yes (Spark Rules + Client App; see public/backend boundary)** |
| **Stage 2.5: Website CMS, Visual Page Builder, Publications, Editorial Board, Media Library & Preview Renderer** *(Implemented & Verified Locally)* | Versioned atomic `website_releases` + `website_published` manifest (`website_drafts` + `website_pages` + immutable `website_page_versions`), 19 schema-validated components + 9 page templates, Publications Manager, Session-scoped Editorial Board + opt-in member import, Central Media Library (`/cms_media/draft/*` vs `/cms_media/public/*` + referenced delete lock), 6 granular CMS permissions separating editing from `cms.publish`, Appearance/Nav/SEO + Sitemap contract, isolated `/website-preview` renderer & safe portal projections | `websiteEngine.ts`, `websiteTemplates.ts`, `website.repo.ts`, `stage25Api.ts`, `WebsiteStudioWorkspace.tsx`, `WebsitePreviewRenderer.tsx`, `WebsitePreviewPage.tsx` | **Yes (Spark Rules + Client App; external URLs supported alongside Storage)** |
| **Stage 2.6: Institutional Continuity, Backup, Recovery & Administrator Handbook** *(Implemented & Verified Locally)* | Centralized Backup Centre (10 paginated categories, JSON + formula-safe CSV, SHA-256 manifest, private-contact isolation), non-destructive Recovery Centre (checksum/schema validation, diff preview, conflict check, `recovery_logs` interrupt recovery), 10-point Institutional Health Overview, unified Annual Handover Centre, zero-secret Institutional Asset Register, searchable 17-topic Administrator Handbook + contextual Studio help links | `continuityEngine.ts`, `handbookData.ts`, `continuity.repo.ts`, `stage26Api.ts`, `SystemContinuityWorkspace.tsx` + 6 panels, `firestore.rules`, `BACKUP_AND_DISASTER_RECOVERY_GUIDE.md`, `INSTITUTIONAL_HANDOVER_GUIDE.md`, `ADMINISTRATOR_HANDBOOK.md` | **Yes (Spark Rules + Client App; CLI disaster recovery documented separately)** |
| **Stage 2.6B (Pre-Stage 3): Institutional Source & Data Portability** *(Implemented Locally)* | 6-mode Institutional Export Centre under System & Recovery: offline static public website snapshot generator (HTML/CSS/JSON compiled strictly from published releases, zero continuous Firestore needed), Super-Admin-enforced `export_manifests`, available public media index & CORS-safe downloader, honest restriction of unprovisioned server source bundling without fake buttons, and `[INSTITUTIONAL_DOMAIN]` standalone readiness audit | `exportEngine.ts`, `InstitutionalExportPanel.tsx`, `firestore.rules` (`export_manifests` Super-Admin-only), `INSTITUTIONAL_PORTABILITY_SPEC.md`, `SOURCE_EXPORT_ARCHITECTURE.md`, `STANDALONE_PORTAL_DEPLOYMENT_PLAN.md` | **Yes (Client Offline Snapshot + Database Export; Automated CI/Git Source & Hosting Asset Pipeline Contracted)** |
| **Stage 3 (Future): Standalone `[INSTITUTIONAL_DOMAIN]` Launch & Recovered `[INSTITUTIONAL_DOMAIN]` Integration** | Launch standalone Management Portal & CMS under `[INSTITUTIONAL_DOMAIN]` while retaining original `[INSTITUTIONAL_DOMAIN]`; inspect recovered `[INSTITUTIONAL_DOMAIN]` source files before wiring CMS feeds (`website_published/sampriti`, `publications`, `editorial_boards`, `public_events`); deploy automated GitHub Actions Hosting asset publishing & optional Blaze App Check / server packagers | `[INSTITUTIONAL_DOMAIN]` hosting deploy, recovered `[INSTITUTIONAL_DOMAIN]` source integration, Hosting static asset publishing pipeline, optional Blaze Functions | **Hybrid (Spark Core + Hosting Assets; Optional Blaze Functions)** |

> [!NOTE]
> **Spark vs. Trusted Backend Boundary (Stages 2.3–2.4):**
> - **Enforced in `firestore.rules` & `storage.rules` on Spark:** Active member/custom-role `hasPermission()`, single active session invariant, immutable `workflow_versions` / `form_versions` / `rubric_versions`, atomic `event_slots` capacity counters & `waitlisted` routing, registration open/close windows, `anonymousJudging` PII field exclusion & opaque `uploadKey` Storage paths, `roundRules` scoring locks & score bounds, `published`-only `competition_results` visibility + mandatory post-publish `correctionReason`, `competition_award` credit provenance (`resultId` + non-archived event), and full archived-competition immutability.
> - **Executed in Spark Client (`stage24Api.ts`) / Recommended for Blaze Server Migration:** Client-calculated weighted totals (`JudgeEvaluationDesk`), deterministic ranking aggregation previews (`generateDraftCompetitionResult`), multi-stage workflow payload rules, and unauthenticated public registrations (`publicRegistrationEnabled: false` by default until Stage 2.5 App Check + Cloud Functions rate limiting / server-side validation are enabled).

> [!IMPORTANT]
> **Security Invariants for Stages 2.2–2.4:** Configuration documents are strictly declarative JSON schemas (`text`, `url`, `enum`, validated CSS hex, pre-defined component types). **Arbitrary executable code, custom JavaScript snippets, `<script>` injection, or unsanitized raw HTML (`dangerouslySetInnerHTML`) are strictly prohibited.** Multi-society expansion remains deferred until SAMPRITI's portal and `[INSTITUTIONAL_DOMAIN]` workflows are proven stable.

---

## 8. Infrastructure Costs & Limitations

- **Hosting & Database Cost on Spark (Stage 2.1–2.4):** **$0/month** within Spark quotas (Firestore: 50,000 reads/day, 20,000 writes/day, 1 GiB storage; Hosting: 10 GB/month).
  - Consolidated `config_published/sampriti` + `cms_published/sampriti` keep reads minimal (`~2` reads per portal load + active listeners).
- **Storage Limitation Note:** Uploading PDF journal issues, high-res gallery images, and logos requires an active Firebase Storage bucket on `[FIREBASE_PROJECT_ID]` (or external/public HTTPS media links if Storage bucket provisioning requires Blaze on the project). The CMS will support **both direct Firebase Storage uploads and verified external asset URLs** (e.g., Google Drive/CDN/existing static assets) so SAMPRITI is never blocked even if Storage limits apply!
- **When Blaze Would Become Necessary:** Only if SAMPRITI later exceeds Spark storage/egress quotas, needs automated server-side confirmation emails on event registrations, or deploys scheduled Firebase Functions.

---

## 9. Acceptance Criteria for Phase 2 Completion

Phase 2 will be considered complete and production-ready when:
1. **Zero-Code Routine Administration:** A non-technical Secretary can update society branding, academic cycle, event/announcement categories, credit policy, navigation labels, and public CMS content through the browser UI, with live reflection across the portal and zero source-code edits or rebuilds.
2. **Safe Publishing & Rollback:** Editing settings modifies only `config_drafts/sampriti`; staff can preview changes safely before publishing; publishing creates an immutable `config_versions/{vId}` record; and 1-click rollback restores any prior version cleanly.
3. **Role-Safe Permissions & Handover:** Custom role labels work cleanly without weakening Firestore security tiers; Two-Step Super Admin Succession + Annual Handover closes a session cleanly without losing historical credits or allowing former Super Admin bootstrap re-escalation.
4. **No Regressions on Existing Portal:** Existing members, tasks, submissions, events, credit ledgers, and visual design continue operating seamlessly with full backward compatibility (`fallback defaults` if any config key is missing).
5. **Automated Test Coverage:** Unit tests and isolated Firebase Emulator Security Rules tests verify draft/publish isolation, public registration create-only protection, immutable version history, and 2-step succession before any live deployment.
