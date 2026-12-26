# Reusable Core — Application Integration Map

The three private packages and initial [permission parity tests](../../tests/unit/permissionCoreParity.test.ts) landed in [PR #33](https://github.com/SAMPRITI-SJMCH/SAMPRITI/pull/33). The application continues to enforce its existing policies. This map describes potential integration points.

## Executive summary

SAMPRITI already has substantial domain-specific permission, workflow, and form logic. The extracted packages are useful as framework-agnostic primitives, but none is a drop-in replacement for the existing application engines.

Recommended adoption order:

1. Keep current authorization enforcement unchanged. Define a parity contract between the existing permission catalogue and Permission Core before considering any call-site migration.
2. Evaluate Workflow Core first as a pure transition primitive only after preserving SAMPRITI's stage graph, reviewer scoping, role/custom-role checks, self-approval rule, required notes, credit triggers, and transactional persistence.
3. Treat Form Core as a possible scalar-field validation primitive only. Keep SAMPRITI's schema validation and special field handling until the package can represent the full existing form contract.

No application call sites should be migrated merely to demonstrate package usage.

## 1. Permission architecture

### Existing application sources

| Location | Current responsibility | Integration implication |
|---|---|---|
| `src/config/permissionCatalog.ts` | Declares the permission catalogue, built-in role grants, custom-role preview and effective permission resolution. | This is the authoritative client-side permission vocabulary and grant model to map against. |
| `src/contexts/PortalDataContext.tsx` | Resolves the active member's permissions and exposes `hasPermission` to the UI; derives scoped read/manage capabilities. | UI gating consumes a resolved permission map, not a generic policy evaluator directly. |
| `src/App.tsx` and page route guards | Protect routes such as certificates, review inbox and Admin Studio. | These are presentation/access gates only; they must not become the security boundary. |
| `functions/src/authority.ts` | Resolves an active member role from the Firestore member profile. | Server authority is based on active database profile state, not token role claims. |
| `functions/src/helpers.ts` | `requireAuthenticatedCaller` authenticates the caller, reads the member document, checks active role and optional allowed-role list. | This trusted server-side check must remain in place unless a reviewed replacement preserves the same provenance and failure behaviour. |
| `firestore.rules` / `storage.rules` | Enforce data and file access at the Firebase boundary. | Permission Core must never replace or weaken these rules. |

### What Permission Core can contribute

The package can provide deterministic, framework-independent evaluation of explicit resource/action policies, attribute conditions, deny-overrides and default-deny behaviour. It may be useful for a future shared policy layer, policy simulation, or parity testing.

### Required compatibility work before adoption

- Map each existing `PermissionKey` and built-in role grant to an explicit policy representation.
- Preserve current custom-role semantics: active custom grants augment the built-in role map; they do not silently revoke built-in grants in the current resolver.
- Preserve the special Super Admin handling and inactive-member default-deny behaviour.
- Establish trusted provenance for principal, resource and context attributes. Never accept role or security attributes from client form input.
- Keep Firestore/Storage rules and trusted callable checks authoritative. A client-side decision is not authorization.
- Test parity across every catalogue permission, each built-in role, inactive members, missing members, active/inactive custom roles and custom-role grants.
- Define policy versioning and an explicit migration/rollback path before any production call-site switch.

**Recommendation:** Do not replace `resolveEffectivePermissions` or `requireAuthenticatedCaller` in the first integration pass. Extend the existing cross-package parity tests and document which decisions are UI hints versus server-enforced authorization.

## 2. Workflow architecture

### Existing application sources

| Location | Current responsibility | Integration implication |
|---|---|---|
| `src/config/defaultWorkflows.ts` | Validates the stage graph, maps stage kinds to task statuses, builds rule indexes, normalizes templates and resolves stage progression. | This is richer than a simple state/action transition table. |
| `canUserReviewStage` in `src/config/defaultWorkflows.ts` | Enforces task-specific reviewer assignment, review permission, reviewer tiers/custom roles and self-approval restrictions. | These domain checks must remain explicit and covered by tests. |
| `src/pages/TasksPage.tsx` and review flows | Drive task operations and user-facing review actions. | UI actions must continue to call trusted persistence paths. |
| `functions/src/index.ts` | Hosts callable backend operations and trusted Firestore writes. | State changes that affect authority, credits or audit history need trusted server-side enforcement and atomic persistence. |

### What Workflow Core can contribute

The package is a pure definition validator and evaluator for a declared state/action transition. It can serve as a small deterministic primitive beneath a domain adapter.

### Domain semantics that must not be lost

- Stage graph validation: exactly one start stage, approved completion, reachability, terminal stages, no dead ends and revision resubmission paths.
- Mapping between stage kinds and SAMPRITI task statuses.
- Reviewer assignment to a specific task, reviewer tiers and custom reviewer roles.
- Review permission checks and Super Admin exception.
- Self-approval policy.
- Required decision notes and workflow-specific credit-award triggers.
- Atomic server-side state writes, credit ledger updates and audit logging.

**Recommendation:** If adopted, introduce a SAMPRITI workflow adapter that translates a validated stage transition into the generic package request, then applies SAMPRITI-specific authorization and side-effect rules. Do not route production transitions through the generic evaluator alone. Add equivalence tests against existing workflow fixtures before migration.

## 3. Form architecture

### Existing application source

`src/config/formEngine.ts` currently owns:

- Form schema validation, including title, retention period, field identifiers, labels, choice options and numeric range consistency.
- Submission validation for required fields, uploads, consent, checkbox selections, email, phone, numeric bounds and text lengths.
- CSV response export, including spreadsheet formula-injection neutralization.
- Starter form templates for registration, submission and feedback use cases.

### What Form Core can contribute

The extracted package currently covers scalar required, string length, regular-expression, numeric-bound and allowed-value checks. It rejects non-finite numbers and malformed rule configurations.

### Compatibility gaps

The current SAMPRITI form engine has field-specific semantics not represented by the generic package's current scalar rule model:

- File upload presence and attachment references.
- Explicit consent requiring the boolean value `true`.
- Checkbox array selection.
- Email and phone validation.
- Field types and section-heading exclusion.
- Schema-level retention and choice-option validation.
- SAMPRITI-specific error messages and response/export behaviour.

**Recommendation:** Keep `validateFormSchema` and `validateFormSubmission` intact for now. A later adapter may delegate only compatible scalar checks to Form Core while retaining upload, consent, checkbox and schema rules locally. Do not change CSV export as part of validator extraction.

## 4. Suggested staged implementation

| Stage | Work | Exit condition |
|---|---|---|
| A — Package foundation | Keep all three packages private and independently tested. | Package builds and security/regression suites pass. |
| B — Parity harness | Extend tests comparing Permission Core outputs with current permission resolver for explicitly mapped cases. | No unexplained permission differences; security boundary documented. |
| C — Workflow adapter prototype | Build a non-production adapter and fixture tests; no live workflow call sites. | Existing domain invariants are preserved and all fixtures pass. |
| D — Form adapter prototype | Delegate only compatible scalar validations in tests; retain specialized field handling. | Same accepted/rejected submissions and field-level errors for covered cases. |
| E — Controlled application migration | Propose one narrow call-site migration in a separate PR with rollback instructions. | CI, rules tests and browser acceptance pass on the exact candidate; owner approves integration. |

## 5. Non-negotiable boundaries

- No package publication or repository visibility change.
- No production deployment or production data access.
- No weakening of Firestore or Storage rules.
- No replacement of trusted server-side authentication, authorization, transactions, audit logging or credit-ledger writes with client-side package evaluation.
- No merging of PRs #14–#17 without explicit owner approval.
- Institutional copyright ownership and permission remain release gates.

## 6. Source files inspected

- `src/config/permissionCatalog.ts`
- `src/contexts/PortalDataContext.tsx`
- `src/App.tsx`
- `functions/src/authority.ts`
- `functions/src/helpers.ts`
- `src/config/defaultWorkflows.ts`
- `src/pages/TasksPage.tsx`
- `src/pages/MeetingsPage.tsx`
- `src/pages/EventsPage.tsx`
- `src/config/formEngine.ts`
- `functions/src/index.ts`

This is a static source review of the default branch, not a runtime security audit or proof of deployed Firebase configuration.
