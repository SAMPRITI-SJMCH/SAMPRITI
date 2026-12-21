import { submissionProfile } from '../../shared/submissionProfile';
import { assertFirebaseTarget } from './firebaseTarget';

const workerOrigin = import.meta.env.VITE_SUBMISSION_WORKER_ORIGIN;
export const STAGING_SUBMISSIONS = import.meta.env.MODE === 'staging'
  ? submissionProfile('staging', import.meta.env.VITE_FIREBASE_PROJECT_ID, workerOrigin,
    import.meta.env.VITE_SUBMISSION_FRONTEND_ORIGINS, workerOrigin + '/oauth/callback')
  : undefined;
export const SUBMISSION_WORKER_ORIGIN = workerOrigin;

let stagingConfig: FirebaseWebConfig | undefined;

export async function prepareStagingFirebase(origin: string, request: typeof fetch = fetch) {
  if (!STAGING_SUBMISSIONS) return;
  const { project } = STAGING_SUBMISSIONS;
  assertFirebaseTarget(project, false, false, origin, STAGING_SUBMISSIONS);
  const response = await request(origin + '/__/firebase/init.json', {
    redirect: 'error', credentials: 'omit',
  });
  if (!response.ok) throw new Error('Staging Firebase configuration is unavailable.');
  stagingConfig = validateStagingFirebaseConfig(project, await response.json());
}

export function validateStagingFirebaseConfig(project: string, config: Partial<FirebaseWebConfig>): FirebaseWebConfig {
  const { apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId } = config;
  if (projectId !== project || authDomain !== project + '.firebaseapp.com' ||
      (storageBucket !== undefined && storageBucket !== project + '.appspot.com' &&
        storageBucket !== project + '.firebasestorage.app') ||
      typeof messagingSenderId !== 'string' || !/^\d+$/.test(messagingSenderId) ||
      messagingSenderId === '560916674912' || typeof appId !== 'string' ||
      !appId.startsWith('1:' + messagingSenderId + ':web:') || typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new Error('Firebase Hosting configuration does not match staging.');
  }
  return { apiKey, authDomain, projectId, storageBucket: storageBucket ?? '', messagingSenderId, appId };
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

export function getMissingFirebaseEnvKeys(): string[] {
  if (STAGING_SUBMISSIONS) return stagingConfig ? [] : ['Staging Firebase Hosting configuration'];
  return REQUIRED_KEYS.filter((key) => {
    const val = import.meta.env[key];
    return typeof val !== 'string' || val.trim().length === 0;
  });
}

export function isFirebaseConfigured(): boolean {
  return getMissingFirebaseEnvKeys().length === 0;
}

export function getFirebaseWebConfig(): FirebaseWebConfig {
  if (STAGING_SUBMISSIONS) {
    if (!stagingConfig) throw new Error('Staging Firebase has not been initialized.');
    return stagingConfig;
  }
  return {
    apiKey: (import.meta.env.VITE_FIREBASE_API_KEY || '').trim(),
    authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim(),
    projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim(),
    storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '').trim(),
    messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '').trim(),
    appId: (import.meta.env.VITE_FIREBASE_APP_ID || '').trim(),
    measurementId: (import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || '').trim() || undefined,
  };
}

export const FIREBASE_FUNCTIONS_REGION =
  (import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'asia-south1').trim();

export const FIREBASE_DATABASE_ID =
  (import.meta.env.VITE_FIREBASE_DATABASE_ID || '(default)').trim();

export const FIREBASE_VAPID_KEY =
  (import.meta.env.VITE_FIREBASE_VAPID_KEY || '').trim();

export const USE_FIREBASE_EMULATORS =
  import.meta.env.VITE_USE_EMULATORS === 'true';

export const USE_CLOUD_FUNCTIONS =
  import.meta.env.VITE_USE_CLOUD_FUNCTIONS === 'true';

export const STORAGE_UPLOADS_ENABLED =
  USE_FIREBASE_EMULATORS || import.meta.env.VITE_ENABLE_STORAGE_UPLOADS === 'true';
