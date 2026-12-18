import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import { formatFriendlySyncError } from '@/utils/errorMessages';
import {
  subscribeAllMembers,
  subscribeEnrollmentRequests,
  subscribeMemberInvites,
} from '@/services/db/members.repo';
import { subscribeEvents } from '@/services/db/events.repo';
import { subscribeProjectTemplates, subscribeProjects, subscribeVisibleProjectMilestones } from '@/services/db/projects.repo';
import { subscribeCalendarEvents, subscribePersonalReminders } from '@/services/db/calendar.repo';
import {
  subscribeMeetingActionItems,
  subscribeMeetingResolutions,
  subscribeMeetings,
  subscribeRoomBookings,
} from '@/services/db/meetings.repo';
import { DEFAULT_CALENDAR_CONFIG } from '@/config/defaultPortalConfig';
import {
  buildDerivedCalendarNotifications,
  deriveUnifiedCalendarItems,
} from '@/utils/calendarEngine';
import { deriveMeetingCalendarItems } from '@/utils/meetingEngine';
import { DEFAULT_OPERATIONAL_TIMEZONE } from '@/utils/deadlineEngine';
import { subscribeTasks, subscribeTaskSubmissions, subscribeTeams } from '@/services/db/tasks.repo';
import { subscribeCreditTransactions } from '@/services/db/credits.repo';
import { subscribeAnnouncements, subscribeAnnouncementAcknowledgements } from '@/services/db/announcements.repo';
import { subscribeNotificationsForUser } from '@/services/db/notifications.repo';
import {
  buildDerivedNotifications,
  notificationMatchesPreferences,
} from '@/utils/notificationEngine';
import {
  doesRecordBelongToSession,
  subscribeAcademicSessions,
  subscribeActiveSessionPointer,
} from '@/services/db/sessions.repo';
import { subscribeRoleDefinitions } from '@/services/db/roles.repo';
import { subscribeWorkflowTemplates, subscribeWorkflowVersions } from '@/services/db/workflows.repo';
import {
  subscribeCompetitionEntries,
  subscribeCompetitionResults,
  subscribeEventEntryLinks,
  subscribeEventRegistrations,
  subscribeEventTemplates,
  subscribeFormDefinitions,
  subscribeFormResponses,
  subscribeFormVersions,
  subscribeJudgeScores,
  subscribeJudgingRubrics,
  subscribeRubricVersions,
} from '@/services/db/competitions.repo';
import {
  subscribeEditorialBoards,
  subscribeMediaAssets,
  subscribePublicAchievements,
  subscribePublicAnnouncements,
  subscribePublicEventsProjection,
  subscribePublicResults,
  subscribePublications,
  subscribePublishedEditorialBoardsOnly,
  subscribePublishedMediaAssetsOnly,
  subscribePublishedPublicationsOnly,
  subscribeWebsiteDraft,
  subscribeWebsitePageVersions,
  subscribeWebsitePages,
  subscribeWebsitePublished,
  subscribeWebsiteReleases,
} from '@/services/db/website.repo';
import {
  hasAnyCmsPermission,
  resolveEffectivePermissions,
  type EffectivePermissionMap,
} from '@/config/permissionCatalog';
import {
  subscribeAuditLogs,
  subscribeBootstrapInfo,
  subscribeSuccessionRecord,
} from '@/services/db/admin.repo';
import {
  subscribeBackupRecords,
  subscribeExportManifests,
  subscribeHandoverRecords,
  subscribeInstitutionalAssets,
  subscribeRecoveryLogs,
} from '@/services/db/continuity.repo';
import type {
  AcademicSession,
  ActiveSessionPointer,
  AnnouncementAcknowledgement,
  AuditLogEntry,
  BackupRecord,
  BootstrapConfigInfo,
  CompetitionEntry,
  CompetitionResult,
  CreditPolicySettings,
  CreditTransaction,
  CustomRoleDefinition,
  EnrollmentRequest,
  EventEntryLink,
  EventRegistration,
  EventTemplate,
  FormDefinition,
  FormResponse,
  FormVersion,
  HandoverRecord,
  InstitutionalAssetRecord,
  InstitutionalExportManifest,
  JudgeScore,
  JudgingRubric,
  MemberInvite,
  MemberProfile,
  PermissionKey,
  PortalConfigSettings,
  PortalNotification,
  RecoveryLogEntry,
  RubricVersion,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyTask,
  SocietyTeam,
  SuperAdminSuccessionRecord,
  TaskSubmission,
  WorkflowTemplate,
  WorkflowVersion,
} from '@/types/domain';

