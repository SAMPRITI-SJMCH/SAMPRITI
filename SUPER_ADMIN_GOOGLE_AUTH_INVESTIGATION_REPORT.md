# Authentication and administrator sign-in investigation

## Scope

This report summarizes an authentication-flow investigation and the resulting code-level improvements. It excludes production administrator identities, account identifiers, private project configuration and local workstation paths.

## Findings

The investigation examined the relationship between Firebase Authentication identity, membership records, verified email claims, bootstrap custody and the isolated emulator environment.

The portal's authorization model requires a matching membership record for the authenticated identity. A previously claimed bootstrap record cannot be reclaimed by another account. Emulator identities are separate from production identities and must be treated as synthetic test accounts.

## Engineering changes

- Refresh authentication identity claims before synchronizing the member profile.
- Clarify the isolated emulator demonstration flow.
- Show the appropriate email-verification controls when an invited test identity is awaiting verification.
- Preserve invite-only enrollment and bootstrap-custody protections.

## Verification

Use isolated Firebase emulators and synthetic accounts to validate sign-in, pending approval, role assignment and authorization behavior. Do not test with live institutional identities or production records.

## Production prerequisites

Any production identity or custody change must be performed by an authorized custodian through the institution's approved process. This repository does not publish the identities or operational evidence required for that process.
