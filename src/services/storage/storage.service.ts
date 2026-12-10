import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { APP_CONFIG } from '@/config/app.config';
import { STORAGE_UPLOADS_ENABLED } from '@/config/firebase.config';
import { getFirebaseClient } from '@/services/firebase/client';
import type { AttachmentRef } from '@/types/domain';

const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
}

export function validateAttachmentFile(file: File, imageOnly = false): void {
  const maxBytes = imageOnly ? APP_CONFIG.maxAvatarSizeBytes : APP_CONFIG.maxAttachmentSizeBytes;
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }
  if (file.size > maxBytes) {
    const limitMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`"${file.name}" exceeds the ${limitMb} MB size limit.`);
  }
  const allowedSet = imageOnly ? ALLOWED_IMAGE_MIME_TYPES : ALLOWED_DOCUMENT_MIME_TYPES;
  if (!allowedSet.has(file.type)) {
    throw new Error(
      imageOnly
        ? `Unsupported image format "${file.type || 'unknown'}". Use JPG, PNG, or WEBP.`
        : `Unsupported file type "${file.type || 'unknown'}". Allowed: PDF, Word, PowerPoint, TXT, JPG, PNG, WEBP.`,
    );
  }
}

async function uploadToPath(
  storagePath: string,
  file: File,
  uploadedByUid: string,
): Promise<AttachmentRef> {
  if (!STORAGE_UPLOADS_ENABLED) {
    throw new Error(
      'Firebase Storage binary uploads are disabled on this Spark deployment (Storage bucket not provisioned). Use a verified https:// URL or relative Hosting asset path (/cms-assets/...), or enable Storage uploads once provisioned.',
    );
  }
  const { storage } = getFirebaseClient();
  const storageRef = ref(storage, storagePath);
  try {
    const snapshot = await uploadBytes(storageRef, file, {
      contentType: file.type,
      customMetadata: {
        uploadedByUid,
        originalName: file.name,
      },
    });
    const url = await getDownloadURL(snapshot.ref);
    return {
      name: file.name,
      storagePath,
      url,
      contentType: file.type,
      sizeBytes: file.size,
      uploadedByUid,
      uploadedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code || '')
        : '';
    if (code === 'storage/unauthorized') {
      throw new Error(
        'Upload denied by Firebase Storage security rules. Ensure your membership is active, storage.rules are deployed, and you have permission for this upload path.',
      );
    }
    if (code === 'storage/bucket-not-found' || code === 'storage/unknown') {
      throw new Error(
        'Firebase Storage bucket is unavailable or not yet initialized in Firebase Console for this project.',
      );
    }
    throw err;
  }
}

export async function uploadProfileAvatar(uid: string, file: File): Promise<AttachmentRef> {
  validateAttachmentFile(file, true);
  const safeName = sanitizeFileName(file.name);
  const path = `profiles/${uid}/${Date.now()}_${safeName}`;
  return uploadToPath(path, file, uid);
}

export async function uploadBrandingLogo(
  societyId: string,
  uid: string,
  file: File,
): Promise<AttachmentRef> {
  validateAttachmentFile(file, true);
  const safeName = sanitizeFileName(file.name);
  const path = `branding/${societyId}/${Date.now()}_${safeName}`;
  return uploadToPath(path, file, uid);
}

export async function uploadTaskBriefAttachment(
  taskId: string,
  uid: string,
  file: File,
): Promise<AttachmentRef> {
  validateAttachmentFile(file, false);
  const safeName = sanitizeFileName(file.name);
  const path = `tasks/${taskId}/brief/${Date.now()}_${safeName}`;
  return uploadToPath(path, file, uid);
}

export async function uploadTaskSubmissionAttachment(
  taskId: string,
  uid: string,
  file: File,
): Promise<AttachmentRef> {
  validateAttachmentFile(file, false);
  const safeName = sanitizeFileName(file.name);
  const path = `task_submissions/${taskId}/${uid}/${Date.now()}_${safeName}`;
  return uploadToPath(path, file, uid);
}

export async function uploadEventAsset(
  eventId: string,
  uid: string,
  file: File,
  isPhoto = false,
): Promise<AttachmentRef> {
  validateAttachmentFile(file, isPhoto);
  const safeName = sanitizeFileName(file.name);
  const folder = isPhoto ? 'photos' : 'documents';
  const path = `events/${eventId}/${folder}/${Date.now()}_${safeName}`;
  return uploadToPath(path, file, uid);
}
