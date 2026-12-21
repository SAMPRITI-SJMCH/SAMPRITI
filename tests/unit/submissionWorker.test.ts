import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it, vi } from 'vitest';
import type { Database, StorageEnvironment } from '../../submission-storage/environment';
import { MockStorageProvider } from '../../submission-storage/mockProvider';
import { CHUNK_BYTES, StorageError } from '../../submission-storage/provider';
import { handleSubmissionRequest, STORAGE_HOST } from '../../submission-storage/workerApi';
import worker from '../../submission-storage/worker';

it('preserves the public routes and Google site verification served by the supplied Worker', async () => {
  for (const path of ['/', '/privacy', '/terms', '/setup', '/google9c1370eac62a0719.html']) {
    const response = await worker.fetch(new Request(STORAGE_HOST + path), {} as StorageEnvironment);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    if (path.startsWith('/google')) expect(await response.text()).toBe('google-site-verification: google9c1370eac62a0719.html');
  }
});

it('uploads privately, resumes after a partial failure and enforces version and review scope', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync('submission-storage/schema.sql', 'utf8'));
  const adapter: Database = {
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
  const provider = new MockStorageProvider(100_000_000);
  await provider.createFolder('root', 'Private root');
  const open = async () => ({ provider, rootId: 'root', requirePrivate: async () => {} });
  const policy = { enabled: true, maxFiles: 2, maxFileBytes: CHUNK_BYTES + 8, formats: ['pdf'] };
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
    return handleSubmissionRequest(new Request(`${STORAGE_HOST}/v1/submissions/${task}/${submission}/${attachment}`, {
      method,
      headers: { Authorization: `Bearer ${who}`, Origin: 'https://union-management-system-e455e.web.app',
        'X-File-Name': 'work.pdf', 'X-File-Size': String(body.length) },
      ...(method === 'PUT' ? { body } : {}),
    }), env, access, open);
  }
  try {
    expect((await call('PUT', 'peer')).status).toBe(403);
    expect((await call('PUT', 'owner', id, version, new Uint8Array([0x50]))).status).toBe(400);
    const large = new Uint8Array(CHUNK_BYTES + 8);
    large.set(new TextEncoder().encode('%PDF-1.7'));
    const append = provider.append.bind(provider);
    vi.spyOn(provider, 'append').mockImplementationOnce(append).mockRejectedValueOnce(
      new StorageError('unavailable', 'Synthetic partial failure.'),
    );
    expect((await call('PUT', 'owner', id, version, large)).status).toBe(503);
    expect((await call('GET', 'owner')).status).toBe(404);
    const receipt = await call('PUT', 'owner', id, version, large);
    expect(receipt.status).toBe(200);
    expect(await receipt.json()).toMatchObject({ storagePath: id, url: '', provider: 'drive' });
    expect((await call('PUT', 'owner', id, version, large)).status).toBe(200);
    expect(provider.append).toHaveBeenCalledTimes(3);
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
