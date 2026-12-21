import { DriveStorageProvider } from './driveProvider';
import { FirebaseSubmissionAccess } from './firebaseAccess';
import { readStoragePolicy, validateFileDeclaration, validateFilePrefix, validateOfficePackage } from './policy';
import { CHUNK_BYTES, StorageError, submissionFolderNames, type BinaryStorageProvider } from './provider';
import type { StorageEnvironment } from './environment';
import type { SubmissionProfile } from '../shared/submissionProfile';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const LEASE_MS = 10 * 60_000;
let activeUploadBuffers = 0;

async function sha256(bytes: Uint8Array<ArrayBuffer>) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function sanitizedLabel(label: string | undefined) {
  return Array.from((label ?? '').normalize('NFC').replace(/[/\\\p{Cc}\p{Cf}]/gu, ' ').trim())
    .slice(0, 32).join('');
}

interface Upload {
  id: string;
  uid: string;
  task_id: string;
  version: string;
  name: string;
  bytes: number;
  mime: string;
  drive_id: string;
  created: number;
  complete: number;
  digest: string;
  session_handle: string | null;
}

interface Access {
  authorizeUpload: FirebaseSubmissionAccess['authorizeUpload'];
  authorizeScopedDownload: FirebaseSubmissionAccess['authorizeScopedDownload'];
}

class RequestFailure extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function connect(environment: StorageEnvironment, profile: SubmissionProfile) {
  const row = await environment.STORAGE_DB.prepare(
    'SELECT iv,ciphertext FROM drive_connection WHERE id=1',
  ).first<{ iv: string; ciphertext: string }>();
  if (!row) throw new RequestFailure(503, 'Storage connection unavailable.');
  const decode = (value: string) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', decode(environment.DRIVE_KEY), 'AES-GCM', false, ['decrypt']);
  const owner = environment.DRIVE_OWNER_EMAIL.trim().toLowerCase();
  const plaintext = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: decode(row.iv),
    additionalData: new TextEncoder().encode(profile.workerOrigin + '|' + owner),
  }, key, decode(row.ciphertext));
  const { refreshToken, rootId } = JSON.parse(new TextDecoder().decode(plaintext));
  if (typeof refreshToken !== 'string' || !refreshToken ||
      typeof rootId !== 'string' || !/^[\w-]+$/.test(rootId)) {
    throw new RequestFailure(503, 'Storage connection unavailable.');
  }
  if (profile.name === 'staging') {
    const identity = await environment.STORAGE_DB.prepare(
      'SELECT root_id FROM staging_identity WHERE id=1',
    ).first<{ root_id: string | null }>();
    if (identity?.root_id !== rootId) throw new RequestFailure(503, 'Storage connection unavailable.');
  }
  const provider = new DriveStorageProvider({
    clientId: environment.GOOGLE_CLIENT_ID, clientSecret: environment.GOOGLE_CLIENT_SECRET, refreshToken,
  });
  if (profile.name === 'staging') await provider.requireOwner(owner);
  await provider.requirePrivate(rootId, true);
  return { provider, rootId, requirePrivate: (id: string) => provider.requirePrivate(id) };
}

