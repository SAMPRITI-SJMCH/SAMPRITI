# @sampriti/form-core

Framework-agnostic declarative validation for scalar form values.

## Status

Experimental, private and unpublished. This package provides validation primitives only; it does not render forms, sanitize HTML, authorize submissions, or replace server-side validation.

## Supported rules

- Required values, string length and regular-expression format.
- Numeric minimum and maximum.
- Explicit allowed-value lists.

Validation is deterministic and side-effect free. Unknown fields are ignored; callers should define the accepted field schema and reject unexpected input at their API boundary. Never treat client-side validation as a security boundary.
