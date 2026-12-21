import {
  StorageError,
  validateChunk,
  type BinaryStorageProvider,
  type StoredFile,
  type UploadSession,
} from './provider';

export class MockStorageProvider implements BinaryStorageProvider {
  private readonly folders = new Map<string, { name: string; parentId?: string }>();
  private readonly uploads = new Map<string, { file: StoredFile; chunks: Uint8Array[]; bytes: number }>();
  private available = true;

  constructor(private readonly limitBytes: number) {}

  setAvailable(available: boolean) {
    this.available = available;
  }

  private checkAvailable() {
    if (!this.available) throw new StorageError('unavailable', 'Storage is temporarily unavailable.');
  }

  async reserveId() {
    this.checkAvailable();
    return crypto.randomUUID();
  }

  async createFolder(id: string, name: string, parentId?: string) {
    this.checkAvailable();
    const existing = this.folders.get(id);
    if (existing && (existing.name !== name || existing.parentId !== parentId)) {
      throw new StorageError('conflict', 'Folder identifier already belongs to another folder.');
    }
    if (parentId && !this.folders.has(parentId)) throw new StorageError('missing', 'Parent folder is missing.');
    this.folders.set(id, { name, parentId });
  }

  async start(file: StoredFile, folderId: string) {
    this.checkAvailable();
    if (!this.folders.has(folderId)) throw new StorageError('missing', 'Parent folder is missing.');
    if (this.uploads.has(file.id)) throw new StorageError('conflict', 'Upload already exists.');
    this.uploads.set(file.id, { file: { ...file }, chunks: [], bytes: 0 });
    return { file: { ...file }, handle: file.id };
  }

  private getUpload(session: UploadSession) {
    this.checkAvailable();
    const upload = this.uploads.get(session.handle);
    if (!upload || upload.file.id !== session.file.id) throw new StorageError('expired', 'Upload session expired.');
    return upload;
  }

  async progress(session: UploadSession) {
    const { bytes, file } = this.getUpload(session);
    return { committedBytes: bytes, complete: bytes === file.sizeBytes };
  }

  async append(session: UploadSession, offset: number, chunk: Uint8Array<ArrayBuffer>) {
    const upload = this.getUpload(session);
    validateChunk({ ...session, file: upload.file }, offset, chunk.byteLength);
    if (offset !== upload.bytes) throw new StorageError('conflict', 'Upload offset has changed.');
    if (this.usedBytes() + chunk.byteLength > this.limitBytes) {
      throw new StorageError('quota', 'Storage is full.');
    }
    upload.chunks.push(chunk.slice());
    upload.bytes += chunk.byteLength;
    return this.progress(session);
  }

  async stat(id: string) {
    this.checkAvailable();
    const upload = this.uploads.get(id);
    return upload && upload.bytes === upload.file.sizeBytes ? { ...upload.file } : null;
  }

  async download(id: string) {
    if (!await this.stat(id)) throw new StorageError('missing', 'File is unavailable.');
    const chunks = this.uploads.get(id)?.chunks;
    if (!chunks) throw new StorageError('missing', 'File is unavailable.');
    const iterator = chunks.values();
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value.slice());
      },
    });
  }

  async trash(id: string) {
    this.checkAvailable();
    this.uploads.delete(id);
  }

  private usedBytes() {
    return Array.from(this.uploads.values()).reduce((total, upload) => total + upload.bytes, 0);
  }

  async quota() {
    this.checkAvailable();
    return { usedBytes: this.usedBytes(), limitBytes: this.limitBytes };
  }
}
