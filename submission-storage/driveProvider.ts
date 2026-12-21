import {
  StorageError,
  validateChunk,
  type BinaryStorageProvider,
  type StoredFile,
  type UploadProgress,
  type UploadSession,
} from './provider';

const DRIVE_API = 'https://www.googleapis.com/drive/v3/';
const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_TYPE = 'application/vnd.google-apps.folder';
const FILE_FIELDS = 'id,name,mimeType,size,trashed,parents';

interface DriveMetadata {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  trashed?: boolean;
  parents?: string[];
}

interface DriveCredentials {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
}

export class DriveStorageProvider implements BinaryStorageProvider {
  private token?: { value: string; expiresAt: number };
  private refresh?: Promise<string>;

  constructor(
    private readonly credentials: DriveCredentials,
    private readonly request: typeof fetch = fetch,
  ) {}

  private async refreshAccessToken() {
    const response = await this.request('https://oauth2.googleapis.com/token', {
      method: 'POST',
      redirect: 'error',
      body: new URLSearchParams({
        client_id: this.credentials.clientId,
        client_secret: this.credentials.clientSecret,
        refresh_token: this.credentials.refreshToken,
        grant_type: 'refresh_token',
      }),
    });
    if (!response.ok) throw new StorageError('unavailable', 'Drive authorization needs attention.');
    const data = await response.json() as { access_token?: string; expires_in?: number };
    if (!data.access_token || !data.expires_in) {
      throw new StorageError('unavailable', 'Drive authorization returned an invalid response.');
    }
    this.token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
    return data.access_token;
  }

  private async accessToken() {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    this.refresh ??= this.refreshAccessToken().finally(() => { this.refresh = undefined; });
    return this.refresh;
  }

  private async send(url: string, init: RequestInit = {}) {
    try {
      const headers = new Headers(init.headers);
      headers.set('Authorization', `Bearer ${await this.accessToken()}`);
      const response = await this.request(url, { ...init, headers, redirect: 'manual' });
      if (response.status === 401) this.token = undefined;
      return response;
    } catch (error) {
      if (error instanceof StorageError) throw error;
      throw new StorageError('unavailable', 'Drive could not be reached. Check upload progress before retrying.');
    }
  }

  private async requireSuccess(response: Response) {
    if (response.ok) return;
    if (response.status === 404) throw new StorageError('missing', 'Drive object is unavailable.');
    if (response.status === 409) throw new StorageError('conflict', 'Drive object already exists.');
    if (response.status === 403) {
      const body = await response.json().catch(() => null) as { error?: { errors?: { reason?: string }[] } } | null;
      if (body?.error?.errors?.some(({ reason }) => reason === 'storageQuotaExceeded')) {
        throw new StorageError('quota', 'The society Drive account is out of storage.');
      }
    }
    throw new StorageError('unavailable', 'Drive could not complete the request. Try again later.');
  }

  private async metadata(id: string) {
    const response = await this.send(`${DRIVE_API}files/${encodeURIComponent(id)}?fields=${FILE_FIELDS}`);
    if (response.status === 404) return null;
    await this.requireSuccess(response);
    return await response.json() as DriveMetadata;
  }

  async reserveId() {
    const response = await this.send(`${DRIVE_API}files/generateIds?count=1&space=drive`);
    await this.requireSuccess(response);
    const { ids } = await response.json() as { ids?: string[] };
    if (!ids?.[0]) throw new StorageError('unavailable', 'Drive did not reserve a file identifier.');
    return ids[0];
  }

