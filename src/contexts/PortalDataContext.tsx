import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useConfiguration } from '@/contexts/ConfigurationContext';
import {
  subscribeAllMembers,
  subscribeEnrollmentRequests,
  subscribeMemberInvites,
} from '@/services/db/members.repo';
import { subscribeEvents } from '@/services/db/events.repo';
import { subscribeTasks, subscribeTaskSubmissions, subscribeTeams } from '@/services/db/tasks.repo';
import { subscribeCreditTransactions } from '@/services/db/credits.repo';
import { subscribeAnnouncements } from '@/services/db/announcements.repo';
import { subscribeNotificationsForUser } from '@/services/db/notifications.repo';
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
  resolveEffectivePermissions,
  type EffectivePermissionMap,
} from '@/config/permissionCatalog';
import {
  subscribeAuditLogs,
  subscribeBootstrapInfo,
  subscribeSuccessionRecord,
} from '@/services/db/admin.repo';
import type {
  AcademicSession,
  ActiveSessionPointer,
  AuditLogEntry,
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
  JudgeScore,
  JudgingRubric,
  MemberInvite,
  MemberProfile,
  PermissionKey,
  PortalConfigSettings,
  PortalNotification,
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
  scopedEvents: SocietyEvent[];
  scopedTasks: SocietyTask[];
  teams: SocietyTeam[];
  submissions: TaskSubmission[];
  creditTransactions: CreditTransaction[];
  scopedCreditTransactions: CreditTransaction[];
  announcements: SocietyAnnouncement[];
  scopedAnnouncements: SocietyAnnouncement[];
  notifications: PortalNotification[];
  auditLogs: AuditLogEntry[];
  creditPolicy: CreditPolicySettings;
  portalConfig: PortalConfigSettings;
  unreadNotificationsCount: number;
  dataErrors: string[];
}

const PortalDataContext = createContext<PortalDataContextValue | null>(null);

export const PortalDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { gateState, identity, effectiveRole, profile } = useAuth();
  const { creditPolicy, portalConfig } = useConfiguration();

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
  const [memberInvites, setMemberInvites] = useState<MemberInvite[]>([]);
  const [enrollmentRequests, setEnrollmentRequests] = useState<EnrollmentRequest[]>([]);
  const [bootstrapInfo, setBootstrapInfo] = useState<BootstrapConfigInfo | null>(null);
  const [successionRecord, setSuccessionRecord] = useState<SuperAdminSuccessionRecord | null>(null);
  const [sessions, setSessions] = useState<AcademicSession[]>([]);
  const [activeSessionPointer, setActiveSessionPointer] = useState<ActiveSessionPointer | null>(null);
  const [selectedSessionIdState, setSelectedSessionIdState] = useState<string>('');
  const [events, setEvents] = useState<SocietyEvent[]>([]);
  const [tasks, setTasks] = useState<SocietyTask[]>([]);
  const [teams, setTeams] = useState<SocietyTeam[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [creditTransactions, setCreditTransactions] = useState<CreditTransaction[]>([]);
  const [announcements, setAnnouncements] = useState<SocietyAnnouncement[]>([]);
  const [notifications, setNotifications] = useState<PortalNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [dataErrors, setDataErrors] = useState<string[]>([]);

  useEffect(() => {
    if (gateState !== 'authenticated' || !identity) {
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
      setNotifications([]);
      setAuditLogs([]);
      return;
    }

    setDataErrors([]);

    const pushError = (source: string) => (err: Error) => {
      const msg = `[${source}] ${err.message}`;
      setDataErrors((prev) => (prev.includes(msg) ? prev : [...prev, msg]));
    };

    const unsubs: Array<() => void> = [];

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
    unsubs.push(subscribeAnnouncements(setAnnouncements, pushError('announcements')));
    unsubs.push(subscribeNotificationsForUser(identity.uid, setNotifications, pushError('notifications')));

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

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [gateState, identity, effectiveRole]);

  const myPermissions = useMemo(
    () =>
      resolveEffectivePermissions(
        profile || (effectiveRole ? { role: effectiveRole, status: 'active', customRoleId: null } : null),
        roleDefinitions,
      ),
    [profile, effectiveRole, roleDefinitions],
  );

  const hasPermission = useMemo(
    () => (perm: PermissionKey) => Boolean(myPermissions[perm]),
    [myPermissions],
  );

  const canReadAllTasks = Boolean(myPermissions['tasks.manage'] || myPermissions['submissions.review']);
  const canReadAllSubmissions = Boolean(
    myPermissions['submissions.review'] || myPermissions['tasks.manage'],
  );
  const canReadAllCredits = Boolean(
    myPermissions['credits.award'] || myPermissions['submissions.review'],
  );
  const canReadDirectoryAdmin = Boolean(
    myPermissions['member_directory.manage'] || myPermissions['membership.approve'],
  );
  const canManageEvents = Boolean(myPermissions['events.manage']);

  useEffect(() => {
    if (gateState !== 'authenticated' || !identity) {
      setTasks([]);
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
      return;
    }

    const pushError = (source: string) => (err: Error) => {
      const msg = `[${source}] ${err.message}`;
      setDataErrors((prev) => (prev.includes(msg) ? prev : [...prev, msg]));
    };

    const unsubs: Array<() => void> = [];
    unsubs.push(subscribeTasks(canReadAllTasks, identity.uid, setTasks, pushError('tasks')));
    unsubs.push(
      subscribeTaskSubmissions(canReadAllSubmissions, identity.uid, setSubmissions, pushError('task_submissions')),
    );
    unsubs.push(
      subscribeCreditTransactions(
        canReadAllCredits ? { maxItems: 200 } : { memberUid: identity.uid, maxItems: 100 },
        setCreditTransactions,
        pushError('credit_transactions'),
      ),
    );
    unsubs.push(
      subscribeFormResponses(canManageEvents, identity.uid, setFormResponses, pushError('form_responses')),
    );
    unsubs.push(
      subscribeEventRegistrations(
        canManageEvents,
        identity.uid,
        setEventRegistrations,
        pushError('event_registrations'),
      ),
    );
    unsubs.push(
      subscribeCompetitionEntries(
        canManageEvents,
        identity.uid,
        setCompetitionEntries,
        pushError('competition_entries'),
      ),
    );
    unsubs.push(
      subscribeEventEntryLinks(canManageEvents, setEventEntryLinks, pushError('event_entry_links')),
    );
    unsubs.push(
      subscribeJudgeScores(canManageEvents, identity.uid, setJudgeScores, pushError('judge_scores')),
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

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    gateState,
    identity,
    canReadAllTasks,
    canReadAllSubmissions,
    canReadAllCredits,
    canReadDirectoryAdmin,
    canManageEvents,
  ]);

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
        scopedEvents,
        scopedTasks,
        teams,
        submissions,
        creditTransactions,
        scopedCreditTransactions,
        announcements,
        scopedAnnouncements,
        notifications,
        auditLogs,
        creditPolicy,
        portalConfig,
        unreadNotificationsCount,
        dataErrors,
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
