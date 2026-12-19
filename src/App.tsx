import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { APP_CONFIG } from '@/config/app.config';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import { ConfigurationProvider } from '@/contexts/ConfigurationContext';
import { PortalDataProvider, usePortalData } from '@/contexts/PortalDataContext';
import { subscribeForegroundPushMessages } from '@/services/messaging/fcm.service';
import {
  AccessDeniedScreen,
  FirebaseConfigMissingScreen,
  LoadingPortalScreen,
  PendingApprovalScreen,
  ProfileSetupErrorScreen,
} from '@/components/auth/AccessStates';
import { LoginPage } from '@/components/auth/LoginPage';
import { PortalShell } from '@/components/layout/PortalShell';
import { DashboardOverviewPage } from '@/pages/DashboardOverviewPage';
import { EventsPage } from '@/pages/EventsPage';
import { ProjectWorkspacePage } from '@/pages/ProjectWorkspacePage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { MyWorkPage } from '@/pages/MyWorkPage';
import { ReviewInboxPage } from '@/pages/ReviewInboxPage';
import { TasksPage } from '@/pages/TasksPage';
import { MembersDirectoryPage } from '@/pages/MembersDirectoryPage';
import { MemberProfilePage } from '@/pages/MemberProfilePage';
import { PerformanceCreditsPage } from '@/pages/PerformanceCreditsPage';
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { AnnouncementsPage } from '@/pages/AnnouncementsPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { MeetingsPage } from '@/pages/MeetingsPage';
import { LeadershipDashboardPage } from '@/pages/LeadershipDashboardPage';
import { ContributionsPage } from '@/pages/ContributionsPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { MeetingDetailPage } from '@/pages/MeetingDetailPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { AdminSettingsPage } from '@/pages/AdminSettingsPage';
import { WebsitePreviewPage } from '@/pages/WebsitePreviewPage';
import { hasAnyCmsPermission } from '@/config/permissionCatalog';
import { hasAnyReviewResponsibility } from '@/utils/workspaceHelpers';

const LazyCertificateDesignerPage = React.lazy(() =>
  import('@/pages/CertificateDesignerPage').then((m) => ({ default: m.CertificateDesignerPage })),
);
const LazyCertificatesPage = React.lazy(() =>
  import('@/pages/CertificatesPage').then((m) => ({ default: m.CertificatesPage })),
);
const LazyMemberDocumentVaultPage = React.lazy(() =>
  import('@/pages/MemberDocumentVaultPage').then((m) => ({ default: m.MemberDocumentVaultPage })),
);
const LazyCertificateVerificationPage = React.lazy(() =>
  import('@/pages/CertificateVerificationPage').then((m) => ({ default: m.CertificateVerificationPage })),
);
const LazyRecognitionPage = React.lazy(() =>
  import('@/pages/RecognitionPage').then((m) => ({ default: m.RecognitionPage })),
);
const LazyCorrespondencePage = React.lazy(() =>
  import('@/pages/CorrespondencePage').then((m) => ({ default: m.CorrespondencePage })),
);

const CertificatesRouteGuard: React.FC = () => {
  const { effectiveRole } = useAuth();
  const { hasPermission } = usePortalData();
  const allowed =
    effectiveRole === 'super_admin' ||
    hasPermission('certificates.prepare') ||
    hasPermission('certificates.approve') ||
    hasPermission('certificates.issue') ||
    hasPermission('certificates.revoke');
  if (!allowed) {
    return (
      <AccessDeniedScreen
        title="Certificate Issuance Centre Restricted"
        message="Issuance workspace access requires Super Admin authority or an explicit certificate preparation, approval, issuance, or revocation permission."
        showSignOut={false}
      />
    );
  }
  return (
    <React.Suspense
      fallback={
        <div className="flex h-64 items-center justify-center text-sm text-navy-800">
          Loading Certificate Issuance Centre…
        </div>
      }
    >
      <LazyCertificatesPage />
    </React.Suspense>
  );
};

const CertificateDesignerRouteGuard: React.FC = () => {
  const { effectiveRole } = useAuth();
  const { hasPermission } = usePortalData();
  const allowed = effectiveRole === 'super_admin' || hasPermission('certificates.templates.manage');
  if (!allowed) {
    return (
      <AccessDeniedScreen
        title="Certificate Design Studio Restricted"
        message="Template management requires Super Admin authority or the explicit certificates.templates.manage permission."
        showSignOut={false}
      />
    );
  }
  return (
    <React.Suspense
      fallback={
        <div className="flex h-screen items-center justify-center bg-beige-50 text-sm text-navy-800">
          Loading Certificate Design Studio…
        </div>
      }
    >
      <LazyCertificateDesignerPage />
    </React.Suspense>
  );
};

const ReviewInboxRouteGuard: React.FC = () => {
  const { identity, effectiveRole } = useAuth();
  const { tasks, hasPermission } = usePortalData();
  const uid = identity?.uid || '';
  const allowed = hasAnyReviewResponsibility(
    tasks,
    uid,
    effectiveRole,
    hasPermission('submissions.review'),
  );
  if (!allowed) {
    return (
      <AccessDeniedScreen
        title="Review Inbox Restricted"
        message="Review Inbox access requires review responsibility: Super Admin, a custom role granting submission review authority, or explicit designation as a reviewer on an assigned task."
        showSignOut={false}
      />
    );
  }
  return <ReviewInboxPage />;
};

