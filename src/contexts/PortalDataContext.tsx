import React, { createContext, useContext, useEffect, useState } from 'react';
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
  subscribeAuditLogs,
  subscribeBootstrapInfo,
  subscribeSuccessionRecord,
} from '@/services/db/admin.repo';
import type {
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
  events: SocietyEvent[];
  tasks: SocietyTask[];
  teams: SocietyTeam[];
  submissions: TaskSubmission[];
  creditTransactions: CreditTransaction[];
  announcements: SocietyAnnouncement[];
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

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [gateState, identity, effectiveRole]);

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  return (
    <PortalDataContext.Provider
      value={{
        members,
        memberInvites,
        enrollmentRequests,
        bootstrapInfo,
        successionRecord,
        events,
        tasks,
        teams,
        submissions,
        creditTransactions,
        announcements,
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
