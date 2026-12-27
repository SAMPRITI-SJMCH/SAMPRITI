import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import { submissionProfile } from '../../shared/submissionProfile';
import type { Database, StorageEnvironment, WorkerBindings } from '../../submission-storage/environment';
import { MockStorageProvider } from '../../submission-storage/mockProvider';
import { readStoragePolicy } from '../../submission-storage/policy';
import { CHUNK_BYTES, StorageError } from '../../submission-storage/provider';
import { connect, handleSubmissionRequest } from '../../submission-storage/workerApi';
import worker from '../../submission-storage/worker';

const productionOrigin = 'https://storage.example.test';
const productionProject = 'sampriti-prod-test';
const productionOrigins = 'https://portal.example.test,https://' + productionProject + '.web.app,https://' + productionProject + '.firebaseapp.com';
const production = submissionProfile('production', productionProject, productionOrigin, productionOrigins, productionOrigin + '/oauth/callback');
const stagingOrigin = 'https://sampriti-cms-storage-staging.test.workers.dev';
const stagingProject = 'sampriti-stage-test';
const stagingOrigins = 'https://sampriti-stage-test.web.app,https://sampriti-stage-test.firebaseapp.com';
const staging = submissionProfile('staging', stagingProject, stagingOrigin, stagingOrigins, stagingOrigin + '/oauth/callback');
const stagingVars = {
  STORAGE_PROFILE: 'staging', FIREBASE_PROJECT_ID: stagingProject, WORKER_ORIGIN: stagingOrigin,
  FRONTEND_ORIGINS: stagingOrigins, OAUTH_CALLBACK_URL: staging.callback,
};
const productionVars = {
  STORAGE_PROFILE: 'production', FIREBASE_PROJECT_ID: production.project, WORKER_ORIGIN: productionOrigin,
  FRONTEND_ORIGINS: [...production.frontendOrigins].join(','), OAUTH_CALLBACK_URL: production.callback,
};

it('accepts explicit production deployment origins without embedding an institution allowlist', () => {
  const profile = submissionProfile('production', 'another-project-123', 'https://files.example.org',
    'https://portal.example.org,https://another-project-123.web.app', 'https://files.example.org/oauth/callback');
  expect(profile.project).toBe('another-project-123');
  expect(profile.workerOrigin).toBe('https://files.example.org');
  expect([...profile.frontendOrigins]).toEqual([
    'https://portal.example.org', 'https://another-project-123.web.app',
  ]);
});

it.each([
  ['unknown profile', 'preview', productionProject, productionOrigin, productionOrigins, productionOrigin + '/oauth/callback'],
  ['non-HTTPS worker', 'production', productionProject, 'http://storage.example.test', productionOrigins, 'http://storage.example.test/oauth/callback'],
  ['worker path', 'production', productionProject, productionOrigin + '/api', productionOrigins, productionOrigin + '/api/oauth/callback'],
  ['callback mismatch', 'production', productionProject, productionOrigin, productionOrigins, 'https://other.example.test/oauth/callback'],
  ['wildcard origin', 'production', productionProject, productionOrigin, 'https://*.example.test', productionOrigin + '/oauth/callback'],
  ['duplicate origins', 'production', productionProject, productionOrigin, 'https://portal.example.test,https://portal.example.test', productionOrigin + '/oauth/callback'],
  ['production localhost origin', 'production', productionProject, productionOrigin, 'http://localhost:5173', productionOrigin + '/oauth/callback'],
  ['staging custom domain', 'staging', stagingProject, 'https://storage.example.test', stagingOrigins, 'https://storage.example.test/oauth/callback'],
])('rejects invalid deployment profile: %s', (_label, name, project, workerOrigin, origins, callback) => {
  expect(() => submissionProfile(name, project, workerOrigin, origins, callback)).toThrow();
});

