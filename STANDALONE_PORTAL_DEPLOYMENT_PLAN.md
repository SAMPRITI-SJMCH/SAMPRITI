# Standalone portal deployment plan

## Objective

Deploy the SAMPRITI portal as a separately managed application while preserving the existing institutional website and its independent hosting configuration.

## Design considerations

- Keep the portal's hosting and authentication configuration independently managed.
- Preserve existing website DNS and hosting records.
- Use explicit environment configuration for local, staging and production builds.
- Keep production credentials and account-specific settings outside the repository.
- Validate authentication, routing, authorization and recovery before release.

## Governance and release controls

Production initialization, rules deployment, hosting changes, DNS updates, billing changes and IAM changes require separate authorization from the responsible institutional custodians.

## Pre-release checklist

1. Review the exact source commit and deployment artifact.
2. Confirm the intended hosting target and domain ownership through authorized consoles.
3. Validate the candidate with isolated synthetic data.
4. Confirm backup, recovery, rollback and operator handover procedures.
5. Verify authentication and role-based access in an approved release window.
6. Record operational evidence in restricted institutional storage.

## Publication boundary

This public document deliberately omits live cloud project identifiers, project numbers, administrator UIDs, DNS records, resource IDs, account ownership details and local environment values.
