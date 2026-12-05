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
  lastCreditTxId?: string;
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
  dayLabel?: string;
  timeLabel: string;
  title: string;
  speakerOrLead?: string;
  notes?: string;
}

export type EventFormat = 'offline' | 'online' | 'hybrid';
export type EventVisibility = 'internal' | 'public';
export type EventPublicationStatus = 'draft' | 'published' | 'archived';
export type ParticipationMode = 'individual' | 'team' | 'both';
export type ScoreAggregationMethod = 'weighted_sum' | 'average_total' | 'weighted_average';
export type TieBreakerMethod =
  | 'highest_weighted_criterion'
  | 'lowest_variance'
  | 'earlier_submission'
  | 'manual_tiebreak';
export type RoundScoringStatus = 'draft' | 'scoring_open' | 'scoring_locked' | 'finalized';

export interface JudgingCriterion {
  id: string;
  title: string;
  description?: string;
  maxMarks: number;
  weightPercent: number;
}

export interface JudgingRubricDefinition {
  name: string;
  description: string;
  criteria: JudgingCriterion[];
  criterionMaxMarks: Record<string, number>;
  criterionWeights: Record<string, number>;
  maxRawScore: number;
  maxWeightedScore: number;
}

export interface JudgingRubric {
  id: string;
  name: string;
  description: string;
  status: 'draft' | 'published' | 'archived';
  draft: JudgingRubricDefinition;
  latestVersionNumber: number;
  latestPublishedVersionId?: string;
  latestPublishedDefinition?: JudgingRubricDefinition;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface RubricVersion {
  id: string;
  rubricId: string;
  rubricName: string;
  versionNumber: number;
  changeSummary: string;
  definition: JudgingRubricDefinition;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  publishedAt: string;
  publishedByUid: string;
  publishedByName: string;
}

export interface CompetitionRoundRuleIndex {
  scoringStatus: RoundScoringStatus;
  assignedJudges: Record<string, boolean>;
  assignedJudgeList: string[];
  anonymousJudging: boolean;
  maxRawScore: number;
  maxWeightedScore: number;
}

export interface CompetitionRoundConfig {
  id: string;
  name: string;
  sortOrder: number;
  description?: string;
  submissionRequired: boolean;
  submissionDeadline?: string;
  anonymousJudging: boolean;
  rubricId?: string;
  rubricVersionId?: string;
  rubricVersionNumber?: number;
  rubricSnapshot?: JudgingRubricDefinition;
  assignedJudgeUids: string[];
  aggregationMethod: ScoreAggregationMethod;
  tieBreakerMethod: TieBreakerMethod;
  qualificationThreshold?: number;
  maxQualifiers?: number;
  scoringStatus: RoundScoringStatus;
}

export interface EventCreditPolicy {
  participationCredits: number;
  attendanceCredits: number;
  winnerCredits: number;
  runnerUpCredits: number;
  thirdPlaceCredits: number;
  maxAwardCredits?: number;
  autoAwardOnPublish?: boolean;
}

export interface AttachmentRef {
  name: string;
  storagePath: string;
  url: string;
  contentType: string;
  sizeBytes: number;
  uploadedByUid?: string;
  uploadedAt: string;
}

export interface EventSlot {
  eventId: string;
  participantLimit: number;
  enableWaitlist: boolean;
  reservedCount: number;
  lastRegId?: string;
  publicationStatus: EventPublicationStatus;
  sessionId?: string;
  updatedAt: string;
}

export interface PublicEventProjection {
  id: string;
  title: string;
  description: string;
  category: string;
  venue: string;
  format: EventFormat;
  isMultiDay: boolean;
  isCompetition: boolean;
  participationMode: ParticipationMode;
  teamSizeMin: number;
  teamSizeMax: number;
  eligibilityNotes?: string;
  participantLimit?: number;
  enableWaitlist: boolean;
  registrationOpenAt?: string;
  registrationCloseAt?: string;
  rulesAndInstructions?: string;
  startAt: string;
  endAt: string;
  status: EventStatus;
  publicRegistrationEnabled: boolean;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  publishedAt: string;
  updatedAt: string;
}

export interface SocietyEvent {
  id: string;
  title: string;
  description: string;
  category: string;
  venue: string;
  format?: EventFormat;
  meetingLink?: string;
  isMultiDay?: boolean;
  visibility?: EventVisibility;
  publicationStatus?: EventPublicationStatus;
  isCompetition?: boolean;
  participationMode?: ParticipationMode;
  teamSizeMin?: number;
  teamSizeMax?: number;
  eligibilityNotes?: string;
  participantLimit?: number;
  enableWaitlist?: boolean;
  registrationOpenAt?: string;
  registrationCloseAt?: string;
  registrationOpenMs?: number;
  registrationCloseMs?: number;
  rulesAndInstructions?: string;
  templateId?: string;
  registrationFormId?: string;
  submissionFormId?: string;
  feedbackFormId?: string;
  attendanceFormId?: string;
  judgingFormId?: string;
  rounds?: CompetitionRoundConfig[];
  roundRules?: Record<string, CompetitionRoundRuleIndex>;
  creditPolicy?: EventCreditPolicy;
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
  | 'event_contribution'
  | 'competition_award';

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
  | 'competition_result'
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
    | 'workflow'
    | 'form'
    | 'competition';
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

export interface WorkflowRuleIndex {
  allowedTransitions: Record<string, WorkflowActorRule>;
  secretaryAllowedDecisions: Record<string, boolean>;
  customRoleAllowedByDecision: Record<string, Record<string, boolean>>;
  requireNotesDecisions: Record<string, boolean>;
  allowCreditAward: boolean;
}

export interface WorkflowTemplateDefinition {
  name: string;
  description: string;
  category: string;
  stages: WorkflowStageConfig[];
  transitions: WorkflowTransitionConfig[];
  submissionRequirements: WorkflowSubmissionRequirements;
  creditRule: WorkflowCreditRule;
  ruleIndex?: WorkflowRuleIndex;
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

// Stage 2.4 Event Templates, Dynamic Forms, Registrations, Entries, Scores & Results

export interface EventTemplateDefinition {
  name: string;
  description: string;
  category: string;
  format: EventFormat;
  isMultiDay: boolean;
  isCompetition: boolean;
  visibility: EventVisibility;
  participationMode: ParticipationMode;
  teamSizeMin: number;
  teamSizeMax: number;
  participantLimit: number;
  enableWaitlist: boolean;
  defaultVenue: string;
  eligibilityNotes: string;
  rulesAndInstructions: string;
  defaultRounds: CompetitionRoundConfig[];
  creditPolicy: EventCreditPolicy;
}

export interface EventTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  status: 'draft' | 'published' | 'archived';
  isStarterPreset?: boolean;
  definition: EventTemplateDefinition;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type FormPurpose = 'registration' | 'submission' | 'feedback' | 'attendance' | 'judging';

export type FormFieldType =
  | 'short_text'
  | 'long_text'
  | 'email'
  | 'phone'
  | 'number'
  | 'date'
  | 'dropdown'
  | 'multiple_choice'
  | 'checkboxes'
  | 'file_upload'
  | 'consent'
  | 'section_heading';

export interface FormFieldValidation {
  minLength?: number;
  maxLength?: number;
  minValue?: number;
  maxValue?: number;
  allowedFileTypes?: Array<'pdf' | 'doc' | 'image' | 'text'>;
  maxFileSizeMb?: number;
  patternHint?: string;
}

export interface FormFieldConfig {
  id: string;
  type: FormFieldType;
  label: string;
  helpText?: string;
  placeholder?: string;
  required: boolean;
  options?: string[];
  validation?: FormFieldValidation;
  containsPersonalData?: boolean;
  sortOrder: number;
}

export interface FormSchemaDefinition {
  title: string;
  description: string;
  purpose: FormPurpose;
  collectMinimalPiiOnly: boolean;
  retentionDays: number;
  fields: FormFieldConfig[];
}

export interface FormDefinition {
  id: string;
  title: string;
  description: string;
  purpose: FormPurpose;
  eventId?: string;
  status: 'draft' | 'published' | 'archived';
  draft: FormSchemaDefinition;
  latestVersionNumber: number;
  latestPublishedVersionId?: string;
  latestPublishedSchema?: FormSchemaDefinition;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  publishedByUid?: string;
}

export interface FormVersion {
  id: string;
  formId: string;
  formTitle: string;
  purpose: FormPurpose;
  versionNumber: number;
  changeSummary: string;
  schema: FormSchemaDefinition;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  publishedAt: string;
  publishedByUid: string;
  publishedByName: string;
}

export interface FormResponse {
  id: string;
  formId: string;
  formTitle: string;
  formVersionId: string;
  formVersionNumber: number;
  purpose: FormPurpose;
  eventId?: string;
  roundId?: string;
  respondentUid: string;
  respondentName: string;
  participantCode?: string;
  answers: Record<string, unknown>;
  attachments?: AttachmentRef[];
  retentionExpiresAt?: string;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  createdAt: string;
}

export type RegistrationStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'waitlisted'
  | 'withdrawn'
  | 'eliminated';

export type AttendanceStatus = 'unmarked' | 'present' | 'absent' | 'excused';

export interface TeamMemberEntry {
  uid?: string;
  name: string;
  email?: string;
  participantCode: string;
  isLeader?: boolean;
}

export interface EventRegistration {
  id: string;
  eventId: string;
  eventTitle: string;
  uid: string;
  memberName: string;
  memberEmail: string;
  participantCode: string;
  uploadKey?: string;
  registrationType: 'individual' | 'team';
  teamName?: string;
  teamMembers?: TeamMemberEntry[];
  status: RegistrationStatus;
  attendanceStatus: AttendanceStatus;
  attendanceMarkedAt?: string;
  attendanceMarkedByUid?: string;
  qualifiedRoundIds: string[];
  eliminatedInRoundId?: string;
  formId?: string;
  formVersionId?: string;
  formVersionNumber?: number;
  answers: Record<string, unknown>;
  reviewNote?: string;
  reviewedByUid?: string;
  reviewedAt?: string;
  sessionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitionEntry {
  id: string;
  eventId: string;
  roundId: string;
  roundName: string;
  entryCode: string;
  anonymousJudging: boolean;
  displayLabel: string;
  registrationType: 'individual' | 'team';
  participantUid?: string;
  participantLabel?: string;
  submissionTitle: string;
  submissionSummary: string;
  externalLinks: string[];
  attachments: AttachmentRef[];
  formVersionId?: string;
  assignedJudgeUids: string[];
  qualificationStatus: 'submitted' | 'qualified' | 'eliminated' | 'winner' | 'runner_up' | 'third_place';
  submittedAt: string;
  updatedAt: string;
}

export interface EventEntryLink {
  id: string;
  eventId: string;
  roundId: string;
  entryId: string;
  entryCode: string;
  registrationId: string;
  participantUid: string;
  participantCode: string;
  participantName: string;
  teamName?: string;
  createdAt: string;
}

export interface JudgeScoreHistoryItem {
  criteriaScores: Record<string, number>;
  weightedTotal: number;
  rawTotal: number;
  comments?: string;
  reason?: string;
  actorUid: string;
  timestamp: string;
}

export interface JudgeScore {
  id: string;
  eventId: string;
  roundId: string;
  entryId: string;
  entryCode: string;
  judgeUid: string;
  judgeName: string;
  rubricId: string;
  rubricVersionId: string;
  rubricVersionNumber: number;
  criteriaScores: Record<string, number>;
  rawTotal: number;
  weightedTotal: number;
  comments?: string;
  status: 'submitted' | 'corrected';
  correctionReason?: string;
  submittedAt: string;
  updatedAt: string;
  history: JudgeScoreHistoryItem[];
}

export type CompetitionPlacement = 'winner' | 'runner_up' | 'third_place' | 'finalist' | 'participant';

export interface CompetitionRankingRow {
  rank: number;
  entryId: string;
  entryCode: string;
  registrationId?: string;
  participantUid?: string;
  participantCode?: string;
  displayName: string;
  teamName?: string;
  aggregatedScore: number;
  rawAverageScore: number;
  judgeCount: number;
  highestWeightedCriterionScore: number;
  scoreVariance: number;
  submittedAt: string;
  qualified: boolean;
  placement?: CompetitionPlacement;
  tieBrokenBy?: TieBreakerMethod | 'none';
}

export interface ResultCorrectionEntry {
  version: number;
  reason: string;
  editedByUid: string;
  editedByName: string;
  timestamp: string;
  previousRows: CompetitionRankingRow[];
}

export interface CompetitionResult {
  id: string;
  eventId: string;
  eventTitle: string;
  roundId?: string;
  roundName?: string;
  scope: 'round' | 'overall';
  status: 'draft' | 'approved' | 'published';
  rows: CompetitionRankingRow[];
  winnerEntryIds: string[];
  runnerUpEntryIds: string[];
  thirdPlaceEntryIds: string[];
  correctionVersion: number;
  lastCorrectionReason?: string;
  correctionHistory: ResultCorrectionEntry[];
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  publishedByUid?: string;
  publishedByName?: string;
  publishedAt?: string;
  creditsReleasedAt?: string;
  creditsReleasedByUid?: string;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}
