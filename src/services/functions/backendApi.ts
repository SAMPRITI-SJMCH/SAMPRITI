import { httpsCallable } from 'firebase/functions';
import { USE_CLOUD_FUNCTIONS } from '@/config/firebase.config';
import { getFirebaseClient } from '@/services/firebase/client';
import { sparkBackendApi } from '@/services/functions/sparkFallback';
import { stage24Api } from '@/services/functions/stage24Api';
import { stage25Api } from '@/services/functions/stage25Api';
import { stage26Api } from '@/services/functions/stage26Api';
import { stage5cProjectsApi } from '@/services/functions/stage5cProjectsApi';
import { stage5d2bCalendarApi } from '@/services/functions/stage5d2bCalendarApi';
import * as stage5d2cMeetingApi from '@/services/functions/stage5d2cMeetingApi';
import type { SaveFollowUp } from '@/services/functions/saveFollowUps';
import type {
  AttachmentRef,
  CreditPolicySettings,
  CreditTransaction,
  CustomRoleDefinition,
  DraftPortalConfiguration,
  EventScheduleItem,
  EventStatus,
  MemberProfile,
  MemberStatus,
  PermissionKey,
  PortalConfigSettings,
  RolloverOngoingEventAction,
  RolloverUnfinishedTaskAction,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyTask,
  TaskPriority,
  TaskWorkflowStatus,
  UserRole,
  WorkflowTemplateDefinition,
} from '@/types/domain';

async function callBackend<TReq, TRes>(name: string, payload: TReq): Promise<TRes> {
  const { functions } = getFirebaseClient();
  const fn = httpsCallable<TReq, TRes>(functions, name);
  const result = await fn(payload);
  return result.data;
}

