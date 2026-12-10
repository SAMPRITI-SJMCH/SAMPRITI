# SAMPRITI Portal — Development & Firebase Setup Guide

## 1. Prerequisites & Local Runtime Requirements

- **Node.js 22 LTS** (recommended; matches `functions/package.json` `engines.node: "22"`).
- **Java JDK 21 LTS** (required for running Firebase Local Emulator Suite & `@firebase/rules-unit-testing` automated security rules tests).
  - Download **Eclipse Temurin JDK 21 LTS** (or Oracle / Microsoft OpenJDK 21 LTS) for Windows x64.
  - Ensure `JAVA_HOME` points to the JDK 21 installation folder and `%JAVA_HOME%\bin` is on `PATH`.
  - Verify with:
    ```bash
    java -version
    node -v
    ```
- **Firebase CLI:** `npm install -g firebase-tools` (or run via `npx firebase-tools`).

## 2. Billing Plan & Service Capabilities

- **Spark (Free) Plan:** Supports Firebase Authentication, Cloud Firestore (`(default)` database), Firebase Hosting, and FCM.
- **Storage on Spark:** `storage.rules` uses Firebase Auth Custom Claims first (`request.auth.token.role`) and falls back to cross-service `firestore.get(/databases/(default)/documents/members/$(request.auth.uid))` so Storage authorization works on Spark **when targeting the `(default)` Firestore database**.
  - **Limitation 1:** On newer Firebase projects, provisioning a brand-new default Firebase Storage bucket may require activating Blaze in Firebase Console. If Storage is not provisioned on Spark, uploads will return `storage/bucket-not-found` or `storage/unauthorized`.
  - **Limitation 2:** Each fallback evaluation in `storage.rules` consumes up to 1 Firestore document read. Use `node scripts/sync-custom-claims.mjs` (optional Admin SDK utility) to populate custom claims on Spark and avoid extra reads.
- **Blaze (Pay-as-you-go) Plan (Optional / Phase 2+):** Required only when deploying server-side Cloud Functions (`functions/`) or Cloud Scheduler jobs (`scheduledDeadlineAndEventSync`). Do **not** activate Blaze unless explicitly approved.

## 3. Enable Firebase Services in Project

In Firebase Console for `union-management-system-e455e`:
1. **Authentication:** Enable **Email/Password** and **Google** sign-in providers.
2. **Cloud Firestore:** Ensure the `(default)` Native-mode Firestore database exists.
3. **Firebase Storage (if enabled on plan):** Verify the default Storage bucket is initialized.
4. **Cloud Messaging:** Under **Project Settings → Cloud Messaging → Web configuration**, generate a **Web Push certificate (VAPID key)**.
5. **Web App Config:** Copy the Web App SDK config into `.env.local` (never commit `.env.local`).

## 4. Configure Environment Variables

```bash
cp .env.example .env.local
cp .firebaserc.example .firebaserc
```

Populate `.env.local` with your project's `VITE_FIREBASE_*` keys (with `VITE_FIREBASE_DATABASE_ID=(default)` and `VITE_USE_CLOUD_FUNCTIONS=false` for Spark mode).
In `functions/.env` (gitignored), set `BOOTSTRAP_SUPER_ADMIN_EMAIL` to the official SAMPRITI institutional Super Admin address.

## 5. Invite-Only Enrollment & Institutional Ownership

- **Default Registration Mode:** `invite_only`. Uninvited users cannot self-create an active `members/{uid}` document; they submit an `enrollment_requests/{uid}` request reviewed by a Super Admin or Secretary in **Member Directory → Pending Access Requests**.
- **Single-Use Bootstrap Claim:** `system_settings/bootstrap` can only be claimed once by a verified matching email (`claimedByUid` lock).
- **Super Admin Succession:** Hand over ownership via **Administration & Settings → Role Governance → Super Admin Succession** after the incoming account is active and email-verified. The system prevents demoting or suspending the last active Super Admin.

## 6. Automated Tests & Security Rules Verification

Run pure TypeScript unit tests (no Java required):
```bash
npm run test:unit
```

Run Firestore and Storage Security Rules tests against local Firebase Emulators (requires Java JDK 21 LTS):
```bash
firebase emulators:exec --only firestore,storage "npm run test:rules"
```

## 7. Optional Admin Utilities (Out-of-Band)

Bootstrap initial Super Admin:
```bash
GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
node scripts/bootstrap-super-admin.mjs --email=<verified-super-admin-email> --name="SAMPRITI Chief Editor" --designation="Super Admin"
```

Sync Firestore roles to Firebase Auth Custom Claims on Spark (reduces Storage rule Firestore reads):
```bash
GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
node scripts/sync-custom-claims.mjs --dry-run
```

## 8. Firestore Collections Reference

| Collection | Primary Key | Access & Mutability |
| :--- | :--- | :--- |
| `members` | `uid` (Firebase Auth UID) | Public profile fields readable by active members; private contact info isolated under `members/{uid}/private/contact` |
| `members/{uid}/private` | `contact` | Readable only by owner `uid` and staff (`super_admin` / `secretary`); writable by owner or `super_admin` |
| `members/{uid}/devices` | Token SHA-256 hash | Read/write/delete strictly by owner `uid` |
| `enrollment_requests` | `uid` | Created as `pending` by unapproved users; approved/rejected only by staff |
| `member_invites` | Lowercase email | Created by `super_admin` or `secretary` (`member` role only); claimed strictly once by matching email |
| `teams` | Auto ID | Read by active members; managed by staff |
| `events` | Auto ID | Read by active members; managed by staff (`delete` only `super_admin`) |
| `tasks` | Auto ID | Read by staff or assigned `uid`; members may update only their own non-approved `assigneeStates[uid]` |
| `task_submissions` | Auto ID | Created by assigned member; approved submissions cannot be re-reviewed; self-review blocked |
| `credit_transactions` | `task_{taskId}_{uid}` or Auto ID | **Append-only** immutable ledger; enforces `issuedByUid`, role, and `secretaryMaxAwardPerAction` cap |
| `announcements` | Auto ID | Read by active members; managed by staff |
| `notifications` | Auto ID | Read & mark-read (`read` only) by `recipientUid`; members may create only `submission_received` for staff |
| `audit_logs` | Auto ID | Read only by `super_admin`; append-only with verified `actorUid` & `actorRole` |
| `system_settings` | `bootstrap`, `credit_policy`, `portal_config` | `bootstrap` one-time claimable; all other writes restricted to `super_admin` |
