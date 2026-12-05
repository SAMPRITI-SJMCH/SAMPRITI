export type UserRole = 'super_admin' | 'secretary' | 'member';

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
  category: 'journal_release' | 'workshop' | 'editorial_meet' | 'symposium' | 'general';
  venue: string;
  startAt: string;
  endAt: string;
  status: EventStatus;
  manualStatusOverride: boolean;
  schedule: EventScheduleItem[];
  organizerUids: string[];
  attachments: AttachmentRef[];
  photoUrls: string[];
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
  createdAt: string;
}

export interface SocietyAnnouncement {
  id: string;
  title: string;
  body: string;
  category: 'general' | 'editorial' | 'event' | 'urgent';
  eventId?: string;
  pinned: boolean;
  authorUid: string;
  authorName: string;
  authorRole: UserRole;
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
  targetType: 'member' | 'task' | 'submission' | 'event' | 'credit' | 'announcement' | 'settings' | 'enrollment';
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface CreditPolicySettings {
  secretaryMaxAwardPerAction: number;
  defaultLowPriorityCredits: number;
  defaultMediumPriorityCredits: number;
  defaultHighPriorityCredits: number;
  defaultUrgentPriorityCredits: number;
  deadlineReminderHoursBefore: number;
  achievementMilestones: Array<{
    badgeCode: string;
    title: string;
    description: string;
    minCredits?: number;
    minCompletedTasks?: number;
  }>;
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
  claimedAt?: string;
  updatedAt?: string;
}
