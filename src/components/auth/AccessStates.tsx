import React, { useEffect, useState } from 'react';
import { AlertTriangle, Clock, KeyRound, LogOut, Send, ShieldOff } from 'lucide-react';
import { USE_FIREBASE_EMULATORS } from '@/config/firebase.config';
import { useAuth } from '@/contexts/AuthContext';
import { subscribeOwnEnrollmentRequest } from '@/services/db/members.repo';
import { backendApi } from '@/services/functions/backendApi';
import type { EnrollmentRequest } from '@/types/domain';

export const FirebaseConfigMissingScreen: React.FC<{ missingKeys: string[] }> = ({
  missingKeys,
}) => (
  <div className="min-h-screen bg-beige-100 flex items-center justify-center p-6">
    <div className="max-w-2xl w-full portal-card p-8 sm:p-10 shadow-elevated">
      <div className="flex items-center gap-3 text-navy-800">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-beige-200 border border-beige-300">
          <KeyRound className="h-5 w-5 text-navy-900" />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-navy-600">
            SAMPRITI Portal • Environment Setup Required
          </p>
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Connect Your Development Firebase Project
          </h1>
        </div>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-slate-600">
        No Firebase credentials are hardcoded in this codebase. To activate Authentication, Cloud
        Firestore, Storage, Cloud Functions, and Cloud Messaging, copy{' '}
        <code className="rounded bg-beige-200 px-1.5 py-0.5 font-mono text-xs text-navy-900">
          .env.example
        </code>{' '}
        to{' '}
        <code className="rounded bg-beige-200 px-1.5 py-0.5 font-mono text-xs text-navy-900">
          .env.local
        </code>{' '}
        and supply the missing environment variables below:
      </p>

      <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-900">
          <AlertTriangle className="h-4 w-4" />
          Missing Required Variables
        </div>
        <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono text-xs text-amber-950">
          {missingKeys.map((k) => (
            <li key={k} className="rounded bg-white/80 px-2.5 py-1 border border-amber-200/80">
              {k}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 rounded-xl border border-beige-200 bg-beige-50 p-4 text-xs text-slate-700 space-y-1.5">
        <p className="font-semibold text-navy-900">Next steps once your Firebase keys are added:</p>
        <p>1. Enable Authentication (Email/Password &amp; Google), Cloud Firestore, and Firebase Storage.</p>
        <p>2. Deploy <code className="font-mono">firestore.rules</code>, <code className="font-mono">storage.rules</code>, <code className="font-mono">firestore.indexes.json</code>, and <code className="font-mono">functions/</code>.</p>
        <p>3. Run <code className="font-mono">node scripts/bootstrap-super-admin.mjs</code> to assign the first Super Admin.</p>
      </div>
    </div>
  </div>
);

export const AccessDeniedScreen: React.FC<{
  title?: string;
  message?: string;
  showSignOut?: boolean;
}> = ({
  title = 'Access Suspended or Denied',
  message = 'Your account does not currently have active access to this section of the SAMPRITI Management Portal.',
  showSignOut = true,
}) => {
  const { signOut, identity } = useAuth();

  return (
    <div className="min-h-screen bg-beige-100 flex items-center justify-center p-6">
      <div className="max-w-md w-full portal-card p-8 text-center shadow-elevated">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 border border-rose-200 text-rose-700">
          <ShieldOff className="h-7 w-7" />
        </div>
        <h1 className="mt-5 font-serif text-2xl font-bold text-navy-900">{title}</h1>
        <p className="mt-2 text-sm text-slate-600">{message}</p>
        {identity?.email && (
          <p className="mt-3 rounded-lg bg-beige-100 px-3 py-1.5 font-mono text-xs text-navy-800">
            Signed in as: {identity.email}
          </p>
        )}
        {showSignOut && (
          <button onClick={() => void signOut()} className="btn-primary mt-6 w-full">
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        )}
      </div>
    </div>
  );
};

export const LoadingPortalScreen: React.FC = () => {
  const { signOut, identity } = useAuth();
  const [slowLoad, setSlowLoad] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setSlowLoad(true), 3500);
    return () => window.clearTimeout(t);
  }, []);

  return (
    <div className="min-h-screen bg-beige-100 flex flex-col items-center justify-center p-6 text-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-beige-300 border-t-navy-800" />
      <p className="mt-4 font-serif text-xl font-semibold text-navy-900">SAMPRITI Portal</p>
      <p className="mt-1 text-xs text-slate-500">
        Verifying authenticated session and role claims...
      </p>
      {slowLoad && identity && (
        <div className="mt-5 space-y-2">
          <p className="text-xs text-slate-500">
            Taking longer than expected for {identity.email}.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="btn-secondary py-1.5 px-4 text-xs"
          >
            <LogOut className="h-3.5 w-3.5" />
            Cancel &amp; Sign Out
          </button>
        </div>
      )}
    </div>
  );
};

