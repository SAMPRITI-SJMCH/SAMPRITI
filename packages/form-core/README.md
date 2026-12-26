# @sampriti/form-core

Framework-agnostic declarative validation for scalar form values.

## Status

Experimental, private and unpublished. This package provides validation primitives only; it does not render forms, sanitize HTML, authorize submissions, or replace server-side validation.

## Supported rules

- Required values, string length and regular-expression format.
- Numeric minimum and maximum; non-finite numeric values are rejected.
- Explicit allowed-value lists.
- Invalid rule configurations (negative/non-finite bounds or inverted ranges) are reported as validation errors.

Validation is deterministic and side-effect free. Unknown fields are ignored; callers should define the accepted field schema and reject unexpected input at their API boundary. Never treat client-side validation as a security boundary. Avoid untrusted or computationally expensive regular-expression patterns.
