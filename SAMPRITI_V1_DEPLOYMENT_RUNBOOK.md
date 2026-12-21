# SAMPRITI v1 deployment runbook

**Status: index deployment reported complete by the operator.** Rules and Hosting remain pending release approval. Obtain explicit approval for the exact reviewed commit and each production change. The release target is `portal.sampriti.live`, Firebase project and Hosting site `union-management-system-e455e`, Firestore database `(default)`. Keep the separate public website project `sampriti-d6fcf` outside the change window.

## Preconditions

1. Record the release SHA, operators, artifact digest, the live Hosting version and release, the exported live Firestore rules source and release ID, index inventory, Auth provider and hostname policy, and the approved restore drill. Treat audit identifiers as observations to recheck immediately before the release.
2. Capture the offline custodial backup in the [rollback runbook](./SAMPRITI_V1_ROLLBACK_RUNBOOK.md). Count and verify the 17 observed members, role assignments, event, active session, Auth references, and restricted records. Confirm impact with owners and schedule a staffed low-write window.
3. Pin an immutable versioned release tag to the approved SHA in the institutional repository. Use a dedicated checkout, clean untracked build output and a separately authorized deploy identity. Use `release/v1.0.0` for stabilization and an independent development branch for ongoing work. Advance the protected production branch after smoke checks succeed.
4. Rehearse the current frontend with the candidate Rules before publishing rules, and rehearse the new frontend against the audited legacy session shape and representative authorized accounts. Use the local demo profile for synthetic data and writes. Validate real popup and redirect Auth with an independently approved staging setup where available, then verify the portal origin during the staffed pilot. [Firebase Auth redirect guidance](https://firebase.google.com/docs/auth/web/redirect-best-practices)
5. Verify that all **41 required composite indexes** are `READY` and review any inventory drift. The corrected additive plan comprised 22 definitions previously observed and 19 additions. It omits two redundant definitions for `meeting_attendance` and `meeting_rsvps`. The plan has zero production index deletions and zero field override changes. Use [firestore.indexes.json](./firestore.indexes.json) for the exact definitions. No data migration is required for the legacy pointer.

## Commands for an approved window

Load the six Firebase Web App settings from the institutional release-only profile into the process environment. Use the portal Web App with the approved auth domain. Keep this profile and IAM credentials out of normal dev shells, tests and Git. The build refuses disk dotenv fallbacks and pins the Spark settings. Leave emulators, Cloud Functions, binary Storage uploads, analytics and browser push disabled in the release build.

```powershell
# Run only after authorizing the reviewed release
$env:SAMPRITI_RELEASE_PROJECT = 'union-management-system-e455e'
$env:VITE_GIT_COMMIT_SHA = (git rev-parse HEAD).Trim()
$env:SAMPRITI_RELEASE_SHA = $env:VITE_GIT_COMMIT_SHA
npm ci
npm run build:release
# Stop on nonzero exit and verify dist/release-profile.json and the artifact digest.
firebase firestore:indexes --project $env:SAMPRITI_RELEASE_PROJECT --database '(default)' --json

# Confirm all 41 required definitions are READY before continuing. Review any drift.
# The index deployment has already been reported complete.
$env:SAMPRITI_PRODUCTION_OPERATION = 'deploy:firestore'
firebase deploy --only firestore:rules --project $env:SAMPRITI_RELEASE_PROJECT
# Check the previous frontend, existing accounts, rule version and unchanged source counts.

$env:SAMPRITI_PRODUCTION_OPERATION = 'deploy:hosting'
firebase deploy --only hosting --project $env:SAMPRITI_RELEASE_PROJECT
```

Run each stage only after the preceding check succeeds. Use explicit project and scope every time. Avoid force options and broad deployments. The repository predeploy hooks require the matching portal operation and Hosting artifact; they reject Functions, Storage and other projects. An externally invoked CLI or Console remains subject to IAM and operator controls. No changes to DNS, Auth accounts, roles, historical records, billing or the public website are part of this sequence. [Firebase CLI index guidance](https://firebase.google.com/docs/firestore/query-data/indexing)

## Pilot and acceptance

With existing approved users, verify Google sign-in, current role and event visibility, current term, project/task navigation, an authorized test workflow explicitly approved for the pilot, newsletter drafts and submissions, meetings and announcements. Verify privileged routes and restricted letters in staging before accepting confidential content. Portal login may sync profile fields, so keep production account smoke checks inside the approved window. Check for index errors, authorization errors, quota and workflow stalls. Affected members retain the same Firebase project and UIDs. An app reload or sign-in may be needed. Compare existing event, roles and session metadata to the pre-release inventory and stop on drift. Keep the public recognition showcase disabled for the pilot and enable higher-quorum workflows only after independent staffing is approved.

### Controlled Drive submission pilot

1. In the approved release window, confirm that the outgoing version's legacy upload switch is off. Review the [Drive storage handover](docs/DRIVE_SUBMISSIONS_HANDOVER.md) for the existing Worker, D1 binding and Drive connection.
2. Apply the reviewed Firestore Rules, update the existing Worker, then publish the portal. Confirm **Disabled** in **Settings → Workflows & Credits → Credit Limits, Access & Leaderboard → Task submission storage**. Check an existing authorized download and a notes-only or link submission.
3. As Super Admin, choose **Pilot (selected members only)**, search for and select the approved members, review the limits and formats, then select **Publish storage rollout**. Confirm uploads succeed for an active selected assignee and that an active excluded assignee sees no file control and receives a denial on a direct upload request. Confirm the authorized reviewer can download and an unrelated member cannot.
4. To pause the pilot, select **Disabled** and publish. Allow uploads already in flight to settle and confirm that new uploads are denied and existing authorized downloads still work. Select **All eligible members** only after the pilot expansion is approved.

Storage rollout publishing uses its own live Firestore revision. Change or roll back the rollout from the same Super Admin settings panel.
