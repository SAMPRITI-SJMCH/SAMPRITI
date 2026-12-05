# SAMPRITI Portal — Development Firebase Setup Guide

## 1. Prerequisites & Billing Plan Notice

- **Spark (Free) Plan:** Supports Firebase Authentication, Cloud Firestore, Firebase Hosting, and FCM.
- **Blaze (Pay-as-you-go) Plan:** **Required** to deploy Cloud Functions (`functions/`) and the hourly scheduled deadline/event sync job (`scheduledDeadlineAndEventSync` via Cloud Scheduler), and generally required for provisioning new Firebase Storage buckets. Set a Google Cloud billing budget alert before deploying Functions.
- **Local Emulators (Optional):** Running the Firebase Local Emulator Suite for Firestore & Storage requires Java JDK 11+.

## 2. Enable Firebase Services in Your Dev Project

In the Firebase Console for your development project:
1. **Authentication:** Enable **Email/Password** and **Google** sign-in providers.
2. **Cloud Firestore:** Create the database in Native mode (recommended region: `asia-south1`).
3. **Firebase Storage:** Initialize the default Storage bucket.
4. **Cloud Messaging:** Under **Project Settings → Cloud Messaging → Web configuration**, generate a **Web Push certificate (VAPID key)**.
5. **Web App Config:** Under **Project Settings → Your apps**, register a Web App and copy the SDK keys into `.env.local`.

## 3. Configure Environment Variables

```bash
cp .env.example .env.local
cp .firebaserc.example .firebaserc
```

Populate `.env.local` with your project's `VITE_FIREBASE_*` keys and `VITE_FIREBASE_VAPID_KEY`. Set your `projectId` inside `.firebaserc`.

## 4. Deploy Rules, Indexes, and Cloud Functions

```bash
npm --prefix functions run build
firebase deploy --only firestore:rules,firestore:indexes,storage,functions
```

## 5. Bootstrap the Initial Super Admin

1. Sign in once (or create the user in **Firebase Console → Authentication → Users**) with the Super Admin email.
2. Download a temporary Service Account JSON key from **Project Settings → Service Accounts** (keep it outside the repository; delete it when done).
3. Run:
   ```bash
   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccountKey.json \
   node scripts/bootstrap-super-admin.mjs --email=your-admin@sjmch.edu --name="Dr. Name" --designation="Chief Editor"
   ```
4. Sign out and sign back in to receive the `super_admin` custom claim token.

## 6. Firestore Collections Reference

| Collection | Primary Key | Access & Mutability |
| :--- | :--- | :--- |
| `members` | `uid` (Firebase Auth UID) | Read by active members; written only by Cloud Functions |
| `members/{uid}/devices` | Token SHA-256 hash | Read/delete by owner `uid`; written via `registerFcmToken` |
| `events` | Auto ID | Read by active members; managed by `super_admin` / `secretary` functions |
| `tasks` | Auto ID | Read by staff or assigned `uid`; managed via Cloud Functions |
| `task_submissions` | Auto ID | Read by staff or submitting `uid`; written via Cloud Functions |
| `credit_transactions` | `task_{taskId}_{uid}` or Auto ID | **Append-only** immutable ledger written inside transactions |
| `announcements` | Auto ID | Read by active members; published via Cloud Functions |
| `notifications` | Auto ID | Read & mark-read (`read` field only) by `recipientUid` |
| `audit_logs` | Auto ID | Read only by `super_admin`; **append-only** via Cloud Functions |
| `system_settings` | `credit_policy`, `portal_config` | Read by active members; written only by `super_admin` |
