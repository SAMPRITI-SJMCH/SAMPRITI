# Task submission storage operations and handover

## Enable uploads

A Super Admin opens **Settings → Workflows & Credits**, selects **Credit Limits, Access & Leaderboard**, and sets the rollout under **Task submission storage**. Choose **Disabled**, **Pilot (selected members only)** or **All eligible members**. In Pilot mode, search for active members and select the approved participants. Choose accepted formats and size and count limits, then select **Publish storage rollout** to apply the settings immediately.

The Worker uses live Firestore policy and checks pilot eligibility against the verified Firebase UID. The roster is readable only by an active Super Admin. Missing or invalid published settings and legacy upload toggles leave new uploads disabled. Publish **Disabled** to pause new uploads. Existing authorized downloads and notes and link submissions remain available.

Members select one or more **Supporting files** in Tasks, My Work or the project workspace. Wait for the uploaded status, add notes and any reference links, then submit for review. After a failure, retry the selected file in the open form or clear the attachment selection. Clearing files starts a new upload version and leaves the notes and links in place. Reopening a saved draft restores its notes, links and checklist choice. Keep local copies of files until the submission is visible. Members can download from their history and authorized reviewers can download from the Review Inbox.

## Custodian release procedure

Perform these steps in a separately authorized release window. For a real-provider rehearsal, follow the [isolated staging runbook](DRIVE_SUBMISSIONS_STAGING.md). The production Worker validates the Firebase project, Worker origin, frontend origin allowlist and OAuth callback supplied by the explicit production profile in `wrangler.toml`. The reusable validator no longer hardcodes one institution's project or domains; the deployed configuration remains authoritative. Preserve the current production values and Worker origin, and keep the production AES-GCM associated data intact.

1. Build and test from the reviewed Git commit. Confirm the target is the existing `sampriti-cms-storage` Worker, and identify its existing D1 resource in Cloudflare. Add that database's binding as `STORAGE_DB` to the operator's local Wrangler configuration based on `submission-storage/wrangler.toml`. Keep account-specific operator configuration out of Git.
2. Preserve the Worker secrets and D1 connection as provisioned. The bindings required for the upload API are `DRIVE_KEY`, `DRIVE_OWNER_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and the Firebase Web API key `FIREBASE_WEB_API_KEY`. The existing reconnect flow continues to use `RECONNECT_CODE` when deliberately enabled. Keep the key and the encrypted D1 connection under separate institutional custody.
3. Apply `submission-storage/schema.sql` to the intended D1 binding using Wrangler's D1 execute command. The migration creates independent submission tables and leaves `drive_connection` intact. Validate the Worker bundle with a deployment dry run before any promotion.
4. Follow the [deployment runbook](../SAMPRITI_V1_DEPLOYMENT_RUNBOOK.md) to release the Rules, Worker and portal. Leave the rollout disabled until approved staging or release-window checks confirm owner and reviewer downloads, fallback-origin CORS, the public pages and Google verification.
5. To stop uploads, publish the disabled policy. If rolling back code, preserve the D1 tables and Drive folders. Keep a compatible Worker available for downloads from submissions that already use the new metadata.

From the repository root, an authorized operator can use the following sequence after checking the local configuration and account. The dry run is also suitable before a release window.

```powershell
wrangler deploy --dry-run --config submission-storage/wrangler.local.toml
wrangler d1 execute STORAGE_DB --remote --file submission-storage/schema.sql --config submission-storage/wrangler.local.toml
wrangler deploy --config submission-storage/wrangler.local.toml
```

The local configuration needs `[[d1_databases]]` with `binding = "STORAGE_DB"` and the approved existing database name and ID. The Firebase key must allow the Identity Toolkit API from the Worker as well as match the configured Firebase project. Use Cloudflare's secret-management interface for credential changes.

## Reconciliation and custody

Keep restricted exports of the attachment manifest and Drive hierarchy under institutional control. Firestore and D1 together identify the original task and version for each binary. A portal export alone cannot restore those binaries or the D1 mappings. Exclude OAuth credentials, encryption keys, resumable URLs and institutional identity credentials from ordinary reports and exports.

After an abandoned form, a failed portal commit or a cancelled upload, the D1 reservation identifies the original version and Drive object. Incomplete resumable sessions expire at Drive. Completed but unreferenced objects stay private and are retained until an authorized custodian reconciles them. Use a maintenance window with uploads disabled, wait for in-flight uploads to settle, and compare the D1 task, version, author and attachment IDs to Firestore records. Quarantine only confirmed unreferenced files, record the decision, and retain a recovery window before permanent deletion. Preserve completed versions and their folder mappings. Never infer that an attachment is orphaned from age alone.

When custody changes, transfer access to the institutional source repository, Cloudflare Worker and D1, Firebase release roles and storage account through the society's existing approved channels. The supplied OAuth reconnect route verifies the designated account and preserves the original root. Keep public sharing disabled on the entire hierarchy.

See the public Wrangler references for command flags. [D1 execute](https://developers.cloudflare.com/d1/cli-commands/) · [Worker deployment and dry run](https://developers.cloudflare.com/workers/wrangler/commands/workers/)