const AdminStudioRouteGuard: React.FC = () => {
  const { effectiveRole } = useAuth();
  const { hasPermission, myPermissions } = usePortalData();
  const canAccessStudio =
    effectiveRole === 'super_admin' ||
    effectiveRole === 'secretary' ||
    hasPermission('config.edit_draft') ||
    hasPermission('events.manage') ||
    hasAnyCmsPermission(myPermissions) ||
    hasPermission('continuity.backup') ||
    hasPermission('continuity.recovery') ||
    hasPermission('continuity.assets') ||
    hasPermission('certificates.templates.manage');
  if (!canAccessStudio) {
    return (
      <AccessDeniedScreen
        title="Restricted Section"
        message="Administration Studio access requires Super Admin, Secretary, event manager, CMS editor, or draft editor permissions."
        showSignOut={false}
      />
    );
  }
  return <AdminSettingsPage />;
};

const ProtectedPortalRoutes: React.FC = () => {
  const { gateState, missingEnvKeys, authError, identity } = useAuth();
  const [pushToast, setPushToast] = useState<{ title: string; body: string } | null>(null);

  useEffect(() => {
    if (gateState !== 'authenticated') return;
    let unsub: (() => void) | undefined;
    void subscribeForegroundPushMessages((msg) => {
      setPushToast(msg);
      setTimeout(() => setPushToast(null), 6000);
    }).then((fn) => {
      unsub = fn;
    });
    return () => unsub?.();
  }, [gateState]);

  if (gateState === 'config_missing') {
    return <FirebaseConfigMissingScreen missingKeys={missingEnvKeys} />;
  }
  if (gateState === 'loading') {
    return <LoadingPortalScreen />;
  }
  if (gateState === 'unauthenticated') {
    return <LoginPage />;
  }
  if (gateState === 'pending_approval') {
    return <PendingApprovalScreen />;
  }
  if (gateState === 'error') {
    return <ProfileSetupErrorScreen errorMessage={authError} />;
  }
  if (gateState === 'suspended') {
    return (
      <AccessDeniedScreen
        title="Membership Suspended"
        message="Your SAMPRITI portal membership is currently suspended. Contact a Super Admin to restore access."
      />
    );
  }

  return (
    <PortalDataProvider>
      <Routes>
        <Route path="/admin/certificates/designer" element={<CertificateDesignerRouteGuard />} />
        <Route path="/admin/certificates/designer/:templateId" element={<CertificateDesignerRouteGuard />} />
        <Route
          path="*"
          element={
            <PortalShell>
              {pushToast && (
                <div className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border border-navy-800 bg-navy-900 p-4 text-white shadow-2xl">
                  <p className="text-xs font-bold text-beige-200">{pushToast.title}</p>
                  <p className="mt-1 text-xs text-navy-100">{pushToast.body}</p>
                </div>
              )}
              <Routes>
                <Route path="/" element={<DashboardOverviewPage />} />
                <Route path="/my-work" element={<MyWorkPage />} />
                <Route path="/reviews" element={<ReviewInboxRouteGuard />} />
                <Route path="/events" element={<EventsPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/projects/:projectId" element={<ProjectWorkspacePage />} />
                <Route path="/calendar" element={<CalendarPage />} />
                <Route path="/meetings" element={<MeetingsPage />} />
                <Route path="/meetings/:meetingId" element={<MeetingDetailPage />} />
                <Route path="/leadership" element={<LeadershipDashboardPage />} />
                <Route path="/contributions" element={<ContributionsPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/certificates" element={<CertificatesRouteGuard />} />
                <Route path="/documents" element={<React.Suspense fallback={<LoadingPortalScreen />}><LazyMemberDocumentVaultPage key={identity?.uid} /></React.Suspense>} />
                <Route path="/recognition" element={<React.Suspense fallback={<LoadingPortalScreen />}><LazyRecognitionPage key={identity?.uid} /></React.Suspense>} />
                <Route path="/letters" element={<React.Suspense fallback={<LoadingPortalScreen />}><LazyCorrespondencePage key={identity?.uid} /></React.Suspense>} />
                <Route path="/verify/:verificationId?" element={<React.Suspense fallback={<LoadingPortalScreen />}><LazyCertificateVerificationPage /></React.Suspense>} />
                <Route path="/members" element={<MembersDirectoryPage />} />
                <Route path="/members/:uid" element={<MemberProfilePage />} />
                <Route path="/credits" element={<PerformanceCreditsPage />} />
                <Route path="/leaderboard" element={<LeaderboardPage />} />
                <Route path="/announcements" element={<AnnouncementsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route
                  path="/admin/*"
                  element={<AdminStudioRouteGuard />}
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </PortalShell>
          }
        />
      </Routes>
    </PortalDataProvider>
  );
};

export const App: React.FC = () => (
  <BrowserRouter basename={APP_CONFIG.basePath}>
    <AuthProvider>
      <ConfigurationProvider>
        <Routes>
          <Route path="/website-preview" element={<WebsitePreviewPage />} />
          <Route path="/website-preview/:slug" element={<WebsitePreviewPage />} />
          <Route path="*" element={<ProtectedPortalRoutes />} />
        </Routes>
      </ConfigurationProvider>
    </AuthProvider>
  </BrowserRouter>
);

export default App;