interface PortalDataContextValue {
  members: MemberProfile[];
  roleDefinitions: CustomRoleDefinition[];
  myPermissions: EffectivePermissionMap;
  hasPermission: (perm: PermissionKey) => boolean;
  workflowTemplates: WorkflowTemplate[];
  workflowVersions: WorkflowVersion[];
  eventTemplates: EventTemplate[];
  formDefinitions: FormDefinition[];
  formVersions: FormVersion[];
  formResponses: FormResponse[];
  eventRegistrations: EventRegistration[];
  competitionEntries: CompetitionEntry[];
  eventEntryLinks: EventEntryLink[];
  judgingRubrics: JudgingRubric[];
  rubricVersions: RubricVersion[];
  judgeScores: JudgeScore[];
  competitionResults: CompetitionResult[];
  websiteDraft: import('@/types/domain').WebsiteDraftConfig | null;
  websitePublished: import('@/types/domain').WebsitePublishedManifest | null;
  websiteReleases: import('@/types/domain').WebsiteRelease[];
  websitePages: import('@/types/domain').WebsitePage[];
  websitePageVersions: import('@/types/domain').WebsitePageVersion[];
  publications: import('@/types/domain').SocietyPublication[];
  editorialBoards: import('@/types/domain').EditorialBoard[];
  mediaAssets: import('@/types/domain').MediaAsset[];
  publicEvents: import('@/types/domain').PublicEventProjection[];
  publicAnnouncements: import('@/types/domain').PublicAnnouncementProjection[];
  publicAchievements: import('@/types/domain').PublicAchievementProjection[];
  publicResults: import('@/types/domain').PublicCompetitionResultProjection[];
  memberInvites: MemberInvite[];
  enrollmentRequests: EnrollmentRequest[];
  bootstrapInfo: BootstrapConfigInfo | null;
  successionRecord: SuperAdminSuccessionRecord | null;
  sessions: AcademicSession[];
  activeSessionPointer: ActiveSessionPointer | null;
  activeSession: AcademicSession | null;
  selectedSessionId: string;
  setSelectedSessionId: (sessionId: string) => void;
  selectedSession: AcademicSession | null;
  isViewingHistoricalSession: boolean;
  legacyBaselineSessionId: string;
  events: SocietyEvent[];
  tasks: SocietyTask[];
  tasksLoading: boolean;
  submissionsLoading: boolean;
  projects: import('@/types/domain').SocietyProject[];
  projectTemplates: import('@/types/domain').ProjectTemplate[];
  scopedEvents: SocietyEvent[];
  scopedTasks: SocietyTask[];
  scopedProjects: import('@/types/domain').SocietyProject[];
  teams: SocietyTeam[];
  submissions: TaskSubmission[];
  creditTransactions: CreditTransaction[];
  scopedCreditTransactions: CreditTransaction[];
  announcements: SocietyAnnouncement[];
  scopedAnnouncements: SocietyAnnouncement[];
  announcementAcknowledgements: AnnouncementAcknowledgement[];
  visibleMilestones: import('@/types/domain').ProjectMilestone[];
  calendarEvents: import('@/types/domain').CalendarEventRecord[];
  personalReminders: import('@/types/domain').PersonalReminder[];
  meetings: import('@/types/domain').MeetingRecord[];
  meetingsMeta: { loadedCount: number; hasMore: boolean; pageLimit: number };
  loadMoreMeetings: () => void;
  meetingResolutions: import('@/types/domain').MeetingResolutionRecord[];
  meetingActionItems: import('@/types/domain').MeetingActionItemRecord[];
  roomBookings: import('@/types/domain').RoomBookingSlotRecord[];
  notifications: PortalNotification[];
  persistedNotifications: PortalNotification[];
  derivedNotifications: PortalNotification[];
  auditLogs: AuditLogEntry[];
  creditPolicy: CreditPolicySettings;
  portalConfig: PortalConfigSettings;
  unreadNotificationsCount: number;
  backupRecords: BackupRecord[];
  recoveryLogs: RecoveryLogEntry[];
  handoverRecords: HandoverRecord[];
  institutionalAssets: InstitutionalAssetRecord[];
  exportManifests: InstitutionalExportManifest[];
  dataErrors: string[];
  dataErrorDetails: Array<{ source: string; friendlyMessage: string; technicalDetails: string }>;
  retrySync: () => void;
}

const PortalDataContext = createContext<PortalDataContextValue | null>(null);