  async createFolder(id: string, name: string, parentId?: string) {
    const response = await this.send(`${DRIVE_API}files`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, name, mimeType: FOLDER_TYPE, ...(parentId && { parents: [parentId] }) }),
    });
    if (response.status === 409) {
      const existing = await this.metadata(id);
      if (existing && !existing.trashed && existing.mimeType === FOLDER_TYPE &&
          existing.name === name && (!parentId || existing.parents?.includes(parentId))) return;
    }
    await this.requireSuccess(response);
  }

  private uploadUrl(handle: string) {
    const url = new URL(handle);
    if (url.origin !== new URL(DRIVE_UPLOAD).origin || url.pathname !== new URL(DRIVE_UPLOAD).pathname ||
        url.username || url.password || url.hash || !url.searchParams.get('upload_id')) {
      throw new StorageError('invalid', 'Drive returned an invalid upload session.');
    }
    return url.href;
  }

  async start(file: StoredFile, folderId: string) {
    const response = await this.send(`${DRIVE_UPLOAD}?uploadType=resumable&fields=${FILE_FIELDS}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Upload-Content-Type': file.contentType,
        'X-Upload-Content-Length': String(file.sizeBytes),
      },
      body: JSON.stringify({ id: file.id, name: file.name, mimeType: file.contentType, parents: [folderId] }),
    });
    await this.requireSuccess(response);
    const location = response.headers.get('Location');
    if (!location) throw new StorageError('unavailable', 'Drive did not start an upload session.');
    return { file: { ...file }, handle: this.uploadUrl(location) };
  }

  private matchesFile(metadata: StoredFile | null, expected: StoredFile) {
    return metadata?.id === expected.id && metadata.name === expected.name &&
      metadata.contentType === expected.contentType && metadata.sizeBytes === expected.sizeBytes;
  }

  private async readProgress(session: UploadSession, response: Response): Promise<UploadProgress> {
    const size = session.file.sizeBytes;
    if (response.status === 308) {
      const range = response.headers.get('Range');
      const match = range?.match(/^bytes=0-(\d+)$/);
      const committedBytes = match ? Number(match[1]) + 1 : 0;
      if ((range && !match) || !Number.isSafeInteger(committedBytes) || committedBytes >= size) {
        throw new StorageError('unavailable', 'Drive returned an invalid upload offset.');
      }
      return { committedBytes, complete: false };
    }
    if (response.ok || [404, 410, 409].includes(response.status)) {
      if (this.matchesFile(await this.stat(session.file.id), session.file)) {
        return { committedBytes: size, complete: true };
      }
      if (!response.ok) throw new StorageError('expired', 'Drive upload session expired.');
      throw new StorageError('unavailable', 'Drive could not verify the completed file.');
    }
    await this.requireSuccess(response);
    throw new StorageError('unavailable', 'Drive returned an unexpected upload response.');
  }

  async progress(session: UploadSession) {
    const response = await this.send(this.uploadUrl(session.handle), {
      method: 'PUT',
      headers: { 'Content-Range': `bytes */${session.file.sizeBytes}` },
      body: new Uint8Array(0),
    });
    return this.readProgress(session, response);
  }

  async append(session: UploadSession, offset: number, chunk: Uint8Array<ArrayBuffer>) {
    validateChunk(session, offset, chunk.byteLength);
    const response = await this.send(this.uploadUrl(session.handle), {
      method: 'PUT',
      headers: {
        'Content-Type': session.file.contentType,
        'Content-Range': `bytes ${offset}-${offset + chunk.byteLength - 1}/${session.file.sizeBytes}`,
      },
      body: chunk,
    });
    return this.readProgress(session, response);
  }

  async stat(id: string) {
    const metadata = await this.metadata(id);
    if (!metadata || metadata.trashed || !metadata.size) return null;
    const sizeBytes = Number(metadata.size);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) return null;
    return { id: metadata.id, name: metadata.name, contentType: metadata.mimeType, sizeBytes };
  }

  async requireOwner(owner: string) {
    const response = await this.send(DRIVE_API + 'about?fields=user(emailAddress)');
    await this.requireSuccess(response);
    const data = await response.json() as { user?: { emailAddress?: string } };
    if (data.user?.emailAddress?.toLowerCase() !== owner) {
      throw new StorageError('unavailable', 'Storage account could not be confirmed.');
    }
  }

  async requirePrivate(id: string, folder = false) {
    const response = await this.send(`${DRIVE_API}files/${encodeURIComponent(id)}?fields=shared,ownedByMe,trashed,mimeType`);
    await this.requireSuccess(response);
    const data = await response.json() as { shared?: boolean; ownedByMe?: boolean; trashed?: boolean; mimeType?: string };
    if (data.shared !== false || data.ownedByMe !== true || data.trashed !== false ||
        (folder && data.mimeType !== FOLDER_TYPE)) {
      throw new StorageError('unavailable', 'Storage privacy could not be confirmed.');
    }
  }

  async download(id: string) {
    const response = await this.send(`${DRIVE_API}files/${encodeURIComponent(id)}?alt=media`);
    await this.requireSuccess(response);
    if (!response.body) throw new StorageError('missing', 'Drive file has no content.');
    return response.body;
  }

  async trash(id: string) {
    const response = await this.send(`${DRIVE_API}files/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    if (response.status !== 404) await this.requireSuccess(response);
  }

  async quota() {
    const response = await this.send(`${DRIVE_API}about?fields=storageQuota`);
    await this.requireSuccess(response);
    const { storageQuota } = await response.json() as { storageQuota?: { usage?: string; limit?: string } };
    const usedBytes = Number(storageQuota?.usage);
    const limitBytes = storageQuota?.limit === undefined ? null : Number(storageQuota.limit);
    if (!Number.isSafeInteger(usedBytes) || usedBytes < 0 ||
        (limitBytes !== null && (!Number.isSafeInteger(limitBytes) || limitBytes < 0))) {
      throw new StorageError('unavailable', 'Drive storage quota is unavailable.');
    }
    return { usedBytes, limitBytes };
  }
}
