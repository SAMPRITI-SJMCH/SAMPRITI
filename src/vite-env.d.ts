/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUBMISSION_WORKER_ORIGIN?: string;
  readonly VITE_SUBMISSION_FRONTEND_ORIGINS?: string;
  readonly VITE_LOCAL_SUBMISSION_WORKER?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MEASUREMENT_ID?: string;
  readonly VITE_FIREBASE_FUNCTIONS_REGION?: string;
  readonly VITE_FIREBASE_DATABASE_ID?: string;
  readonly VITE_FIREBASE_VAPID_KEY?: string;
  readonly VITE_BASE_PATH?: string;
  readonly VITE_AUTH_MODE?: string;
  readonly VITE_MAIN_SITE_LOGIN_URL?: string;
  readonly VITE_USE_EMULATORS?: string;
  readonly VITE_USE_CLOUD_FUNCTIONS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
