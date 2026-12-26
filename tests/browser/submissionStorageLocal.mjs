import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';

export async function installSubmissionStorage(server, project, endpoints) {
  if (process.env.SAMPRITI_SUBMISSION_BROWSER !== 'isolated') return;
  const { DatabaseSync } = await import('node:sqlite');
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync('submission-storage/schema.sql', 'utf8'));
  const db = {
    prepare(sql) {
      const prepared = database.prepare(sql);
      return {
        bind(...values) {
          return {
            first: async () => prepared.get(...values) ?? null,
            run: async () => ({ meta: { changes: Number(prepared.run(...values).changes) } }),
          };
        },
      };
    },
  };
  const { submissionProfile } = await server.ssrLoadModule('/shared/submissionProfile.ts');
  const { handleSubmissionRequest } = await server.ssrLoadModule('/submission-storage/workerApi.ts');
  const { FirebaseSubmissionAccess } = await server.ssrLoadModule('/submission-storage/firebaseAccess.ts');
  const { MockStorageProvider } = await server.ssrLoadModule('/submission-storage/mockProvider.ts');
  const access = new FirebaseSubmissionAccess(project, 'demo-only', (input, init) => {
    const url = new URL(input);
    if (url.origin === 'https://firestore.googleapis.com' &&
        url.pathname.startsWith('/v1/projects/' + project + '/')) {
      return fetch('http://' + endpoints.FIRESTORE_EMULATOR_HOST + url.pathname + url.search, init);
    }
    if (url.origin === 'https://identitytoolkit.googleapis.com' && url.pathname === '/v1/accounts:lookup') {
      return fetch('http://' + endpoints.FIREBASE_AUTH_EMULATOR_HOST + '/identitytoolkit.googleapis.com' +
        url.pathname + url.search, init);
    }
    throw Error('Unexpected storage adapter destination');
  }, async (token) => {
    // The Auth emulator deliberately emits unsigned tokens. The emulator
    // account lookup and Firestore Rules still verify the synthetic identity.
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    if (payload.aud !== project || payload.iss !== 'https://securetoken.google.com/' + project ||
        payload.exp <= Math.floor(Date.now() / 1000)) throw Error('Invalid demo token');
    return { uid: payload.sub, authTime: payload.auth_time };
  });
  const provider = new MockStorageProvider(500 * 1024 * 1024);
  const rootId = await provider.reserveId();
  await provider.createFolder(rootId, 'Synthetic root');
  const origin = 'http://127.0.0.1:5198';
  const profileOrigin = 'https://submission-storage.local.test';
  const profile = submissionProfile('production', project, profileOrigin,
    'https://' + project + '.web.app,https://' + project + '.firebaseapp.com', profileOrigin + '/oauth/callback');
  async function middleware(req, res, next) {
    if (!req.url?.startsWith('/v1/submissions/')) return next();
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    try {
      const request = new Request(new URL(req.url, origin), {
        method: req.method,
        headers: req.headers,
        signal: controller.signal,
        ...(req.method === 'PUT' ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      });
      const response = await handleSubmissionRequest(request, { STORAGE_DB: db },
        { ...profile, frontendOrigins: new Set([origin]) }, access,
        async () => ({ provider, rootId, requirePrivate: async () => {} }));
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(res);
      else res.end();
    } catch {
      res.statusCode = 503;
      res.end();
    }
  }
  return { middleware, close: () => database.close() };
}
