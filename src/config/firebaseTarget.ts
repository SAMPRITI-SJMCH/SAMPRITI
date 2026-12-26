import type { SubmissionProfile } from '../../shared/submissionProfile';

const PORTAL_PROJECT = (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim();
const PORTAL_HOSTS = (import.meta.env.VITE_PORTAL_ORIGINS || '')
  .split(',')
  .map((value: string) => value.trim())
  .filter((value: string) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.origin === value &&
        !url.username && !url.password && url.pathname === '/' &&
        !url.search && !url.hash;
    } catch {
      return false;
    }
  })
  .map((value: string) => new URL(value).hostname);

export { PORTAL_PROJECT };
export const DEMO_PROJECT = 'demo-sampriti-local-test';

export function assertFirebaseTarget(project: string, useEmulators: boolean, release: boolean, origin?: string, staging?: SubmissionProfile) {
  if (staging?.name === 'staging' && !useEmulators && !release && project === staging.project &&
      (!origin || staging.frontendOrigins.has(origin))) return;
  const url = origin ? new URL(origin) : undefined;
  if (useEmulators && !release && project === DEMO_PROJECT
    && (!url || (['localhost', '127.0.0.1'].includes(url.hostname)
      && ['http:', 'https:'].includes(url.protocol)))) return;
  if (!useEmulators && release && PORTAL_PROJECT && project === PORTAL_PROJECT
    && (!url || (url.protocol === 'https:' && !url.port && PORTAL_HOSTS.includes(url.hostname)))) return;
  throw new Error('Firebase target refused. Local sessions require the SAMPRITI demo emulators and the release artifact requires an authorized portal origin.');
}