const cloudFunctionsApi = {
  syncSelfMemberProfile: (payload: {
    name?: string;
    preferredName?: string;
    designation?: string;
    batchOrDepartment?: string;
    phone?: string;
    bio?: string;
    avatarUrl?: string;
    avatarStoragePath?: string;
  }) =>
    callBackend<
      typeof payload,
      {
        created: boolean;
        role: UserRole;
        pendingVerifiedRole?: UserRole | null;
        enrollmentRequired?: boolean;
      }
    >('syncSelfMemberProfile', payload),

  submitEnrollmentRequest: (payload: {
    name: string;
    designation: string;
    batchOrDepartment?: string;
    reason?: string;
  }) => callBackend<typeof payload, { success: boolean }>('submitEnrollmentRequest', payload),

  reviewEnrollmentRequest: (payload: {
    targetUid: string;
    decision: 'approved' | 'rejected';
    assignedRole?: Extract<UserRole, 'secretary' | 'member'>;
    reviewNote?: string;
  }) => callBackend<typeof payload, { success: boolean }>('reviewEnrollmentRequest', payload),

  createMemberInvite: (payload: {
    email: string;
    name: string;
    designation: string;
    batchOrDepartment?: string;
    role: UserRole;
  }) => callBackend<typeof payload, { email: string; role: UserRole }>('createMemberInvite', payload),

  deleteMemberInvite: (payload: { email: string }) =>
    callBackend<typeof payload, { success: boolean }>('deleteMemberInvite', payload),

  provisionOrUpdateMember: (payload: {
    uid?: string;
    email: string;
    name: string;
    designation: string;
    batchOrDepartment?: string;
    role: UserRole;
    status?: MemberStatus;
    temporaryPassword?: string;
  }) => callBackend<typeof payload, { uid: string; role: UserRole }>('provisionOrUpdateMember', payload),

  assignMemberRole: (payload: {
    targetUid: string;
    role: UserRole;
    status?: MemberStatus;
    designation?: string;
  }) => callBackend<typeof payload, { success: boolean }>('assignMemberRole', payload),

  nominateSuperAdminSuccession: (payload: {
    incomingUid: string;
    confirmEmail: string;
    demoteOutgoingTo: 'secretary' | 'member' | 'keep';
    expiryHours?: number;
  }) => callBackend<typeof payload, { success: boolean; expiresAtMs: number }>('nominateSuperAdminSuccession', payload),

  cancelSuperAdminSuccession: () =>
    callBackend<Record<string, never>, { success: boolean }>('cancelSuperAdminSuccession', {}),

  acceptSuperAdminSuccession: () =>
    callBackend<Record<string, never>, { success: boolean; incomingUid: string }>('acceptSuperAdminSuccession', {}),

  createOrUpdateEvent: (payload: {
    eventId?: string;
    title: string;
    description: string;
    category: SocietyEvent['category'];
    venue: string;
    startAt: string;
    endAt: string;
    manualStatusOverride?: boolean;
    status?: EventStatus;
    schedule: EventScheduleItem[];
    organizerUids: string[];
    attachments?: AttachmentRef[];
    photoUrls?: string[];
  }) => callBackend<typeof payload, { eventId: string }>('createOrUpdateEvent', payload),

  deleteEvent: (payload: { eventId: string }) =>
    callBackend<typeof payload, { success: boolean }>('deleteEvent', payload),

  createOrUpdateTeam: (payload: {
    teamId?: string;
    name: string;
    description?: string;
    leaderUid: string;
    memberUids: string[];
  }) => callBackend<typeof payload, { teamId: string; warnings?: SaveFollowUp[] }>('createOrUpdateTeam', payload),

  deleteTeam: (payload: { teamId: string }) =>
    callBackend<typeof payload, { success: boolean }>('deleteTeam', payload),

  createOrUpdateTask: (payload: {
    taskId?: string;
    title: string;
    description: string;
    instructions?: string;
    eventId?: string;
    projectId?: string;
    milestoneId?: string;
    dependsOnTaskIds?: string[];
    isRequiredForCompletion?: boolean;
    subtasks?: Array<{
      id: string;
      title: string;
      assignedUid?: string;
      completed: boolean;
      completedByUid?: string;
      completedAt?: string;
    }>;
    teamId?: string;
    teamName?: string;
    leaderUid?: string;
    reviewerUids?: string[];
    assignedTo: string[];
    priority: TaskPriority;
    deadline: string;
    creditValue: number;
    workflowVersionId?: string;
    attachments?: AttachmentRef[];
  }) => callBackend<typeof payload, {
    taskId: string;
    notificationWarning?: boolean;
    warnings?: SaveFollowUp[];
  }>('createOrUpdateTask', payload),

  deleteTask: (payload: { taskId: string }) =>
    callBackend<typeof payload, { success: boolean }>('deleteTask', payload),

  updateOwnTaskStatus: (payload: {
    taskId: string;
    status: Extract<TaskWorkflowStatus, 'assigned' | 'in_progress'>;
    note?: string;
  }) => callBackend<typeof payload, { success: boolean }>('updateOwnTaskStatus', payload),

  coordinateTaskAsLeader: (payload: {
    taskId: string;
    instructions: string;
    teamName?: string;
  }) => sparkBackendApi.coordinateTaskAsLeader(payload),

  submitTaskWork: (payload: {
    taskId: string;
    storageSubmissionId?: string;
    summary: string;
    externalLinks?: string[];
    attachments: AttachmentRef[];
    checklistAcknowledged?: boolean;
  }) => callBackend<typeof payload, { submissionId: string }>('submitTaskWork', payload),

  reviewTaskSubmission: (payload: {
    submissionId: string;
    decision: 'under_review' | 'approved' | 'revision_required' | 'rejected';
    reviewNotes: string;
    awardedCreditsOverride?: number;
  }) =>
    callBackend<
      typeof payload,
      { success: boolean; creditsAwarded: number; transactionId?: string }
    >('reviewTaskSubmission', payload),

  adjustMemberCredits: (payload: {
    memberUid: string;
    amount: number;
    reason: string;
    type: 'admin_bonus' | 'admin_deduction' | 'event_contribution';
    eventId?: string;
  }) => callBackend<typeof payload, { transactionId: string }>('adjustMemberCredits', payload),

  publishAnnouncement: (payload: {
    announcementId?: string;
    title: string;
    body: string;
    category: SocietyAnnouncement['category'];
    eventId?: string;
    pinned: boolean;
    priority?: 'general' | 'important' | 'urgent';
    requireAcknowledgement?: boolean;
    acknowledgementDeadline?: string;
    audienceScope?: 'all_members' | 'staff_only' | 'project_participants';
    audienceProjectId?: string;
    audienceProjectTitle?: string;
    bumpRevision?: boolean;
  }) => sparkBackendApi.publishAnnouncement(payload),

  acknowledgeAnnouncement: (payload: { announcementId: string }) =>
    sparkBackendApi.acknowledgeAnnouncement(payload),

  saveNotificationPreferences: (payload: {
    taskUpdates: boolean;
    projectDiscussions: boolean;
    mentions: boolean;
    eventUpdates: boolean;
    creditUpdates: boolean;
    generalAnnouncements: boolean;
  }) => sparkBackendApi.saveNotificationPreferences(payload),

  deleteAnnouncement: (payload: { announcementId: string }) =>
    callBackend<typeof payload, { success: boolean }>('deleteAnnouncement', payload),

  updateSystemSettings: (payload: {
    creditPolicy?: Partial<CreditPolicySettings>;
    portalConfig?: Partial<PortalConfigSettings>;
  }) => callBackend<typeof payload, { success: boolean }>('updateSystemSettings', payload),

  saveConfigDraft: (payload: {
    draft: DraftPortalConfiguration;
    expectedDraftRevision: number | null;
    dirtySections?: string[];
  }) => sparkBackendApi.saveConfigDraft(payload),

  publishConfigChanges: (payload: {
    draft: DraftPortalConfiguration;
    expectedBaseVersionNumber: number;
    changeSummary: string;
  }) => sparkBackendApi.publishConfigChanges(payload),

  rollbackConfigVersion: (payload: {
    targetVersionId: string;
    reason?: string;
  }) => sparkBackendApi.rollbackConfigVersion(payload),

  registerFcmToken: (payload: { token: string; userAgent: string }) =>
    callBackend<typeof payload, { success: boolean }>('registerFcmToken', payload),

  createAcademicSession: (payload: {
    sessionId: string;
    label: string;
    title: string;
    startDate: string;
    endDate: string;
    description?: string;
    activateImmediately?: boolean;
  }) => sparkBackendApi.createAcademicSession(payload),

  saveAnnualRolloverProgress: (payload: {
    closingSessionId: string;
    targetNextSessionId: string;
    unfinishedTaskAction: RolloverUnfinishedTaskAction;
    ongoingEventAction: RolloverOngoingEventAction;
    phase: 'preflight_reviewed' | 'snapshots_captured';
    preflightCounts?: {
      unfinishedTasksCount: number;
      ongoingEventsCount: number;
    };
    snapshots?: {
      members: MemberProfile[];
      events: SocietyEvent[];
      tasks: SocietyTask[];
      creditTransactions: CreditTransaction[];
      announcements: SocietyAnnouncement[];
      legacyBaselineSessionId: string;
    };
  }) => sparkBackendApi.saveAnnualRolloverProgress(payload),

  executeAnnualRollover: (payload: {
    closingSessionId: string;
    nextSessionId: string;
    unfinishedTaskAction: RolloverUnfinishedTaskAction;
    ongoingEventAction: RolloverOngoingEventAction;
    expectedRolloverVersion: number;
    members: MemberProfile[];
    events: SocietyEvent[];
    tasks: SocietyTask[];
    creditTransactions: CreditTransaction[];
    announcements: SocietyAnnouncement[];
    legacyBaselineSessionId: string;
  }) => sparkBackendApi.executeAnnualRollover(payload),

  saveCustomRoleDefinition: (payload: {
    id: string;
    name: string;
    description: string;
    badgeColor: CustomRoleDefinition['badgeColor'];
    defaultDesignation?: string;
    permissions: Partial<Record<PermissionKey, boolean>>;
  }) => sparkBackendApi.saveCustomRoleDefinition(payload),

  archiveCustomRoleDefinition: (payload: { roleId: string }) =>
    sparkBackendApi.archiveCustomRoleDefinition(payload),

  assignCustomRoleToMember: (payload: {
    targetUid: string;
    customRoleId: string | null;
    updateDesignation?: boolean;
  }) => sparkBackendApi.assignCustomRoleToMember(payload),

  initializeDefaultWorkflowTemplates: () =>
    sparkBackendApi.initializeDefaultWorkflowTemplates(),

  saveWorkflowTemplateDraft: (payload: {
    templateId: string;
    definition: WorkflowTemplateDefinition;
  }) => sparkBackendApi.saveWorkflowTemplateDraft(payload),

  publishWorkflowTemplate: (payload: {
    templateId: string;
    definition: WorkflowTemplateDefinition;
    changeSummary?: string;
  }) => sparkBackendApi.publishWorkflowTemplate(payload),

  rollbackWorkflowTemplate: (payload: { targetVersionId: string }) =>
    sparkBackendApi.rollbackWorkflowTemplate(payload),

  archiveWorkflowTemplate: (payload: { templateId: string }) =>
    sparkBackendApi.archiveWorkflowTemplate(payload),

  saveMyWorkspacePrefs: (payload: {
    preferredMyWorkLayout?: 'list' | 'kanban';
    preferredDashboardTab?: 'daily' | 'society';
    preferredCalendarView?: 'month' | 'week' | 'day' | 'agenda';
    preferredCalendarScope?:
      | 'my_calendar'
      | 'society_calendar'
      | 'project_calendar'
      | 'team_calendar'
      | 'leadership_calendar';
    preferredCalendarFirstDay?: 0 | 1;
  }) => sparkBackendApi.saveMyWorkspacePrefs(payload),

  ...stage24Api,
  ...stage25Api,
  ...stage26Api,
  ...stage5cProjectsApi,
  ...stage5d2bCalendarApi,
  ...stage5d2cMeetingApi,
};

const combinedSparkApi = {
  ...sparkBackendApi,
  ...stage24Api,
  ...stage25Api,
  ...stage26Api,
  ...stage5cProjectsApi,
  ...stage5d2bCalendarApi,
  ...stage5d2cMeetingApi,
};

export const backendApi = USE_CLOUD_FUNCTIONS ? cloudFunctionsApi : combinedSparkApi;
