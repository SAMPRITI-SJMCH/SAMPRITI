# SAMPRITI v1 backup, recovery and rollback

## Preservation checklist

The operational browser export and production disaster-recovery snapshot have different coverage. The browser bundle has 15 categories and draft-only recovery. It omits Auth recovery material, restricted correspondence and versions, custody keys, several private or ephemeral collections, and asset binaries. Its credential export needs an active email-verified Super Admin. Use it only as a supplementary export in an approved window, since it appends audit and manifest records.

Before any approved release, an institutional custodian opens a low-write window and captures a read-only, authenticated logical export into encrypted offline storage. Include the Auth UID/provider/disabled inventory and separately approved Auth restoration material, Firestore document IDs and typed values including subcollections and private contacts, active session pointers and custody state, roles and invitations, the existing event and related documents, audit records, counters and immutable versions, confidential letters and attachments, release source, live Rules and indexes, Hosting and external asset inventories. Asset owners must provide protected copies or a verified independent recovery route for referenced binaries. Restrict custody to approved operators and keep access logs. Verify coverage against the production collection inventory and store manifest counts and SHA-256 checksums. Record any unavailable material as a release blocker before admitting sensitive workflows.

Restore a copy into a disposable, closed environment first. Verify UID matching, 17 observed active members, the existing event, session pointer and configuration history, role bindings, private subcollection permissions, restricted correspondence and snapshot immutability. Use synthetic data for local runs. Keep real confidential records in an explicitly approved segregated recovery environment. Record the operator, date, integrity and access test results with the release.

Firebase managed Firestore backups and managed export/import require Blaze. Spark lacks those managed recovery guarantees. The custodian needs a separately documented logical export and a verified recovery process for its actual coverage. The application export remains draft-only and is insufficient for a complete recovery. [Firestore backup requirements](https://firebase.google.com/docs/firestore/backups) · [Export and import behavior](https://firebase.google.com/docs/firestore/manage-data/export-import)

## Rollback order

1. Pause affected writes if there is a security or data issue. Keep verified copies of the current state and audit logs. Identify whether the trigger is the frontend, Rules or data.
2. For a frontend regression, select the retained previous version in the portal Hosting Console release history. The audit observed version `49ea0748812e877a` on site `union-management-system-e455e`; recheck it immediately before deployment. After separate approval the equivalent retained-version command is:

   ```text
   firebase hosting:clone union-management-system-e455e@49ea0748812e877a union-management-system-e455e:live --project union-management-system-e455e
   ```

3. A Hosting rollback leaves Rules, indexes, Auth and documents independent. For a Rules incident, compare the exact saved prior source with the records and client behavior observed since the release. Use the reviewed prior rules only where safe. For exposure containment, use the reviewed full lockdown rules in [firestore.emergency.rules](./firestore.emergency.rules) via separately authorized incident procedure. Keep additive indexes.
4. For a data incident, retain all live data and compare the isolated recovery copy before proposing a separately authorized, targeted repair. Managed imports can overwrite matching IDs. Do not mass import, recreate Auth UID mappings, reset bootstrap or restore previous members over live records. Recheck confidential access after recovery and obtain sign-off before resuming writes.

[Firebase Hosting release management](https://firebase.google.com/docs/hosting/manage-hosting-resources)
