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
  it('rejects empty or whitespace-only workflow states', () => {
    expect(validateWorkflowDefinition({
      initialState: 'draft', states: ['draft', '  '], transitions: [],
    })).toContain('Workflow states must be non-empty.');
  });
  it('rejects empty role allow-lists and duplicate state/action transitions', () => {
    expect(validateWorkflowDefinition({ initialState: 'draft', states: ['draft'], transitions: [
      { from: 'draft', to: 'draft', action: 'go', roles: [] },
      { from: 'draft', to: 'draft', action: 'go' },
    ] })).toHaveLength(2);
  });
  it('fails closed when evaluating an invalid definition', () => {
    expect(evaluateWorkflowTransition(
      { initialState: 'draft', states: ['draft'], transitions: [{ from: 'draft', to: 'draft', action: 'go', roles: [] }] },
      { currentState: 'draft', action: 'go', actor: { id: 'u1', roles: [] } },
    )).toEqual({ allowed: false, reason: 'invalid_definition' });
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
  it('rejects non-finite numeric values', () => {
    expect(validateForm({ age: Number.NaN }, { age: { minimum: 0 } }).errors.age).toContain('The value must be a finite number.');
    expect(validateForm({ age: Number.POSITIVE_INFINITY }, { age: { maximum: 100 } }).valid).toBe(false);
  });
  it('rejects invalid rule configurations', () => {
    expect(validateForm({ age: 5 }, { age: { minimum: 10, maximum: 2 } }).errors.age).toContain('The minimum value exceeds the maximum value.');
    expect(validateForm({ name: 'x' }, { name: { minLength: -1 } }).valid).toBe(false);
  });
  it('does not treat inherited properties as submitted form values', () => {
    const result = validateForm({}, { toString: { required: true } });
    expect(result.valid).toBe(false);
    expect(result.errors.toString).toContain('This field is required.');
  });
  it('safely reports errors for special object property names', () => {
    const rules = JSON.parse('{"__proto__":{"required":true}}');
    const result = validateForm({}, rules);
    expect(result.valid).toBe(false);
    expect(result.errors['__proto__']).toContain('This field is required.');
  });
  it('reports malformed regular expressions instead of throwing', () => {
    expect(validateForm({ value: 'x' }, { value: { pattern: '[' } }).errors.value).toContain('The field has an invalid validation pattern.');
  });
});