async function readBody(request: Request, size: number) {
  if (!request.body) throw new RequestFailure(400, 'Missing file body.');
  const reader = request.body.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (offset + chunk.value.length > size) throw new RequestFailure(400, 'File size mismatch.');
      bytes.set(chunk.value, offset);
      offset += chunk.value.length;
    }
    if (offset !== size) throw new RequestFailure(400, 'File size mismatch.');
    return bytes;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function handleSubmissionRequest(
  request: Request,
  environment: StorageEnvironment,
  profile: SubmissionProfile,
  access?: Access,
  openStorage?: (env: StorageEnvironment) => Promise<{
    provider: BinaryStorageProvider; rootId: string; requirePrivate: (id: string) => Promise<void>;
  }>,
): Promise<Response> {
  const allowedOrigins = profile.frontendOrigins;
  access ??= new FirebaseSubmissionAccess(profile.project, environment.FIREBASE_WEB_API_KEY ?? '');
  openStorage ??= (env) => connect(env, profile);
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Referrer-Policy': 'no-referrer',
    Vary: 'Origin',
  });
  if (origin && allowedOrigins.has(origin)) headers.set('Access-Control-Allow-Origin', origin);
  const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
  if (origin && !allowedOrigins.has(origin)) return json({ error: 'Origin denied.' }, 403);
  if (request.method === 'OPTIONS') {
    if (!origin) return json({ error: 'Origin required.' }, 403);
    headers.set('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-File-Name, X-File-Size');
    return new Response(null, { status: 204, headers });
  }
  const route = new URL(request.url).pathname.split('/');
  const [, , , encodedTask, version, id] = route;
  if (route.length !== 6 || !encodedTask || !UUID.test(version ?? '') || !UUID.test(id ?? '')) {
    return json({ error: 'Unknown attachment endpoint.' }, 404);
  }
  const db = environment.STORAGE_DB;
  const now = Date.now();
  const sql = (statement: string, ...values: (string | number)[]) => db.prepare(statement).bind(...values);
  const find = () => sql('SELECT * FROM submission_uploads WHERE id=?', id).first<Upload>();
  const rate = async (key: string, limit: number, period: number) => {
    const bucket = Math.floor(now / period);
    const row = await sql(`INSERT INTO submission_rate VALUES (?, ?, 1)
      ON CONFLICT(key) DO UPDATE SET bucket=excluded.bucket,
      hits=CASE WHEN bucket=excluded.bucket THEN hits+1 ELSE 1 END
      WHERE bucket<>excluded.bucket OR hits<?
      RETURNING hits`, key, bucket, limit).first();
    if (!row) throw new RequestFailure(429, 'Storage request limit reached. Try again later.');
  };
  let holdingBuffer = false;
  try {
    const taskId = decodeURIComponent(encodedTask);
    const authorization = request.headers.get('Authorization');
    if (!authorization) throw new RequestFailure(403, 'Sign in to access submission files.');
    await rate('ip:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 180, 60_000);
    if (request.method === 'GET') {
      const grant = await access.authorizeScopedDownload(authorization, taskId, version);
      await rate('read:' + grant.uid, 90, 60_000);
      const file = await find();
      if (!file?.complete || file.uid !== grant.ownerUid || file.task_id !== taskId ||
          file.version !== version || !grant.attachmentIds.includes(id)) {
        throw new RequestFailure(404, 'Attachment unavailable.');
      }
      const { provider, requirePrivate } = await openStorage(environment);
      await requirePrivate(file.drive_id);
      headers.set('Content-Type', 'application/octet-stream');
      headers.set('Content-Disposition', "attachment; filename*=UTF-8''" +
        encodeURIComponent(file.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16)));
      headers.set('Content-Length', String(file.bytes));
      return new Response(await provider.download(file.drive_id), { headers });
    }
    if (request.method !== 'PUT') throw new RequestFailure(405, 'Method unavailable.');
    const grant = await access.authorizeUpload(authorization, taskId);
    await rate('write:' + grant.uid, 25, 86_400_000);
    await rate('storage-writes', 160, 86_400_000);
    const policy = readStoragePolicy(grant.policy);
    const declaration = validateFileDeclaration(policy, decodeURIComponent(request.headers.get('X-File-Name') ?? ''),
      Number(request.headers.get('X-File-Size')));
    let file = await find();
    const requireMatch = (existing: Upload) => {
      if (existing.uid !== grant.uid || existing.task_id !== taskId || existing.version !== version ||
          existing.name !== declaration.name || existing.bytes !== declaration.sizeBytes ||
          existing.mime !== declaration.contentType) throw new RequestFailure(409, 'Attachment identifier in use.');
    };
    const receipt = (stored: Upload) => json({
      provider: 'drive', name: stored.name, sizeBytes: stored.bytes, contentType: stored.mime,
      storagePath: id, url: '', uploadedAt: new Date(stored.created).toISOString(),
    });
    if (file) requireMatch(file);
    const contentLength = request.headers.get('Content-Length');
    if (contentLength !== null && Number(contentLength) !== declaration.sizeBytes) {
      throw new RequestFailure(400, 'File size mismatch.');
    }
    if (activeUploadBuffers >= 2) throw new RequestFailure(429, 'Storage is busy. Retry shortly.');
    activeUploadBuffers++;
    holdingBuffer = true;
    const bytes = await readBody(request, declaration.sizeBytes);
    validateFilePrefix(declaration.format, bytes);
    validateOfficePackage(declaration.format, bytes);
    const digest = await sha256(bytes);
    const requireSameBytes = (stored: Upload) => {
      if (stored.digest !== digest) throw new RequestFailure(409, 'Retry with the original file.');
    };
    if (file) {
      requireSameBytes(file);
      if (file.complete) return receipt(file);
    }
    if (request.signal.aborted) throw new RequestFailure(409, 'Upload cancelled.');
    const { provider, rootId, requirePrivate } = await openStorage(environment);
    if (!file) {
      const quota = await provider.quota();
      if (quota.limitBytes !== null && quota.limitBytes - quota.usedBytes < bytes.length + 50 * 1024 * 1024) {
        throw new StorageError('quota', 'Society storage is nearly full.');
      }
      const driveId = await provider.reserveId();
      await sql(`WITH RECURSIVE slots(slot) AS (SELECT 0 UNION ALL SELECT slot+1 FROM slots WHERE slot+1<?)
        INSERT OR IGNORE INTO submission_uploads(id, uid, task_id, version, slot, name, bytes, mime, drive_id, created, digest)
        SELECT ?, ?, ?, ?, slot, ?, ?, ?, ?, ?, ? FROM slots
        WHERE NOT EXISTS (SELECT 1 FROM submission_uploads WHERE uid=? AND task_id=? AND version=? AND submission_uploads.slot=slots.slot)
        ORDER BY slot LIMIT 1`, policy.maxFiles, id, grant.uid, taskId, version, declaration.name,
      bytes.length, declaration.contentType, driveId, now, digest, grant.uid, taskId, version).run();
      file = await find();
      if (!file) throw new RequestFailure(409, 'Attachment count limit reached.');
      requireMatch(file);
      requireSameBytes(file);
      if (file.complete) return receipt(file);
    }
    const lockTime = Date.now();
    const lease = lockTime + LEASE_MS;
    const lock = await sql('UPDATE submission_uploads SET busy_until=? WHERE id=? AND complete=0 AND busy_until<?',
      lease, id, lockTime).run();
    if (lock.meta.changes !== 1) throw new RequestFailure(409, 'Upload already in progress. Retry shortly.');
    try {
      file = await find();
      if (!file) throw new RequestFailure(503, 'Storage receipt unavailable.');
      const storedFile = { id: file.drive_id, name: file.name, sizeBytes: file.bytes, contentType: file.mime };
      const existing = await provider.stat(file.drive_id);
      if (existing && (existing.name !== file.name || existing.sizeBytes !== file.bytes ||
          existing.contentType !== file.mime)) throw new RequestFailure(409, 'Stored file metadata conflict.');
      let session = file.session_handle ? { file: storedFile, handle: file.session_handle } : undefined;
      let offset = 0;
      if (!existing && session) {
        try {
          offset = (await provider.progress(session)).committedBytes;
        } catch (error) {
          if (!(error instanceof StorageError) || error.code !== 'expired') throw error;
          session = undefined;
        }
      }
      if (!existing && !session) {
        let parent = rootId;
        const names = submissionFolderNames({ ...grant, memberUid: grant.uid, versionId: version });
        names.splice(1, 0, 'Projects');
        const [sessionLabel, projectLabel, teamLabel, taskLabel] = grant.labels ?? [];
        const labels = [sessionLabel, undefined, projectLabel, teamLabel, taskLabel];
        for (const [index, name] of names.entries()) {
          const folderKey = name.length > 90 ? await sha256(new TextEncoder().encode(name)) : name;
          const selectFolder = () => sql('SELECT drive_id, display_name FROM submission_folders WHERE parent=? AND name=?',
            parent, folderKey).first<{ drive_id: string; display_name: string }>();
          let folder = await selectFolder();
          if (!folder) {
            const label = sanitizedLabel(labels[index]);
            const displayName = label ? label + ' (' + folderKey + ')' : folderKey;
            await sql('INSERT OR IGNORE INTO submission_folders VALUES (?, ?, ?, ?)',
              parent, folderKey, await provider.reserveId(), displayName).run();
            folder = await selectFolder();
          }
          if (!folder) throw new RequestFailure(503, 'Storage folder unavailable.');
          await provider.createFolder(folder.drive_id, folder.display_name, parent);
          await requirePrivate(folder.drive_id);
          parent = folder.drive_id;
        }
        session = await provider.start(storedFile, parent);
        await sql('UPDATE submission_uploads SET session_handle=? WHERE id=? AND busy_until=?',
          session.handle, id, lease).run();
      }
      if (!existing && session) {
        for (; offset < bytes.length;) {
          if (request.signal.aborted) throw new RequestFailure(409, 'Upload cancelled.');
          const chunk = bytes.subarray(offset, offset + CHUNK_BYTES);
          const progress = await provider.append(session, offset, chunk);
          if (progress.committedBytes !== offset + chunk.length ||
              progress.complete !== (progress.committedBytes === bytes.length)) {
            throw new RequestFailure(503, 'Storage could not confirm upload progress.');
          }
          offset = progress.committedBytes;
        }
      }
      await requirePrivate(file.drive_id);
      const result = await sql('UPDATE submission_uploads SET complete=1, busy_until=0, session_handle=NULL WHERE id=? AND busy_until=?',
        id, lease).run();
      if (result.meta.changes !== 1) throw new RequestFailure(409, 'Storage receipt expired. Please retry.');
      return receipt(file);
    } finally {
      await sql('UPDATE submission_uploads SET busy_until=0 WHERE id=? AND busy_until=?', id, lease).run();
    }
  } catch (error) {
    if (error instanceof RequestFailure) return json({ error: error.message }, error.status);
    if (error instanceof StorageError) return json({ error: error.message },
      ({ invalid: 400, missing: 404, conflict: 409, expired: 409, quota: 507, unavailable: 503 })[error.code]);
    if (error instanceof URIError) return json({ error: 'Invalid URL or filename.' }, 400);
    if (error instanceof Error && error.name === 'AccessDenied') return json({ error: error.message }, 403);
    return json({ error: 'Submission storage is temporarily unavailable.' }, 503);
  } finally {
    if (holdingBuffer) activeUploadBuffers--;
  }
}
