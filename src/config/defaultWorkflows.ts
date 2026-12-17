import type {
  TaskWorkflowStatus,
  UserRole,
  WorkflowRuleIndex,
  WorkflowStageConfig,
  WorkflowStageKind,
  WorkflowTemplate,
  WorkflowTemplateDefinition,
  WorkflowTransitionConfig,
} from '@/types/domain';

export function mapWorkflowKindToTaskStatus(kind: WorkflowStageKind): TaskWorkflowStatus {
  switch (kind) {
    case 'start':
      return 'assigned';
    case 'work':
      return 'in_progress';
    case 'submission':
      return 'submitted';
    case 'review':
      return 'under_review';
    case 'revision':
      return 'revision_required';
    case 'approved':
      return 'approved';
    case 'rejected':
      return 'rejected';
  }
}

export interface WorkflowValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateWorkflowDefinition(def: WorkflowTemplateDefinition): WorkflowValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!def.name || !def.name.trim()) {
    errors.push('Workflow template name is required.');
  }
  if (!def.category || !def.category.trim()) {
    errors.push('Activity category is required.');
  }
  if (!Array.isArray(def.stages) || def.stages.length < 3) {
    errors.push('A workflow must contain at least a start stage, submission/review path, and completion stage.');
    return { valid: false, errors, warnings };
  }

  const stageMap = new Map<string, WorkflowStageConfig>();
  for (const st of def.stages) {
    if (!st.id || !/^[a-z0-9_]+$/.test(st.id)) {
      errors.push(`Stage "${st.label || st.id}" needs an alphanumeric underscore ID.`);
    }
    if (!st.label || !st.label.trim()) {
      errors.push(`Stage "${st.id}" is missing a human-readable label.`);
    }
    if (stageMap.has(st.id)) {
      errors.push(`Duplicate stage ID "${st.id}".`);
    }
    stageMap.set(st.id, st);
  }

  const startStages = def.stages.filter((s) => s.kind === 'start');
  if (startStages.length !== 1) {
    errors.push('Exactly one starting stage (kind: Start) is required.');
  }

  const approvedStages = def.stages.filter((s) => s.kind === 'approved');
  if (approvedStages.length === 0) {
    errors.push('At least one Approved completion stage is required.');
  }

  const creditTriggers = def.stages.filter((s) => s.awardCreditsOnEnter);
  if (creditTriggers.some((s) => s.kind !== 'approved')) {
    errors.push('Credits may only trigger when entering an Approved completion stage.');
  }
  if (def.creditRule.trigger === 'on_final_approval' && creditTriggers.length === 0) {
    warnings.push('Credit trigger is active, so mark at least one Approved stage to award credits.');
  }

  const outgoing = new Map<string, WorkflowTransitionConfig[]>();
  for (const s of def.stages) outgoing.set(s.id, []);

  for (const tr of def.transitions || []) {
    if (!stageMap.has(tr.fromStageId)) {
      errors.push(`Transition "${tr.label}" references unknown source stage "${tr.fromStageId}".`);
      continue;
    }
    if (!stageMap.has(tr.toStageId)) {
      errors.push(`Transition "${tr.label}" references unknown target stage "${tr.toStageId}".`);
      continue;
    }
    if (tr.fromStageId === tr.toStageId) {
      errors.push(`Transition "${tr.label}" cannot loop directly onto the exact same stage.`);
    }
    outgoing.get(tr.fromStageId)!.push(tr);
  }

  if (startStages.length === 1) {
    const visited = new Set<string>([startStages[0].id]);
    const queue = [startStages[0].id];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const tr of outgoing.get(cur) || []) {
        if (!visited.has(tr.toStageId)) {
          visited.add(tr.toStageId);
          queue.push(tr.toStageId);
        }
      }
    }

    for (const st of def.stages) {
      if (!visited.has(st.id)) {
        errors.push(`Stage "${st.label}" is unreachable from the starting stage.`);
      }
      const outs = outgoing.get(st.id) || [];
      const isTerminal = st.kind === 'approved' || st.kind === 'rejected';
      if (!isTerminal && outs.length === 0) {
        errors.push(`Stage "${st.label}" is a dead end with no outgoing transition.`);
      }
      if (isTerminal && outs.length > 0) {
        errors.push(`Final stage "${st.label}" must be terminal (cannot have outgoing transitions).`);
      }
      if (st.kind === 'revision') {
        const returnsToWorkOrSub = outs.some((tr) => {
          const target = stageMap.get(tr.toStageId);
          return target && (target.kind === 'submission' || target.kind === 'work' || target.kind === 'review');
        });
        if (!returnsToWorkOrSub) {
          errors.push(`Revision stage "${st.label}" must allow resubmission back into the workflow.`);
        }
      }
    }

    if (!approvedStages.some((s) => visited.has(s.id))) {
      errors.push('No Approved completion stage is reachable from the starting stage.');
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function buildWorkflowRuleIndex(def: WorkflowTemplateDefinition): WorkflowRuleIndex {
  const stageById = new Map<string, WorkflowStageConfig>(
    (def.stages || []).map((st) => [st.id, st]),
  );

  const allowedTransitions: Record<string, WorkflowRuleIndex['allowedTransitions'][string]> = {};
  const requireNotesDecisions: Record<string, boolean> = {};

  for (const tr of def.transitions || []) {
    const fromStage = stageById.get(tr.fromStageId);
    const toStage = stageById.get(tr.toStageId);
    if (!fromStage || !toStage) continue;
    const fromStatus = mapWorkflowKindToTaskStatus(fromStage.kind);
    const toStatus = mapWorkflowKindToTaskStatus(toStage.kind);
    const key = `${fromStatus}->${toStatus}`;
    allowedTransitions[key] = tr.allowedActor;
    if (tr.requireNotes) {
      requireNotesDecisions[toStatus] = true;
    }
  }

  const decisionStatuses: Array<Extract<TaskWorkflowStatus, 'under_review' | 'approved' | 'revision_required' | 'rejected'>> = [
    'under_review',
    'approved',
    'revision_required',
    'rejected',
  ];
  const secretaryAllowedDecisions: Record<string, boolean> = {};
  const customRoleAllowedByDecision: Record<string, Record<string, boolean>> = {};

  for (const decision of decisionStatuses) {
    const matchingStages = (def.stages || []).filter(
      (s) => mapWorkflowKindToTaskStatus(s.kind) === decision,
    );
    secretaryAllowedDecisions[decision] = matchingStages.some(
      (s) => Array.isArray(s.reviewerTiers) && s.reviewerTiers.includes('secretary'),
    );
    const roleMap: Record<string, boolean> = {};
    for (const s of matchingStages) {
      for (const roleId of s.reviewerCustomRoleIds || []) {
        if (roleId) roleMap[roleId] = true;
      }
    }
    customRoleAllowedByDecision[decision] = roleMap;
  }

  const allowCreditAward =
    def.creditRule?.trigger !== 'none' &&
    (def.stages || []).some((s) => s.kind === 'approved' && s.awardCreditsOnEnter !== false);

  return {
    allowedTransitions,
    secretaryAllowedDecisions,
    customRoleAllowedByDecision,
    requireNotesDecisions,
    allowCreditAward,
  };
}

export function withWorkflowRuleIndex(def: WorkflowTemplateDefinition): WorkflowTemplateDefinition {
  const reqs = def.submissionRequirements || {
    requireSummary: true,
    minSummaryLength: 15,
    requireAttachment: false,
    allowedAttachmentTypes: ['pdf', 'doc', 'image', 'text'],
    requireExternalLink: false,
  };
  const cleanStages: WorkflowStageConfig[] = (def.stages || []).map((st) => ({
    id: st.id,
    label: st.label,
    ...(st.description ? { description: st.description } : {}),
    kind: st.kind,
    responsibleRole: st.responsibleRole,
    reviewerTiers: Array.isArray(st.reviewerTiers) ? st.reviewerTiers : ['super_admin', 'secretary'],
    ...(Array.isArray(st.reviewerCustomRoleIds) && st.reviewerCustomRoleIds.length > 0
      ? { reviewerCustomRoleIds: st.reviewerCustomRoleIds }
      : {}),
    allowSelfApproval: Boolean(st.allowSelfApproval),
    awardCreditsOnEnter: Boolean(st.awardCreditsOnEnter),
    sortOrder: Number(st.sortOrder || 0),
  }));

  const normalized: WorkflowTemplateDefinition = {
    name: def.name.trim(),
    description: (def.description || '').trim(),
    category: (def.category || 'Operations').trim(),
    stages: cleanStages,
    transitions: (def.transitions || []).map((tr) => ({
      id: tr.id,
      fromStageId: tr.fromStageId,
      toStageId: tr.toStageId,
      label: tr.label,
      actionType: tr.actionType,
      allowedActor: tr.allowedActor,
      requireNotes: Boolean(tr.requireNotes),
    })),
    submissionRequirements: {
      requireSummary: Boolean(reqs.requireSummary),
      minSummaryLength: Number(reqs.minSummaryLength ?? 0),
      requireAttachment: Boolean(reqs.requireAttachment),
      allowedAttachmentTypes: Array.isArray(reqs.allowedAttachmentTypes)
        ? reqs.allowedAttachmentTypes
        : ['pdf', 'doc', 'image', 'text'],
      requireExternalLink: Boolean(reqs.requireExternalLink),
      ...(reqs.checklistPrompt?.trim() ? { checklistPrompt: reqs.checklistPrompt.trim() } : {}),
    },
    creditRule: {
      trigger: def.creditRule?.trigger === 'none' ? 'none' : 'on_final_approval',
    },
  };

  return {
    ...normalized,
    ruleIndex: buildWorkflowRuleIndex(normalized),
  };
}

export function assertValidWorkflowDefinition(def: WorkflowTemplateDefinition): void {
  const res = validateWorkflowDefinition(def);
  if (!res.valid) {
    throw new Error(res.errors[0] || 'Workflow definition failed validation.');
  }
}

export function getInitialStage(def: WorkflowTemplateDefinition): WorkflowStageConfig {
  return (
    def.stages.find((s) => s.kind === 'start') ||
    [...def.stages].sort((a, b) => a.sortOrder - b.sortOrder)[0]
  );
}

export function resolveStageForTaskProgress(
  def: WorkflowTemplateDefinition | undefined,
  status: TaskWorkflowStatus,
  currentStageId?: string,
): WorkflowStageConfig | null {
  if (!def) return null;
  if (currentStageId) {
    const exact = def.stages.find((s) => s.id === currentStageId);
    if (exact) return exact;
  }
  return def.stages.find((s) => mapWorkflowKindToTaskStatus(s.kind) === status) || getInitialStage(def);
}

export function canUserReviewStage(params: {
  stage: WorkflowStageConfig | undefined;
  callerRole: UserRole;
  callerCustomRoleId?: string | null;
  canReviewPermission: boolean;
  callerUid: string;
  targetMemberUid: string;
  taskReviewerUids?: string[];
}): { allowed: boolean; reason?: string } {
  const {
    stage,
    callerRole,
    callerCustomRoleId,
    canReviewPermission,
    callerUid,
    targetMemberUid,
    taskReviewerUids,
  } = params;

  const hasScopedReviewers = Array.isArray(taskReviewerUids) && taskReviewerUids.length > 0;
  const isAssignedTaskReviewer = hasScopedReviewers && taskReviewerUids!.includes(callerUid);

  if (callerRole !== 'super_admin') {
    if (hasScopedReviewers && !isAssignedTaskReviewer) {
      return {
        allowed: false,
        reason: 'Review of this task is restricted to its appointed task-specific reviewers.',
      };
    }
    if (!hasScopedReviewers && !canReviewPermission) {
      return { allowed: false, reason: 'Your role lacks the Review Submissions permission.' };
    }
  }
  if (!stage?.allowSelfApproval && callerUid === targetMemberUid) {
    return { allowed: false, reason: 'Self-approval is disabled for this workflow.' };
  }
  if (callerRole === 'super_admin' || isAssignedTaskReviewer) {
    return { allowed: true };
  }
  if (!stage) {
    return { allowed: true };
  }
  const tierMatch =
    Array.isArray(stage.reviewerTiers) && stage.reviewerTiers.includes(callerRole);
  const customRoleMatch =
    Boolean(callerCustomRoleId) &&
    Array.isArray(stage.reviewerCustomRoleIds) &&
    stage.reviewerCustomRoleIds.includes(callerCustomRoleId!);
  if (!tierMatch && !customRoleMatch) {
    return {
      allowed: false,
      reason: `Stage "${stage.label}" restricts reviewers to authorized roles configured in the workflow.`,
    };
  }
  return { allowed: true };
}

function buildStandardSixStageWorkflow(params: {
  name: string;
  description: string;
  category: string;
  labels: {
    start: string;
    work: string;
    submission: string;
    review: string;
    revision: string;
    approved: string;
    rejected: string;
  };
  reviewerTiers?: UserRole[];
  requireSummary?: boolean;
  minSummaryLength?: number;
  requireAttachment?: boolean;
  allowedAttachmentTypes?: Array<'pdf' | 'doc' | 'image' | 'text'>;
  requireExternalLink?: boolean;
  checklistPrompt?: string;
}): WorkflowTemplateDefinition {
  const reviewers = params.reviewerTiers || ['super_admin', 'secretary'];
  const definition: WorkflowTemplateDefinition = {
    name: params.name,
    description: params.description,
    category: params.category,
    stages: [
      {
        id: 'assigned',
        label: params.labels.start,
        kind: 'start',
        responsibleRole: 'assignee',
        reviewerTiers: reviewers,
        allowSelfApproval: false,
        awardCreditsOnEnter: false,
        sortOrder: 1,
      },
      {
        id: 'in_progress',
        label: params.labels.work,
        kind: 'work',
        responsibleRole: 'assignee',
        reviewerTiers: reviewers,
        allowSelfApproval: false,
        awardCreditsOnEnter: false,
        sortOrder: 2,
      },
      {
        id: 'submitted',
        label: params.labels.submission,
        kind: 'submission',
        responsibleRole: 'assignee',
        reviewerTiers: reviewers,
        allowSelfApproval: false,
        awardCreditsOnEnter: false,
        sortOrder: 3,
      },
      {
        id: 'under_review',
        label: params.labels.review,
        kind: 'review',
        responsibleRole: 'reviewer',
        reviewerTiers: reviewers,
        allowSelfApproval: false,
        awardCreditsOnEnter: false,
        sortOrder: 4,
      },
      {
        id: 'revision_required',
        label: params.labels.revision,
        kind: 'revision',
        responsibleRole: 'assignee',
        reviewerTiers: reviewers,
        allowSelfApproval: false,
        awardCreditsOnEnter: false,
        sortOrder: 5,
      },
      {
        id: 'approved',
        label: params.labels.approved,
        kind: 'approved',
        responsibleRole: 'reviewer',
        reviewerTiers: reviewers,
        allowSelfApproval: false,
        awardCreditsOnEnter: true,
        sortOrder: 6,
      },
      {
        id: 'rejected',
        label: params.labels.rejected,
        kind: 'rejected',
        responsibleRole: 'reviewer',
        reviewerTiers: reviewers,
        allowSelfApproval: false,
        awardCreditsOnEnter: false,
        sortOrder: 7,
      },
    ],
    transitions: [
      {
        id: 't_start',
        fromStageId: 'assigned',
        toStageId: 'in_progress',
        label: 'Begin Work',
        actionType: 'start_work',
        allowedActor: 'assignee',
        requireNotes: false,
      },
      {
        id: 't_submit_direct',
        fromStageId: 'assigned',
        toStageId: 'submitted',
        label: 'Submit Completed Work',
        actionType: 'submit_work',
        allowedActor: 'assignee',
        requireNotes: false,
      },
      {
        id: 't_submit_work',
        fromStageId: 'in_progress',
        toStageId: 'submitted',
        label: 'Submit for Review',
        actionType: 'submit_work',
        allowedActor: 'assignee',
        requireNotes: false,
      },
      {
        id: 't_begin_review',
        fromStageId: 'submitted',
        toStageId: 'under_review',
        label: 'Mark Under Review',
        actionType: 'begin_review',
        allowedActor: 'reviewer',
        requireNotes: false,
      },
      {
        id: 't_approve_from_sub',
        fromStageId: 'submitted',
        toStageId: 'approved',
        label: 'Approve & Award Credits',
        actionType: 'approve_and_complete',
        allowedActor: 'reviewer',
        requireNotes: false,
      },
      {
        id: 't_revision_from_sub',
        fromStageId: 'submitted',
        toStageId: 'revision_required',
        label: 'Request Revisions',
        actionType: 'request_revision',
        allowedActor: 'reviewer',
        requireNotes: true,
      },
      {
        id: 't_reject_from_sub',
        fromStageId: 'submitted',
        toStageId: 'rejected',
        label: 'Reject Submission',
        actionType: 'reject',
        allowedActor: 'reviewer',
        requireNotes: true,
      },
      {
        id: 't_approve_from_rev',
        fromStageId: 'under_review',
        toStageId: 'approved',
        label: 'Approve & Award Credits',
        actionType: 'approve_and_complete',
        allowedActor: 'reviewer',
        requireNotes: false,
      },
      {
        id: 't_revision_from_rev',
        fromStageId: 'under_review',
        toStageId: 'revision_required',
        label: 'Return for Revisions',
        actionType: 'request_revision',
        allowedActor: 'reviewer',
        requireNotes: true,
      },
      {
        id: 't_reject_from_rev',
        fromStageId: 'under_review',
        toStageId: 'rejected',
        label: 'Reject',
        actionType: 'reject',
        allowedActor: 'reviewer',
        requireNotes: true,
      },
      {
        id: 't_resubmit',
        fromStageId: 'revision_required',
        toStageId: 'submitted',
        label: 'Resubmit Revised Work',
        actionType: 'submit_work',
        allowedActor: 'assignee',
        requireNotes: false,
      },
    ],
    submissionRequirements: {
      requireSummary: params.requireSummary ?? true,
      minSummaryLength: params.minSummaryLength ?? 15,
      requireAttachment: params.requireAttachment ?? false,
      allowedAttachmentTypes: params.allowedAttachmentTypes ?? ['pdf', 'doc', 'image', 'text'],
      requireExternalLink: params.requireExternalLink ?? false,
      checklistPrompt: params.checklistPrompt,
    },
    creditRule: {
      trigger: 'on_final_approval',
    },
  };
  return withWorkflowRuleIndex(definition);
}

export const BUILTIN_WORKFLOW_TEMPLATES: Array<{
  id: string;
  definition: WorkflowTemplateDefinition;
}> = [
    {
      id: 'general_task',
      definition: buildStandardSixStageWorkflow({
        name: 'General Task Assignment',
        description: 'Standard society operations workflow with peer review and verified credit release.',
        category: 'Operations',
        labels: {
          start: 'Assigned',
          work: 'In Progress',
          submission: 'Submitted',
          review: 'Under Review',
          revision: 'Revision Required',
          approved: 'Approved',
          rejected: 'Rejected',
        },
      }),
    },
    {
      id: 'journal_article',
      definition: buildStandardSixStageWorkflow({
        name: 'Journal Article Publication',
        description: 'Academic manuscript drafting, reference formatting, peer screening, and print clearance.',
        category: 'Editorial & Journal',
        labels: {
          start: 'Manuscript Assigned',
          work: 'Drafting & Referencing',
          submission: 'Submitted for Peer Review',
          review: 'Editorial Screening',
          revision: 'Galley & Citation Revision',
          approved: 'Cleared for Publication',
          rejected: 'Declined',
        },
        requireAttachment: true,
        allowedAttachmentTypes: ['pdf', 'doc'],
        minSummaryLength: 25,
        checklistPrompt: 'I confirm authorship declarations and Vancouver citation formatting have been checked.',
      }),
    },
    {
      id: 'creative_writing',
      definition: buildStandardSixStageWorkflow({
        name: 'Creative Writing',
        description: 'Poetry, essays, and medical humanities prose with literary critique and polish loop.',
        category: 'Humanities',
        labels: {
          start: 'Prompt Assigned',
          work: 'Drafting Piece',
          submission: 'Submitted Draft',
          review: 'Literary Critique',
          revision: 'Polish & Revision',
          approved: 'Selected for Print',
          rejected: 'Not Selected',
        },
        allowedAttachmentTypes: ['doc', 'pdf', 'text'],
        minSummaryLength: 20,
      }),
    },
    {
      id: 'photography',
      definition: buildStandardSixStageWorkflow({
        name: 'Photography',
        description: 'Campus event coverage and visual essays requiring high-resolution image upload.',
        category: 'Visual Media',
        labels: {
          start: 'Brief Assigned',
          work: 'Shoot & Curation',
          submission: 'Photos Uploaded',
          review: 'Visual Curation Review',
          revision: 'Crop & Caption Revision',
          approved: 'Approved for Archive',
          rejected: 'Rejected',
        },
        requireAttachment: true,
        allowedAttachmentTypes: ['image'],
        minSummaryLength: 10,
        checklistPrompt: 'I confirm all submitted photographs are original or properly credited.',
      }),
    },
    {
      id: 'research_activity',
      definition: buildStandardSixStageWorkflow({
        name: 'Research Activities',
        description: 'Structured clinical or humanities study milestone tracking with document verification.',
        category: 'Research',
        labels: {
          start: 'Protocol Assigned',
          work: 'Literature & Data Work',
          submission: 'Report Submitted',
          review: 'Faculty / Method Review',
          revision: 'Methodology Revision',
          approved: 'Research Verified',
          rejected: 'Rejected',
        },
        requireAttachment: true,
        allowedAttachmentTypes: ['pdf', 'doc'],
        minSummaryLength: 30,
        checklistPrompt: 'I confirm methodology notes and participant privacy norms were followed.',
      }),
    },
    {
      id: 'editorial_review',
      definition: buildStandardSixStageWorkflow({
        name: 'Editorial Review',
        description: 'Copyediting, plagiarism verification, and Chief Editor press sign-off.',
        category: 'Editorial & Journal',
        labels: {
          start: 'Manuscript Queued',
          work: 'Copyediting & Proofing',
          submission: 'Proof Submitted',
          review: 'Chief Editor Sign-Off',
          revision: 'Final Proof Corrections',
          approved: 'Press Ready',
          rejected: 'Returned',
        },
        reviewerTiers: ['super_admin', 'secretary'],
        minSummaryLength: 15,
      }),
    },
  ];

export function createInitialSeededWorkflowTemplates(actorUid = 'system'): WorkflowTemplate[] {
  const now = '2026-01-01T00:00:00.000Z';
  return BUILTIN_WORKFLOW_TEMPLATES.map((item) => ({
    id: item.id,
    name: item.definition.name,
    description: item.definition.description,
    category: item.definition.category,
    status: 'published',
    draft: item.definition,
    latestVersionNumber: 1,
    latestPublishedVersionId: `${item.id}_v0001`,
    latestPublishedDefinition: item.definition,
    createdByUid: actorUid,
    createdAt: now,
    updatedAt: now,
    publishedAt: now,
    publishedByUid: actorUid,
  }));
}

