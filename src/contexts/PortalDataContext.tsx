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
  CreditPolicySettings,
  CreditTransaction,
  EnrollmentRequest,
  MemberInvite,
  MemberProfile,
  PortalConfigSettings,
  PortalNotification,
  SocietyAnnouncement,
  SocietyEvent,
  SocietyTask,
  SocietyTeam,
  SuperAdminSuccessionRecord,
  TaskSubmission,
} from '@/types/domain';

interface PortalDataContextValue {
  members: MemberProfile[];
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
  const { gateState, identity, effectiveRole } = useAuth();
  const { creditPolicy, portalConfig } = useConfiguration();

  const [members, setMembers] = useState<MemberProfile[]>([]);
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
      setMemberInvites([]);
      setEnrollmentRequests([]);
      setBootstrapInfo(null);
      setSuccessionRecord(null);
      setSessions([]);
      setActiveSessionPointer(null);
      setSelectedSessionIdState('');
      setEvents([]);
      setTasks([]);
      setTeams([]);
      setSubmissions([]);
      setCreditTransactions([]);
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
    unsubs.push(subscribeEvents(setEvents, pushError('events')));
    unsubs.push(subscribeTasks(effectiveRole, identity.uid, setTasks, pushError('tasks')));
    unsubs.push(subscribeTeams(setTeams, pushError('teams')));
    unsubs.push(subscribeTaskSubmissions(effectiveRole, identity.uid, setSubmissions, pushError('task_submissions')));
    unsubs.push(
      subscribeCreditTransactions(
        effectiveRole === 'member' ? { memberUid: identity.uid, maxItems: 100 } : { maxItems: 200 },
        setCreditTransactions,
        pushError('credit_transactions'),
      ),
    );
    unsubs.push(subscribeAnnouncements(setAnnouncements, pushError('announcements')));
    unsubs.push(subscribeNotificationsForUser(identity.uid, setNotifications, pushError('notifications')));

    if (effectiveRole === 'super_admin' || effectiveRole === 'secretary') {
      unsubs.push(subscribeMemberInvites(setMemberInvites, pushError('member_invites')));
      unsubs.push(subscribeEnrollmentRequests(setEnrollmentRequests, pushError('enrollment_requests')));
    } else {
      setMemberInvites([]);
      setEnrollmentRequests([]);
    }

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
