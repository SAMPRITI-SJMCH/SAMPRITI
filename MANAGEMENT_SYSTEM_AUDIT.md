# Technical Architecture & System Audit Report

**Project:** SAMPRITI – Independent Society Management Portal (V1)  
**Target Institution:** Shri Jagannath Medical College and Hospital (SJMCH), Puri  
**Audit Date:** 2026-12-05  
**Audit Scope:** Full static codebase, Firebase configuration architecture, security rules, backend services, scalability, and long-term ecosystem readiness (Student Union, `sampriti.live`, Central Administration Portal, shared backend).

> **Notation Convention:** Throughout this report, **Existing Implementation** describes verified behavior currently present in the repository, while **Proposed Improvement** describes recommended future engineering work. No existing source files, dependencies, or live configurations were modified during this audit.

---

## 1. Technology Stack & Dependencies

### 1.1 Frontend Application ([package.json](file:///d:/union/package.json))
| Layer | Package / Tool | Configured Version | Role in System |
| :--- | :--- | :--- | :--- |
| UI Framework | `react`, `react-dom` | `^18.3.1` | Component-based SPA rendering |
| Language | `typescript` | `^5.7.3` | Strict static typing (`strict: true`, `noUnusedLocals`, `noUnusedParameters`) |
| Build Tool | `vite`, `@vitejs/plugin-react` | `^6.1.0`, `^4.3.4` | Dev server, env injection, production bundling (`dist/`) |
| Routing | `react-router-dom` | `^7.1.5` | Client-side routing with configurable `basename` (`VITE_BASE_PATH`) |
| Styling | `tailwindcss`, `postcss`, `autoprefixer` | `^3.4.17`, `^8.4.49`, `^10.4.20` | Utility-first design system with custom Navy/Beige tokens |
| Icons | `lucide-react` | `^0.475.0` | Vector icon library |
| Charts | `recharts` | `^2.15.1` | Bar and pie analytics charts on the dashboard |
| Firebase Client | `firebase` | `^11.3.0` | Auth, Firestore, Storage, Functions (`httpsCallable`), FCM (`messaging`) |

### 1.2 Backend / Cloud Functions ([functions/package.json](file:///d:/union/functions/package.json))
| Layer | Package / Tool | Configured Version | Role in System |
| :--- | :--- | :--- | :--- |
| Runtime Engine | Node.js | `22` (declared in `engines`) | Cloud Functions v2 execution environment |
| Admin SDK | `firebase-admin` | `^13.0.2` | Privileged Auth claims, Firestore transactions, FCM multicast |
| Functions SDK | `firebase-functions` | `^6.3.0` | `v2/https` (`onCall`) and `v2/scheduler` (`onSchedule`) triggers |
| Compiler | `typescript` | `^5.7.3` | Compiles `functions/src/` to `functions/lib/` (`NodeNext`) |

