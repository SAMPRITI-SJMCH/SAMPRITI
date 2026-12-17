# Phase 5B Governance & Member Management Refinement Report

**Verification Date:** 2026-12-17  
**Preserved Production Baseline:** Checkpoint `932dd02` / `d81d65f` *(Production Hosting release `1796922124734000`, `union-management-system-e455e` Firestore custody, `billingEnabled: false`, DNS, IAM, and `sampriti.live` remain completely untouched)*  
**Target Scope:** Member & governance audit, designation/authority separation (**Designation: `Assistant Secretary`**, **Authority: `Super Admin`**, separate serving **`Secretary`**), designation-agnostic Super Admin succession, customizable designations, online role/permission designer & presets, task-specific reviewer and team leader enforcement, isolated emulator lifecycle verification, and safe non-custodial production designation correction runbook.

---

## 1. Governance Correction: Designation vs System Authority Separation

1. **Super Admin Designation Set Locally to `Assistant Secretary` ([seed-emulator-demo.mjs](file:///d:/union/scripts/seed-emulator-demo.mjs), [bootstrap-super-admin.mjs](file:///d:/union/scripts/bootstrap-super-admin.mjs)):**
   - The current custodian Super Admin is the **Assistant Secretary**, separate from the serving **Secretary**.
   - Local emulator seed accounts now model this structure accurately (`demo_super_admin_1` and designated Google demo Super Admin: `Designation: Assistant Secretary`, `Authority: Super Admin`; `demo_secretary_1`: `Designation: Secretary`, `Authority: Secretary`).
   - Removed `'Secretary / Super Admin'` (`secretary_super_admin`) from default designation presets and replaced `'Secretary / Super Admin'` bootstrap/sync fallbacks in [functions/src/index.ts](file:///d:/union/functions/src/index.ts) and [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts) with neutral `'Institutional Custodian'` so Super Admin authority is never automatically tied to Secretary, Assistant Secretary, or Faculty Advisor titles.

2. **Explicit Side-by-Side Display (`Designation` & `Authority`) ([PortalShell.tsx](file:///d:/union/src/components/layout/PortalShell.tsx), [MemberProfilePage.tsx](file:///d:/union/src/pages/MemberProfilePage.tsx), [MembersDirectoryPage.tsx](file:///d:/union/src/pages/MembersDirectoryPage.tsx), [RolesGovernanceTab.tsx](file:///d:/union/src/components/admin/RolesGovernanceTab.tsx)):**
   - Sidebar footer, member profile header, member directory cards, and Admin Governance tables now label **`Designation: ...`** and **`Authority: ...`** separately so institutional office titles (`Assistant Secretary`, `Secretary`, `Core Member`, etc.) are visually and structurally distinct from system security tiers (`Super Admin`, `Secretary`, `Member`).
   - Retained **Secretary** (`secretary` tier + custom role grants) as an independently configurable institutional and operational position.
   - Confirmed both in Firestore Rules and UI ([RolesGovernanceTab.tsx](file:///d:/union/src/components/admin/RolesGovernanceTab.tsx), [AcademicSessionsTab.tsx](file:///d:/union/src/components/admin/AcademicSessionsTab.tsx), [INSTITUTIONAL_HANDOVER_GUIDE.md](file:///d:/union/INSTITUTIONAL_HANDOVER_GUIDE.md)) that future Two-Step Super Admin succession allows **any eligible, active, email-verified, explicitly nominated member**, regardless of their institutional designation.

---

## 2. Governance, Designations & Task-Scoped Authority Implemented

1. **Independently Customizable Institutional Designations ([defaultPortalConfig.ts](file:///d:/union/src/config/defaultPortalConfig.ts), [domain.ts](file:///d:/union/src/types/domain.ts)):**
   - Added `InstitutionalDesignationConfig` and `taxonomy.designationItems` synced cleanly with `taxonomy.defaultDesignations` inside `hydratePublishedConfig()` for full backwards compatibility.
   - Pre-configured customizable designations requested for society administration:
     - **Secretary**, **Assistant Secretary**, **Core Member**, **Team Leader**, **Editor**, **Reviewer**, **Editorial Lead**, **Research Lead**, **Event Lead**, **Technical Lead**, and **General Society Member**.
   - Created [InstitutionalDesignationsPanel.tsx](file:///d:/union/src/components/admin/InstitutionalDesignationsPanel.tsx) inside **Admin Studio → Members & Governance → Institutional Designations** (reused inside [TaxonomyConfigTab.tsx](file:///d:/union/src/components/admin/TaxonomyConfigTab.tsx)) so Super Admins can **create**, **rename/describe**, **archive**, and **restore** institutional designations online without altering security rules or member access authority.

2. **Custom Role Presets, Descriptions & Permission Previews ([RolePermissionDesigner.tsx](file:///d:/union/src/components/admin/RolePermissionDesigner.tsx), [RolesGovernanceTab.tsx](file:///d:/union/src/components/admin/RolesGovernanceTab.tsx)):**
   - Added **Quick-Start Society Role Templates** (`Assistant Secretary`, `Team Leader`, `Editor`, `Editorial Lead`, `Research Lead`, `Event Lead`, `Technical Lead`, `Reviewer`) using least-privilege permission presets editable before saving.
   - Added **Built-In Security Tier Descriptions & Effective Permissions Preview** (`Super Admin`, `Secretary`, `Member`) using `getBuiltinTierPermissions()` and `PERMISSION_CATALOG`, reinforcing that institutional designations never escalate security permissions.

3. **Task-Specific Reviewer Isolation & Team Leader Coordination ([firestore.rules](file:///d:/union/firestore.rules), [defaultWorkflows.ts](file:///d:/union/src/config/defaultWorkflows.ts), [TasksPage.tsx](file:///d:/union/src/pages/TasksPage.tsx), [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts)):**
   - **Task-Specific Reviewers (`task.reviewerUids`):** When optional `reviewerUids` are appointed on a task, `firestore.rules` (`canReviewSubmission`, `canCreateCreditTx`, `validMemberStatsUpdate`) and `canUserReviewStage()` grant review/approval authority strictly for that task to its appointed reviewers (plus Super Admin oversight), isolate unassigned global reviewers from reviewing that task, preserve workflow stage rules & `secretaryCreditCap()`, and enforce anti-self-approval (`memberUid != request.auth.uid`).
   - **Task-Specific Team Leaders (`task.leaderUid`, `team.leaderUid`):** Appointed Team Leaders can coordinate team instructions & team labels (`instructions`, `teamName`) on their assigned task (`coordinateTaskAsLeader`), manage their led saved team's member roster (`teams/{teamId}` without changing `leaderUid`), and view teammate submissions on their led task (`taskLeaderUid`), while database rules block modifying `creditValue`, `reviewerUids`, `workflowSnapshot`, unrelated tasks, or self/peer approvals without separate reviewer authority.
   - Added scoped `task.leader_coordinated` & `team.leader_updated` entries in [auditFormatter.ts](file:///d:/union/src/utils/auditFormatter.ts) and query-safe subscriptions in [tasks.repo.ts](file:///d:/union/src/services/db/tasks.repo.ts).

4. **Member Directory Filters ([MembersDirectoryPage.tsx](file:///d:/union/src/pages/MembersDirectoryPage.tsx)):**
   - Added **Security Tier**, **Custom Role**, **Institutional Designation**, and **Account Status** (`Active | Suspended`) filters, active match count, `Reset Filters`, and visible `Suspended` card badges.

---

## 3. Production Super Admin Designation Correction Procedure (Safe Non-Bootstrap Runbook)

To update the existing production Super Admin display designation on `union-management-system-e455e` to `Assistant Secretary` without re-running `bootstrap-super-admin.mjs`, touching `system_settings/bootstrap`, altering `role`, or changing custody:

- **Option A — Portal UI (No Terminal Required):**
  Sign in as the verified Super Admin → open **My Profile → Edit Profile** → set **Institutional Designation (Display Only)** to `Assistant Secretary` → click **Save Profile**. (`syncSelfMemberProfile` updates only display fields via `firestore.rules` without touching `role`, `status`, or `bootstrap`.)
- **Option B — Keyless Audited CLI Script ([scripts/update-member-designation.mjs](file:///d:/union/scripts/update-member-designation.mjs)):**
  When separately authorized, run:
  ```powershell
  # Step 1: Preflight check (read-only)
  node scripts/update-member-designation.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --designation="Assistant Secretary" --auth=cli-oauth --dry-run

  # Step 2: Apply designation-only update + audit log
  node scripts/update-member-designation.mjs --project=union-management-system-e455e --uid=vyQyD9FUAYQlQ6psNkatF1BPR7o2 --designation="Assistant Secretary" --auth=cli-oauth
  ```
  *Note: Intentionally NOT executed against production during Phase 5B.*

---

## 4. Verification & Isolated Emulator Lifecycle Test Results

### A. Member Lifecycle & Cross-Role Enforcement (`demo-sampriti-local-test`)
Verified end-to-end against Firebase Auth + Firestore Emulators (`PHASE_5B_EMULATOR_LIFECYCLE_VERIFIED`):
- **Invitation & Onboarding (`invite_only`):** Rejected uninvited account self-creation (`PERMISSION_DENIED`); allowed invited user onboarding via atomic `member_invites` claim with initial `Editorial Lead` designation.
- **Independent Designation vs Security Ceiling:** Confirmed invited `member` could update own `designation` to `Research Lead` while attempts to self-elevate `role` to `secretary` or `super_admin`, self-assign `customRoleId`, read peer `members/{uid}/private/contact`, or tamper with `config_published/sampriti` all failed (`PERMISSION_DENIED`).
- **Delegated Custom Role Ceiling & Suspension:** Confirmed delegated `Reviewer` (`submissions.review`) stayed blocked from `config_published/sampriti`; suspending the member immediately blocked profile updates (`PERMISSION_DENIED`).
- **Safe Designation Script Verification:** Executed `scripts/update-member-designation.mjs` against `demo_super_admin_1` (`FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `--dry-run` + live emulator run), confirming ONLY `designation` + `audit_logs` updated while `role == 'super_admin'` and `system_settings/bootstrap.bootstrapLocked === true` remained untouched.

### B. Automated Builds & Security Rules Tests (Run After Final Edits)
- `npm run typecheck`: **Passed** (`0` errors)
- `npm run test:unit`: **39/39 passed** ([businessLogic.test.ts](file:///d:/union/tests/unit/businessLogic.test.ts): 29 verifying all 11 institutional designations excluding combined Super Admin titles, legacy/archived hydration, and task-specific reviewer scoping; [stage26Continuity.test.ts](file:///d:/union/tests/unit/stage26Continuity.test.ts): 6; [authSync.test.ts](file:///d:/union/tests/unit/authSync.test.ts): 4)
- `npm run build`: **Passed** (`2,127` modules bundled cleanly)
- `npm --prefix functions run build`: **Passed** (`0` errors)
- `npx firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"`: **36/36 passed** ([firestore.rules.test.ts](file:///d:/union/tests/rules/firestore.rules.test.ts): 26 including tests #15 and #16 for task-specific reviewer isolation, team leader brief/team coordination, `Assistant Secretary` custodian + separate serving `Secretary`, and designation-agnostic succession; [storage.rules.test.ts](file:///d:/union/tests/rules/storage.rules.test.ts): 10)

---

## 5. Remaining Limitations & Approval Gate

1. **Interactive Chrome DOM Inspection Pending Owner Browser Check:** Chrome remote debugging (`DevToolsActivePort`) was unavailable for the automated browser agent; isolated SDK & rules tests verified data/security flows, and the local emulator UI remains available at `http://127.0.0.1:5173`.
2. **Production Unchanged:** Live `portal.sampriti.live` / `union-management-system-e455e` retains checkpoint `d81d65f` until future deployment approval; [update-member-designation.mjs](file:///d:/union/scripts/update-member-designation.mjs) awaits owner execution or UI profile update if desired.
