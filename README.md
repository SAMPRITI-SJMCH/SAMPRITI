# SAMPRITI — Independent Society Management Portal (V1)

Institutional operations, editorial workflow, event coordination, and verified credit-tracking portal for **SAMPRITI – The Journal Society of Shri Jagannath Medical College and Hospital, Puri**.

## Architecture Highlights

- **Independent & Integration-Ready:** Built standalone without any dependency on the main SAMPRITI website's files, while using Firebase UID (`members/{uid}`) as the single canonical member identity.
- **Centralized & Replaceable Firebase Layer:**
  - `src/config/firebase.config.ts` — reads strictly from `VITE_FIREBASE_*` environment variables (zero hardcoded keys or project IDs).
  - `src/services/auth/` — isolated Auth provider contract (`AuthProviderAdapter`) decoupled from business logic.
  - `src/services/db/` — typed Firestore repositories per domain.
  - `src/services/storage/` — path-scoped Firebase Storage uploads with MIME/size validation.
  - `src/services/functions/` — typed `httpsCallable` wrappers for server-validated mutations.
- **Three Server-Enforced Roles:** `super_admin`, `secretary`, and `member` via Firebase Auth Custom Claims (`{ role }`), Firestore Security Rules (`firestore.rules`), Storage Security Rules (`storage.rules`), and Cloud Functions (`functions/src/`).
- **Atomic Credit Ledger:** `credit_transactions` is append-only; task approvals use deterministic document IDs (`task_${taskId}_${memberUid}`) inside a Firestore `runTransaction` so credits are awarded strictly once.

## Quick Start

1. Copy `.env.example` to `.env.local` and fill in your Firebase Web App SDK configuration.
2. Copy `.firebaserc.example` to `.firebaserc` and set your Firebase project ID.
3. Follow [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md) to deploy rules, indexes, and Cloud Functions and bootstrap your first `super_admin`.
4. Run locally:
   ```bash
   npm install
   npm --prefix functions install
   npm run dev
   ```
5. For future integration with the main SAMPRITI website's Firebase project, follow [docs/FIREBASE_MIGRATION.md](docs/FIREBASE_MIGRATION.md).
