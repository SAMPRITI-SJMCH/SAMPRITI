export type UserRole = 'super_admin' | 'secretary' | 'member';

export type PermissionKey =
  | 'member_directory.manage'
  | 'membership.approve'
  | 'events.manage'
  | 'tasks.manage'
  | 'submissions.review'
  | 'credits.award'
  | 'announcements.manage'
  | 'config.edit_draft'
  | 'website.manage_reserved';

export type RoleDefinitionStatus = 'active' | 'archived';

export interface CustomRoleDefinition {
  id: string;
  name: string;
  description: string;
  badgeColor: 'navy' | 'beige' | 'emerald' | 'amber' | 'rose' | 'indigo';
  defaultDesignation?: string;
  status: RoleDefinitionStatus;
  permissions: Partial<Record<PermissionKey, boolean>>;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
  archivedByUid?: string;
}

export type MemberStatus = 'active' | 'suspended';

export type EnrollmentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface EnrollmentRequest {
  uid: string;
  name: string;
  email: string;
  designation: string;
  batchOrDepartment?: string;
  reason?: string;
  status: EnrollmentRequestStatus;
  requestedAt: string;
  updatedAt: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
  assignedRole?: UserRole;
}

export interface PrivateContactInfo {
  phone?: string;
  updatedAt?: string;
}

export interface MemberAchievement {
  id: string;
  title: string;
  description: string;
  badgeCode: string;
  earnedAt: string;
}

export interface MemberStats {
  totalCredits: number;
  completedTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  completionRate: number;
  eventsParticipated: number;
}

export interface MemberProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  customRoleId?: string | null;
  customRoleName?: string | null;
  customRoleBadgeColor?: CustomRoleDefinition['badgeColor'] | null;
  designation: string;
  batchOrDepartment?: string;
  phone?: string;
  bio?: string;
  avatarUrl?: string;
  avatarStoragePath?: string;
  joinedAt: string;
  status: MemberStatus;
  stats: MemberStats;
  achievements: MemberAchievement[];
  updatedAt: string;
  migratedFromUid?: string;
}

export interface MemberInvite {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  customRoleId?: string | null;
  customRoleName?: string | null;
  customRoleBadgeColor?: CustomRoleDefinition['badgeColor'] | null;
  designation: string;
  batchOrDepartment?: string;
  invitedByUid: string;
  createdAt: string;
  claimedByUid?: string;
  claimedAt?: string;
}

export type EventStatus = 'upcoming' | 'ongoing' | 'completed';

export interface EventScheduleItem {
  id: string;
  timeLabel: string;
  title: string;
  speakerOrLead?: string;
  notes?: string;
}

export interface AttachmentRef {
  name: string;
  storagePath: string;
  url: string;
  contentType: string;
  sizeBytes: number;
  uploadedByUid: string;
  uploadedAt: string;
}

export interface SocietyEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  venue: string;
  startAt: string;
  endAt: string;
  status: EventStatus;
  manualStatusOverride: boolean;
  schedule: EventScheduleItem[];
  organizerUids: string[];
  attachments: AttachmentRef[];
  photoUrls: string[];
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export type TaskWorkflowStatus =
  | 'assigned'
  | 'in_progress'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'revision_required'
  | 'rejected';

export interface TaskHistoryEntry {
  status: TaskWorkflowStatus;
  actorUid: string;
  actorName?: string;
  note?: string;
  timestamp: string;
}

export interface AssigneeProgress {
  uid: string;
  status: TaskWorkflowStatus;
  currentStageId?: string;
  currentStageLabel?: string;
  updatedAt: string;
  submittedAt?: string;
  reviewedAt?: string;
  creditsAwarded: number;
  creditAwardedTxId?: string;
  latestSubmissionId?: string;
  history: TaskHistoryEntry[];
}

