const FIREBASE_PROJECT_ID = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const STAGING_PROJECT_ID = /^sampriti-stage-[a-z0-9][a-z0-9-]{0,13}[a-z0-9]$/;
const STAGING_WORKER_HOST = /^sampriti-cms-storage-staging\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.workers\.dev$/;

export interface SubmissionProfile {
  name: 'production' | 'staging';
  project: string;
  workerOrigin: string;
  frontendOrigins: ReadonlySet<string>;
  callback: string;
}

function httpsOrigin(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value && !url.hostname.includes('*') && !url.username && !url.password &&
      url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export function submissionProfile(name: unknown, project: unknown, workerOrigin: unknown,
  frontendOrigins: unknown, callback: unknown): SubmissionProfile {
  if ((name !== 'production' && name !== 'staging') ||
      typeof project !== 'string' || !FIREBASE_PROJECT_ID.test(project) ||
      typeof workerOrigin !== 'string' || !httpsOrigin(workerOrigin) ||
      typeof frontendOrigins !== 'string' || typeof callback !== 'string' ||
      callback !== workerOrigin + '/oauth/callback') {
    throw new Error('Incomplete submission storage profile.');
  }

  const origins = frontendOrigins.split(',');
  if (origins.length < 1 || origins.length > 8 ||
      new Set(origins).size !== origins.length ||
      origins.some((origin) => !httpsOrigin(origin))) {
    throw new Error('Submission frontend origins must be unique HTTPS origins.');
  }

  if (name === 'staging') {
    const expected = [
      'https://' + project + '.web.app',
      'https://' + project + '.firebaseapp.com',
    ];
    let workerHost = '';
    try { workerHost = new URL(workerOrigin).hostname; } catch { /* rejected above */ }
    if (!STAGING_PROJECT_ID.test(project) || !STAGING_WORKER_HOST.test(workerHost) ||
        origins.length !== expected.length || origins.some((origin) => !expected.includes(origin))) {
      throw new Error('Submission staging target does not match the isolated profile.');
    }
  }

  return { name, project, workerOrigin, frontendOrigins: new Set(origins), callback };
}
