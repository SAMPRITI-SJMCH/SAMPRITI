import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import { APP_CONFIG } from '@/config/app.config';
import {
  FIREBASE_DATABASE_ID,
  USE_FIREBASE_EMULATORS,
  getFirebaseWebConfig,
  getMissingFirebaseEnvKeys,
  isFirebaseConfigured,
} from '@/config/firebase.config';
import { getFirebaseClient } from '@/services/firebase/client';
import { firebaseAuthAdapter } from '@/services/auth/firebaseAuth';
import type { AuthenticatedIdentity } from '@/services/auth/auth.interface';
import { getMemberByUid, subscribeMemberByUid } from '@/services/db/members.repo';
import { backendApi } from '@/services/functions/backendApi';
import type { MemberProfile, UserRole } from '@/types/domain';

export type AuthGateState =
  | 'config_missing'
  | 'loading'
  | 'unauthenticated'
  | 'pending_approval'
  | 'suspended'
  | 'error'
  | 'authenticated';

interface AuthContextValue {
  gateState: AuthGateState;
  missingEnvKeys: string[];
  identity: AuthenticatedIdentity | null;
  profile: MemberProfile | null;
  effectiveRole: UserRole;
  pendingVerifiedRole: UserRole | null;
  authError: string | null;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const BACKEND_TIMEOUT_MS = 15000;

async function diagnoseFirestoreConnectivity(uid: string): Promise<string | null> {
  // Keep local emulator diagnostics isolated from production endpoints.
  if (USE_FIREBASE_EMULATORS) return null;
  try {
    const { auth } = getFirebaseClient();
    const token = await auth.currentUser?.getIdToken();
    const { projectId } = getFirebaseWebConfig();
    if (!token || !projectId) return null;

    const dbId = FIREBASE_DATABASE_ID || '(default)';
    const resp = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/members/${encodeURIComponent(uid)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const text = await resp.text();
    if (resp.status === 404 && text.includes('does not exist')) {
      return `Cloud Firestore database "${dbId}" does not exist in project "${projectId}". Verify you are viewing "${projectId}" in Firebase Console (and check the Database ID if not "(default)").`;
    }
    if (resp.status === 403 && text.includes('has not been used')) {
      return `Cloud Firestore API is not enabled in project "${projectId}". Open Firebase Console → Build → Firestore Database → Create database.`;
    }
    if (resp.status === 403) {
      return `Firestore Security Rules blocked access for UID ${uid} (${resp.status}). Publish firestore.rules in Firebase Console → Firestore Database → Rules.`;
    }
    if (resp.ok || resp.status === 404) {
      return `Firestore REST API responded (${resp.status}), so the database exists, but the browser WebChannel/SDK timed out.`;
    }
    return `Firestore returned HTTP ${resp.status}: ${text.slice(0, 220)}`;
  } catch (e) {
    return e instanceof Error ? `Network error reaching firestore.googleapis.com: ${e.message}` : null;
  }
}

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(
        new Error(
          `${label} timed out after ${BACKEND_TIMEOUT_MS / 1000}s. Verify Cloud Firestore and Cloud Functions are enabled and deployed on this Firebase project.`,
        ),
      );
    }, BACKEND_TIMEOUT_MS);

    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

