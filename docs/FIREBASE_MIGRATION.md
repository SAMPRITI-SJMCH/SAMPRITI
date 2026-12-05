# SAMPRITI Portal — Main Website Firebase Integration & Migration Runbook

Changing `VITE_FIREBASE_*` API keys alone is **not** sufficient when moving from the development Firebase project to the existing SAMPRITI main website's Firebase project. Because the main website already owns canonical Firebase Authentication UIDs, follow this complete migration procedure so no user receives a duplicate identity and no data or permissions break.

---

## 1. Pre-Migration Inspection on the Target (Main Website) Project

1. Confirm existing Firestore collections and Hosting sites on the main Firebase project so nothing is overwritten.
2. Verify that the target project is on the **Blaze** plan if deploying Cloud Functions and `scheduledDeadlineAndEventSync`.
3. Never overwrite existing `firestore.rules`, `storage.rules`, or `firestore.indexes.json` blindly—**merge** the SAMPRITI Portal rules blocks into the target project's rules files if collections already exist.

## 2. User Identity & UID Mapping (Single Canonical Identity)

- Every portal member document is keyed by Firebase Auth UID (`members/{uid}`).
- When connecting to the main SAMPRITI website:
  - **Existing main-site users** already have Firebase UIDs in the target Authentication project.
  - **Dev-only users** not yet in the target Authentication project are matched/created by verified email during migration.
  - Run `scripts/migrate-firebase-project.mjs` (dry-run first, then `--execute`):
    1. Resolves each dev `members/{oldUid}` email against Target Firebase Auth (`getUserByEmail` or `createUser`).
    2. Re-keys `members/{oldUid}` → `members/{targetUid}` (preserving `migratedFromUid` for traceability).
    3. Re-keys UID references across `events.organizerUids`, `tasks.assignedTo`, `tasks.assigneeStates`, `task_submissions.memberUid`, `credit_transactions.memberUid` (including deterministic `task_{taskId}_{targetUid}` IDs), `announcements`, and `notifications`.
    4. Applies `{ role }` Firebase Auth Custom Claims onto each `targetUid` in the target project.

```bash
# Step A: Dry run (inspects mapping without writing)
node scripts/migrate-firebase-project.mjs \
  --sourceKey=/secure/dev-sa.json \
  --targetKey=/secure/main-sa.json

# Step B: Execute migration
node scripts/migrate-firebase-project.mjs \
  --sourceKey=/secure/dev-sa.json \
  --targetKey=/secure/main-sa.json \
  --execute
```

## 3. Cloud Storage Migration

Copy uploaded files from the development bucket to the target project's Storage bucket:

```bash
gsutil -m cp -r gs://<DEV_BUCKET>/events gs://<TARGET_BUCKET>/events
gsutil -m cp -r gs://<DEV_BUCKET>/tasks gs://<TARGET_BUCKET>/tasks
gsutil -m cp -r gs://<DEV_BUCKET>/task_submissions gs://<TARGET_BUCKET>/task_submissions
gsutil -m cp -r gs://<DEV_BUCKET>/profiles gs://<TARGET_BUCKET>/profiles
```

> If `oldUid !== targetUid` for a migrated user, move `profiles/{oldUid}/*` → `profiles/{targetUid}/*` and `task_submissions/{taskId}/{oldUid}/*` → `task_submissions/{taskId}/{targetUid}/*`, then refresh download URLs in `members` / `task_submissions`.

## 4. Security Rules, Indexes, Functions & FCM

1. **Merge & Deploy Rules/Indexes:** Ensure `firestore.rules`, `storage.rules`, and `firestore.indexes.json` are merged with the target project's existing definitions, then deploy:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
2. **Deploy Cloud Functions:** Deploy `functions/` to the target project (confirm region matches `VITE_FIREBASE_FUNCTIONS_REGION`).
3. **Regenerate Web Push VAPID Key:** Generate a Web Push certificate in the target Firebase Console and update `VITE_FIREBASE_VAPID_KEY`. Existing dev FCM device tokens under `members/*/devices` do not transfer across Firebase projects; users simply re-enable browser push once in the Notifications page.

## 5. Frontend Configuration & Hosting Integration (Preserving the Main Website)

### Option A: Separate Firebase Hosting Site / Subdomain (Recommended)
Deploy the portal to its own Hosting site (e.g., `portal.sampriti-sjmch.org`) inside the target Firebase project so the main website's files and routes are completely untouched:
```bash
firebase hosting:sites:create sampriti-portal --project <TARGET_PROJECT_ID>
firebase target:apply hosting portal sampriti-portal --project <TARGET_PROJECT_ID>
VITE_BASE_PATH=/ npm run build
firebase deploy --only hosting:portal --project <TARGET_PROJECT_ID>
```

### Option B: Subpath Mounting Under the Main Website (`/portal/`)
1. Set `VITE_BASE_PATH=/portal/` in the production `.env` and rebuild (`npm run build`).
2. Copy `dist/` into the main site's `public/portal/` directory and configure a scoped rewrite in the main site's `firebase.json` **before** any catch-all rewrite:
   ```json
   {
     "source": "/portal/**",
     "destination": "/portal/index.html"
   }
   ```
3. Optionally set `VITE_AUTH_MODE=external-sso` and `VITE_MAIN_SITE_LOGIN_URL=/login` if users should authenticate through the main site's login page first (both apps share the same Firebase Auth domain/persistence when hosted on the same project).
