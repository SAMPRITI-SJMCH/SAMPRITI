export type UserRole = 'super_admin' | 'secretary' | 'member';

export type PermissionKey =
  | 'member_directory.manage'
  | 'membership.approve'
  | 'events.manage'
  | 'projects.manage'
  | 'tasks.manage'
  | 'tasks.view_all'
  | 'submissions.review'
  | 'credits.award'
  | 'announcements.manage'
  | 'calendar.manage'
  | 'meetings.propose'
  | 'meetings.schedule'
  | 'meetings.approve'
  | 'meetings.manage'
  | 'meetings.attendance'
  | 'meetings.minutes.prepare'
  | 'meetings.minutes.approve'
  | 'meetings.rooms.manage'
  | 'meetings.records.export'
  | 'leadership.view'
  | 'contributions.submit'
  | 'contributions.review'
  | 'contributions.correct'
  | 'contributions.credits.approve'
  | 'reports.personal'
  | 'reports.team'
  | 'reports.project'
  | 'reports.institutional'
  | 'reports.approve'
  | 'reports.export'
  | 'reports.templates.manage'
  | 'certificates.prepare'
  | 'certificates.approve'
  | 'certificates.issue'
  | 'certificates.revoke'
  | 'certificates.templates.manage'
  | 'recognition.nominate'
  | 'recognition.approve'
  | 'letters.prepare'
  | 'letters.approve'
  | 'letters.issue'
  | 'letters.executive'
  | 'config.edit_draft'
  | 'cms.content.edit'
  | 'cms.pages.manage'
  | 'cms.publications.manage'
  | 'cms.board.manage'
  | 'cms.media.manage'
  | 'cms.publish'
  | 'continuity.backup'
  | 'continuity.recovery'
  | 'continuity.assets'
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

export interface MemberWorkspacePreferences {
  preferredMyWorkLayout?: 'list' | 'kanban';
  preferredDashboardTab?: 'daily' | 'society';
  preferredCalendarView?: CalendarViewMode;
  preferredCalendarScope?: CalendarScope;
  preferredCalendarFirstDay?: 0 | 1;
}

export interface MemberNotificationPreferences {
  taskUpdates: boolean;
  projectDiscussions: boolean;
  mentions: boolean;
  eventUpdates: boolean;
  creditUpdates: boolean;
  generalAnnouncements: boolean;
  updatedAt?: string;
}