export const ProfileSetupErrorScreen: React.FC<{ errorMessage: string | null }> = ({
  errorMessage,
}) => {
  const { refreshSession, signOut, identity } = useAuth();

  return (
    <div className="min-h-screen bg-beige-100 flex items-center justify-center p-6">
      <div className="max-w-lg w-full portal-card p-8 shadow-elevated">
        <div className="flex items-center gap-3 text-rose-700">
          <AlertTriangle className="h-6 w-6 shrink-0" />
          <h1 className="font-serif text-2xl font-bold text-navy-900">
            Could Not Initialize Member Profile
          </h1>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          You signed in as <span className="font-semibold text-navy-900">{identity?.email}</span>,
          but the portal backend could not provision or read your <code className="font-mono">members</code>{' '}
          record.
        </p>
        {errorMessage && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 font-mono text-xs text-rose-800">
            {errorMessage}
          </div>
        )}
        <div className="mt-4 rounded-xl border border-beige-200 bg-beige-50 p-3.5 text-xs text-slate-600 space-y-1">
          <p className="font-semibold text-navy-900">Common causes:</p>
          <p>• Cloud Firestore is not yet created, or <code className="font-mono">firestore.rules</code> are not deployed yet in Firebase Console.</p>
          <p>• If using Blaze Cloud Functions (<code className="font-mono">VITE_USE_CLOUD_FUNCTIONS=true</code>), ensure <code className="font-mono">functions/</code> is deployed.</p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => void refreshSession()} className="btn-primary flex-1">
            Retry Connection
          </button>
          <button type="button" onClick={() => void signOut()} className="btn-secondary flex-1">
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};