it('preserves the public routes and Google site verification served by the supplied Worker', async () => {
  for (const path of ['/', '/privacy', '/terms', '/setup', '/google9c1370eac62a0719.html']) {
    const response = await worker.fetch(new Request(productionOrigin + path), productionVars);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    if (path.startsWith('/google')) expect(await response.text()).toBe('google-site-verification: google9c1370eac62a0719.html');
  }
});

function databaseAdapter(db: DatabaseSync): Database {
  return {
    prepare(statement) {
      let params: (string | number)[] = [];
      const prepared = db.prepare(statement);
      return {
        bind(...values) { params = values; return this; },
        async first<T>() { return (prepared.get(...params) as T | undefined) ?? null; },
        async run() { return { meta: { changes: Number(prepared.run(...params).changes) } }; },
      };
    },
  };
}

it.each([production, staging])('uploads and resumes privately on $name and enforces review scope', async (profile) => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('submission-storage/schema.sql', 'utf8'));
  const adapter = databaseAdapter(db);
  const provider = new MockStorageProvider(100_000_000);
  await provider.createFolder('root', 'Private root');
  const open = async () => ({ provider, rootId: 'root', requirePrivate: async () => {} });
  const policy = readStoragePolicy({ mode: 'all', revision: crypto.randomUUID(), maxFiles: 2,
    maxFileBytes: 20 * 1024 * 1024, formats: ['pdf'] });
  const version = crypto.randomUUID();
  const revision = crypto.randomUUID();
  const id = crypto.randomUUID();
  const second = crypto.randomUUID();
  const published = new Map<string, string[]>();
  let assigned = true;
  function deny(): never {
    throw Object.assign(new Error('Access denied.'), { name: 'AccessDenied' });
  }
  const access = {
    async authorizeUpload(authorization: string | null, taskId: string) {
      if (!assigned || authorization !== 'Bearer owner' || taskId !== 'task') deny();
      return { uid: 'owner', taskId, sessionId: 'session', projectId: 'project', teamId: 'team', policy, labels: ['Session', 'Project', 'Team', 'Task'] };
    },
    async authorizeScopedDownload(authorization: string | null, taskId: string, submissionId: string) {
      if (taskId !== 'task' || !['Bearer owner', 'Bearer reviewer'].includes(authorization ?? '')) deny();
      return { uid: authorization === 'Bearer owner' ? 'owner' : 'reviewer', ownerUid: 'owner', taskId,
        submissionId, attachmentIds: published.get(submissionId) ?? [] };
    },
  };
  const env = { STORAGE_DB: adapter } as StorageEnvironment;
  async function call(method: string, who: string, attachment = id, submission = version,
    body = new TextEncoder().encode('%PDF-1.7 demo'), task = 'task') {
    return handleSubmissionRequest(new Request(`${profile.workerOrigin}/v1/submissions/${task}/${submission}/${attachment}`, {
      method,
      headers: { Authorization: `Bearer ${who}`, Origin: 'https://' + profile.project + '.web.app',
        'X-File-Name': 'work.pdf', 'X-File-Size': String(body.length) },
      ...(method === 'PUT' ? { body } : {}),
    }), env, profile, access, open);
  }
  try {
    expect((await call('PUT', 'peer')).status).toBe(403);
    expect((await call('PUT', 'owner', id, version, new Uint8Array([0x50]))).status).toBe(400);
    const large = new Uint8Array(policy.maxFileBytes);
    large.set(new TextEncoder().encode('%PDF-1.7'));
    const append = provider.append.bind(provider);
    vi.spyOn(provider, 'append').mockImplementationOnce(async (session, offset, chunk) => {
      await append(session, offset, chunk.subarray(0, 2 * 1024 * 1024));
      throw new StorageError('unavailable', 'Synthetic interruption after a legacy-sized chunk.');
    });
    expect((await call('PUT', 'owner', id, version, large)).status).toBe(503);
    expect((await call('GET', 'owner')).status).toBe(404);
    const receipt = await call('PUT', 'owner', id, version, large);
    expect(receipt.status).toBe(200);
    expect(await receipt.json()).toMatchObject({ storagePath: id, url: '', provider: 'drive' });
    expect((await call('PUT', 'owner', id, version, large)).status).toBe(200);
    expect(provider.append).toHaveBeenCalledTimes(Math.ceil(large.length / CHUNK_BYTES) + 1);
    expect((await call('PUT', 'owner', second)).status).toBe(200);
    expect((await call('PUT', 'owner', crypto.randomUUID())).status).toBe(409);
    assigned = false;
    expect((await call('PUT', 'owner', crypto.randomUUID())).status).toBe(403);
    published.set(version, [id, second]);
    expect((await call('GET', 'peer')).status).toBe(403);
    expect((await call('GET', 'reviewer', id, version, large, 'other-task')).status).toBe(403);
    const download = await call('GET', 'reviewer');
    expect(download.status).toBe(200);
    expect(download.headers.get('Content-Disposition')).toContain('attachment');
    expect((await download.arrayBuffer()).byteLength).toBe(large.length);
    assigned = true;
    const revised = crypto.randomUUID();
    expect((await call('PUT', 'owner', revised, revision)).status).toBe(200);
    published.set(revision, [revised, id]);
    expect((await call('GET', 'owner', id, revision)).status).toBe(404);
    expect((await call('GET', 'owner', id, version)).status).toBe(200);
    expect((await call('GET', 'reviewer', revised, revision)).status).toBe(200);
  } finally {
    db.close();
  }
});

