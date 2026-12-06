import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { APP_CONFIG } from '@/config/app.config';
import { USE_FIREBASE_EMULATORS } from '@/config/firebase.config';
import { useAuth } from '@/contexts/AuthContext';

const EMULATOR_QUICK_ACCOUNTS = [
  { label: 'Super Admin', email: 'superadmin.demo@sampriti.local' },
  { label: 'Secretary', email: 'secretary.demo@sampriti.local' },
  { label: 'Blind Judge', email: 'reviewer.demo@sampriti.local' },
  { label: 'Member', email: 'member.demo@sampriti.local' },
];

export const LoginPage: React.FC = () => {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, sendPasswordReset, authError } =
    useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setInfoMessage(null);

    if (mode === 'signup') {
      if (password.length < 8) {
        setLocalError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Passwords do not match.');
        return;
      }
    }

    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(name, email, password);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordReset = async () => {
    setLocalError(null);
    setInfoMessage(null);
    if (!email.trim()) {
      setLocalError('Enter your email address first to receive a reset link.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setInfoMessage('Password reset instructions have been sent to your email.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setBusy(false);
    }
  };

  const errorText = localError || authError;

  return (
    <div className="min-h-screen bg-beige-100 flex flex-col lg:flex-row">
      {/* Left Institutional Masthead Panel */}
      <div className="lg:w-1/2 bg-navy-900 text-beige-50 p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        <div className="absolute inset-0 opacity-10 pointer-events-none bg-[radial-gradient(circle_at_top_right,#E3D5BC_0%,transparent_55%)]" />
        <div className="relative z-10">
          <div className="inline-flex items-center gap-3 rounded-full border border-beige-300/30 bg-navy-800/80 px-4 py-1.5 text-xs font-medium tracking-wider text-beige-200 uppercase">
            <BookOpen className="h-4 w-4 text-beige-300" />
            Institutional Journal Society Portal
          </div>
          <h1 className="mt-8 font-serif text-4xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            SAMPRITI
          </h1>
          <p className="mt-2 text-lg font-medium text-beige-200">
            The Journal Society • Shri Jagannath Medical College and Hospital, Puri
          </p>
          <p className="mt-6 max-w-md text-sm leading-relaxed text-navy-200">
            Unified academic operations, editorial task workflows, society events, verified credit
            ledgers, and member performance tracking—secured by Firebase Authentication and
            role-verified cloud enforcement.
          </p>
        </div>

        <div className="relative z-10 mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-navy-700/80 pt-8 text-xs">
          <div>
            <p className="font-semibold text-beige-200">Verified Contributions</p>
            <p className="mt-1 text-navy-200">Immutable credit ledger &amp; automated statistics</p>
          </div>
          <div>
            <p className="font-semibold text-beige-200">Editorial Workflows</p>
            <p className="mt-1 text-navy-200">Task tracking from assignment to publication</p>
          </div>
          <div>
            <p className="font-semibold text-beige-200">Role Governance</p>
            <p className="mt-1 text-navy-200">Super Admin, Secretary &amp; Member controls</p>
          </div>
        </div>
      </div>

      {/* Right Sign-In / Create Account Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md portal-card p-8 sm:p-10 shadow-elevated">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-navy-600">
            <ShieldCheck className="h-4 w-4" />
            Member Authentication
          </div>

          <div className="mt-4 grid grid-cols-2 rounded-xl border border-beige-300 bg-beige-50 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setLocalError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'signin'
                  ? 'bg-navy-800 text-white shadow-sm'
                  : 'text-navy-700 hover:text-navy-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setLocalError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'signup'
                  ? 'bg-navy-800 text-white shadow-sm'
                  : 'text-navy-700 hover:text-navy-900'
              }`}
            >
              Create Account
            </button>
          </div>

          <h2 className="mt-5 font-serif text-3xl font-bold text-navy-900">
            {mode === 'signin' ? 'Sign in to Portal' : 'Create Member Account'}
          </h2>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            {mode === 'signin'
              ? 'Sign in with your SAMPRITI Firebase account. Your verified email automatically maps to your society role.'
              : 'New to the portal? Create an account with your email. If your verified email matches a pre-registered member, secretary, or admin record, your role is assigned automatically.'}
          </p>

          {APP_CONFIG.authMode === 'external-sso' && APP_CONFIG.mainSiteLoginUrl && (
            <div className="mt-5 rounded-xl border border-beige-300 bg-beige-100 p-4 text-sm text-navy-900">
              <p className="font-semibold">Main Website SSO Active</p>
              <p className="mt-1 text-xs text-slate-600">
                Sign in on the main SAMPRITI website to continue with your unified session.
              </p>
              <a href={APP_CONFIG.mainSiteLoginUrl} className="btn-primary mt-3 w-full">
                Continue to Main Website Login
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          )}

          {errorText && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorText}</span>
            </div>
          )}

          {infoMessage && (
            <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-800">
              {infoMessage}
            </div>
          )}

          {USE_FIREBASE_EMULATORS && mode === 'signin' && (
            <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50/80 p-3.5 text-xs text-amber-950 space-y-2">
              <p className="font-bold">Isolated Emulator Demo Mode (`demo-sampriti-local-test`)</p>
              <p className="text-[11px] leading-relaxed">
                Google Sign-In inside the local emulator creates a new unseeded synthetic account rather than connecting to production Google accounts. Quick-fill a seeded demo account below:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {EMULATOR_QUICK_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('DemoPassword#2026');
                      setLocalError(null);
                    }}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-navy-900 hover:bg-amber-100 transition"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-navy-800">
                  Full Name
                </label>
                <div className="relative mt-1.5">
                  <User className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Dr. / Name"
                    className="input-field pl-10"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-navy-800">
                Email Address
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="member@sjmch.edu"
                  className="input-field pl-10"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold uppercase tracking-wider text-navy-800">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={handlePasswordReset}
                    className="text-xs font-medium text-navy-700 hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="input-field pl-10"
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-navy-800">
                  Confirm Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="input-field pl-10"
                  />
                </div>
              </div>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-3">
              {busy
                ? 'Please wait...'
                : mode === 'signin'
                  ? 'Sign In with Email'
                  : 'Create Account'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-beige-200" />
            <span className="text-[11px] font-semibold uppercase tracking-widest text-slate-400">
              Or
            </span>
            <div className="h-px flex-1 bg-beige-200" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={handleGoogleLogin}
            className="btn-secondary w-full py-2.5"
          >
            Continue with Google
          </button>

          <p className="mt-5 text-center text-[11px] text-slate-500">
            Elevated roles (Secretary / Super Admin) require a verified email matching our society
            registry or Google Sign-In.
          </p>
        </div>
      </div>
    </div>
  );
};