async function readMemberWithRecovery(
  uid: string,
  isCurrent: () => boolean,
): Promise<MemberProfile | null> {
  const deadline = Date.now() + 45000;
  let attempt = 0;

  while (true) {
    if (!isCurrent()) {
      throw new Error('Member lookup superseded.');
    }

    attempt++;

    try {
      const member = await withTimeout(
        getMemberByUid(uid),
        'Firestore member lookup',
      );

      if (!isCurrent()) {
        throw new Error('Member lookup superseded.');
      }

      return member;
    } catch (error) {
      const failure = error as {
        code?: string;
        message?: string;
      };

      const transient =
        failure?.code === 'unavailable' ||
        failure?.code === 'deadline-exceeded' ||
        /^Firestore member lookup timed out after /i.test(
          failure?.message || ''
        ) ||
        /client is offline/i.test(failure?.message || '');

      const remaining = deadline - Date.now();

      if (!isCurrent() || !transient || remaining <= 0) {
        throw error;
      }

      await new Promise<void>(resolve =>
        window.setTimeout(
          resolve,
          Math.min(attempt * 1000, 3000, remaining),
        ),
      );

      if (!isCurrent() || Date.now() >= deadline) {
        throw error;
      }
    }
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const configured = isFirebaseConfigured();
  const missingEnvKeys = getMissingFirebaseEnvKeys();

  const [gateState, setGateState] = useState<AuthGateState>(
    configured ? 'loading' : 'config_missing',
  );
  const [identity, setIdentity] = useState<AuthenticatedIdentity | null>(null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [pendingVerifiedRole, setPendingVerifiedRole] = useState<UserRole | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const generation = useRef(0);
  const syncingUidRef = useRef<string | null>(null);

  const setIdentityIfChanged = useCallback((next: AuthenticatedIdentity | null) => {
    setIdentity((prev) => {
      if (
        prev?.uid === next?.uid &&
        prev?.email === next?.email &&
        prev?.emailVerified === next?.emailVerified &&
        prev?.claimRole === next?.claimRole &&
        prev?.displayName === next?.displayName
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const runProfileSync = useCallback(async (uid: string, displayName?: string | null) => {
    const ticket = generation.current;
    // Force-refresh Firebase Auth user & ID token claims before syncSelfMemberProfile so
    // Firestore Rules (`request.auth.token.email_verified`) observe up-to-date Google/verification claims.
    const preRefreshed = await firebaseAuthAdapter.refreshIdentity().catch(() => null);
    if (ticket !== generation.current || preRefreshed?.uid !== uid) return;
    if (preRefreshed) {
      setIdentityIfChanged(preRefreshed);
    }

    const res = await withTimeout(
      backendApi.syncSelfMemberProfile(displayName ? { name: displayName } : {}),
      'Cloud Function syncSelfMemberProfile',
    );
    if (ticket !== generation.current) return;
    setPendingVerifiedRole(res.pendingVerifiedRole || null);
    const refreshed = await firebaseAuthAdapter.refreshIdentity().catch(() => null);
    if (ticket !== generation.current || refreshed?.uid !== uid) return;
    if (refreshed) {
      setIdentityIfChanged(refreshed);
    }
    if (res.enrollmentRequired) {
      setProfile(null);
      setGateState('pending_approval');
      return;
    }
    const memberDoc = await withTimeout(
      getMemberByUid(uid),
      'Firestore member profile read',
    );
    if (ticket !== generation.current) return;
    if (memberDoc) {
      setProfile(memberDoc);
      setGateState(memberDoc.status === 'suspended' ? 'suspended' : 'authenticated');
    } else {
      throw new Error('Member profile was not found in Firestore after syncSelfMemberProfile.');
    }
  }, [setIdentityIfChanged]);

  useEffect(() => {
    if (!configured) {
      setGateState('config_missing');
      return;
    }

    let unsubProfile: (() => void) | null = null;
    let loadTimer: number | null = null;

    const clearLoadTimer = () => {
      if (loadTimer !== null) {
        window.clearTimeout(loadTimer);
        loadTimer = null;
      }
    };

    const unsubAuth = firebaseAuthAdapter.subscribe(async (nextIdentity) => {
      const ticket = ++generation.current;
      setProfile(null);
      setPendingVerifiedRole(null);
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      clearLoadTimer();

      if (!nextIdentity) {
        syncingUidRef.current = null;
        setIdentity(null);
        setProfile(null);
        setPendingVerifiedRole(null);
        setGateState('unauthenticated');
        return;
      }

      setIdentity(nextIdentity);
      setAuthError(null);
      setGateState('loading');

      // Profile recovery is bounded by the per-attempt timeout
      // and retry limit. Do not publish a competing error state.

      let syncedOnce = false;

      // Eagerly check/sync once via direct getDoc so we don't wait only on streaming WebChannel
      try {
        const initialDoc = await readMemberWithRecovery(
          nextIdentity.uid,
          () => ticket === generation.current,
        );
        if (ticket !== generation.current) return;
        clearLoadTimer();
        if (!initialDoc) {
          if (syncingUidRef.current !== nextIdentity.uid) {
            syncingUidRef.current = nextIdentity.uid;
            try {
              await runProfileSync(nextIdentity.uid, nextIdentity.displayName);
              syncedOnce = true;
            } finally {
              syncingUidRef.current = null;
            }
          }
        } else {
          setProfile(initialDoc);
          setGateState(initialDoc.status === 'suspended' ? 'suspended' : 'authenticated');
        }
      } catch (err) {
        clearLoadTimer();
        const diag = await diagnoseFirestoreConnectivity(nextIdentity.uid);
        if (ticket !== generation.current) return;
        setAuthError(
          diag ||
            (err instanceof Error
              ? err.message
              : 'Unable to initialize your SAMPRITI member profile.'),
        );
        setGateState('error');
        return;
      }

      if (ticket !== generation.current) return;
      unsubProfile = subscribeMemberByUid(
        nextIdentity.uid,
        async (memberDoc) => {
          if (ticket !== generation.current) return;
          clearLoadTimer();
          if (!memberDoc) {
            setProfile(null);
            setGateState('pending_approval');
            return;
          }

          setProfile(memberDoc);
          setGateState(memberDoc.status === 'suspended' ? 'suspended' : 'authenticated');

          if (!syncedOnce && nextIdentity.emailVerified) {
            syncedOnce = true;
            void runProfileSync(nextIdentity.uid, nextIdentity.displayName).catch(() => {});
          }
        },
        (err) => {
          if (ticket !== generation.current) return;
          clearLoadTimer();
          setProfile(null);
          setAuthError(err.message);
          setGateState('error');
        },
      );
    });

    return () => {
      clearLoadTimer();
      generation.current++;
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, [configured, runProfileSync]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    await firebaseAuthAdapter.signInWithEmail({ email, password });
  }, []);

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      setAuthError(null);
      await firebaseAuthAdapter.signUpWithEmail({ name, email, password });
    },
    [],
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    await firebaseAuthAdapter.signInWithGoogle();
  }, []);

  const sendVerificationEmail = useCallback(async () => {
    await firebaseAuthAdapter.sendVerificationEmail();
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    await firebaseAuthAdapter.sendPasswordReset(email);
  }, []);

  const refreshSession = useCallback(async () => {
    const ticket = generation.current;
    setAuthError(null);
    setGateState('loading');
    try {
      const refreshed = await firebaseAuthAdapter.refreshIdentity();
      if (ticket !== generation.current) return;
      if (!refreshed) {
        setGateState('unauthenticated');
        return;
      }
      setIdentity(refreshed);
      await runProfileSync(refreshed.uid, refreshed.displayName);
    } catch (err) {
      const refreshed = firebaseAuthAdapter.refreshIdentity
        ? await firebaseAuthAdapter.refreshIdentity().catch(() => null)
        : null;
      const diag = refreshed ? await diagnoseFirestoreConnectivity(refreshed.uid) : null;
      if (ticket !== generation.current) return;
      setAuthError(diag || (err instanceof Error ? err.message : 'Unable to refresh session.'));
      setGateState('error');
    }
  }, [runProfileSync]);

  const signOut = useCallback(async () => {
    generation.current++;
    syncingUidRef.current = null;
    await firebaseAuthAdapter.signOut();
    setIdentity(null);
    setProfile(null);
    setPendingVerifiedRole(null);
    setAuthError(null);
    setGateState('unauthenticated');
    if (typeof window !== 'undefined') {
      const base = APP_CONFIG.basePath === '/' ? '' : APP_CONFIG.basePath.replace(/\/$/, '');
      window.location.replace(`${base}/login`);
    }
  }, []);

  const effectiveRole: UserRole =
    gateState === 'authenticated' && profile?.status === 'active' && profile.uid === identity?.uid
      ? profile.role : 'member';

  return (
    <AuthContext.Provider
      value={{
        gateState,
        missingEnvKeys,
        identity,
        profile,
        effectiveRole,
        pendingVerifiedRole,
        authError,
        signInWithEmail,
        signUpWithEmail,
        signInWithGoogle,
        sendVerificationEmail,
        sendPasswordReset,
        refreshSession,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
