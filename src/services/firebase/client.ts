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
  getFirebaseWebConfig,
  isFirebaseConfigured,
} from '@/config/firebase.config';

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
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const auth = getAuth(app);
  let db: Firestore;
  const dbId = FIREBASE_DATABASE_ID && FIREBASE_DATABASE_ID !== '(default)' ? FIREBASE_DATABASE_ID : undefined;
  try {
    db = initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
      },
      dbId,
    );
  } catch {
    db = dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
  const storage = getStorage(app);
  const functions = getFunctions(app, FIREBASE_FUNCTIONS_REGION);

  // Maintain persistent login sessions across browser reloads
  setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback gracefully if storage partitioning restricts persistence
  });

  if (USE_FIREBASE_EMULATORS && !emulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    emulatorsConnected = true;
  }

  cachedBundle = { app, auth, db, storage, functions };
  return cachedBundle;
}

export async function getFirebaseMessagingIfSupported(): Promise<Messaging | null> {
  if (!isFirebaseConfigured()) {
    return null;
  }
  const supported = await isMessagingSupported().catch(() => false);
  if (!supported) {
    return null;
  }
  const { app } = getFirebaseClient();
  return getMessaging(app);
}
