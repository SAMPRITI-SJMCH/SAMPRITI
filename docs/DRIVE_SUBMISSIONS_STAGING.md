# Drive submissions staging runbook

Run from the repository root in Windows PowerShell 5.1, in a fresh staging-only shell. The examples assume Wrangler is available as `wrangler.cmd` and you have an approved, reviewed checkout. This runbook has a local dry run and a separate deployment sequence for an explicitly authorized window.

## Select isolated targets

Replace the example project and Worker origin with the approved staging values. Use the default Hosting sites of a dedicated Spark Firebase project named `sampriti-stage-<suffix>`, a separate Worker named `sampriti-cms-storage-staging` on its `workers.dev` subdomain, an empty staging D1 database, and a dedicated staging Google OAuth project/client and Drive account. The Drive owner must use a dedicated Gmail address beginning with `sampritistage`, followed by 2–17 lowercase letters/digits. Use synthetic members, reviewers, tasks, submissions, and files. Use credentials scoped to the staging resources for both CLIs. Keep production accounts, OAuth clients, Drive folders, encrypted connections, D1 exports, and member data out of the rehearsal.

```powershell
$stageProject = 'sampriti-stage-example'
$stageOrigin = 'https://sampriti-cms-storage-staging.example.workers.dev'
$stageConfig = 'submission-storage/wrangler.staging.local.toml'
$stageDb = 'sampriti-cms-storage-staging'

if ($stageProject -cnotmatch '^sampriti-stage-[a-z0-9][a-z0-9-]{0,13}[a-z0-9]$' -or
    $stageOrigin -cnotmatch '^https://sampriti-cms-storage-staging\.[a-z0-9]([a-z0-9-]*[a-z0-9])?\.workers\.dev$') {
    throw 'Invalid staging targets.'
}
$env:SAMPRITI_STAGING_PROJECT = $stageProject
$env:VITE_SUBMISSION_WORKER_ORIGIN = $stageOrigin
$env:VITE_SUBMISSION_FRONTEND_ORIGINS = "https://${stageProject}.web.app,https://${stageProject}.firebaseapp.com"
$env:VITE_GIT_COMMIT_SHA = (git rev-parse HEAD).Trim()

npm.cmd run build:staging
if ($LASTEXITCODE -ne 0) { throw 'Staging build failed.' }
wrangler.cmd deploy --dry-run --config submission-storage/wrangler.staging.example.toml
if ($LASTEXITCODE -ne 0) { throw 'Worker dry run failed.' }
```

The browser artifact is `dist-staging`. Before initializing the modular Firebase SDK, it loads the Firebase-provided configuration from the staging site's reserved `/__/firebase/init.json` endpoint. Use the default site backed by a registered staging web app. Both default Hosting origins must work. No Firebase Storage bucket or Cloud Functions are needed. [Firebase Hosting reserved URLs](https://firebase.google.com/docs/hosting/reserved-urls)

## Authorized staging deployment

1. Copy `submission-storage/wrangler.staging.example.toml` to the ignored `wrangler.staging.local.toml`. Replace the project, origins, exact OAuth callback, and D1 UUID with the approved staging targets. Verify Worker name, Cloudflare account, and D1 UUID against the approved staging inventory before any remote command. Register only the staging `/oauth/callback` URI on the dedicated Google OAuth client and enable Drive API access for the designated test account.
2. Provision the template's `STAGING_*` secrets through Cloudflare's secret interface. Use an independent base64-encoded 32-byte `STAGING_DRIVE_KEY`, and a separate random `STAGING_RECONNECT_CODE` of at least 32 characters. The staging Firebase Web API key must permit Identity Toolkit calls from the Worker. Keep values out of commands, logs, Git, and documentation.
3. In the authorized window, apply the schema to the approved empty staging D1 database. Run each command only after the preceding one succeeds.

```powershell
wrangler.cmd d1 execute $stageDb --remote --config $stageConfig --file submission-storage/schema.sql
if ($LASTEXITCODE -ne 0) { throw 'Submission schema failed.' }
wrangler.cmd d1 execute $stageDb --remote --config $stageConfig --file submission-storage/staging.sql
if ($LASTEXITCODE -ne 0) { throw 'Staging schema failed.' }
$identitySql = "INSERT INTO staging_identity (id, project, origin) VALUES (1, '$stageProject', '$stageOrigin')"
wrangler.cmd d1 execute $stageDb --remote --config $stageConfig --command $identitySql
if ($LASTEXITCODE -ne 0) { throw 'Staging enrollment failed. Check the target and existing marker.' }
wrangler.cmd deploy --dry-run --config $stageConfig
if ($LASTEXITCODE -ne 0) { throw 'Worker dry run failed.' }
wrangler.cmd deploy --config $stageConfig
if ($LASTEXITCODE -ne 0) { throw 'Staging Worker deployment failed.' }
firebase.cmd deploy --project $stageProject --config firebase.staging.json --only firestore,hosting
if ($LASTEXITCODE -ne 0) { throw 'Staging Firebase deployment failed.' }
```

4. As the custodian, open the staging Worker’s `/setup` and complete consent once as the designated test owner. Initial consent creates a private staging root. Later consent reuses it. Remove `STAGING_RECONNECT_CODE` after success. A Google OAuth consent app in Testing may issue refresh tokens that expire after seven days. [Google OAuth token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)
5. Provision only synthetic Firebase users and an active staging Super Admin using authorized staging administration. Publish the submission policy in the staging portal. Test both Hosting origins, upload, retry after interruption, save, owner and scoped reviewer downloads, unassigned and suspended users, cross-member denial, and rejection of requests from production origins. Check wrong-account consent and private Drive folder permissions. Disable new uploads through the published policy when finished.

## Measure before release

The Worker holds a full declared-size buffer for Office central-directory validation and SHA-256 receipt matching before Drive writes. Two concurrent buffers retain at most 40 MiB of file payload per isolate. Web Crypto input snapshots, request chunks, runtime overhead, and outbound transport can increase peak memory. Office validation scans at most 65,557 bytes for the end record and 4,096 directory entries without inflating files. Drive sends 5 MiB views with aligned resumable chunks, so a fresh 20 MiB transfer uses four chunk requests. Downloads stream. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [Drive resumable uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads)

Measure cold and warm uploads with 20 MiB PDF and Office fixtures, a dense Office central directory, fresh and existing folder paths, partial resume, and simultaneous uploads. Check Free-plan CPU (10 ms per invocation), memory (128 MB per isolate), D1 and external subrequests, Drive quota and retry behavior, and the frontend's five-minute upload timeout. Local tests and bundling do not certify these limits. Keep the policy disabled or publish a smaller tested cap if a case fails.

Production is a separate release using `wrangler.toml`, `STORAGE_DB`, the existing secret names and connection, and the normal portal release guard. Preserve the existing Worker origin and exact callback. Follow the production handover for any separately approved promotion.
