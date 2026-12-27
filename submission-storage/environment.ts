export interface Database {
  prepare(sql: string): Statement;
}

interface Statement {
  bind(...values: (string | number)[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface StorageEnvironment {
  STORAGE_DB: Database;
  FIREBASE_WEB_API_KEY: string;
  DRIVE_KEY: string;
  DRIVE_OWNER_EMAIL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  RECONNECT_CODE?: string;
}

export function hasSubmissionBindings(environment: Partial<StorageEnvironment>): environment is StorageEnvironment {
  return !!(environment.STORAGE_DB && environment.FIREBASE_WEB_API_KEY && environment.DRIVE_KEY &&
    environment.DRIVE_OWNER_EMAIL && environment.GOOGLE_CLIENT_ID && environment.GOOGLE_CLIENT_SECRET);
}

export interface StagingBindings {
  STAGING_STORAGE_DB?: Database;
  STAGING_FIREBASE_WEB_API_KEY?: string;
  STAGING_DRIVE_KEY?: string;
  STAGING_DRIVE_OWNER_EMAIL?: string;
  STAGING_GOOGLE_CLIENT_ID?: string;
  STAGING_GOOGLE_CLIENT_SECRET?: string;
  STAGING_RECONNECT_CODE?: string;
}

export interface WorkerBindings extends Partial<StorageEnvironment>, StagingBindings {
  STORAGE_LOCKDOWN?: string;
  STORAGE_PROFILE?: string;
  FIREBASE_PROJECT_ID?: string;
  WORKER_ORIGIN?: string;
  FRONTEND_ORIGINS?: string;
  OAUTH_CALLBACK_URL?: string;
}
