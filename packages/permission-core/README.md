# @sampriti/permission-core

Framework-agnostic RBAC + attribute-based permission evaluation primitives.

## Status

Experimental, unpublished, and not yet integrated into the SAMPRITI application. The API may change before a stable release. This package is not a complete authentication or authorisation system and must not replace server-side enforcement.

## Capabilities

- Role-based grants and policy evaluation.
- Resource/action matching with explicit wildcard support.
- Attribute conditions over principal, resource, and request context.
- Deny-overrides semantics and default deny.
- Last-active-administrator invariant.

## Example

```ts
import { evaluatePermission } from '@sampriti/permission-core';

const decision = evaluatePermission(policies, {
  principal: { id: 'user-1', roles: ['editor'] },
  action: 'article.publish',
  resource: { type: 'article', id: 'article-1', attributes: { status: 'approved' } },
});

if (!decision.allowed) throw new Error('Not authorised');
```

## Security boundary

This library evaluates supplied policy data. It does not authenticate principals, validate the provenance of attributes, persist policy changes, or enforce access at a database/API boundary. Callers must obtain trusted attributes and enforce decisions server-side. Never trust client-supplied role or resource attributes.

## Development

The package has no runtime dependencies. Tests are currently executed by the repository's Vitest configuration. The package is not published to npm.
