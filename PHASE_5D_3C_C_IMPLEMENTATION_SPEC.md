# SAMPRITI — Phase 5D.3C-C Implementation Specification
## Certificate Issuance Engine, Approval Workflows, Bulk Generation & Institutional Certificate Register

- **Baseline Checkpoint:** `5c2926f` (branch `master`)
- **Workspace:** `D:\union`
- **Scope:** Subphase 5D.3C-C only — `/certificates` Issuance Centre, individual & external recipient wizard, bulk UTF-8 CSV preparation, persistent `certificate_batches`, configurable approval workflows, atomic official issuance with monotonic counters & immutable snapshots, revocation, internal authenticated verification, Spark capacity estimates, and backup catalog extension.
- **Out of Scope:** Member Document Vault UI (5D.3C-D), recommendation letters & recognition awards UI (5D.3C-E), ID cards, CMS redesign, unauthenticated public verification, PKI/DSC signing, production Firebase writes, deployments, Blaze billing, IAM/DNS/`sampriti.live`.

## Key Controls
- **Watermarks:** Draft/pending/test PDFs carry `SAMPLE — NOT VALID FOR OFFICIAL USE`; simulated issued PDFs on the emulator carry `TEST / DEMO — NOT AN OFFICIAL RECORD`.
- **Least-Privilege Rules (`firestore.rules`):** `certificate_batches` restricted to credential staff (`prepare`/`approve`/`issue`/`revoke`/`super_admin`), `delete: if false`; approver updates on `certificates` lock content fields (`affectedKeys().hasOnly(...)`) and enforce non-self-approval + non-self-recipient.
- **Spark Compatibility (`$0/month`):** Bounded cursor pagination, zero background listeners, shared immutable template versions, chunked client-side batch prep with explicit open-browser notice.