it('refuses crossed profiles, hosts, origins and D1 bindings before provider access', async () => {
  const db = new DatabaseSync(':memory:');
  const adapter = databaseAdapter(db);
  const provider = vi.fn();
  vi.stubGlobal('fetch', provider);
  const secrets: WorkerBindings = {
    STAGING_STORAGE_DB: adapter, STAGING_FIREBASE_WEB_API_KEY: 'test',
    STAGING_DRIVE_KEY: 'test', STAGING_DRIVE_OWNER_EMAIL: 'sampritistage99@gmail.com',
    STAGING_GOOGLE_CLIENT_ID: 'test', STAGING_GOOGLE_CLIENT_SECRET: 'test',
  };
  const preflight = (origin: string, frontend = 'https://' + stagingProject + '.web.app') =>
    new Request(origin + '/v1/submissions/', { method: 'OPTIONS', headers: { Origin: frontend } });
  try {
    expect((await worker.fetch(preflight(productionOrigin), stagingVars)).status).toBe(404);
    expect((await worker.fetch(preflight(stagingOrigin), { ...stagingVars, FIREBASE_PROJECT_ID: production.project })).status).toBe(503);
    expect((await worker.fetch(preflight(stagingOrigin), { ...stagingVars, OAUTH_CALLBACK_URL: production.callback })).status).toBe(503);
    expect((await worker.fetch(preflight(stagingOrigin), { ...stagingVars, ...secrets, STORAGE_DB: adapter })).status).toBe(503);
    expect((await worker.fetch(preflight(stagingOrigin), { ...stagingVars, ...secrets })).status).toBe(503);
    db.exec(readFileSync('submission-storage/staging.sql', 'utf8'));
    db.prepare('INSERT INTO staging_identity (id, project, origin) VALUES (1, ?, ?)').run(stagingProject, productionOrigin);
    expect((await worker.fetch(preflight(stagingOrigin), { ...stagingVars, ...secrets })).status).toBe(503);
    db.prepare('UPDATE staging_identity SET origin=?').run(stagingOrigin);
    const bindings = { ...stagingVars, ...secrets };
    // A valid staging identity must still reject owners outside the allowed staging account pattern.
    expect((await worker.fetch(preflight(stagingOrigin), {
      ...bindings, STAGING_DRIVE_OWNER_EMAIL: 'staging-owner@example.test',
    })).status).toBe(503);
    expect((await worker.fetch(preflight(stagingOrigin), bindings)).status).toBe(204);
    expect((await worker.fetch(preflight(stagingOrigin, 'https://portal.sampriti.live'), bindings)).status).toBe(403);
    expect((await worker.fetch(preflight(productionOrigin), { ...secrets, ...productionVars })).status).toBe(503);
    expect((await worker.fetch(new Request(stagingOrigin + '/google9c1370eac62a0719.html'), bindings)).status).toBe(404);
    const path = '/v1/submissions/task/' + crypto.randomUUID() + '/' + crypto.randomUUID();
    expect((await worker.fetch(new Request(stagingOrigin + path), bindings)).status).toBe(403);
    expect(provider).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
    db.close();
  }
});