export const PendingApprovalScreen: React.FC = () => {
  const { identity, pendingVerifiedRole, sendVerificationEmail, refreshSession, signOut } = useAuth();
  const [requestDoc, setRequestDoc] = useState<EnrollmentRequest | null>(null);
  const [name, setName] = useState(identity?.displayName || '');
  const [designation, setDesignation] = useState('Editorial Member');
  const [batchOrDepartment, setBatchOrDepartment] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!identity?.uid) return;
    return subscribeOwnEnrollmentRequest(identity.uid, (req) => {
      setRequestDoc(req);
      if (req?.status === 'approved') {
        void refreshSession();
      }
    });
  }, [identity?.uid, refreshSession]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await backendApi.submitEnrollmentRequest({
        name: name.trim(),
        designation: designation.trim(),
        batchOrDepartment: batchOrDepartment.trim(),
        reason: reason.trim(),
      });
      setFeedback('Access request submitted. An administrator or secretary will review your request.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit enrollment request.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-beige-100 flex items-center justify-center p-6">
      <div className="max-w-lg w-full portal-card p-8 shadow-elevated space-y-5">
        <div className="flex items-center gap-3 text-navy-900">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-beige-200 border border-beige-300">
            <Clock className="h-6 w-6 text-navy-800" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-navy-600">
              Invite-Only Membership Portal
            </p>
            <h1 className="font-serif text-2xl font-bold text-navy-900">
              {requestDoc?.status === 'pending'
                ? 'Awaiting Administrative Approval'
                : requestDoc?.status === 'rejected'
                  ? 'Enrollment Request Declined'
                  : 'Request SAMPRITI Portal Access'}
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-600">
          Signed in as <span className="font-semibold text-navy-900">{identity?.email}</span>. New member enrollment is restricted to pre-approved invites or staff approval.
        </p>

        {USE_FIREBASE_EMULATORS && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
            <p className="font-bold">Local Emulator Environment Active (`demo-sampriti-local-test`)</p>
            <p>
              Signing in with Google in the local emulator creates a separate synthetic emulator account rather than matching your production Super Admin record. Sign out and use the seeded emulator Super Admin credentials (<code className="font-mono">superadmin.demo@sampriti.local</code>) for local acceptance testing.
            </p>
          </div>
        )}

        {pendingVerifiedRole && (
          <div className="rounded-xl border border-navy-200 bg-navy-50 p-3.5 text-xs text-navy-900 space-y-2">
            <p className="font-bold">
              Email Verification Required for Reserved Role ({pendingVerifiedRole.replace('_', ' ').toUpperCase()})
            </p>
            <p>
              Your email matches an authorized governance record, but Firestore Security Rules require a verified email token (<code className="font-mono">email_verified == true</code>) before activating this role.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendVerificationEmail()
                    .then(() => setFeedback('Verification email sent. Verify your inbox, then click Refresh Status.'))
                    .catch((e) => setError(e instanceof Error ? e.message : 'Unable to send verification email.'))
                }
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void refreshSession()}
                className="btn-primary py-1.5 px-3 text-xs"
              >
                Check Verification &amp; Retry
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {error}
          </div>
        )}
        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
            {feedback}
          </div>
        )}

        {requestDoc?.status === 'pending' ? (
          <div className="rounded-xl border border-beige-300 bg-beige-50 p-4 text-xs text-slate-700 space-y-1.5">
            <p className="font-semibold text-navy-900">Request Submitted</p>
            <p>
              Name: <span className="font-medium">{requestDoc.name}</span> ({requestDoc.designation})
            </p>
            {requestDoc.requestedAt && (
              <p className="text-slate-500">
                Submitted: {new Date(requestDoc.requestedAt).toLocaleString('en-IN')}
              </p>
            )}
          </div>
        ) : requestDoc?.status === 'rejected' ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 space-y-1">
            <p className="font-semibold">Previous request was not approved</p>
            {requestDoc.reviewNote && <p>Note: {requestDoc.reviewNote}</p>}
          </div>
        ) : (
          <form onSubmit={handleSubmitRequest} className="space-y-3">
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Full Name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="input-field mt-1"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Designation / Role</label>
                <input
                  required
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="Editorial Member"
                  className="input-field mt-1"
                />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase text-navy-800">Batch / Department</label>
                <input
                  value={batchOrDepartment}
                  onChange={(e) => setBatchOrDepartment(e.target.value)}
                  placeholder="e.g., 2023 MBBS"
                  className="input-field mt-1"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold uppercase text-navy-800">Reason / Verification Note</label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Mention your committee or contributor role in SAMPRITI..."
                className="input-field mt-1"
              />
            </div>
            <button type="submit" disabled={busy} className="btn-primary w-full">
              <Send className="h-4 w-4" />
              {busy ? 'Submitting Request...' : 'Submit Access Request'}
            </button>
          </form>
        )}

        <div className="flex flex-wrap gap-3 pt-2 border-t border-beige-200">
          <button type="button" onClick={() => void refreshSession()} className="btn-secondary flex-1 text-xs">
            Check Approval Status
          </button>
          <button type="button" onClick={() => void signOut()} className="btn-secondary flex-1 text-xs">
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
