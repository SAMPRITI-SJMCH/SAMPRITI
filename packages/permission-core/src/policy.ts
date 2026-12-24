/** Framework-agnostic permission primitives. No identity provider or persistence assumptions. */
export type AttributeValue = string | number | boolean | null;
export type AttributeBag = Readonly<Record<string, AttributeValue>>;

export interface PermissionPrincipal {
  id: string;
  roles: readonly string[];
  attributes?: AttributeBag;
}

export interface PermissionResource {
  type: string;
  id?: string;
  attributes?: AttributeBag;
}

export type AttributeOperator = 'equals' | 'not_equals' | 'in' | 'exists';

export interface AttributeCondition {
  /** Flat attribute lookup: principal.foo, resource.foo, or context.foo. */
  path: string;
  operator: AttributeOperator;
  /** exists requires a boolean; in requires an array; comparisons require a scalar. */
  value?: AttributeValue | readonly AttributeValue[];
}

export interface PermissionPolicy {
  id: string;
  effect: 'allow' | 'deny';
  /** Exact match or '*' wildcard. */
  roles: readonly string[];
  actions: readonly string[];
  resourceTypes: readonly string[];
  conditions?: readonly AttributeCondition[];
  /** Optional explanatory metadata; never used by the evaluator. */
  description?: string;
}

export interface PermissionContext {
  principal: PermissionPrincipal;
  action: string;
  resource: PermissionResource;
  attributes?: AttributeBag;
}

export interface PermissionDecision {
  allowed: boolean;
  reason: 'explicit_deny' | 'explicit_allow' | 'no_matching_policy';
  matchedPolicyIds: readonly string[];
}

function resolvePath(path: string, context: PermissionContext): AttributeValue | undefined {
  const parts = path.split('.');
  if (parts.length !== 2 || !parts[1]) return undefined;
  const [namespace, key] = parts;
  const bag = namespace === 'principal' ? context.principal.attributes
    : namespace === 'resource' ? context.resource.attributes
      : namespace === 'context' ? context.attributes : undefined;
  // Attribute bags are data, not prototypes: inherited properties must never satisfy ABAC conditions.
  if (!bag || !Object.hasOwn(bag, key)) return undefined;
  return bag[key];
  return undefined;
}

function conditionMatches(condition: AttributeCondition, context: PermissionContext): boolean {
  const actual = resolvePath(condition.path, context);
  switch (condition.operator) {
    case 'exists':
      if (condition.value !== true && condition.value !== false) return false;
      return condition.value ? actual !== undefined : actual === undefined;
    case 'equals':
      return actual !== undefined && condition.value !== undefined
        && !Array.isArray(condition.value) && actual === condition.value;
    case 'not_equals':
      // Missing attributes never satisfy a comparison; use `exists` to test absence.
      return actual !== undefined && condition.value !== undefined
        && !Array.isArray(condition.value) && actual !== condition.value;
    case 'in':
      return actual !== undefined && Array.isArray(condition.value)
        && condition.value.includes(actual);
    default:
      return false;
  }
}

function matches(policy: PermissionPolicy, context: PermissionContext): boolean {
  const roleMatch = policy.roles.includes('*') || policy.roles.some((role) => context.principal.roles.includes(role));
  return roleMatch
    && (policy.actions.includes('*') || policy.actions.includes(context.action))
    && (policy.resourceTypes.includes('*') || policy.resourceTypes.includes(context.resource.type))
    && (policy.conditions ?? []).every((condition) => conditionMatches(condition, context));
}

/** Deny-overrides evaluation: any matching deny wins over every matching allow. */
export function evaluatePermission(
  policies: readonly PermissionPolicy[],
  context: PermissionContext,
): PermissionDecision {
  const matched = policies.filter((policy) => matches(policy, context));
  const denied = matched.filter((policy) => policy.effect === 'deny');
  if (denied.length) {
    return { allowed: false, reason: 'explicit_deny', matchedPolicyIds: denied.map((policy) => policy.id) };
  }
  const allowed = matched.filter((policy) => policy.effect === 'allow');
  if (allowed.length) {
    return { allowed: true, reason: 'explicit_allow', matchedPolicyIds: allowed.map((policy) => policy.id) };
  }
  return { allowed: false, reason: 'no_matching_policy', matchedPolicyIds: [] };
}

/** Convert role-to-permission grants into generic allow policies. */
export function policiesFromRoleGrants(
  grants: Readonly<Record<string, readonly string[]>>,
  resourceTypes: readonly string[] = ['*'],
): PermissionPolicy[] {
  return Object.entries(grants).flatMap(([role, actions]) => actions.map((action) => ({
    id: `role:${role}:${action}`,
    effect: 'allow' as const,
    roles: [role],
    actions: [action],
    resourceTypes,
  })));
}
