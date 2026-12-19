# Phase 5D.3C-E — Recognition, Official Correspondence and Backup Integration

Baseline `30d7b16`. Phase D reported 66 passing browser cases. Phase E extends the portal and its existing Spark data model. Public showcase records feed the existing CMS collection.

## Workflows

| Workspace | Contract |
| --- | --- |
| Recognition | Categories come from published credentials configuration. A nominator submits an individual or a team of up to four active recipients and cites one to three of their approved contribution claims from the same academic session. Two distinct eligible committee reviewers from the three slots are required. The nominator, recipients, and recused reviewers cannot decide the record. Review, rejection, withdrawal, recusal and revocation are recorded. |
| Showcase | New publication is off by default. Each recipient gives separate consent after approval. A conflict-free CMS publisher explicitly creates a minimal public projection. Any recipient can withdraw their consent. Withdrawal, revocation and unpublishing remove the projection in the same transaction. |
| Certificate handoff | The existing wizard reads an approved award and pins it as the certificate source. Firestore checks the award, session and recipient and requires an award-recipient dedupe key at preparation and issuance. Issued PDFs and correction handling use the existing vault. |
| Correspondence | Six configurable plain-text templates supply default wording. Drafts capture the letterhead, template version, confidentiality and signatories. Draft changes invalidate votes. Two distinct approvers sign the current revision before a separately authorized issuance action. |
| Official issuance | A transaction allocates the next session reference, issues the record and creates the immutable snapshot. The replacement transaction also marks the original as superseded. Revocation and replacement preserve the first issued snapshot. |
| Confidentiality | Recipient-visible letters appear in the named recipient’s vault after issuance. Officers-only records are available to authorized letter officers. Executive records also require `letters.executive`. The member view uses recipient-scoped snapshots. All correspondence PDFs are generated locally, with no verification index, public projection or email integration. |

## Authority and continuity

- Use the current active membership document and permission catalog. Firestore enforces action permissions, conflict checks, distinct votes, atomic issuance, immutable snapshots and query boundaries.
- Store phase records in existing credential collections and keep session IDs stable on transitions. Archive filters expose historical records only to callers who retain authorization. A new handover checklist item covers pending correspondence and recognition custody.
- The existing credentials backup category requires active, verified Super Admin in the backup workflow. It excludes officers-only and executive-only correspondence, including snapshots. Do not export old clarification notices, private contact fields, verification indexes or restricted asset material.
- Browser recovery may restore its existing eligible draft targets. Recognition, correspondence, counters and immutable snapshots are protected. Trusted administrator disaster recovery is documented separately.

## Verification

Use demo project IDs with Auth, Firestore and Storage emulators. Verify through direct Rules operations, unit tests and desktop/mobile Playwright. Run TypeScript validation, both builds, and the existing regression suite before creating the checkpoint.
