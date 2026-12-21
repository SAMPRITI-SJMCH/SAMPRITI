import { StorageError } from './provider';

const MiB = 1024 * 1024;
const MAX_BYTES = 25 * MiB;
const MAX_FILES = 5;

export const FORMATS = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  txt: 'text/plain',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  psd: 'image/vnd.adobe.photoshop',
} as const;

type Format = keyof typeof FORMATS;

export interface SubmissionStoragePolicy {
  enabled: boolean;
  maxFileBytes: number;
  maxFiles: number;
  formats: Format[];
}

export function readStoragePolicy(value: unknown): SubmissionStoragePolicy {
  const defaults = {
    enabled: false,
    maxFileBytes: 10 * MiB,
    maxFiles: 3,
    formats: Object.keys(FORMATS) as Format[],
  };
  if (!value || typeof value !== 'object') return defaults;
  const config = value as Partial<SubmissionStoragePolicy>;
  if (!Number.isSafeInteger(config.maxFileBytes) || Number(config.maxFileBytes) <= 0 ||
      Number(config.maxFileBytes) > MAX_BYTES ||
      !Number.isSafeInteger(config.maxFiles) || Number(config.maxFiles) <= 0 ||
      Number(config.maxFiles) > MAX_FILES ||
      !Array.isArray(config.formats) || !config.formats.length ||
      !config.formats.every((format) => typeof format === 'string' && Object.hasOwn(FORMATS, format))) {
    return defaults;
  }
  return {
    enabled: config.enabled === true,
    maxFileBytes: config.maxFileBytes as number,
    maxFiles: config.maxFiles as number,
    formats: [...new Set(config.formats)],
  };
}

export function validateFileDeclaration(policy: SubmissionStoragePolicy, name: string, sizeBytes: number) {
  if (!policy.enabled) throw new StorageError('unavailable', 'Direct submission uploads are disabled.');
  if (name.trim() !== name || !name || new TextEncoder().encode(name).length > 180 ||
      /[/\\\p{Cc}\p{Cf}]/u.test(name)) {
    throw new StorageError('invalid', 'Choose a file with a valid name.');
  }
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > policy.maxFileBytes) {
    throw new StorageError('invalid', 'File is empty or exceeds the upload size limit.');
  }
  const extension = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
  const format = (extension === 'jpeg' ? 'jpg' : extension) as Format;
  if (!name.includes('.') || !policy.formats.includes(format)) {
    throw new StorageError('invalid', 'This file format is disabled or unsupported.');
  }
  return { name, sizeBytes, format, contentType: FORMATS[format] };
}

export function validateFilePrefix(format: Format, bytes: Uint8Array) {
  const matches = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[index + offset] === byte);
  const ascii = (signature: string, offset = 0) =>
    matches(Array.from(signature, (character) => character.charCodeAt(0)), offset);

  let valid: boolean;
  switch (format) {
    case 'pdf': valid = ascii('%PDF-'); break;
    case 'jpg': valid = matches([0xff, 0xd8, 0xff]); break;
    case 'png': valid = matches([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); break;
    case 'webp': valid = ascii('RIFF') && ascii('WEBP', 8); break;
    case 'mp4': valid = bytes.length >= 16 && ascii('ftyp', 4); break;
    case 'psd': valid = ascii('8BPS') && matches([0, 1], 4); break;
    case 'txt': {
      try {
        const prefix = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true });
        valid = bytes.length > 0 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(prefix);
      } catch {
        valid = false;
      }
      break;
    }
    case 'docx':
    case 'pptx':
    case 'xlsx': valid = matches([0x50, 0x4b, 0x03, 0x04]); break;
  }
  if (!valid) throw new StorageError('invalid', 'File content does not match the selected format.');
}
