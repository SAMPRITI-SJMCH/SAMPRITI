export const project = 'demo-sampriti-local-test';
export const endpoints = {
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
};
for (const [key, expected] of Object.entries({ ...endpoints, GCLOUD_PROJECT: project,
  GOOGLE_CLOUD_PROJECT: project, VITE_FIREBASE_PROJECT_ID: project, VITE_USE_EMULATORS: 'true' })) {
  if (process.env[key] && process.env[key] !== expected) throw Error('Unsafe override: ' + key);
}
if (process.env.GOOGLE_APPLICATION_CREDENTIALS || process.env.FIREBASE_TOKEN || process.env.SAMPRITI_RELEASE_PROJECT)
  throw Error('Remove production credentials and release authorization from the test environment');
if (process.env.VITE_USE_CLOUD_FUNCTIONS === 'true' || process.env.VITE_FIREBASE_AUTH_DOMAIN ||
    process.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.FIREBASE_CONFIG && !process.env.FIREBASE_EMULATOR_HUB)
  throw Error('Remove non-test Firebase endpoint overrides');
