export type WorkflowState = string;
export type WorkflowActor = Readonly<{ id: string; roles: readonly string[] }>;

export interface WorkflowTransition {
  from: WorkflowState;
  to: WorkflowState;
  action: string;
  /** Optional role allow-list. Empty or omitted means any authenticated actor. */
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
  | { allowed: false; reason: 'unknown_state' | 'no_transition' | 'role_not_permitted' };

export function validateWorkflowDefinition(definition: WorkflowDefinition): readonly string[] {
  const errors: string[] = [];
  const states = new Set(definition.states);
  if (states.size !== definition.states.length) errors.push('Workflow states must be unique.');
  if (!states.has(definition.initialState)) errors.push('Initial state must be declared.');
  for (const transition of definition.transitions) {
    if (!states.has(transition.from)) errors.push(`Transition source is undeclared: ${transition.from}`);
    if (!states.has(transition.to)) errors.push(`Transition destination is undeclared: ${transition.to}`);
    if (!transition.action.trim()) errors.push('Transition actions must be non-empty.');
  }
  return errors;
}

/** Pure transition evaluator. It does not authenticate actors or persist state. */
export function evaluateWorkflowTransition(
  definition: WorkflowDefinition,
  request: WorkflowTransitionRequest,
): WorkflowTransitionDecision {
  if (!definition.states.includes(request.currentState)) return { allowed: false, reason: 'unknown_state' };
  const candidates = definition.transitions.filter(
    (transition) => transition.from === request.currentState && transition.action === request.action,
  );
  if (!candidates.length) return { allowed: false, reason: 'no_transition' };
  const permitted = candidates.find(
    (transition) => !transition.roles?.length || transition.roles.some((role) => request.actor.roles.includes(role)),
  );
  if (!permitted) return { allowed: false, reason: 'role_not_permitted' };
  return { allowed: true, from: permitted.from, to: permitted.to, action: permitted.action };
}