it('opens the existing production AES-GCM format and refuses the same ciphertext in staging', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE drive_connection (id INTEGER, iv TEXT, ciphertext TEXT)');
  const owner = 'synthetic-owner@example.test';
  const key = new Uint8Array(32);
  const iv = new Uint8Array(12);
  const plaintext = new TextEncoder().encode(JSON.stringify({ refreshToken: 'synthetic', rootId: 'original-root' }));
  const ciphertext = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(productionOrigin + '|' + owner),
  }, await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), plaintext);
  db.prepare('INSERT INTO drive_connection VALUES (1, ?, ?)').run(
    Buffer.from(iv).toString('base64'), Buffer.from(ciphertext).toString('base64'),
  );
  const env: StorageEnvironment = {
    STORAGE_DB: databaseAdapter(db), DRIVE_KEY: Buffer.from(key).toString('base64'),
    DRIVE_OWNER_EMAIL: ' SYNTHETIC-OWNER@example.test ', FIREBASE_WEB_API_KEY: 'test',
    GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'test',
  };
  const provider = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: 'synthetic', expires_in: 3600 }))
    .mockResolvedValueOnce(Response.json({
      shared: false, ownedByMe: true, trashed: false, mimeType: 'application/vnd.google-apps.folder',
    }));
  vi.stubGlobal('fetch', provider);
  try {
    expect((await connect(env, production)).rootId).toBe('original-root');
    await expect(connect(env, staging)).rejects.toThrow();
    expect(provider).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
    db.close();
  }
});

