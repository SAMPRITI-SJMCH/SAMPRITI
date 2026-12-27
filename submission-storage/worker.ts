import publicWorker from './publicWorker.js';
import { handleSubmissionRequest } from './workerApi';
import { submissionProfile, type SubmissionProfile } from '../shared/submissionProfile';
import { hasSubmissionBindings, type StorageEnvironment, type WorkerBindings } from './environment';

export default {
  async fetch(request: Request, bindings: WorkerBindings) {
    let profile: SubmissionProfile;
    try {
      profile = submissionProfile(bindings.STORAGE_PROFILE, bindings.FIREBASE_PROJECT_ID,
        bindings.WORKER_ORIGIN, bindings.FRONTEND_ORIGINS, bindings.OAUTH_CALLBACK_URL);
    } catch {
      return new Response('Storage configuration unavailable.', { status: 503 });
    }
    const url = new URL(request.url);
    if (url.origin !== profile.workerOrigin) return new Response('Unknown host', { status: 404 });
    const submission = url.pathname.startsWith('/v1/submissions/');
    const oauth = url.pathname === '/start' || url.pathname === '/oauth/callback';

    if (submission || oauth || url.pathname === '/setup') {
      const headers = new Headers({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      // Only an absent flag or an explicit "off" permits normal operation.
      if (bindings.STORAGE_LOCKDOWN !== undefined && bindings.STORAGE_LOCKDOWN !== 'off') {
        return new Response('Storage temporarily unavailable.', { status: 503, headers });
      }
      const methods = submission ? ['GET', 'PUT', 'OPTIONS'] : url.pathname === '/start' ? ['POST'] : ['GET'];
      if (!methods.includes(request.method)) {
        headers.set('Allow', methods.join(', '));
        return new Response(null, { status: 405, headers });
      }
      // Preserve configuration errors for production requests with missing bindings.
      if (submission && profile.name === 'production' && !hasSubmissionBindings(bindings)) {
        return new Response('Submission storage configuration unavailable.', { status: 503, headers });
      }
      const origin = request.headers.get('Origin');
      if (submission && origin !== null && !profile.frontendOrigins.has(origin)) {
        return new Response('Origin denied.', { status: 403, headers });
      }
    }

    let environment: Partial<StorageEnvironment> = bindings;
    if (profile.name === 'staging') {
      if (submission || oauth) {
        try {
          if (bindings.STORAGE_DB || bindings.DRIVE_KEY || bindings.DRIVE_OWNER_EMAIL ||
              bindings.GOOGLE_CLIENT_ID || bindings.GOOGLE_CLIENT_SECRET || bindings.FIREBASE_WEB_API_KEY ||
              bindings.RECONNECT_CODE) throw new Error();
          if (!/^sampritistage[a-z0-9]{2,17}@gmail\.com$/.test(bindings.STAGING_DRIVE_OWNER_EMAIL ?? '') ||
              !bindings.STAGING_FIREBASE_WEB_API_KEY || !bindings.STAGING_DRIVE_KEY ||
              !bindings.STAGING_GOOGLE_CLIENT_ID || !bindings.STAGING_GOOGLE_CLIENT_SECRET) throw new Error();
          const identity = await bindings.STAGING_STORAGE_DB?.prepare(
            'SELECT project, origin FROM staging_identity WHERE id=1',
          ).first<{ project: string; origin: string }>();
          if (identity?.project !== profile.project || identity.origin !== profile.workerOrigin) throw new Error();
        } catch {
          return new Response('Staging storage configuration unavailable.', { status: 503 });
        }
      }
      environment = {
        STORAGE_DB: bindings.STAGING_STORAGE_DB,
        FIREBASE_WEB_API_KEY: bindings.STAGING_FIREBASE_WEB_API_KEY,
        DRIVE_KEY: bindings.STAGING_DRIVE_KEY,
        DRIVE_OWNER_EMAIL: bindings.STAGING_DRIVE_OWNER_EMAIL,
        GOOGLE_CLIENT_ID: bindings.STAGING_GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET: bindings.STAGING_GOOGLE_CLIENT_SECRET,
        RECONNECT_CODE: bindings.STAGING_RECONNECT_CODE,
      };
    }
    if (submission) {
      if (!hasSubmissionBindings(environment)) {
        return new Response('Submission storage configuration unavailable.', { status: 503 });
      }
      return handleSubmissionRequest(request, environment, profile);
    }
    return publicWorker.fetch(request, environment, profile);
  },
};
