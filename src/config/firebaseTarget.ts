export const PORTAL_PROJECT = 'union-management-system-e455e';
export const DEMO_PROJECT = 'demo-sampriti-local-test';
export const PORTAL_HOSTS = [
  'portal.sampriti.live',
  PORTAL_PROJECT + '.web.app',
  PORTAL_PROJECT + '.firebaseapp.com',
];

export function assertFirebaseTarget(project: string, useEmulators: boolean, release: boolean, origin?: string) {
  const url = origin ? new URL(origin) : undefined;
  if (useEmulators && !release && project === DEMO_PROJECT
    && (!url || (['localhost', '127.0.0.1'].includes(url.hostname)
      && ['http:', 'https:'].includes(url.protocol)))) return;
  if (!useEmulators && release && project === PORTAL_PROJECT
    && (!url || (url.protocol === 'https:' && !url.port && PORTAL_HOSTS.includes(url.hostname)))) return;
  throw new Error('Firebase target refused. Local sessions require the SAMPRITI demo emulators and the release artifact requires an authorized portal origin.');
}