export const PortalDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { gateState, identity, effectiveRole, profile } = useAuth();
  const { config, creditPolicy, portalConfig } = useConfiguration();

  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [roleDefinitions, setRoleDefinitions] = useState<CustomRoleDefinition[]>([]);
  const [workflowTemplates, setWorkflowTemplates] = useState<WorkflowTemplate[]>([]);
  const [workflowVersions, setWorkflowVersions] = useState<WorkflowVersion[]>([]);
  const [eventTemplates, setEventTemplates] = useState<EventTemplate[]>([]);
  const [formDefinitions, setFormDefinitions] = useState<FormDefinition[]>([]);
  const [formVersions, setFormVersions] = useState<FormVersion[]>([]);
  const [formResponses, setFormResponses] = useState<FormResponse[]>([]);
  const [eventRegistrations, setEventRegistrations] = useState<EventRegistration[]>([]);
  const [competitionEntries, setCompetitionEntries] = useState<CompetitionEntry[]>([]);
  const [eventEntryLinks, setEventEntryLinks] = useState<EventEntryLink[]>([]);
  const [judgingRubrics, setJudgingRubrics] = useState<JudgingRubric[]>([]);
  const [rubricVersions, setRubricVersions] = useState<RubricVersion[]>([]);
  const [judgeScores, setJudgeScores] = useState<JudgeScore[]>([]);
  const [competitionResults, setCompetitionResults] = useState<CompetitionResult[]>([]);
  const [websiteDraft, setWebsiteDraft] = useState<import('@/types/domain').WebsiteDraftConfig | null>(null);
  const [websitePublished, setWebsitePublished] = useState<import('@/types/domain').WebsitePublishedManifest | null>(null);
  const [websiteReleases, setWebsiteReleases] = useState<import('@/types/domain').WebsiteRelease[]>([]);
  const [websitePages, setWebsitePages] = useState<import('@/types/domain').WebsitePage[]>([]);
  const [websitePageVersions, setWebsitePageVersions] = useState<import('@/types/domain').WebsitePageVersion[]>([]);
  const [publications, setPublications] = useState<import('@/types/domain').SocietyPublication[]>([]);
  const [editorialBoards, setEditorialBoards] = useState<import('@/types/domain').EditorialBoard[]>([]);
  const [mediaAssets, setMediaAssets] = useState<import('@/types/domain').MediaAsset[]>([]);
  const [publicEvents, setPublicEvents] = useState<import('@/types/domain').PublicEventProjection[]>([]);
  const [publicAnnouncements, setPublicAnnouncements] = useState<import('@/types/domain').PublicAnnouncementProjection[]>([]);
  const [publicAchievements, setPublicAchievements] = useState<import('@/types/domain').PublicAchievementProjection[]>([]);
  const [publicResults, setPublicResults] = useState<import('@/types/domain').PublicCompetitionResultProjection[]>([]);
  const [memberInvites, setMemberInvites] = useState<MemberInvite[]>([]);
  const [enrollmentRequests, setEnrollmentRequests] = useState<EnrollmentRequest[]>([]);
  const [bootstrapInfo, setBootstrapInfo] = useState<BootstrapConfigInfo | null>(null);
  const [successionRecord, setSuccessionRecord] = useState<SuperAdminSuccessionRecord | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [activeSessionPointer, setActiveSessionPointer] = useState<ActiveSessionPointer | null>(null);
  const [selectedSessionIdState, setSelectedSessionIdState] = useState<string>('');
  const [events, setEvents] = useState<SocietyEvent[]>([]);
  const [tasks, setTasks] = useState<SocietyTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState<boolean>(true);
  const [submissionsLoading, setSubmissionsLoading] = useState<boolean>(true);
  const [projects, setProjects] = useState<import('@/types/domain').SocietyProject[]>([]);
  const [projectTemplates, setProjectTemplates] = useState<import('@/types/domain').ProjectTemplate[]>([]);
  const [teams, setTeams] = useState<SocietyTeam[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [creditTransactions, setCreditTransactions] = useState<CreditTransaction[]>([]);
  const [announcements, setAnnouncements] = useState<SocietyAnnouncement[]>([]);
  const [announcementAcknowledgements, setAnnouncementAcknowledgements] = useState<
    AnnouncementAcknowledgement[]
  >([]);
  const [visibleMilestones, setVisibleMilestones] = useState<import('@/types/domain').ProjectMilestone[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<import('@/types/domain').CalendarEventRecord[]>([]);
  const [personalReminders, setPersonalReminders] = useState<import('@/types/domain').PersonalReminder[]>([]);
  const [meetings, setMeetings] = useState<import('@/types/domain').MeetingRecord[]>([]);
  const [meetingsLimit, setMeetingsLimit] = useState<number>(150);
  const [meetingsMeta, setMeetingsMeta] = useState<{ loadedCount: number; hasMore: boolean; pageLimit: number }>({
    loadedCount: 0,
    hasMore: false,
    pageLimit: 150,
  });
  const [meetingResolutions, setMeetingResolutions] = useState<import('@/types/domain').MeetingResolutionRecord[]>([]);
  const [meetingActionItems, setMeetingActionItems] = useState<import('@/types/domain').MeetingActionItemRecord[]>([]);
  const [roomBookings, setRoomBookings] = useState<import('@/types/domain').RoomBookingSlotRecord[]>([]);
  const [persistedNotifications, setPersistedNotifications] = useState<PortalNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [backupRecords, setBackupRecords] = useState<BackupRecord[]>([]);
  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryLogEntry[]>([]);
  const [handoverRecords, setHandoverRecords] = useState<HandoverRecord[]>([]);
  const [institutionalAssets, setInstitutionalAssets] = useState<InstitutionalAssetRecord[]>([]);
  const [exportManifests, setExportManifests] = useState<InstitutionalExportManifest[]>([]);
  const [dataErrors, setDataErrors] = useState<string[]>([]);
  const [dataErrorDetails, setDataErrorDetails] = useState<
    Array<{ source: string; friendlyMessage: string; technicalDetails: string }>
  >([]);
  const [syncGeneration, setSyncGeneration] = useState(0);

  const retrySync = useCallback(() => {
    setDataErrors([]);
    setDataErrorDetails([]);
    setSyncGeneration((prev) => prev + 1);
  }, []);

  const pushError = useCallback(
    (source: string) => (err: Error) => {
      const formatted = formatFriendlySyncError(source, err);
      setDataErrors((prev) =>
        prev.includes(formatted.friendlyMessage) ? prev : [...prev, formatted.friendlyMessage],
      );
      setDataErrorDetails((prev) =>
        prev.some((d) => d.technicalDetails === formatted.technicalDetails)
          ? prev
          : [...prev, formatted],
      );
    },
    [],
  );

  const identityUid = identity?.uid || '';
  const identityEmailVerified = Boolean(identity?.emailVerified);

  useEffect(() => {
    if (gateState !== 'authenticated' || !identityUid) {
      setMembers([]);
      setRoleDefinitions([]);
      setWorkflowTemplates([]);
      setWorkflowVersions([]);
      setBootstrapInfo(null);
      setSuccessionRecord(null);
      setSessions([]);
      setActiveSessionPointer(null);
      setSelectedSessionIdState('');
      setEvents([]);
      setTeams([]);
      setAnnouncements([]);
      setAnnouncementAcknowledgements([]);
      setVisibleMilestones([]);
      setCalendarEvents([]);
      setPersonalReminders([]);
      setMeetings([]);
      setMeetingResolutions([]);
      setMeetingActionItems([]);
      setRoomBookings([]);
      setPersistedNotifications([]);
      setAuditLogs([]);
      setDataErrors([]);
      setDataErrorDetails([]);
      return;
    }

    setDataErrors([]);
    setDataErrorDetails([]);

    let cancelled = false;
    const unsubs: Array<() => void> = [];
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      unsubs.push(subscribeAllMembers(setMembers, pushError('members')));
      unsubs.push(subscribeRoleDefinitions(setRoleDefinitions, () => setRoleDefinitions([])));
      unsubs.push(subscribeWorkflowTemplates(setWorkflowTemplates, () => setWorkflowTemplates([])));
      unsubs.push(subscribeWorkflowVersions(setWorkflowVersions, () => setWorkflowVersions([])));
      unsubs.push(subscribeEventTemplates(setEventTemplates, () => setEventTemplates([])));
      unsubs.push(subscribeFormDefinitions(setFormDefinitions, () => setFormDefinitions([])));
      unsubs.push(subscribeFormVersions(setFormVersions, () => setFormVersions([])));
      unsubs.push(subscribeJudgingRubrics(setJudgingRubrics, () => setJudgingRubrics([])));
      unsubs.push(subscribeRubricVersions(setRubricVersions, () => setRubricVersions([])));
      unsubs.push(subscribeEvents(setEvents, pushError('events')));
      unsubs.push(subscribeTeams(setTeams, pushError('teams')));
      unsubs.push(subscribeNotificationsForUser(identityUid, setPersistedNotifications, pushError('notifications')));

      if (effectiveRole === 'super_admin') {
        unsubs.push(subscribeAuditLogs(setAuditLogs, pushError('audit_logs')));
        unsubs.push(subscribeBootstrapInfo(setBootstrapInfo, pushError('bootstrap')));
      } else {
        setAuditLogs([]);
        setBootstrapInfo(null);
      }

      unsubs.push(
        subscribeSuccessionRecord(setSuccessionRecord, () => {
          setSuccessionRecord(null);
        }),
      );
      unsubs.push(
        subscribeAcademicSessions(setSessions, () => {
          setSessions([]);
        }),
      );
      unsubs.push(
        subscribeActiveSessionPointer(setActiveSessionPointer, () => {
          setActiveSessionPointer(null);
        }),
      );
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, [gateState, identityUid, effectiveRole, syncGeneration, pushError]);

  const myPermissions = useMemo(
    () =>
      resolveEffectivePermissions(
        gateState === 'authenticated' && profile?.uid === identityUid ? profile : null,
        roleDefinitions,
      ),
    [profile, gateState, identityUid, roleDefinitions],
  );

  const hasPermission = useMemo(
    () => (perm: PermissionKey) => Boolean(myPermissions[perm]),
    [myPermissions],
  );

  const canReadAllTasks = Boolean(
    myPermissions['tasks.manage'] || myPermissions['tasks.view_all'] || myPermissions['projects.manage'],
  );
  const canReadAllSubmissions = Boolean(
    myPermissions['tasks.manage'] || myPermissions['tasks.view_all'] || myPermissions['projects.manage'],
  );
  const canManageProjects = Boolean(myPermissions['projects.manage']);
  const canReadAllProjects = Boolean(
    myPermissions['projects.manage'] || myPermissions['tasks.manage'] || myPermissions['tasks.view_all'],
  );
  const canReadAllCredits = Boolean(myPermissions['credits.award']);
  const canManageAnnouncements = Boolean(myPermissions['announcements.manage']);
  const canManageCalendar = Boolean(myPermissions['calendar.manage']);
  const canManageAllMeetings = Boolean(myPermissions['meetings.manage'] || myPermissions['meetings.approve']);
  const canReadAllActionItems = Boolean(myPermissions['meetings.manage'] || myPermissions['tasks.view_all']);
  const canReadDirectoryAdmin = Boolean(
    myPermissions['member_directory.manage'] || myPermissions['membership.approve'],
  );
  const canManageEvents = Boolean(myPermissions['events.manage']);
  const canAccessCms = useMemo(() => hasAnyCmsPermission(myPermissions), [myPermissions]);
  const canReadBackups = Boolean(myPermissions['continuity.backup'] || myPermissions['continuity.recovery']);
  const canReadRecovery = Boolean(myPermissions['continuity.recovery']);
  const canReadAssets = Boolean(myPermissions['continuity.assets']);

  useEffect(() => {
    if (gateState !== 'authenticated' || !identityUid) {
      setTasks([]);
      setTasksLoading(false);
      setSubmissionsLoading(false);
      setProjects([]);
      setProjectTemplates([]);
      setSubmissions([]);
      setCreditTransactions([]);
      setMemberInvites([]);
      setEnrollmentRequests([]);
      setFormResponses([]);
      setEventRegistrations([]);
      setCompetitionEntries([]);
      setEventEntryLinks([]);
      setJudgeScores([]);
      setCompetitionResults([]);
      setWebsiteDraft(null);
      setWebsitePublished(null);
      setWebsiteReleases([]);
      setWebsitePages([]);
      setWebsitePageVersions([]);
      setPublications([]);
      setEditorialBoards([]);
      setMediaAssets([]);
      setPublicEvents([]);
      setPublicAnnouncements([]);
      setPublicAchievements([]);
      setPublicResults([]);
      setBackupRecords([]);
      setRecoveryLogs([]);
      setHandoverRecords([]);
      setInstitutionalAssets([]);
      setExportManifests([]);
      return;
    }

    // Reset scoped state cleanly when switching accounts or retrying sync
    setTasks([]);
    setSubmissions([]);
    setTasksLoading(true);
    setSubmissionsLoading(true);

    let cancelled = false;
    const unsubs: Array<() => void> = [];
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      unsubs.push(
        subscribeTasks(
          canReadAllTasks,
          identityUid,
          (nextTasks) => {
            setTasks(nextTasks);
            setTasksLoading(false);
          },
          (err) => {
            setTasksLoading(false);
            pushError('tasks')(err);
          },
        ),
      );
      unsubs.push(subscribeProjects(canReadAllProjects, identityUid, setProjects, pushError('projects')));
      unsubs.push(subscribeProjectTemplates(canManageProjects, setProjectTemplates, () => setProjectTemplates([])));
      unsubs.push(
        subscribeTaskSubmissions(
          canReadAllSubmissions,
          identityUid,
          (nextSubs) => {
            setSubmissions(nextSubs);
            setSubmissionsLoading(false);
          },
          (err) => {
            setSubmissionsLoading(false);
            pushError('task_submissions')(err);
          },
        ),
      );
      unsubs.push(
        subscribeCreditTransactions(
          canReadAllCredits ? { maxItems: 200 } : { memberUid: identityUid, maxItems: 100 },
          setCreditTransactions,
          pushError('credit_transactions'),
        ),
      );
      unsubs.push(
        subscribeFormResponses(canManageEvents, identityUid, setFormResponses, pushError('form_responses')),
      );
      unsubs.push(
        subscribeEventRegistrations(
          canManageEvents,
          identityUid,
          setEventRegistrations,
          pushError('event_registrations'),
        ),
      );
      unsubs.push(
        subscribeCompetitionEntries(
          canManageEvents,
          identityUid,
          setCompetitionEntries,
          pushError('competition_entries'),
        ),
      );
      unsubs.push(
        subscribeEventEntryLinks(canManageEvents, setEventEntryLinks, pushError('event_entry_links')),
      );
      unsubs.push(
        subscribeJudgeScores(canManageEvents, identityUid, setJudgeScores, pushError('judge_scores')),
      );
      unsubs.push(
        subscribeCompetitionResults(
          canManageEvents,
          setCompetitionResults,
          pushError('competition_results'),
        ),
      );

      if (canReadDirectoryAdmin) {
        unsubs.push(subscribeMemberInvites(setMemberInvites, pushError('member_invites')));
        unsubs.push(subscribeEnrollmentRequests(setEnrollmentRequests, pushError('enrollment_requests')));
      } else {
        setMemberInvites([]);
        setEnrollmentRequests([]);
      }

      // Stage 2.5 Website CMS subscriptions (public-safe collections for everyone + draft collections for authorized CMS editors)
      unsubs.push(subscribeWebsitePublished('sampriti', setWebsitePublished, () => setWebsitePublished(null)));
      unsubs.push(subscribeWebsiteReleases('sampriti', setWebsiteReleases, () => setWebsiteReleases([])));
      unsubs.push(subscribeWebsitePageVersions(setWebsitePageVersions, () => setWebsitePageVersions([])));
      unsubs.push(subscribePublicEventsProjection(setPublicEvents, () => setPublicEvents([])));
      unsubs.push(subscribePublicAnnouncements(setPublicAnnouncements, () => setPublicAnnouncements([])));
      unsubs.push(subscribePublicAchievements(setPublicAchievements, () => setPublicAchievements([])));
      unsubs.push(subscribePublicResults(setPublicResults, () => setPublicResults([])));

      if (canAccessCms) {
        unsubs.push(subscribeWebsiteDraft('sampriti', setWebsiteDraft, () => setWebsiteDraft(null)));
        unsubs.push(subscribeWebsitePages(setWebsitePages, () => setWebsitePages([])));
        unsubs.push(subscribePublications(setPublications, () => setPublications([])));
        unsubs.push(subscribeEditorialBoards(setEditorialBoards, () => setEditorialBoards([])));
        unsubs.push(subscribeMediaAssets(setMediaAssets, () => setMediaAssets([])));
      } else {
        setWebsiteDraft(null);
        setWebsitePages([]);
        unsubs.push(subscribePublishedPublicationsOnly(setPublications, () => setPublications([])));
        unsubs.push(subscribePublishedEditorialBoardsOnly(setEditorialBoards, () => setEditorialBoards([])));
        unsubs.push(subscribePublishedMediaAssetsOnly(setMediaAssets, () => setMediaAssets([])));
      }

      if (canReadBackups) {
        unsubs.push(subscribeBackupRecords(setBackupRecords, () => setBackupRecords([])));
        unsubs.push(subscribeHandoverRecords(setHandoverRecords, () => setHandoverRecords([])));
      } else {
        setBackupRecords([]);
        setHandoverRecords([]);
      }

      if (canReadRecovery) {
        unsubs.push(subscribeRecoveryLogs(setRecoveryLogs, () => setRecoveryLogs([])));
      } else {
        setRecoveryLogs([]);
      }

      if (canReadAssets) {
        unsubs.push(subscribeInstitutionalAssets(setInstitutionalAssets, () => setInstitutionalAssets([])));
      } else {
        setInstitutionalAssets([]);
      }

      if (effectiveRole === 'super_admin' && identityEmailVerified) {
        unsubs.push(subscribeExportManifests(setExportManifests, () => setExportManifests([])));
      } else {
        setExportManifests([]);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, [
    gateState,
    identityUid,
    identityEmailVerified,
    effectiveRole,
    canReadAllTasks,
    canReadAllSubmissions,
    canManageProjects,
    canReadAllProjects,
    canReadAllCredits,
    canReadDirectoryAdmin,
    canManageEvents,
    canAccessCms,
    canReadBackups,
    canReadRecovery,
    canReadAssets,
    syncGeneration,
    pushError,
  ]);

  const memberProjectIdsKey = useMemo(
    () =>
      projects
        .map((p) => p.id)
        .sort()
        .join(','),
    [projects],
  );

  useEffect(() => {
    if (gateState !== 'authenticated' || !identityUid) {
      setAnnouncements([]);
      setAnnouncementAcknowledgements([]);
      setVisibleMilestones([]);
      setCalendarEvents([]);
      setPersonalReminders([]);
      setMeetings([]);
      setMeetingResolutions([]);
      setMeetingActionItems([]);
      setRoomBookings([]);
      return;
    }
    const projectIds = memberProjectIdsKey ? memberProjectIdsKey.split(',').filter(Boolean) : [];
    const unsubAnn = subscribeAnnouncements(setAnnouncements, pushError('announcements'), {
      canManageAll: canManageAnnouncements,
      role: effectiveRole,
      projectIds,
    });
    const unsubAck = subscribeAnnouncementAcknowledgements(
      canManageAnnouncements,
      identityUid,
      setAnnouncementAcknowledgements,
      () => setAnnouncementAcknowledgements([]),
    );
    const unsubMs = subscribeVisibleProjectMilestones(
      canReadAllProjects,
      projectIds,
      setVisibleMilestones,
      () => setVisibleMilestones([]),
    );
    const unsubCal = subscribeCalendarEvents(
      {
        canManageAll: canManageCalendar,
        uid: identityUid,
        role: effectiveRole,
        projectIds,
      },
      setCalendarEvents,
      pushError('calendar_events'),
    );
    const unsubRem = subscribePersonalReminders(
      identityUid,
      setPersonalReminders,
      pushError('personal_reminders'),
    );
    const unsubMtg = subscribeMeetings(
      {
        canManageAll: canManageAllMeetings,
        uid: identityUid,
        role: effectiveRole,
        projectIds,
        pageLimit: meetingsLimit,
      },
      (items, meta) => {
        setMeetings(items);
        if (meta) setMeetingsMeta(meta);
      },
      pushError('meetings'),
    );
    const unsubRes = subscribeMeetingResolutions(
      canManageAllMeetings,
      identityUid,
      effectiveRole,
      setMeetingResolutions,
      () => setMeetingResolutions([]),
    );
    const unsubAct = subscribeMeetingActionItems(
      canReadAllActionItems,
      identityUid,
      setMeetingActionItems,
      () => setMeetingActionItems([]),
    );
    const unsubRoom = subscribeRoomBookings(setRoomBookings, () => setRoomBookings([]));
    return () => {
      unsubAnn();
      unsubAck();
      unsubMs();
      unsubCal();
      unsubRem();
      unsubMtg();
      unsubRes();
      unsubAct();
      unsubRoom();
    };
  }, [
    gateState,
    identityUid,
    effectiveRole,
    canManageAnnouncements,
    canManageCalendar,
    canManageAllMeetings,
    canReadAllActionItems,
    canReadAllProjects,
    memberProjectIdsKey,
    meetingsLimit,
    syncGeneration,
    pushError,
  ]);

  useEffect(() => {
    setMeetingsLimit(150);
    setMeetingsMeta({ loadedCount: 0, hasMore: false, pageLimit: 150 });
  }, [identityUid]);

  const loadMoreMeetings = useCallback(() => {
    setMeetingsLimit((prev) => Math.min(2000, prev + 150));
  }, []);

  const activeSession = useMemo(
    () =>
      sessions.find((s) => s.id === activeSessionPointer?.sessionId) ||
      sessions.find((s) => s.status === 'active') ||
      null,
    [sessions, activeSessionPointer?.sessionId],
  );

  const legacyBaselineSessionId = useMemo(
    () => activeSession?.id || sessions.find((s) => s.status !== 'archived')?.id || 'all',
    [activeSession?.id, sessions],
  );

  const selectedSessionId = useMemo(() => {
    if (selectedSessionIdState === 'all') return 'all';
    if (selectedSessionIdState && sessions.some((s) => s.id === selectedSessionIdState)) {
      return selectedSessionIdState;
    }
    return activeSession?.id || 'all';
  }, [selectedSessionIdState, sessions, activeSession?.id]);

  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId) || null,
    [sessions, selectedSessionId],
  );

  const isViewingHistoricalSession = Boolean(selectedSession && selectedSession.status === 'archived');

  const scopedEvents = useMemo(
    () =>
      events.filter((e) =>
        doesRecordBelongToSession(e.sessionId, selectedSessionId, legacyBaselineSessionId),
      ),
    [events, selectedSessionId, legacyBaselineSessionId],
  );

  const scopedTasks = useMemo(
    () =>
      tasks.filter((t) =>
        doesRecordBelongToSession(t.sessionId, selectedSessionId, legacyBaselineSessionId),
      ),
    [tasks, selectedSessionId, legacyBaselineSessionId],
  );

  const scopedProjects = useMemo(
    () =>
      projects.filter((p) =>
        doesRecordBelongToSession(p.sessionId, selectedSessionId, legacyBaselineSessionId),
      ),
    [projects, selectedSessionId, legacyBaselineSessionId],
  );

  const scopedCreditTransactions = useMemo(
    () =>
      creditTransactions.filter((c) =>
        doesRecordBelongToSession(c.sessionId, selectedSessionId, legacyBaselineSessionId),
      ),
    [creditTransactions, selectedSessionId, legacyBaselineSessionId],
  );

  const scopedAnnouncements = useMemo(
    () =>
      announcements.filter((a) =>
        doesRecordBelongToSession(a.sessionId, selectedSessionId, legacyBaselineSessionId),
      ),
    [announcements, selectedSessionId, legacyBaselineSessionId],
  );

  const derivedNotifications = useMemo(() => {
    if (gateState !== 'authenticated' || !identityUid) return [];
    const baseDerived = buildDerivedNotifications({
      uid: identityUid,
      tasks: scopedTasks,
      submissions,
      announcements: scopedAnnouncements,
      acknowledgements: announcementAcknowledgements,
      isStaffReviewer: Boolean(myPermissions['submissions.review']),
    });
    const calCfg = config.calendarConfig || DEFAULT_CALENDAR_CONFIG;
    const nowMs = Date.now();
    const calItems = deriveUnifiedCalendarItems({
      uid: identityUid,
      role: effectiveRole,
      permissions: myPermissions,
      memberBatchOrDepartment: profile?.batchOrDepartment,
      tasks: scopedTasks,
      submissions,
      projects: scopedProjects,
      milestones: visibleMilestones,
      events: scopedEvents,
      publications,
      announcements: scopedAnnouncements,
      sessions,
      teams,
      customEvents: calendarEvents,
      personalReminders,
      calendarConfig: calCfg,
      timeZone: config.dashboardPreferences?.operationalTimezone || DEFAULT_OPERATIONAL_TIMEZONE,
      rangeStartMs: nowMs - 3 * 86_400_000,
      rangeEndMs: nowMs + 14 * 86_400_000,
    });
    const mtgItems = deriveMeetingCalendarItems({
      uid: identityUid,
      role: effectiveRole,
      meetings,
      timeZone: config.dashboardPreferences?.operationalTimezone || DEFAULT_OPERATIONAL_TIMEZONE,
    });
    const calDerived = buildDerivedCalendarNotifications({
      uid: identityUid,
      items: [...calItems, ...mtgItems],
      defaultIntervalsMinutes: calCfg.defaultReminderIntervals,
      nowMs,
    });
    return [...baseDerived, ...calDerived].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || ''),
    );
  }, [
    gateState,
    identityUid,
    effectiveRole,
    profile?.batchOrDepartment,
    scopedTasks,
    submissions,
    scopedAnnouncements,
    announcementAcknowledgements,
    scopedProjects,
    visibleMilestones,
    scopedEvents,
    publications,
    sessions,
    teams,
    calendarEvents,
    personalReminders,
    meetings,
    config.calendarConfig,
    config.dashboardPreferences?.operationalTimezone,
    myPermissions,
  ]);

  const notifications = useMemo(() => {
    const prefs = profile?.notificationPrefs;
    const activePersisted = persistedNotifications.filter(
      (n) => !n.archived && notificationMatchesPreferences(n, prefs),
    );
    const activeDerived = derivedNotifications.filter((n) =>
      notificationMatchesPreferences(n, prefs),
    );
    return [...activePersisted, ...activeDerived].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || ''),
    );
  }, [persistedNotifications, derivedNotifications, profile?.notificationPrefs]);

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  return (
    <PortalDataContext.Provider
      value={{
        members,
        roleDefinitions,
        myPermissions,
        hasPermission,
        workflowTemplates,
        workflowVersions,
        eventTemplates,
        formDefinitions,
        formVersions,
        formResponses,
        eventRegistrations,
        competitionEntries,
        eventEntryLinks,
        judgingRubrics,
        rubricVersions,
        judgeScores,
        competitionResults,
        websiteDraft,
        websitePublished,
        websiteReleases,
        websitePages,
        websitePageVersions,
        publications,
        editorialBoards,
        mediaAssets,
        publicEvents,
        publicAnnouncements,
        publicAchievements,
        publicResults,
        memberInvites,
        enrollmentRequests,
        bootstrapInfo,
        successionRecord,
        sessions,
        activeSessionPointer,
        activeSession,
        selectedSessionId,
        setSelectedSessionId: setSelectedSessionIdState,
        selectedSession,
        isViewingHistoricalSession,
        legacyBaselineSessionId,
        events,
        tasks,
        tasksLoading,
        submissionsLoading,
        projects,
        projectTemplates,
        scopedEvents,
        scopedTasks,
        scopedProjects,
        teams,
        submissions,
        creditTransactions,
        scopedCreditTransactions,
        announcements,
        scopedAnnouncements,
        announcementAcknowledgements,
        visibleMilestones,
        calendarEvents,
        personalReminders,
        meetings,
        meetingsMeta,
        loadMoreMeetings,
        meetingResolutions,
        meetingActionItems,
        roomBookings,
        notifications,
        persistedNotifications,
        derivedNotifications,
        auditLogs,
        creditPolicy,
        portalConfig,
        unreadNotificationsCount,
        backupRecords,
        recoveryLogs,
        handoverRecords,
        institutionalAssets,
        exportManifests,
        dataErrors,
        dataErrorDetails,
        retrySync,
      }}
    >
      {children}
    </PortalDataContext.Provider>
  );
};

export function usePortalData(): PortalDataContextValue {
  const ctx = useContext(PortalDataContext);
  if (!ctx) {
    throw new Error('usePortalData must be used inside PortalDataProvider');
  }
  return ctx;
}
