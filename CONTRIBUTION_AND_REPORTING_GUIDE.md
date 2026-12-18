# SAMPRITI Contribution Portfolio & Institutional Reporting Guide

## 1. Personal Contribution Portfolio (`/contributions`)
- **View Your Record:** Filter by academic session or **Lifetime (All Sessions)** across completed tasks, approved submissions, projects, publications, events, meeting participation, and approved offline claims.
- **Submit a Manual Claim:** Click **Submit Claim** for offline or external contributions (14 customizable categories). Only validated `https://` links are accepted — Firebase Storage is never required.
- **Clinical Privacy Rule:** Never include patient names, hospital IDs, photographs, or confidential clinical records in research-related claims.
- **Self-Downloaded Reports:** Under **Download Reports**, export an A4 PDF or formula-safe CSV. Self-downloaded files are clearly marked as personal summaries (not officially approved institutional reports).

## 2. Reviewing & Correcting Claims
- Authorized reviewers (`contributions.review`) can **Approve**, **Request Clarification**, or **Reject** (reason required) under **Review Inbox**.
- **Non-Self-Approval:** You cannot approve your own contribution claim.
- **Revocation:** Approved claims cannot be deleted; authorized holders of `contributions.correct` (Super Admin by default) must revoke with a recorded reason (≥ 5 characters), preserving historical audit records.
- **Optional Credits:** Manual contribution credits default to **disabled** (`Admin Studio -> Report Designer`).

## 3. Central Report Centre (`/reports`) & Report Designer (`/admin/reports`)
- Supports all **11** institutional report types (including Weekly Leadership Briefing, Annual Society Report, Project Completion Report, and Institutional Handover Report).
- Drafts clearly display watermarks and completeness notices; once all configured approval slots (`single` or `joint` distinct officers) are signed, the report locks into an immutable `institutional_report_versions` snapshot.
- Portal approvals and checksums verify internal governance records, **not** legally certified digital signatures.
- Customize headers, subheaders, signature labels, reference formats, draft watermarks, and contribution categories online at **Admin Studio -> Report Designer** (`/admin/reports`).
