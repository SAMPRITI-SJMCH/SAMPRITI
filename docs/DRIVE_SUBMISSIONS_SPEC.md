# Google Drive task submissions

SAMPRITI uses the existing Cloudflare Worker and the society's dedicated Google Drive to store task deliverables on Firebase Spark. Members can upload without a personal Drive connection. The Spark Firestore transaction remains responsible for submission notes, links, workflow transitions, notifications and the current submission pointer. Approval and credit issuance continue through the existing review path.

## Data and authorization

- The browser selects a random submission version and attachment identifier. The Worker accepts the allowed file bytes at `PUT /v1/submissions/{taskId}/{versionId}/{attachmentId}`. The same path with GET downloads a committed attachment. Only the portal and its two Firebase Hosting fallback origins are allowed by CORS.
- The Worker uses jose with Firebase's Secure Token JWKS to verify the RS256 signature, exact issuer and audience, expiry and required timestamps. It checks current Auth account state and reads Firestore using the caller's ID token, so Firestore Rules still apply. Upload requires active membership, a current assignment in a submission-eligible state, and a writable project and academic session. Submission itself still enforces prerequisites and the pinned workflow in Firestore.
- A download also requires the authoritative submission with the matching task, author, version and attachment reference. The author, staff and current scoped reviewers, eligible global reviewers of unscoped tasks, task leaders and project coordinators can access records that Firestore permits them to read. Access revocation is checked on each request. Existing approval and credit rules are independent of download access.
- Firestore stores opaque attachment IDs, filenames, content types, sizes and upload timestamps. D1 maps each attachment to its private Drive object and takes a lease to serialize retries. A persisted Drive resumable session and a file digest allow retries after a partial failure. Prior versions remain readable through their original records.
- The Worker provisions the academic session, Projects, project, team, task, member and submission-version folders. D1 reserves a single Drive ID per parent and stable folder identity. It stores the folder label chosen at creation so later title changes do not create a parallel hierarchy. Standalone tasks use explicit fallback folders.
- The Worker opens the existing encrypted connection with the original AES-GCM format and associated data. It checks the configured root and the target files for ownership and privacy, streams downloads as attachments, and keeps provider IDs and resumable handles off the browser. The supplied public pages, site verification and OAuth handler are retained in `submission-storage/publicWorker.js`.

## Deployment configuration

The Worker receives its Firebase project ID, canonical HTTPS Worker origin, explicit comma-separated frontend origin allowlist, and exact OAuth callback through deployment bindings. The shared profile validator checks the supplied values rather than embedding one institution's production project or domain in reusable application code. Production origins are explicit deployment configuration; wildcard, duplicate, non-HTTPS and non-origin values are rejected. Staging remains separately constrained to its dedicated project naming pattern, Worker hostname and two Firebase Hosting origins. The current production values remain in the production Wrangler configuration and must not be changed during a portability-only release.

## Limits and retries

Configuration is off by default. The published policy supports up to five files at 20 MiB each and PDF, DOCX, PPTX, XLSX, JPG/JPEG and PNG. The Worker checks the actual byte count, signatures and the ZIP directory for Office files. File types are screened without malware scanning. Releases should continue to treat received documents as untrusted.

The Worker caps upload requests globally and per member, applies IP request limits, checks a Drive quota reserve and refuses downloads before Firestore submission. Browser progress tracks bytes sent to the Worker. The final progress step confirms the Drive receipt. A cancellation stops the browser transfer. If Drive completes during cancellation, the same file can be retried to recover its receipt. Cloudflare and Drive may retain partial or unreferenced uploads until the reconciliation process in the handover guide.

The Firebase callable profile retains its existing attachment behavior. This integration is enabled in the Spark profile.

The integration uses Firebase ID-token authorization for REST reads and Drive's resumable-upload and pre-generated-ID APIs. [Firebase token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens) · [Firestore REST authorization](https://firebase.google.com/docs/firestore/use-rest-api) · [Drive upload protocol](https://developers.google.com/workspace/drive/api/guides/manage-uploads)
