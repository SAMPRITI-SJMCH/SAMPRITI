import type { UserRole } from '@/types/domain';

export interface AuthenticatedIdentity {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  claimRole: UserRole | null;
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface SignUpCredentials {
  name: string;
  email: string;
  password: string;
}

export interface AuthProviderAdapter {
  subscribe(onChange: (identity: AuthenticatedIdentity | null) => void): () => void;
  signInWithEmail(credentials: AuthCredentials): Promise<AuthenticatedIdentity>;
  signUpWithEmail(credentials: SignUpCredentials): Promise<AuthenticatedIdentity>;
  signInWithGoogle(): Promise<AuthenticatedIdentity>;
  sendVerificationEmail(): Promise<void>;
  sendPasswordReset(email: string): Promise<void>;
  refreshIdentity(): Promise<AuthenticatedIdentity | null>;
  signOut(): Promise<void>;
}