### 1.3 Observed Development Environment Notes
- **Local Tooling:** Global `firebase-tools` and Node.js (`v26.0.0`) are installed on the development machine, creating an engine mismatch warning (`node: 22` declared in `functions/package.json` vs `v26.0.0` local).
- **Missing Emulator Runtime:** Java JDK is not installed locally; therefore, the Firebase Local Emulator Suite (Firestore and Storage emulators configured in [firebase.json](file:///d:/union/firebase.json)) cannot currently run locally for offline automated rules testing.

---

## 2. Project Directory Structure

### Existing Implementation
```text
d:\union\
├── docs/
│   ├── FIREBASE_MIGRATION.md        # Runbook for migrating dev Firebase -> main site Firebase
│   └── FIREBASE_SETUP.md            # Dev Firebase Console & super-admin bootstrap guide
├── functions/
│   ├── .env.example                 # Template for BOOTSTRAP_SUPER_ADMIN_EMAIL
│   ├── package.json                 # Cloud Functions dependencies & scripts
│   ├── tsconfig.json                # NodeNext strict TS configuration
│   └── src/
│       ├── helpers.ts               # Admin SDK init, role verification, audit helper, constants
│       ├── index.ts                 # 16 callable functions + 1 scheduled cron function
│       ├── notifications.ts         # In-app batch writer + FCM multicast + token pruning
│       └── stats.ts                 # Server-side member metrics & achievement evaluation
├── public/
│   └── firebase-messaging-sw.js     # FCM background service worker (config via query params)
├── scripts/
│   ├── bootstrap-super-admin.mjs    # One-time Admin SDK CLI to grant initial super_admin
│   └── migrate-firebase-project.mjs # UID re-keying & Firestore data migration script
├── src/
│   ├── components/
│   │   ├── auth/
│   │   │   ├── AccessStates.tsx     # Config missing, loading, suspended, error, denied UI
│   │   │   └── LoginPage.tsx        # Email/Password sign-in, self-signup, reset, Google OAuth
│   │   ├── layout/
│   │   │   └── PortalShell.tsx      # Responsive sidebar, top bar, verification banner
│   │   └── ui/
│   │       └── Badges.tsx           # Role, status, priority badges, MemberAvatar, StatCard
│   ├── config/
│   │   ├── app.config.ts            # Branding, basePath, authMode, upload size constants
│   │   └── firebase.config.ts       # Env var loader & feature flags (USE_CLOUD_FUNCTIONS, etc.)
│   ├── contexts/
│   │   ├── AuthContext.tsx          # Auth gate state machine & eager profile bootstrap
│   │   └── PortalDataContext.tsx    # Global realtime Firestore subscriptions
│   ├── pages/                       # 10 functional portal route modules
│   ├── services/
│   │   ├── auth/                    # AuthProviderAdapter interface & Firebase Auth adapter
│   │   ├── db/                      # Domain-specific Firestore repository modules
│   │   ├── firebase/client.ts       # Singleton SDK initialization (forceLongPolling, persistence)
│   │   ├── functions/
│   │   │   ├── backendApi.ts        # Switchable router (Cloud Functions vs Spark fallback)
│   │   │   └── sparkFallback.ts     # Client-orchestrated Firestore mutations for Spark plan
│   │   ├── messaging/fcm.service.ts # Browser push registration & foreground listener
│   │   └── storage/storage.service.ts # Path builders & MIME/size upload validation
│   ├── types/domain.ts              # Core TypeScript domain models
│   ├── App.tsx                      # Router & role-guarded routes
│   ├── index.css                    # Tailwind layers & reusable component classes
│   ├── main.tsx                     # React root mount
│   └── vite-env.d.ts                # Vite ImportMetaEnv type declarations
├── .env.example / .firebaserc.example
├── firebase.json                    # Hosting, rules, indexes, functions, emulator ports
├── firestore.indexes.json           # 9 composite indexes
├── firestore.rules                  # Firestore RBAC security rules
├── storage.rules                    # Cloud Storage RBAC & file validation rules
├── tailwind.config.js / vite.config.ts / tsconfig.json
└── README.md
```

### Proposed Improvement
- Reorganize from a flat single-society structure into a **workspace/monorepo or package-based architecture** (`apps/central-admin`, `apps/sampriti-portal`, `apps/student-union`, `packages/core-auth`, `packages/core-rbac`, `packages/ui-kit`, `packages/schema-engine`) when expanding to multiple institutional platforms.

---

## 3. Existing Features & Functionalities

### Existing Implementation
1. **Authentication & Onboarding:** Email/password login, self-registration (`Create Account`), password reset, Google Sign-In (`signInWithPopup` with `signInWithRedirect` fallback on popup block), persistent browser sessions (`browserLocalPersistence`), and verified email-to-role auto-matching against `member_invites` and `system_settings/bootstrap`.
2. **Role-Tailored Dashboard Overview ([DashboardOverviewPage.tsx](file:///d:/union/src/pages/DashboardOverviewPage.tsx)):** Role-specific KPI cards (`super_admin`, `secretary`, `member`), Recharts visualizations (Top Credit Contributors bar chart, Task Workflow Distribution pie chart), review queue preview, member tasks list, upcoming events, announcements, and Super Admin audit log preview.
3. **Events & Activities ([EventsPage.tsx](file:///d:/union/src/pages/EventsPage.tsx)):** Event creation/editing/deletion, category classification (`journal_release`, `editorial_meet`, `workshop`, `symposium`, `general`), venue, schedule time-slots, organizer assignments, document/photo attachments, status filtering (`upcoming`, `ongoing`, `completed`), automatic date-based status calculation (`computeEffectiveEventStatus`), and manual status overrides.
4. **Task & Team Management ([TasksPage.tsx](file:///d:/union/src/pages/TasksPage.tsx)):**
   - Reusable Teams (`teams` collection) and per-task inline teams with **separate Team Leader and Team Member selectors**, post-creation member add/remove, quick member removal chips, and full task edit/delete.
   - Complete workflow: `assigned` → `in_progress` → `submitted` → `under_review` → `approved` / `revision_required` / `rejected`, plus automatic overdue detection (`isTaskOverdueForMember`).
   - Timestamped per-assignee audit history, file brief attachments, member work submission modal (summary, links, uploaded files), and staff inspection/review modal.
5. **Credit & Performance System ([PerformanceCreditsPage.tsx](file:///d:/union/src/pages/PerformanceCreditsPage.tsx)):** Append-only `credit_transactions` ledger, deterministic `task_{taskId}_{memberUid}` document IDs inside Firestore `runTransaction` to prevent duplicate awards, manual bonus/event/deduction adjustments, automatic member statistics recalculation, and milestone-based achievement badges.
6. **Leaderboard ([LeaderboardPage.tsx](file:///d:/union/src/pages/LeaderboardPage.tsx)):** Top-3 podium cards and full active-member ranking table sorted by `totalCredits` descending (tie-broken by `completedTasks`).
7. **Member Directory & Profiles ([MembersDirectoryPage.tsx](file:///d:/union/src/pages/MembersDirectoryPage.tsx), [MemberProfilePage.tsx](file:///d:/union/src/pages/MemberProfilePage.tsx)):** Searchable/filterable directory, Pre-Approved Email Registry (`member_invites`), dedicated member profiles (avatar upload, designation, batch/dept, stats, achievements, organized events, assignments, contribution history), and self-profile editing.
8. **Announcements & Notifications ([AnnouncementsPage.tsx](file:///d:/union/src/pages/AnnouncementsPage.tsx), [NotificationsPage.tsx](file:///d:/union/src/pages/NotificationsPage.tsx)):** Pinned/categorized announcements with member notifications, unread notification badge, mark-read / mark-all-read, and browser Web Push opt-in UI.
9. **Administration & Audit Logs ([AdminSettingsPage.tsx](file:///d:/union/src/pages/AdminSettingsPage.tsx)):** Role assignment and account suspension (`super_admin`), credit policy & portal configuration, and immutable security audit log viewer (`super_admin`).

---

## 4. Module Maturity Matrix (Completed, Partially Completed, Pending)

| Module / Capability | Status | Existing Implementation vs. Gaps |
| :--- | :--- | :--- |
| **Frontend UI (10 Portal Modules)** | **Completed** | All 10 pages compiled and routed cleanly; TypeScript strict build passes. |
| **Firebase Auth & Self-Signup** | **Completed** | Email/Password, Google, verification upgrade flow, error mapping, timeout diagnostics. |
| **Spark Direct Firestore Mode** | **Completed** | Full CRUD & transactional workflows via `sparkFallback.ts` + `firestore.rules` (currently active mode). |
| **Task Teams & Leader System** | **Completed** | Separate leader/member selection, reusable `teams`, post-creation editing/removal. |
| **Cloud Functions Backend** | **Partially Completed** | Code written in `functions/src/` and builds cleanly, **not deployed** (requires Blaze plan; `VITE_USE_CLOUD_FUNCTIONS=false`). |
| **Scheduled Deadline & Event Sync** | **Partially Completed** | `scheduledDeadlineAndEventSync` written in `functions/src/index.ts`, **inactive** until Blaze deployment. |
| **FCM Browser Push Notifications** | **Partially Completed** | Service worker + `fcm.service.ts` + server multicast written, **inactive** (`VITE_FIREBASE_VAPID_KEY` unset; server dispatch requires Blaze). |
| **Firebase Storage File Uploads** | **Partially Completed** | `storage.service.ts` & `storage.rules` exist, **blocked for Spark staff** unless custom claims are set (`storage.rules` only checks `request.auth.token.role`, not `members/{uid}.role`). |
| **External Website SSO** | **Partially Completed** | `VITE_AUTH_MODE=external-sso` renders redirect link only; lacks cross-domain session handoff or SSO verification. |
| **Rules & Integration Test Suite** | **Pending** | Zero automated tests (`@firebase/rules-unit-testing`, Vitest, Playwright) exist. |
| **Competition & Judging Engine** | **Pending** | Not implemented (only general society events exist). |
| **Student Union Modules** | **Pending** | Elections, budgets/reimbursements, grievances, and committee governance not built. |
| **Central Admin No-Code Portal** | **Pending** | Multi-tenant configuration, dynamic form/workflow builders, and CMS do not exist. |

---

## 5. Database Architecture & Data Models

### Existing Implementation
Cloud Firestore (Native mode) is organized around **10 top-level collections** and **1 subcollection**, with **Firebase Auth UID** as the canonical primary key for `members`:

1. **`members/{uid}`** — Profile (`name`, `email`, `role`, `designation`, `batchOrDepartment`, `phone`, `bio`, `avatarUrl`, `avatarStoragePath`, `joinedAt`, `status`), embedded `stats` (`totalCredits`, `completedTasks`, `pendingTasks`, `overdueTasks`, `completionRate`, `eventsParticipated`), embedded `achievements[]`, `updatedAt`, optional `migratedFromUid`.
2. **`members/{uid}/devices/{tokenHash}`** — Private subcollection storing FCM registration tokens and `userAgent`.
3. **`member_invites/{normalizedEmail}`** — Pre-approved email-to-role registry (`email`, `name`, `role`, `designation`, `batchOrDepartment`, `invitedByUid`, `createdAt`, `claimedByUid`, `claimedAt`).
4. **`teams/{teamId}`** — Reusable teams (`name`, `description`, `leaderUid`, `memberUids[]`, `createdByUid`, `createdAt`, `updatedAt`).
5. **`events/{eventId}`** — Society events (`title`, `description`, `category`, `venue`, `startAt`, `endAt`, `status`, `manualStatusOverride`, `schedule[]`, `organizerUids[]`, `attachments[]`, `photoUrls[]`).
6. **`tasks/{taskId}`** — Task definitions (`title`, `description`, `instructions`, `eventId`, `teamId`, `teamName`, `leaderUid`, `assignedTo[]`, `priority`, `deadline`, `creditValue`, `attachments[]`, `assigneeStates` map keyed by `uid` with per-member `status`, `creditsAwarded`, `latestSubmissionId`, and `history[]`).
7. **`task_submissions/{submissionId}`** — Submission artifacts (`taskId`, `taskTitle`, `memberUid`, `memberName`, `teamName`, `isTeamLeaderSubmission`, `status`, `summary`, `externalLinks[]`, `attachments[]`, `reviewedByUid`, `reviewNotes`, `creditsAwarded`, `creditTransactionId`).
8. **`credit_transactions/{txId}`** — Append-only ledger (`memberUid`, `memberName`, `type`, `amount`, `taskId`, `submissionId`, `eventId`, `reason`, `issuedByUid`, `issuedByRole`, `createdAt`). Task rewards use deterministic ID `task_{taskId}_{memberUid}`.
9. **`announcements/{announcementId}`** — Broadcast notices (`title`, `body`, `category`, `eventId`, `pinned`, `authorUid`, `authorName`, `authorRole`, `publishedAt`).
10. **`notifications/{notificationId}`** — User notifications (`recipientUid`, `type`, `title`, `body`, `actionRoute`, `read`, `createdAt`, `dedupeKey`).
11. **`audit_logs/{logId}`** — Append-only administrative trail (`actorUid`, `actorEmail`, `actorRole`, `action`, `targetType`, `targetId`, `details`, `createdAt`).
12. **`system_settings/{docId}`** — Configuration documents: `credit_policy`, `portal_config`, and `bootstrap` (`superAdminEmail`).

**Indexes ([firestore.indexes.json](file:///d:/union/firestore.indexes.json)):** 9 composite indexes covering `tasks`, `task_submissions`, `credit_transactions`, `notifications`, and `announcements`.

### Proposed Improvement
- **Multi-tenant Partitioning:** Introduce tenant scoping (`tenants/{tenantId}/...` or mandatory `societyId` field + composite indexes) so SAMPRITI, Student Union, and future committees do not collide on collection names or leak data.
- **Normalize Embedded Growth Vectors:** Move `tasks/{taskId}.assigneeStates` (and `history[]`) to a subcollection `tasks/{taskId}/assignments/{uid}` if team sizes or revision cycles grow large, preventing the 1 MiB Firestore document limit.
- **Academic Cycle Partitioning:** Add `academicCycle` on `tasks`, `events`, `credit_transactions`, and `announcements` to support fast filtered queries and annual archiving.

---

## 6. Firebase Configuration Architecture

### Existing Implementation
- **Centralized Env Loader ([firebase.config.ts](file:///d:/union/src/config/firebase.config.ts)):** Reads `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID`, `VITE_FIREBASE_FUNCTIONS_REGION`, `VITE_FIREBASE_DATABASE_ID`, `VITE_FIREBASE_VAPID_KEY`, `VITE_USE_EMULATORS`, and `VITE_USE_CLOUD_FUNCTIONS`.
- **Gitignored Local Secrets:** Project-specific environment files (`.env.local`, `.firebaserc`, `functions/.env`) are excluded from source control via [.gitignore](file:///d:/union/.gitignore).
- **Non-Default Named Database Support:** Both frontend (`initializeFirestore(app, { experimentalForceLongPolling: true }, dbId)`) and Cloud Functions (`FIRESTORE_DATABASE_ID`) support named Firestore databases alongside `(default)`.
- **Windows Connectivity Hardening:** `experimentalForceLongPolling: true` avoids WebChannel streaming hangs on restricted networks/proxies.
- **Service Worker Config Injection:** [firebase-messaging-sw.js](file:///d:/union/public/firebase-messaging-sw.js) reads Firebase config from registration URL query parameters so no keys are hardcoded in `public/`.

### Proposed Improvement
- Add **Firebase App Check** (reCAPTCHA Enterprise / v3) to protect Firestore, Storage, and Functions from automated abuse when deployed publicly.
- Ensure `firebase.json` `hosting.rewrites` and `VITE_BASE_PATH` are templated via CI/CD per target environment (dev, staging, `sampriti.live/portal`, `union.sjmch...`).

---

## 7. Authentication & Authorization

### Existing Implementation
- **Modular Auth Adapter ([auth.interface.ts](file:///d:/union/src/services/auth/auth.interface.ts), [firebaseAuth.ts](file:///d:/union/src/services/auth/firebaseAuth.ts)):** Isolates UI and repositories behind `AuthProviderAdapter` (`subscribe`, `signInWithEmail`, `signUpWithEmail`, `signInWithGoogle`, `sendVerificationEmail`, `sendPasswordReset`, `refreshIdentity`, `signOut`).
- **Session Lifecycle ([AuthContext.tsx](file:///d:/union/src/contexts/AuthContext.tsx)):** Manages states `config_missing`, `loading`, `unauthenticated`, `suspended`, `error`, and `authenticated`. Uses `onAuthStateChanged` + eager `getMemberByUid` lookup + 15-second timeout (`withTimeout`) + Firestore REST API diagnostic probe (`diagnoseFirestoreConnectivity`).
- **Dual Authorization Enforcement:**
  - *Blaze Mode:* Firebase Auth Custom Claims (`request.auth.token.role`) set exclusively by Admin SDK inside Cloud Functions or `bootstrap-super-admin.mjs`.
  - *Spark Mode:* [firestore.rules](file:///d:/union/firestore.rules) `effectiveRole()` falls back to `members/{uid}.role` when custom claims are absent, relying on update rules that block non-admins from changing `role` or `status`.

### Proposed Improvement
- **Replace Single-Role Custom Claim with Tenant Map or Backend Session Claims:** A scalar `{ role: 'secretary' }` claim cannot represent a user who is `member` in SAMPRITI and `super_admin` in the Student Union. Move to a compact claims map `{ roles: { sampriti: 'secretary', union: 'member' } }` (mindful of Firebase's 1,000-byte custom-claims limit) or a server-verified membership lookup.
- **Closed-Enrollment Option:** Add a configurable `registrationPolicy` (`open` | `invite_only` | `domain_allowlist`) enforced in Firestore Rules and Cloud Functions so non-society outsiders cannot self-register as `member` when restricted access is desired.

---

## 8. User Roles & Permissions

### Existing Implementation
Three system roles plus one per-task contextual role (`leaderUid`) are implemented:

| Capability | `super_admin` | `secretary` | `member` |
| :--- | :---: | :---: | :---: |
| View Dashboard, Events, Leaderboard, Announcements | Yes | Yes | Yes |
| View All Tasks & Submissions | Yes | Yes | Own assigned/submitted only |
| Manage Teams (`createOrUpdateTeam`, `deleteTeam`) | Yes | Yes | No |
| Create / Edit Tasks & Designate Team Leader | Yes | Yes | No |
| Delete Tasks / Events | Yes | No | No |
| Create / Edit Events & Publish Announcements | Yes | Yes | No |
| Delete Any Announcement | Yes | Own only | No |
| Review Submissions (never own submission) | Yes | Yes | No |
| Award Credits | Unlimited (up to 1000/tx) | Capped (`secretaryMaxAwardPerAction`) in Cloud Functions only | No |
| Deduct Credits | Yes | No | No |
| Pre-approve Email Invites | Any role | `member` role only | No |
| Assign Roles / Appoint Secretaries / Suspend | Yes | No | No |
| View `audit_logs` & Edit `system_settings` | Yes | No | No |

- **Team Leader (`leaderUid`):** Highlighted with a `Crown` badge on tasks/teams and `isTeamLeaderSubmission` flag on submissions; receives a leader-specific assignment notification. Currently does **not** hold elevated Firestore permissions beyond team visibility (all team members in `assignedTo` share task read access).

### Proposed Improvement
- **Permission-Based RBAC (Capabilities instead of Static Role Names):** Replace hardcoded `role in ['super_admin', 'secretary']` checks with granular capabilities (e.g., `events.write`, `tasks.assign`, `credits.award`, `finance.approve`, `elections.manage`) mapped dynamically from a configurable `roles` collection managed by the Central Administration Portal.

---

## 9. Hardcoded Content & Configurations

The following elements are currently hardcoded in source files and would require code edits to change without refactoring:

1. **Institutional Branding & Copy:**
   - [app.config.ts](file:///d:/union/src/config/app.config.ts): `brandName: 'SAMPRITI'`, `brandSubtitle: 'The Journal Society'`, `institution: 'Shri Jagannath Medical College and Hospital, Puri'`.
   - [index.html](file:///d:/union/index.html): static `<title>SAMPRITI Portal | Journal Society — SJMCH, Puri</title>`.
   - [LoginPage.tsx](file:///d:/union/src/components/auth/LoginPage.tsx), [MemberProfilePage.tsx](file:///d:/union/src/pages/MemberProfilePage.tsx), [MembersDirectoryPage.tsx](file:///d:/union/src/pages/MembersDirectoryPage.tsx): hardcoded institutional masthead text, `"SAMPRITI • SJMCH Puri"` pill, and `"MBBS 2023 / Dept. of Medicine"` placeholder.
   - [admin.repo.ts](file:///d:/union/src/services/db/admin.repo.ts) & [functions/src/helpers.ts](file:///d:/union/functions/src/helpers.ts): duplicated `DEFAULT_PORTAL_CONFIG` (`academicCycle: '2026–2027'`) and `DEFAULT_CREDIT_POLICY` (milestone badges `Inaugural Contributor`, `Editorial Fellow`, `Pillar of SAMPRITI`, `Laureate Scribe`).
2. **Visual Theme Tokens:** [tailwind.config.js](file:///d:/union/tailwind.config.js) and [index.css](file:///d:/union/src/index.css) hardcode Navy (`#0B1A30`–`#F0F4F9`) and Warm Beige (`#85673F`–`#FCFBF8`) hex scales plus Google Fonts (`Cormorant Garamond`, `Plus Jakarta Sans`, `JetBrains Mono`) in [index.html](file:///d:/union/index.html).
3. **Navigation, Routes & Enums:**
   - [PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx) and [App.tsx](file:///d:/union/src/App.tsx) hardcode the 10 navigation items and routes.
   - [domain.ts](file:///d:/union/src/types/domain.ts) and UI `<select>` inputs hardcode event categories (`journal_release`, `editorial_meet`, `workshop`, `symposium`, `general`), task workflow statuses, and announcement categories.
4. **Operational & Security Thresholds:**
   - File limits (`5 MB` avatar, `15 MB` attachments) and allowed MIME types duplicated across [app.config.ts](file:///d:/union/src/config/app.config.ts), [storage.service.ts](file:///d:/union/src/services/storage/storage.service.ts), and [storage.rules](file:///d:/union/storage.rules).
   - Hardcoded `asia-south1` fallback region in [firebase.config.ts](file:///d:/union/src/config/firebase.config.ts) and [functions/src/index.ts](file:///d:/union/functions/src/index.ts).
   - Query page sizes (`60` notifications, `100`/`200` credit transactions, `150` audit logs) and max credit ceiling (`1000`).

---

## 10. Event & Competition Management Logic

### Existing Implementation (Events Only)
- [EventsPage.tsx](file:///d:/union/src/pages/EventsPage.tsx) and [events.repo.ts](file:///d:/union/src/services/db/events.repo.ts) manage society events with start/end timestamps, venue, category, organizer UIDs, schedule items, documents, and photos.
- **Status Engine:** `computeEffectiveEventStatus` automatically derives `upcoming` / `ongoing` / `completed` client-side based on `Date.now()` vs `startAt`/`endAt`, unless `manualStatusOverride === true`. On Blaze, `scheduledDeadlineAndEventSync` persists these transitions hourly.
- **Event-to-Task Link:** Tasks optionally reference `eventId`, and `stats.eventsParticipated` counts events where a member's UID appears in `organizerUids`.

### Existing Gaps (Competitions)
- **No Competition Logic Exists:** There are no data models or UI flows for competitions/contests (e.g., essay/poster/quiz competitions), registration windows, team vs. solo entries, judge assignments, scoring rubrics, round elimination, tie-breakers, or winner/certificate generation.

### Proposed Improvement
- Introduce dedicated `competitions/{compId}`, `competitions/{compId}/registrations/{regId}`, and `competitions/{compId}/scores/{scoreId}` models with configurable rubric criteria and automated rank/award publishing via Cloud Functions.

---

## 11. Leaderboard & Scoring Mechanisms

### Existing Implementation
- **Ledger-Backed Credits:** Every credit change appends to `credit_transactions` (`task_reward`, `admin_bonus`, `admin_deduction`, `event_contribution`). Task approvals use deterministic ID `task_{taskId}_{memberUid}` inside `runTransaction` so credits are issued at most once per `(task, member)`.
- **Aggregated Stats & Achievements:** `recalculateMemberStats` (Cloud Functions) and `recalculateMemberStatsSpark` (Spark mode) recompute `totalCredits` (clamped `>= 0`), `completedTasks`, `pendingTasks`, `overdueTasks`, `completionRate`, and `eventsParticipated`, and unlock milestones from `credit_policy.achievementMilestones`.
- **Leaderboard ([LeaderboardPage.tsx](file:///d:/union/src/pages/LeaderboardPage.tsx)):** Filters `members` where `status === 'active'`, sorts in memory by `stats.totalCredits` descending then `stats.completedTasks` descending, and displays top-3 podium cards + full table.

### Proposed Improvement
- Support **multi-cycle / seasonal leaderboards** (e.g., `2026–2027` vs all-time), **category sub-leaderboards** (Editorial, Events, Design), and **competition scoreboards** separate from operational contribution credits.
- Replace client-side full-scan recalculation (`getDocs` across all tasks/transactions per update) with incremental transactional counters or dedicated aggregation functions on Blaze.

---

## 12. Registration & Participant Management

### Existing Implementation
- **Two Onboarding Paths:**
  1. **Pre-Approved Registry (`member_invites/{email}`):** Staff pre-registers email + role + designation; when the user signs in via Google or verifies an Email/Password account, `syncSelfMemberProfile` provisions `members/{uid}` with the pre-assigned role and marks the invite claimed.
  2. **Open Self-Registration:** Any unlisted user signing up via `Create Account` or Google receives `role: 'member'` automatically.
  3. *(Blaze only)* **Direct Provisioning (`provisionOrUpdateMember`):** Staff creates an Auth user + claims immediately via Admin SDK.

### Existing Gaps
- **No Event/Competition Participant Registration:** Events only track `organizerUids`, not general attendees, external college participants, check-in/attendance, or capacity limits.
- **No Bulk Onboarding or Approval Queue:** Missing CSV import for student batches and no `"Pending Approval"` state for unknown sign-ups.

### Proposed Improvement
- Add a configurable `registrationMode` (`invite_only` | `approval_required` | `open`), bulk CSV invite importer, and a dedicated `event_registrations` / attendance QR check-in module for SAMPRITI & Student Union events.

---

## 13. Existing APIs & Backend Services

### Existing Implementation
The frontend calls [backendApi.ts](file:///d:/union/src/services/functions/backendApi.ts), which routes identically typed calls either to **Firebase Cloud Functions v2 (`httpsCallable`, region `asia-south1`)** when `VITE_USE_CLOUD_FUNCTIONS=true`, or to **Spark Direct Firestore Mode ([sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts))** when `false`:

| Service Operation | Cloud Function (`functions/src/index.ts`) | Spark Mode Equivalent |
| :--- | :--- | :--- |
| Self profile init & verified role match | `syncSelfMemberProfile` | `sparkBackendApi.syncSelfMemberProfile` |
| Pre-approved email invite CRUD | `createMemberInvite`, `deleteMemberInvite` | Direct `member_invites` doc writes |
| Admin user provisioning | `provisionOrUpdateMember` (Admin SDK) | Falls back to `createMemberInvite` |
| Role & status management | `assignMemberRole` (+ custom claims & token revocation) | Updates `members/{uid}` only (no custom claims) |
| Team CRUD | `createOrUpdateTeam`, `deleteTeam` | Direct `teams` doc writes |
| Task CRUD | `createOrUpdateTask`, `deleteTask` | Direct `tasks` doc writes + client stats recalc |
| Task progress & work submission | `updateOwnTaskStatus`, `submitTaskWork` | Direct `tasks` / `task_submissions` writes |
| Submission review & atomic credits | `reviewTaskSubmission` (`runTransaction`) | Client `runTransaction` + stats recalc |
| Manual credit adjustment | `adjustMemberCredits` (`runTransaction`) | Direct `credit_transactions` write + stats recalc |
| Event CRUD | `createOrUpdateEvent`, `deleteEvent` | Direct `events` writes + notifications |
| Announcement CRUD | `publishAnnouncement`, `deleteAnnouncement` | Direct `announcements` writes + notifications |
| System settings update | `updateSystemSettings` | Direct `system_settings` writes |
| FCM device token registration | `registerFcmToken` | Direct `members/{uid}/devices` write |
| Hourly deadlines & event sync | `scheduledDeadlineAndEventSync` (`onSchedule`) | **Not available on Spark** |

---

## 14. Security Vulnerabilities & Architectural Limitations

### Critical & High Findings in Existing Codebase

1. **[CRITICAL — Spark Mode] Storage Rules vs. Custom Claims Mismatch ([storage.rules](file:///d:/union/storage.rules)):**
   - `storage.rules` relies exclusively on `roleClaim()` (`request.auth.token.role`). Under Spark (`VITE_USE_CLOUD_FUNCTIONS=false`), custom claims are never set on newly created users unless an Admin SDK script runs manually. Consequently, **Secretaries and Super Admins provisioned on Spark will be denied (`403`)** when uploading `tasks/{taskId}/brief/*` or `events/{eventId}/*` files. *(Note: Cloud Storage rules cannot perform `get()` calls to Firestore; custom claims are mandatory for Storage RBAC.)*
2. **[HIGH — Spark Mode] Over-Permissive `notifications` and `audit_logs` Create Rules ([firestore.rules](file:///d:/union/firestore.rules#L203-L218)):**
   - `notifications`: `allow create: if isStaff() || isActiveMember();` permits any active member in Spark mode to create notifications targeting any `recipientUid` (spoofing/spam vector).
   - `audit_logs`: `allow create: if isSignedIn() && request.resource.data.actorUid == request.auth.uid;` lets any signed-in user forge `actorRole` or `action` fields in `audit_logs` on Spark.
3. **[HIGH — Spark Mode] Missing Server-Side Enforcement of `secretaryMaxAwardPerAction` & `issuedByUid`:**
   - In `functions/src/index.ts`, `secretaryMaxAwardPerAction` is enforced server-side. In Spark mode, [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts) does not check `credit_policy`, and [firestore.rules](file:///d:/union/firestore.rules#L176-L184) only checks `amount > 0 && type != 'admin_deduction'`—it does not read `system_settings/credit_policy` to cap `amount` or verify `issuedByUid == request.auth.uid`.
4. **[HIGH — Spark Mode] Task `assigneeStates` Map Mutation Risk ([firestore.rules](file:///d:/union/firestore.rules#L156-L163)):**
   - The member `update` rule checks `request.resource.data.assigneeStates[request.auth.uid]` invariants, **but does not restrict `assigneeStates.diff(resource.data.assigneeStates).affectedKeys().hasOnly([request.auth.uid])`**, meaning a malicious assigned member could tamper with another teammate's state inside the same `assigneeStates` map.
5. **[MEDIUM — Spark Mode] `member_invites` Claim Rule ([firestore.rules](file:///d:/union/firestore.rules#L127-L135)):**
   - The self-claim rule checks `affectedKeys().hasOnly(['claimedByUid', 'claimedAt'])`, without checking `!('claimedByUid' in resource.data)`, allowing an invite to be overwritten if re-targeted, and `allow update` for `members/{uid}` claiming an invite does not prevent re-triggering if the invite wasn't deleted/locked.
6. **[MEDIUM — Privacy & Enrollment]:**
   - `members/{uid}` allows `isActiveMember()` to read **all** fields (`email`, `phone`, `stats`) of every member. Combined with open self-signup defaulting unlisted users to `member`, any external user who creates an account can read the full internal directory, events, teams, and announcements.
7. **[MEDIUM — Dual-Backend Drift & Maintainability]:**
   - Business logic is duplicated between `functions/src/index.ts` (~1,488 lines) and `sparkFallback.ts` (~1,146 lines), leading to subtle behavioral divergence (e.g., `DEFAULT_CREDIT_POLICY` duplication, missing `secretaryMaxAwardPerAction` check in Spark mode).
8. **[MEDIUM — Zero Automated Testing]:**
   - No unit tests, security-rules tests (`@firebase/rules-unit-testing`), or E2E tests currently exist to verify RBAC boundaries continuously.

---

## 15. Scalability & Maintainability

### Existing Implementation Assessment
- **Bundle Size & Code Splitting:** Build output produces a ~577 kB `firebase` chunk and ~423 kB `charts` chunk (`recharts`) loaded eagerly on initial bundle evaluation because [App.tsx](file:///d:/union/src/App.tsx) imports all 10 pages statically instead of using `React.lazy`.
- **Global Realtime Subscriptions ([PortalDataContext.tsx](file:///d:/union/src/contexts/PortalDataContext.tsx)):** Every authenticated session opens 8–10 simultaneous `onSnapshot` listeners (`members`, `events`, `tasks`, `teams`, `task_submissions`, `credit_transactions`, `announcements`, `notifications`, `system_settings`, plus `member_invites` and `audit_logs` for staff). At ~50–150 society members this is smooth, but at Student Union / college-wide scale (1,000+ students), loading the entire `members` and `tasks` collections on every page load will increase read costs and client memory usage.
- **Unbounded Map/Array Fields:** `tasks/{taskId}.assigneeStates` (with nested `history[]`) and `members/{uid}.achievements[]` grow inside single documents.
- **Full-Scan Stats & Cron:** `recalculateMemberStats` queries all assigned tasks and all credit transactions per update; `scheduledDeadlineAndEventSync` scans the entire `tasks` and `events` collections every hour.

### Proposed Improvement
- Introduce **route-based lazy loading** (`React.lazy` + `Suspense`), **paginated queries** (cursor-based `startAfter` for `audit_logs`, `credit_transactions`, `tasks`, and `members`), and **indexed status filters** in `scheduledDeadlineAndEventSync` (query only non-completed tasks/events instead of full collection scans).

---

## 16. Feasibility of Integration with an Independent Central Administration Portal

### Verdict: **Highly Feasible (Strong Modular Foundation, Multi-Tenancy Refactor Required)**

#### What Already Supports Integration
- **Canonical Identity:** Using Firebase Auth UID (`members/{uid}`) as the sole identity key avoids duplicate accounts when merging with `sampriti.live` or a college-wide Auth directory.
- **Decoupled Adapter Layers:** `AuthProviderAdapter`, `backendApi`, `storage.service.ts`, and `src/services/db/*.repo.ts` isolate Firebase SDK calls from React UI components.
- **Deployment Portability:** `VITE_BASE_PATH` and `VITE_AUTH_MODE` already prepare the portal for subpath (`/portal/`) or subdomain (`portal.sampriti.live`) deployment without overwriting existing sites.
- **Documented Migration Tooling:** [migrate-firebase-project.mjs](file:///d:/union/scripts/migrate-firebase-project.mjs) and [FIREBASE_MIGRATION.md](file:///d:/union/docs/FIREBASE_MIGRATION.md) already map dev UIDs to target Auth UIDs by email.

#### Architectural Gaps to Bridge for Central Ecosystem Integration
1. **Single-Tenant Data Model:** Collections currently sit at the root (`/members`, `/tasks`, `/events`). To host **SAMPRITI**, **Student Union**, and **future committees** on a shared Firebase backend, documents must be partitioned by `tenantId` (e.g., `tenants/{tenantId}/members/{uid}` or `memberships/{tenantId}_{uid}`).
2. **Global User Profile vs. Per-Society Membership:** Split identity into a global `users/{uid}` profile (name, email, college roll/batch, global avatar) and per-committee `tenants/{tenantId}/memberships/{uid}` (role, designation, credits, tasks).
3. **Multi-Tenant Authorization Claims:** Migrate from single scalar `token.role` to per-tenant claims or a central backend token/claim minting service in the Central Administration Portal.
4. **Central Registry & Cross-App SSO:** Add a `tenants/{tenantId}` registry driving dynamic routing, branding, active modules, and shared Firebase Auth session across `sampriti.live`, the portal, and Student Union apps.

---

## 17. Recommended Architectural Improvements (Phased Roadmap)

1. **Phase 1 — Security Hardening (Immediate, Pre-Production):**
   - Tighten `firestore.rules` on `tasks` (`assigneeStates` `diff().affectedKeys().hasOnly([request.auth.uid])`), `notifications`, `audit_logs`, and `member_invites`.
   - Enforce `secretaryMaxAwardPerAction` inside `firestore.rules` (or transition to Blaze Cloud Functions).
   - Add an enrollment policy toggle (`invite_only` vs `open`) to prevent unauthorized self-signups from reading the member directory.
   - Add `@firebase/rules-unit-testing` test suite for Firestore & Storage rules.
2. **Phase 2 — Production Backend Cutover (Blaze Activation):**
   - Deploy `functions/` (`VITE_USE_CLOUD_FUNCTIONS=true`), deprecate client-side `sparkFallback.ts` mutations for privileged operations, lock `notifications`/`audit_logs`/`credit_transactions`/`tasks`/`events` client writes back to `false` in `firestore.rules`, and activate `scheduledDeadlineAndEventSync` + FCM Web Push.
3. **Phase 3 — Ecosystem Multi-Tenancy & Shared Identity:**
   - Introduce `users/{uid}` + `tenants/{tenantId}/...` schema, dynamic `TenantContext`, route-level code splitting (`React.lazy`), and paginated repositories.
4. **Phase 4 — Central Administration Portal & Dynamic Modules:**
   - Build the no-code configuration engine (described in Section 20) and Student Union / Competition extensions.

---

## 18. Potential Recurring Infrastructure Costs

### Current Mode (Firebase Spark Plan — \$0/month)
- **Covered Free:** Auth (standard email/Google), Hosting (10 GB storage / 360 MB/day transfer), Firestore (1 GiB storage, 50K reads / 20K writes / 20K deletes per day), FCM.
- **Not Available on Spark:** Cloud Functions, Cloud Scheduler, and new Storage bucket provisioning in many regions.

### Future Shared Ecosystem (Firebase Blaze Pay-as-you-go Plan)
| Resource | Free Monthly Allowance | Primary Cost Drivers at Scale | Mitigation Strategy |
| :--- | :--- | :--- | :--- |
| **Cloud Firestore** | 50K reads, 20K writes, 20K deletes/day; 1 GiB storage | Global `onSnapshot` listeners re-reading full collections on reconnects; hourly cron scanning all `tasks` | Paginate queries, scope listeners to active route, query only `status in [...]` in cron |
| **Cloud Functions v2** | 2M invocations, 400K GB-sec, 200K GHz-sec/month | Artifact Registry container image storage (`~$0.10/GB/month` after build deployments) & Cloud Build minutes | Configure **Artifact Registry cleanup policies** (keep only last 2–3 images) |
| **Cloud Scheduler** | 3 jobs free per billing account | Additional cron jobs (`$0.10/job/month`) | Consolidate periodic checks into 1–2 unified scheduled functions |
| **Cloud Storage** | 5 GB / 1 GB/day download (legacy) or standard GCS rates | High-resolution event photo galleries & large PDF submissions | Enforce 5 MB/15 MB caps (already in `storage.rules`), compress images client-side |
| **Hosting & Custom Domain** | 10 GB storage, 360 MB/day bandwidth | Traffic spikes during journal launches (`sampriti.live`) or Student Union elections | Cache static hashed Vite assets aggressively; keep domain registrar renewals budgeted (~₹800–₹1,500/year) |

> **Estimated Typical Cost for a Single Medical College Ecosystem (500–1,500 active students):** Usually **\$0–\$5/month** within Blaze free quotas if Artifact Registry cleanup policies, query pagination, and Google Cloud billing budget alerts (e.g., \$5 / \$10 alerts) are configured.

---

## 19. Annual Administrative Handover, Data Archival, Backup & Restoration Strategy

Medical college societies and student unions undergo **yearly leadership transitions**. Because **no handover or backup mechanism currently exists in the codebase**, implement the following institutional lifecycle:

### 19.1 Annual Administrative Handover Protocol
1. **Academic Cycle Tagging:** Tag all `tasks`, `events`, `credit_transactions`, and `announcements` with `academicCycle` (e.g., `"2026-2027"`), while preserving cumulative lifetime history in `members` or `cycle_summaries`.
2. **Dual-Control Super Admin Succession:**
   - Outgoing Super Admin adds incoming President/Chief Editor & Secretaries via `member_invites` or `assignMemberRole`.
   - Outgoing Super Admin **must never delete** the last Super Admin; instead, add incoming Super Admin first, verify their login and custom claims, and then transition outgoing officers to an **`alumni` / `emeritus` (read-only) role** (preserving their contribution history and certificates without leaving privileged access active).
   - Revoke refresh tokens (`adminAuth.revokeRefreshTokens`) for all outgoing office-bearers upon term completion.
3. **Annual Reset vs. Lifetime Record:** Reset active cycle leaderboard/stats for the new `academicCycle` while archiving prior cycle standings into `archives/{academicCycle}/leaderboard_snapshot`.

### 19.2 Data Archival, Backup & Restoration
1. **Automated Scheduled Firestore Backups:** Use Google Cloud scheduled Firestore exports (`gcloud firestore export gs://<backup-bucket>/firestore-backups/YYYY-MM-DD`) weekly (Coldline/Nearline bucket with 365-day retention) + Firebase Point-in-Time Recovery (PITR) if enabled on Blaze.
2. **Storage Bucket Versioning:** Enable Object Versioning on the Cloud Storage bucket to recover from accidental deletion of journal manuscripts or event photos.
3. **Annual Human-Readable Archive Export:** Generate a year-end export bundle (JSON + CSV of member rosters, credit ledgers, approved submissions, event logs, and audit logs) stored in the institution's official Google Drive / archive bucket.
4. **Restoration Drill:** Test restoring a backup into an isolated staging Firebase project (`gcloud firestore import`) before each annual handover to verify integrity and index compatibility.

---

## 20. Opportunities for No-Code Central Administration Configuration

To enable future non-technical administrators to manage **Student Union**, **SAMPRITI (`sampriti.live`)**, and **future societies/committees** without modifying code or using AI tools, the following existing hardcoded parts should be moved into Firestore-backed **Central Admin Configuration schemas** (`tenants/{tenantId}/config/*`):

| Area | Current Hardcoded State | Proposed No-Code Admin Capability |
| :--- | :--- | :--- |
| **Branding & Identity** | Hardcoded in `app.config.ts`, `index.html`, `tailwind.config.js` | **Theme & Masthead Builder:** Upload logo, set primary/accent hex colors, society title, subtitle, institution footer, and domain/subpath mapping dynamically via CSS custom properties (`--color-primary`, etc.). |
| **Societies & Committees** | Single implicit `SAMPRITI` workspace | **Committee Wizard:** Click "Add Society / Committee" to spin up a new isolated workspace (e.g., Cultural Committee, Literary Society, Sports Council) using shared backend templates. |
| **Modules & Navigation** | Fixed 10 routes in `PortalShell.tsx` & `App.tsx` | **Module Toggle Switches:** Enable/disable modules per committee (Events, Tasks, Teams, Competitions, Credits, Leaderboard, Announcements, Finance, Elections) and customize sidebar labels. |
| **Roles & Permissions** | 3 fixed roles (`super_admin`, `secretary`, `member`) | **Visual Role & Permission Matrix:** Create custom titles (e.g., *Treasurer*, *Cultural Secretary*, *Peer Reviewer*) and toggle granular checkboxes (`canApproveTasks`, `canAwardCredits`, `maxCreditCap`, `canManageEvents`). |
| **Enrollment & Access** | Open self-signup (`member` default) | **Access Policy Controls:** Switch between *Invite-Only*, *Email Domain Restricted*, or *Admin Approval Queue*; upload bulk student rosters via CSV. |
| **Workflows & Categories** | Fixed event/announcement categories & task statuses | **Schema & Dropdown Manager:** Add/rename event types, task priority credit defaults, achievement badge thresholds, and custom submission form fields (JSON-schema form renderer). |
| **Notifications & Cycle** | Fixed `24h` reminder & manual cycle text | **Automation Rules Panel:** Configure reminder lead times, toggle email/push channels, and trigger "Start New Academic Cycle / Archive Previous Term" safely from the UI. |
