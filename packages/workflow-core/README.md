# @sampriti/workflow-core

Framework-agnostic workflow definition validation and deterministic state-transition evaluation.

## Status

Experimental, private and unpublished. This package is not an authorization system, workflow engine, persistence adapter or audit log.

## Guarantees and boundaries

- Evaluates explicit transitions from a declared current state and action.
- Omitted role allow-lists mean no role restriction; an explicitly empty allow-list is invalid.
- Rejects invalid definitions, unknown states and absent transitions by default.
- Duplicate transitions for the same source state and action are invalid to prevent ambiguous evaluation.
- Has no React, Firebase, database, network or runtime dependencies.
- Does not authenticate actors, establish role provenance, persist transitions, execute side effects or provide concurrency control. Callers must enforce authorization and persist state atomically on a trusted server.
- Validate definitions before use; the evaluator also fails closed for invalid definitions.

## Example

```ts
const decision = evaluateWorkflowTransition(definition, {
  currentState: 'submitted',
  action: 'approve',
  actor: { id: 'reviewer-1', roles: ['reviewer'] },
});
if (decision.allowed) {
  // Persist decision.to with a server-side transaction and audit record.
}
```
