import { describe, expect, it } from 'vitest';
import { assertLastActiveAdministratorRetained, evaluatePermission, policiesFromRoleGrants } from '../../packages/permission-core/src/index';

const context = {
  principal: { id: 'u1', roles: ['editor'], attributes: { department: 'journal' } },
  action: 'article.publish',
  resource: { type: 'article', id: 'a1', attributes: { status: 'approved', department: 'journal' } },
  attributes: { environment: 'test' },
};

describe('permission-core policy evaluation', () => {
  it('allows a matching RBAC policy', () => {
    const result = evaluatePermission([{ id: 'p1', effect: 'allow', roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'] }], context);
    expect(result.allowed).toBe(true);
    expect(result.reason).toBe('explicit_allow');
  });
  it('denies by default when no policy matches', () => {
    expect(evaluatePermission([], context).reason).toBe('no_matching_policy');
  });
  it('applies deny-overrides when allow and deny both match', () => {
    const policies = [
      { id: 'allow', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'] },
      { id: 'deny', effect: 'deny' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'] },
    ];
    expect(evaluatePermission(policies, context).reason).toBe('explicit_deny');
  });
  it('supports wildcard roles, actions and resource types', () => {
    const policy = { id: 'all', effect: 'allow' as const, roles: ['*'], actions: ['*'], resourceTypes: ['*'] };
    expect(evaluatePermission([policy], context).allowed).toBe(true);
  });
  it('supports resource attribute conditions', () => {
    const policy = { id: 'approved', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'resource.status', operator: 'equals' as const, value: 'approved' }] };
    expect(evaluatePermission([policy], context).allowed).toBe(true);
  });
  it('rejects a policy when an attribute condition fails', () => {
    const policy = { id: 'own-dept', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'principal.department', operator: 'equals' as const, value: 'surgery' }] };
    expect(evaluatePermission([policy], context).allowed).toBe(false);
  });
  it('does not treat a missing attribute as not-equal', () => {
    const policy = { id: 'missing', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'resource.owner', operator: 'not_equals' as const, value: 'u1' }] };
    expect(evaluatePermission([policy], context).allowed).toBe(false);
  });
  it('does not let an omitted equality value match a missing attribute', () => {
    const policy = { id: 'missing-equals', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'resource.owner', operator: 'equals' as const }] };
    expect(evaluatePermission([policy], context).allowed).toBe(false);
  });
  it('requires an explicit boolean for existence checks', () => {
    const policy = { id: 'invalid-exists', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'resource.owner', operator: 'exists' as const }] };
    expect(evaluatePermission([policy], context).allowed).toBe(false);
  });
  it('supports explicit absence checks', () => {
    const policy = { id: 'absent', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'resource.owner', operator: 'exists' as const, value: false }] };
    expect(evaluatePermission([policy], context).allowed).toBe(true);
  });
  it('does not resolve nested paths from flat attribute bags', () => {
    const policy = { id: 'nested', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'resource.owner.id', operator: 'equals' as const, value: 'u1' }] };
    expect(evaluatePermission([policy], context).allowed).toBe(false);
  });
  it('does not treat inherited object properties as attributes', () => {
    const policy = { id: 'prototype', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'resource.toString', operator: 'exists' as const, value: true }] };
    expect(evaluatePermission([policy], context).allowed).toBe(false);
  });
  it('supports membership conditions', () => {
    const policy = { id: 'env', effect: 'allow' as const, roles: ['editor'], actions: ['article.publish'], resourceTypes: ['article'], conditions: [{ path: 'context.environment', operator: 'in' as const, value: ['test', 'staging'] }] };
    expect(evaluatePermission([policy], context).allowed).toBe(true);
  });
  it('converts role grants into policies', () => {
    const policies = policiesFromRoleGrants({ editor: ['article.read', 'article.publish'] }, ['article']);
    expect(policies).toHaveLength(2);
    expect(evaluatePermission(policies, context).allowed).toBe(true);
  });
});

describe('last active administrator invariant', () => {
  it('prevents demoting the last active administrator', () => {
    expect(() => assertLastActiveAdministratorRetained({
      current: { role: 'admin', status: 'active' },
      next: { role: 'member', status: 'active' },
      activeAdministratorCount: 1,
    })).toThrow(/last active administrator/);
  });
  it('allows demotion when another active administrator exists', () => {
    expect(() => assertLastActiveAdministratorRetained({
      current: { role: 'admin', status: 'active' },
      next: { role: 'member', status: 'active' },
      activeAdministratorCount: 2,
    })).not.toThrow();
  });
  it('does not block changes that retain administrator status', () => {
    expect(() => assertLastActiveAdministratorRetained({
      current: { role: 'admin', status: 'active' },
      next: { role: 'admin', status: 'active' },
      activeAdministratorCount: 1,
    })).not.toThrow();
  });
});
