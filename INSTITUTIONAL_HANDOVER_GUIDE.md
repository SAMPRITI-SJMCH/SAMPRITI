# SAMPRITI Annual Institutional Handover Guide

This guide ensures outgoing and incoming office bearers and institutional custodians (such as the serving Secretary, Assistant Secretary, or any nominated successor) can transfer governance cleanly every academic year without developer involvement.

---

## 1. Two Independent Processes (Never Conflated)
1. **Academic Session Rollover (`Admin Studio → Academic Sessions`):** Closes the outgoing academic year, freezes its leaderboard and office-bearer snapshots (`academic_sessions/{id}`), optionally carries forward unfinished tasks, and activates the next term (`system_settings/active_session`).
2. **Two-Step Super Admin Custody Succession (`Admin Studio → Members & Governance`):** Transfers the portal Super Admin custodian seat (`system_settings/bootstrap.claimedByUid`) via outgoing nomination of any eligible, active, email-verified successor (regardless of institutional designation) and verified incoming acceptance, revoking outgoing elevated authority automatically.

Both actions run independently and are coordinated cleanly through **Admin Studio → System & Recovery → Annual Handover**.

---

## 2. Step-by-Step Handover Workflow
1. **Export Pre-Handover Backup:** In **Backup Centre**, run a full JSON export (and CSVs if needed) and verify the logged SHA-256 manifest.
2. **Review Website & Publications:** In **Website Manager**, publish any approved drafts, ensure the outgoing session's **Editorial Board** is finalized (`editorial_boards`), and confirm Volume publications are tagged with the closing `sessionId`.
3. **Run Academic Session Rollover:** In **Academic Sessions**, review unfinished tasks/ongoing events, capture preflight snapshots, and execute Rollover to activate the new session.
4. **Onboard Incoming Office Bearers & Optional Custody Transfer:** Verify any incoming serving Secretary (`Authority: Secretary`) has an active account, and if transferring portal ownership, nominate any eligible, active, email-verified member under **Members & Governance → Custody Succession** regardless of designation so they can click **Verify & Accept Super Admin Custody**.
5. **Audit the Institutional Asset Register:** Open **System & Recovery → Asset Register** and confirm every external custodian contact and renewal date is accurate (zero passwords stored).
6. **Finalize Handover Record:** Complete the checklist in **Annual Handover Centre** and click **Finalize Handover Record**.

---

## 3. Portal Authority vs. External Infrastructure Ownership
Transferring portal **Super Admin** does **NOT** transfer external accounts. Update these separately during annual handover:
- **Firebase / Google Cloud IAM Owner:** Transfer Owner/Editor IAM roles in Google Cloud Console / Firebase Console (`[PRODUCTION_FIREBASE_PROJECT_ID]`).
- **Domain Registrar (`[PUBLIC_SITE_DOMAIN]`) & Hosting Provider:** Update registrar billing contacts and administrative access with the institutional advisor/society email.
- **GitHub / Git Repository Ownership:** Add the incoming technical custodian / faculty advisor as Organization Owner before removing alumni access.
- **Official Society Email Accounts:** Hand over official institutional Google Workspace / Gmail recovery verification through SJMCH faculty channels (never store credentials inside the portal).
