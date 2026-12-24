import { describe, expect, it } from 'vitest';
import { evaluateWorkflowTransition, validateWorkflowDefinition } from '../../packages/workflow-core/src/index.js';
import { validateForm } from '../../packages/form-core/src/index.js';

describe('workflow-core', () => {
  const definition = {
    initialState: 'draft',
    states: ['draft', 'submitted', 'approved'],
    transitions: [
      { from: 'draft', to: 'submitted', action: 'submit' },
      { from: 'submitted', to: 'approved', action: 'approve', roles: ['reviewer'] },
    ],
  } as const;

  it('validates a well-formed workflow', () => expect(validateWorkflowDefinition(definition)).toEqual([]));
  it('rejects undeclared states and empty actions', () => {
    expect(validateWorkflowDefinition({ initialState: 'draft', states: ['draft'], transitions: [{ from: 'draft', to: 'x', action: ' ' }] })).toHaveLength(2);
  });
  it('evaluates a permitted transition', () => {
    expect(evaluateWorkflowTransition(definition, { currentState: 'submitted', action: 'approve', actor: { id: 'r1', roles: ['reviewer'] } })).toEqual({ allowed: true, from: 'submitted', to: 'approved', action: 'approve' });
  });
  it('denies an actor without the required role', () => {
    expect(evaluateWorkflowTransition(definition, { currentState: 'submitted', action: 'approve', actor: { id: 'u1', roles: ['member'] } })).toEqual({ allowed: false, reason: 'role_not_permitted' });
  });
  it('denies unknown states and missing transitions', () => {
    expect(evaluateWorkflowTransition(definition, { currentState: 'unknown', action: 'approve', actor: { id: 'u1', roles: [] } }).reason).toBe('unknown_state');
    expect(evaluateWorkflowTransition(definition, { currentState: 'draft', action: 'approve', actor: { id: 'u1', roles: [] } }).reason).toBe('no_transition');
  });
});

describe('form-core', () => {
  it('validates required, length, format and numeric bounds', () => {
    const result = validateForm({ name: '', email: 'bad', age: 12 }, {
      name: { required: true }, email: { pattern: '^.+@.+\\\\..+$' }, age: { minimum: 18 },
    });
    expect(result.valid).toBe(false);
    expect(result.errors.name).toContain('This field is required.');
    expect(result.errors.email).toContain('The field format is invalid.');
    expect(result.errors.age).toContain('Must be at least 18.');
  });
  it('accepts values satisfying all rules', () => {
    expect(validateForm({ name: 'Aaliya', age: 21, status: 'active' }, {
      name: { required: true, minLength: 3, maxLength: 20 }, age: { minimum: 18, maximum: 100 }, status: { oneOf: ['active', 'inactive'] },
    }).valid).toBe(true);
  });
  it('reports malformed regular expressions instead of throwing', () => {
    expect(validateForm({ value: 'x' }, { value: { pattern: '[' } }).errors.value).toContain('The field has an invalid validation pattern.');
  });
});
