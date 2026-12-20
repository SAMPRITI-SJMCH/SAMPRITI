# SAMPRITI v1 Spark feature profile

The release build pins the portal project, HTTPS origin allowlist, Spark client backend, standalone Auth, local PDF generation, disabled binary uploads and disabled browser push. The existing Firestore permissions, private paths and validated approvals remain authoritative.

| Capability | Pilot disposition | Condition |
| --- | --- | --- |
| Dashboard, My Work, scoped leadership, member directory and profiles | Available | Existing Firebase Auth UID and active membership. |
| Projects, tasks, workflows, submissions, reviews and teams | Available | Legacy academic-session aliases resolve in the client and Spark write context. |
| Newsletter drafts, publications, board, CMS routes and website preview | Available | Use configured role controls and curated HTTPS or Hosting links. Changes to the separate public website are outside the release. |
| Events, signed-in registration, forms, announcements and in-app notifications | Available | Existing records and invitation model are preserved. |
| Meetings, rooms, agenda, attendance, minutes and calendar | Available after regression sign-off | Existing Rules enforce governance and reservation constraints. |
| Contributions, credits, personal reports and report templates | Available | Existing role and immutable-ledger controls. |
| Institutional report drafts and finalization | Drafts available. Finalization requires independent staffing. | New or freshly reset drafts get the v1 approval slate. Rules bind decisions to authorized actors and require the matching immutable snapshot on finalization. The default joint mode needs two authorized officers in addition to the author. Historical files remain readable. |
| Certificates, member vault and internal verification | Available with eligible staff | Existing distinct approval rules and authenticated QR verification. |
| Recognition draft nominations | Available | Approved evidence, conflict checks and the existing nominee limits apply. |
| Formal Recognition approval and public showcase | Deferred for initial operations | Two independent eligible committee reviewers, consent and explicit publication authorization. Keep showcase off during pilot. |
| Standard and executive correspondence issuance | Deferred until staffing and custody checks | Two independent approvers and the relevant issuance and classification permissions. Executive access requires its own permission; the recorded live roster alone cannot satisfy it. |
| Backup, institutional exports and draft recovery | Limited | Verified custodian, confidentiality exclusions and separately controlled full recovery. |
| Managed backup, binary uploads, Functions, push dispatch and scheduled jobs | Disabled or unavailable in the Spark pilot | Storage and deployed Functions or managed Firestore recovery require Blaze. |
| Official competition results and awards, public registration and public document verification | Disabled | Existing database gates and approved verification policy. |
| Source-archive generation in the browser and bulk browser recovery | Disabled | Institutional source custody and approved offline recovery. |

The report, recognition, certificate and letter quorums remain enforced even when there are too few eligible officers. Navigation visibility does not grant access.
