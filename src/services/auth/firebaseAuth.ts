import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { getFirebaseClient } from '@/services/firebase/client';
import type { UserRole } from '@/types/domain';
import type {
  AuthCredentials,
  AuthenticatedIdentity,
  AuthProviderAdapter,
  SignUpCredentials,
} from '@/services/auth/auth.interface';

function parseRoleClaim(raw: unknown): UserRole | null {
  if (raw === 'super_admin' || raw === 'secretary' || raw === 'member') {
    return raw;
  }
  return null;
}

async function mapFirebaseUser(user: User, forceRefresh = false): Promise<AuthenticatedIdentity> {
  if (forceRefresh) {
    await user.reload().catch(() => {});
  }
  const tokenResult = await user.getIdTokenResult(forceRefresh);
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    emailVerified: user.emailVerified,
    claimRole: parseRoleClaim(tokenResult.claims.role),
  };
}

function formatAuthError(err: unknown): Error {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this host';
  const messages: Record<string, string> = {
    'auth/operation-not-allowed':
      'Google / Email sign-in is not enabled yet in Firebase Console (Authentication → Sign-in method).',
    'auth/unauthorized-domain': `Domain "${host}" is not authorized in Firebase Console (Authentication → Settings → Authorized domains).`,
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/user-not-found': 'No account found for this email. Switch to Create Account to sign up.',
    'auth/wrong-password': 'Incorrect password.',
    'auth/email-already-in-use': 'An account already exists with this email. Please sign in instead.',
    'auth/account-exists-with-different-credential':
      'An account already exists for this email with Email/Password. Sign in with your password instead.',
    'auth/weak-password': 'Password must be at least 6–8 characters.',
    'auth/popup-closed-by-user': 'Google sign-in popup was closed before completing sign-in.',
    'auth/popup-blocked':
      'Browser blocked the Google sign-in popup. Redirecting to Google sign-in...',
    'auth/cancelled-popup-request': 'Previous sign-in popup was superseded. Please try again.',
  };
  if (code && messages[code]) {
    return new Error(`${messages[code]} (${code})`);
  }
  return err instanceof Error ? err : new Error('Authentication failed.');
}

/**
 * Modular Firebase Auth adapter.
 * Supports sign-in, self-registration, Google Sign-In (with redirect fallback),
 * and email verification without coupling UI/business modules to Firebase SDK internals.
 */
export const firebaseAuthAdapter: AuthProviderAdapter = {
  subscribe(onChange) {
    const { auth } = getFirebaseClient();
    // Complete any pending signInWithRedirect flow if popup was blocked
    void getRedirectResult(auth).catch(() => {});

    return onAuthStateChanged(auth, async (user) => {
      if (!user) {
        onChange(null);
        return;
      }
      try {
        const identity = await mapFirebaseUser(user, false);
        if (auth.currentUser === user) onChange(identity);
      } catch {
        if (auth.currentUser === user) onChange(null);
      }
    });
  },

  async signInWithEmail({ email, password }: AuthCredentials) {
    try {
      const { auth } = getFirebaseClient();
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
      return mapFirebaseUser(credential.user, true);
    } catch (err) {
      throw formatAuthError(err);
    }
  },

  async signUpWithEmail({ name, email, password }: SignUpCredentials) {
    try {
      const { auth } = getFirebaseClient();
      const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
      if (name.trim()) {
        await updateProfile(credential.user, { displayName: name.trim() });
      }
      await sendEmailVerification(credential.user).catch(() => {});
      return mapFirebaseUser(credential.user, true);
    } catch (err) {
      throw formatAuthError(err);
    }
  },

  async signInWithGoogle() {
    const { auth } = getFirebaseClient();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const credential = await signInWithPopup(auth, provider);
      return mapFirebaseUser(credential.user, true);
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/popup-blocked') {
        await signInWithRedirect(auth, provider);
        // Browser navigates away; return a never-resolving promise during redirect
        return new Promise<AuthenticatedIdentity>(() => {});
      }
      throw formatAuthError(err);
    }
  },

  async sendVerificationEmail() {
    const { auth } = getFirebaseClient();
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  },

  async sendPasswordReset(email: string) {
    const { auth } = getFirebaseClient();
    await sendPasswordResetEmail(auth, email.trim());
  },

  async refreshIdentity() {
    const { auth } = getFirebaseClient();
    if (!auth.currentUser) {
      return null;
    }
    return mapFirebaseUser(auth.currentUser, true);
  },

  async signOut() {
    const { auth } = getFirebaseClient();
    await firebaseSignOut(auth);
  },
};