export interface MemberProfile {
  uid: string;
  name: string;
  preferredName?: string;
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
  workspacePrefs?: MemberWorkspacePreferences;
  notificationPrefs?: MemberNotificationPreferences;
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
  provider?: 'drive';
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

export interface TaskSubtaskItem {
  id: string;
  title: string;
  assignedUid?: string;
  completed: boolean;
  completedByUid?: string;
  completedAt?: string;
}

export interface SocietyTask {
  id: string;
  title: string;
  description: string;
  instructions?: string;
  eventId?: string;
  projectId?: string;
  milestoneId?: string;
  dependsOnTaskIds?: string[];
  isRequiredForCompletion?: boolean;
  subtasks?: TaskSubtaskItem[];
  taskCompleted?: boolean;
  teamId?: string;
  teamName?: string;
  leaderUid?: string;
  reviewerUids?: string[];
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
  projectId?: string;
  milestoneId?: string;
  workflowVersionId?: string;
  stageId?: string;
  stageLabel?: string;
  checklistAcknowledged?: boolean;
  memberUid: string;
  memberName: string;
  teamName?: string;
  isTeamLeaderSubmission?: boolean;
  taskLeaderUid?: string;
  taskReviewerUids?: string[];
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
  projectId?: string;
  milestoneId?: string;
  reason: string;
  issuedByUid: string;
  issuedByRole: UserRole;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  createdAt: string;
}

export type AnnouncementPriority = 'general' | 'important' | 'urgent';

export type AnnouncementAudienceScope = 'all_members' | 'staff_only' | 'project_participants';

export interface SocietyAnnouncement {
  id: string;
  title: string;
  body: string;
  category: string;
  eventId?: string;
  pinned: boolean;
  priority?: AnnouncementPriority;
  requireAcknowledgement?: boolean;
  acknowledgementDeadline?: string;
  audienceScope?: AnnouncementAudienceScope;
  audienceProjectId?: string;
  audienceProjectTitle?: string;
  announcementVersion?: number;
  lastRevisedAt?: string;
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

export interface AnnouncementAcknowledgement {
  id: string;
  announcementId: string;
  announcementVersion: number;
  uid: string;
  memberName: string;
  memberDesignation?: string;
  acknowledgedAt: string;
}

export type NotificationCategory =
  | 'tasks'
  | 'projects'
  | 'reviews'
  | 'announcements'
  | 'events'
  | 'mentions'
  | 'credits'
  | 'administration';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export type NotificationType =
  | 'task_assigned'
  | 'task_reassigned'
  | 'deadline_reminder'
  | 'deadline_changed'
  | 'task_overdue'
  | 'task_cancelled'
  | 'dependency_resolved'
  | 'submission_received'
  | 'submission_under_review'
  | 'submission_approved'
  | 'submission_revision'
  | 'submission_rejected'
  | 'review_requested'
  | 'review_reassigned'
  | 'review_escalated'
  | 'project_created'
  | 'project_status_changed'
  | 'project_milestone_completed'
  | 'project_team_assigned'
  | 'project_blocker'
  | 'project_announcement'
  | 'project_completed'
  | 'mention'
  | 'credit_adjusted'
  | 'announcement'
  | 'announcement_required'
  | 'event_update'
  | 'competition_result'
  | 'calendar_reminder'
  | 'schedule_updated'
  | 'schedule_cancelled'
  | 'schedule_invited'
  | 'meeting_invited'
  | 'meeting_proposal_decision'
  | 'meeting_rescheduled'
  | 'meeting_cancelled'
  | 'meeting_rsvp_reminder'
  | 'meeting_agenda_published'
  | 'meeting_attendance_opened'
  | 'meeting_minutes_review'
  | 'meeting_minutes_approved'
  | 'meeting_action_assigned'
  | 'reminder_due'
  | 'role_changed'
  | 'governance';

export interface PortalNotification {
  id: string;
  recipientUid: string;
  type: NotificationType;
  category?: NotificationCategory;
  priority?: NotificationPriority;
  title: string;
  body: string;
  actionRoute: string;
  read: boolean;
  readAt?: string;
  archived?: boolean;
  archivedAt?: string;
  isMandatory?: boolean;
  actorUid?: string;
  actorName?: string;
  sourceType?: 'task' | 'submission' | 'project' | 'announcement' | 'event' | 'credit' | 'member' | 'meeting' | 'meeting_action_item' | 'system';
  sourceId?: string;
  derived?: boolean;
  createdAt: string;
  dedupeKey?: string;
}

export interface PortalActivityItem {
  id: string;
  scope: 'society' | 'project' | 'personal';
  category: 'tasks' | 'projects' | 'reviews' | 'announcements' | 'events' | 'credits' | 'members';
  title: string;
  description: string;
  actorName?: string;
  projectId?: string;
  projectTitle?: string;
  actionRoute: string;
  timestamp: string;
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
    | 'competition'
    | 'website'
    | 'page'
    | 'publication'
    | 'board'
    | 'media'
    | 'project';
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
  | 'my_work'
  | 'reviews'
  | 'events'
  | 'tasks'
  | 'projects'
  | 'calendar'
  | 'meetings'
  | 'leadership'
  | 'contributions'
  | 'reports'
  | 'members'
  | 'profile'
  | 'credits'
  | 'leaderboard'
  | 'announcements'
  | 'notifications'
  | 'documents'
  | 'recognition'
  | 'letters'
  | 'admin';

export type DashboardSectionKey =
  | 'welcome'
  | 'my_day'
  | 'upcoming_schedule'
  | 'stats'
  | 'my_projects'
  | 'quick_actions'
  | 'announcements'
  | 'society_overview';

export interface DashboardConfigSettings {
  welcomeMessage?: string;
  operationalTimezone: string;
  upcomingDeadlineWindowDays: number;
  recentAnnouncementCount: number;
  defaultMyWorkLayout: 'list' | 'kanban';
  sectionOrder: DashboardSectionKey[];
  visibleSections: Record<DashboardSectionKey, boolean>;
  quickActions: {
    showMemberShortcuts: boolean;
    showReviewerShortcuts: boolean;
    showLeaderShortcuts: boolean;
    showCoordinatorShortcuts: boolean;
    showAdminShortcuts: boolean;
  };
}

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

export interface InstitutionalDesignationConfig {
  id: string;
  label: string;
  description?: string;
  status: 'active' | 'archived';
  sortOrder: number;
}

export interface PublishedPortalConfiguration {
  submissionStorage?: { enabled: boolean; maxFileBytes: number; maxFiles: number; formats: string[] };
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
    designationItems?: InstitutionalDesignationConfig[];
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
  dashboardPreferences?: DashboardConfigSettings;
  calendarConfig?: CalendarConfigSettings;
  meetingConfig?: MeetingConfigSettings;
  leadershipConfig?: LeadershipConfigSettings;
  contributionConfig?: ContributionConfigSettings;
  reportConfig?: ReportConfigSettings;
  credentialsConfig?: CredentialsConfigSettings;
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
  verificationMode?: 'spark_client_preview' | 'server_verified';
  authorityVerified?: boolean;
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

// =========================================================================
// Stage 2.5 — Website CMS, Visual Page Builder, Publications, Board & Media
// =========================================================================

export type CmsBlockType =
  | 'hero_banner'
  | 'image_carousel'
  | 'rich_text'
  | 'image_text'
  | 'info_cards'
  | 'stats_counters'
  | 'publications_showcase'
  | 'editorial_board'
  | 'faculty_advisors'
  | 'upcoming_events'
  | 'published_results'
  | 'photo_gallery'
  | 'achievements_showcase'
  | 'timeline'
  | 'faq'
  | 'notice_banner'
  | 'contact_info'
  | 'cta_buttons'
  | 'divider_spacer';

export type WebsitePageTemplateId =
  | 'homepage'
  | 'about'
  | 'publications'
  | 'editorial_board'
  | 'events'
  | 'achievements'
  | 'gallery'
  | 'contact'
  | 'custom';

export type WebsiteThemePresetId =
  | 'navy_cream_institutional'
  | 'royal_ivory_journal'
  | 'clinical_slate_modern'
  | 'deep_burgundy_heritage';

export type WebsiteTypographyId =
  | 'serif_classic'
  | 'editorial_georgia'
  | 'modern_sans'
  | 'academic_paired';

export type CmsPublishStatus = 'draft' | 'published' | 'archived';

export interface CmsSectionAppearance {
  tone: 'default' | 'beige' | 'navy' | 'white' | 'highlight';
  alignment: 'left' | 'center';
  spacing: 'compact' | 'normal' | 'spacious';
  maxWidth: 'narrow' | 'standard' | 'wide';
}

export interface CmsSectionBlock {
  id: string;
  type: CmsBlockType;
  visible: boolean;
  sortOrder: number;
  heading?: string;
  subheading?: string;
  appearance: CmsSectionAppearance;
  schemaVersion: number;
  settings: Record<string, unknown>;
}

export interface WebsitePageSeo {
  metaTitle?: string;
  metaDescription?: string;
  socialImageAssetId?: string;
  socialImageUrl?: string;
  canonicalPath?: string;
  noIndex?: boolean;
}

export interface WebsitePage {
  id: string;
  title: string;
  slug: string;
  templateId: WebsitePageTemplateId;
  isHomepage: boolean;
  status: CmsPublishStatus;
  showInNav: boolean;
  navOrder: number;
  seo: WebsitePageSeo;
  draftSections: CmsSectionBlock[];
  latestPublishedVersionId?: string;
  latestPublishedVersionNumber: number;
  latestPublishedSections?: CmsSectionBlock[];
  latestPublishedSeo?: WebsitePageSeo;
  draftRevision: number;
  lastEditedByUid?: string;
  lastEditedByName?: string;
  lastEditedAt?: string;
  publishedAt?: string;
  publishedByUid?: string;
  archivedAt?: string;
  archivedByUid?: string;
  sessionId?: string;
  sessionLabel?: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebsitePageVersion {
  id: string;
  pageId: string;
  pageTitle: string;
  slug: string;
  templateId: WebsitePageTemplateId;
  isHomepage: boolean;
  versionNumber: number;
  schemaVersion: number;
  sections: CmsSectionBlock[];
  seo: WebsitePageSeo;
  changeSummary: string;
  publishedAt: string;
  publishedByUid: string;
  publishedByName: string;
}

export interface WebsiteNavChildItem {
  id: string;
  label: string;
  linkType: 'internal_page' | 'external_url';
  pageId?: string;
  slug?: string;
  url?: string;
  visible: boolean;
  openInNewTab?: boolean;
}

export interface WebsiteNavItem {
  id: string;
  label: string;
  linkType: 'internal_page' | 'external_url';
  pageId?: string;
  slug?: string;
  url?: string;
  visible: boolean;
  sortOrder: number;
  openInNewTab?: boolean;
  children?: WebsiteNavChildItem[];
}

export interface WebsiteAppearanceSettings {
  siteTitle: string;
  tagline: string;
  institutionName: string;
  logoAssetId?: string;
  logoUrl?: string;
  faviconAssetId?: string;
  faviconUrl?: string;
  themePreset: WebsiteThemePresetId;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  typography: WebsiteTypographyId;
  headerStyle: 'institutional_bar' | 'centered_journal' | 'compact';
  showDraftNoticeBanner?: boolean;
  footerSummary: string;
  copyrightText: string;
  socialLinks: Array<{
    id: string;
    platform: 'website' | 'instagram' | 'linkedin' | 'youtube' | 'x' | 'email';
    label: string;
    url: string;
  }>;
  contactInfo: {
    email: string;
    address: string;
    officeHours?: string;
  };
}

export interface WebsiteSeoGlobalSettings {
  titleTemplate: string;
  defaultDescription: string;
  canonicalBaseUrl: string;
  defaultSocialImageAssetId?: string;
  defaultSocialImageUrl?: string;
  allowIndexing: boolean;
  robotsPolicy: 'index,follow' | 'noindex,nofollow';
}

export interface WebsitePublicFeedSelections {
  featuredEventIds: string[];
  featuredAnnouncementIds: string[];
  featuredPublicationIds: string[];
  featuredBoardIds: string[];
  featuredAchievementIds: string[];
  featuredResultIds: string[];
  publicRegistrationEnabled: false;
}

export interface WebsiteDraftConfig {
  id: string;
  schemaVersion: number;
  homepagePageId: string;
  appearance: WebsiteAppearanceSettings;
  navigation: WebsiteNavItem[];
  seo: WebsiteSeoGlobalSettings;
  publicFeeds: WebsitePublicFeedSelections;
  baseReleaseNumber: number;
  draftRevision: number;
  dirtySections: string[];
  lastEditedByUid: string;
  lastEditedByName?: string;
  lastEditedAt: string;
}

export interface WebsiteReleasePageSnapshot {
  pageId: string;
  title: string;
  slug: string;
  templateId: WebsitePageTemplateId;
  isHomepage: boolean;
  pageVersionId: string;
  pageVersionNumber: number;
  seo: WebsitePageSeo;
  sections: CmsSectionBlock[];
}

export interface WebsiteRelease {
  id: string;
  siteId: string;
  schemaVersion: number;
  releaseNumber: number;
  homepagePageId: string;
  homepageSlug: string;
  appearance: WebsiteAppearanceSettings;
  navigation: WebsiteNavItem[];
  seo: WebsiteSeoGlobalSettings;
  publicFeeds: WebsitePublicFeedSelections;
  pages: WebsiteReleasePageSnapshot[];
  sitemapEntries: Array<{
    pageId: string;
    slug: string;
    title: string;
    isHomepage: boolean;
    noIndex: boolean;
    updatedAt: string;
  }>;
  referencedMediaAssetIds: string[];
  changeSummary: string;
  rolledBackFromReleaseId?: string;
  publishedByUid: string;
  publishedByName: string;
  publishedAt: string;
}

export interface WebsitePublishedManifest {
  id: string;
  schemaVersion: number;
  currentReleaseId: string;
  currentReleaseNumber: number;
  homepagePageId: string;
  homepageSlug: string;
  appearance: WebsiteAppearanceSettings;
  navigation: WebsiteNavItem[];
  seo: WebsiteSeoGlobalSettings;
  publicFeeds: WebsitePublicFeedSelections;
  publishedPageSlugs: string[];
  sitemapEntries: WebsiteRelease['sitemapEntries'];
  referencedMediaAssetIds: string[];
  publishedByUid: string;
  publishedByName: string;
  publishedAt: string;
}

export type PublicationCategoryId =
  | 'annual_magazine'
  | 'journal_issue'
  | 'newsletter'
  | 'article'
  | 'research_publication'
  | string;

export interface SocietyPublication {
  id: string;
  title: string;
  category: PublicationCategoryId;
  categoryLabel: string;
  volume?: string;
  issueNumber?: string;
  publicationDate: string;
  description: string;
  coverImageAssetId?: string;
  coverImageUrl?: string;
  pdfSourceType: 'media_asset' | 'external_url' | 'none';
  pdfAssetId?: string;
  pdfUrl?: string;
  authors: string[];
  tableOfContents: Array<{
    id: string;
    title: string;
    authors: string;
    pageRange?: string;
  }>;
  featured: boolean;
  status: CmsPublishStatus;
  sessionId?: string;
  sessionLabel?: string;
  createdByUid: string;
  updatedByUid?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type EditorialBoardGroupType =
  | 'office_bearers'
  | 'faculty_advisors'
  | 'editorial_committee'
  | 'student_editors'
  | 'custom';

export interface PublicBoardMemberEntry {
  id: string;
  importedFromUid?: string;
  displayName: string;
  publicDesignation: string;
  departmentOrBatch?: string;
  groupType: EditorialBoardGroupType;
  groupLabel: string;
  bio: string;
  photoAssetId?: string;
  photoUrl?: string;
  publicEmail?: string;
  sortOrder: number;
  approvedForPublicDisplay: boolean;
}

export interface EditorialBoard {
  id: string;
  title: string;
  description?: string;
  sessionId: string;
  sessionLabel: string;
  isCurrentBoard: boolean;
  status: CmsPublishStatus;
  members: PublicBoardMemberEntry[];
  createdByUid: string;
  updatedByUid?: string;
  publishedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type MediaAssetType =
  | 'image'
  | 'logo'
  | 'banner'
  | 'event_photo'
  | 'publication_pdf'
  | 'document';

export interface MediaAsset {
  id: string;
  title: string;
  assetType: MediaAssetType;
  folder: string;
  caption?: string;
  altText: string;
  attribution?: string;
  status: CmsPublishStatus;
  sourceType: 'storage' | 'external_url';
  storagePath?: string;
  url: string;
  contentType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  compressedClientSide?: boolean;
  usedByPages: string[];
  usedByPublications: string[];
  usedByBoards: string[];
  activePublishedReleaseRefs: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
}

export interface PublicAnnouncementProjection {
  id: string;
  sourceAnnouncementId?: string;
  title: string;
  summary: string;
  category: string;
  pinned: boolean;
  publishedAt: string;
  sessionId?: string;
  sessionLabel?: string;
  approvedByUid: string;
  updatedAt: string;
}

export interface PublicAchievementProjection {
  id: string;
  title: string;
  recipientLabel: string;
  category: string;
  description: string;
  awardedDate: string;
  imageAssetId?: string;
  imageUrl?: string;
  featured: boolean;
  sessionId?: string;
  sessionLabel?: string;
  approvedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCompetitionResultProjection {
  id: string;
  sourceResultId: string;
  eventId: string;
  eventTitle: string;
  roundName?: string;
  scope: 'round' | 'overall';
  publishedAt: string;
  sessionId?: string;
  sessionLabel?: string;
  winners: Array<{
    rank: number;
    displayName: string;
    placement?: string;
    teamName?: string;
  }>;
  approvedByUid: string;
  updatedAt: string;
}

// ============================================================================
// STAGE 2.6 — INSTITUTIONAL CONTINUITY, BACKUP, RECOVERY & HANDOVER TYPES
// ============================================================================

export type BackupCategoryId =
  | 'config_branding'
  | 'members_roles'
  | 'academic_sessions'
  | 'events_competitions'
  | 'tasks_workflows'
  | 'projects_planning'
  | 'meetings_governance'
  | 'calendar_communications'
  | 'contributions_reports'
  | 'forms_registrations'
  | 'credits_achievements'
  | 'website_content'
  | 'publications_boards'
  | 'media_metadata'
  | 'credentials_recognition';

export type BackupFormat = 'json' | 'csv';

export interface BackupManifest {
  backupId: string;
  backupSchemaVersion: number;
  projectId: string;
  societyId: string;
  exportedAt: string;
  exportedByUid: string;
  exportedByEmail: string;
  format: BackupFormat;
  categories: BackupCategoryId[];
  includePrivateContacts: boolean;
  includedCollections: string[];
  excludedData: string[];
  recordCounts: Record<string, number>;
  totalRecords: number;
  checksumSha256: string;
  scopeDisclaimer: string;
}

export interface BackupBundle {
  manifest: BackupManifest;
  data: Record<string, Array<Record<string, unknown>>>;
}

export interface BackupRecord {
  id: string;
  schemaVersion: number;
  format: BackupFormat;
  categories: BackupCategoryId[];
  includePrivateContacts: boolean;
  includedCollections: string[];
  excludedData: string[];
  recordCounts: Record<string, number>;
  totalRecords: number;
  checksumSha256: string;
  createdByUid: string;
  createdByEmail: string;
  createdAt: string;
  notes?: string;
}

export type RecoveryStatus = 'in_progress' | 'completed' | 'failed' | 'aborted';

export interface RecoveryConflict {
  collection: string;
  docId: string;
  reason: string;
  liveRevision?: string;
  backupRevision?: string;
}

export interface RecoveryPreview {
  valid: boolean;
  errors: string[];
  warnings: string[];
  compatibilityIssues: string[];
  checksumVerified: boolean;
  schemaVersion: number;
  restorableItems: Array<{
    collection: string;
    docId: string;
    label: string;
    targetMode: 'draft' | 'merge_non_destructive';
    action: 'create_draft' | 'update_draft';
  }>;
  protectedSkippedItems: Array<{
    collection: string;
    count: number;
    reason: string;
  }>;
  conflicts: RecoveryConflict[];
}

export interface RecoveryLogEntry {
  id: string;
  backupId: string;
  backupSchemaVersion: number;
  backupChecksumSha256: string;
  status: RecoveryStatus;
  restoredTargets: string[];
  skippedTargets: string[];
  conflictsCount: number;
  actorUid: string;
  actorEmail: string;
  startedAt: string;
  completedAt?: string;
  errorMessage?: string;
}

export type InstitutionalHealthSeverity = 'verified' | 'warning' | 'deferred';

export interface InstitutionalHealthCheck {
  id: string;
  label: string;
  severity: InstitutionalHealthSeverity;
  summary: string;
  detail: string;
  actionSection?: string;
}

export interface InstitutionalHealthReport {
  generatedAt: string;
  runtimeModeLabel: string;
  checks: InstitutionalHealthCheck[];
  deferredCapabilities: string[];
}

export interface HandoverChecklistItem {
  id: string;
  category: 'outgoing' | 'incoming' | 'technical' | 'governance';
  label: string;
  description: string;
  completed: boolean;
  completedAt?: string;
  completedByUid?: string;
  linkedSection?: string;
}

export interface HandoverRecord {
  id: string;
  sessionId: string;
  sessionLabel: string;
  outgoingUid: string;
  outgoingEmail: string;
  incomingUid?: string;
  incomingEmail?: string;
  status: 'in_progress' | 'completed';
  checklist: HandoverChecklistItem[];
  verifiedBackupId?: string;
  verifiedBackupAt?: string;
  assetRegisterReviewedAt?: string;
  websiteReviewedAt?: string;
  rolloverCompleted?: boolean;
  successionCompleted?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  completedByUid?: string;
}

export type InstitutionalAssetCategory =
  | 'official_email'
  | 'domain'
  | 'registrar'
  | 'hosting'
  | 'firebase_project'
  | 'git_repository'
  | 'media_storage'
  | 'subscription_renewal'
  | 'institutional_contact';

export interface InstitutionalAssetRecord {
  id: string;
  category: InstitutionalAssetCategory;
  name: string;
  identifier: string;
  provider: string;
  authorityScope:
    | 'app_super_admin'
    | 'firebase_iam_owner'
    | 'domain_registrar_owner'
    | 'git_repo_owner'
    | 'institutional_official';
  ownerOrCustodian: string;
  contactEmail?: string;
  renewalCycle?: string;
  nextRenewalDate?: string;
  maintenanceUrl?: string;
  maintenanceNotes: string;
  createdByUid: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type InstitutionalExportModeId =
  | 'public_website_with_cms'
  | 'standalone_static_snapshot'
  | 'portal_cms_source'
  | 'institutional_database_export'
  | 'available_media_files'
  | 'complete_recovery_package';

export type InstitutionalExportAvailability =
  | 'implemented_client_export'
  | 'partial_client_plus_trusted_runner'
  | 'restricted_trusted_packager_required';

export interface InstitutionalExportManifest {
  id: string;
  exportSchemaVersion: number;
  mode: InstitutionalExportModeId;
  availabilityStatus: InstitutionalExportAvailability;
  portalSubdomain: string;
  originalWebsiteDomain: string;
  gitRepositoryRef: string;
  gitCheckpointTag: string;
  cmsReleaseId?: string;
  cmsReleaseNumber?: number;
  checksumSha256: string;
  checksumScopeNote: string;
  fileInventory: Array<{
    path: string;
    category: string;
    included: boolean;
    note?: string;
  }>;
  dependencyManifest: Record<string, string>;
  recoveryInstructions: string[];
  exportedAt: string;
  exportedByUid: string;
  exportedByEmail: string;
}

// ==========================================
// Phase 5C — Project Management Engine Types
// ==========================================

export type ProjectLifecycleStatus =
  | 'draft'
  | 'planned'
  | 'active'
  | 'on_hold'
  | 'under_final_review'
  | 'completed'
  | 'archived';

export type ProjectMilestoneStatus = 'planned' | 'in_progress' | 'completed';

export type ProjectUpdateVisibility = 'all_participants' | 'coordinators_and_leaders';

export type ProjectUpdateKind = 'update' | 'comment' | 'announcement' | 'handoff' | 'blocker';

export interface ProjectTeamAllocation {
  teamId: string;
  teamName: string;
  roleDescription?: string;
  leaderUid: string;
  memberUids: string[];
}

export interface ProjectFinalApprovalRecord {
  approvedByUid: string;
  approvedByName: string;
  approvedAt: string;
  notes: string;
}

export interface ProjectTeamAggregateProgress {
  teamId: string;
  totalTasks: number;
  requiredTasks: number;
  completedRequiredTasks: number;
  blockedTasks: number;
}

export interface ProjectAggregateSummary {
  revision?: number;
  totalTasks: number;
  requiredTasks: number;
  completedRequiredTasks: number;
  blockedTasks: number;
  teamAggregates: Record<string, ProjectTeamAggregateProgress>;
  updatedAt: string;
}

export interface SocietyProject {
  id: string;
  title: string;
  description: string;
  objectives: string[];
  completedObjectiveIndices?: number[];
  category: string;
  status: ProjectLifecycleStatus;
  startDate: string;
  deadline: string;
  coordinatorUids: string[];
  teams: ProjectTeamAllocation[];
  leaderUids: string[];
  participantMemberUids: string[];
  progressSummary?: ProjectAggregateSummary;
  linkedEventId?: string;
  linkedPublicationId?: string;
  templateId?: string;
  duplicatedFromProjectId?: string;
  sessionId?: string;
  sessionLabel?: string;
  configVersionId?: string;
  configVersionNumber?: number;
  finalApproval?: ProjectFinalApprovalRecord;
  completedAt?: string;
  archivedAt?: string;
  archivedByUid?: string;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMilestone {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  sortOrder: number;
  startDate?: string;
  dueDate: string;
  status: ProjectMilestoneStatus;
  teamIds: string[];
  dependsOnMilestoneIds: string[];
  sessionId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectUpdate {
  id: string;
  projectId: string;
  kind: ProjectUpdateKind;
  visibility: ProjectUpdateVisibility;
  teamId?: string;
  teamName?: string;
  title?: string;
  body: string;
  mentionedUids?: string[];
  authorUid: string;
  authorName: string;
  authorDesignation?: string;
  createdAt: string;
  editedAt?: string;
}

export interface ProjectTemplateMilestoneBlueprint {
  key: string;
  title: string;
  description?: string;
  sortOrder: number;
  offsetStartDays: number;
  offsetDueDays: number;
  teamKeys: string[];
  dependsOnMilestoneKeys: string[];
}

export interface ProjectTemplateTeamBlueprint {
  key: string;
  name: string;
  roleDescription: string;
}

export interface ProjectTemplateTaskBlueprint {
  key: string;
  title: string;
  description: string;
  instructions?: string;
  milestoneKey: string;
  teamKey: string;
  workflowTemplateId?: string;
  priority: TaskPriority;
  defaultCredits: number;
  isRequiredForCompletion: boolean;
  offsetDueDays: number;
  dependsOnTaskKeys: string[];
  subtasks: string[];
}

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  objectives: string[];
  status: 'draft' | 'published' | 'archived';
  teamBlueprints: ProjectTemplateTeamBlueprint[];
  milestoneBlueprints: ProjectTemplateMilestoneBlueprint[];
  taskBlueprints: ProjectTemplateTaskBlueprint[];
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

// =========================================================
// Phase 5D.2B — Unified Calendar, Recurrence, Reminders & Academic Planning
// =========================================================

export type CalendarViewMode = 'month' | 'week' | 'day' | 'agenda';

export type CalendarScope =
  | 'my_calendar'
  | 'society_calendar'
  | 'project_calendar'
  | 'team_calendar'
  | 'leadership_calendar';

export type CalendarEventVisibility =
  | 'all_members'
  | 'team_and_project'
  | 'leadership_only'
  | 'selected_participants';

export type CalendarEventStatus =
  | 'draft'
  | 'published'
  | 'rescheduled'
  | 'cancelled'
  | 'archived';

export type RecurrenceFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurrenceRule {
  freq: RecurrenceFrequency;
  interval: number;
  /** 0 = Sunday .. 6 = Saturday */
  weekdays?: number[];
  endType: 'never' | 'date' | 'count';
  endDate?: string;
  maxOccurrences?: number;
}

export interface RecurrenceExceptionEntry {
  action: 'cancelled' | 'modified';
  title?: string;
  startAt?: string;
  endAt?: string;
  location?: string;
  notes?: string;
  reason?: string;
  updatedAt?: string;
}

export interface CalendarHistoryEntry {
  action: 'created' | 'updated' | 'rescheduled' | 'cancelled' | 'archived' | 'series_split';
  actorUid: string;
  actorName: string;
  note?: string;
  timestamp: string;
}

/**
 * Clean Phase 5D.2C integration stub allowing calendar schedules to link to formal meetings later
 * without implementing full meeting minutes or attendance management in Phase 5D.2B.
 */
export interface CalendarMeetingIntegrationHook {
  meetingId?: string;
  agendaStatus?: 'none' | 'planned' | 'linked';
}

export interface CalendarEventRecord {
  id: string;
  title: string;
  description: string;
  category: string;
  color: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  isMultiDay: boolean;
  timezone: string;
  location?: string;
  meetingUrl?: string;
  priority: TaskPriority;
  organizerUid: string;
  organizerName: string;
  participantUids: string[];
  projectId?: string;
  projectTitle?: string;
  teamId?: string;
  teamName?: string;
  visibility: CalendarEventVisibility;
  status: CalendarEventStatus;
  reminderIntervalsMinutes: number[];
  recurrence?: RecurrenceRule | null;
  exceptions?: Record<string, RecurrenceExceptionEntry>;
  parentSeriesId?: string;
  sessionId?: string;
  sessionLabel?: string;
  meetingRef?: CalendarMeetingIntegrationHook;
  history: CalendarHistoryEntry[];
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface PersonalReminder {
  id: string;
  ownerUid: string;
  title: string;
  notes?: string;
  dueDate: string;
  dueTime?: string;
  startAt: string;
  allDay: boolean;
  priority: TaskPriority;
  completed: boolean;
  completedAt?: string;
  snoozedUntil?: string;
  recurrence?: RecurrenceRule | null;
  exceptions?: Record<string, RecurrenceExceptionEntry>;
  reminderIntervalsMinutes: number[];
  sessionId?: string;
  createdAt: string;
  updatedAt: string;
}

export type AcademicPolicyKind =
  | 'exam_period'
  | 'holiday'
  | 'college_event'
  | 'restricted_window'
  | 'publication_window';

export interface AcademicRestrictionPolicy {
  id: string;
  title: string;
  kind: AcademicPolicyKind;
  startDate: string;
  endDate: string;
  severity: 'advisory' | 'restricted';
  targetBatches: string[];
  notes?: string;
  enabled: boolean;
}

export interface CalendarCategoryConfig {
  id: string;
  label: string;
  color: string;
  enabled: boolean;
  sortOrder: number;
}

export interface CalendarConfigSettings {
  defaultView: CalendarViewMode;
  firstDayOfWeek: 0 | 1;
  defaultReminderIntervals: number[];
  defaultVisibility: CalendarEventVisibility;
  allowCoordinatorProjectScheduling: boolean;
  locations: string[];
  categories: CalendarCategoryConfig[];
  academicPolicies: AcademicRestrictionPolicy[];
}

export type CalendarSourceType =
  | 'task_deadline'
  | 'revision_deadline'
  | 'review_responsibility'
  | 'project_start'
  | 'project_target'
  | 'project_milestone'
  | 'society_event'
  | 'registration_window'
  | 'competition_round'
  | 'judging_window'
  | 'publication_release'
  | 'announcement_deadline'
  | 'academic_session'
  | 'academic_policy'
  | 'custom_schedule'
  | 'personal_reminder';

export interface UnifiedCalendarItem {
  id: string;
  sourceId: string;
  occurrenceDateKey?: string;
  isRecurringInstance?: boolean;
  sourceType: CalendarSourceType;
  title: string;
  description?: string;
  category: string;
  color: string;
  startAt: string;
  endAt: string;
  allDay: boolean;
  isMultiDay: boolean;
  timezone: string;
  location?: string;
  meetingUrl?: string;
  priority: TaskPriority;
  statusLabel: string;
  isCompleted: boolean;
  isCancelledOrArchived: boolean;
  visibilityLabel: string;
  scopeTags: CalendarScope[];
  projectId?: string;
  projectTitle?: string;
  teamId?: string;
  teamName?: string;
  eventId?: string;
  sessionId?: string;
  sessionLabel?: string;
  organizerName?: string;
  participantUids?: string[];
  actionRoute: string;
  editableCustomEvent?: CalendarEventRecord;
  editableReminder?: PersonalReminder;
}

export interface CalendarConflictWarning {
  id: string;
  kind: 'schedule_overlap' | 'workload_warning' | 'academic_restriction' | 'dependency_warning';
  severity: 'warning' | 'critical';
  title: string;
  details: string;
  conflictingItemId?: string;
}

// =========================================================================
// PHASE 5D.2C — MEETING MANAGEMENT, ATTENDANCE, ROOMS & RECORDS
// =========================================================================

export type MeetingStatus =
  | 'draft'
  | 'proposed'
  | 'awaiting_approval'
  | 'changes_requested'
  | 'approved'
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'minutes_pending'
  | 'minutes_under_review'
  | 'finalized'
  | 'archived'
  | 'cancelled'
  | 'rejected';

export type MeetingFormat = 'physical' | 'online' | 'hybrid';

export type MeetingVisibility =
  | 'all_members'
  | 'invited_only'
  | 'project_and_team'
  | 'executive_only';

export type MeetingAttendanceSessionStatus = 'not_opened' | 'open' | 'closed' | 'finalized';

export type MeetingMinutesStatus =
  | 'not_started'
  | 'draft'
  | 'under_review'
  | 'changes_requested'
  | 'approved'
  | 'finalized';

export type MinutesApprovalWorkflowMode =
  | 'single_approver'
  | 'secretary_only'
  | 'super_admin_only'
  | 'joint_secretary_super_admin'
  | 'sequential'
  | 'committee';

export type MeetingAudienceType =
  | 'entire_society'
  | 'selected_teams'
  | 'project_participants'
  | 'individual_members'
  | 'office_bearers';

export type MeetingRsvpResponse = 'attending' | 'tentative' | 'unable' | 'awaiting';

export type MeetingAttendanceStatus =
  | 'present'
  | 'absent'
  | 'late'
  | 'excused'
  | 'pending_verification'
  | 'left_early';

export type MeetingAttendanceMethod = 'manual' | 'qr_checkin' | 'organizer_verified';

export type MeetingResolutionStatus =
  | 'proposed'
  | 'approved'
  | 'rejected'
  | 'deferred'
  | 'in_progress'
  | 'implemented'
  | 'superseded';

export interface MeetingAgendaItem {
  id: string;
  title: string;
  description?: string;
  presenterUid?: string;
  presenterName?: string;
  responsibleTeamId?: string;
  responsibleTeamName?: string;
  estimatedMinutes: number;
  priority: TaskPriority;
  supportingLinks: string[];
  discussionNotes?: string;
  decisionRequired: boolean;
  linkedResolutionId?: string;
  linkedResolutionRef?: string;
  linkedProjectId?: string;
  linkedTaskId?: string;
  status: 'pending' | 'completed' | 'deferred';
  suggestedByUid?: string;
  suggestedByName?: string;
  approvalState: 'approved' | 'suggested' | 'rejected';
  sortOrder: number;
}

export interface MeetingAttendanceCreditPolicy {
  enabled: boolean;
  maxCredits: number;
  presentCredits: number;
  lateCredits: number;
  excusedCredits: number;
  minMinutesRequired?: number;
  approverRole: 'super_admin' | 'secretary' | 'designated_approver';
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  releasedAt?: string;
  releasedByUid?: string;
}

export interface MeetingHistoryEntry {
  action:
    | 'created'
    | 'proposed'
    | 'changes_requested'
    | 'approved'
    | 'rejected'
    | 'scheduled'
    | 'rescheduled'
    | 'cancelled'
    | 'started'
    | 'completed'
    | 'agenda_published'
    | 'attendance_opened'
    | 'attendance_closed'
    | 'attendance_finalized'
    | 'credits_released'
    | 'minutes_submitted'
    | 'minutes_approved'
    | 'finalized'
    | 'archived';
  actorUid: string;
  actorName: string;
  note?: string;
  timestamp: string;
}

export interface MeetingRecord {
  id: string;
  referenceNumber: string;
  title: string;
  purpose: string;
  categoryId: string;
  categoryLabel: string;
  status: MeetingStatus;
  attendanceStatus: MeetingAttendanceSessionStatus;
  minutesStatus: MeetingMinutesStatus;
  format: MeetingFormat;
  visibility: MeetingVisibility;
  scheduledDateKey: string;
  startAt: string;
  endAt: string;
  timezone: string;
  roomId?: string;
  venueName: string;
  meetingUrl?: string;
  chairpersonUid?: string;
  chairpersonName?: string;
  organizerUid: string;
  organizerName: string;
  proposedByUid: string;
  proposedByName: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvalNote?: string;
  rejectionReason?: string;
  audienceType: MeetingAudienceType;
  invitedUids: string[];
  requiredUids: string[];
  optionalUids: string[];
  teamIds: string[];
  projectId?: string;
  projectTitle?: string;
  sessionId?: string;
  sessionLabel?: string;
  recurrence?: RecurrenceRule | null;
  calendarEventId?: string;
  agendaPublished: boolean;
  agendaPublishedAt?: string;
  agendaItems: MeetingAgendaItem[];
  minutesApprovalMode: MinutesApprovalWorkflowMode;
  minutesCommitteeUids?: string[];
  attendanceCreditPolicy: MeetingAttendanceCreditPolicy;
  allowedAttendanceMethods: MeetingAttendanceMethod[];
  supportingNotes?: string;
  history: MeetingHistoryEntry[];
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingRsvpRecord {
  id: string;
  meetingId: string;
  uid: string;
  memberName: string;
  memberDesignation?: string;
  required: boolean;
  response: MeetingRsvpResponse;
  /** Strictly private to owner + organizer/meetings.manage */
  absenceReason?: string;
  updatedAt: string;
}

export interface MeetingAttendanceCorrection {
  previousStatus: MeetingAttendanceStatus;
  newStatus: MeetingAttendanceStatus;
  reason: string;
  correctedByUid: string;
  correctedByName: string;
  correctedAt: string;
}

export interface MeetingAttendanceRecord {
  id: string;
  meetingId: string;
  uid: string;
  memberName: string;
  memberDesignation?: string;
  status: MeetingAttendanceStatus;
  method: MeetingAttendanceMethod;
  verificationStatus: 'verified' | 'pending_verification';
  checkedInAt?: string;
  checkedOutAt?: string;
  verifiedByUid?: string;
  verifiedByName?: string;
  creditsAwarded?: number;
  creditTransactionId?: string;
  corrections: MeetingAttendanceCorrection[];
  updatedAt: string;
}

export interface MeetingQrChallenge {
  id: string;
  meetingId: string;
  token: string;
  active: boolean;
  expiresAt: string;
  createdByUid: string;
  createdAt: string;
  rotatedAt?: string;
}

export interface MinutesApprovalSlot {
  slotId: string;
  label: string;
  requiredRole?: 'secretary' | 'super_admin' | 'any_approver';
  assignedUid?: string;
  status: 'pending' | 'approved' | 'rejected' | 'revision_requested';
  actorUid?: string;
  actorName?: string;
  note?: string;
  actedAt?: string;
}

export interface MeetingMinutesRecord {
  id: string;
  meetingId: string;
  currentVersion: number;
  revisionToken: number;
  status: MeetingMinutesStatus;
  workflowMode: MinutesApprovalWorkflowMode;
  approvalSlots: MinutesApprovalSlot[];
  preparedByUid: string;
  preparedByName: string;
  summary: string;
  discussionNotes: string;
  decisionsTaken: string;
  deferredMatters: string;
  nextMeetingNotes?: string;
  publishedToAudience: boolean;
  publishedAt?: string;
  amendmentReason?: string;
  supersedesVersion?: number;
  updatedAt: string;
}

export interface MeetingMinutesVersion {
  id: string;
  meetingId: string;
  versionNumber: number;
  status: 'approved' | 'finalized' | 'amended_snapshot';
  preparedByUid: string;
  preparedByName: string;
  summary: string;
  discussionNotes: string;
  decisionsTaken: string;
  deferredMatters: string;
  nextMeetingNotes?: string;
  approvalSlots: MinutesApprovalSlot[];
  amendmentReason?: string;
  createdAt: string;
}

export interface MeetingResolutionRecord {
  id: string;
  referenceNumber: string;
  meetingId: string;
  meetingTitle: string;
  meetingRef: string;
  title: string;
  decisionText: string;
  proposedByUid: string;
  proposedByName: string;
  decisionDate: string;
  approvedAuthority: string;
  responsibleUid?: string;
  responsibleName?: string;
  responsibleTeamId?: string;
  responsibleTeamName?: string;
  deadline?: string;
  status: MeetingResolutionStatus;
  supportingLinks: string[];
  supersedesResolutionId?: string;
  supersededByResolutionId?: string;
  sessionId?: string;
  visibility: MeetingVisibility;
  createdAt: string;
  updatedAt: string;
}

export interface MeetingActionItemRecord {
  id: string;
  meetingId: string;
  meetingTitle: string;
  meetingRef: string;
  resolutionId?: string;
  resolutionRef?: string;
  title: string;
  description?: string;
  responsibleUid: string;
  responsibleName: string;
  responsibleTeamId?: string;
  responsibleTeamName?: string;
  projectId?: string;
  projectTitle?: string;
  dueDate: string;
  priority: TaskPriority;
  reviewerUids: string[];
  workflowTemplateId?: string;
  creditValue: number;
  status: 'pending' | 'converted_to_task' | 'completed' | 'overdue' | 'blocked' | 'deferred';
  linkedTaskId?: string;
  sessionId?: string;
  visibility: MeetingVisibility;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface SocietyRoomConfig {
  id: string;
  name: string;
  location: string;
  capacity: number;
  available: boolean;
  operatingHours: string;
  responsibleOfficers: string[];
  usageInstructions: string;
  requireLibraryIntimation: boolean;
  requireExecutivePresence: boolean;
}

export interface RoomBookingSlotRecord {
  id: string;
  roomId: string;
  roomName: string;
  dateKey: string;
  slotKey: string;
  startAt: string;
  endAt: string;
  meetingId: string;
  meetingRef: string;
  meetingTitle: string;
  status: 'requested' | 'confirmed' | 'cancelled';
  requestedByUid: string;
  approvedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RoomUsageRegisterRecord {
  id: string;
  meetingId: string;
  meetingRef: string;
  roomId: string;
  roomName: string;
  purpose: string;
  responsibleOfficerUid: string;
  responsibleOfficerName: string;
  expectedParticipants: number;
  actualAttendanceCount: number;
  plannedEntryTime: string;
  plannedExitTime: string;
  actualEntryTime?: string;
  actualExitTime?: string;
  libraryAssistantInformed: boolean;
  physicalRegisterCompleted: boolean;
  keyCollected: boolean;
  keyReturned: boolean;
  roomConditionConfirmed: boolean;
  executivePresenceConfirmed: boolean;
  remarks?: string;
  updatedByUid: string;
  updatedAt: string;
}

export interface MeetingCategoryConfig {
  id: string;
  label: string;
  enabled: boolean;
  sortOrder: number;
}

export interface MeetingConfigSettings {
  categories: MeetingCategoryConfig[];
  allowMemberProposals: boolean;
  allowProposalSelfApproval: boolean;
  defaultMinutesApprovalMode: MinutesApprovalWorkflowMode;
  defaultAllowedAttendanceMethods: MeetingAttendanceMethod[];
  qrWindowMinutes: number;
  defaultAttendanceCreditsEnabled: boolean;
  defaultPresentCredits: number;
  defaultLateCredits: number;
  defaultMaxAttendanceCredits: number;
  referenceFormat: string;
  documentInstitutionHeader: string;
  documentInstitutionSubheader: string;
  rooms: SocietyRoomConfig[];
  roomPolicyNotes: string;
  autoArchiveCompletedDays: number;
}

export type LeadershipReportingPeriod =
  | 'today'
  | 'this_week'
  | 'last_7_days'
  | 'this_month'
  | 'last_30_days'
  | 'current_session'
  | 'custom';

export type LeadershipSectionId =
  | 'kpis'
  | 'attention_centre'
  | 'quick_actions'
  | 'project_health'
  | 'team_workload'
  | 'review_bottlenecks'
  | 'meeting_analytics'
  | 'trends_credits'
  | 'continuity_signals';

export interface LeadershipSectionConfig {
  id: LeadershipSectionId;
  label: string;
  visible: boolean;
  sortOrder: number;
}

export interface LeadershipConfigSettings {
  defaultPeriod: LeadershipReportingPeriod;
  sections: LeadershipSectionConfig[];
  projectRiskThresholds: {
    delayedDaysPastDeadline: number;
    atRiskProgressGapPct: number;
    attentionBlockedTasks: number;
    attentionOverdueTasks: number;
  };
  reviewEscalationThresholds: {
    delayedReviewHours: number;
    highReviewerQueueCount: number;
  };
  workloadThresholds: {
    heavyActiveTaskCount: number;
    moderateActiveTaskCount: number;
  };
  reminderCooldownMinutes: number;
  enabledCharts: {
    attendanceFunnel: boolean;
    projectStatus: boolean;
    teamWorkload: boolean;
    creditsBySource: boolean;
    completionTrends: boolean;
  };
  enabledQuickActions: string[];
  allowCoordinatorScopedView: boolean;
  allowTeamLeaderScopedView: boolean;
}

// ============================================================================
// PHASE 5D.3B — CONTRIBUTION PORTFOLIOS, CLAIMS & INSTITUTIONAL REPORTING
// ============================================================================

export type ContributionClaimStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'clarification_requested'
  | 'resubmitted'
  | 'approved'
  | 'rejected'
  | 'withdrawn'
  | 'revoked';

export interface ContributionCategoryConfig {
  id: string;
  label: string;
  enabled: boolean;
  eligibleForCredits: boolean;
  maxCredits: number;
}

export interface ContributionConfigSettings {
  categories: ContributionCategoryConfig[];
  manualCreditsEnabled: boolean;
  maxCreditsPerClaim: number;
  maxCreditsPerSession: number;
  requireSecondaryCreditApproval: boolean;
  allowTeamLeaderReview: boolean;
  allowCoordinatorReview: boolean;
}

export interface ContributionHistoryEntry {
  action:
    | 'created'
    | 'submitted'
    | 'resubmitted'
    | 'clarification_requested'
    | 'approved'
    | 'rejected'
    | 'withdrawn'
    | 'revoked'
    | 'credits_awarded';
  actorUid: string;
  actorName: string;
  note?: string;
  timestamp: string;
}

export interface ContributionClaimRecord {
  id: string;
  memberUid: string;
  memberName: string;
  memberDesignation?: string;
  title: string;
  categoryId: string;
  categoryLabel: string;
  description: string;
  startDate: string;
  endDate?: string;
  sessionId?: string;
  sessionLabel?: string;
  projectId?: string;
  projectTitle?: string;
  eventId?: string;
  eventTitle?: string;
  teamId?: string;
  teamName?: string;
  responsibility: string;
  outcome: string;
  hoursSpent?: number;
  evidenceLinks: string[];
  corroboratingUids?: string[];
  remarks?: string;
  status: ContributionClaimStatus;
  assignedReviewerUid?: string;
  assignedReviewerName?: string;
  reviewNote?: string;
  reviewerInternalNote?: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  revocationReason?: string;
  creditsAwarded: number;
  creditTransactionId?: string;
  duplicateWarnings?: string[];
  history: ContributionHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type InstitutionalReportType =
  | 'individual_contribution'
  | 'team_performance'
  | 'project_completion'
  | 'weekly_briefing'
  | 'monthly_activity'
  | 'meeting_attendance'
  | 'event_competition'
  | 'publication_activity'
  | 'credit_recognition'
  | 'annual_society'
  | 'institutional_handover';

export type InstitutionalReportStatus =
  | 'draft'
  | 'under_review'
  | 'changes_requested'
  | 'approved'
  | 'finalized'
  | 'archived'
  | 'superseded';

export interface ReportSectionContent {
  id: string;
  title: string;
  visible: boolean;
  sortOrder: number;
  kind: 'derived' | 'narrative';
  body: string;
}

export interface ReportApprovalSlot {
  slotId: string;
  label: string;
  status: 'pending' | 'approved' | 'changes_requested';
  actorUid?: string;
  actorName?: string;
  actedAt?: string;
  note?: string;
}

export interface InstitutionalReportRecord {
  approvalPolicyVersion?: 1;
  id: string;
  referenceNumber: string;
  reportType: InstitutionalReportType;
  title: string;
  sessionId?: string;
  sessionLabel?: string;
  periodStart?: string;
  periodEnd?: string;
  visibility: 'staff_only' | 'all_members';
  status: InstitutionalReportStatus;
  currentVersion: number;
  revisionToken: number;
  approvalMode: 'single' | 'joint';
  approvalSlots: ReportApprovalSlot[];
  sections: ReportSectionContent[];
  editorialNotes?: string;
  dataCompletenessNote: string;
  checksumSha256?: string;
  createdByUid: string;
  createdByName: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstitutionalReportVersion {
  id: string;
  reportId: string;
  referenceNumber: string;
  versionNumber: number;
  reportType: InstitutionalReportType;
  title: string;
  sessionId?: string;
  sections: ReportSectionContent[];
  approvalSlots: ReportApprovalSlot[];
  checksumSha256: string;
  amendmentReason?: string;
  finalizedByUid: string;
  finalizedByName: string;
  finalizedAt: string;
}

export interface ReportTemplateRecord {
  id: string;
  name: string;
  reportType: InstitutionalReportType;
  description: string;
  sections: ReportSectionContent[];
  approvalMode: 'single' | 'joint';
  status: 'active' | 'archived';
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportConfigSettings {
  institutionHeader: string;
  institutionSubheader: string;
  referenceFormat: string;
  defaultApprovalMode: 'single' | 'joint';
  draftWatermark: string;
  confidentialityLabel: string;
  primarySignatureLabel: string;
  secondarySignatureLabel: string;
  showPageNumbers: boolean;
}

// ============================================================================
// PHASE 5D.3C-A — INSTITUTIONAL RECOGNITION, CERTIFICATION & CREDENTIALS TYPES
// ============================================================================

export type CredentialKind = 'certificate' | 'award' | 'letter';

export type CredentialLifecycleStatus =
  | 'draft'
  | 'pending_approval'
  | 'revision_requested'
  | 'approved'
  | 'issued'
  | 'revoked'
  | 'superseded'
  | 'archived';

export type CredentialApprovalMode = 'single' | 'joint' | 'sequential' | 'committee';

export type OfficialLetterType =
  | 'recommendation'
  | 'noc'
  | 'appreciation'
  | 'office_bearer_verification'
  | 'bonafide_membership'
  | 'clarification_notice'
  | 'appointment'
  | 'relieving'
  | 'participation_confirmation'
  | 'custom_correspondence';

export type LetterConfidentialityLevel =
  | 'recipient_and_officers'
  | 'officers_only'
  | 'executive_only';

export type RecognitionStatus =
  | 'draft'
  | 'nominated'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'withdrawn'
  | 'revoked'
  | 'archived';

export interface CorrespondenceTemplate {
  key: OfficialLetterType;
  label: string;
  subject: string;
  body: string;
  enabled: boolean;
}

export interface CorrespondenceLetterhead {
  heading: string;
  subheading: string;
  footer: string;
  color: string;
}

export type CredentialCorrectionStatus =
  | 'open'
  | 'under_review'
  | 'approved_superseded'
  | 'rejected'
  | 'withdrawn';

export interface CredentialCategoryConfig {
  key: string;
  label: string;
  description?: string;
  kind: CredentialKind;
  enabled: boolean;
  defaultApprovalMode: CredentialApprovalMode;
  defaultQuorum: number;
  builtIn?: boolean;
  sortOrder: number;
}

export interface CredentialSignatoryAssignment {
  slotId: string;
  label: string;
  designation: string;
  /** Optional portal UID for internal officers; undefined for external signatories (e.g., Dean/Principal). */
  memberUid?: string;
  displayName?: string;
  isExternal?: boolean;
  /** Explicitly never grants CMS access or proves approval on its own. */
  active: boolean;
}

export interface CredentialsConfigSettings {
  enabled: boolean;
  institutionHeader: string;
  institutionSubheader: string;
  certificateCategories: CredentialCategoryConfig[];
  recognitionCategories: CredentialCategoryConfig[];
  correspondenceTemplates?: CorrespondenceTemplate[];
  recognitionShowcaseEnabled?: boolean;
  correspondenceClassificationLabels?: Record<LetterConfidentialityLevel, string>;
  numberingFormats: {
    certificate: string;
    award: string;
    letter: string;
  };
  defaultApprovalMode: CredentialApprovalMode;
  defaultCommitteeQuorum: number;
  /** Signatories configured independently per academic session. */
  sessionSignatories: Record<string, CredentialSignatoryAssignment[]>;
  verificationDisclaimer: string;
  /** MUST remain false on Firebase Spark without a rate-limited trusted backend. */
  publicVerificationEnabled: boolean;
  /** Reusable institutional branding kit for certificate designer (never alters published versions). */
  brandingKit?: CertificateBrandingKit;
}

export interface CertificateBrandingKit {
  societyName: string;
  institutionName: string;
  institutionSubtitle: string;
  primaryColorHex: string;
  accentColorHex: string;
  backgroundColorHex: string;
  defaultFontFamily: 'helvetica' | 'times' | 'courier';
  defaultHeadingFont?: 'helvetica' | 'times' | 'courier';
  defaultBodyFont?: 'helvetica' | 'times' | 'courier';
  defaultRecipientFont?: 'helvetica' | 'times' | 'courier';
  defaultSignatoryCount?: 1 | 2 | 3 | 4;
  societyLogoDataUrl?: string;
  institutionLogoDataUrl?: string;
  defaultFooterWording: string;
  updatedAt?: string;
  updatedByUid?: string;
}

export type CertificateTemplateElementType =
  | 'text'
  | 'heading'
  | 'divider'
  | 'badge'
  | 'qr_box'
  | 'reference_slot'
  | 'date_slot'
  | 'rect'
  | 'border_frame'
  | 'image'
  | 'signatory_block';

export interface CertificateTemplateElement {
  id: string;
  type: CertificateTemplateElementType;
  /** Strictly declarative plain text / {{placeholder}} tokens; never HTML or JS. */
  text?: string;
  label?: string;
  xMm: number;
  yMm: number;
  widthMm: number;
  heightMm?: number;
  rotationDeg?: number;
  opacity?: number;
  align?: 'left' | 'center' | 'right';
  fontFamily?: 'helvetica' | 'times' | 'courier';
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  fontStyle?: 'normal' | 'italic';
  textDecoration?: 'none' | 'underline';
  textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
  verticalAlign?: 'top' | 'middle' | 'bottom';
  lineHeight?: number;
  letterSpacing?: number;
  colorHex?: string;
  backgroundColorHex?: string;
  borderColorHex?: string;
  borderWidthMm?: number;
  borderRadiusMm?: number;
  /** Optional embedded optimized PNG/JPEG/WebP data URI (never private handwritten signatures). */
  imageDataUrl?: string;
  imageNaturalWidth?: number;
  imageNaturalHeight?: number;
  imageFit?: 'contain' | 'cover' | 'fill';
  aspectRatioLocked?: boolean;
  signatorySlotId?: string;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
  autoFit?: boolean;
  minFontSize?: number;
  maxFontSize?: number;
  maxLines?: number;
  zIndex?: number;
}

export interface CertificateTemplateSignatorySlot {
  slotId: string;
  label: string;
  officerName?: string;
  defaultDesignation: string;
  department?: string;
  lineWidthMm?: number;
  fontSize?: number;
  xMm: number;
  yMm: number;
  widthMm: number;
  align: 'left' | 'center' | 'right';
}

export interface CertificateTemplateLayout {
  pageSize: 'A4' | 'custom';
  orientation: 'portrait' | 'landscape';
  customWidthMm?: number;
  customHeightMm?: number;
  marginMm: number;
  safeMarginMm?: number;
  gridSizeMm?: number;
  primaryColorHex: string;
  accentColorHex: string;
  backgroundColorHex: string;
  borderStyle: 'none' | 'minimal' | 'double' | 'institutional';
  fontFamily: 'helvetica' | 'times' | 'courier';
  /** Optional externally imported flattened background (Canva/Photoshop PNG/JPEG/WebP). */
  backgroundImageDataUrl?: string;
  backgroundImageName?: string;
  backgroundImageFit?: 'contain' | 'cover' | 'original' | 'stretch';
  backgroundImageNaturalWidth?: number;
  backgroundImageNaturalHeight?: number;
  backgroundImageOpacity?: number;
  backgroundImageXMm?: number;
  backgroundImageYMm?: number;
  backgroundImageScale?: number;
  backgroundImageLocked?: boolean;
  isFlattenedBackground?: boolean;
  showDisclaimer?: boolean;
}

export interface CertificateTemplateRecord {
  id: string;
  name: string;
  description: string;
  kind: CredentialKind;
  categoryKey: string;
  status: 'draft' | 'active' | 'archived';
  currentVersion: number;
  revisionToken?: number;
  orientation: 'portrait' | 'landscape';
  layout: CertificateTemplateLayout;
  elements: CertificateTemplateElement[];
  signatorySlots: CertificateTemplateSignatorySlot[];
  /** Optional references to branding asset keys; never inline personal handwritten signatures without consent. */
  assetRefs?: {
    logoAssetKey?: string;
    sealAssetKey?: string;
  };
  footerDisclaimer: string;
  isSystemTemplate?: boolean;
  clonedFromTemplateId?: string;
  changeSummary?: string;
  tags?: string[];
  createdByUid: string;
  updatedByUid: string;
  lastEditedByName?: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

export interface CertificateTemplateVersion {
  id: string;
  templateId: string;
  versionNumber: number;
  name: string;
  kind: CredentialKind;
  categoryKey: string;
  layout: CertificateTemplateLayout;
  elements: CertificateTemplateElement[];
  signatorySlots: CertificateTemplateSignatorySlot[];
  assetRefs?: {
    logoAssetKey?: string;
    sealAssetKey?: string;
  };
  footerDisclaimer: string;
  changeSummary?: string;
  publishedByUid: string;
  publishedByName: string;
  publishedAt: string;
}

export interface PortableCertificateTemplatePackage {
  packageFormat: 'sampriti-certificate-template';
  schemaVersion: 1;
  exportedAt: string;
  checksumSha256: string;
  template: {
    name: string;
    description: string;
    kind: CredentialKind;
    categoryKey: string;
    orientation: 'portrait' | 'landscape';
    layout: CertificateTemplateLayout;
    elements: CertificateTemplateElement[];
    signatorySlots: CertificateTemplateSignatorySlot[];
    footerDisclaimer: string;
    tags?: string[];
  };
}

export interface CredentialApprovalSlot {
  slotId: string;
  label: string;
  designationLabel: string;
  requiredOrder?: number;
  status: 'pending' | 'approved' | 'revision_requested';
  actorUid?: string;
  actorName?: string;
  actorDesignation?: string;
  actedAt?: string;
  note?: string;
}

export interface CredentialHistoryEntry {
  at: string;
  actorUid: string;
  actorName: string;
  action:
    | 'created'
    | 'updated'
    | 'submitted_for_approval'
    | 'approved_slot'
    | 'revision_requested'
    | 'approvals_invalidated'
    | 'fully_approved'
    | 'under_review'
    | 'rejected'
    | 'withdrawn'
    | 'consent_given'
    | 'consent_withdrawn'
    | 'published'
    | 'unpublished'
    | 'recused'
    | 'issued'
    | 'revoked'
    | 'superseded'
    | 'archived';
  note?: string;
}

export interface CredentialSourceRef {
  module: 'event' | 'competition' | 'project' | 'meeting' | 'publication' | 'claim' | 'recognition' | 'manual';
  id: string;
  label: string;
}

export interface CertificateCounterRecord {
  id: string;
  sessionId: string;
  prefix: string;
  kind: CredentialKind;
  nextSeq: number;
  /** Number of allocated/reserved numbers including failed/unused reservations never reused. */
  reservedCount?: number;
  updatedAt: string;
}

export interface CredentialDedupeLock {
  id: string;
  dedupeKey: string;
  credentialId: string;
  kind: CredentialKind;
  sessionId: string;
  createdAt: string;
  createdByUid: string;
}

export interface CertificateRecord {
  id: string;
  kind: 'certificate';
  categoryKey: string;
  categoryLabel: string;
  sessionId: string;
  sessionLabel: string;
  templateId: string;
  templateVersionId: string;
  recipientUid: string | null;
  recipientName: string;
  recipientDesignation?: string;
  /** Stored only inside restricted records; never exposed in verification index. */
  recipientEmailLower?: string;
  title: string;
  citation: string;
  sourceRef?: CredentialSourceRef;
  dedupeKey: string;
  referenceNumber: string | null;
  verificationId: string | null;
  status: CredentialLifecycleStatus;
  /** Incremented on every material edit so stale approvals are automatically invalidated. */
  contentRevision: number;
  approvedContentRevision?: number;
  approvalRulesVersion?: 1;
  approvalMode: CredentialApprovalMode;
  committeeQuorum: number;
  approvalSlots: CredentialApprovalSlot[];
  signatoriesSnapshot: Array<{
    slotId: string;
    label: string;
    designation: string;
    displayName: string;
  }>;
  preparedByUid: string;
  preparedByName: string;
  issuedByUid?: string;
  issuedByName?: string;
  issuedAt?: string;
  supersedesId?: string | null;
  /** Original being corrected; does not change its status until review links the issued replacement. */
  replacementForId?: string;
  supersededById?: string | null;
  revocationReason?: string;
  revokedByUid?: string;
  revokedAt?: string;
  snapshotHashSha256?: string;
  /** Stripped from backups & member views. */
  reviewerInternalNote?: string;
  history: CredentialHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface CertificateSnapshotVersion {
  id: string;
  credentialId: string;
  kind: 'certificate';
  eventType: 'issued' | 'revoked' | 'superseded';
  referenceNumber: string;
  verificationId: string;
  sessionId: string;
  sessionLabel: string;
  categoryKey: string;
  categoryLabel: string;
  recipientUid: string | null;
  recipientName: string;
  recipientDesignation?: string;
  title: string;
  citation: string;
  sourceRef?: CredentialSourceRef;
  signatories: Array<{
    slotId: string;
    label: string;
    designation: string;
    displayName: string;
  }>;
  templateVersionId: string;
  layoutSnapshot: CertificateTemplateLayout;
  elementsSnapshot: CertificateTemplateElement[];
  signatorySlotsSnapshot: CertificateTemplateSignatorySlot[];
  footerDisclaimer: string;
  institutionHeader?: string;
  institutionSubheader?: string;
  approvalHistory: CredentialApprovalSlot[];
  issuedByUid: string;
  issuedByName: string;
  issuedAt: string;
  revocationReason?: string;
  supersededById?: string | null;
  snapshotHashSha256: string;
}

export interface CredentialVerificationIndexRecord {
  verificationId: string;
  /** Opaque record link for Rules validation; the verification page does not display it. */
  credentialId?: string;
  referenceNumber: string;
  kind: CredentialKind;
  status: 'valid' | 'revoked' | 'superseded';
  credentialType: string;
  categoryLabel: string;
  sessionLabel: string;
  recipientDisplayName: string;
  title: string;
  issuedDate: string;
  revokedDate?: string;
  revocationSummary?: string;
  supersededByRef?: string;
  issuerLine: string;
  /** Integrity checksum only — NOT a cryptographic digital signature (PKI/DSC). */
  snapshotHashSha256: string;
  updatedAt: string;
}

export interface RecognitionRecord {
  id: string;
  sessionId: string;
  sessionLabel: string;
  categoryKey: string;
  categoryLabel: string;
  recipientUid: string;
  recipientName: string;
  recipientUids?: string[];
  consentUids?: string[];
  recusedUids?: string[];
  showcasePublished?: boolean;
  recipientDesignation?: string;
  title: string;
  citation: string;
  evidenceRefs: CredentialSourceRef[];
  nominatedByUid: string;
  nominatedByName: string;
  status: RecognitionStatus;
  contentRevision: number;
  approvedContentRevision?: number;
  approvalMode: CredentialApprovalMode;
  committeeQuorum: number;
  approvalSlots: CredentialApprovalSlot[];
  publicShowcaseOptIn: boolean;
  linkedCertificateId?: string | null;
  /** Stripped from backups & public views. */
  internalCommitteeNote?: string;
  revocationReason?: string;
  revokedByUid?: string;
  revokedAt?: string;
  history: CredentialHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface OfficialLetterRecord {
  id: string;
  kind: 'letter';
  letterhead?: CorrespondenceLetterhead;
  templateLabel?: string;
  sequenceNumber?: number;
  letterType: OfficialLetterType;
  confidentialityLevel: LetterConfidentialityLevel;
  sessionId: string;
  sessionLabel: string;
  templateId: string;
  templateVersionId: string;
  recipientUid: string | null;
  recipientName: string;
  recipientDesignation?: string;
  recipientEmailLower?: string;
  subject: string;
  bodyParagraphs: string[];
  referenceNumber: string | null;
  verificationId: string | null;
  status: CredentialLifecycleStatus;
  contentRevision: number;
  approvedContentRevision?: number;
  approvalMode: CredentialApprovalMode;
  committeeQuorum: number;
  approvalSlots: CredentialApprovalSlot[];
  signatoriesSnapshot: Array<{
    slotId: string;
    label: string;
    designation: string;
    displayName: string;
  }>;
  preparedByUid: string;
  preparedByName: string;
  issuedByUid?: string;
  issuedByName?: string;
  issuedAt?: string;
  supersedesId?: string | null;
  supersededById?: string | null;
  revocationReason?: string;
  revokedByUid?: string;
  revokedAt?: string;
  snapshotHashSha256?: string;
  reviewerInternalNote?: string;
  history: CredentialHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface OfficialLetterSnapshotVersion {
  id: string;
  letterId: string;
  kind: 'letter';
  letterhead?: CorrespondenceLetterhead;
  templateLabel?: string;
  eventType: 'issued' | 'revoked' | 'superseded';
  letterType: OfficialLetterType;
  confidentialityLevel: LetterConfidentialityLevel;
  referenceNumber: string;
  verificationId: string | null;
  sessionId: string;
  sessionLabel: string;
  recipientUid: string | null;
  recipientName: string;
  recipientDesignation?: string;
  subject: string;
  bodyParagraphs: string[];
  signatories: Array<{
    slotId: string;
    label: string;
    designation: string;
    displayName: string;
  }>;
  templateVersionId: string;
  layoutSnapshot?: CertificateTemplateLayout;
  footerDisclaimer?: string;
  approvalHistory: CredentialApprovalSlot[];
  issuedByUid: string;
  issuedByName: string;
  issuedAt: string;
  revocationReason?: string;
  supersededById?: string | null;
  snapshotHashSha256: string;
}

export interface CredentialCorrectionRequest {
  id: string;
  credentialId: string;
  credentialKind: CredentialKind;
  requestedByUid: string;
  requestedByName: string;
  requestedFields: Array<'spelling' | 'designation' | 'session' | 'category' | 'citation' | 'other'>;
  description: string;
  status: CredentialCorrectionStatus;
  reviewedByUid?: string;
  reviewedAt?: string;
  resolvedByUid?: string;
  resolvedAt?: string;
  resolutionNote?: string;
  replacementCredentialId?: string;
  createdAt: string;
  updatedAt: string;
}

export type CertificateBatchStatus =
  | 'prepared'
  | 'awaiting_approval'
  | 'approved'
  | 'processing'
  | 'partially_completed'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface CertificateBatchItemSummary {
  certificateId: string;
  recipientName: string;
  recipientInstitution?: string;
  recipientType: 'member' | 'external';
  categoryKey: string;
  templateId: string;
  status: 'pending' | 'issued' | 'failed' | 'skipped' | 'cancelled';
  referenceNumber?: string;
  errorMessage?: string;
}

export interface CertificateBatchRecord {
  id: string;
  title: string;
  sourceModule: 'event' | 'competition' | 'project' | 'meeting' | 'csv' | 'manual';
  sourceId?: string;
  sessionId: string;
  sessionLabel: string;
  status: CertificateBatchStatus;
  totalCount: number;
  issuedCount: number;
  failedCount: number;
  skippedCount: number;
  /** Stored only for bounded Spark batches (<= 250 items summary). */
  items: CertificateBatchItemSummary[];
  manifestChecksumSha256: string;
  createdByUid: string;
  createdByName: string;
  approvedByUid?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}
