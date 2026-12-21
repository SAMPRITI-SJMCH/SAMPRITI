export const PORTAL_PROJECT = 'union-management-system-e455e';
export const STORAGE_HOST = 'https://sampriti-cms-storage.editorialteamsampriti.workers.dev';
export const PORTAL_HOSTS = ['portal.sampriti.live', PORTAL_PROJECT + '.web.app', PORTAL_PROJECT + '.firebaseapp.com'];
const productionOrigins = PORTAL_HOSTS.map((host) => 'https://' + host);

export interface SubmissionProfile {
  name: 'production' | 'staging';
  project: string;
  workerOrigin: string;
  frontendOrigins: ReadonlySet<string>;
  callback: string;
}

export function submissionProfile(name: unknown, project: unknown, workerOrigin: unknown,
  frontendOrigins: unknown, callback: unknown): SubmissionProfile {
  if (typeof project !== 'string' || typeof workerOrigin !== 'string' ||
      typeof frontendOrigins !== 'string' || callback !== workerOrigin + '/oauth/callback') {
    throw new Error('Incomplete submission storage profile.');
  }
  const origins = frontendOrigins.split(',');
  const expected = name === 'production' ? productionOrigins :
    ['https://' + project + '.web.app', 'https://' + project + '.firebaseapp.com'];
  if (origins.length !== expected.length || new Set(origins).size !== expected.length ||
      origins.some((origin) => !expected.includes(origin))) {
    throw new Error('Submission frontend origins do not match the profile.');
  }
  if (name === 'production' && project === PORTAL_PROJECT && workerOrigin === STORAGE_HOST ||
      name === 'staging' && /^sampriti-stage-[a-z0-9][a-z0-9-]{0,13}[a-z0-9]$/.test(project) &&
      /^https:\/\/sampriti-cms-storage-staging\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.workers\.dev$/.test(workerOrigin)) {
    return { name, project, workerOrigin, frontendOrigins: new Set(origins), callback };
  }
  throw new Error('Submission storage target does not match the profile.');
}

export const PRODUCTION_SUBMISSIONS = submissionProfile('production', PORTAL_PROJECT, STORAGE_HOST,
  productionOrigins.join(','), STORAGE_HOST + '/oauth/callback');
