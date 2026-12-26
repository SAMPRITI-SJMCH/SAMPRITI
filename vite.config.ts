import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { submissionProfile } from './shared/submissionProfile';
const DEMO_PROJECT = 'demo-sampriti-local-test';

export default defineConfig(({ command, mode }) => {
  const release = mode === 'release';
  const staging = mode === 'staging';
  const real = release || staging;
  const provided = process.env;
  const profile = staging ? submissionProfile('staging', provided.SAMPRITI_STAGING_PROJECT,
    provided.VITE_SUBMISSION_WORKER_ORIGIN, provided.VITE_SUBMISSION_FRONTEND_ORIGINS,
    provided.VITE_SUBMISSION_WORKER_ORIGIN + '/oauth/callback') : release ? submissionProfile('production',
    provided.SAMPRITI_RELEASE_PROJECT, provided.VITE_SUBMISSION_WORKER_ORIGIN,
    provided.VITE_SUBMISSION_FRONTEND_ORIGINS,
    provided.VITE_SUBMISSION_WORKER_ORIGIN + '/oauth/callback') : undefined;
  if (staging && (command !== 'build' || provided.SAMPRITI_RELEASE_PROJECT ||
      provided.SAMPRITI_PRODUCTION_OPERATION || provided.VITE_FIREBASE_PROJECT_ID)) {
    throw new Error('Staging requires build:staging and a clean staging shell.');
  }
  if (real && !/^[0-9a-f]{40}$/.test(provided.VITE_GIT_COMMIT_SHA || '')) {
    throw new Error('Provider builds require the full reviewed Git SHA in VITE_GIT_COMMIT_SHA.');
  }
  const env: Record<string, string> = real ? {
    VITE_FIREBASE_PROJECT_ID: profile!.project,
    VITE_FIREBASE_API_KEY: '',
    VITE_FIREBASE_AUTH_DOMAIN: '',
    VITE_FIREBASE_STORAGE_BUCKET: '',
    VITE_FIREBASE_APP_ID: '',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '',
  } : {
    VITE_FIREBASE_PROJECT_ID: DEMO_PROJECT,
    VITE_FIREBASE_API_KEY: 'demo-only',
    VITE_FIREBASE_AUTH_DOMAIN: '127.0.0.1',
    VITE_FIREBASE_STORAGE_BUCKET: DEMO_PROJECT + '.appspot.com',
    VITE_FIREBASE_APP_ID: 'demo-app',
    VITE_FIREBASE_MESSAGING_SENDER_ID: '12345',
    VITE_USE_EMULATORS: 'true',
  };
  if (release) {
    if (command !== 'build' || provided.SAMPRITI_RELEASE_PROJECT !== profile?.project) {
      throw new Error('Release builds require the explicit SAMPRITI_RELEASE_PROJECT and build:release.');
    }
    for (const key of ['PROJECT_ID', 'API_KEY', 'AUTH_DOMAIN', 'STORAGE_BUCKET', 'APP_ID', 'MESSAGING_SENDER_ID']) {
      const name = 'VITE_FIREBASE_' + key;
      const value = provided[name]?.trim();
      if (!value) throw new Error('Missing explicit release setting ' + name);
      env[name] = value;
    }
    if (![profile!.project + '.firebaseapp.com', 'portal.sampriti.live'].includes(env.VITE_FIREBASE_AUTH_DOMAIN)
      || ![profile!.project + '.appspot.com', PORTAL_PROJECT + '.firebasestorage.app'].includes(env.VITE_FIREBASE_STORAGE_BUCKET)
      || env.VITE_FIREBASE_MESSAGING_SENDER_ID !== '560916674912'
      || !env.VITE_FIREBASE_APP_ID.startsWith('1:560916674912:web:')) {
      throw new Error('Release Firebase settings must belong to the portal project.');
    }
  } else if (!staging && ((provided.VITE_FIREBASE_PROJECT_ID && provided.VITE_FIREBASE_PROJECT_ID !== DEMO_PROJECT)
    || (provided.VITE_USE_EMULATORS && provided.VITE_USE_EMULATORS !== 'true')
    || (provided.VITE_FIREBASE_AUTH_DOMAIN && provided.VITE_FIREBASE_AUTH_DOMAIN !== '127.0.0.1')
    || (provided.VITE_FIREBASE_STORAGE_BUCKET && provided.VITE_FIREBASE_STORAGE_BUCKET !== env.VITE_FIREBASE_STORAGE_BUCKET))) {
    throw new Error('Unsafe Firebase override for a local session.');
  }
  if (provided.VITE_USE_CLOUD_FUNCTIONS === 'true' || provided.VITE_ENABLE_STORAGE_UPLOADS === 'true'
    || (real && provided.VITE_USE_EMULATORS === 'true')) {
    throw new Error('The v1 Spark profile prohibits Cloud Functions and remote Storage uploads.');
  }
  Object.assign(env, {
    VITE_USE_EMULATORS: real ? 'false' : 'true',
    VITE_SUBMISSION_WORKER_ORIGIN: real ? profile!.workerOrigin : '',
    VITE_SUBMISSION_FRONTEND_ORIGINS: real ? [...profile!.frontendOrigins].join(',') : '',
    VITE_LOCAL_SUBMISSION_WORKER: real ? '' : provided.VITE_LOCAL_SUBMISSION_WORKER || '',
    VITE_USE_CLOUD_FUNCTIONS: 'false',
    VITE_ENABLE_STORAGE_UPLOADS: 'false',
    VITE_FIREBASE_VAPID_KEY: '',
    VITE_FIREBASE_DATABASE_ID: '(default)',
    VITE_FIREBASE_FUNCTIONS_REGION: 'asia-south1',
    VITE_FIREBASE_MEASUREMENT_ID: '',
    VITE_BASE_PATH: '/',
    VITE_AUTH_MODE: 'standalone',
    VITE_MAIN_SITE_LOGIN_URL: '',
    VITE_GIT_COMMIT_SHA: provided.VITE_GIT_COMMIT_SHA || '',
  });
  if (staging && (!profile || env.VITE_FIREBASE_PROJECT_ID !== profile.project)) {
    throw new Error('Staging Firebase target does not match its validated deployment profile.');
  }
  if (!real && env.VITE_FIREBASE_PROJECT_ID !== DEMO_PROJECT) {
    throw new Error('Local builds require the demo Firebase project.');
  }

  return {
    base: '/',
    envDir: false,
    define: Object.fromEntries(Object.entries(env).map(([key, value]) => ['import.meta.env.' + key, JSON.stringify(value)])),
    plugins: [react(), ...(real ? [{
      name: 'sampriti-release-profile',
      generateBundle(this: import('rolldown').PluginContext) {
        this.emitFile({
          type: 'asset',
          fileName: release ? 'release-profile.json' : 'staging-profile.json',
          source: JSON.stringify({ project: profile!.project, gitSha: env.VITE_GIT_COMMIT_SHA, profile: release ? 'spark' : 'staging' }),
        });
      },
    }] : [])],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    build: {
      outDir: staging ? 'dist-staging' : 'dist',
      sourcemap: false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'firebase', test: /[\\/]node_modules[\\/](?:firebase|@firebase)[\\/]/ },
              { name: 'charts', test: /[\\/]node_modules[\\/]recharts[\\/]/ },
              { name: 'vendor', test: /[\\/]node_modules[\\/](?:react|react-dom|react-router-dom|lucide-react)[\\/]/ },
            ],
          },
        },
      },
    },
  };
});