export interface SocietyTeam {
  id: string;
  name: string;
  description?: string;
  leaderUid: string;
  memberUids: string[];
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface SocietyTask {
  id: string;
  title: string;
  description: string;
  instructions?: string;
  eventId?: string;
  teamId?: string;
  teamName?: string;
  leaderUid?: string;
  assignedTo: string[];
  createdByUid: string;
  priority: TaskPriority;
  deadline: string;
  creditValue: number;
  attachments: AttachmentRef[];
  assigneeStates: Record<string, AssigneeProgress>;
  workflowTemplateId?: string;
  workflowTemplateName?: string;
  workflowVersionId?: string;
  workflowVersionNumber?: number;
  workflowSnapshot?: WorkflowTemplateDefinition;
  sessionId?: string;
  sessionLabel?: string;
  carriedFromSessionId?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  overdueReminderSentAt?: string;
  dueSoonReminderSentAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type SubmissionReviewStatus =
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'revision_required'
  | 'rejected';

export interface TaskSubmission {
  id: string;
  taskId: string;
  taskTitle: string;
  workflowVersionId?: string;
  stageId?: string;
  stageLabel?: string;
  checklistAcknowledged?: boolean;
  memberUid: string;
  memberName: string;
  teamName?: string;
  isTeamLeaderSubmission?: boolean;
  status: SubmissionReviewStatus;
  summary: string;
  externalLinks?: string[];
  attachments: AttachmentRef[];
  submittedAt: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNotes?: string;
  creditsAwarded?: number;
  creditTransactionId?: string;
  updatedAt: string;
}

export type CreditTransactionType =
  | 'task_reward'
  | 'admin_bonus'
  | 'admin_deduction'
  | 'event_contribution';

export interface CreditTransaction {
  id: string;
  memberUid: string;
  memberName?: string;
  type: CreditTransactionType;
  amount: number;
  taskId?: string;
  submissionId?: string;
  eventId?: string;
  reason: string;
  issuedByUid: string;
  issuedByRole: UserRole;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  createdAt: string;
}

export interface SocietyAnnouncement {
  id: string;
  title: string;
  body: string;
  category: string;
  eventId?: string;
  pinned: boolean;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  publishedAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'task_assigned'
  | 'deadline_reminder'
  | 'task_overdue'
  | 'submission_received'
  | 'submission_approved'
  | 'submission_revision'
  | 'submission_rejected'
  | 'credit_adjusted'
  | 'announcement'
  | 'event_update'
  | 'role_changed';

export interface PortalNotification {
  id: string;
  recipientUid: string;
  type: NotificationType;
  title: string;
  body: string;
  actionRoute: string;
  read: boolean;
  createdAt: string;
  dedupeKey?: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail?: string;
  actorRole: UserRole;
  action: string;
  targetType:
    | 'member'
    | 'task'
    | 'submission'
    | 'event'
    | 'credit'
    | 'announcement'
    | 'settings'
    | 'enrollment'
    | 'config'
    | 'session'
    | 'role'
    | 'workflow';
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AchievementMilestoneConfig {
  badgeCode: string;
  title: string;
  description: string;
  minCredits?: number;
  minCompletedTasks?: number;
  enabled?: boolean;
}

export interface CreditPolicySettings {
  secretaryMaxAwardPerAction: number;
  defaultLowPriorityCredits: number;
  defaultMediumPriorityCredits: number;
  defaultHighPriorityCredits: number;
  defaultUrgentPriorityCredits: number;
  deadlineReminderHoursBefore: number;
  achievementMilestones: AchievementMilestoneConfig[];
  updatedAt?: string;
  updatedByUid?: string;
}

export interface PortalConfigSettings {
  societyName: string;
  institutionName: string;
  academicCycle: string;
  registrationMode: 'invite_only' | 'open';
  allowSelfProfileEdit: boolean;
  enablePushNotifications: boolean;
  updatedAt?: string;
  updatedByUid?: string;
}

export interface BootstrapConfigInfo {
  superAdminEmail?: string;
  claimedByUid?: string;
  bootstrapLocked?: boolean;
  transferredFromUid?: string;
  claimedAt?: string;
  updatedAt?: string;
}

export type SuccessionStatus = 'pending_acceptance' | 'completed' | 'cancelled' | 'expired';

export interface SuperAdminSuccessionRecord {
  incomingUid: string;
  incomingEmail: string;
  outgoingUid: string;
  demoteOutgoingTo: 'secretary' | 'member' | 'keep';
  status: SuccessionStatus;
  nominatedAt: string;
  expiresAtMs: number;
  updatedAt?: string;
  acceptedByUid?: string;
  acceptedAt?: string;
  cancelledByUid?: string;
  cancelledAt?: string;
}

export interface EventCategoryConfig {
  id: string;
  label: string;
  enabled: boolean;
  sortOrder: number;
}

export interface AnnouncementCategoryConfig {
  id: string;
  label: string;
  badgeTone: 'navy' | 'amber' | 'rose' | 'emerald';
  enabled: boolean;
  sortOrder: number;
}

export type PortalModuleKey =
  | 'dashboard'
  | 'events'
  | 'tasks'
  | 'members'
  | 'profile'
  | 'credits'
  | 'leaderboard'
  | 'announcements'
  | 'notifications'
  | 'admin';

export interface NavigationItemConfig {
  moduleKey: PortalModuleKey;
  label: string;
  route: string;
  visible: boolean;
  minTier: UserRole;
  sortOrder: number;
}

export interface LeaderboardConfig {
  enabled: boolean;
  podiumSize: number;
  showCompletionRate: boolean;
  tieBreaker: 'completed_tasks' | 'earliest_joined';
}

export interface PublishedPortalConfiguration {
  schemaVersion: number;
  societyId: string;
  publishedVersionId: string;
  publishedVersionNumber: number;
  publishedAt: string;
  publishedByUid: string;
  publishedByName: string;
  branding: {
    societyName: string;
    shortName: string;
    subtitle: string;
    institutionName: string;
    contactEmail: string;
    websiteUrl: string;
    logoUrl?: string;
    faviconUrl?: string;
    theme: {
      primaryColor: string;
      accentColor: string;
      surfaceColor: string;
    };
  };
  session: {
    academicCycle: string;
    registrationMode: 'invite_only' | 'open';
    allowSelfProfileEdit: boolean;
    enablePushNotifications: boolean;
  };
  taxonomy: {
    eventCategories: EventCategoryConfig[];
    announcementCategories: AnnouncementCategoryConfig[];
    defaultVenues: string[];
    defaultDesignations: string[];
  };
  rolesAndPermissions: {
    customRoleLabels: Record<UserRole, string>;
  };
  workflowAndCredits: {
    secretaryMaxAwardPerAction: number;
    deadlineReminderHoursBefore: number;
    defaultLowPriorityCredits: number;
    defaultMediumPriorityCredits: number;
    defaultHighPriorityCredits: number;
    defaultUrgentPriorityCredits: number;
    maxAttachmentSizeMb: number;
    maxAvatarSizeMb: number;
    leaderboard: LeaderboardConfig;
    achievementMilestones: AchievementMilestoneConfig[];
  };
  navigation: {
    items: NavigationItemConfig[];
  };
}

export interface DraftPortalConfiguration extends PublishedPortalConfiguration {
  draftRevision: number;
  baseVersionNumber: number;
  lastEditedByUid?: string;
  lastEditedByName?: string;
  lastEditedAt?: string;
  dirtySections?: string[];
}

export interface ConfigurationVersion {
  id: string;
  societyId: string;
  versionNumber: number;
  changeSummary: string;
  publishedAt: string;
  publishedByUid: string;
  publishedByName: string;
  rolledBackFromVersionId?: string;
  snapshot: PublishedPortalConfiguration;
}

export type AcademicSessionStatus = 'upcoming' | 'active' | 'archived';

export type RolloverUnfinishedTaskAction = 'leave_in_archive' | 'carry_forward';
export type RolloverOngoingEventAction = 'keep_linked' | 'mark_completed';

export type AnnualRolloverPhase =
  | 'not_started'
  | 'preflight_reviewed'
  | 'snapshots_captured'
  | 'work_items_handled'
  | 'completed';

export interface SessionOfficeBearerSnapshot {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  customRoleId?: string | null;
  customRoleName?: string | null;
  customRoleBadgeColor?: CustomRoleDefinition['badgeColor'] | null;
  designation: string;
}

export interface SessionLeaderboardSnapshotEntry {
  rank: number;
  uid: string;
  name: string;
  designation: string;
  role: UserRole;
  sessionCredits: number;
  lifetimeCredits: number;
  completedTasks: number;
}

export interface AcademicSessionRolloverState {
  status: 'idle' | 'in_progress' | 'completed';
  phase: AnnualRolloverPhase;
  targetNextSessionId?: string;
  unfinishedTaskAction: RolloverUnfinishedTaskAction;
  ongoingEventAction: RolloverOngoingEventAction;
  unfinishedTasksCount: number;
  carriedForwardTaskIds: string[];
  ongoingEventsCount: number;
  updatedEventIds: string[];
  startedAt?: string;
  startedByUid?: string;
  lastStepAt?: string;
  completedAt?: string;
  completedByUid?: string;
  resumedCount?: number;
}

export interface AcademicSession {
  id: string;
  label: string;
  title: string;
  startDate: string;
  endDate: string;
  status: AcademicSessionStatus;
  description?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  officeBearersSnapshot?: SessionOfficeBearerSnapshot[];
  leaderboardSnapshot?: SessionLeaderboardSnapshotEntry[];
  summaryStats?: {
    totalEvents: number;
    totalTasks: number;
    totalCreditsAwarded: number;
    totalAnnouncements: number;
    activeMemberCount: number;
  };
  rollover?: AcademicSessionRolloverState;
  activatedAt?: string;
  activatedByUid?: string;
  archivedAt?: string;
  archivedByUid?: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveSessionPointer {
  sessionId: string;
  academicCycle: string;
  rolloverVersion: number;
  activatedAt: string;
  activatedByUid: string;
  updatedAt: string;
}

export type WorkflowStageKind =
  | 'start'
  | 'work'
  | 'submission'
  | 'review'
  | 'revision'
  | 'approved'
  | 'rejected';

export type WorkflowTransitionAction =
  | 'start_work'
  | 'submit_work'
  | 'begin_review'
  | 'request_revision'
  | 'approve_and_complete'
  | 'reject';

export type WorkflowActorRule = 'assignee' | 'reviewer' | 'staff';

export interface WorkflowStageConfig {
  id: string;
  label: string;
  description?: string;
  kind: WorkflowStageKind;
  responsibleRole: 'assignee' | 'team_leader' | 'reviewer' | 'staff';
  reviewerTiers: UserRole[];
  reviewerCustomRoleIds?: string[];
  allowSelfApproval: boolean;
  awardCreditsOnEnter: boolean;
  sortOrder: number;
}

export interface WorkflowTransitionConfig {
  id: string;
  fromStageId: string;
  toStageId: string;
  label: string;
  actionType: WorkflowTransitionAction;
  allowedActor: WorkflowActorRule;
  requireNotes: boolean;
}

export interface WorkflowSubmissionRequirements {
  requireSummary: boolean;
  minSummaryLength: number;
  requireAttachment: boolean;
  allowedAttachmentTypes: Array<'pdf' | 'doc' | 'image' | 'text'>;
  requireExternalLink: boolean;
  checklistPrompt?: string;
}

export interface WorkflowCreditRule {
  trigger: 'on_final_approval' | 'none';
}

export interface WorkflowTemplateDefinition {
  name: string;
  description: string;
  category: string;
  stages: WorkflowStageConfig[];
  transitions: WorkflowTransitionConfig[];
  submissionRequirements: WorkflowSubmissionRequirements;
  creditRule: WorkflowCreditRule;
}

export type WorkflowTemplateStatus = 'draft' | 'published' | 'archived';

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  status: WorkflowTemplateStatus;
  draft: WorkflowTemplateDefinition;
  latestVersionNumber: number;
  latestPublishedVersionId?: string;
  latestPublishedDefinition?: WorkflowTemplateDefinition;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  publishedByUid?: string;
  archivedAt?: string;
  archivedByUid?: string;
}

export interface WorkflowVersion {
  id: string;
  templateId: string;
  templateName: string;
  versionNumber: number;
  changeSummary: string;
  definition: WorkflowTemplateDefinition;
  publishedAt: string;
  publishedByUid: string;
  publishedByName: string;
  rolledBackFromVersionId?: string;
}
