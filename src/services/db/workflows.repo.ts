import { collection, onSnapshot, orderBy, query, type Unsubscribe } from 'firebase/firestore';
import { getFirebaseClient } from '@/services/firebase/client';
import { COLLECTIONS, toIsoString } from '@/services/db/collections';
import { withWorkflowRuleIndex } from '@/config/defaultWorkflows';
import type {
  WorkflowTemplate,
  WorkflowTemplateDefinition,
  WorkflowVersion,
} from '@/types/domain';

function mapDefinition(raw: unknown, fallbackName = 'Workflow'): WorkflowTemplateDefinition {
  const d = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const reqRaw =
    d.submissionRequirements && typeof d.submissionRequirements === 'object'
      ? (d.submissionRequirements as Record<string, unknown>)
      : {};
  const creditRaw =
    d.creditRule && typeof d.creditRule === 'object'
      ? (d.creditRule as Record<string, unknown>)
      : {};

  return withWorkflowRuleIndex({
    name: String(d.name || fallbackName),
    description: String(d.description || ''),
    category: String(d.category || 'Operations'),
    stages: Array.isArray(d.stages) ? (d.stages as WorkflowTemplateDefinition['stages']) : [],
    transitions: Array.isArray(d.transitions)
      ? (d.transitions as WorkflowTemplateDefinition['transitions'])
      : [],
    submissionRequirements: {
      requireSummary: reqRaw.requireSummary !== false,
      minSummaryLength: Number(reqRaw.minSummaryLength ?? 15),
      requireAttachment: Boolean(reqRaw.requireAttachment),
      allowedAttachmentTypes: Array.isArray(reqRaw.allowedAttachmentTypes)
        ? (reqRaw.allowedAttachmentTypes as WorkflowTemplateDefinition['submissionRequirements']['allowedAttachmentTypes'])
        : ['pdf', 'doc', 'image', 'text'],
      requireExternalLink: Boolean(reqRaw.requireExternalLink),
      checklistPrompt: reqRaw.checklistPrompt ? String(reqRaw.checklistPrompt) : undefined,
    },
    creditRule: {
      trigger: creditRaw.trigger === 'none' ? 'none' : 'on_final_approval',
    },
  });
}

function mapTemplateDoc(id: string, data: Record<string, unknown>): WorkflowTemplate {
  return {
    id,
    name: String(data.name || id),
    description: String(data.description || ''),
    category: String(data.category || 'Operations'),
    status: (data.status as WorkflowTemplate['status']) || 'draft',
    draft: mapDefinition(data.draft, String(data.name || id)),
    latestVersionNumber: Number(data.latestVersionNumber || 0),
    latestPublishedVersionId: data.latestPublishedVersionId
      ? String(data.latestPublishedVersionId)
      : undefined,
    latestPublishedDefinition: data.latestPublishedDefinition
      ? mapDefinition(data.latestPublishedDefinition, String(data.name || id))
      : undefined,
    createdByUid: String(data.createdByUid || ''),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    publishedAt: data.publishedAt ? toIsoString(data.publishedAt) : undefined,
    publishedByUid: data.publishedByUid ? String(data.publishedByUid) : undefined,
    archivedAt: data.archivedAt ? toIsoString(data.archivedAt) : undefined,
    archivedByUid: data.archivedByUid ? String(data.archivedByUid) : undefined,
  };
}

function mapVersionDoc(id: string, data: Record<string, unknown>): WorkflowVersion {
  return {
    id,
    templateId: String(data.templateId || ''),
    templateName: String(data.templateName || ''),
    versionNumber: Number(data.versionNumber || 1),
    changeSummary: String(data.changeSummary || ''),
    definition: mapDefinition(data.definition, String(data.templateName || id)),
    publishedAt: toIsoString(data.publishedAt),
    publishedByUid: String(data.publishedByUid || ''),
    publishedByName: String(data.publishedByName || ''),
    rolledBackFromVersionId: data.rolledBackFromVersionId
      ? String(data.rolledBackFromVersionId)
      : undefined,
  };
}

export function subscribeWorkflowTemplates(
  onData: (templates: WorkflowTemplate[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.WORKFLOW_TEMPLATES), orderBy('name', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapTemplateDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

export function subscribeWorkflowVersions(
  onData: (versions: WorkflowVersion[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const { db } = getFirebaseClient();
  const q = query(collection(db, COLLECTIONS.WORKFLOW_VERSIONS), orderBy('versionNumber', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(snapshot.docs.map((d) => mapVersionDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => onError?.(err),
  );
}

