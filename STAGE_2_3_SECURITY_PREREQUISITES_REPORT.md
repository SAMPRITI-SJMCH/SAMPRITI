# Stage 2.3 Security Prerequisites Outcome Report (Part A Gate Before Stage 2.4)

**Project:** SAMPRITI Journal Society Management Portal (`union-management-system-e455e`)  
**Baseline Checkpoint:** Git commit `e4bfddd` (tag `pre-stage-2-4`)  
**Scope:** Security hardening of dynamic workflows, custom-role archival scalability, atomic ledger/member-stats synchronization, and Spark-plan database rule enforcement prior to Stage 2.4 competition/forms/judging development.

---

## 1. Rule-Friendly Workflow Schema (`WorkflowRuleIndex`)

Because Firestore Security Rules cannot iterate arrays of objects (`stages[]` or `transitions[]`) to inspect matching elements, [domain.ts](file:///d:/union/src/types/domain.ts) and [defaultWorkflows.ts](file:///d:/union/src/config/defaultWorkflows.ts) now compute a deterministic O(1) map-keyed `ruleIndex` inside `WorkflowTemplateDefinition`:
- `allowedTransitions`: map of `"oldStatus->newStatus"` to allowed actor (`"assignee" | "reviewer" | "staff"`).
- `secretaryAllowedDecisions`: map of review decisions (`"under_review" | "approved" | "revision_required" | "rejected"`) explicitly permitted for base `secretary` role.
- `customRoleAllowedByDecision`: nested map `{ [decision]: { [customRoleId]: true } }` listing custom roles authorized per decision stage.
- `requireNotesDecisions`: map of decisions that mandate non-empty `reviewNotes`.
- `allowCreditAward`: boolean reflecting whether `creditRule.trigger !== 'none'` and at least one completion stage awards credits.

Every published preset, draft save, publish, rollback, and repository hydration computes `ruleIndex` via `withWorkflowRuleIndex` / `buildWorkflowRuleIndex`.

---

## 2. Database-Enforced Workflow Transitions, Reviewer Authorization & Submission Requirements

In [firestore.rules](file:///d:/union/firestore.rules) and [storage.rules](file:///d:/union/storage.rules):
1. **Transition Guard (`wfRuleAllowsReview` & `memberCanAdvanceOwnTask`):** Review decisions (`task_submissions` `update`) and member progress (`tasks` `update`) must match an edge in `workflowSnapshot.ruleIndex.allowedTransitions` belonging to the caller's actor class. Direct shortcuts (e.g., `submitted -> approved` when omitted by the workflow) fail directly at the Firestore Rules layer.
2. **Stage-Specific Reviewer Authorization (`reviewerRoleMatchesIndex`):** Holding the global `submissions.review` custom-role capability no longer grants universal approval across unrelated workflows. A custom role (or even `secretary` when restricted) must match `ruleIndex.customRoleAllowedByDecision[decision]` (or `secretaryAllowedDecisions[decision]`) on the task's pinned snapshot.
3. **Declarative Submission Requirements (`submissionMeetsRequirements`):** `task_submissions` `create` enforces `requireSummary` / `minSummaryLength`, `requireAttachment`, `requireExternalLink`, and `checklistAcknowledged == true` directly in `firestore.rules`.
4. **Workflow Attachment MIME Enforcement (`storage.rules`):** Uploads to `/task_submissions/{taskId}/{uid}/{fileName}` now check `tasks/{taskId}` via cross-service `firestore.get` to verify assignee membership, non-archived session status, and MIME membership in `allowedAttachmentTypes` (`image`, `pdf`, `text`, `doc`).

---

## 3. Initial Task Snapshot Integrity

In [firestore.rules](file:///d:/union/firestore.rules) (`tasks` `create` -> `validInitialTaskWorkflow`):
- Previously rules checked only that `workflowVersionId` existed.
- Now, when `workflowVersionId != null`, initial task creation MUST match the published `workflow_versions/{workflowVersionId}` document across `workflowTemplateId`, `workflowVersionNumber`, and exact map equality `workflowSnapshot == wfVer.definition`. Initial task creation with a tampered snapshot or altered `ruleIndex` is rejected by Firestore Rules.

---

## 4. Atomic Consistency Across Submissions, Tasks, Credit Transactions & Member Totals

Previously `reviewTaskSubmission` and `adjustMemberCredits` in [sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts) performed post-transaction `recalculateMemberStatsSpark()` updates and rules permitted standalone member `stats.totalCredits` writes. Both gaps are now closed:
- **`task_submissions` ↔ `tasks` ↔ `credit_transactions` (`getAfter` Binding):**
  - Submitting work (`submitTaskWork`) runs inside a single `runTransaction` updating `tasks/{taskId}.assigneeStates[uid]` alongside creating `task_submissions/{subId}`, enforced both ways in `firestore.rules`.
  - Approving a submission (`reviewTaskSubmission`) atomically updates `task_submissions/{subId}`, `tasks/{taskId}.assigneeStates[uid]`, deterministic `credit_transactions/task_${taskId}_${memberUid}`, and `members/{uid}.stats` inside a single `runTransaction`.
  - Un-paired direct SDK calls (e.g., creating `task_reward` without an approved submission/task, or increasing `members/{uid}.stats.totalCredits` without a brand-new matching `credit_transactions` document whose `lastCreditTxId` matches) are rejected by `firestore.rules`.
- **Single-Pass Rule Lookup Refactor:** Parameterized caller member docs, target member docs, and `getAfter` snapshots in `firestore.rules` helpers so multi-doc atomic transactions involving custom roles stay comfortably within Firestore Rules' per-batch document lookup quota.
- **Non-Credit Stat Recalculation:** `recalculateMemberStatsSpark` now updates task/event counts and badges while preserving `totalCredits` and `lastCreditTxId` so concurrent credit approvals never lose increments.

---

## 5. Scalable Custom-Role Archival

In `archiveCustomRoleDefinition` ([sparkFallback.ts](file:///d:/union/src/services/functions/sparkFallback.ts)):
1. `role_definitions/{roleId}.status = 'archived'` is committed **first**, causing `hasPermission(perm)` in `firestore.rules` and `storage.rules` to revoke delegated permissions across **100% of members instantaneously** regardless of dataset size.
2. Assigned member documents (`where('customRoleId', '==', roleId)`) are then cleared in chunked `WriteBatch` batches of **400 operations**, avoiding Firestore's hard 500-write single-batch failure ceiling on larger societies.

---

## 6. Direct Firebase SDK Test Verification

Verified cleanly using isolated Firebase Emulators (`demo-sampriti-rules-test`):
- `npm run typecheck`: Passed (exit `0`).
- `npm run test:unit`: **20/20** tests passed in [businessLogic.test.ts](file:///d:/union/tests/unit/businessLogic.test.ts) (including `withWorkflowRuleIndex` / `buildWorkflowRuleIndex`).
- `firebase emulators:exec --only firestore,storage --project demo-sampriti-rules-test "npm run test:rules"`: **25/25** tests passed:
  - **17/17** in [firestore.rules.test.ts](file:///d:/union/tests/rules/firestore.rules.test.ts), including new describe block `9. Stage 2.4 Part A Prerequisites`:
    - Initial task creation rejected on tampered `workflowSnapshot`.
    - `submissionMeetsRequirements` (including `checklistAcknowledged` and `attachments`) enforced directly in rules.
    - Removed transitions (`submitted -> approved`) rejected directly in rules.
    - Reviewer role isolation (`Proofreading Lead` blocked from reviewing `Photography`; `secretary` blocked when restricted to `super_admin` + `photo_curator`).
    - Direct un-paired `task_reward` and un-paired `members/{uid}.stats.totalCredits` tampering rejected; concurrent `runTransaction` approvals race cleanly with exactly 1 winner and final `totalCredits == 25`.
    - Immediate privilege revocation upon `role_definitions/{id}.status = 'archived'`.
  - **8/8** in [storage.rules.test.ts](file:///d:/union/tests/rules/storage.rules.test.ts), including MIME allowlist and unassigned/orphan task upload blocking on `/task_submissions/{taskId}/{uid}/{fileName}`.

---

## 7. Operations Requiring a Trusted Backend (Spark-Plan Restrictions & Scope)

Under the **Firebase Spark Plan** (no deployed Cloud Functions and no Blaze billing), the following operations cannot be executed trustlessly as server cron jobs or privileged admin fan-outs and are therefore restricted/designed accordingly:
1. **Auth Custom Claims Minting:** Cannot run server-side `setCustomUserClaims`; neutralized completely by making active Firestore `members/{uid}` + `role_definitions/{id}` authoritative in `firestore.rules` and `storage.rules`.
2. **File Binary / Virus Inspection:** Beyond `contentType` and 5 MB / 15 MB size enforcement in `storage.rules`, deep magic-byte inspection requires a Cloud Function trigger on Storage finalization (Blaze).
3. **Unattended Scheduled Closures / Reminders:** Automatic time-based status transitions when `closesAt` passes or deadline push notifications run reactively via `request.time` rule guards (blocking late writes in Firestore Rules immediately) and client staff triggers rather than Cloud Scheduler crons.
4. **Stage 2.4 Anonymous Judging & Result Aggregation Implications:** To prevent Spark-plan anonymous judging identity leaks without server-side field stripping, Stage 2.4 **must isolate participant PII (`event_registrations`) from anonymous judging collections (`competition_entries`) at the database-rule collection boundary**, and enforce judge assignment (`assignedJudgeUids`), rubric criterion bounds (`<= maxMarks`), round status (`scoring_open`), and result publication immutability directly inside `firestore.rules`.
