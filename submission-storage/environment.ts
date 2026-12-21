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
}
