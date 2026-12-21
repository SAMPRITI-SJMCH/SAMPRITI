import { PORTAL_HOSTS, PORTAL_PROJECT, type SubmissionProfile } from '../../shared/submissionProfile';

export { PORTAL_PROJECT };
export const DEMO_PROJECT = 'demo-sampriti-local-test';

export function assertFirebaseTarget(project: string, useEmulators: boolean, release: boolean, origin?: string, staging?: SubmissionProfile) {
  if (staging?.name === 'staging' && !useEmulators && !release && project === staging.project &&
      (!origin || staging.frontendOrigins.has(origin))) return;
  const url = origin ? new URL(origin) : undefined;
  if (useEmulators && !release && project === DEMO_PROJECT
    && (!url || (['localhost', '127.0.0.1'].includes(url.hostname)
      && ['http:', 'https:'].includes(url.protocol)))) return;
  if (!useEmulators && release && project === PORTAL_PROJECT
    && (!url || (url.protocol === 'https:' && !url.port && PORTAL_HOSTS.includes(url.hostname)))) return;
  throw new Error('Firebase target refused. Local sessions require the SAMPRITI demo emulators and the release artifact requires an authorized portal origin.');
}
