import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  browserLocalPersistence,
  setPersistence,
  connectAuthEmulator,
  type Auth,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  connectFirestoreEmulator,
  type Firestore,
} from 'firebase/firestore';
import {
  getStorage,
  connectStorageEmulator,
  type FirebaseStorage,
} from 'firebase/storage';
import {
  getFunctions,
  connectFunctionsEmulator,
  type Functions,
} from 'firebase/functions';
import {
  getMessaging,
  isSupported as isMessagingSupported,
  type Messaging,
} from 'firebase/messaging';
import {
  FIREBASE_DATABASE_ID,
  FIREBASE_FUNCTIONS_REGION,
  USE_FIREBASE_EMULATORS,
  STAGING_SUBMISSIONS,
  getFirebaseWebConfig,
  isFirebaseConfigured,
} from '@/config/firebase.config';
import { assertFirebaseTarget } from '@/config/firebaseTarget';

export interface FirebaseClientBundle {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  storage: FirebaseStorage;
  functions: Functions;
}

let cachedBundle: FirebaseClientBundle | null = null;
let emulatorsConnected = false;

export function getFirebaseClient(): FirebaseClientBundle {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase configuration is incomplete. Populate .env.local from .env.example before initializing Firebase services.',
    );
  }

  if (cachedBundle) {
    return cachedBundle;
  }

  const config = getFirebaseWebConfig();
  assertFirebaseTarget(config.projectId, USE_FIREBASE_EMULATORS,
    import.meta.env.PROD && import.meta.env.MODE === 'release', window.location.origin, STAGING_SUBMISSIONS);
  const existing = getApps().find((candidate) => candidate.name === '[DEFAULT]');
  if (existing && (existing.options.projectId !== config.projectId
    || existing.options.apiKey !== config.apiKey || existing.options.appId !== config.appId
    || existing.options.authDomain !== config.authDomain || existing.options.storageBucket !== config.storageBucket)) {
    throw new Error('An incompatible Firebase app is already initialized.');
  }
  const app = existing || initializeApp(config);
  const auth = getAuth(app);
  let db: Firestore;
  const dbId = FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)' ? FIREBASE_DATABASE_ID : undefined;
  try {
    db = initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: !USE_FIREBASE_EMULATORS,
        experimentalForceLongPolling: USE_FIREBASE_EMULATORS,
      },
      dbId,
    );
  } catch {
    db = dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
  const storage = getStorage(app);
  const functions = getFunctions(app, FIREBASE_FUNCTIONS_REGION);

  if (USE_FIREBASE_EMULATORS && !emulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorsConnected = true;
  }
  setPersistence(auth, browserLocalPersistence).catch(() => {
    // Keep the default persistence when browser storage is unavailable.
  });

  cachedBundle = { app, auth, db, storage, functions };
  return cachedBundle;
}

export async function getFirebaseMessagingIfSupported(): Promise<Messaging | null> {
  if (USE_FIREBASE_EMULATORS || !isFirebaseConfigured()) {
    return null;
  }
  const supported = await isMessagingSupported().catch(() => false);
  if (!supported) {
    return null;
  }
  const { app } = getFirebaseClient();
  return getMessaging(app);
}
