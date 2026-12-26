# SAMPRITI release runbook

## Release governance

Production deployment is a separately authorized operation. This repository does not grant permission to change live institutional systems. Obtain approval for the exact reviewed commit, deployment scope, operator and release window before proceeding.

## Pre-release checks

1. Confirm the approved source commit and review its changes.
2. Verify the current hosting, authentication, database and security-rule state through authorized institutional channels.
3. Confirm a tested backup and recovery procedure appropriate to the proposed change.
4. Validate the candidate build and security rules in isolated environments using synthetic data.
5. Confirm the rollback procedure and responsible operators.
6. Keep production credentials and operator-specific configuration outside Git.

## Deployment controls

Use an authorized deployment identity and explicit service scope. Do not use broad or force deployment options to bypass failed checks. Keep application, rules, indexes and storage-service changes separately reviewable.

## Post-release verification

Verify the public application routes, authentication, role-based access, representative approved workflows, file access boundaries and audit behavior. Record results in restricted operational records rather than committing live account or resource identifiers.

## Submission storage

Keep file uploads disabled until an approved staging rehearsal and release-window validation have passed. Enable a limited pilot only through the application's authorized administrative workflow. Confirm owner and reviewer access, retention, recovery and rollback before widening access.

## Security

Never commit production environment files, credentials, OAuth secrets, encryption keys, database identifiers, private exports or member records. Use synthetic data for repository tests.
