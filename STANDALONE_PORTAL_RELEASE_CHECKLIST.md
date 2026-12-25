# Standalone portal release checklist

## Governance

- [ ] Obtain approval for the exact reviewed commit and release scope.
- [ ] Identify authorized release operators and the institutional custodian.
- [ ] Confirm the approved release window and rollback owner.

## Build and configuration

- [ ] Build from a clean checkout of the approved commit.
- [ ] Verify environment separation for development, staging and production.
- [ ] Keep production credentials and operator-specific configuration outside Git.
- [ ] Confirm the intended hosting and authentication configuration through authorized consoles.

## Security and data integrity

- [ ] Run unit, integration and security-rule tests.
- [ ] Verify invite-only enrollment and role-based access.
- [ ] Confirm private member data and document access boundaries.
- [ ] Confirm backup and recovery coverage with synthetic rehearsal evidence.
- [ ] Verify no production exports, credentials, private records or personal identifiers are included in the release artifact.

## Deployment

- [ ] Deploy only the approved service scope.
- [ ] Verify application routes and authentication.
- [ ] Verify representative authorized workflows.
- [ ] Confirm audit behavior and operational monitoring.
- [ ] Confirm rollback readiness before enabling optional capabilities.

## Submission storage

- [ ] Keep uploads disabled until approved staging checks pass.
- [ ] Verify owner and reviewer access with synthetic test accounts.
- [ ] Confirm retention, recovery and rollback procedures.
- [ ] Enable only an explicitly approved limited pilot.

## Publication boundary

This checklist intentionally excludes live resource identifiers, account identities, DNS details, administrator UIDs, private operational evidence and local environment values. Store those in restricted institutional records.
