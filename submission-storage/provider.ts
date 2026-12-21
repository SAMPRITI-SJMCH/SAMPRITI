export interface StoredFile {
  id: string;
  name: string;
  contentType: string;
  sizeBytes: number;
}

export interface UploadSession {
  file: StoredFile;
  handle: string;
}

export interface UploadProgress {
  committedBytes: number;
  complete: boolean;
}

export interface BinaryStorageProvider {
  reserveId(): Promise<string>;
  createFolder(id: string, name: string, parentId?: string): Promise<void>;
  start(file: StoredFile, folderId: string): Promise<UploadSession>;
  progress(session: UploadSession): Promise<UploadProgress>;
  append(session: UploadSession, offset: number, chunk: Uint8Array<ArrayBuffer>): Promise<UploadProgress>;
  stat(id: string): Promise<StoredFile | null>;
  download(id: string): Promise<ReadableStream<Uint8Array>>;
  trash(id: string): Promise<void>;
  quota(): Promise<{ usedBytes: number; limitBytes: number | null }>;
}

export type SubmissionAttachmentLocation =
  | { provider: 'external'; url: string }
  | { provider: 'drive' | 'mock' | 'firebase'; attachmentId: string };

export const CHUNK_BYTES = 5 * 1024 * 1024;
const DRIVE_ALIGNMENT = 256 * 1024;

export class StorageError extends Error {
  constructor(
    readonly code: 'unavailable' | 'quota' | 'missing' | 'expired' | 'conflict' | 'invalid',
    message: string,
  ) {
    super(message);
  }
}

export function validateChunk(session: UploadSession, offset: number, length: number): void {
  const remaining = session.file.sizeBytes - offset;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) ||
      length <= 0 || length > CHUNK_BYTES || length > remaining ||
      (length !== remaining && length % DRIVE_ALIGNMENT !== 0)) {
    throw new StorageError('invalid', 'Upload chunk has an invalid offset or size.');
  }
}

export function externalAttachment(input: string): SubmissionAttachmentLocation {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new StorageError('invalid', 'Enter an HTTPS collaboration link without embedded credentials.');
  }
  return { provider: 'external', url: url.href };
}

export interface SubmissionFolderIdentity {
  sessionId?: string;
  projectId?: string;
  teamId?: string;
  taskId: string;
  memberUid: string;
  versionId: string;
}

export function submissionFolderNames(identity: SubmissionFolderIdentity): string[] {
  const segments = [
    ['session', identity.sessionId],
    ['project', identity.projectId],
    ['team', identity.teamId],
    ['task', identity.taskId],
    ['member', identity.memberUid],
    ['version', identity.versionId],
  ] as const;
  return segments.map(([kind, id]) => `${kind}_${id === undefined ? 'none' : `id_${encodeURIComponent(id)}`}`);
}
