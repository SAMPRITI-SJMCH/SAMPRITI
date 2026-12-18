# Phase 5D.3B Implementation Specification — Member Contribution Portfolios, Contribution Claims & Institutional Reporting

**Baseline:** Latest verified Phase 5D.3A.1 Git checkpoint  
**Firebase Mode:** Spark (`$0/month` — Isolated Local Emulators Only; zero production access, zero Blaze, zero `sampriti.live`/DNS/IAM changes)

## Parts A–S Checklist
- **Part A:** Pre-implementation verification of Leadership Dashboard scoping, `tasks.view_all` separation, negative rules tests.
- **Part B:** `/contributions` Personal Contribution Portfolio (Overview, My Contributions, Timeline, Projects, Publications, Events & Competitions, Meeting Participation, Achievements, Contribution Claims, Download Reports; session/lifetime filtering; privacy-scoped).
- **Part C:** Manual Contribution Claims (`14` customizable categories, draft/submitted/under_review/clarification_requested/resubmitted/approved/rejected/withdrawn/revoked, PHI warning, validated HTTPS links, zero Firebase Storage requirement).
- **Part D:** Contribution Review Inbox (configurable review authority, non-self-approval, advisory duplicate detection, preserve review history).
- **Part E:** Optional Contribution Credits (disabled by default, independent from claim approval, immutable `credit_transactions`, atomic member stats, no self-award/duplicate).
- **Part F:** Contribution History & Corrections (system vs member-submitted vs organizational records, auditable revocation with reason).
- **Part G:** `/reports` Central Report Centre (`11` report types, filters, preview, completeness badges).
- **Part H:** Weekly Leadership Briefing (deterministic on-demand, editorial notes, zero paid AI).
- **Part I:** Monthly & Annual Society Reports (configurable sections, derived stats vs narrative).
- **Part J:** Project Completion Reports (active/interim & completed).
- **Part K:** Institutional Handover Report (secrets/tokens strictly excluded).
- **Part L:** No-Code Report Designer (`/admin/reports`, Draft -> Preview -> Publish -> Rollback).
- **Part M:** Report Approval & Integrity (single/joint approval, immutable `institutional_report_versions`, checksum integrity note).
- **Part N:** Local A4 PDF (`jsPDF`) & formula-safe CSV exports (`SAMPRITI — JOURNAL SOCIETY`, `SJMCH Puri`).
- **Part O:** 11 granular `contributions.*` and `reports.*` permissions enforced in `firestore.rules`.
- **Part P:** Notification Centre integration.
- **Part Q:** Backup Centre extended with `contributions_reports` category (14 total categories; strips private evidence & reviewer notes).
- **Part R:** Realistic synthetic examples + unit, Firestore rules, and Playwright regression tests.
- **Part S:** 50/100/250 member read/write estimates, docs, clean Git checkpoint, running seeded demo environment.