it('uses the staging OAuth callback and creates a private staging root on the first consent', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('submission-storage/staging.sql', 'utf8'));
  db.prepare('INSERT INTO staging_identity (id, project, origin) VALUES (1, ?, ?)').run(stagingProject, stagingOrigin);
  const owner = 'sampritistage99@gmail.com';
  const code = 'synthetic-reconnect-code-only-for-testing';
  const bindings = {
    ...stagingVars, STAGING_STORAGE_DB: databaseAdapter(db),
    STAGING_FIREBASE_WEB_API_KEY: 'synthetic', STAGING_DRIVE_KEY: Buffer.alloc(32).toString('base64'),
    STAGING_DRIVE_OWNER_EMAIL: owner, STAGING_GOOGLE_CLIENT_ID: 'synthetic',
    STAGING_GOOGLE_CLIENT_SECRET: 'synthetic', STAGING_RECONNECT_CODE: code,
  };
  const provider = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({
      refresh_token: 'synthetic-refresh', scope: 'https://www.googleapis.com/auth/drive.file',
      refresh_token_expires_in: 604800,
    }))
    .mockResolvedValueOnce(Response.json({ access_token: 'synthetic-access' }))
    .mockResolvedValueOnce(Response.json({ user: { emailAddress: owner } }))
    .mockResolvedValueOnce(Response.json({ files: [] }))
    .mockResolvedValueOnce(Response.json({ ids: ['staging-root'] }))
    .mockResolvedValueOnce(Response.json({ id: 'staging-root', shared: false, ownedByMe: true }));
  vi.stubGlobal('fetch', provider);
  try {
    const form = new URLSearchParams({ code }).toString();
    const start = (origin: string, target = stagingOrigin, env: WorkerBindings = bindings) =>
      worker.fetch(new Request(target + '/start', { method: 'POST', headers: {
        Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': String(form.length),
      }, body: form }), env);
    expect((await start(productionOrigin)).status).toBe(403);
    expect((await start(productionOrigin, productionOrigin, {
      ...productionVars, STORAGE_DB: bindings.STAGING_STORAGE_DB, DRIVE_KEY: bindings.STAGING_DRIVE_KEY,
      DRIVE_OWNER_EMAIL: owner, GOOGLE_CLIENT_ID: 'synthetic', GOOGLE_CLIENT_SECRET: 'synthetic', RECONNECT_CODE: code,
    })).status).toBe(409);
    const authorized = await start(stagingOrigin);
    expect(authorized.status).toBe(303);
    const consent = new URL(authorized.headers.get('Location')!);
    expect(consent.searchParams.get('redirect_uri')).toBe(staging.callback);
    const callback = new Request(staging.callback + '?code=synthetic&state=' + consent.searchParams.get('state'), {
      headers: { Cookie: authorized.headers.get('Set-Cookie')!.split(';')[0] },
    });
    expect((await worker.fetch(callback, bindings)).status).toBe(200);
    expect((await worker.fetch(callback, bindings)).status).toBe(403);
    expect((provider.mock.calls[0][1]?.body as URLSearchParams).get('redirect_uri')).toBe(staging.callback);
    expect(JSON.parse(String(provider.mock.calls[5][1]?.body))).toMatchObject({
      id: 'staging-root', appProperties: { purpose: 'sampriti_staging_root_v1' },
    });
    expect(db.prepare('SELECT root_id FROM staging_identity WHERE id=1').get()?.root_id).toBe('staging-root');
    provider.mockResolvedValueOnce(Response.json({ access_token: 'synthetic', expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ user: { emailAddress: owner } }))
      .mockResolvedValueOnce(Response.json({
        shared: false, ownedByMe: true, trashed: false, mimeType: 'application/vnd.google-apps.folder',
      }));
    expect((await connect({
      STORAGE_DB: bindings.STAGING_STORAGE_DB, DRIVE_KEY: bindings.STAGING_DRIVE_KEY,
      DRIVE_OWNER_EMAIL: owner, FIREBASE_WEB_API_KEY: 'synthetic', GOOGLE_CLIENT_ID: 'synthetic',
      GOOGLE_CLIENT_SECRET: 'synthetic',
    }, staging)).rootId).toBe('staging-root');
    expect(provider).toHaveBeenCalledTimes(9);
  } finally {
    vi.unstubAllGlobals();
    db.close();
  }
});

it('blocks storage and reconnect routes during lockdown while keeping privacy information available', async () => {
  for (const flag of ['on', 'unexpected', '']) {
    const bindings = { ...productionVars, STORAGE_LOCKDOWN: flag };
    for (const [method, path] of [['GET', '/setup'], ['POST', '/start'], ['GET', '/oauth/callback'],
      ['GET', '/v1/submissions/test'], ['PUT', '/v1/submissions/test'], ['OPTIONS', '/v1/submissions/test']]) {
      const response = await worker.fetch(new Request(productionOrigin + path, { method }), bindings);
      expect(response.status).toBe(503);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    }
    expect((await worker.fetch(new Request(productionOrigin + '/privacy'), bindings)).status).toBe(200);
  }
  expect((await worker.fetch(new Request(productionOrigin + '/setup'),
    { ...productionVars, STORAGE_LOCKDOWN: 'off' })).status).toBe(200);
});

it('rejects unsupported methods and untrusted origins before staging storage access', async () => {
  for (const [path, method, allow] of [['/start', 'GET', 'POST'], ['/oauth/callback', 'POST', 'GET'],
    ['/v1/submissions/test', 'DELETE', 'GET, PUT, OPTIONS']]) {
    const response = await worker.fetch(new Request(stagingOrigin + path, { method }), stagingVars);
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe(allow);
  }
  for (const origin of ['null', '', 'https://untrusted.example.test']) {
    const response = await worker.fetch(new Request(stagingOrigin + '/v1/submissions/test',
      { headers: { Origin: origin } }), stagingVars);
    expect(response.status).toBe(403);
    expect(response.headers.has('Access-Control-Allow-Origin')).toBe(false);
  }
});
