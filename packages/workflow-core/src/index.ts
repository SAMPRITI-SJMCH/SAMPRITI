export type WorkflowState = string;
export type WorkflowActor = Readonly<{ id: string; roles: readonly string[] }>;

export interface WorkflowTransition {
  from: WorkflowState;
  to: WorkflowState;
  action: string;
  /** Omitted means no role restriction; an empty list is invalid. */
  roles?: readonly string[];
}

export interface WorkflowDefinition {
  initialState: WorkflowState;
  states: readonly WorkflowState[];
  transitions: readonly WorkflowTransition[];
}

export interface WorkflowTransitionRequest {
  currentState: WorkflowState;
  action: string;
  actor: WorkflowActor;
}

export type WorkflowTransitionDecision =
  | { allowed: true; from: WorkflowState; to: WorkflowState; action: string }
  | { allowed: false; reason: 'invalid_definition' | 'unknown_state' | 'no_transition' | 'role_not_permitted' };

export function validateWorkflowDefinition(definition: WorkflowDefinition): readonly string[] {
  const errors: string[] = [];
  const states = new Set(definition.states);
  if (states.size !== definition.states.length) errors.push('Workflow states must be unique.');
  if (definition.states.some((state) => !state.trim())) errors.push('Workflow states must be non-empty.');
  if (!states.has(definition.initialState)) errors.push('Initial state must be declared.');
  const transitionKeys = new Set<string>();
  for (const transition of definition.transitions) {
    if (!states.has(transition.from)) errors.push(`Transition source is undeclared: ${transition.from}`);
    if (!states.has(transition.to)) errors.push(`Transition destination is undeclared: ${transition.to}`);
    if (!transition.action.trim()) errors.push('Transition actions must be non-empty.');
    const key = JSON.stringify([transition.from, transition.action]);
    if (transitionKeys.has(key)) errors.push(`Duplicate transition for state/action: ${transition.from}/${transition.action}`);
    transitionKeys.add(key);
    if (transition.roles !== undefined && (transition.roles.length === 0 || transition.roles.some((role) => !role.trim()))) {
      errors.push('Explicit role allow-lists must contain at least one non-empty role.');
    }
  }
  return errors;
}

/** Pure transition evaluator. It does not authenticate actors or persist state. */
export function evaluateWorkflowTransition(
  definition: WorkflowDefinition,
  request: WorkflowTransitionRequest,
): WorkflowTransitionDecision {
  if (validateWorkflowDefinition(definition).length) return { allowed: false, reason: 'invalid_definition' };
  if (!definition.states.includes(request.currentState)) return { allowed: false, reason: 'unknown_state' };
  const transition = definition.transitions.find(
    (candidate) => candidate.from === request.currentState && candidate.action === request.action,
  );
  if (!transition) return { allowed: false, reason: 'no_transition' };
  if (transition.roles !== undefined && !transition.roles.some((role) => request.actor.roles.includes(role))) {
    return { allowed: false, reason: 'role_not_permitted' };
  }
  return { allowed: true, from: transition.from, to: transition.to, action: transition.action };
}
